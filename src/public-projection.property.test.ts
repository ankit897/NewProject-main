import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  bagDetail,
  edit,
  emptyCatalogue,
  galleryCards,
  hide,
  ownerListing,
  photoDataUrl,
  publish,
  publishedIds,
  restore,
  setStock,
  toShellSlots,
  type Catalogue,
  type OwnerListing,
  type PublicListing,
} from './catalogue';
import { formatBagLink, isListingId, parseBagLink } from './bag-link';
import {
  containsPriceAmount,
  maxDisplayLongEdgePixels,
  maxNameLength,
  maxTypeLength,
  stockStates,
  type PhotoRecord,
  type RecordCheck,
  type StockState,
} from './listing-record';

/**
 * Property 1 for Class 2: the public projections of an in-memory catalogue. Every scenario is
 * built by driving the owner operations themselves, so a generated catalogue is only ever one
 * the real API accepted. Nothing here contacts a service, a network or a clock.
 *
 * A fixed seed keeps a reported counterexample replayable; fast-check still prints the seed and
 * shrink path for any new failure.
 */
const PROPERTY_SEED = 20_261_219;

/** The exact public shape from the design: these keys and no others. */
const publicListingKeys = ['bagLink', 'id', 'name', 'photo', 'stock'] as const;
const publicPhotoKeys = ['alt', 'height', 'src', 'width'] as const;

/** A field name the catalogue must never carry into a public read. */
const commerceFieldName = /price|pricing|cost|mrp|amount|charge|fee|rate|cart|checkout|payment/i;

/** A price field in serialized output, matched as a JSON key so a bag name cannot trip it. */
const serializedCommerceField = /"[^"]*(?:price|cost|mrp|amount|cart|checkout|payment)[^"]*"\s*:/i;

const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');

/** One lowercase UUID per listing, the shape `newListingId` produces. */
const listingIdArbitrary = fc.uuid({ version: 4 });

/**
 * Host labels stay letters-only and ports stay separate so a generated origin cannot itself read
 * as a price amount: the no-price assertions below must fail for the projection, not the fixture.
 */
const catalogueOriginArbitrary: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc
      .record({
        label: fc.array(fc.constantFrom(...letters), { minLength: 1, maxLength: 20 }).map(parts => parts.join('')),
        port: fc.option(fc.integer({ min: 1, max: 65_535 }), { nil: undefined }),
        trailingSlash: fc.boolean(),
      })
      .map(({ label, port, trailingSlash }) =>
        `https://${label}.web.app${port === undefined ? '' : `:${port}`}${trailingSlash ? '/' : ''}`,
      ),
  },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      'https://loop-index.web.app',
      'https://loop-index.web.app/',
      'https://catalogue.example.invalid:8443',
      'https://the-bag-issue.example',
    ),
  },
);

const nameUnitArbitrary = fc.constantFrom(...letters, ...letters.map(letter => letter.toUpperCase()), ' ', '-', '’');

/**
 * Short names the owner could really type, including both boundary lengths. A bag may carry a
 * number (“No. 2”, “90s”) without stating an amount, which is what the record rules allow.
 */
const bagNameArbitrary: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc
      .tuple(
        fc.constantFrom(...letters.map(letter => letter.toUpperCase())),
        fc.array(nameUnitArbitrary, { minLength: 0, maxLength: maxNameLength - 1 }),
      )
      .map(([first, rest]) => first + rest.join('')),
  },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      'A',
      'x'.repeat(maxNameLength),
      `Tote ${'o'.repeat(maxNameLength - 5)}`,
      'Crescent No. 2',
      '90s shoulder bag',
    ),
  },
);

const bagTypeArbitrary = fc.constantFrom('Tote', 'Clutch', 'Crescent', 'Shoulder bag', 'o'.repeat(maxTypeLength));

/** Extreme portrait and landscape ratios alongside ordinary ones, never above the long-edge limit. */
const displayDimensionsArbitrary = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.record({
      width: fc.integer({ min: 1, max: maxDisplayLongEdgePixels }),
      height: fc.integer({ min: 1, max: maxDisplayLongEdgePixels }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      { width: maxDisplayLongEdgePixels, height: 1 },
      { width: 1, height: maxDisplayLongEdgePixels },
      { width: maxDisplayLongEdgePixels, height: maxDisplayLongEdgePixels },
      { width: 1, height: 1 },
      { width: 960, height: maxDisplayLongEdgePixels },
      { width: maxDisplayLongEdgePixels, height: 720 },
    ),
  },
);

