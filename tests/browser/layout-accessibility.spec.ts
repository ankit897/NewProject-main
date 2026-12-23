import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  auditScreen,
  expectPhotoMatchesSource,
  focusIndicatorMinimum,
  measurePhoto,
  phoneViewportPx,
  summarise,
  walkFocusOrder,
} from './checks';
import { readImageSource } from './image-source';
import { extremeSlots, extremesOrigin, longCatalogueOrigin, releaseOrigin, sourcePath } from './fixtures';

/**
 * Class 1's required layout and accessibility checks (Requirements 6.1-6.7).
 *
 * They run against the extremes server: the portrait and landscape practice photographs,
 * a generated extreme-ratio fixture, the longest allowed name, and a long configured
 * origin behind every Bag Link. `checks.ts` holds the measurements so Class 5 can apply
 * the same ones to the connected screens.
 */

const tallSlot = extremeSlots.find(slot => slot.shape === 'tall')!;
const longestName = extremeSlots.reduce((longest, slot) => (slot.name.length > longest.length ? slot.name : longest), '');
const owner = '/owner';
const routes = ['/', ...extremeSlots.map(slot => `/bag/${slot.id}`), owner];
const focusableSelector = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

test.use({ viewport: { width: phoneViewportPx, height: 640 }, baseURL: extremesOrigin });

// Only loopback GETs, including the fixture files. Nothing contacts a network service.
test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const request = route.request();
    const local = new URL(request.url()).origin === extremesOrigin;
    return request.method() === 'GET' && local ? route.continue() : route.abort();
  });
});

/** Tab stops are compared against the elements that can actually take focus. */
async function countFocusable(page: Page): Promise<number> {
  return page.locator(focusableSelector).count();
}

