import fc from 'fast-check';
import { expect, it } from 'vitest';
import { maxDisplayLongEdgePixels, maxPhotoBase64Length, validatePhotoRecord } from './listing-record';
import { base64ToBytes, bytesToBase64, orientedSize, planDisplaySize } from './photo-geometry';
import { photoBlob } from './photo-url';

const PROPERTY_SEED = 20_261_223;

/** Pixel sides from tiny to beyond any phone sensor, weighted towards the extremes. */
const side = fc.oneof(
  fc.integer({ min: 1, max: 16 }),
  fc.integer({ min: 1, max: 1280 }),
  fc.integer({ min: 1281, max: 12_000 }),
  fc.constantFrom(1, 2, 1279, 1280, 1281, 4032, 3024, 12_000),
);

const orientedSource = fc.record({
  encodedWidth: side,
  encodedHeight: side,
  orientation: fc.integer({ min: 1, max: 8 }),
});

/** A prepared display JPEG: the start-of-image bytes, then any encoder output up to the limit. */
const preparedJpeg = fc
  .uint8Array({ minLength: 0, maxLength: 6_000 })
  .map(body => Uint8Array.from([0xff, 0xd8, 0xff, ...body, 0xff, 0xd9]));

// **Validates: Requirements 3.2, 6.2**
it('Feature: bag-showcase, Property 5: Display-photo geometry and stored bytes are preserved', async () => {
  fc.assert(
    fc.property(orientedSource, source => {
      const shown = orientedSize(source);
      const swapped = source.orientation >= 5;
      expect(shown).toEqual(swapped
        ? { width: source.encodedHeight, height: source.encodedWidth }
        : { width: source.encodedWidth, height: source.encodedHeight });

      const plan = planDisplaySize(shown);
      // One scale factor for both axes, never an enlargement.
      expect(plan.scale).toBeGreaterThan(0);
      expect(plan.scale).toBeLessThanOrEqual(1);
      expect(Math.abs(plan.width - shown.width * plan.scale)).toBeLessThanOrEqual(1);
      expect(Math.abs(plan.height - shown.height * plan.scale)).toBeLessThanOrEqual(1);
      expect(plan.width).toBeLessThanOrEqual(shown.width);
      expect(plan.height).toBeLessThanOrEqual(shown.height);
      expect(Math.min(plan.width, plan.height)).toBeGreaterThanOrEqual(1);
      // The long edge stays within the display limit and keeps its side.
      const longSource = Math.max(shown.width, shown.height);
      expect(Math.max(plan.width, plan.height)).toBe(Math.min(longSource, maxDisplayLongEdgePixels));
      // Orientation survives: rounding can make a near-square equal, never flip it.
      if (shown.width > shown.height) expect(plan.width).toBeGreaterThanOrEqual(plan.height);
      else if (shown.width < shown.height) expect(plan.width).toBeLessThanOrEqual(plan.height);
      else expect(plan.width).toBe(plan.height);
      // A source that already fits is kept at its own size.
      if (longSource <= maxDisplayLongEdgePixels) expect([plan.width, plan.height]).toEqual([shown.width, shown.height]);
      // The stored dimensions are acceptable to the photo record.
      expect(validatePhotoRecord({ jpegBase64: '/9j/', width: plan.width, height: plan.height }).ok).toBe(true);
    }),
    { numRuns: 200, seed: PROPERTY_SEED },
  );

  await fc.assert(
    fc.asyncProperty(preparedJpeg, fc.record({ width: side, height: side }), async (jpeg, source) => {
      const { width, height } = planDisplaySize(source);
      const record = validatePhotoRecord({ jpegBase64: bytesToBase64(jpeg), width, height });
      expect(record.ok).toBe(true);
      if (!record.ok) return;
      expect(record.value.jpegBase64.length).toBeLessThanOrEqual(maxPhotoBase64Length);
      expect(record.value.jpegBase64.length).toBe(Math.ceil(jpeg.length / 3) * 4);
      // The stored text decodes to exactly the prepared bytes, and so does the display blob.
      expect(base64ToBytes(record.value.jpegBase64)).toEqual(jpeg);
      const shown = new Uint8Array(await photoBlob(record.value).arrayBuffer());
      expect(shown).toEqual(jpeg);
      expect(photoBlob(record.value).type).toBe('image/jpeg');
    }),
    { numRuns: 100, seed: PROPERTY_SEED },
  );
});
