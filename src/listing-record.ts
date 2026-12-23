/**
 * The three stored shapes behind one listing: the bag record, its prepared display photo
 * and the single visibility marker. `database.rules.json` enforces the same keys, bounds,
 * stock values, JPEG encoding and dimensions, so an owner form and a rules test agree on
 * one shape. The rules only reject an untrimmed name or type; trimming happens here. They
 * cannot run `containsPriceAmount`, so detecting a written price is this module's job alone.
 * Nothing here contacts a service.
 */

export const stockStates = ['Available', 'Sold out'] as const;

export type StockState = (typeof stockStates)[number];

/** A bag record carries these keys and no others. A price key is not one of them. */
export const bagRecordKeys = ['name', 'type', 'stock'] as const;

/** A photo record carries the prepared JPEG and the dimensions it was prepared at. */
export const photoRecordKeys = ['jpegBase64', 'width', 'height'] as const;

export const maxNameLength = 60;
/** `type` is a short category such as “Tote”, not a description. */
export const maxTypeLength = 30;
/** The design's 240 KiB hard limit for a display JPEG, counted as base64 characters. */
export const maxPhotoBase64Length = 327_680;
/** A prepared display photo is downsized to this long edge and never enlarged. */
export const maxDisplayLongEdgePixels = 1280;

/** `/bags/{id}`. The name is already trimmed; `type` is absent rather than empty. */
export interface BagRecord {
  readonly name: string;
  readonly type?: string;
  readonly stock: StockState;
}

/** `/photos/{id}`. One prepared display JPEG, with no original, filename or EXIF data. */
export interface PhotoRecord {
  readonly jpegBase64: string;
  readonly width: number;
  readonly height: number;
}

/** `/published/{id}` is exactly `true`. A hidden or unknown bag has no value at all. */
export type PublishedMarker = true;

/** The only value ever written to `/published/{id}`. Hiding removes it instead. */
export const publishedMarker: PublishedMarker = true;

/** Shown beside the owner's photo picker: rules cannot read a price printed in a photo. */
export const photoPriceTagReminder =
  'Keep price tags and written prices out of the photo. Prices stay in the Instagram DM.';

export type RecordCheck<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: string };

const rejected = (problem: string): RecordCheck<never> => ({ ok: false, problem });

/**
 * Obvious written amounts, not every digit: a bag may be “No. 2” or “90s”, and the detail
 * page still tells visitors to ask for the price. Each pattern needs a number beside a
 * currency, a price word or a shorthand amount.
 */
const priceAmountPatterns: readonly RegExp[] = [
  /[₹$€£¥₩₦₽]\s?\d/u,
  /\d\s?[₹$€£¥₩₦₽]/u,
  /\b(?:rs|inr|usd|eur|gbp|aed|sar|pkr|bdt|npr|lkr)\b\.?\s?\d/iu,
  /\d\s?\b(?:rs|inr|usd|eur|gbp|aed|sar|pkr|bdt|npr|lkr|rupees?|dollars?|euros?|pounds?|taka|yen)\b/iu,
  /\b(?:price[ds]?|pricing|costs?|costing|mrp|rate|amount|charges?|fee)\b[^\d\n]{0,8}\d/iu,
  /\d[^\d\n]{0,8}\b(?:only|net|fixed|negotiable)\b/iu,
  /\b\d{1,4}(?:[.,]\d{1,3})?\s?k\b/iu,
  /\d\s?\/-/u,
];

/** True when listing text states an amount the catalogue must not publish. */
export function containsPriceAmount(text: string): boolean {
  return priceAmountPatterns.some(pattern => pattern.test(text));
}

function asRecord(input: unknown): Record<string, unknown> | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

function unexpectedKey(input: Record<string, unknown>, allowed: readonly string[]): string | undefined {
  return Object.keys(input).find(key => !allowed.includes(key));
}

function isPositiveWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * Checks one bag name on its own and returns the trimmed text to store. A whole record and
 * a field-by-field edit both go through this, so a rename is held to the same rules.
 */
export function checkBagName(value: unknown): RecordCheck<string> {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return rejected('Enter a short name for this bag.');
  }
  const name = value.trim();
  if (name.length > maxNameLength) {
    return rejected(`Shorten the name to ${maxNameLength} characters or fewer.`);
  }
  if (containsPriceAmount(name)) {
    return rejected('Leave prices out of the bag name. Visitors ask for the price by DM.');
  }
  return { ok: true, value: name };
}