async function expectServedPhotoBytesMatchSource(photo: Locator, path: string): Promise<void> {
  const servedHash = await photo.evaluate(async (image: HTMLImageElement) => {
    const response = await fetch(image.currentSrc, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Photo request failed with ${response.status}.`);
    const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  });
  const sourceHash = createHash('sha256').update(readFileSync(path)).digest('hex');
  expect(servedHash, `${path}: served bytes equal the approved local source`).toBe(sourceHash);
}

test('the practice inputs really carry the three ratios, a 60-character name and a long URL', () => {
  expect(extremeSlots.map(slot => slot.shape)).toEqual(['portrait', 'landscape', 'tall']);
  expect(longestName).toHaveLength(60);
  expect(`${longCatalogueOrigin}/bag/${tallSlot.id}`.length).toBeGreaterThan(100);
  const sources = extremeSlots.map(slot => readImageSource(sourcePath(slot)));
  const ratios = sources.map(source => source.oriented[0] / source.oriented[1]);
  expect(Math.min(...ratios), 'an extreme tall ratio is present').toBeLessThan(0.2);
  expect(Math.max(...ratios), 'a landscape ratio is present').toBeGreaterThan(1);
  console.log(
    `sources: ${sources
      .map((source, index) => `${extremeSlots[index].file} ${source.oriented.join('x')} ${source.format} (EXIF orientation ${source.orientation})`)
      .join('; ')}`,
  );
  console.log(`longest name ${longestName.length} characters; Bag Link ${`${longCatalogueOrigin}/bag/${tallSlot.id}`.length} characters`);
});

test('the gallery fits 320 px with every ratio and the longest name', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Gallery' })).toBeVisible();
  for (const slot of extremeSlots) {
    const card = page.getByRole('link', { name: slot.name, exact: true });
    await expect(card).toHaveAttribute('href', `/bag/${slot.id}`);
    await expect(card).toHaveAccessibleDescription(slot.stock);
    await expect(card.getByText(slot.stock, { exact: true })).toBeVisible();
    const photo = card.getByRole('img');
    const render = await measurePhoto(photo);
    expect(render.src).toBe(`/practice/photos/${slot.file}`);
    expectPhotoMatchesSource(render, readImageSource(sourcePath(slot)), `gallery card ${slot.file}`);
    await expectServedPhotoBytesMatchSource(photo, sourcePath(slot));
    console.log(
      `gallery ${slot.shape} ${slot.file}: source ${render.naturalSize.join('x')}, rendered ${render.boxSize.join('x')}, ratio error ${render.ratioErrorPx}px`,
    );
  }
  const report = await auditScreen(page, 'gallery at 320 px');
  expect(report.fit.viewportWidthPx).toBeLessThanOrEqual(phoneViewportPx);
  console.log(summarise(report));
});

for (const slot of extremeSlots) {
  test(`the ${slot.shape} detail fits 320 px and shows the whole photo with its long Bag Link`, async ({ page }) => {
    await page.goto(`/bag/${slot.id}`);
    const detail = page.getByRole('article');
    await expect(detail.getByRole('heading', { name: slot.name })).toBeVisible();
    await expect(detail.getByText(slot.stock, { exact: true })).toBeVisible();
    await expect(detail.getByText(`${longCatalogueOrigin}/bag/${slot.id}`, { exact: true })).toBeVisible();
    const photo = detail.getByRole('img');
    const render = await measurePhoto(photo);
    expectPhotoMatchesSource(render, readImageSource(sourcePath(slot)), `${slot.shape} detail`);
    await expectServedPhotoBytesMatchSource(photo, sourcePath(slot));
    const report = await auditScreen(page, `${slot.shape} detail at 320 px`);
    console.log(
      `${slot.shape} detail ${slot.file}: source ${render.naturalSize.join('x')}, rendered ${render.boxSize.join('x')}, ratio error ${render.ratioErrorPx}px, object-fit ${render.objectFit}`,
    );
    console.log(summarise(report));
  });
}

test('the owner form fits 320 px, labels its controls and announces its result politely', async ({ page }) => {
  await page.goto(owner);
  const form = page.getByRole('form', { name: 'Practice owner form' });
  const status = form.getByRole('status');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(status).toHaveAttribute('aria-atomic', 'true');
  await expect(status).toHaveText('');

  const photo = form.getByLabel('Bag photo (required)');
  await expect(photo).toHaveAccessibleName('Bag photo (required)');
  await expect(form.getByLabel('Short name (required)')).toHaveAccessibleName('Short name (required)');
  await expect(form.getByLabel('Bag type (optional)')).toHaveAccessibleName('Bag type (optional)');

  // The live region is in the page before the result, so a change to it is announced.
  await form.getByRole('button', { name: 'Check practice form' }).click();
  await expect(status).toHaveText('Choose a bag photo and enter a short name.');
  await photo.setInputFiles(sourcePath(extremeSlots[0]));
  await form.getByLabel('Short name (required)').fill(longestName);
  await form.getByRole('button', { name: 'Check practice form' }).click();
  await expect(status).toHaveText('Practice form checked. Nothing was saved or uploaded.');

  const report = await auditScreen(page, 'owner form at 320 px with a result');
  console.log(summarise(report));
  const file = report.targets.find(target => target.innerButtonMin);
  console.log(`file input box ${file?.widthPx}x${file?.heightPx}px; its own button minimum ${file?.innerButtonMin}`);
});

test('every screen still fits 320 px with text enlarged to 200%', async ({ page }) => {
  for (const route of routes) {
    await page.goto(route);
    // Scale the root font rather than zooming the page: the stylesheet sizes are relative.
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
    const report = await auditScreen(page, `${route} at 200% text`);
    expect(report.fit.rootFontPx, `${route}: root font doubled`).toBeGreaterThanOrEqual(32);
    console.log(summarise(report));
  }
});

test('keyboard order follows the page, with a visible focus ring on each stop', async ({ page }) => {
  await page.goto('/');
  const galleryNames = extremeSlots.map(slot => slot.name);
  expect(await countFocusable(page), 'gallery has only the cards to focus').toBe(galleryNames.length);
  const cards = await walkFocusOrder(page, galleryNames.length);
  expect(cards.map(step => step.name)).toEqual(galleryNames);

  await page.goto(`/bag/${tallSlot.id}`);
  const detailNames = ['Back to gallery', 'Copy link', 'Open Instagram'];
  expect(await countFocusable(page), 'the detail has Back to gallery and the two sharing actions').toBe(detailNames.length);
  const detail = await walkFocusOrder(page, detailNames.length);
  expect(detail.map(step => step.name)).toEqual(detailNames);

  await page.goto(owner);
  const ownerNames = [
    'Back to gallery',
    'Bag photo (required)',
    'Short name (required)',
    'Bag type (optional)',
    'Check practice form',
  ];
  expect(await countFocusable(page), 'the owner route has only the link and the practice form').toBe(ownerNames.length);
  const form = await walkFocusOrder(page, ownerNames.length);
  expect(form.map(step => step.name)).toEqual(ownerNames);

  for (const step of [...cards, ...detail, ...form]) {
    expect(step.outlineWidthPx, `focus ring width on ${step.where} (${step.name})`).toBeGreaterThanOrEqual(2);
    expect(step.outlineContrast, `focus ring contrast on ${step.where}`).toBeGreaterThanOrEqual(focusIndicatorMinimum);
  }
  console.log(
    `focus stops: ${[...cards, ...detail, ...form].map(step => `${step.name} [${step.outline}, ${step.outlineContrast}:1]`).join(' | ')}`,
  );
});

test.describe('with the device asking for reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no screen declares or runs decorative motion', async ({ page }) => {
    for (const route of routes) {
      await page.goto(route);
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
      const report = await auditScreen(page, `${route} under reduced motion`, { motion: 'none' });
      expect(await page.locator('html').evaluate(root => root.classList.contains('motion-capable'))).toBe(false);
      await expect(page.locator('[data-motion-state]')).toHaveCount(0);
      const finalTargets = await page.locator('[data-motion-target]').evaluateAll(targets =>
        targets.map(target => {
          const style = getComputedStyle(target);
          return { visibility: style.visibility, opacity: style.opacity, transform: style.transform, transition: style.transitionDuration };
        }),
      );
      expect(finalTargets.every(target => target.visibility === 'visible' && target.opacity === '1' && target.transform === 'none' && target.transition === '0s')).toBe(true);
      console.log(
        `${route} under reduced motion: ${report.motion.declared.length} declared, ${report.motion.running} running, scroll-behavior ${report.motion.scrollBehavior}`,
      );
    }
  });
});

test.describe('with the operating system forcing its own colours', () => {
  test.use({ forcedColors: 'active' });

  test('both stock labels stay readable as text, not as colour', async ({ page }) => {
    await page.goto('/');
    for (const slot of extremeSlots) {
      const card = page.getByRole('link', { name: slot.name, exact: true });
      await expect(card.getByText(slot.stock, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('Available', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Sold out', { exact: true }).first()).toBeVisible();
  });
});

test('the extreme-ratio practice inputs stay out of the release build', async ({ page, context }) => {
  await context.unrouteAll();
  await page.goto(`${releaseOrigin}/bag/${tallSlot.id}`);
  await expect(page.getByRole('heading', { name: 'This bag isn’t available.' })).toBeVisible();
  await expect(page.locator('img')).toHaveCount(0);
  const markers = [tallSlot.id, tallSlot.name, 'tall-ratio', 'stress-inputs'];
  const fixture = readFileSync(sourcePath(tallSlot));
  for (const entry of readdirSync('dist', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const bytes = readFileSync(join(entry.parentPath, entry.name));
    expect(markers.filter(marker => bytes.includes(marker)), entry.name).toEqual([]);
    expect(bytes.includes(fixture) || bytes.includes(fixture.toString('base64')), entry.name).toBe(false);
  }
});
