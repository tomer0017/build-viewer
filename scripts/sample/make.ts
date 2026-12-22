// Writes the sample plan offered in an empty library into public/sample.
import fs from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { drawingPdf } from './drawing.ts';
import { platformIfc } from './platform.ts';

const out = path.resolve(import.meta.dirname, '..', '..', 'public', 'sample');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'model.ifczip'), zipSync({ '10417 - Sample platform.ifc': strToU8(platformIfc()) }, { level: 9, mtime: new Date('2026-01-01T00:00:00Z') }));
fs.writeFileSync(path.join(out, 'beam.pdf'), drawingPdf({ mark: 'B12', title: 'Beam', revision: 'R01', profile: 'IPE200', length: 5750, depth: 200 }));
fs.writeFileSync(path.join(out, 'column.pdf'), drawingPdf({ mark: 'K3', title: 'Column', revision: 'R00', profile: 'HEA240', length: 8000, depth: 230, upright: true, details: 2 }));
console.log('sample:', fs.readdirSync(out).map((f) => `${f} ${(fs.statSync(path.join(out, f)).size / 1024).toFixed(0)} KB`).join(', '));