/** Checks one supplied bag type and returns the trimmed text to store. Absent is not empty. */
export function checkBagType(value: unknown): RecordCheck<string> {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return rejected('Leave the bag type out of the record instead of saving an empty one.');
  }
  const type = value.trim();
  if (type.length > maxTypeLength) {
    return rejected(`Shorten the bag type to ${maxTypeLength} characters or fewer.`);
  }
  if (containsPriceAmount(type)) {
    return rejected('Leave prices out of the bag type. Visitors ask for the price by DM.');
  }
  return { ok: true, value: type };
}

/** Checks one stock value: exactly `Available` or `Sold out`, with no case folding. */
export function checkStock(value: unknown): RecordCheck<StockState> {
  if (!(stockStates as readonly unknown[]).includes(value)) {
    return rejected(`Stock is exactly “${stockStates.join('” or “')}”.`);
  }
  return { ok: true, value: value as StockState };
}

/**
 * Checks and normalizes `/bags/{id}`. The trimmed name is what gets stored, so renaming a
 * bag to a padded version of the same name is the same record.
 */
export function validateBagRecord(input: unknown): RecordCheck<BagRecord> {
  const record = asRecord(input);
  if (!record) return rejected('A bag record holds a short name, an optional bag type and a stock status.');

  const extra = unexpectedKey(record, bagRecordKeys);
  if (extra !== undefined) {
    return rejected(`A bag record stores only ${bagRecordKeys.join(', ')}. Remove “${extra}”.`);
  }

  const name = checkBagName(record.name);
  if (!name.ok) return name;

  let type: string | undefined;
  if (record.type !== undefined) {
    const checked = checkBagType(record.type);
    if (!checked.ok) return checked;
    type = checked.value;
  }

  const stock = checkStock(record.stock);
  if (!stock.ok) return stock;

  return {
    ok: true,
    value: Object.freeze(
      type === undefined ? { name: name.value, stock: stock.value } : { name: name.value, type, stock: stock.value },
    ),
  };
}

/** Canonical base64 text: full quartets, with at most one `=`-padded tail. */
const base64Text = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** Base64 of the JPEG start-of-image bytes `FF D8 FF`, so a stored photo is really a JPEG. */
const jpegBase64Prefix = '/9j/';

/**
 * Checks `/photos/{id}`. The dimensions belong to the prepared display JPEG, which Class 4
 * produces; nothing here resizes or re-encodes an image.
 */
export function validatePhotoRecord(input: unknown): RecordCheck<PhotoRecord> {
  const record = asRecord(input);
  if (!record) return rejected('A photo record holds one prepared display JPEG with its width and height.');

  const extra = unexpectedKey(record, photoRecordKeys);
  if (extra !== undefined) {
    return rejected(`A photo record stores only ${photoRecordKeys.join(', ')}. Remove “${extra}”.`);
  }

  if (typeof record.jpegBase64 !== 'string' || record.jpegBase64.length === 0) {
    return rejected('Choose a bag photo.');
  }
  const jpegBase64 = record.jpegBase64;
  if (jpegBase64.length > maxPhotoBase64Length) {
    return rejected('Choose a smaller JPEG, PNG or WebP.');
  }
  if (!jpegBase64.startsWith(jpegBase64Prefix) || !base64Text.test(jpegBase64)) {
    return rejected('Store the prepared display JPEG as base64 text.');
  }

  if (!isPositiveWholeNumber(record.width) || !isPositiveWholeNumber(record.height)) {
    return rejected('Store the prepared photo’s own pixel width and height.');
  }
  const { width, height } = record;
  if (Math.max(width, height) > maxDisplayLongEdgePixels) {
    return rejected(`A prepared photo’s long edge is at most ${maxDisplayLongEdgePixels} pixels.`);
  }

  return { ok: true, value: Object.freeze({ jpegBase64, width, height }) };
}

/**
 * A bag is published only while its marker reads exactly `true` in the current catalogue.
 * Every other value, including a stale `false` or a remembered ID, means unavailable.
 */
export function isPublishedMarker(value: unknown): value is PublishedMarker {
  return value === true;
}
