import { strToU8, zipSync } from 'fflate';
import { drawingPdf } from '../../scripts/sample/drawing.ts';
import { platformIfc } from '../../scripts/sample/platform.ts';

/** Invented plans. Real ones never go into this repository. */
export interface TestFile { name: string; mimeType: string; buffer: Buffer }
const file = (name: string, content: string | Uint8Array): TestFile => ({ name, mimeType: '', buffer: Buffer.from(content as Uint8Array) });
const once = <T>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };

export const NAMES = { model: '10417 - Sample platform', beamOld: '10417-S-B12-R00', beam: '10417-S-B12-R01', column: '10417-S-K3', notes: 'General notes', dwg: '10417-S-D1-R02' } as const;

const beam = { mark: 'B12', title: 'Beam', profile: 'IPE200', length: 5750, depth: 200 };
export const model = once(() => file(`${NAMES.model}.ifc`, platformIfc()));
export const beamOld = once(() => file(`${NAMES.beamOld}.pdf`, drawingPdf({ ...beam, revision: 'R00' })));
export const beamSheet = once(() => file(`${NAMES.beam}.pdf`, drawingPdf({ ...beam, revision: 'R01', details: 2 })));
export const columnSheet = once(() => file(`${NAMES.column}.pdf`, drawingPdf({ mark: 'K3', title: 'Column', revision: '', profile: 'HEB260', length: 8020, depth: 260, upright: true })));
export const notesSheet = once(() => file(`${NAMES.notes}.pdf`, drawingPdf({ mark: 'N', title: 'Notes', revision: '', profile: '', length: 3000, depth: 200 })));
/** Only the first bytes of a DWG, which is all that is looked at. */
export const dwg = once(() => file(`${NAMES.dwg}.dwg`, Buffer.concat([Buffer.from('AC1027'), Buffer.alloc(4096)])));
export const secondModel = once(() => file('Hall 7 mezzanine.ifc', platformIfc({ schema: 'IFC4', siteGrids: true, bays: 2 })));

export const bad = {
  truncated: once(() => { const whole = model().buffer; return file('Cut off.ifc', whole.subarray(0, Math.floor(whole.length * 0.6))); }),
  notIfc: once(() => file('Web page.ifc', '<html><body>Please sign in</body></html>')),
  oldSchema: once(() => file('Old.ifc', model().buffer.toString().replace("'IFC2X3'", "'CIS2'"))),
  brokenPdf: once(() => file('Broken.pdf', '%PDF-1.7\nthis is not really a drawing')),
  zipWithoutIfc: once(() => file('Photos.ifczip', zipSync({ 'readme.txt': strToU8('hello') }))),
  zipBomb: once(() => file('Bomb.ifczip', zipSync({ 'a.ifc': new Uint8Array(250 * 1024 * 1024) }, { level: 9 }))),
  empty: once(() => file('Empty.pdf', '')),
  program: once(() => file('setup.exe', 'MZ')),
};
