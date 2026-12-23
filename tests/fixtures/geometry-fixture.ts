import { deflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * A synthetic, non-photographic image used only to check layout geometry at an extreme
 * aspect ratio. It is generated, never a bag photograph, so it carries no approval limits.
 * PNG keeps the writer dependency-free: zlib ships with Node and the pixels stay exact.
 */
export const tallGeometryFixture = {
  path: 'practice/photos/tall-ratio.png',
  width: 240,
  height: 1680,
} as const;

const crcTable = Uint32Array.from({ length: 256 }, (_unused, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(bytes: Buffer): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, checksum]);
}

/** Banded pattern with distinct end markers, so a crop, stretch or flip is visible. */
function pixels(width: number, height: number): Buffer {
  const rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const start = y * (1 + width * 3) + 1;
    const band = Math.floor(y / 60) % 2 === 0;
    for (let x = 0; x < width; x++) {
      const marker = (y < 80 && x < 80) || (y >= height - 80 && x >= width - 80);
      const [red, green, blue] = marker ? [33, 27, 39] : band ? [202, 245, 91] : [251, 247, 238];
      rows[start + x * 3] = red;
      rows[start + x * 3 + 1] = green;
      rows[start + x * 3 + 2] = blue;
    }
  }
  return rows;
}

function encodePng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits per channel, truecolour, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels(width, height), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Write the fixture when it is missing or stale. Safe to call repeatedly. */
export function writeTallGeometryFixture(): string {
  const { path, width, height } = tallGeometryFixture;
  const wanted = encodePng(width, height);
  try {
    if (readFileSync(path).equals(wanted)) return path;
  } catch {
    // Not written yet.
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, wanted);
  return path;
}
