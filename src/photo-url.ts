import { useEffect, useMemo } from 'react';
import type { PhotoRecord } from './listing-record';
import { base64ToBytes } from './photo-geometry';

/** The stored display JPEG as a blob, byte for byte. Throws on malformed base64. */
export function photoBlob(photo: Pick<PhotoRecord, 'jpegBase64'>): Blob {
  return new Blob([base64ToBytes(photo.jpegBase64) as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
}

/**
 * A short-lived `blob:` address for a photo, created with the view and revoked when the
 * photo changes or the view unmounts. `null` when there is nothing to show or the stored
 * bytes are unreadable, so a caller shows a neutral placeholder instead of another photo.
 */
export function usePhotoUrl(source: Blob | Pick<PhotoRecord, 'jpegBase64'> | null): string | null {
  const url = useMemo(() => {
    if (source === null) return null;
    try {
      return URL.createObjectURL(source instanceof Blob ? source : photoBlob(source));
    } catch {
      return null;
    }
  }, [source]);
  useEffect(() => () => {
    if (url !== null) URL.revokeObjectURL(url);
  }, [url]);
  return url;
}
