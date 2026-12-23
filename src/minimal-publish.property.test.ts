import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  bagDetail,
  emptyCatalogue,
  galleryCards,
  ownerListing,
  publish,
  publishInputKeys,
  publishedIds,
  type Catalogue,
} from './catalogue';
import { isListingId, newListingId } from './bag-link';
import {
  bagRecordKeys,
  containsPriceAmount,
  maxDisplayLongEdgePixels,
  maxNameLength,
  maxPhotoBase64Length,
  maxTypeLength,
  photoRecordKeys,
  type PhotoRecord,
} from './listing-record';

/**
 * Property 3 for Class 2: the owner's minimum submission — one fresh id, a short name and a
 * prepared display photo — either creates one complete listing or creates nothing at all.
 * Everything here runs in memory against the pure catalogue operations; no service, clock or
 * network is involved.
 */

const origin = 'https://catalogue.example.invalid';

/** Pinned so a counterexample replays exactly; fast-check still reports seed and shrink path. */
const PROPERTY_SEED = 20_261_219;

// ---------------------------------------------------------------------------
// Generators. Each one is constrained to the input space the owner form can produce,
// so an accepted case is realistic and a rejected case fails for the reason it names.
// ---------------------------------------------------------------------------

/** Letters only: every price pattern needs a digit, so this alphabet is always price-free. */
const nameCharacters = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', '-', '’'];
const visibleUnit = fc.constantFrom(...nameCharacters);
const innerUnit = fc.constantFrom(...nameCharacters, ' ');

/** Price-free text of exactly `length` characters that never begins or ends with whitespace. */
function textOfLength(length: number): fc.Arbitrary<string> {
  if (length <= 1) return visibleUnit;
  return fc
    .tuple(visibleUnit, fc.string({ unit: innerUnit, minLength: length - 2, maxLength: length - 2 }), visibleUnit)
    .map(parts => parts.join(''));
}

function textOfLengthBetween(min: number, max: number): fc.Arbitrary<string> {
  return fc.integer({ min, max }).chain(textOfLength);
}

/** Both trimmed name boundaries — 1 and 60 characters — plus the range between them. */
const trimmedNameArbitrary = fc.oneof(
  { arbitrary: textOfLength(1), weight: 1 },
  { arbitrary: textOfLength(maxNameLength), weight: 1 },
  { arbitrary: textOfLengthBetween(1, maxNameLength), weight: 3 },
);

/** Owners type on a phone, so padded input is ordinary; a publish stores the trimmed name. */
const surroundingSpaceArbitrary = fc.string({ unit: fc.constantFrom(' ', '\t', '\n'), maxLength: 3 });
const nameArbitrary = fc
  .tuple(surroundingSpaceArbitrary, trimmedNameArbitrary, surroundingSpaceArbitrary)
  .map(parts => parts.join(''));

/**
 * A prepared display photo: real JPEG start-of-image bytes as canonical base64, with the
 * dimensions it was prepared at. Extreme portrait and landscape ratios (1280 × 1 and
 * 1 × 1280) sit on the generator's boundaries.
 */
const preparedPhotoArbitrary: fc.Arbitrary<PhotoRecord> = fc
  .record({
    tail: fc.uint8Array({ maxLength: 64 }),
    edges: fc.tuple(
      fc.integer({ min: 1, max: maxDisplayLongEdgePixels }),
      fc.integer({ min: 1, max: maxDisplayLongEdgePixels }),
    ),
    portrait: fc.boolean(),
  })
  .map(({ tail, edges, portrait }) => {
    const longEdge = Math.max(...edges);
    const shortEdge = Math.min(...edges);
    return {
      jpegBase64: Buffer.from([0xff, 0xd8, 0xff, ...tail]).toString('base64'),
      width: portrait ? shortEdge : longEdge,
      height: portrait ? longEdge : shortEdge,
    };
  });

