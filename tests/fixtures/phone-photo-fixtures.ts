import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { jpegHeaderOnly, withExif } from './exif-jpeg';

/**
 * Files for the phone-form checks, written into the ignored `practice/photos/` folder.
 * The rotated copy adds a camera EXIF block (orientation 6, a private text marker and a
 * GPS directory) to the landscape practice photo, so preparation must turn it upright
 * and drop every metadata byte. The rest are not images at all, or only claim to be.
 */
export const phonePhotoFixtures = {
  portrait: join('practice', 'photos', 'bag1.jpg'),
  landscape: join('practice', 'photos', 'bag2.jpg'),
  rotated: join('practice', 'photos', 'rotated-exif.jpg'),
  notAnImage: join('practice', 'photos', 'not-a-photo.jpg'),
  heic: join('practice', 'photos', 'camera-roll.heic'),
  hugePixels: join('practice', 'photos', 'huge-pixels.jpg'),
  hugeFile: join('practice', 'photos', 'huge-file.jpg'),
} as const;

function writeIfChanged(path: string, bytes: Uint8Array): void {
  try {
    if (readFileSync(path).equals(Buffer.from(bytes))) return;
  } catch {
    // Not written yet.
  }
  writeFileSync(path, bytes);
}

export function writePhonePhotoFixtures(): void {
  mkdirSync(join('practice', 'photos'), { recursive: true });
  writeIfChanged(phonePhotoFixtures.rotated, withExif(readFileSync(phonePhotoFixtures.landscape), 6));
  writeIfChanged(phonePhotoFixtures.notAnImage, new TextEncoder().encode('These are notes, not a photo.\n'));
  const ascii = (text: string) => [...text].map(char => char.charCodeAt(0));
  writeIfChanged(phonePhotoFixtures.heic, new Uint8Array([0, 0, 0, 24, ...ascii('ftypheic'), 0, 0, 0, 0, ...ascii('mif1heic'), ...new Array(64).fill(0)]));
  // A header that claims 12000 × 9000 pixels: refused before any decode.
  writeIfChanged(phonePhotoFixtures.hugePixels, jpegHeaderOnly(12_000, 9_000));
  // 26 MB that starts like a JPEG: refused by size before it is read.
  const huge = new Uint8Array(26 * 1024 * 1024);
  huge.set(jpegHeaderOnly(4000, 3000));
  writeIfChanged(phonePhotoFixtures.hugeFile, huge);
}
