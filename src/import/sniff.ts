import { AppError } from '../domain/errors.ts';
import { LIMITS } from './limits.ts';

export type DocumentKind = 'ifc' | 'pdf' | 'dwg';
export type SourceFormat = 'ifc' | 'ifczip' | 'pdf' | 'dwg';

const latin = new TextDecoder('latin1');

export function formatFromName(fileName: string): SourceFormat | null {
  const extension = /\.([a-z0-9]+)[\u200e\u200f\u202a-\u202e\u2066-\u2069]*$/i.exec(fileName)?.[1].toLowerCase();
  return extension === 'ifc' || extension === 'ifczip' || extension === 'pdf' || extension === 'dwg' ? extension : null;
}

export function kindOf(format: SourceFormat): DocumentKind { return format === 'ifczip' ? 'ifc' : format; }

/** The name says what a file should be; its first bytes say what it is. Both have to agree. */
export async function checkFile(file: Blob & { name: string }): Promise<SourceFormat> {
  const format = formatFromName(file.name);
  if (!format) throw new AppError('unsupported_type');
  if (file.size === 0) throw new AppError('empty_file');
  const limit = format === 'pdf' ? LIMITS.pdfBytes : format === 'dwg' ? LIMITS.dwgBytes : LIMITS.ifcBytes;
  if (file.size > limit) throw new AppError('too_large');

  const head = latin.decode(await file.slice(0, 2048).arrayBuffer());
  switch (format) {
    case 'ifc': if (!head.includes('ISO-10303-21')) throw new AppError('not_ifc'); break;
    case 'ifczip': if (!head.startsWith('PK')) throw new AppError('zip_invalid'); break;
    case 'pdf': if (!head.includes('%PDF-')) throw new AppError('pdf_invalid'); break;
    case 'dwg': if (!/^AC(1\.|10)/.test(head)) throw new AppError('dwg_invalid'); break;
  }
  return format;
}

/** Checks the beginning and the end of an IFC before it is converted, and returns its schema. */
export function checkIfc(start: Uint8Array, end: Uint8Array = start): string {
  const head = latin.decode(start.subarray(0, 256 * 1024));
  if (!head.includes('ISO-10303-21')) throw new AppError('not_ifc');
  // A cut-off download still opens, with steel missing. On site that is worse than an error.
  if (!latin.decode(end.subarray(Math.max(0, end.length - 64 * 1024))).includes('END-ISO-10303-21')) throw new AppError('ifc_truncated');
  const schema = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(head)?.[1].toUpperCase() ?? '';
  if (!/^IFC(2X3|4)/.test(schema)) throw new AppError('ifc_schema', schema);
  return schema;
}
