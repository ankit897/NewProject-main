import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { maxDisplayLongEdgePixels as maxDisplayLongEdge, maxPhotoBase64Length } from '../../src/listing-record';
import { base64ToBytes, orientedSize, photoProblems, readImageHeader } from '../../src/photo-geometry';
import { practiceOwner, provisionPracticeUsers, resetEmulators, restGet } from '../emulator/harness';
import { hasApp1, privateExifMarker } from '../fixtures/exif-jpeg';
import { phonePhotoFixtures } from '../fixtures/phone-photo-fixtures';

/**
 * Class 4, task 5.4, in Chrome at phone width against the local emulators: the real
 * photo preparation on real practice photographs, then the owner's one-tap workflow.
 * Every server check is a fresh signed-out REST read in the rules-covered namespace.
 */

test.use({ viewport: { width: 320, height: 640 } });

test.beforeEach(async ({ context }) => {
  await resetEmulators();
  await provisionPracticeUsers();
  // Loopback only: the page, the Auth emulator and the Database emulator.
  await context.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
});

async function signInAsOwner(page: Page): Promise<void> {
  await page.goto('/owner');
  const form = page.getByRole('form', { name: 'Owner sign-in' });
  await form.getByLabel('Email').fill(practiceOwner.email);
  await form.getByLabel('Password').fill(practiceOwner.password);
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('form', { name: 'Add bag' })).toBeVisible();
  await expect(page.getByText(/saved bags?\./)).toBeVisible();
}

function addBag(page: Page) {
  return page.getByRole('form', { name: 'Add bag' });
}

async function publicIndex(): Promise<string[]> {
  const index = await restGet('published');
  expect(index.status).toBe(200);
  return Object.keys((index.body ?? {}) as object);
}

/** The stored photo for the only published bag, with its decoded JPEG bytes. */
async function storedPhoto(): Promise<{ id: string; width: number; height: number; jpegBase64: string; bytes: Uint8Array }> {
  const [id, ...rest] = await publicIndex();
  expect(rest).toEqual([]);
  const photo = await restGet(`photos/${id}`);
  expect(photo.status).toBe(200);
  const body = photo.body as { width: number; height: number; jpegBase64: string };
  return { id: id!, ...body, bytes: base64ToBytes(body.jpegBase64) };
}

/**
 * Mean per-channel difference between the prepared preview and the source drawn the way
 * the browser displays it (camera orientation applied), at the prepared size.
 */
async function previewDifference(page: Page, sourcePath: string, mime: string): Promise<{ oriented: number; wrongWayUp: number }> {
  const source = readFileSync(sourcePath).toString('base64');
  return addBag(page).getByRole('img', { name: 'Preview of the prepared photo' }).evaluate(async (preview: HTMLImageElement, { source, mime }) => {
    await preview.decode();
    const width = preview.naturalWidth;
    const height = preview.naturalHeight;
    const pixels = (image: CanvasImageSource, turned = false) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d')!;
      if (turned) {
        context.translate(width, height);
        context.rotate(Math.PI);
      }
      context.drawImage(image, 0, 0, width, height);
      return context.getImageData(0, 0, width, height).data;
    };
    const blob = await (await fetch(`data:${mime};base64,${source}`)).blob();
    const oriented = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const prepared = pixels(preview);
    const expected = pixels(oriented);
    // The same photo turned the wrong way up: what a mishandled orientation would show.
    const wrong = pixels(oriented, true);
    const mean = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
      let sum = 0;
      for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
      return sum / (a.length / 4) / 3;
    };
    return { oriented: mean(prepared, expected), wrongWayUp: mean(prepared, wrong) };
  }, { source, mime });
}

