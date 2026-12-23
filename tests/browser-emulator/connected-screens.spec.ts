import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { parseBagLink } from '../../src/bag-link';
import type { PhotoRecord } from '../../src/listing-record';
import { practiceOwner, provisionPracticeUsers, resetEmulators } from '../emulator/harness';
import { auditScreen, focusIndicatorMinimum, summarise, walkFocusOrder } from '../browser/checks';
import { phonePhotoFixtures } from '../fixtures/phone-photo-fixtures';
import { hideBag, practiceCampaign, publishBag, publishCampaign, syntheticPhoto } from './seed';

/**
 * Class 5, task 6.7: both sharing actions and Class 1's 320 px, contrast, target-size,
 * keyboard, screen-reader, enlarged-text and motion checks on the connected visitor and
 * owner screens, in their success, pending, disabled and error states. Instagram is a
 * local stand-in; no message is ever sent.
 */

const configuredOrigin = 'https://class-test.example.invalid';
const instruction = 'Copy this bag’s link or take a screenshot. DM the link or screenshot to @yourbagshop on Instagram to ask for the price.';
let photo: PhotoRecord;

test.use({ viewport: { width: 320, height: 640 } });

test.beforeAll(async ({ browser }) => {
  photo = await syntheticPhoto(browser);
});

test.beforeEach(async () => {
  await resetEmulators();
  await provisionPracticeUsers();
});

interface Gate {
  /** Hold database answers until `release` is called. */
  hold(): void;
  release(): void;
  /** Make the database unreachable until `restore` is called. */
  fail(): void;
  restore(): void;
  instagram: string[];
}

async function isolate(context: BrowserContext): Promise<Gate> {
  let held: Route[] | null = null;
  let failing = false;
  const instagram: string[] = [];
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'www.instagram.com') {
      instagram.push(`${request.method()} ${url.href}`);
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Instagram (local stand-in)</title><p>Simulated profile.</p>' });
    }
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (url.port === '9000') {
      if (failing) return route.abort('internetdisconnected');
      if (held) { held.push(route); return; }
    }
    return route.continue();
  });
  return {
    hold: () => { held ??= []; },
    release: () => { const waiting = held ?? []; held = null; for (const route of waiting) void route.continue(); },
    fail: () => { failing = true; },
    restore: () => { failing = false; },
    instagram,
  };
}

async function audit(page: Page, label: string, motion: 'normal' | 'none' = 'normal') {
  const report = await auditScreen(page, label, { motion });
  console.log(summarise(report));
}

async function signInAsOwner(page: Page): Promise<void> {
  await page.goto('/owner');
  const form = page.getByRole('form', { name: 'Owner sign-in' });
  await form.getByLabel('Email').fill(practiceOwner.email);
  await form.getByLabel('Password').fill(practiceOwner.password);
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/saved bags?\./)).toBeVisible();
}

test('Copy link copies the exact Bag Link, and a fresh signed-out browser opens the same bag', async ({ page, browser }) => {
  const gate = await isolate(page.context());
  const id = await publishBag(photo, 'Practice crescent');
  await page.goto(`/bag/${id}?from=instagram#top`);
  const detail = page.getByRole('article');
  await expect(detail.getByText(instruction, { exact: true })).toBeVisible();
  await expect(detail.locator('.byline')).toContainText('@yourbagshop');
  const link = `${configuredOrigin}/bag/${id}`;
  await expect(detail.locator('code')).toHaveText(link);

  await detail.getByRole('button', { name: 'Copy link' }).click();
  await expect(detail.getByRole('status')).toHaveText('Link copied');
  const pasted = await page.evaluate(() => navigator.clipboard.readText());
  expect(pasted).toBe(link);
  expect(parseBagLink(pasted, configuredOrigin)).toBe(id);
  await audit(page, 'detail after Link copied');

  // Paste into a fresh, signed-out browser. The configured origin is not served locally,
  // so the pasted path opens on the loopback site.
  const fresh = await browser.newContext({ viewport: { width: 320, height: 640 } });
  await isolate(fresh);
  const visitor = await fresh.newPage();
  await visitor.goto(new URL(pasted).pathname);
  await expect(visitor.getByRole('article').getByRole('heading', { name: 'Practice crescent' })).toBeVisible();
  await expect(visitor.getByRole('article').locator('.stock')).toHaveText('Available');
  await fresh.close();
  expect(gate.instagram).toEqual([]);
});

