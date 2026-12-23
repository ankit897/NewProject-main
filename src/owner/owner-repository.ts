/**
 * The owner's catalogue changes and fresh reads against the Realtime Database.
 *
 * Writes go through the official database SDK as field-specific, multi-path updates, so
 * each operation touches only the paths it names:
 *
 * | Operation  | Paths written                                                         |
 * | ---------- | --------------------------------------------------------------------- |
 * | publish    | `bags/{id}` (always `Available`), `photos/{id}`, `published/{id}` = true |
 * | edit       | only the supplied `bags/{id}/name`, `bags/{id}/type`, `photos/{id}`    |
 * | setStock   | `bags/{id}/stock`                                                      |
 * | hide       | removes `published/{id}`                                               |
 * | restore    | `published/{id}` = true                                                |
 *
 * Every input is checked by the Class 2 plans before anything is sent, so a price in a
 * name or a malformed photo never reaches the network. The database rules decide who may
 * write; this module never decides permission itself.
 *
 * The SDK applies a write locally before the server answers, so success is reported only
 * from the server's acknowledgement. No answer within the timeout, or a dropped
 * connection, is `uncertain`: the write may or may not have landed. The caller then asks
 * for a fresh read and retries with the same ID or stock target, never a new ID.
 *
 * Fresh reads use the database REST API with the owner's ID token, not the SDK's `get()`.
 * While a write is pending, `get()` can answer from the SDK's local view, which already
 * includes that unconfirmed write. A REST response can only come from the server, and a
 * failed request is reported as still `uncertain`, never filled in from memory.
 *
 * This module is part of the owner chunk. Public reads never receive the owner's token.
 */
import type { Auth } from 'firebase/auth';
import { onValue, ref, update, type Database } from 'firebase/database';
import { isListingId } from '../bag-link';
import { databaseRestUrl, type DataTarget } from '../data-target';
import {
  checkStock,
  isPublishedMarker,
  publishedMarker,
  validateBagRecord,
  validatePhotoRecord,
  type BagRecord,
  type PhotoRecord,
  type StockState,
} from '../listing-record';
import { planEdit, planPublish, type EditPatch, type PublishInput } from '../listing-writes';
import { checkCampaignMessage, checkCampaignTitle, validateCampaignDetails, type CampaignDetails } from '../campaign-record';

/** The outcome of one write, as far as the server has told us. */
export type WriteResult =
  /** The server acknowledged the write. */
  | { readonly kind: 'confirmed' }
  /** Rejected locally before sending. Nothing reached the network. */
  | { readonly kind: 'invalid'; readonly problem: string }
  /** The server refused the write under its rules. Nothing changed. */
  | { readonly kind: 'denied'; readonly problem: string }
  /** The write definitely did not happen for another reason. */
  | { readonly kind: 'failed'; readonly problem: string }
  /** No acknowledgement: read fresh before retrying with the same ID or stock target. */
  | { readonly kind: 'uncertain'; readonly problem: string };

/** A read that counts only when the server answered it just now. */
export type FreshRead<T> =
  | { readonly kind: 'server'; readonly value: T }
  | { readonly kind: 'invalid'; readonly problem: string }
  | { readonly kind: 'denied'; readonly problem: string }
  /** The server could not be asked, so the state is still unknown. */
  | { readonly kind: 'uncertain'; readonly problem: string };

/** What the server holds for one listing ID right now, published or hidden. */
export interface StoredListing {
  readonly id: string;
  /** `null` when no bag record is stored under this ID. */
  readonly bag: BagRecord | null;
  /** `null` when no photo is stored under this ID. */
  readonly photo: PhotoRecord | null;
  /** The marker reads exactly `true`. */
  readonly published: boolean;
}

/** One row of the owner's private list. */
export interface ListingSummary {
  readonly id: string;
  readonly bag: BagRecord;
  readonly published: boolean;
}

