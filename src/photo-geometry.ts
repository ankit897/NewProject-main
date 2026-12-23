/**
 * The pure half of display-photo preparation (Class 4): input bounds, a header reader that
 * finds a file's format, pixel size and camera orientation without decoding it, the resize
 * plan and an exact base64 round trip. The browser half in `owner/prepare-photo.ts` decodes,
 * draws and re-encodes; everything it decides comes from here, so the property tests can
 * check the decisions without a canvas. Nothing here touches the DOM or a network.
 */
import { maxDisplayLongEdgePixels, maxPhotoBase64Length } from './listing-record';

/** Refuse a chosen file above this many bytes before reading it. */
export const maxInputBytes = 25 * 1024 * 1024;
/** Refuse a source above this many decoded pixels before decoding it (about 50 MP). */
export const maxSourcePixels = 50_000_000;
/** The design aims each prepared display JPEG at 180 KiB. */
export const targetPhotoBytes = 180 * 1024;
/** And refuses one above 240 KiB, which is exactly `maxPhotoBase64Length` base64 characters. */
export const maxPhotoBytes = 240 * 1024;

export const photoProblems = {
  unreadable: 'We couldn’t read that photo. Choose a smaller JPEG, PNG or WebP.',
  tooLarge: 'That photo is too large. Choose a smaller JPEG, PNG or WebP.',
  heic: 'This phone saved the photo as HEIC, which this browser can’t prepare. Export it as a JPEG, then choose it again.',
  stillTooLarge: 'This photo stays above 240 KiB after preparing it. Choose a smaller JPEG, PNG or WebP.',
} as const;

export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'heic';

export interface ImageHeader {
  readonly format: ImageFormat;
  /** Pixel size as stored, before camera orientation. 0 × 0 for HEIC, which is never decoded. */
  readonly encodedWidth: number;
  readonly encodedHeight: number;
  /** EXIF orientation 1–8; 1 when absent. */
  readonly orientation: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

const ascii = (bytes: Uint8Array, start: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(start, start + length));

function exifOrientation(bytes: Uint8Array, start: number, end: number): number | undefined {
  if (end - start < 14 || ascii(bytes, start, 6) !== 'Exif\0\0') return undefined;
  const tiff = start + 6;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = ascii(bytes, tiff, 2);
  if (order !== 'II' && order !== 'MM') return undefined;
  const little = order === 'II';
  const directory = tiff + view.getUint32(tiff + 4, little);
  if (directory + 2 > end) return undefined;
  const entries = view.getUint16(directory, little);
  for (let entry = 0; entry < entries; entry++) {
    const at = directory + 2 + entry * 12;
    if (at + 12 > end) break;
    if (view.getUint16(at, little) === 0x0112) {
      const value = view.getUint16(at + 8, little);
      return value >= 1 && value <= 8 ? value : undefined;
    }
  }
  return undefined;
}

const jpegFrames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function readJpeg(bytes: Uint8Array): ImageHeader | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  let orientation = 1;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) { at++; continue; }
    const length = view.getUint16(at + 2);
    if (length < 2 || at + 2 + length > bytes.length) return null;
    if (marker === 0xe1) orientation = exifOrientation(bytes, at + 4, at + 2 + length) ?? orientation;
    if (jpegFrames.has(marker)) {
      if (length < 7) return null;
      const encodedHeight = view.getUint16(at + 5);
      const encodedWidth = view.getUint16(at + 7);
      return { format: 'jpeg', encodedWidth, encodedHeight, orientation };
    }
    if (marker === 0xda) return null; // scan data before any frame header
    at += 2 + length;
  }
  return null;
}

function readPng(bytes: Uint8Array): ImageHeader | null {
  if (bytes.length < 24 || ascii(bytes, 12, 4) !== 'IHDR') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { format: 'png', encodedWidth: view.getUint32(16), encodedHeight: view.getUint32(20), orientation: 1 };
}