test('prepares a real portrait photo at 1280 px, previews it, and publishes it with one tap', async ({ page }) => {
  await signInAsOwner(page);
  const form = addBag(page);
  await form.getByLabel('Bag photo (required)').setInputFiles(phonePhotoFixtures.portrait);
  await expect(form.getByText('Photo ready. Check the preview.')).toBeVisible();
  const preview = form.getByRole('img', { name: 'Preview of the prepared photo' });
  await expect(preview).toBeVisible();
  const source = readImageHeader(new Uint8Array(readFileSync(phonePhotoFixtures.portrait)))!;
  const shown = orientedSize(source);
  const expectedWidth = Math.round(shown.width * maxDisplayLongEdge / Math.max(shown.width, shown.height));
  expect(await preview.evaluate((img: HTMLImageElement) => img.decode().then(() => [img.naturalWidth, img.naturalHeight])))
    .toEqual([expectedWidth, maxDisplayLongEdge]);
  expect((await previewDifference(page, phonePhotoFixtures.portrait, 'image/jpeg')).oriented).toBeLessThan(6);
  // The preview's address is temporary and local.
  expect(await preview.getAttribute('src')).toMatch(/^blob:http:\/\/127\.0\.0\.1:5176\//);

  await form.getByLabel('Short name (required)').fill('Practice crescent');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await form.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Published “Practice crescent”. It’s on display now.')).toBeVisible();

  const stored = await storedPhoto();
  expect([stored.width, stored.height]).toEqual([expectedWidth, maxDisplayLongEdge]);
  expect(stored.jpegBase64.length).toBeLessThanOrEqual(maxPhotoBase64Length);
  const header = readImageHeader(stored.bytes)!;
  expect(header).toMatchObject({ format: 'jpeg', encodedWidth: stored.width, encodedHeight: stored.height, orientation: 1 });
  expect(hasApp1(stored.bytes)).toBe(false);
  expect(await restGet(`bags/${stored.id}`)).toEqual({ status: 200, body: { name: 'Practice crescent', stock: 'Available' } });
  // The owner's row shows the same stored photo in true colour.
  await expect(page.getByRole('img', { name: 'Photo of Practice crescent' })).toBeVisible();
});

test('turns a rotated camera photo upright and strips its EXIF, GPS and file name', async ({ page }) => {
  await signInAsOwner(page);
  const form = addBag(page);
  await form.getByLabel('Bag photo (required)').setInputFiles(phonePhotoFixtures.rotated);
  await expect(form.getByText('Photo ready. Check the preview.')).toBeVisible();
  const source = readImageHeader(new Uint8Array(readFileSync(phonePhotoFixtures.rotated)))!;
  expect(source.orientation).toBe(6);
  const upright = orientedSize(source);
  expect(upright.height).toBeGreaterThan(upright.width);
  const difference = await previewDifference(page, phonePhotoFixtures.rotated, 'image/jpeg');
  expect(difference.oriented).toBeLessThan(6);
  expect(difference.wrongWayUp).toBeGreaterThan(difference.oriented * 2);

  await form.getByLabel('Short name (required)').fill('Rotated satchel');
  await form.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText(/Published “Rotated satchel”/)).toBeVisible();
  const stored = await storedPhoto();
  expect(stored.height).toBe(maxDisplayLongEdge);
  expect(stored.width).toBe(Math.round(upright.width * maxDisplayLongEdge / upright.height));
  expect(readImageHeader(stored.bytes)).toMatchObject({ orientation: 1, encodedWidth: stored.width, encodedHeight: stored.height });
  expect(hasApp1(stored.bytes)).toBe(false);
  const text = Buffer.from(stored.bytes).toString('latin1');
  for (const marker of [privateExifMarker, 'Exif', 'rotated-exif', 'GPS']) expect(text).not.toContain(marker);
});

test('keeps a noisy photo inside the 240 KiB limit, or refuses it with nothing published', async ({ page }) => {
  await signInAsOwner(page);
  // Seeded noise compresses badly, so the quality steps and the stored limit both apply.
  const png = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(1600, 1200);
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(1600, 1200);
    let seed = 7;
    for (let i = 0; i < image.data.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      image.data[i] = i % 4 === 3 ? 255 : seed >> 23;
    }
    context.putImageData(image, 0, 0);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  const form = addBag(page);
  await form.getByLabel('Bag photo (required)').setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const ready = form.getByText('Photo ready. Check the preview.');
  const refused = form.getByText(photoProblems.stillTooLarge);
  await expect(ready.or(refused)).toBeVisible({ timeout: 30_000 });
  await form.getByLabel('Short name (required)').fill('Noise test');
  await form.getByRole('button', { name: 'Publish' }).click();
  if (await refused.isVisible()) {
    await expect(form.getByText('Choose a bag photo first.')).toBeVisible();
    expect(await publicIndex()).toEqual([]);
    return;
  }
  await expect(page.getByText(/Published “Noise test”/)).toBeVisible();
  const stored = await storedPhoto();
  expect(stored.jpegBase64.length).toBeLessThanOrEqual(maxPhotoBase64Length);
  expect(stored.bytes.length).toBeLessThanOrEqual(240 * 1024);
  // Still one uniform scale of the 4:3 source, within a pixel.
  expect(Math.abs(stored.width * 1200 / 1600 - stored.height)).toBeLessThanOrEqual(1);
});

