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
  type Catalogue,
} from './catalogue';
import { formatBagLink } from './bag-link';
import type { PhotoRecord, RecordCheck } from './listing-record';

const origin = 'https://catalogue.example.invalid';
const idA = '60713a12-1925-4161-88a4-45ae13759ac1';
const idB = 'a59e752d-c566-4d4f-8ec2-911dd81db9ea';
const unknownId = 'c7d4f0b2-3e81-4a6d-9f52-8b1c0a6e4d37';

/** A valid prepared display JPEG: base64 that begins at the JPEG marker bytes. The tag byte makes each photo distinct. */
function photoBytes(tag: number): PhotoRecord {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, tag & 0xff]);
  return { jpegBase64: bytes.toString('base64'), width: 1200, height: 900 };
}

function expectOk(result: RecordCheck<Catalogue>): Catalogue {
  if (!result.ok) throw new Error(`expected an accepted change, got: ${result.problem}`);
  return result.value;
}

function expectRejected(result: RecordCheck<Catalogue>): void {
  expect(result.ok).toBe(false);
}

it('publishes a complete bag, photo and marker together with default Available', () => {
  const photo = photoBytes(1);
  const catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: '  Shoulder bag  ', photo }));

  const owner = ownerListing(catalogue, idA);
  expect(owner).toBeDefined();
  expect(owner!.bag).toEqual({ name: 'Shoulder bag', stock: 'Available' });
  expect('type' in owner!.bag).toBe(false);
  expect(owner!.photo).toEqual(photo);
  expect(owner!.published).toBe(true);
  // The index holds the id alone — no name, photo or stock.
  expect([...catalogue.published]).toEqual([idA]);
});

it('rejects an invalid or over-specified submission and creates no partial listing', () => {
  const photo = photoBytes(1);
  const base = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Shoulder bag', photo }));

  const bad: unknown[] = [
    { id: idB, name: '', photo }, // blank name
    { id: idB, name: 'Blank photo', photo: { ...photo, width: 0 } }, // bad photo dimension
    { id: idB, name: 'Crescent ₹1200', photo }, // price in the name
    { id: idB, name: 'With a price', photo, price: 2400 }, // extra field
    { id: 'not-a-uuid', name: 'Bad id', photo }, // non-canonical id
    { id: idA, name: 'Reused id', photo: photoBytes(2) }, // id already in use
    'not even an object',
  ];
  for (const input of bad) expectRejected(publish(base, input));

  // Nothing leaked into the catalogue: still only the one original bag.
  expect(publishedIds(base)).toEqual([idA]);
  expect(base.bags.has(idB)).toBe(false);
  expect(base.photos.has(idB)).toBe(false);
  expect(base.published.has(idB)).toBe(false);
});

it('edits only the supplied fields and never the stock or the marker', () => {
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Shoulder bag', type: 'Tote', photo: photoBytes(1) }));
  catalogue = expectOk(setStock(catalogue, idA, 'Sold out'));

  catalogue = expectOk(edit(catalogue, idA, { name: 'Crescent clutch' }));
  let owner = ownerListing(catalogue, idA)!;
  expect(owner.bag.name).toBe('Crescent clutch');
  expect(owner.bag.type).toBe('Tote'); // untouched
  expect(owner.bag.stock).toBe('Sold out'); // edit never resets stock
  expect(owner.published).toBe(true); // marker untouched

  const replacement = photoBytes(9);
  catalogue = expectOk(edit(catalogue, idA, { photo: replacement }));
  owner = ownerListing(catalogue, idA)!;
  expect(owner.photo).toEqual(replacement);
  expect(owner.bag.name).toBe('Crescent clutch'); // other fields unchanged

  catalogue = expectOk(edit(catalogue, idA, { type: null })); // clear the optional type
  expect('type' in ownerListing(catalogue, idA)!.bag).toBe(false);
});

it('rejects a price in an edit and leaves the saved listing unchanged', () => {
  const catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Shoulder bag', photo: photoBytes(1) }));
  const before = ownerListing(catalogue, idA);
  expectRejected(edit(catalogue, idA, { name: 'Shoulder bag 2.5k' }));
  expect(ownerListing(catalogue, idA)).toEqual(before);
  expectRejected(edit(catalogue, unknownId, { name: 'No such bag' }));
});