function readWebp(bytes: Uint8Array): ImageHeader | null {
  if (bytes.length < 30) return null;
  const chunk = ascii(bytes, 12, 4);
  const at = 20;
  if (chunk === 'VP8 ') {
    if (bytes[at + 3] !== 0x9d || bytes[at + 4] !== 0x01 || bytes[at + 5] !== 0x2a) return null;
    const width = (bytes[at + 6]! | (bytes[at + 7]! << 8)) & 0x3fff;
    const height = (bytes[at + 8]! | (bytes[at + 9]! << 8)) & 0x3fff;
    return { format: 'webp', encodedWidth: width, encodedHeight: height, orientation: 1 };
  }
  if (chunk === 'VP8L') {
    if (bytes[at] !== 0x2f) return null;
    const b = (i: number) => bytes[at + 1 + i]!;
    const width = 1 + (b(0) | ((b(1) & 0x3f) << 8));
    const height = 1 + ((b(1) >> 6) | (b(2) << 2) | ((b(3) & 0x0f) << 10));
    return { format: 'webp', encodedWidth: width, encodedHeight: height, orientation: 1 };
  }
  if (chunk === 'VP8X') {
    const u24 = (i: number) => bytes[i]! | (bytes[i + 1]! << 8) | (bytes[i + 2]! << 16);
    return { format: 'webp', encodedWidth: 1 + u24(at + 4), encodedHeight: 1 + u24(at + 7), orientation: 1 };
  }
  return null;
}

const heicBrands = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'avif']);

/**
 * Reads the format, stored pixel size and EXIF orientation from a file's first bytes.
 * Returns `null` for anything that is not a JPEG, PNG, WebP or HEIC/HEIF container.
 */
export function readImageHeader(bytes: Uint8Array): ImageHeader | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return readJpeg(bytes);
  if (bytes.length >= 8 && ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return readPng(bytes);
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return readWebp(bytes);
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp' && heicBrands.has(ascii(bytes, 8, 4))) {
    return { format: 'heic', encodedWidth: 0, encodedHeight: 0, orientation: 1 };
  }
  return null;
}

/** The size a viewer shows after camera orientation: values 5–8 swap the axes. */
export function orientedSize(header: Pick<ImageHeader, 'encodedWidth' | 'encodedHeight' | 'orientation'>): Size {
  const swap = header.orientation >= 5 && header.orientation <= 8;
  return swap
    ? { width: header.encodedHeight, height: header.encodedWidth }
    : { width: header.encodedWidth, height: header.encodedHeight };
}

/** What to tell the owner about a header before anything is decoded, or `null` to go on. */
export function headerProblem(header: ImageHeader | null): string | null {
  if (header === null) return photoProblems.unreadable;
  if (header.format === 'heic') return photoProblems.heic;
  const { encodedWidth: width, encodedHeight: height } = header;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) return photoProblems.unreadable;
  if (width * height > maxSourcePixels) return photoProblems.tooLarge;
  return null;
}

/**
 * The display size for an oriented source: one scale factor on both axes, never above 1,
 * so the long edge is at most `longEdge` and nothing is cropped or enlarged. Each side is
 * rounded to whole pixels and kept at least 1.
 */
export function planDisplaySize(source: Size, longEdge: number = maxDisplayLongEdgePixels): Size & { readonly scale: number } {
  const { width, height } = source;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new Error('A source photo has whole, positive pixel dimensions.');
  }
  if (!Number.isSafeInteger(longEdge) || longEdge < 1) throw new Error('The long edge is a whole number of pixels.');
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    scale,
    width: Math.min(width, Math.max(1, Math.round(width * scale))),
    height: Math.min(height, Math.max(1, Math.round(height * scale))),
  };
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard, padded base64 of the exact bytes. */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const n = (a << 16) | (b << 8) | c;
    out += alphabet[(n >> 18) & 63]! + alphabet[(n >> 12) & 63]!;
    out += i + 1 < bytes.length ? alphabet[(n >> 6) & 63]! : '=';
    out += i + 2 < bytes.length ? alphabet[n & 63]! : '=';
  }
  return out;
}

const lookup = new Map([...alphabet].map((char, index) => [char, index]));

/** The exact bytes behind canonical, padded base64. Throws on anything else. */
export function base64ToBytes(text: string): Uint8Array {
  if (text.length % 4 !== 0) throw new Error('Base64 text comes in groups of four characters.');
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - padding);
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    const values = [0, 1, 2, 3].map(k => {
      const char = text[i + k]!;
      if (char === '=' && i + 4 === text.length && k >= 4 - padding) return 0;
      const value = lookup.get(char);
      if (value === undefined) throw new Error('Not base64 text.');
      return value;
    });
    const n = (values[0]! << 18) | (values[1]! << 12) | (values[2]! << 6) | values[3]!;
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  if (bytesToBase64(out) !== text) throw new Error('Not canonical base64 text.');
  return out;
}

/** True when a prepared JPEG fits the stored limit (and so the rules' base64 bound). */
export function fitsPhotoLimit(byteLength: number): boolean {
  return byteLength > 0 && Math.ceil(byteLength / 3) * 4 <= maxPhotoBase64Length;
}
