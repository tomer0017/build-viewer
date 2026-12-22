import { Unzip, UnzipInflate } from 'fflate';
import { AppError } from '../domain/errors.ts';
import { LIMITS } from './limits.ts';

/**
 * Takes the IFC out of an IFCZIP. Output is counted while it is produced, so a
 * small file that would grow without end is stopped at the limit, whatever
 * sizes it claims in its headers.
 */
export function extractIfc(zip: Uint8Array, maxBytes: number = LIMITS.ifcBytes): Uint8Array {
  if (zip.length < 22 || zip[0] !== 0x50 || zip[1] !== 0x4b) throw new AppError('zip_invalid');
  const allowed = Math.min(maxBytes, Math.max(zip.length * LIMITS.zipRatio, 1024 * 1024));

  let chunks: Uint8Array[] = [];
  let size = 0;
  let entries = 0;
  let taken = false;
  let finished = false;
  let failure: unknown = null;

  const reader = new Unzip((file) => {
    if (++entries > LIMITS.zipEntries) throw new AppError('zip_too_large');
    const name = file.name.replace(/\\/g, '/');
    const hidden = name.startsWith('__MACOSX/') || (name.split('/').pop() ?? '').startsWith('.');
    if (taken || hidden || !/\.ifc$/i.test(name)) return;
    taken = true;
    if (file.originalSize !== undefined && file.originalSize > allowed) throw new AppError('zip_too_large');
    file.ondata = (error, chunk, final) => {
      // The reader catches whatever is thrown below and hands it back here: keep the first reason.
      if (error) { failure ??= error; return; }
      size += chunk.length;
      if (size > allowed) { chunks = []; throw new AppError('zip_too_large'); }
      chunks.push(chunk);
      if (final) finished = true;
    };
    file.start();
  });
  reader.register(UnzipInflate);

  try {
    // Small bites: one step can grow a thousand times before its size can be checked.
    const step = 32 * 1024;
    for (let at = 0; at < zip.length && !finished && !failure; at += step) reader.push(zip.subarray(at, at + step), at + step >= zip.length);
  } catch (error) { failure ??= error; }
  if (failure) throw failure instanceof AppError ? failure : new AppError('zip_invalid', String(failure));
  if (!taken) throw new AppError(entries === 0 ? 'zip_invalid' : 'zip_no_ifc');
  if (!finished) throw new AppError('zip_invalid', 'ended early');

  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}
