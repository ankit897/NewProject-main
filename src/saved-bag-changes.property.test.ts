/**
 * Property 2 for Class 2: an owner change touches exactly the field it names.
 *
 * The test drives the in-memory catalogue through randomized sequences of edit, set-stock,
 * hide and restore over several seeded bags, some of which share a name. A small independent
 * model records what each operation is supposed to change — one field assignment per
 * operation — and the catalogue is compared against that model after every step. Anything
 * the implementation moves beyond the named field shows up as a mismatch on some other bag,
 * some other field, the published index or the Bag Link.
 *
 * Everything runs in memory: no service, network, clock or emulator.
 */
import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  bagDetail,
  edit,
  emptyCatalogue,
  galleryCards,
  hide,
  ownerListing,
  ownerListings,
  photoDataUrl,
  publish,
  publishedIds,
  restore,
  setStock,
  type Catalogue,
  type EditPatch,
} from './catalogue';
import { formatBagLink, isListingId } from './bag-link';
import {
  maxDisplayLongEdgePixels,
  maxNameLength,
  maxTypeLength,
  stockStates,
  type BagRecord,
  type PhotoRecord,
  type RecordCheck,
  type StockState,
} from './listing-record';

/** A retained seed, so a reported counterexample replays exactly. */
const PROPERTY_SEED = 20_261_220;

/** One configured catalogue origin, so a Bag Link varies only with the listing id. */
const catalogueOrigin = 'https://loop-index.example.invalid';

// ------------------------------------------------------------------ generators

const letters = 'abcdefghijklmnopqrstuvwxyz';
const letterArbitrary = fc.constantFrom(...letters.split(''));
const innerCharacterArbitrary = fc.constantFrom(...`${letters} -`.split(''));

/**
 * Listing text whose trimmed length is exactly `length`, built from letters, spaces and
 * hyphens. Every price pattern the record validator rejects needs a digit beside a currency
 * mark or a price word, so text drawn from this alphabet is always accepted — which keeps
 * the sequence about field isolation instead of rejection. Property 3 covers rejection.
 */
function bodyOfLength(length: number): fc.Arbitrary<string> {
  if (length <= 1) return letterArbitrary;
  return fc
    .tuple(
      letterArbitrary,
      fc.array(innerCharacterArbitrary, { minLength: length - 2, maxLength: length - 2 }),
      letterArbitrary,
    )
    .map(([first, middle, last]) => `${first}${middle.join('')}${last}`);
}

/** A submitted name, sometimes padded, with the 1 and 60 character boundaries well covered. */
const nameArbitrary: fc.Arbitrary<string> = fc
  .record({
    body: fc.oneof(
      { weight: 3, arbitrary: fc.constantFrom(1, 2, maxNameLength - 1, maxNameLength).chain(bodyOfLength) },
      { weight: 2, arbitrary: fc.integer({ min: 1, max: maxNameLength }).chain(bodyOfLength) },
    ),
    // The owner's padding is trimmed before storage, so a padded rename is the same record.
    lead: fc.constantFrom('', ' ', '  '),
    trail: fc.constantFrom('', ' '),
  })
  .map(({ body, lead, trail }) => `${lead}${body}${trail}`);

/** A short bag category, at both ends of the permitted length. */
const typeArbitrary: fc.Arbitrary<string> = fc.oneof(
  { weight: 2, arbitrary: fc.constantFrom('Tote', 'Clutch', 'Crossbody') },
  { weight: 1, arbitrary: fc.constantFrom(1, maxTypeLength).chain(bodyOfLength) },
);

/**
 * A prepared display photo. `FF D8 FF` is the JPEG start-of-image, which base64 encodes to
 * the `/9j/` prefix the photo validator requires; the random tail tells one prepared photo
 * from another so a replaced photo is visible.
 */
const photoArbitrary: fc.Arbitrary<PhotoRecord> = fc
  .record({
    tail: fc.uint8Array({ minLength: 1, maxLength: 24 }),
    width: fc.integer({ min: 1, max: maxDisplayLongEdgePixels }),
    height: fc.integer({ min: 1, max: maxDisplayLongEdgePixels }),
  })
  .map(({ tail, width, height }) => ({
    jpegBase64: Buffer.from([0xff, 0xd8, 0xff, ...tail]).toString('base64'),
    width,
    height,
  }));