/** Fresh ids. Keeping one hex letter makes the upper-case variant below genuinely non-canonical. */
const listingIdArbitrary = fc.uuid({ version: 4 }).filter(id => id !== id.toUpperCase());

interface MinimalSubmission {
  readonly id: string;
  readonly name: string;
  readonly photo: PhotoRecord;
}

const submissionArbitrary: fc.Arbitrary<MinimalSubmission> = fc.record({
  id: listingIdArbitrary,
  name: nameArbitrary,
  photo: preparedPhotoArbitrary,
});

/** Written amounts an owner might paste into a name or a bag type. */
const priceFragments = ['₹1200', '$45', 'Rs 900', 'INR 2,400', '45 usd', '1200/-', '2.5k', 'priced 400', '300 only'];

function pricedTextArbitrary(maxLength: number): fc.Arbitrary<string> {
  return fc
    .tuple(fc.constantFrom(...priceFragments), textOfLengthBetween(1, 12), fc.boolean())
    .map(([fragment, words, trailing]) => (trailing ? `${words} ${fragment}` : `${fragment} ${words}`))
    .filter(text => text.length <= maxLength && containsPriceAmount(text));
}

/** Base64 of PNG magic bytes: canonical base64 that is not a JPEG. */
const pngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
/** Four characters past the 240 KiB hard limit, still whole base64 quartets. */
const oversizedJpegBase64 = `/9j/${'A'.repeat(maxPhotoBase64Length)}`;

const invalidPhotoArbitrary: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant('not a photo record'),
  fc.constant(null),
  fc.constant([]),
  preparedPhotoArbitrary.map(({ width, height }) => ({ width, height })),
  preparedPhotoArbitrary.map(photo => ({ ...photo, jpegBase64: '' })),
  preparedPhotoArbitrary.map(photo => ({ ...photo, jpegBase64: pngBase64 })),
  preparedPhotoArbitrary.map(photo => ({ ...photo, jpegBase64: '/9j/@@@@' })),
  preparedPhotoArbitrary.map(photo => ({ ...photo, jpegBase64: oversizedJpegBase64 })),
  preparedPhotoArbitrary.chain(photo =>
    fc.constantFrom<unknown>(0, -1, 1.5, Number.NaN, '1200').map(width => ({ ...photo, width })),
  ),
  preparedPhotoArbitrary.chain(photo =>
    fc
      .integer({ min: maxDisplayLongEdgePixels + 1, max: 6_000 })
      .map(height => ({ ...photo, height })),
  ),
  preparedPhotoArbitrary.map(photo => ({ ...photo, exif: 'GPS 12.9,77.6' })),
);

type IdFlaw = 'uppercase' | 'nil' | 'padded' | 'newline' | 'braced' | 'truncated' | 'route' | 'not-text' | 'absent';

/** Turns the fresh canonical id into something the catalogue must not accept as an id. */
function flawedId(id: string, flaw: IdFlaw): unknown {
  switch (flaw) {
    case 'uppercase':
      return id.toUpperCase();
    case 'nil':
      return '00000000-0000-0000-0000-000000000000';
    case 'padded':
      return ` ${id} `;
    case 'newline':
      return `${id}\n`;
    case 'braced':
      return `{${id}}`;
    case 'truncated':
      return id.slice(0, -1);
    case 'route':
      return `/bag/${id}`;
    case 'not-text':
      return 42;
    case 'absent':
      return undefined;
  }
}

