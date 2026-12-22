/** Writes a simple A3 shop drawing as a PDF, by hand: enough of a sheet to test with, and to learn the app on. */
export interface DrawingOptions {
  mark: string; title: string; revision: string; profile: string; length: number; depth: number; upright?: boolean;
  /** Further pages with an enlarged end detail. */
  details?: number;
}

const [W, H] = [1190.55, 841.89];
const text = (x: number, y: number, size: number, value: string, font = 'F1') => `BT /${font} ${size} Tf ${x} ${y} Td (${value.replace(/([()\\])/g, '\\$1')}) Tj ET`;
const line = (x1: number, y1: number, x2: number, y2: number, width = 0.7) => `${width} w ${x1} ${y1} m ${x2} ${y2} l S`;
const box = (x: number, y: number, w: number, h: number, width = 0.7) => `${width} w ${x} ${y} ${w} ${h} re S`;

function circle(x: number, y: number, r: number): string {
  const k = r * 0.5523;
  return `0.7 w ${x + r} ${y} m ${x + r} ${y + k} ${x + k} ${y + r} ${x} ${y + r} c ${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y} c ${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r} c ${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y} c S`;
}

function dimension(x1: number, x2: number, y: number, label: string): string {
  const tick = (x: number) => line(x - 4, y - 4, x + 4, y + 4, 1.2);
  return [line(x1, y, x2, y), tick(x1), tick(x2), line(x1, y - 26, x1, y + 6, 0.35), line(x2, y - 26, x2, y + 6, 0.35), text((x1 + x2) / 2 - label.length * 3.6, y + 6, 13, label)].join('\n');
}

function frame(o: DrawingOptions, page: number, pages: number): string {
  const [x, y, w] = [W - 420, 34, 386];
  return [
    box(22, 22, W - 44, H - 44, 0.35), box(34, 34, W - 68, H - 68, 1.8), box(x, y, w, 118, 1.2), line(x, y + 78, x + w, y + 78), line(x, y + 38, x + w, y + 38), line(x + 250, y, x + 250, y + 78), line(x + 320, y + 38, x + 320, y + 78),
    text(x + 10, y + 92, 20, `${o.mark}  ${o.title}`, 'F2'), text(x + 10, y + 64, 8, 'PROJECT'), text(x + 10, y + 47, 13, '10417 Sample platform'), text(x + 260, y + 64, 8, 'REVISION'), text(x + 260, y + 47, 13, o.revision, 'F2'),
    text(x + 330, y + 64, 8, 'SHEET'), text(x + 330, y + 47, 13, `${page} / ${pages}`), text(x + 10, y + 24, 8, 'MATERIAL'), text(x + 10, y + 9, 12, `${o.profile}   S355JR`), text(x + 260, y + 24, 8, 'NOT A REAL DRAWING'), text(x + 260, y + 9, 12, 'Sample only'),
  ].join('\n');
}

function main(o: DrawingOptions): string {
  const scale = 900 / o.length;
  const [x, y] = [140, 520];
  const [w, h] = [o.length * scale, Math.max(24, o.depth * scale)];
  const holes = [0.012, 0.988].flatMap((at) => [0.25, 0.75].map((v) => circle(x + w * at, y + h * v, 2.6)));
  return [
    text(60, H - 80, 26, o.mark, 'F2'), text(60, H - 102, 13, `${o.profile}   L = ${o.length} mm   1 required`),
    box(x, y, w, h, 1.4), line(x, y + 4, x + w, y + 4), line(x, y + h - 4, x + w, y + h - 4), box(x - 6, y - 4, 6, h + 8, 1.2), box(x + w, y - 4, 6, h + 8, 1.2), ...holes,
    line(x + w / 2, y - 14, x + w / 2, y + h + 14, 0.35), dimension(x - 6, x + w + 6, y + h + 44, String(o.length)), dimension(x - 6, x + w / 2, y - 40, String(Math.round(o.length / 2))),
    // Section through the profile.
    box(200, 200, 120, 12, 1.4), box(200, 316, 120, 12, 1.4), box(256, 212, 8, 104, 1.4), dimension(200, 320, 350, 'b'), text(200, 170, 13, 'SECTION A-A'),
    box(480, 200, 110, 210, 1.4), ...[[505, 240], [565, 240], [505, 370], [565, 370]].map(([cx, cy]) => circle(cx, cy, 9)), text(480, 170, 13, 'END PLATE'),
    text(60, 92, 10, o.upright ? 'Shown lying down. Base plate at the left end.' : 'Seen from the south side. Weld all around, a = 4 mm.'),
  ].join('\n');
}

const detail = (o: DrawingOptions, page: number) => [
  text(60, H - 80, 26, `${o.mark}  detail ${page - 1}`, 'F2'), box(260, 260, 420, 300, 1.6), ...[[340, 340], [600, 340], [340, 480], [600, 480]].map(([x, y]) => circle(x, y, 22)),
  dimension(260, 680, 600, '400'), dimension(340, 600, 230, '260'), text(260, 190, 13, 'Holes 26 mm for M24 anchors'),
].join('\n');

export function drawingPdf(o: DrawingOptions): Uint8Array<ArrayBuffer> {
  const pages = 1 + (o.details ?? 0);
  const objects: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  const kids: string[] = [];
  for (let page = 1; page <= pages; page++) {
    const content = `0 0 0 RG 0 0 0 rg\n${frame(o, page, pages)}\n${page === 1 ? main(o) : detail(o, page)}`;
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objects.length} 0 R >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`;
  let out = '%PDF-1.4\n';
  const at = objects.map((body, i) => { const start = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return start; });
  const table = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
