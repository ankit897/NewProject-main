import { parseCatalogueOrigin } from './catalogue-origin';

/**
 * One listing ID and one Bag Link shape for the whole catalogue. The link is built from the
 * configured HTTPS origin, never from the browser's current address, so a preview host, a
 * query string, a fragment or a later rename cannot change what a visitor copies.
 */

/** The single public route that names a listing. */
export const bagRoutePrefix = '/bag/';

const canonicalListingId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A placeholder, not a generated ID. */
const nilUuid = '00000000-0000-0000-0000-000000000000';

/** A canonical listing ID: one lowercase UUID, as generated for a new listing. */
export function isListingId(value: unknown): value is string {
  return typeof value === 'string' && canonicalListingId.test(value) && value !== nilUuid;
}

/**
 * Generates the one ID for a new listing. Call it when the owner starts the submission and
 * keep that ID for the whole submission, including a retry: it is never derived from a
 * name, a photo or a list position, and a used ID is never issued again.
 */
export function newListingId(): string {
  if (typeof globalThis.crypto?.randomUUID !== 'function') {
    throw new Error('This browser cannot generate a listing ID. Open the owner page over HTTPS or on loopback.');
  }
  return globalThis.crypto.randomUUID().toLowerCase();
}

/** The in-site path for a listing, for links the browser follows without leaving the app. */
export function bagPath(id: string): string {
  if (!isListingId(id)) throw new Error('A Bag Link names one listing by its lowercase UUID.');
  return bagRoutePrefix + id;
}

/**
 * The full Bag Link to display, copy and share. The build has already checked the origin;
 * the rehearsal preview origin is accepted here because only a rehearsal build can carry it.
 */
export function formatBagLink(catalogueOrigin: string, id: string): string {
  return parseCatalogueOrigin(catalogueOrigin, { rehearsal: true }) + bagPath(id);
}

/**
 * Reads the listing ID out of a visited path. Exactly one canonical segment follows
 * `/bag/`; anything else is unknown and shares the neutral unavailable screen.
 */
export function parseBagPath(pathname: string): string | null {
  if (!pathname.startsWith(bagRoutePrefix)) return null;
  const segment = pathname.slice(bagRoutePrefix.length);
  return isListingId(segment) ? segment : null;
}

/**
 * Reads the listing ID out of a complete Bag Link. Pass the configured origin to require
 * that link to belong to this catalogue. Credentials, a query string, a fragment or extra
 * path segments are not canonical, so they name no bag.
 */
export function parseBagLink(link: string, catalogueOrigin?: string): string | null {
  if (!URL.canParse(link)) return null;

  const url = new URL(link);
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
  if (url.search !== '' || url.hash !== '') return null;
  if (catalogueOrigin !== undefined && url.origin !== parseCatalogueOrigin(catalogueOrigin)) return null;

  return parseBagPath(url.pathname);
}
