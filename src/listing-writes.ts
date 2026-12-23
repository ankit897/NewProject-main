/**
 * What an owner's publish or edit is allowed to write, checked before anything is stored.
 * Class 2's in-memory catalogue applies these plans to its maps; Class 3's database
 * repository sends the same plans as one multi-path update. The record checks themselves
 * live in `listing-record.ts`, and `database.rules.json` enforces the same shapes on the
 * server, so there is no third copy of the validation.
 *
 * Nothing here reads a catalogue, contacts a service or keeps state.
 */
import { isListingId } from './bag-link';
import {
  checkBagName,
  checkBagType,
  validateBagRecord,
  validatePhotoRecord,
  type BagRecord,
  type PhotoRecord,
  type RecordCheck,
} from './listing-record';

const rejected = (problem: string): RecordCheck<never> => ({ ok: false, problem });

/** The only keys a new-listing submission carries. A `stock` or `price` key is not one. */
export const publishInputKeys = ['id', 'name', 'type', 'photo'] as const;

/** The owner's new-listing submission: a fresh ID, a short name, an optional type and a prepared photo. */
export interface PublishInput {
  readonly id: string;
  readonly name: string;
  readonly type?: string;
  readonly photo: PhotoRecord;
}

/** One publish writes exactly these, together, under one new ID: the bag, its photo and the marker. */
export interface PublishPlan {
  readonly id: string;
  /** Always `Available`: a submission cannot choose its stock. */
  readonly bag: BagRecord;
  readonly photo: PhotoRecord;
}

/**
 * Checks a new-listing submission and returns what one atomic publish writes. An invalid
 * name or photo, a non-canonical ID or any extra field (such as a price) rejects the
 * whole submission.
 *
 * `isInUse` lets a store that can see its saved IDs refuse a reused one. The database
 * repository cannot check that atomically, so it passes nothing: the ID is generated
 * fresh for each submission, and sending the same ID again is a retry of that same
 * submission, never a new listing.
 */
export function planPublish(input: unknown, isInUse: (id: string) => boolean = () => false): RecordCheck<PublishPlan> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return rejected('A new listing needs a fresh id, a short name and a prepared photo.');
  }
  const record = input as Record<string, unknown>;

  const extra = Object.keys(record).find(key => !(publishInputKeys as readonly string[]).includes(key));
  if (extra !== undefined) {
    return rejected(`A new listing takes only ${publishInputKeys.join(', ')}. Remove “${extra}”.`);
  }

  const rawId: unknown = record.id;
  if (!isListingId(rawId)) return rejected('Start a new listing with one freshly generated lowercase UUID.');
  const id = rawId;
  if (isInUse(id)) return rejected('This listing id is already in use. Generate a new id for a new listing.');

  const bag = validateBagRecord({
    name: record.name,
    ...(record.type === undefined ? {} : { type: record.type }),
    stock: 'Available',
  });
  if (!bag.ok) return bag;

  const photo = validatePhotoRecord(record.photo);
  if (!photo.ok) return photo;

  return { ok: true, value: Object.freeze({ id, bag: bag.value, photo: photo.value }) };
}

/** The fields an edit may change. `type: null` removes the optional bag type. */
export interface EditPatch {
  readonly name?: string;
  readonly type?: string | null;
  readonly photo?: PhotoRecord;
}

/**
 * The checked fields one edit changes, and only those. An absent key means “leave it as it
 * is”; `type: null` means “remove the bag type”. Stock and the published marker can never
 * appear here.
 */
export interface EditPlan {
  readonly name?: string;
  readonly type?: string | null;
  readonly photo?: PhotoRecord;
}

/**
 * Checks the supplied fields of an edit on their own, so no stored record is needed. A
 * name or type that reads as a price, or a malformed photo, rejects the whole edit.
 */
export function planEdit(patch: EditPatch): RecordCheck<EditPlan> {
  const changes: { name?: string; type?: string | null; photo?: PhotoRecord } = {};

  // A missing name keeps the saved one, exactly as `patch.name ?? saved.name` would.
  if (patch.name !== undefined && patch.name !== null) {
    const name = checkBagName(patch.name);
    if (!name.ok) return name;
    changes.name = name.value;
  }

  if ('type' in patch) {
    if (patch.type === undefined || patch.type === null) {
      changes.type = null;
    } else {
      const type = checkBagType(patch.type);
      if (!type.ok) return type;
      changes.type = type.value;
    }
  }

  if (patch.photo !== undefined) {
    const photo = validatePhotoRecord(patch.photo);
    if (!photo.ok) return photo;
    changes.photo = photo.value;
  }

  return { ok: true, value: Object.freeze(changes) };
}