it('sets stock to the intended value idempotently, even while hidden', () => {
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Shoulder bag', photo: photoBytes(1) }));
  catalogue = expectOk(hide(catalogue, idA));

  const once = expectOk(setStock(catalogue, idA, 'Sold out'));
  const twice = expectOk(setStock(once, idA, 'Sold out'));
  expect(ownerListing(once, idA)).toEqual(ownerListing(twice, idA)); // same target applied twice == once
  expect(ownerListing(twice, idA)!.bag.stock).toBe('Sold out');
  expect(ownerListing(twice, idA)!.published).toBe(false); // still hidden

  expectRejected(setStock(emptyCatalogue(), idA, 'Sold out'));
});

it('moves only the marker on hide and restore and keeps the saved bag and photo', () => {
  const photo = photoBytes(3);
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Shoulder bag', type: 'Tote', photo }));
  const published = ownerListing(catalogue, idA);

  catalogue = expectOk(hide(catalogue, idA));
  expect(ownerListing(catalogue, idA)!.published).toBe(false);
  expect(ownerListing(catalogue, idA)!.bag).toEqual(published!.bag);
  expect(ownerListing(catalogue, idA)!.photo).toEqual(published!.photo);

  catalogue = expectOk(restore(catalogue, idA));
  expect(ownerListing(catalogue, idA)).toEqual(published);

  // Restore needs a complete saved listing.
  expectRejected(restore(emptyCatalogue(), idA));
});

it('builds cards only for published ids, with only public fields and no price', () => {
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Alpha bag', photo: photoBytes(1) }));
  catalogue = expectOk(publish(catalogue, { id: idB, name: 'Beta bag', photo: photoBytes(2) }));
  catalogue = expectOk(hide(catalogue, idB));

  const cards = galleryCards(catalogue, origin);
  expect(cards.map(card => card.id)).toEqual([idA]); // hidden bag excluded
  expect(cards[0]).toEqual({
    id: idA,
    name: 'Alpha bag',
    stock: 'Available',
    bagLink: formatBagLink(origin, idA),
    photo: { src: photoDataUrl(photoBytes(1)), width: 1200, height: 900, alt: 'Alpha bag' },
  });
  expect(JSON.stringify(cards)).not.toMatch(/price/i);
});

it('agrees between card and detail and returns the same empty result for hidden and unknown ids', () => {
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Alpha bag', photo: photoBytes(1) }));
  catalogue = expectOk(publish(catalogue, { id: idB, name: 'Beta bag', photo: photoBytes(2) }));

  const card = galleryCards(catalogue, origin).find(c => c.id === idA);
  expect(bagDetail(catalogue, origin, idA)).toEqual(card);

  catalogue = expectOk(hide(catalogue, idB));
  expect(bagDetail(catalogue, origin, idB)).toBeNull(); // hidden
  expect(bagDetail(catalogue, origin, unknownId)).toBeNull(); // unknown
  expect(bagDetail(catalogue, origin, idB)).toEqual(bagDetail(catalogue, origin, unknownId));
});

it('matches the Class 2 pass check across two bags that share a name', () => {
  const sameName = 'Shoulder bag';
  const photoA = photoBytes(10);
  const photoB = photoBytes(20);
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: sameName, photo: photoA }));
  catalogue = expectOk(publish(catalogue, { id: idB, name: sameName, photo: photoB }));

  const linkA = formatBagLink(origin, idA);
  const bBefore = bagDetail(catalogue, origin, idB);

  // Rename one, mark it sold out and hide it.
  catalogue = expectOk(edit(catalogue, idA, { name: 'Crescent clutch' }));
  catalogue = expectOk(setStock(catalogue, idA, 'Sold out'));
  catalogue = expectOk(hide(catalogue, idA));

  // Its saved link now behaves exactly like an unknown bag's link.
  expect(bagDetail(catalogue, origin, idA)).toBeNull();
  expect(bagDetail(catalogue, origin, idA)).toEqual(bagDetail(catalogue, origin, unknownId));
  // The other bag never changes.
  expect(bagDetail(catalogue, origin, idB)).toEqual(bBefore);

  // Restore it: the original link shows the renamed bag, the same photo and Sold out.
  catalogue = expectOk(restore(catalogue, idA));
  const restored = bagDetail(catalogue, origin, idA)!;
  expect(restored.name).toBe('Crescent clutch');
  expect(restored.stock).toBe('Sold out');
  expect(restored.photo.src).toBe(photoDataUrl(photoA));
  expect(restored.bagLink).toBe(linkA);
  expect(bagDetail(catalogue, origin, idB)).toEqual(bBefore);
});
