/**
 * A DWG usually carries a small picture of itself, made by the program that
 * saved it. That picture can be read safely; the drawing's geometry cannot be
 * read without a licensed engine, and this app does not pretend otherwise.
 */
const MAX_PREVIEW = 4 * 1024 * 1024;
/** Opens the preview block in every DWG version. */
const MARKER = [0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28, 0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b];

export async function dwgPreview(file: Blob): Promise<Blob | null> {
  try {
    const head = new DataView(await file.slice(0, 32).arrayBuffer());
    const at = head.getUint32(0x0d, true);
    if (at < 0x15 || at + 32 > file.size) return null;
    const view = new DataView(await file.slice(at, at + 16 + 4 + 1 + 9 * 8).arrayBuffer());
    if (MARKER.some((byte, i) => view.getUint8(i) !== byte)) return null;
    const count = Math.min(view.getUint8(20), 8);
    for (let i = 0; i < count; i++) {
      const entry = 21 + i * 9;
      const [code, start, size] = [view.getUint8(entry), view.getUint32(entry + 1, true), view.getUint32(entry + 5, true)];
      if (size < 60 || size > MAX_PREVIEW || start + size > file.size) continue;
      const bytes = await file.slice(start, start + size).arrayBuffer();
      if (code === 6) return new Blob([bytes], { type: 'image/png' });
      if (code === 2) return withBitmapHeader(bytes);
    }
  } catch { /* a drawing without a readable preview simply gets an icon */ }
  return null;
}

/** The picture is stored as a bitmap without the 14-byte header every image reader expects. */
export function withBitmapHeader(dib: ArrayBuffer): Blob | null {
  const view = new DataView(dib);
  const headerSize = view.getUint32(0, true);
  if (headerSize < 40 || headerSize > 124) return null;
  const bits = view.getUint16(14, true);
  const used = view.getUint32(32, true);
  const colours = bits <= 8 ? (used || 1 << bits) : 0;
  const header = new DataView(new ArrayBuffer(14));
  header.setUint16(0, 0x4d42, true);
  header.setUint32(2, 14 + dib.byteLength, true);
  header.setUint32(10, 14 + headerSize + colours * 4, true);
  return new Blob([header.buffer as ArrayBuffer, dib], { type: 'image/bmp' });
}