const stockArbitrary: fc.Arbitrary<StockState> = fc.constantFrom(...stockStates);

/** `fc.uuid({ version: 4 })` yields the lowercase canonical form, never the nil placeholder. */
const listingIdArbitrary = fc.uuid({ version: 4 });

/** One saved listing to start from, published or hidden, in either stock state. */
interface SeedBag {
  readonly id: string;
  /** Takes the scenario's shared name instead of its own, so bags can share a name. */
  readonly useSharedName: boolean;
  readonly name: string;
  readonly type: string | null;
  readonly photo: PhotoRecord;
  readonly stock: StockState;
  readonly published: boolean;
}

const seedBagArbitrary: fc.Arbitrary<SeedBag> = fc.record({
  id: listingIdArbitrary,
  useSharedName: fc.boolean(),
  name: nameArbitrary,
  type: fc.option(typeArbitrary, { nil: null }),
  photo: photoArbitrary,
  stock: stockArbitrary,
  published: fc.boolean(),
});

/**
 * Which fields one edit supplies. `keep` leaves the key out of the patch entirely; `clear`
 * sends the design's `type: null` to remove the optional bag type.
 */
interface EditPlan {
  readonly name: string | null;
  readonly typeChange: 'keep' | 'clear' | 'set';
  readonly typeValue: string;
  readonly photo: PhotoRecord | null;
}

const editPlanArbitrary: fc.Arbitrary<EditPlan> = fc.record({
  name: fc.option(nameArbitrary, { nil: null }),
  typeChange: fc.constantFrom('keep' as const, 'clear' as const, 'set' as const),
  typeValue: typeArbitrary,
  photo: fc.option(photoArbitrary, { nil: null }),
});

/** `target` indexes the seeded bags; it is reduced modulo the number actually seeded. */
type Operation =
  | ({ readonly kind: 'edit'; readonly target: number } & EditPlan)
  | { readonly kind: 'set-stock'; readonly target: number; readonly stock: StockState }
  | { readonly kind: 'hide'; readonly target: number }
  | { readonly kind: 'restore'; readonly target: number };

const targetArbitrary = fc.nat({ max: 15 });

const operationArbitrary: fc.Arbitrary<Operation> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc
      .tuple(targetArbitrary, editPlanArbitrary)
      .map(([target, plan]): Operation => ({ kind: 'edit', target, ...plan })),
  },
  {
    weight: 3,
    arbitrary: fc
      .tuple(targetArbitrary, stockArbitrary)
      .map(([target, stock]): Operation => ({ kind: 'set-stock', target, stock })),
  },
  { weight: 2, arbitrary: targetArbitrary.map((target): Operation => ({ kind: 'hide', target })) },
  { weight: 2, arbitrary: targetArbitrary.map((target): Operation => ({ kind: 'restore', target })) },
);

const scenarioArbitrary = fc.record({
  seeds: fc.uniqueArray(seedBagArbitrary, { minLength: 2, maxLength: 5, selector: seed => seed.id }),
  sharedName: nameArbitrary,
  operations: fc.array(operationArbitrary, { minLength: 1, maxLength: 12 }),
  lateEdit: editPlanArbitrary,
  lateTarget: targetArbitrary,
});

// ----------------------------------------------------------------- the model

/** What the catalogue is supposed to hold: one field assignment per owner operation. */
interface ModelBag {
  name: string;
  type: string | undefined;
  stock: StockState;
  photo: PhotoRecord;
  published: boolean;
}

function expectOk(result: RecordCheck<Catalogue>): Catalogue {
  if (!result.ok) throw new Error(`expected an accepted change, got: ${result.problem}`);
  return result.value;
}

/** The stored record for a model bag, with no `type` key at all when the type is absent. */
function expectedBagRecord(bag: ModelBag): BagRecord {
  return bag.type === undefined
    ? { name: bag.name, stock: bag.stock }
    : { name: bag.name, type: bag.type, stock: bag.stock };
}

function buildPatch(plan: EditPlan): EditPatch {
  return {
    ...(plan.name === null ? {} : { name: plan.name }),
    ...(plan.typeChange === 'keep' ? {} : { type: plan.typeChange === 'clear' ? null : plan.typeValue }),
    ...(plan.photo === null ? {} : { photo: plan.photo }),
  };
}