/** A prepared display JPEG: real start-of-image and APP0 bytes, then distinguishing tail bytes. */
const preparedPhotoArbitrary: fc.Arbitrary<PhotoRecord> = fc
  .record({ tail: fc.uint8Array({ minLength: 1, maxLength: 48 }), dimensions: displayDimensionsArbitrary })
  .map(({ tail, dimensions }) => ({
    jpegBase64: Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...tail]).toString('base64'),
    width: dimensions.width,
    height: dimensions.height,
  }));

/** How a saved listing reached its current state, so hidden and republished bags both appear. */
type Visibility = 'published' | 'hidden' | 'hidden-then-restored';

interface ListingPlan {
  readonly id: string;
  readonly name: string;
  readonly type: string | undefined;
  readonly photo: PhotoRecord;
  readonly stock: StockState;
  readonly visibility: Visibility;
  readonly rename: string | undefined;
  readonly replacementPhoto: PhotoRecord | undefined;
}

interface ScenarioEntry extends ListingPlan {
  /** A never-published id: an unknown bag a visitor might still ask for. */
  readonly saved: boolean;
}

const scenarioEntryArbitrary: fc.Arbitrary<ScenarioEntry> = fc.record({
  id: listingIdArbitrary,
  name: bagNameArbitrary,
  type: fc.option(bagTypeArbitrary, { nil: undefined }),
  photo: preparedPhotoArbitrary,
  stock: fc.constantFrom(...stockStates),
  visibility: fc.constantFrom<Visibility>('published', 'published', 'hidden', 'hidden-then-restored'),
  rename: fc.option(bagNameArbitrary, { nil: undefined }),
  replacementPhoto: fc.option(preparedPhotoArbitrary, { nil: undefined }),
  saved: fc.constantFrom(true, true, true, false),
});

/**
 * A mixed catalogue plus the ids it never stored. Taking both groups from one id-unique array
 * keeps every unknown id distinct from every saved id, including after shrinking, and reserving
 * the first entry guarantees at least one genuinely unknown id to compare a hidden bag against.
 */
const scenarioArbitrary = fc
  .record({
    origin: catalogueOriginArbitrary,
    entries: fc.uniqueArray(scenarioEntryArbitrary, { selector: entry => entry.id, minLength: 1, maxLength: 9 }),
  })
  .map(({ origin, entries }) => ({
    origin,
    plans: entries.filter((entry, index) => index > 0 && entry.saved) as readonly ListingPlan[],
    unknownIds: entries.filter((entry, index) => index === 0 || !entry.saved).map(entry => entry.id),
  }));

function expectAccepted(result: RecordCheck<Catalogue>): Catalogue {
  if (!result.ok) throw new Error(`the catalogue rejected a generated owner operation: ${result.problem}`);
  return result.value;
}

/** Build the catalogue the way the owner would: publish, then edit, set stock and change visibility. */
function buildCatalogue(plans: readonly ListingPlan[]): Catalogue {
  let catalogue = emptyCatalogue();

  for (const plan of plans) {
    catalogue = expectAccepted(
      publish(catalogue, {
        id: plan.id,
        name: plan.name,
        ...(plan.type === undefined ? {} : { type: plan.type }),
        photo: plan.photo,
      }),
    );
    if (plan.rename !== undefined) catalogue = expectAccepted(edit(catalogue, plan.id, { name: plan.rename }));
    if (plan.replacementPhoto !== undefined) {
      catalogue = expectAccepted(edit(catalogue, plan.id, { photo: plan.replacementPhoto }));
    }
    catalogue = expectAccepted(setStock(catalogue, plan.id, plan.stock));
    if (plan.visibility !== 'published') catalogue = expectAccepted(hide(catalogue, plan.id));
    if (plan.visibility === 'hidden-then-restored') catalogue = expectAccepted(restore(catalogue, plan.id));
  }

  return catalogue;
}

/** Every key the projection carries, at any depth, so an extra field cannot hide in a nested object. */
function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (typeof value !== 'object' || value === null) return keys;
  for (const [key, child] of Object.entries(value)) {
    keys.push(key);
    collectKeys(child, keys);
  }
  return keys;
}

