/**
 * Adds a camera-style EXIF block to a JPEG: an orientation tag, an Artist string that
 * stands in for private text, and a GPS directory. Preparation must honour the orientation
 * and drop everything else, so a test can look for these markers in the stored bytes.
 */
export const privateExifMarker = 'PRIVATE-EXIF-MARKER-0001';

export function withExif(jpeg: Uint8Array, orientation: number, artist = privateExifMarker): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('Not a JPEG.');
  const text = new TextEncoder().encode(`${artist}\0`);
  const entries = 3;
  const ifd0 = 8;
  const ifd0Size = 2 + entries * 12 + 4;
  const artistAt = ifd0 + ifd0Size;
  const gpsAt = artistAt + text.length + (text.length % 2);
  const gpsSize = 2 + 12 + 4;
  const tiff = new Uint8Array(gpsAt + gpsSize);
  const view = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2a, 0x00]);
  view.setUint32(4, ifd0, true);
  view.setUint16(ifd0, entries, true);
  const entry = (index: number, tag: number, type: number, count: number, value: number) => {
    const at = ifd0 + 2 + index * 12;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    if (type === 3 && count === 1) view.setUint16(at + 8, value, true);
    else view.setUint32(at + 8, value, true);
  };
  entry(0, 0x0112, 3, 1, orientation); // Orientation
  entry(1, 0x013b, 2, text.length, artistAt); // Artist
  entry(2, 0x8825, 4, 1, gpsAt); // GPSInfo
  view.setUint32(ifd0 + 2 + entries * 12, 0, true);
  tiff.set(text, artistAt);
  view.setUint16(gpsAt, 1, true);
  view.setUint16(gpsAt + 2, 0x0001, true); // GPSLatitudeRef
  view.setUint16(gpsAt + 4, 2, true);
  view.setUint32(gpsAt + 6, 2, true);
  tiff.set([0x4e, 0x00], gpsAt + 10); // "N"
  view.setUint32(gpsAt + 14, 0, true);

  const payload = new Uint8Array([...new TextEncoder().encode('Exif\0\0'), ...tiff]);
  const segment = new Uint8Array(4 + payload.length);
  segment.set([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
  segment.set(payload, 4);
  const out = new Uint8Array(jpeg.length + segment.length);
  out.set(jpeg.subarray(0, 2));
  out.set(segment, 2);
  out.set(jpeg.subarray(2), 2 + segment.length);
  return out;
}

/** A JPEG header only: SOI, a baseline frame header with the given size, then EOI. Not decodable. */
export function jpegHeaderOnly(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9,
  ]);
}

/** True when JPEG bytes carry an APP1 (EXIF/XMP) segment before the image data. */
export function hasApp1(jpeg: Uint8Array): boolean {
  let at = 2;
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff) {
    const marker = jpeg[at + 1]!;
    if (marker === 0xe1) return true;
    if (marker === 0xda) return false;
    at += 2 + ((jpeg[at + 2]! << 8) | jpeg[at + 3]!);
  }
  return false;
}
