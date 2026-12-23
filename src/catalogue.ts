/**
 * The in-memory catalogue for Class 2: the owner's saved bags and photos, plus the single
 * published index that decides what a visitor may read. It mirrors the three database
 * locations from the design — `/bags/{id}`, `/photos/{id}` and `/published/{id}` — so the
 * owner operations and public projections here behave exactly as the later rules-backed
 * store must. Nothing in this module contacts a service, a network or a clock.
 *
 * Every operation is pure: it returns a fresh catalogue (or a problem) and never mutates
 * the one passed in. A rejected publish therefore leaves no half-created listing behind,
 * and a property test can replay a whole sequence of operations without hidden state.
 */
import { checkStock, type BagRecord, type PhotoRecord, type RecordCheck, type StockState } from './listing-record';
import { formatBagLink } from './bag-link';
import { planEdit, planPublish, type EditPatch } from './listing-writes';
import type { ShellInputs, ShellSlot } from './shell-inputs';

// The submission shapes are shared with the database repository; Class 2 code imports them here.
export { publishInputKeys, type EditPatch, type PublishInput } from './listing-writes';

/**
 * The whole stored tree. `published` holds listing IDs only — never a name, a photo or a
 * stock value — so every public field is read back from the named bag and photo records.
 */
export interface Catalogue {
  readonly bags: ReadonlyMap<string, BagRecord>;
  readonly photos: ReadonlyMap<string, PhotoRecord>;
  readonly published: ReadonlySet<string>;
}

/** A fresh, empty catalogue. Each call returns its own containers for test isolation. */
export function emptyCatalogue(): Catalogue {
  return { bags: new Map(), photos: new Map(), published: new Set() };
}

const accepted = (value: Catalogue): RecordCheck<Catalogue> => ({ ok: true, value });
const rejected = (problem: string): RecordCheck<Catalogue> => ({ ok: false, problem });

function withEntry<V>(source: ReadonlyMap<string, V>, id: string, value: V): Map<string, V> {
  const next = new Map(source);
  next.set(id, value);
  return next;
}

function withMarker(source: ReadonlySet<string>, id: string, present: boolean): Set<string> {
  const next = new Set(source);
  if (present) next.add(id);
  else next.delete(id);
  return next;
}

/**
 * Publish a complete listing in one atomic step: the bag (always `Available`), its photo
 * and the published marker appear together under the same new ID, or nothing does. An
 * invalid name or photo, a non-canonical or already-used ID, or any extra field (such as a
 * price) rejects the whole submission and leaves the catalogue untouched.
 */
export function publish(catalogue: Catalogue, input: unknown): RecordCheck<Catalogue> {
  const plan = planPublish(
    input,
    id => catalogue.bags.has(id) || catalogue.photos.has(id) || catalogue.published.has(id),
  );
  if (!plan.ok) return plan;
  const { id, bag, photo } = plan.value;

  // One atomic multi-path write: bag, photo and marker together under the same ID.
  return accepted({
    bags: withEntry(catalogue.bags, id, bag),
    photos: withEntry(catalogue.photos, id, photo),
    published: withMarker(catalogue.published, id, true),
  });
}

/**
 * Change only the supplied name, type or photo of a saved listing. Stock and the published
 * marker are never touched, so an edit made while a bag is hidden survives untouched until
 * the bag is restored. A name or type that reads as a price, or a malformed photo, rejects
 * the edit and leaves the listing exactly as it was.
 */
export function edit(catalogue: Catalogue, id: string, patch: EditPatch): RecordCheck<Catalogue> {
  const current = catalogue.bags.get(id);
  if (!current) return rejected('Edit a saved listing. This id has no bag to change.');

  const plan = planEdit(patch);
  if (!plan.ok) return plan;
  const changes = plan.value;

  const name = changes.name ?? current.name;
  const type = 'type' in changes ? (changes.type ?? undefined) : current.type;
  const stock = current.stock; // never reset stock
  const bag: BagRecord = Object.freeze(type === undefined ? { name, stock } : { name, type, stock });
  const photos = changes.photo === undefined ? catalogue.photos : withEntry(catalogue.photos, id, changes.photo);

  // The published marker is left exactly as it was.
  return accepted({ bags: withEntry(catalogue.bags, id, bag), photos, published: catalogue.published });
}

/**
 * Set a saved listing's stock to exactly the intended value, even while it is hidden.
 * Writing the same value again has no further effect, so a retried tap cannot flip a bag
 * back. The photo, type and published marker are left alone.
 */
export function setStock(catalogue: Catalogue, id: string, stock: StockState): RecordCheck<Catalogue> {
  const current = catalogue.bags.get(id);
  if (!current) return rejected('Set stock on a saved listing. This id has no bag.');
  const checked = checkStock(stock);
  if (!checked.ok) return checked;
  if (current.stock === checked.value) return accepted(catalogue); // idempotent: the same target cannot flip it back
  const bag = Object.freeze({ ...current, stock: checked.value });
  return accepted({ ...catalogue, bags: withEntry(catalogue.bags, id, bag) });
}