test('refuses unreadable, HEIC, too-many-pixel and oversized files and keeps the form', async ({ page }) => {
  await signInAsOwner(page);
  const form = addBag(page);
  await form.getByLabel('Short name (required)').fill('Practice crescent');
  const cases: [string, string][] = [
    [phonePhotoFixtures.notAnImage, photoProblems.unreadable],
    [phonePhotoFixtures.heic, photoProblems.heic],
    [phonePhotoFixtures.hugePixels, photoProblems.tooLarge],
    [phonePhotoFixtures.hugeFile, photoProblems.tooLarge],
  ];
  for (const [file, problem] of cases) {
    await form.getByLabel('Bag photo (required)').setInputFiles(file);
    await expect(form.getByText(problem)).toBeVisible();
    await expect(form.getByRole('img', { name: 'Preview of the prepared photo' })).toHaveCount(0);
    await expect(form.getByLabel('Short name (required)')).toHaveValue('Practice crescent');
  }
  await form.getByRole('button', { name: 'Publish' }).click();
  await expect(form.getByText('Choose a bag photo first.')).toBeVisible();
  expect(await publicIndex()).toEqual([]);
});

test('a double tap publishes one bag; stock, edit, Hide and Restore keep the same link', async ({ page }) => {
  await signInAsOwner(page);
  const form = addBag(page);
  await form.getByLabel('Bag photo (required)').setInputFiles(phonePhotoFixtures.landscape);
  await expect(form.getByText('Photo ready. Check the preview.')).toBeVisible();
  await form.getByLabel('Short name (required)').fill('Shoulder bag');
  await form.getByRole('button', { name: 'Publish' }).dblclick();
  await expect(page.getByText(/Published “Shoulder bag”/)).toBeVisible();
  const [id, ...others] = await publicIndex();
  expect(others).toEqual([]);

  const row = page.locator('.owner-row', { hasText: 'Shoulder bag' });
  await row.getByRole('button', { name: 'Mark sold out' }).click();
  await expect(page.getByText('“Shoulder bag” is marked Sold out.')).toBeVisible();
  await expect(row.locator('.stock')).toHaveText('Sold out');
  expect((await restGet(`bags/${id}/stock`)).body).toBe('Sold out');

  await row.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('form', { name: 'Edit “Shoulder bag”' });
  await edit.getByLabel('Short name (required)').fill('Crescent clutch');
  await edit.getByLabel('Bag type (optional)').fill('Clutch');
  await edit.getByLabel('Replace photo (optional)').setInputFiles(phonePhotoFixtures.portrait);
  await expect(edit.getByText('Photo ready. Check the preview.')).toBeVisible();
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved changes to “Crescent clutch”.')).toBeVisible();
  expect(await restGet(`bags/${id}`)).toEqual({ status: 200, body: { name: 'Crescent clutch', type: 'Clutch', stock: 'Sold out' } });
  expect(((await restGet(`photos/${id}`)).body as { height: number }).height).toBe(maxDisplayLongEdge);

  const saved = page.locator('.owner-row', { hasText: 'Crescent clutch' });
  await saved.getByRole('button', { name: 'Hide' }).click();
  await expect(page.getByText(/“Crescent clutch” is hidden/)).toBeVisible();
  expect(await publicIndex()).toEqual([]);
  await saved.getByRole('button', { name: 'Mark available' }).click();
  await expect(page.getByText('“Crescent clutch” is marked Available.')).toBeVisible();
  await saved.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText(/back on display at its original link/)).toBeVisible();
  expect(await publicIndex()).toEqual([id]);
  expect(await restGet(`bags/${id}`)).toEqual({ status: 200, body: { name: 'Crescent clutch', type: 'Clutch', stock: 'Available' } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
