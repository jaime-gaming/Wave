// Regenerates platforms/windows/Wave.Windows/Wave.ico from the same
// renderer the PWA icons use: the Wave glyph (the accent stroke) on the
// app's dark surface, full-bleed square, matching the web identity.
// Usage: node scripts/make-ico.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPng } from './make-icons.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'platforms/windows/Wave.Windows/Wave.ico');

// Same 512-square design as the web icons, normalized per size.
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const images = SIZES.map((size) =>
  renderPng({
    size,
    scale: 8,
    offsetX: 96,
    offsetY: 136,
    // Keep the stroke legible on the smallest targets.
    strokeWidth: size <= 32 ? 4.6 : 3.6,
  }),
);

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(images.length, 4);
const entries = [];
let offset = 6 + images.length * 16;
for (const png of images) {
  const size = png.readUInt32BE(16);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2); // palette
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(offset, 12);
  entries.push(entry);
  offset += png.length;
}
writeFileSync(OUT, Buffer.concat([header, ...entries, ...images]));
console.log(`platforms/windows/Wave.Windows/Wave.ico (${SIZES.join(', ')})`);
