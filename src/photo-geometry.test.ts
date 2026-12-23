import { expect, it } from 'vitest';
import { jpegHeaderOnly, withExif } from '../tests/fixtures/exif-jpeg';
import { maxPhotoBase64Length } from './listing-record';
import {
  base64ToBytes,
  bytesToBase64,
  fitsPhotoLimit,
  headerProblem,
  maxPhotoBytes,
  maxSourcePixels,
  orientedSize,
  photoProblems,
  planDisplaySize,
  readImageHeader,
} from './photo-geometry';

const ascii = (text: string) => [...text].map(char => char.charCodeAt(0));

it('reads a JPEG frame size and its EXIF orientation without decoding', () => {
  const plain = readImageHeader(jpegHeaderOnly(4032, 3024));
  expect(plain).toEqual({ format: 'jpeg', encodedWidth: 4032, encodedHeight: 3024, orientation: 1 });
  const rotated = readImageHeader(withExif(jpegHeaderOnly(4032, 3024), 6));
  expect(rotated).toEqual({ format: 'jpeg', encodedWidth: 4032, encodedHeight: 3024, orientation: 6 });
  expect(orientedSize(rotated!)).toEqual({ width: 3024, height: 4032 });
  expect(orientedSize({ ...rotated!, orientation: 3 })).toEqual({ width: 4032, height: 3024 });
});

it('reads PNG, the three WebP headers and recognises HEIC', () => {
  const png = new Uint8Array([0x89, ...ascii('PNG\r\n\x1a\n'), 0, 0, 0, 13, ...ascii('IHDR'), 0, 0, 0x07, 0x80, 0, 0, 0x04, 0x38, 8, 6, 0, 0, 0]);
  expect(readImageHeader(png)).toMatchObject({ format: 'png', encodedWidth: 1920, encodedHeight: 1080 });
  const riff = (chunk: string, body: number[]) =>
    new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(chunk), 0, 0, 0, 0, ...body, ...new Array(20).fill(0)]);
  expect(readImageHeader(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0x80, 0x02, 0xe0, 0x01])))
    .toMatchObject({ format: 'webp', encodedWidth: 640, encodedHeight: 480 });
  // VP8L packs (width-1) and (height-1) into 14 bits each: 640 × 480.
  const w = 639, h = 479;
  const bits = w | (h << 14);
  expect(readImageHeader(riff('VP8L', [0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >> 24) & 255])))
    .toMatchObject({ format: 'webp', encodedWidth: 640, encodedHeight: 480 });
  expect(readImageHeader(riff('VP8X', [0, 0, 0, 0, 0x7f, 0x02, 0x00, 0xdf, 0x01, 0x00])))
    .toMatchObject({ format: 'webp', encodedWidth: 640, encodedHeight: 480 });
  const heic = new Uint8Array([0, 0, 0, 24, ...ascii('ftypheic'), 0, 0, 0, 0, ...ascii('mif1heic')]);
  expect(readImageHeader(heic)?.format).toBe('heic');
  expect(headerProblem(readImageHeader(heic))).toBe(photoProblems.heic);
});

it('refuses unknown bytes and too many pixels before decoding', () => {
  expect(readImageHeader(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  expect(headerProblem(null)).toBe(photoProblems.unreadable);
  expect(headerProblem(readImageHeader(jpegHeaderOnly(0, 100)))).toBe(photoProblems.unreadable);
  expect(headerProblem(readImageHeader(jpegHeaderOnly(9000, 6000)))).toBe(photoProblems.tooLarge);
  expect(9000 * 6000).toBeGreaterThan(maxSourcePixels);
  expect(headerProblem(readImageHeader(jpegHeaderOnly(8000, 6000)))).toBeNull();
});

it('plans one uniform downscale to a 1280 px long edge and never enlarges', () => {
  expect(planDisplaySize({ width: 3508, height: 4961 })).toMatchObject({ width: 905, height: 1280 });
  expect(planDisplaySize({ width: 1895, height: 2843 })).toMatchObject({ width: 853, height: 1280 });
  expect(planDisplaySize({ width: 800, height: 600 })).toMatchObject({ width: 800, height: 600, scale: 1 });
  expect(planDisplaySize({ width: 20_000, height: 1 })).toMatchObject({ width: 1280, height: 1 });
  expect(() => planDisplaySize({ width: 0, height: 10 })).toThrow();
});

it('round-trips bytes through base64 exactly and bounds the stored size', () => {
  expect(bytesToBase64(new TextEncoder().encode('Man'))).toBe('TWFu');
  expect(bytesToBase64(new TextEncoder().encode('Ma'))).toBe('TWE=');
  expect(bytesToBase64(new Uint8Array([0xff, 0xd8, 0xff]))).toBe('/9j/');
  expect([...base64ToBytes('TWE=')]).toEqual([77, 97]);
  expect(() => base64ToBytes('TWE')).toThrow();
  expect(() => base64ToBytes('TW=E')).toThrow();
  expect(() => base64ToBytes('TWF=')).toThrow(); // non-canonical padding bits
  expect(fitsPhotoLimit(maxPhotoBytes)).toBe(true);
  expect(Math.ceil(maxPhotoBytes / 3) * 4).toBe(maxPhotoBase64Length);
  expect(fitsPhotoLimit(maxPhotoBytes + 1)).toBe(false);
});