/** What the server holds for the festival campaign right now. */
export interface StoredCampaign {
  readonly details: CampaignDetails | null;
  readonly poster: PhotoRecord | null;
  /** The marker reads exactly `true`: the campaign is on the Gallery. */
  readonly live: boolean;
}

export interface CampaignInput {
  readonly title: string;
  readonly message?: string;
  readonly poster: PhotoRecord;
}

/** Fields a campaign edit may change. `message: null` removes the message. */
export interface CampaignPatch {
  readonly title?: string;
  readonly message?: string | null;
  readonly poster?: PhotoRecord;
}

export interface OwnerRepository {
  publish(input: PublishInput): Promise<WriteResult>;
  edit(id: string, patch: EditPatch): Promise<WriteResult>;
  setStock(id: string, stock: StockState): Promise<WriteResult>;
  hide(id: string): Promise<WriteResult>;
  restore(id: string): Promise<WriteResult>;
  /** A fresh server read of one listing's record, photo and marker. */
  readListing(id: string): Promise<FreshRead<StoredListing>>;
  /** A fresh server read of every saved bag, hidden ones included, in ID order. */
  readListings(): Promise<FreshRead<ListingSummary[]>>;
  /** A fresh server read of one saved photo, hidden or not; `null` when none is stored. */
  readPhoto(id: string): Promise<FreshRead<PhotoRecord | null>>;
  /** Saves the poster, title and message and puts the campaign on the Gallery, in one write. */
  publishCampaign(input: CampaignInput): Promise<WriteResult>;
  /** Changes only the supplied campaign fields; never the marker. */
  editCampaign(patch: CampaignPatch): Promise<WriteResult>;
  /** Sets or removes only the campaign marker. Taking it down deletes nothing. */
  setCampaignLive(live: boolean): Promise<WriteResult>;
  /** A fresh server read of the saved campaign and its marker. */
  readCampaign(): Promise<FreshRead<StoredCampaign>>;
}

export interface OwnerRepositoryOptions {
  /** How long to wait for the server's acknowledgement before reporting `uncertain`. */
  readonly ackTimeoutMs?: number;
}

export const defaultAckTimeoutMs = 10_000;

const noAnswer = 'The catalogue hasn’t confirmed this change yet. Check the saved bag before trying again.';
const connectionDropped =
  'The connection dropped before the catalogue confirmed this change. Check the saved bag before trying again.';
const writeRefused = 'The catalogue refused this change. Sign in again as the owner, then try once more.';
const writeFailed = 'The catalogue didn’t save this change. Try again.';
const readRefused = 'The catalogue refused this read. Sign in again as the owner.';
const readUnreachable = 'We can’t reach the catalogue right now, so this is still unconfirmed. Try again.';
const readUnreadable = 'The saved record isn’t in the expected shape, so it can’t be confirmed.';

function errorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) return '';
  return String((error as { code: unknown }).code).toUpperCase();
}

/**
 * Sends one multi-path update and waits for the server's answer. A refusal under the
 * rules is `denied`; any other refusal is `failed`; silence or a dropped connection is
 * `uncertain`. A late answer after that is ignored here: the fresh read decides.
 */
