import { useEffect, useState } from 'react';
import type { PhotoRecord } from './listing-record';
import { base64ToBytes } from './photo-geometry';

/** The stored display JPEG as a blob, byte for byte. Throws on malformed base64. */
export function photoBlob(photo: Pick<PhotoRecord, 'jpegBase64'>): Blob {
  return new Blob([base64ToBytes(photo.jpegBase64) as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
}

/**
 * A short-lived `blob:` address for a photo, revoked when the photo changes or the view
 * unmounts. `null` while there is nothing to show, or when the stored bytes are unreadable,
 * so a caller can show a neutral placeholder instead of another photo.
 */
export function usePhotoUrl(source: Blob | Pick<PhotoRecord, 'jpegBase64'> | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (source === null) {
      setUrl(null);
      return;
    }
    let created: string;
    try {
      created = URL.createObjectURL(source instanceof Blob ? source : photoBlob(source));
    } catch {
      setUrl(null);
      return;
    }
    setUrl(created);
    return () => {
      URL.revokeObjectURL(created);
    };
  }, [source]);
  return url;
}