const scenarioArbitrary = fc.record({
  /** The last entry is the new submission; the earlier ones are already saved. */
  savedThenFresh: fc.uniqueArray(submissionArbitrary, {
    minLength: 2,
    maxLength: 4,
    selector: submission => submission.id,
  }),
  validType: textOfLengthBetween(1, maxTypeLength),
  blankName: fc.string({ unit: fc.constantFrom(' ', '\t', '\n'), maxLength: 4 }),
  overLongName: textOfLengthBetween(maxNameLength + 1, maxNameLength + 30),
  pricedName: pricedTextArbitrary(maxNameLength),
  emptyType: fc.constantFrom<unknown>('', '   ', '\n', null, 7),
  overLongType: textOfLengthBetween(maxTypeLength + 1, maxTypeLength + 20),
  pricedType: pricedTextArbitrary(maxTypeLength),
  invalidPhoto: invalidPhotoArbitrary,
  idFlaw: fc.constantFrom<IdFlaw>(
    'uppercase',
    'nil',
    'padded',
    'newline',
    'braced',
    'truncated',
    'route',
    'not-text',
    'absent',
  ),
  extraField: fc.record({
    key: fc.constantFrom('price', 'priceInr', 'mrp', 'amount', 'notes', 'ownerUid', 'published'),
    value: fc.oneof(fc.integer({ min: 0, max: 99_999 }), fc.string({ maxLength: 8 }), fc.boolean()),
  }),
  suppliedStock: fc.constantFrom<unknown>('Available', 'Sold out', 'available', null),
  notARecord: fc.oneof(
    fc.string({ maxLength: 12 }),
    fc.integer(),
    fc.constant(null),
    fc.constant(undefined),
    fc.constant(true),
    fc.array(fc.string({ maxLength: 4 }), { maxLength: 3 }),
  ),
});

/** A structural copy, so a rejected submission can be shown to have changed nothing. */
function snapshot(catalogue: Catalogue): Catalogue {
  return {
    bags: new Map(catalogue.bags),
    photos: new Map(catalogue.photos),
    published: new Set(catalogue.published),
  };
}

function expectUnchanged(catalogue: Catalogue, before: Catalogue): void {
  expect(catalogue.bags).toEqual(before.bags);
  expect(catalogue.photos).toEqual(before.photos);
  expect(catalogue.published).toEqual(before.published);
}

it('accepts a freshly generated listing id with only a name and a prepared photo', () => {
  const id = newListingId();
  const photo: PhotoRecord = {
    jpegBase64: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64'),
    width: 1200,
    height: 900,
  };

  const created = publish(emptyCatalogue(), { id, name: 'Practice crescent', photo });
  expect(created.ok).toBe(true);
  if (!created.ok) return;

  expect(created.value.bags.get(id)).toEqual({ name: 'Practice crescent', stock: 'Available' });
  expect(created.value.photos.get(id)).toEqual(photo);
  expect([...created.value.published]).toEqual([id]);
});

