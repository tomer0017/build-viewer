// Draws the icon files from the logo. Run by hand (npm run brand) when the logo changes; the results are committed.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const out = path.resolve(import.meta.dirname, '..', '..', 'public');
const mark = `<path d="M27 10h8l5-4H18z" fill="#F26A1B"/><path d="M8 10h25v7h-8.5v15H33v7H8v-7h8.5V17H8z" fill="#fff"/><path d="M33 10l7-4v7l-7 4zM33 32l7-4v7l-7 4z" fill="#F26A1B"/><path d="M24.5 17l4.500-2.600h3L33 17zM24.5 17v15l4-2.300V17z" fill="#9DB4CC"/>`;
/** @param {number} scale how much of the square the drawing takes @param {number} round corner radius in 48ths */
const icon = (scale, round) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="${round}" fill="#12355B"/><g transform="translate(24 24) scale(${scale}) translate(-24 -22.5)">${mark}</g></svg>`;
const png = (svg, size) => sharp(Buffer.from(svg), { density: (72 * size) / 48 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** An .ico file is a small list of pictures; browsers accept PNG inside it. */
function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, data }, i) => {
    const entry = 6 + i * 16;
    head.writeUInt8(size, entry); head.writeUInt8(size, entry + 1); head.writeUInt16LE(1, entry + 4); head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(data.length, entry + 8); head.writeUInt32LE(at, entry + 12);
    at += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

const plain = icon(1, 7);
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
fs.writeFileSync(path.join(out, 'icon.svg'), plain);
fs.writeFileSync(path.join(out, 'favicon.ico'), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(plain, size) })))));
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), await png(icon(0.92, 0), 180));
for (const size of [192, 512]) fs.writeFileSync(path.join(out, 'icons', `icon-${size}.png`), await png(plain, size));
fs.writeFileSync(path.join(out, 'icons', 'maskable-512.png'), await png(icon(0.72, 0), 512));
console.log('icons written to public/');
