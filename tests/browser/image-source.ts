import { readFileSync } from 'node:fs';

export interface ImageSource {
  readonly format: 'jpeg' | 'png';
  /** Dimensions as stored in the file, before camera orientation is applied. */
  readonly encoded: readonly [number, number];
  /** EXIF orientation, 1 when absent. Values 5-8 swap the axes for display. */
  readonly orientation: number;
  /** Dimensions a browser reports for the oriented image. */
  readonly oriented: readonly [number, number];
  readonly bytes: number;
}

function exifOrientation(file: Buffer, start: number, length: number): number | undefined {
  if (file.toString('latin1', start, start + 6) !== 'Exif\0\0') return undefined;
  const tiff = start + 6;
  const order = file.toString('latin1', tiff, tiff + 2);
  if (order !== 'II' && order !== 'MM') return undefined;
  const little = order === 'II';
  const short = (at: number) => (little ? file.readUInt16LE(at) : file.readUInt16BE(at));
  const long = (at: number) => (little ? file.readUInt32LE(at) : file.readUInt32BE(at));
  const directory = tiff + long(tiff + 4);
  const entries = short(directory);
  for (let entry = 0; entry < entries; entry++) {
    const at = directory + 2 + entry * 12;
    if (at + 12 > start + length) break;
    if (short(at) === 0x0112) return short(at + 8);
  }
  return undefined;
}

function readJpeg(file: Buffer): Omit<ImageSource, 'bytes' | 'oriented'> {
  const frames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let at = 2;
  let orientation = 1;
  let encoded: readonly [number, number] | undefined;
  while (at + 4 <= file.length && !(encoded && orientation !== 1)) {
    if (file[at] !== 0xff) throw new Error(`Not a JPEG marker at byte ${at}`);
    const marker = file[at + 1];
    if (marker === 0xff) { at++; continue; } // Fill byte
    const length = file.readUInt16BE(at + 2);
    if (frames.has(marker)) encoded ??= [file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)];
    if (marker === 0xe1) orientation = exifOrientation(file, at + 4, length) ?? orientation;
    if (marker === 0xda) break; // Start of scan: no more headers
    at += 2 + length;
  }
  if (!encoded) throw new Error('No JPEG frame header found');
  return { format: 'jpeg', encoded, orientation };
}

function readPng(file: Buffer): Omit<ImageSource, 'bytes' | 'oriented'> {
  if (file.toString('latin1', 12, 16) !== 'IHDR') throw new Error('No PNG header found');
  return { format: 'png', encoded: [file.readUInt32BE(16), file.readUInt32BE(20)], orientation: 1 };
}

/**
 * Read an image's real dimensions from its own bytes, so a browser check compares against
 * the source file instead of a number copied into a test.
 */
export function readImageSource(path: string): ImageSource {
  const file = readFileSync(path);
  const header = file.subarray(0, 8);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const read = header.equals(png) ? readPng(file) : readJpeg(file);
  const [width, height] = read.encoded;
  const oriented = read.orientation >= 5 && read.orientation <= 8 ? [height, width] : [width, height];
  return { ...read, oriented: oriented as [number, number], bytes: file.length };
}
