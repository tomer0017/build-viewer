import { execSync } from 'node:child_process';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };
// @ts-expect-error plain script, shared with the npm "vendor" step
import { engines } from './scripts/vendor.mjs';

function revision(): string {
  if (process.env.SOURCE_COMMIT) return process.env.SOURCE_COMMIT;
  try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'dev'; }
}

/**
 * That Open's component library imports the whole IFC parser API (about 1 MB
 * of script) for a loader this app does not use: files are parsed in the
 * import worker. On the interface side the parser is replaced with an empty
 * stand-in, so tablets don't download and compile it to look at a model.
 */
function parserOnlyInWorker(): Plugin {
  const standIn = path.resolve(import.meta.dirname, 'src/viewer3d/web-ifc-standin.ts');
  return {
    name: 'parser-only-in-worker',
    enforce: 'pre',
    apply: 'build',
    resolveId(source, importer) {
      return source === 'web-ifc' && importer && /@thatopen\/components(-front)?\//.test(importer) ? standIn : null;
    },
  };
}

/** Where the site lives. Only used in what is shown when someone shares its address. */
const site = process.env.SITE_URL ?? 'https://buildartlab.185-176-255-3.sslip.io';

/** The commit, so a deployment can prove what it serves, and the full addresses a link preview needs. */
function pageHead(sha: string): Plugin {
  const meta = (attrs: Record<string, string>) => ({ tag: 'meta', attrs, injectTo: 'head' as const });
  return {
    name: 'page-head',
    transformIndexHtml: () => [
      meta({ name: 'app-revision', content: sha }),
      { tag: 'link', attrs: { rel: 'canonical', href: `${site}/` }, injectTo: 'head' },
      meta({ property: 'og:url', content: `${site}/` }), meta({ property: 'og:image', content: `${site}/social.jpg` }), meta({ property: 'og:image:width', content: '1200' }), meta({ property: 'og:image:height', content: '630' }),
      meta({ property: 'og:image:alt', content: 'A steel structure in 3D with one beam marked B12' }), meta({ name: 'twitter:card', content: 'summary_large_image' }),
    ],
  };
}

const sha = revision();

export default defineConfig({
  plugins: [react(), parserOnlyInWorker(), pageHead(sha)],
  define: {
    __ENGINES__: JSON.stringify(engines),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_REVISION__: JSON.stringify(sha),
  },
  build: {
    // iPadOS 16.4 and Chrome 109 (the last on Windows 7) are the oldest supported.
    target: ['es2022', 'safari16.4', 'chrome109', 'firefox115'],
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
    assetsInlineLimit: 0,
  },
  worker: { format: 'es' },
  // Known up front, so the dev server never reloads the page in the middle of an import.
  optimizeDeps: { include: ['three', 'web-ifc', 'fflate', 'idb', '@thatopen/components', '@thatopen/components-front', '@thatopen/fragments', 'pdfjs-dist/legacy/build/pdf.mjs'] },
  server: { port: 5183, strictPort: true },
  preview: { port: 4183, strictPort: true },
});
