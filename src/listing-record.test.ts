import { expect, it } from 'vitest';
import {
  containsPriceAmount,
  isPublishedMarker,
  maxNameLength,
  maxPhotoBase64Length,
  photoPriceTagReminder,
  publishedMarker,
  validateBagRecord,
  validatePhotoRecord,
} from './listing-record';

/** A prepared display JPEG is base64 text that starts at the JPEG marker bytes. */
const jpegBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]).toString('base64');
const photo = { jpegBase64, width: 1280, height: 960 };

function bagProblem(input: unknown): string {
  const check = validateBagRecord(input);
  expect(check.ok, JSON.stringify(input)).toBe(false);
  return check.ok ? '' : check.problem;
}

function photoProblem(input: unknown): string {
  const check = validatePhotoRecord(input);
  expect(check.ok, JSON.stringify({ ...(input as object), jpegBase64: '…' })).toBe(false);
  return check.ok ? '' : check.problem;
}

it('stores a trimmed name and no type when the owner supplies only a name and stock', () => {
  const check = validateBagRecord({ name: '  Burgundy bag  ', stock: 'Available' });
  expect(check).toEqual({ ok: true, value: { name: 'Burgundy bag', stock: 'Available' } });
  expect(check.ok && 'type' in check.value).toBe(false);
});

it('keeps an optional short bag type and both stock words', () => {
  expect(validateBagRecord({ name: 'Powder blue bag', type: ' Shoulder bag ', stock: 'Sold out' })).toEqual({
    ok: true,
    value: { name: 'Powder blue bag', type: 'Shoulder bag', stock: 'Sold out' },
  });
});

it('holds the name between one and sixty characters after trimming', () => {
  const longest = 'c'.repeat(maxNameLength);
  expect(validateBagRecord({ name: longest, stock: 'Available' }).ok).toBe(true);
  expect(validateBagRecord({ name: 'c', stock: 'Available' }).ok).toBe(true);
  expect(bagProblem({ name: `${longest}c`, stock: 'Available' })).toContain('60 characters');
  for (const name of ['', '   ', undefined, 42, null]) {
    expect(bagProblem({ name, stock: 'Available' })).toContain('short name');
  }
});

it('accepts exactly the two stock words', () => {
  for (const stock of ['available', 'Sold Out', 'sold out', 'Reserved', true, undefined]) {
    expect(bagProblem({ name: 'Burgundy bag', stock })).toContain('Available');
  }
});

it('rejects any key outside the designed bag record, including a price field', () => {
  expect(bagProblem({ name: 'Burgundy bag', stock: 'Available', price: 2400 })).toContain('price');
  expect(bagProblem({ name: 'Burgundy bag', stock: 'Available', ownerUid: 'abc' })).toContain('ownerUid');
  for (const input of [null, undefined, 'Burgundy bag', [{ name: 'Burgundy bag', stock: 'Available' }]]) {
    expect(bagProblem(input)).toContain('short name');
  }
});

it('rejects an empty bag type instead of saving a blank key', () => {
  expect(bagProblem({ name: 'Burgundy bag', type: '  ', stock: 'Available' })).toContain('bag type');
  expect(validateBagRecord({ name: 'Burgundy bag', type: undefined, stock: 'Available' })).toEqual({
    ok: true,
    value: { name: 'Burgundy bag', stock: 'Available' },
  });
});

it('rejects obvious price amounts in listing text and keeps ordinary numbers', () => {
  for (const text of ['₹1200', '$45 crescent', 'Rs. 1,200', '1200 rs', 'Tote 45 USD', 'price 500', 'MRP 1,999',
    'Cost: 900', '500 only', '1.2k', '3K', '750/-']) {
    expect(containsPriceAmount(text), text).toBe(true);
  }
  for (const text of ['Burgundy bag', 'Crescent 90s', 'Bag no. 2', 'Ask for the price by DM', 'Y2k shoulder bag',
    'Two-strap tote']) {
    expect(containsPriceAmount(text), text).toBe(false);
  }
  expect(bagProblem({ name: 'Crescent bag ₹1200', stock: 'Available' })).toContain('Leave prices out of the bag name');
  expect(bagProblem({ name: 'Crescent bag', type: 'Tote 2.5k', stock: 'Available' })).toContain('Leave prices out of the bag type');
  expect(validateBagRecord({ name: 'Crescent 90s', type: 'Bag no. 2', stock: 'Available' }).ok).toBe(true);
});

it('stores one prepared display JPEG with its own pixel dimensions', () => {
  expect(validatePhotoRecord(photo)).toEqual({ ok: true, value: photo });
  expect(validatePhotoRecord({ jpegBase64, width: 240, height: 1280 }).ok).toBe(true);
});

it('rejects a photo record that is not a bounded prepared JPEG', () => {
  expect(photoProblem({ ...photo, jpegBase64: '' })).toContain('Choose a bag photo');
  expect(photoProblem({ ...photo, jpegBase64: `/9j/${'A'.repeat(maxPhotoBase64Length)}` })).toContain('smaller');
  for (const text of ['iVBORw0KGgoAAAANSUhEUg==', '/9j/not base64!', '/9j/AAAA=AAA', 'data:image/jpeg;base64,/9j/AAAA']) {
    expect(photoProblem({ ...photo, jpegBase64: text })).toContain('base64');
  }
  for (const size of [{ width: 0, height: 960 }, { width: -1280, height: 960 }, { width: 1280.5, height: 960 },
    { width: 1280, height: Number.NaN }, { width: '1280', height: 960 }]) {
    expect(photoProblem({ jpegBase64, ...size })).toContain('pixel width and height');
  }
  expect(photoProblem({ jpegBase64, width: 1600, height: 1200 })).toContain('1280 pixels');
  expect(photoProblem({ ...photo, originalName: 'IMG_0042.HEIC' })).toContain('originalName');
  expect(photoProblem({ ...photo, price: 2400 })).toContain('price');
});

it('treats only a current true marker as published', () => {
  expect(publishedMarker).toBe(true);
  expect(isPublishedMarker(publishedMarker)).toBe(true);
  for (const value of [false, undefined, null, 'true', 1, {}, { published: true }]) {
    expect(isPublishedMarker(value), JSON.stringify(value)).toBe(false);
  }
});

it('reminds the owner to keep price tags out of a bag photo', () => {
  expect(photoPriceTagReminder).toMatch(/price tags/i);
  expect(photoPriceTagReminder).toMatch(/photo/i);
});
