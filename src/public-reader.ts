/**
 * The visitor's reads (Class 5): plain, anonymous Realtime Database REST requests at the
 * data target. Every request uses `cache: 'no-store'` and `credentials: 'omit'` and never
 * carries an ID token, even in the owner's own browser. Nothing is kept between calls: no
 * stored catalogue, service worker or offline fallback.
 *
 * - `/published.json` gives IDs only; they are sorted so every visitor sees one order.
 * - A card reads its named bag and photo. A denied read means the bag was hidden since the
 *   index was read, so the card is left out.
 * - A detail checks its marker first. If a named read is then denied, the marker is checked
 *   again: hidden now means unavailable, anything else is a service error. A failure is
 *   never evidence that a bag sold out.
 *
 * This module stays in the main bundle and imports no Firebase code.
 */
import { isListingId } from './bag-link';
import { databaseRestUrl, type DataTarget } from './data-target';
import { validateCampaignDetails, type Campaign } from './campaign-record';
import { validateBagRecord, validatePhotoRecord, type PhotoRecord, type StockState } from './listing-record';

/** What a visitor may see of one bag. `photo` is `null` when the stored image data is unusable. */
export interface VisitorListing {
  readonly id: string;
  readonly name: string;
  readonly stock: StockState;
  readonly photo: PhotoRecord | null;
}

export type IndexRead = { readonly kind: 'ids'; readonly ids: readonly string[] } | { readonly kind: 'error' };

export type ListingRead =
  | { readonly kind: 'listing'; readonly listing: VisitorListing }
  /** Hidden, unknown or malformed: one neutral result with nothing about the bag. */
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'error' };

export type CampaignRead =
  | { readonly kind: 'campaign'; readonly campaign: Campaign }
  /** Taken down, never saved or unreadable: the Gallery simply shows no campaign. */
  | { readonly kind: 'none' }
  | { readonly kind: 'error' };

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

export interface PublicReader {
  readIndex(signal?: AbortSignal): Promise<IndexRead>;
  /** A gallery card: the bag was in the index just now. */
  readCard(id: string, signal?: AbortSignal): Promise<ListingRead>;
  /** A detail page opened by its Bag Link. */
  readDetail(id: string, signal?: AbortSignal): Promise<ListingRead>;
  /** The festival campaign, only while its marker reads true. */
  readCampaign(signal?: AbortSignal): Promise<CampaignRead>;
}

type Answer = { readonly kind: 'value'; readonly value: unknown } | { readonly kind: 'denied' } | { readonly kind: 'error' };

const requestInit = (signal?: AbortSignal): RequestInit => ({
  method: 'GET',
  cache: 'no-store',
  credentials: 'omit',
  redirect: 'error',
  referrerPolicy: 'no-referrer',
  ...(signal ? { signal } : {}),
});

export function createPublicReader(target: DataTarget, fetcher: Fetcher = (input, init) => fetch(input, init)): PublicReader {
  async function get(path: string, signal?: AbortSignal): Promise<Answer> {
    let response: Response;
    try {
      response = await fetcher(databaseRestUrl(target, path), requestInit(signal));
    } catch {
      return { kind: 'error' };
    }
    if (response.status === 401 || response.status === 403) return { kind: 'denied' };
    if (!response.ok) return { kind: 'error' };
    try {
      return { kind: 'value', value: await response.json() as unknown };
    } catch {
      return { kind: 'error' };
    }
  }

  async function readRecords(id: string, signal?: AbortSignal): Promise<ListingRead | 'denied'> {
    const [bag, photo] = await Promise.all([get(`bags/${id}`, signal), get(`photos/${id}`, signal)]);
    if (bag.kind === 'error' || photo.kind === 'error') return { kind: 'error' };
    if (bag.kind === 'denied' || photo.kind === 'denied') return 'denied';
    if (bag.value === null || photo.value === null) return { kind: 'unavailable' };
    const checkedBag = validateBagRecord(bag.value);
    if (!checkedBag.ok) return { kind: 'unavailable' };
    const checkedPhoto = validatePhotoRecord(photo.value);
    return {
      kind: 'listing',
      listing: { id, name: checkedBag.value.name, stock: checkedBag.value.stock, photo: checkedPhoto.ok ? checkedPhoto.value : null },
    };
  }

  async function markerIsTrue(id: string, signal?: AbortSignal): Promise<boolean | 'error'> {
    const marker = await get(`published/${id}`, signal);
    if (marker.kind !== 'value') return 'error';
    return marker.value === true;
  }

  return {
    async readIndex(signal) {
      const index = await get('published', signal);
      if (index.kind !== 'value') return { kind: 'error' };
      if (index.value === null) return { kind: 'ids', ids: [] };
      if (typeof index.value !== 'object' || Array.isArray(index.value)) return { kind: 'error' };
      const ids = Object.entries(index.value as Record<string, unknown>)
        .filter(([id, marker]) => isListingId(id) && marker === true)
        .map(([id]) => id)
        .sort();
      return { kind: 'ids', ids };
    },
    async readCard(id, signal) {
      if (!isListingId(id)) return { kind: 'unavailable' };
      const read = await readRecords(id, signal);
      return read === 'denied' ? { kind: 'unavailable' } : read;
    },
    async readCampaign(signal) {
      const live = await get('campaign/live', signal);
      if (live.kind !== 'value') return { kind: 'error' };
      if (live.value !== true) return { kind: 'none' };
      const [details, poster] = await Promise.all([get('campaign/details', signal), get('campaign/poster', signal)]);
      if (details.kind === 'error' || poster.kind === 'error') return { kind: 'error' };
      // Taken down while loading: show nothing rather than a partial campaign.
      if (details.kind === 'denied' || poster.kind === 'denied') return { kind: 'none' };
      const checkedDetails = validateCampaignDetails(details.value);
      const checkedPoster = validatePhotoRecord(poster.value);
      if (!checkedDetails.ok || !checkedPoster.ok) return { kind: 'none' };
      return { kind: 'campaign', campaign: { details: checkedDetails.value, poster: checkedPoster.value } };
    },
    async readDetail(id, signal) {
      if (!isListingId(id)) return { kind: 'unavailable' };
      const before = await markerIsTrue(id, signal);
      if (before === 'error') return { kind: 'error' };
      if (!before) return { kind: 'unavailable' };
      const read = await readRecords(id, signal);
      if (read !== 'denied') return read;
      // Hidden while loading, or a refusal for another reason: ask the marker again.
      const after = await markerIsTrue(id, signal);
      if (after === 'error') return { kind: 'error' };
      return after ? { kind: 'error' } : { kind: 'unavailable' };
    },
  };
}