function applyToCatalogue(catalogue: Catalogue, id: string, operation: Operation): RecordCheck<Catalogue> {
  switch (operation.kind) {
    case 'edit':
      return edit(catalogue, id, buildPatch(operation));
    case 'set-stock':
      return setStock(catalogue, id, operation.stock);
    case 'hide':
      return hide(catalogue, id);
    case 'restore':
      return restore(catalogue, id);
  }
}

/** The intended change, and nothing else: each branch assigns only the fields it names. */
function applyToModel(bag: ModelBag, operation: Operation): void {
  switch (operation.kind) {
    case 'edit':
      if (operation.name !== null) bag.name = operation.name.trim();
      if (operation.typeChange === 'clear') bag.type = undefined;
      if (operation.typeChange === 'set') bag.type = operation.typeValue.trim();
      if (operation.photo !== null) bag.photo = operation.photo;
      return;
    case 'set-stock':
      bag.stock = operation.stock;
      return;
    case 'hide':
      bag.published = false;
      return;
    case 'restore':
      bag.published = true;
      return;
  }
}

function seedCatalogue(
  seeds: readonly SeedBag[],
  sharedName: string,
): { catalogue: Catalogue; model: Map<string, ModelBag> } {
  let catalogue = emptyCatalogue();
  const model = new Map<string, ModelBag>();

  for (const seed of seeds) {
    const name = seed.useSharedName ? sharedName : seed.name;
    catalogue = expectOk(
      publish(catalogue, {
        id: seed.id,
        name,
        ...(seed.type === null ? {} : { type: seed.type }),
        photo: seed.photo,
      }),
    );
    // Publish always starts Available and published; reach the other states the owner's way.
    if (seed.stock !== 'Available') catalogue = expectOk(setStock(catalogue, seed.id, seed.stock));
    if (!seed.published) catalogue = expectOk(hide(catalogue, seed.id));

    model.set(seed.id, {
      name: name.trim(),
      type: seed.type === null ? undefined : seed.type.trim(),
      stock: seed.stock,
      photo: seed.photo,
      published: seed.published,
    });
  }

  return { catalogue, model };
}

/** Two catalogues hold the same listings, the same published index and the same public cards. */
function expectSameCatalogue(actual: Catalogue, expected: Catalogue): void {
  expect(ownerListings(actual)).toStrictEqual(ownerListings(expected));
  expect(publishedIds(actual)).toStrictEqual(publishedIds(expected));
  expect(galleryCards(actual, catalogueOrigin)).toStrictEqual(galleryCards(expected, catalogueOrigin));
}

/**
 * The catalogue holds exactly what the model says, publicly and privately, and every listing
 * still answers to the Bag Link formatted for it before the sequence began.
 */
function expectMatchesModel(
  catalogue: Catalogue,
  model: ReadonlyMap<string, ModelBag>,
  links: ReadonlyMap<string, string>,
): void {
  const savedIds = [...model.keys()].sort();
  const livePublishedIds = publishedIds(catalogue);
  const cards = galleryCards(catalogue, catalogueOrigin);

  // No operation deletes a saved bag or photo, and the index holds only the live ids.
  expect(ownerListings(catalogue).map(listing => listing.id)).toStrictEqual(savedIds);
  expect(livePublishedIds).toStrictEqual(savedIds.filter(id => model.get(id)!.published));
  expect(cards.map(card => card.id)).toStrictEqual(livePublishedIds);

  for (const [id, expectedBag] of model) {
    const listing = ownerListing(catalogue, id);
    expect(listing).toBeDefined();
    expect(listing!.id).toBe(id);
    expect(listing!.bag).toStrictEqual(expectedBagRecord(expectedBag));
    expect(listing!.photo).toStrictEqual(expectedBag.photo);
    expect(listing!.published).toBe(expectedBag.published);

    const detail = bagDetail(catalogue, catalogueOrigin, id);
    if (!expectedBag.published) {
      expect(detail).toBeNull();
      continue;
    }

    expect(detail).not.toBeNull();
    expect(detail!.id).toBe(id);
    expect(detail!.name).toBe(expectedBag.name);
    expect(detail!.stock).toBe(expectedBag.stock);
    expect(detail!.photo.src).toBe(photoDataUrl(expectedBag.photo));
    // The id and its Bag Link are identical at every step of the sequence.
    expect(detail!.bagLink).toBe(links.get(id));
    expect(cards.find(card => card.id === id)).toStrictEqual(detail);
  }
}

