/**
 * The one loopback origin a rehearsal build may use (Class 6, Part A): the Vite preview of
 * `dist/` on this machine. Only `vite build --mode rehearsal` accepts it as a setting, so a
 * release build can never carry it; every other origin must be bare HTTPS.
 */
export const rehearsalCatalogueOrigin = 'http://127.0.0.1:4173';

/** Read a configured origin, never a browser URL or a bag path. */
export function parseCatalogueOrigin(value: string | undefined, options: { readonly rehearsal?: boolean } = {}): string {
  if (options.rehearsal && (value === rehearsalCatalogueOrigin || value === `${rehearsalCatalogueOrigin}/`)) {
    return rehearsalCatalogueOrigin;
  }
  if (!value || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(value) || !URL.canParse(value)) {
    throw new Error('Set VITE_CATALOGUE_ORIGIN to a bare HTTPS origin without credentials, path, query or fragment.');
  }
  return new URL(value).origin;
}
