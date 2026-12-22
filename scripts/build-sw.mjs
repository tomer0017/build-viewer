// After "vite build": bundles the service worker, writes the list of files it keeps, and compresses everything for the server.
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { build } from 'vite';
import { injectManifest } from 'workbox-build';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const work = path.join(root, 'node_modules', '.cache', 'service-worker');

await build({
  root, configFile: false, logLevel: 'warn', publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { outDir: work, emptyOutDir: true, target: ['es2022', 'safari16.4'], lib: { entry: path.join(root, 'src/pwa/sw.ts'), formats: ['iife'], name: 'sw', fileName: () => 'sw.js' } },
});
const { count, size, warnings } = await injectManifest({
  swSrc: path.join(work, 'sw.js'), swDest: path.join(dist, 'sw.js'), globDirectory: dist,
  globPatterns: ['**/*.{html,js,mjs,css,wasm,woff2,svg,ico,png,webmanifest,pfb,ttf,icc,ifczip,pdf}'],
  // Parts of the libraries that this app never loads: a second copy of the 3D worker, a WebGPU renderer, a font reader, and decoders
  // for browsers without WebAssembly. The offline test (tests/e2e/offline.spec.ts) fails if one of them is needed after all.
  globIgnores: ['sw.js', '**/cmaps/**', 'social.*', 'assets/worker-*.mjs', 'assets/three.webgpu-*', 'assets/three.tsl-*', 'assets/TTFLoader-*', '**/*_nowasm_fallback.js'],
  maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  // These already carry a hash or a version in their address.
  dontCacheBustURLsMatching: /^(assets|vendor)\//,
});
for (const warning of warnings) console.warn('service worker:', warning);
console.log(`service worker: ${count} files, ${(size / 1e6).toFixed(1)} MB kept for offline use`);

const files = fs.readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /\.(html|js|mjs|css|wasm|svg|webmanifest|json|txt|icc|ttf)$/.test(f.name)).map((f) => path.join(f.parentPath, f.name)).filter((f) => fs.statSync(f).size > 1024);
const [brotli, gzip] = [promisify(zlib.brotliCompress), promisify(zlib.gzip)];
await Promise.all(files.map(async (file) => {
  const data = fs.readFileSync(file);
  const [br, gz] = await Promise.all([brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }), gzip(data, { level: 9 })]);
  if (br.length < data.length) fs.writeFileSync(`${file}.br`, br);
  if (gz.length < data.length) fs.writeFileSync(`${file}.gz`, gz);
}));
console.log(`compressed: ${files.length} files`);