// **Validates: Requirements 3.2, 5.1**
it('Feature: bag-showcase, Property 3: Minimal publish is complete or rejected', () => {
  // The write schema itself carries no stock or price key, so neither can arrive in a submission.
  expect([...publishInputKeys]).toEqual(['id', 'name', 'type', 'photo']);
  expect([...bagRecordKeys]).not.toContain('price');

  fc.assert(
    fc.property(scenarioArbitrary, scenario => {
      const saved = scenario.savedThenFresh.slice(0, -1);
      const fresh = scenario.savedThenFresh[scenario.savedThenFresh.length - 1]!;

      // The catalogue the owner already has. Each of these is itself a minimal submission.
      let base = emptyCatalogue();
      for (const listing of saved) {
        const created = publish(base, { id: listing.id, name: listing.name, photo: listing.photo });
        if (!created.ok) throw new Error(`a valid saved listing was rejected: ${created.problem}`);
        base = created.value;
      }
      const before = snapshot(base);

      // --- Submitting just the name and photo creates one complete listing ---
      const created = publish(base, { id: fresh.id, name: fresh.name, photo: fresh.photo });
      expect(created.ok, created.ok ? '' : `publish rejected a minimal submission: ${created.problem}`).toBe(true);
      if (!created.ok) return;
      const after = created.value;

      const bag = after.bags.get(fresh.id);
      expect(bag).toEqual({ name: fresh.name.trim(), stock: 'Available' });
      expect(bag && 'type' in bag).toBe(false); // the bag type is optional, never required
      expect(after.photos.get(fresh.id)).toEqual(fresh.photo);
      expect(Object.keys(after.photos.get(fresh.id)!)).toEqual([...photoRecordKeys]);
      expect(after.published.has(fresh.id)).toBe(true);

      // One create operation: one new bag, one new photo, one new marker, nothing else touched.
      expect(after.bags.size).toBe(base.bags.size + 1);
      expect(after.photos.size).toBe(base.photos.size + 1);
      expect(after.published.size).toBe(base.published.size + 1);
      for (const listing of saved) {
        expect(after.bags.get(listing.id)).toEqual(base.bags.get(listing.id));
        expect(after.photos.get(listing.id)).toEqual(base.photos.get(listing.id));
      }

      // The new listing is publicly visible, Available, exactly once.
      const detail = bagDetail(after, origin, fresh.id);
      expect(detail).not.toBeNull();
      expect(detail!.name).toBe(fresh.name.trim());
      expect(detail!.stock).toBe('Available');
      expect(publishedIds(after)).toContain(fresh.id);
      expect(galleryCards(after, origin).filter(card => card.id === fresh.id)).toHaveLength(1);

      // The same submission with a bag type is also accepted: the type is optional either way.
      const typed = publish(base, { id: fresh.id, name: fresh.name, type: scenario.validType, photo: fresh.photo });
      expect(typed.ok).toBe(true);
      if (typed.ok) {
        expect(typed.value.bags.get(fresh.id)).toEqual({
          name: fresh.name.trim(),
          type: scenario.validType,
          stock: 'Available',
        });
      }

      // --- Inputs outside the write schema produce no create operation at all ---
      const flawed = flawedId(fresh.id, scenario.idFlaw);
      expect(isListingId(flawed)).toBe(false);

      const minimal = { id: fresh.id, name: fresh.name, photo: fresh.photo };
      const outsideTheSchema: ReadonlyArray<readonly [string, unknown]> = [
        ['a blank name', { ...minimal, name: scenario.blankName }],
        [`a name over ${maxNameLength} characters`, { ...minimal, name: scenario.overLongName }],
        ['a price amount in the name', { ...minimal, name: scenario.pricedName }],
        ['an empty bag type', { ...minimal, type: scenario.emptyType }],
        [`a bag type over ${maxTypeLength} characters`, { ...minimal, type: scenario.overLongType }],
        ['a price amount in the bag type', { ...minimal, type: scenario.pricedType }],
        ['a photo outside the stored shape', { ...minimal, photo: scenario.invalidPhoto }],
        [`a non-canonical id (${scenario.idFlaw})`, { ...minimal, id: flawed }],
        ['an id already in use', { ...minimal, id: saved[0]!.id }],
        [`a supplied stock value (${String(scenario.suppliedStock)})`, { ...minimal, stock: scenario.suppliedStock }],
        [
          `an extra “${scenario.extraField.key}” field`,
          { ...minimal, [scenario.extraField.key]: scenario.extraField.value },
        ],
        ['no submission record at all', scenario.notARecord],
      ];

      for (const [reason, input] of outsideTheSchema) {
        const result = publish(base, input);
        expect(result.ok, `publish accepted ${reason}`).toBe(false);
        if (!result.ok) expect(result.problem.length).toBeGreaterThan(0);
      }

      // No rejected submission left a bag, a photo or a marker behind.
      expectUnchanged(base, before);
      expect(ownerListing(base, fresh.id)).toBeUndefined();
      expect(bagDetail(base, origin, fresh.id)).toBeNull();
      expect(publishedIds(base)).not.toContain(fresh.id);
    }),
    { numRuns: 200, seed: PROPERTY_SEED, verbose: true },
  );
});