/** One public read, checked against the owner's saved record and the configured origin. */
function expectPublicProjection(listing: PublicListing, saved: OwnerListing, origin: string): void {
  // Only the specified public fields appear: no stored type, no private note, no price field.
  expect(Object.keys(listing).sort()).toEqual([...publicListingKeys]);
  expect(Object.keys(listing.photo).sort()).toEqual([...publicPhotoKeys]);
  for (const key of collectKeys(listing)) expect(key).not.toMatch(commerceFieldName);

  expect(listing.id).toBe(saved.id);
  expect(listing.name).toBe(saved.bag.name);
  // The literal stock label, not a colour or a derived word.
  expect(stockStates).toContain(listing.stock);
  expect(listing.stock).toBe(saved.bag.stock);
  expect(listing.bagLink).toBe(formatBagLink(origin, saved.id));
  expect(parseBagLink(listing.bagLink, origin)).toBe(saved.id);

  // The photo is the owner's prepared display JPEG, at the dimensions it was prepared at.
  expect(listing.photo.src).toBe(photoDataUrl(saved.photo));
  expect(listing.photo.width).toBe(saved.photo.width);
  expect(listing.photo.height).toBe(saved.photo.height);
  expect(listing.photo.alt).toBe(saved.bag.name);

  // No price amount in any text a visitor reads, and no price field in the serialized read. The
  // opaque photo payload is checked as exact prepared bytes above, so it is excluded here.
  for (const text of [listing.id, listing.name, listing.stock, listing.bagLink, listing.photo.alt]) {
    expect(containsPriceAmount(text)).toBe(false);
  }
  expect(JSON.stringify({ ...listing, photo: { ...listing.photo, src: '' } })).not.toMatch(serializedCommerceField);
}

/** **Validates: Requirements 1.2, 1.3, 4.3, 4.4, 5.2, 6.3** */
it('Feature: bag-showcase, Property 1: Public cards and details agree', () => {
  // Keep fc.assert unwrapped so a failure retains fast-check's seed and shrink path for replay.
  fc.assert(
    fc.property(scenarioArbitrary, scenario => {
      const { origin, plans, unknownIds } = scenario;
      const catalogue = buildCatalogue(plans);
      const cards = galleryCards(catalogue, origin);
      const slots = toShellSlots(catalogue, origin);
      const expectedPublished = plans
        .filter(plan => plan.visibility !== 'hidden')
        .map(plan => plan.id)
        .sort();

      // Exactly one card per published id, in a deterministic order, and none for any other id.
      expect(cards.map(card => card.id)).toEqual(expectedPublished);
      expect(publishedIds(catalogue)).toEqual(expectedPublished);
      for (const id of catalogue.published) expect(isListingId(id)).toBe(true);

      // The rendered view inputs carry the same published listings and nothing more.
      expect(slots).toEqual(
        cards.map(card => ({
          id: card.id,
          name: card.name,
          stock: card.stock,
          photo: { src: card.photo.src, alt: card.photo.alt },
        })),
      );

      for (const plan of plans) {
        const saved = ownerListing(catalogue, plan.id);
        expect(saved).toBeDefined();

        const matching = cards.filter(card => card.id === plan.id);
        const detail = bagDetail(catalogue, origin, plan.id);

        if (plan.visibility === 'hidden') {
          expect(matching).toEqual([]);
          expect(detail).toBeNull();
          continue;
        }

        expect(matching).toHaveLength(1);
        // Card and detail agree on id, photo, name, stock label and Bag Link.
        expect(detail).toEqual(matching[0]);
        expect(saved!.bag.stock).toBe(plan.stock);
        expectPublicProjection(matching[0], saved!, origin);
        expectPublicProjection(detail!, saved!, origin);
      }

      // A hidden bag and an id the catalogue never stored give one and the same empty result.
      const hiddenIds = plans.filter(plan => plan.visibility === 'hidden').map(plan => plan.id);
      const unavailable = bagDetail(catalogue, origin, unknownIds[0]);
      expect(unavailable).toBeNull();

      for (const id of [...unknownIds, ...hiddenIds]) {
        const result = bagDetail(catalogue, origin, id);
        expect(result).toEqual(unavailable);
        // No bag data and no echoed id, so a hidden link cannot be told from an unknown one.
        expect(JSON.stringify(result)).toBe('null');
        expect(cards.some(card => card.id === id)).toBe(false);
        expect(slots.some(slot => slot.id === id)).toBe(false);
      }

      // The stored state still differs: the owner keeps every hidden bag, and never gains an unknown one.
      for (const id of hiddenIds) expect(ownerListing(catalogue, id)).toBeDefined();
      for (const id of unknownIds) expect(ownerListing(catalogue, id)).toBeUndefined();
    }),
    { numRuns: 200, seed: PROPERTY_SEED, verbose: true },
  );
});