function acknowledgedUpdate(
  database: Database,
  changes: Readonly<Record<string, unknown>>,
  timeoutMs: number,
): Promise<WriteResult> {
  return new Promise(resolve => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopWatching: (() => void) | undefined;
    const settle = (result: WriteResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        stopWatching?.();
      } catch {
        // A closed session has already dropped its listeners.
      }
      resolve(result);
    };

    try {
      timer = setTimeout(() => settle({ kind: 'uncertain', problem: noAnswer }), timeoutMs);

      // `.info/connected` is local to the SDK and sends nothing. A drop from connected to
      // disconnected while this write waits means the acknowledgement cannot arrive on it.
      let connected = false;
      stopWatching = onValue(ref(database, '.info/connected'), snapshot => {
        const now = snapshot.val() === true;
        if (connected && !now) settle({ kind: 'uncertain', problem: connectionDropped });
        connected = now;
      });
      if (settled) stopWatching();

      // A synchronous throw happens before anything is applied or sent.
      update(ref(database), { ...changes }).then(
        () => settle({ kind: 'confirmed' }),
        error => settle(errorCode(error) === 'PERMISSION_DENIED'
          ? { kind: 'denied', problem: writeRefused }
          : { kind: 'failed', problem: writeFailed }),
      );
    } catch {
      settle({ kind: 'failed', problem: writeFailed });
    }
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createOwnerRepository(
  target: DataTarget,
  auth: Auth,
  database: Database,
  options: OwnerRepositoryOptions = {},
): OwnerRepository {
  const ackTimeoutMs = options.ackTimeoutMs ?? defaultAckTimeoutMs;
  const write = (changes: Readonly<Record<string, unknown>>) => acknowledgedUpdate(database, changes, ackTimeoutMs);
  const invalid = (problem: string): WriteResult => ({ kind: 'invalid', problem });

  /** Reads each path from the server with the signed-in user's ID token, or reports why not. */
  async function freshValues(paths: readonly string[]): Promise<FreshRead<unknown[]>> {
    const user = auth.currentUser;
    if (!user) return { kind: 'denied', problem: readRefused };

    let token: string;
    try {
      token = await user.getIdToken();
    } catch {
      return { kind: 'uncertain', problem: readUnreachable };
    }

    try {
      const responses = await Promise.all(paths.map(path =>
        fetch(databaseRestUrl(target, path, { auth: token }), { cache: 'no-store', credentials: 'omit' })));
      if (responses.some(response => response.status === 401 || response.status === 403)) {
        return { kind: 'denied', problem: readRefused };
      }
      if (!responses.every(response => response.ok)) return { kind: 'uncertain', problem: readUnreachable };
      return { kind: 'server', value: await Promise.all(responses.map(response => response.json() as Promise<unknown>)) };
    } catch {
      return { kind: 'uncertain', problem: readUnreachable };
    }
  }

  return {
    publish(input) {
      const plan = planPublish(input);
      if (!plan.ok) return Promise.resolve(invalid(plan.problem));
      const { id, bag, photo } = plan.value;
      // One atomic multi-path update: all three paths land together, or none do.
      return write({ [`bags/${id}`]: bag, [`photos/${id}`]: photo, [`published/${id}`]: publishedMarker });
    },

    edit(id, patch) {
      if (!isListingId(id)) return Promise.resolve(invalid('Edit a saved listing by its listing id.'));
      const plan = planEdit(patch);
      if (!plan.ok) return Promise.resolve(invalid(plan.problem));

      const changes: Record<string, unknown> = {};
      if (plan.value.name !== undefined) changes[`bags/${id}/name`] = plan.value.name;
      if ('type' in plan.value) changes[`bags/${id}/type`] = plan.value.type ?? null; // null removes the type
      if (plan.value.photo !== undefined) changes[`photos/${id}`] = plan.value.photo;
      if (Object.keys(changes).length === 0) {
        return Promise.resolve(invalid('Change the name, type or photo before saving.'));
      }
      // Never the stock and never the marker, so an edit cannot undo a hide or a stock tap.
      return write(changes);
    },

    setStock(id, stock) {
      if (!isListingId(id)) return Promise.resolve(invalid('Set stock on a saved listing by its listing id.'));
      const checked = checkStock(stock);
      if (!checked.ok) return Promise.resolve(invalid(checked.problem));
      return write({ [`bags/${id}/stock`]: checked.value });
    },

    hide(id) {
      if (!isListingId(id)) return Promise.resolve(invalid('Hide a saved listing by its listing id.'));
      return write({ [`published/${id}`]: null });
    },

    restore(id) {
      if (!isListingId(id)) return Promise.resolve(invalid('Restore a saved listing by its listing id.'));
      return write({ [`published/${id}`]: publishedMarker });
    },

    async readListing(id) {
      if (!isListingId(id)) return { kind: 'invalid', problem: 'Check a saved listing by its listing id.' };
      const read = await freshValues([`bags/${id}`, `photos/${id}`, `published/${id}`]);
      if (read.kind !== 'server') return read;
      const [bagValue, photoValue, markerValue] = read.value;

      const bag = bagValue === null ? null : validateBagRecord(bagValue);
      const photo = photoValue === null ? null : validatePhotoRecord(photoValue);
      if ((bag && !bag.ok) || (photo && !photo.ok)) return { kind: 'uncertain', problem: readUnreadable };
      return {
        kind: 'server',
        value: {
          id,
          bag: bag?.ok ? bag.value : null,
          photo: photo?.ok ? photo.value : null,
          published: isPublishedMarker(markerValue),
        },
      };
    },

    publishCampaign(input) {
      const details = validateCampaignDetails(input.message === undefined ? { title: input.title } : { title: input.title, message: input.message });
      if (!details.ok) return Promise.resolve(invalid(details.problem));
      const poster = validatePhotoRecord(input.poster);
      if (!poster.ok) return Promise.resolve(invalid(poster.problem));
      return write({ 'campaign/details': details.value, 'campaign/poster': poster.value, 'campaign/live': true });
    },
    editCampaign(patch) {
      const changes: Record<string, unknown> = {};
      if (patch.title !== undefined) {
        const title = checkCampaignTitle(patch.title);
        if (!title.ok) return Promise.resolve(invalid(title.problem));
        changes['campaign/details/title'] = title.value;
      }
      if ('message' in patch) {
        if (patch.message === null || patch.message === undefined) changes['campaign/details/message'] = null;
        else {
          const message = checkCampaignMessage(patch.message);
          if (!message.ok) return Promise.resolve(invalid(message.problem));
          changes['campaign/details/message'] = message.value;
        }
      }
      if (patch.poster !== undefined) {
        const poster = validatePhotoRecord(patch.poster);
        if (!poster.ok) return Promise.resolve(invalid(poster.problem));
        changes['campaign/poster'] = poster.value;
      }
      if (Object.keys(changes).length === 0) return Promise.resolve(invalid('Change the title, message or poster before saving.'));
      return write(changes);
    },
    setCampaignLive(live) {
      return write({ 'campaign/live': live ? true : null });
    },
    async readCampaign() {
      const read = await freshValues(['campaign/details', 'campaign/poster', 'campaign/live']);
      if (read.kind !== 'server') return read;
      const [detailsValue, posterValue, liveValue] = read.value;
      const details = detailsValue === null ? null : validateCampaignDetails(detailsValue);
      const poster = posterValue === null ? null : validatePhotoRecord(posterValue);
      if ((details && !details.ok) || (poster && !poster.ok)) return { kind: 'uncertain', problem: readUnreadable };
      return {
        kind: 'server',
        value: { details: details?.ok ? details.value : null, poster: poster?.ok ? poster.value : null, live: liveValue === true },
      };
    },
    async readPhoto(id) {
      if (!isListingId(id)) return { kind: 'invalid', problem: 'Check a saved photo by its listing id.' };
      const read = await freshValues([`photos/${id}`]);
      if (read.kind !== 'server') return read;
      const [value] = read.value;
      if (value === null) return { kind: 'server', value: null };
      const photo = validatePhotoRecord(value);
      return photo.ok ? { kind: 'server', value: photo.value } : { kind: 'uncertain', problem: readUnreadable };
    },
    async readListings() {
      const read = await freshValues(['bags', 'published']);
      if (read.kind !== 'server') return read;
      const [bags, published] = read.value;

      const rows: ListingSummary[] = [];
      if (isPlainRecord(bags)) {
        for (const id of Object.keys(bags).sort()) {
          const bag = validateBagRecord(bags[id]);
          // The rules store only canonical IDs and well-formed records; skip anything else.
          if (!isListingId(id) || !bag.ok) continue;
          rows.push({ id, bag: bag.value, published: isPlainRecord(published) && isPublishedMarker(published[id]) });
        }
      }
      return { kind: 'server', value: rows };
    },
  };
}