for (const failure of ['refused', 'missing'] as const) {
  test(`a ${failure} clipboard offers the identical link for manual copying`, async ({ page }) => {
    await isolate(page.context());
    await page.addInitScript(mode => {
      const value = mode === 'missing'
        ? undefined
        : { writeText: () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')) };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
    }, failure);
    const id = await publishBag(photo, 'Sold satchel', 'Sold out');
    await page.goto(`/bag/${id}`);
    const detail = page.getByRole('article');
    await expect(detail.locator('.stock')).toHaveText('Sold out');
    await detail.getByRole('button', { name: 'Copy link' }).click();
    const manual = detail.getByLabel('Press and hold to copy this link.');
    await expect(manual).toBeFocused();
    await expect(manual).toHaveValue(`${configuredOrigin}/bag/${id}`);
    await expect(manual).toHaveAttribute('readonly', '');
    expect(await manual.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)))
      .toBe(`${configuredOrigin}/bag/${id}`);
    await expect(detail.getByRole('status')).toHaveText('');
    await audit(page, `detail with ${failure} clipboard`);
  });
}

test('Open Instagram is the ordinary HTTPS profile, on available and sold-out bags, and sends nothing', async ({ page }) => {
  const gate = await isolate(page.context());
  for (const stock of ['Available', 'Sold out'] as const) {
    const id = await publishBag(photo, `${stock} tote`, stock);
    await page.goto(`/bag/${id}`);
    const open = page.getByRole('article').getByRole('link', { name: 'Open Instagram' });
    await expect(open).toHaveAttribute('href', 'https://www.instagram.com/yourbagshop/');
    await expect(page.getByRole('article').getByRole('button', { name: 'Copy link' })).toBeVisible();
    await open.click();
    await expect(page.getByText('Simulated profile.')).toBeVisible();
    await page.goBack();
  }
  // Only the two profile page loads: no message, attachment or prefilled text.
  expect(gate.instagram).toEqual(['GET https://www.instagram.com/yourbagshop/', 'GET https://www.instagram.com/yourbagshop/']);
});

test('visitor screens pass the phone checks in pending, success, empty, unavailable and error states', async ({ page }) => {
  const gate = await isolate(page.context());
  await page.goto('/');
  await expect(page.getByText('No bags on display right now.')).toBeVisible();
  await audit(page, 'gallery confirmed empty');

  const shown = await publishBag(photo, 'Tall geometry fixture with averylongunbreakablenametokenhere');
  const sold = await publishBag(photo, 'Sold satchel', 'Sold out');
  const hidden = await publishBag(photo, 'Hidden clutch');
  await hideBag(hidden);

  gate.hold();
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Loading the catalogue…');
  await audit(page, 'gallery pending');
  gate.release();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await audit(page, 'gallery shown');

  for (const id of [shown, sold]) {
    gate.hold();
    await page.goto(`/bag/${id}`);
    await expect(page.getByRole('status')).toHaveText('Loading this bag…');
    await audit(page, `detail pending ${id === sold ? 'sold out' : 'available'}`);
    gate.release();
    await expect(page.getByRole('article')).toBeVisible();
    await audit(page, `detail ${id === sold ? 'sold out' : 'available'}`);
    const names = ['Back to gallery', 'Copy link', 'Open Instagram'];
    const steps = await walkFocusOrder(page, names.length);
    expect(steps.map(step => step.name)).toEqual(names);
    for (const step of steps) {
      expect(step.outlineWidthPx, `${step.name} focus width`).toBeGreaterThanOrEqual(2);
      expect(step.outlineContrast, `${step.name} focus contrast`).toBeGreaterThanOrEqual(focusIndicatorMinimum);
    }
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
    await audit(page, `detail ${id === sold ? 'sold out' : 'available'} at 200% text`);
  }

  await page.goto(`/bag/${hidden}`);
  await expect(page.getByRole('heading', { name: 'This bag isn’t available.' })).toBeVisible();
  await audit(page, 'unavailable');

  gate.fail();
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('We can’t load the catalogue right now. Try again.');
  await audit(page, 'gallery service error');
  await page.goto(`/bag/${shown}`);
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await audit(page, 'detail service error');
  gate.restore();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('article')).toBeVisible();
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('connected visitor and owner screens start final, static and usable', async ({ page }) => {
    await isolate(page.context());
    const id = await publishBag(photo, 'Practice crescent');
    for (const path of ['/', `/bag/${id}`]) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('[data-motion-state]')).toHaveCount(0);
      await audit(page, `${path} reduced motion`, 'none');
    }
    await signInAsOwner(page);
    await expect(page.locator('[data-motion-state]')).toHaveCount(0);
    await audit(page, 'owner reduced motion', 'none');
  });
});

