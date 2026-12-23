/** Read a configured origin, never a browser URL or a bag path. */
export function parseCatalogueOrigin(value: string | undefined): string {
  if (!value || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(value) || !URL.canParse(value)) {
    throw new Error('Set VITE_CATALOGUE_ORIGIN to a bare HTTPS origin without credentials, path, query or fragment.');
  }
  return new URL(value).origin;
}
