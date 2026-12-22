import { deflateRawSync } from 'node:zlib';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { platformIfc } from '../../scripts/sample/platform.ts';
import { drawingPdf } from '../../scripts/sample/drawing.ts';
import { AppError, errorCode } from '../../src/domain/errors.ts';
import { dwgPreview, withBitmapHeader } from '../../src/import/dwg-preview.ts';
import { fingerprint } from '../../src/import/fingerprint.ts';
import { checkFile, checkIfc, formatFromName } from '../../src/import/sniff.ts';
import { extractIfc } from '../../src/import/unzip.ts';
import { convert } from './sample.ts';

const codeOf = async (work: () => unknown): Promise<string> => { try { await work(); return 'ok'; } catch (error) { return errorCode(error); } };
const named = (name: string, ...parts: BlobPart[]) => new File(parts, name);
const IFC = platformIfc();

describe('which files are let in', () => {
  it('needs the name and the contents to agree', async () => {
    expect(await checkFile(named('a.IFC', IFC))).toBe('ifc');
    expect(await checkFile(named('a.pdf', drawingPdf({ mark: 'A', title: '', revision: '', profile: '', length: 1000, depth: 100 })))).toBe('pdf');
    expect(await checkFile(named('a.dwg', 'AC1032', new Uint8Array(100)))).toBe('dwg');
    expect(await codeOf(() => checkFile(named('a.ifc', '%PDF-1.4')))).toBe('not_ifc');
    expect(await codeOf(() => checkFile(named('a.pdf', '<html>')))).toBe('pdf_invalid');
    expect(await codeOf(() => checkFile(named('a.dwg', 'MZ')))).toBe('dwg_invalid');
    expect(await codeOf(() => checkFile(named('a.ifczip', IFC)))).toBe('zip_invalid');
    expect(await codeOf(() => checkFile(named('a.exe', 'MZ')))).toBe('unsupported_type');
    expect(await codeOf(() => checkFile(named('a.ifc')))).toBe('empty_file');
  });
  it('reads extensions behind invisible characters', () => { expect(formatFromName('plan.pdf\u200f')).toBe('pdf'); expect(formatFromName('plan.pdf.exe')).toBeNull(); });
  it('refuses a model that is cut off, or in a version it cannot read', async () => {
    expect(checkIfc(strToU8(IFC))).toBe('IFC2X3');
    expect(await codeOf(() => checkIfc(strToU8(IFC.slice(0, IFC.length / 2))))).toBe('ifc_truncated');
    expect(await codeOf(() => checkIfc(strToU8(IFC.replace("'IFC2X3'", "'CIS2'"))))).toBe('ifc_schema');
    expect(await codeOf(() => checkIfc(strToU8('hello')))).toBe('not_ifc');
  });
  it('converts a model with a broken line without giving up on the rest', async () => {
    const lines = IFC.split('\n');
    lines.splice(lines.findIndex((l) => l.includes('IFCPROPERTYSET(')), 1);
    expect((await convert(lines.join('\n'))).count).toBe(417);
  });
});

describe('IFCZIP', () => {
  it('takes the model out', () => expect(new TextDecoder().decode(extractIfc(zipSync({ 'folder/Hall.ifc': strToU8(IFC), 'readme.txt': strToU8('x') })))).toBe(IFC));
  it('skips the copies a Mac adds', () => expect(new TextDecoder().decode(extractIfc(zipSync({ '__MACOSX/._Hall.ifc': strToU8('junk'), 'Hall.ifc': strToU8(IFC) })))).toBe(IFC));
  it('refuses an archive without a model, and one that is damaged', async () => {
    expect(await codeOf(() => extractIfc(zipSync({ 'a.txt': strToU8('x') })))).toBe('zip_no_ifc');
    const zip = zipSync({ 'a.ifc': strToU8(IFC) });
    expect(await codeOf(() => extractIfc(zip.slice(0, zip.length / 3)))).toBe('zip_invalid');
    expect(await codeOf(() => extractIfc(strToU8('PK, but not really a zip archive')))).toBe('zip_invalid');
  });
  it('stops a zip bomb while it grows, even when its header lies about the size', async () => {
    const bomb = zipSync({ 'a.ifc': new Uint8Array(300 * 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(400_000);
    expect(await codeOf(() => extractIfc(bomb))).toBe('zip_too_large');
    const packed = deflateRawSync(new Uint8Array(200 * 1024 * 1024));
    const head = Buffer.alloc(30 + 5);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(1000, 22); head.writeUInt16LE(5, 26); head.write('a.ifc', 30);
    const before = process.memoryUsage().arrayBuffers;
    expect(await codeOf(() => extractIfc(new Uint8Array(Buffer.concat([head, packed]))))).toBe('zip_too_large');
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(120 * 1024 * 1024);
  });
});

describe('the picture inside a DWG', () => {
  const MARKER = [0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28, 0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b];
  const dwg = (code: number, picture: Uint8Array) => {
    const at = 0x40;
    const file = Buffer.alloc(at + 21 + 9 + picture.length);
    file.write('AC1027'); file.writeUInt32LE(at, 0x0d); Buffer.from(MARKER).copy(file, at); file[at + 20] = 1; file[at + 21] = code; file.writeUInt32LE(at + 30, at + 22); file.writeUInt32LE(picture.length, at + 26); Buffer.from(picture).copy(file, at + 30);
    return new Blob([file]);
  };
  it('is read when there is one', async () => {
    const dib = new Uint8Array(40 + 4 * 4 * 4); new DataView(dib.buffer).setUint32(0, 40, true); new DataView(dib.buffer).setUint16(14, 32, true);
    const picture = await dwgPreview(dwg(2, dib));
    expect(picture?.type).toBe('image/bmp');
    expect(new TextDecoder().decode((await picture!.arrayBuffer()).slice(0, 2))).toBe('BM');
    expect((await dwgPreview(dwg(6, new Uint8Array(80))))?.type).toBe('image/png');
  });
  it('is quietly missing otherwise', async () => {
    expect(await dwgPreview(new Blob(['AC1027', new Uint8Array(500)]))).toBeNull();
    expect(await dwgPreview(new Blob(['AC']))).toBeNull();
    expect(withBitmapHeader(new Uint8Array(64).buffer)).toBeNull();
  });
});

describe('errors and fingerprints', () => {
  it('turns what browsers say into a known problem', () => {
    expect(errorCode(new AppError('zip_no_ifc'))).toBe('zip_no_ifc');
    expect(errorCode(new DOMException('x', 'QuotaExceededError'))).toBe('storage_full');
    expect(errorCode(new RangeError('Array buffer allocation failed'))).toBe('out_of_memory');
    expect(errorCode(new Error('whatever'))).toBe('unknown');
  });
  it('knows the same file under another name', async () => {
    expect(await fingerprint(named('a.ifc', IFC))).toBe(await fingerprint(named('b.ifc', IFC)));
    expect(await fingerprint(named('a.ifc', IFC))).not.toBe(await fingerprint(named('a.ifc', `${IFC} `)));
  });
});
