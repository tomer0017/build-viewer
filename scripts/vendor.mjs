// Copies the engine files the app loads by address into public/vendor.
// Runs before dev and build, so they always match the installed versions.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const modules = path.join(root, 'node_modules');
const out = path.join(root, 'public', 'vendor');
const versionOf = (name) => JSON.parse(fs.readFileSync(path.join(modules, name, 'package.json'), 'utf8')).version;

export const engines = { webIfc: versionOf('web-ifc'), pdfjs: versionOf('pdfjs-dist') };

export function copyVendor() {
  fs.rmSync(out, { recursive: true, force: true });
  const ifc = path.join(out, `web-ifc-${engines.webIfc}`);
  fs.mkdirSync(ifc, { recursive: true });
  fs.copyFileSync(path.join(modules, 'web-ifc', 'web-ifc.wasm'), path.join(ifc, 'web-ifc.wasm'));

  const pdf = path.join(out, `pdfjs-${engines.pdfjs}`);
  for (const folder of ['cmaps', 'standard_fonts', 'iccs']) fs.cpSync(path.join(modules, 'pdfjs-dist', folder), path.join(pdf, folder), { recursive: true });
  // quickjs only runs scripts found inside PDFs, which this viewer never does.
  fs.cpSync(path.join(modules, 'pdfjs-dist', 'wasm'), path.join(pdf, 'wasm'), { recursive: true, filter: (file) => !/quickjs/i.test(path.basename(file)) });
}

if (process.argv[1] === import.meta.filename) {
  copyVendor();
  console.log(`vendor: web-ifc ${engines.webIfc}, pdf.js ${engines.pdfjs}`);
}