/** Remove only the published marker. The saved bag and photo stay in place for a later restore. */
export function hide(catalogue: Catalogue, id: string): RecordCheck<Catalogue> {
  if (!catalogue.bags.has(id)) return rejected('Hide a saved listing. This id has no bag.');
  if (!catalogue.published.has(id)) return accepted(catalogue); // already hidden
  return accepted({ ...catalogue, published: withMarker(catalogue.published, id, false) });
}

/** Set the published marker again, but only for a listing whose bag and photo are both saved. */
export function restore(catalogue: Catalogue, id: string): RecordCheck<Catalogue> {
  if (!catalogue.bags.has(id) || !catalogue.photos.has(id)) {
    return rejected('Restore needs the saved bag and its photo. This listing is incomplete.');
  }
  if (catalogue.published.has(id)) return accepted(catalogue); // already published
  return accepted({ ...catalogue, published: withMarker(catalogue.published, id, true) });
}

/** The owner's full view of one saved listing, published or hidden. */
export interface OwnerListing {
  readonly id: string;
  readonly bag: BagRecord;
  readonly photo: PhotoRecord;
  readonly published: boolean;
}

/** Read one saved listing by ID, or `undefined` when no complete bag and photo are stored. */
export function ownerListing(catalogue: Catalogue, id: string): OwnerListing | undefined {
  const bag = catalogue.bags.get(id);
  const photo = catalogue.photos.get(id);
  if (!bag || !photo) return undefined;
  return { id, bag, photo, published: catalogue.published.has(id) };
}

/** Every saved listing, hidden ones included, in a deterministic ID order. */
export function ownerListings(catalogue: Catalogue): OwnerListing[] {
  const listings: OwnerListing[] = [];
  for (const id of [...catalogue.bags.keys()].sort()) {
    const listing = ownerListing(catalogue, id);
    if (listing) listings.push(listing);
  }
  return listings;
}

/** The photo as a visitor receives it: a self-contained display source and its pixel size. */
export interface PublicPhoto {
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

/** Everything public about one listing, and nothing else: no price, notes or account data. */
export interface PublicListing {
  readonly id: string;
  readonly name: string;
  readonly stock: StockState;
  readonly bagLink: string;
  readonly photo: PublicPhoto;
}

/** A stored display JPEG as a self-contained source, so the exact bytes travel with the view. */
export function photoDataUrl(photo: PhotoRecord): string {
  return `data:image/jpeg;base64,${photo.jpegBase64}`;
}

function isComplete(catalogue: Catalogue, id: string): boolean {
  return catalogue.bags.has(id) && catalogue.photos.has(id);
}

/** The published listing IDs in a stable order. A remembered ID appears only while it is live. */
export function publishedIds(catalogue: Catalogue): string[] {
  return [...catalogue.published].filter(id => isComplete(catalogue, id)).sort();
}

function project(catalogue: Catalogue, origin: string, id: string): PublicListing {
  const bag = catalogue.bags.get(id)!;
  const photo = catalogue.photos.get(id)!;
  return {
    id,
    name: bag.name,
    stock: bag.stock,
    bagLink: formatBagLink(origin, id),
    photo: { src: photoDataUrl(photo), width: photo.width, height: photo.height, alt: bag.name },
  };
}

/** One public card per published listing, built from the named records, in a stable order. */
export function galleryCards(catalogue: Catalogue, origin: string): PublicListing[] {
  return publishedIds(catalogue).map(id => project(catalogue, origin, id));
}

/**
 * The public detail for one ID, or `null` when the bag is hidden or unknown. Both cases
 * return the same empty result with no echoed ID, so a hidden link is indistinguishable
 * from one that never existed.
 */
export function bagDetail(catalogue: Catalogue, origin: string, id: string): PublicListing | null {
  if (!catalogue.published.has(id) || !isComplete(catalogue, id)) return null;
  return project(catalogue, origin, id);
}

/** The published listings as the read-only view slots the fixture screens already render. */
export function toShellSlots(catalogue: Catalogue, origin: string): ShellSlot[] {
  return galleryCards(catalogue, origin).map(card => ({
    id: card.id,
    name: card.name,
    stock: card.stock,
    photo: { src: card.photo.src, alt: card.photo.alt },
  }));
}

/** Drive the existing App shell from a catalogue: only published listings become slots. */
export function toShellInputs(catalogue: Catalogue, origin: string, extras?: Omit<ShellInputs, 'slots'>): ShellInputs {
  return { ...extras, slots: toShellSlots(catalogue, origin) };
}
