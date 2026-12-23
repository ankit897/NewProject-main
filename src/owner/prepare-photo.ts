/**
 * Turns the owner's chosen phone photo into the one display JPEG the catalogue stores.
 *
 * 1. Refuse an empty or oversized file before reading it, then read the header and refuse
 *    an unknown format, HEIC this browser can't decode, or too many pixels before decoding.
 * 2. Decode with the camera orientation applied, converted to sRGB.
 * 3. Draw at the planned size (one scale factor, long edge ≤ 1280 px, never enlarged, never
 *    cropped) onto an opaque sRGB canvas and re-encode as JPEG. Re-encoding from pixels
 *    drops the file name, EXIF, GPS and every other original metadata block.
 * 4. Aim for 180 KiB by stepping the quality down; accept up to 240 KiB; if even the lowest
 *    quality is too large, shrink further (still uniformly) and try again.
 *
 * Only the prepared JPEG leaves this module. Nothing is uploaded here.
 */
import { validatePhotoRecord, type PhotoRecord } from '../listing-record';
import {
  bytesToBase64,
  fitsPhotoLimit,
  headerProblem,
  maxInputBytes,
  orientedSize,
  photoProblems,
  planDisplaySize,
  readImageHeader,
  targetPhotoBytes,
  type Size,
} from '../photo-geometry';

export type PreparedPhoto =
  | { readonly ok: true; readonly photo: PhotoRecord; readonly jpeg: Blob }
  | { readonly ok: false; readonly problem: string };

export type PhotoPreparer = (file: Blob) => Promise<PreparedPhoto>;

const qualities = [0.86, 0.8, 0.72, 0.64, 0.56, 0.48] as const;
const shrinkSteps = 3;

function failed(problem: string): PreparedPhoto {
  return { ok: false, problem };
}

interface Surface {
  readonly context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  encode(quality: number): Promise<Blob | null>;
}

function surface(size: Size): Surface | null {
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
    if (!context) return null;
    return { context, encode: quality => canvas.convertToBlob({ type: 'image/jpeg', quality }).catch(() => null) };
  }
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
  if (!context) return null;
  return { context, encode: quality => new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality)) };
}

async function encodeAt(bitmap: ImageBitmap, size: Size): Promise<Blob | null> {
  const target = surface(size);
  if (!target) return null;
  const { context } = target;
  // An opaque white ground for transparent PNG/WebP areas; JPEG has no alpha.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, size.width, size.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  let fallback: Blob | null = null;
  for (const quality of qualities) {
    const blob = await target.encode(quality);
    if (!blob || blob.type !== 'image/jpeg') return null;
    if (blob.size <= targetPhotoBytes) return blob;
    if (fallback === null && fitsPhotoLimit(blob.size)) fallback = blob;
  }
  return fallback;
}

/** Prepares one display JPEG from a chosen file, or explains what to choose instead. */
export const prepareDisplayPhoto: PhotoPreparer = async file => {
  if (file.size === 0) return failed(photoProblems.unreadable);
  if (file.size > maxInputBytes) return failed(photoProblems.tooLarge);
  let header;
  try {
    header = readImageHeader(new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer()));
  } catch {
    return failed(photoProblems.unreadable);
  }
  const problem = headerProblem(header);
  if (problem !== null || header === null) return failed(problem ?? photoProblems.unreadable);
  if (typeof createImageBitmap !== 'function') return failed(photoProblems.unreadable);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', colorSpaceConversion: 'default', premultiplyAlpha: 'none' });
  } catch {
    return failed(photoProblems.unreadable);
  }
  try {
    const expected = orientedSize(header);
    // The decoder must agree with the header it was checked against.
    if (bitmap.width !== expected.width || bitmap.height !== expected.height) return failed(photoProblems.unreadable);
    let size: Size = planDisplaySize({ width: bitmap.width, height: bitmap.height });
    for (let step = 0; step <= shrinkSteps; step++) {
      const jpeg = await encodeAt(bitmap, size);
      if (jpeg) {
        const photo = validatePhotoRecord({
          jpegBase64: bytesToBase64(new Uint8Array(await jpeg.arrayBuffer())),
          width: size.width,
          height: size.height,
        });
        if (!photo.ok) return failed(photo.problem);
        return { ok: true, photo: photo.value, jpeg };
      }
      const longEdge = Math.floor(Math.max(size.width, size.height) * 0.8);
      if (longEdge < 1) break;
      size = planDisplaySize(size, longEdge);
    }
    return failed(photoProblems.stillTooLarge);
  } catch {
    return failed(photoProblems.unreadable);
  } finally {
    bitmap.close();
  }
};