test('owner screens pass the phone checks signed out, signed in, pending, disabled and with errors', async ({ page }) => {
  const gate = await isolate(page.context());
  await publishBag(photo, 'Practice crescent');
  await page.goto('/owner');
  await expect(page.getByRole('form', { name: 'Owner sign-in' })).toBeVisible();
  await audit(page, 'owner signed out');
  const signIn = page.getByRole('form', { name: 'Owner sign-in' });
  await signIn.getByLabel('Email').fill(practiceOwner.email);
  await signIn.getByLabel('Password').fill('not-the-password');
  await signIn.getByRole('button', { name: 'Sign in' }).click();
  await expect(signIn.getByText('Check the email and password, then try again.')).toBeVisible();
  await audit(page, 'owner sign-in error');

  await signInAsOwner(page);
  await expect(page.getByRole('img', { name: 'Photo of Practice crescent' })).toBeVisible();
  await audit(page, 'owner signed in');
  const names = await page.locator('main').getByRole('button').allInnerTexts();
  expect(names).toEqual(expect.arrayContaining(['Sign out', 'Publish', 'Mark sold out', 'Edit', 'Hide']));
  await expect(page.locator('main').getByLabel(/price/i)).toHaveCount(0);

  // An unreadable photo: the error state keeps the form.
  const add = page.getByRole('form', { name: 'Add bag' });
  await add.getByLabel('Bag photo (required)').setInputFiles(phonePhotoFixtures.notAnImage);
  await expect(add.getByText(/couldn’t read that photo/)).toBeVisible();
  await audit(page, 'owner photo error');

  // A held stock tap: the row's actions are disabled and still readable until the server answers.
  const row = page.locator('.owner-row', { hasText: 'Practice crescent' });
  gate.hold();
  await row.getByRole('button', { name: 'Mark sold out' }).click();
  await expect(row.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await expect(row.getByRole('button', { name: 'Edit' })).toBeDisabled();
  await audit(page, 'owner stock pending and disabled');
  gate.release();
  await expect(page.getByText('“Practice crescent” is marked Sold out.')).toBeVisible();
  await audit(page, 'owner stock confirmed');

  // The edit form, with a validation error, at 200% text.
  await row.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('form', { name: 'Edit “Practice crescent”' });
  await edit.getByLabel('Short name (required)').fill('Crescent ₹1200');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit.getByText('Leave prices out of the bag name. Visitors ask for the price by DM.')).toBeVisible();
  await audit(page, 'owner edit error');
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
  await audit(page, 'owner edit at 200% text');
});

test('a live festival campaign passes the phone checks on the Gallery and in the owner area', async ({ page }) => {
  await isolate(page.context());
  await publishBag(photo, 'Practice crescent');
  await publishCampaign(photo);
  await page.goto('/');
  const banner = page.getByRole('region', { name: practiceCampaign.title });
  await expect(banner.getByRole('img', { name: `Campaign poster: ${practiceCampaign.title}` })).toBeVisible();
  await expect(banner.getByText(practiceCampaign.message)).toBeVisible();
  // The poster keeps its own opaque mat, outside the glass caption.
  expect(await banner.locator('img').evaluate(img => img.closest('.liquid-surface') === null && img.parentElement?.classList.contains('photo-mat'))).toBe(true);
  await audit(page, 'gallery with campaign');
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
  await audit(page, 'gallery with campaign at 200% text');

  await signInAsOwner(page);
  const section = page.getByRole('region', { name: 'Festival campaign' });
  await expect(section.getByText('On the Gallery now.')).toBeVisible();
  await audit(page, 'owner campaign live');
  await section.getByRole('button', { name: 'Edit campaign' }).click();
  await expect(section.getByRole('form', { name: 'Edit campaign' })).toBeVisible();
  await audit(page, 'owner campaign edit form');
});