// --------------------------------------------------------------- the property

/** **Validates: Requirements 3.3, 4.1, 4.2, 4.3, 4.5** */
it('Feature: bag-showcase, Property 2: Stock and visibility change independently', () => {
  // Keep fc.assert unwrapped so a failure retains fast-check's seed and shrink path for replay.
  fc.assert(
    fc.property(scenarioArbitrary, scenario => {
      const { catalogue: seeded, model } = seedCatalogue(scenario.seeds, scenario.sharedName);
      const ids = scenario.seeds.map(seed => seed.id);
      // One Bag Link per listing, formatted once, to compare against after every operation.
      const links = new Map(ids.map(id => [id, formatBagLink(catalogueOrigin, id)]));
      for (const id of ids) expect(isListingId(id)).toBe(true);

      let catalogue = seeded;
      expectMatchesModel(catalogue, model, links);

      for (const operation of scenario.operations) {
        const id = ids[operation.target % ids.length]!;
        const before = catalogue;

        catalogue = expectOk(applyToCatalogue(before, id, operation));
        applyToModel(model.get(id)!, operation);

        // Only the fields this operation names changed, on this listing only.
        expectMatchesModel(catalogue, model, links);
        for (const other of ids) {
          if (other === id) continue;
          expect(ownerListing(catalogue, other)).toStrictEqual(ownerListing(before, other));
        }

        // Writing the same stock target again has the same effect as writing it once.
        if (operation.kind === 'set-stock') {
          expectSameCatalogue(expectOk(setStock(catalogue, id, operation.stock)), catalogue);
        }

        if (model.get(id)!.published) {
          // Hide moves only the marker; restoring with no edit in between recovers everything.
          const hidden = expectOk(hide(catalogue, id));
          expect(ownerListing(hidden, id)!.published).toBe(false);
          expect(ownerListing(hidden, id)!.bag).toStrictEqual(ownerListing(catalogue, id)!.bag);
          expect(ownerListing(hidden, id)!.photo).toStrictEqual(ownerListing(catalogue, id)!.photo);
          expect(bagDetail(hidden, catalogueOrigin, id)).toBeNull();
          expectSameCatalogue(expectOk(restore(hidden, id)), catalogue);
        } else {
          // Restore sets only the marker back, over the saved record and photo.
          const shown = expectOk(restore(catalogue, id));
          expect(ownerListing(shown, id)!.bag).toStrictEqual(ownerListing(catalogue, id)!.bag);
          expect(ownerListing(shown, id)!.photo).toStrictEqual(ownerListing(catalogue, id)!.photo);
          expect(bagDetail(shown, catalogueOrigin, id)!.bagLink).toBe(links.get(id));
          expectSameCatalogue(expectOk(hide(shown, id)), catalogue);
        }
      }

      // An intentional edit made while the bag is hidden survives restoration.
      const lateId = ids[scenario.lateTarget % ids.length]!;
      const beforeLateEdit = catalogue;
      const hidden = model.get(lateId)!.published ? expectOk(hide(beforeLateEdit, lateId)) : beforeLateEdit;
      const editedWhileHidden = expectOk(edit(hidden, lateId, buildPatch(scenario.lateEdit)));

      expect(ownerListing(editedWhileHidden, lateId)!.published).toBe(false);
      expect(bagDetail(editedWhileHidden, catalogueOrigin, lateId)).toBeNull();

      const restored = expectOk(restore(editedWhileHidden, lateId));
      const restoredBag = model.get(lateId)!;
      applyToModel(restoredBag, { kind: 'edit', target: scenario.lateTarget, ...scenario.lateEdit });
      restoredBag.published = true;

      // The edit is live at the unchanged Bag Link, with the stock the bag had before hiding.
      expectMatchesModel(restored, model, links);
      for (const other of ids) {
        if (other === lateId) continue;
        expect(ownerListing(restored, other)).toStrictEqual(ownerListing(beforeLateEdit, other));
      }
    }),
    { numRuns: 100, seed: PROPERTY_SEED, verbose: true },
  );
});
