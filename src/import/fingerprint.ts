const WHOLE_FILE = 200 * 1024 * 1024;
const PIECE = 2 * 1024 * 1024;

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Recognises a file that is already in the library, whatever it is called now.
 * Only very large files are sampled instead of read in full.
 */
export async function fingerprint(file: Blob): Promise<string> {
  if (file.size <= WHOLE_FILE) return hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  const pieces: ArrayBuffer[] = [];
  for (let i = 0; i < 16; i++) {
    const at = Math.floor(((file.size - PIECE) * i) / 15);
    pieces.push(await file.slice(at, at + PIECE).arrayBuffer());
  }
  return `s${file.size}-${hex(await crypto.subtle.digest('SHA-256', await new Blob(pieces).arrayBuffer()))}`;
}
