import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { newListingId } from '../../src/bag-link';
import { containsPriceAmount, type PhotoRecord } from '../../src/listing-record';
import { databaseUrl, provisionPracticeUsers, resetEmulators } from '../emulator/harness';
import { hideBag, practiceCampaign, publishBag, publishCampaign, restoreBag, setStock, syntheticPhoto, takeDownCampaign } from './seed';

/**
 * Class 5, task 6.6: the public privacy and no-price regression suite, in Chrome at phone
 * width against the emulators. A warmed gallery, detail, photo and history are compared,
 * after an acknowledged Hide, with an unknown ID on direct open, refresh, Back, a return
 * from Instagram (simulated locally) and a second signed-out browser. Then Restore, and
 * the same with the database unreachable.
 */

const name = 'Practice crescent';
const instagramStub = '<!doctype html><title>Instagram (local stand-in)</title><p>Simulated Instagram page. Nothing was sent.</p>';
let photo: PhotoRecord;

test.use({ viewport: { width: 320, height: 640 } });

test.beforeAll(async ({ browser }) => {
  photo = await syntheticPhoto(browser);
});

test.beforeEach(async () => {
  await resetEmulators();
  await provisionPracticeUsers();
});

/** Loopback only. Instagram is answered by a local stand-in; nothing else leaves the machine. */
async function isolate(context: BrowserContext, options: { databaseDown?: () => boolean } = {}): Promise<string[]> {
  const outside: string[] = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.instagram.com') return route.fulfill({ contentType: 'text/html', body: instagramStub });
    if (url.hostname !== '127.0.0.1') {
      outside.push(url.href);
      return route.abort();
    }
    if (url.port === '9000' && options.databaseDown?.()) return route.abort('internetdisconnected');
    return route.continue();
  });
  return outside;
}

/**
 * Records, in every document of the page, any moment the bag's name or a photo is on screen
 * after the page was suspended or resumed, so a stale flash is caught even if it is brief.
 */
async function recordFlashes(page: Page): Promise<void> {
  await page.addInitScript(({ bagName }) => {
    const seen: string[] = [];
    (window as unknown as { __flashes: string[] }).__flashes = seen;
    let watching = false;
    const check = (when: string) => {
      if (!watching) return;
      const main = document.querySelector('main');
      if (!main) return;
      if (main.textContent?.includes(bagName)) seen.push(`${when}: name`);
      if (main.querySelector('img')) seen.push(`${when}: photo`);
    };
    (window as unknown as { __watchFlashes: () => void }).__watchFlashes = () => { watching = true; check('start'); };
    window.addEventListener('pageshow', event => { if (event.persisted) check('pageshow'); });
    new MutationObserver(() => check('mutation')).observe(document, { subtree: true, childList: true, characterData: true });
  }, { bagName: name });
}

async function watchFlashes(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __watchFlashes: () => void }).__watchFlashes());
}

async function flashes(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __flashes: string[] }).__flashes);
}

async function expectUnavailable(page: Page, label: string): Promise<string> {
  await expect(page.getByRole('heading', { name: 'This bag isn’t available.' }), label).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to gallery' }), label).toBeVisible();
  const main = page.locator('main');
  await expect(main.locator('img, button, input, code'), `${label}: no photo or share controls`).toHaveCount(0);
  await expect(main, `${label}: no bag details`).not.toContainText(name);
  // Motion markers depend on scroll position and history, not on the bag; compare without them.
  return (await main.innerHTML()).replace(/ data-motion-state="[a-z]+"/g, '');
}

async function expectBag(page: Page, stock: 'Available' | 'Sold out'): Promise<void> {
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name })).toBeVisible();
  await expect(detail.locator('.stock')).toHaveText(stock);
  const image = detail.getByRole('img', { name: `Photo of ${name}` });
  await expect(image).toBeVisible();
  // The displayed bytes are exactly the stored display JPEG.
  const shown = await image.evaluate(async (img: HTMLImageElement) => {
    const bytes = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  expect(shown).toBe(photo.jpegBase64);
}

/** The raw public answers for one bag, as any signed-out client would get them. */
async function rawPublic(page: Page, id: string): Promise<unknown[]> {
  const answers = [];
  for (const path of ['published', `published/${id}`, `bags/${id}`, `photos/${id}`]) {
    const response = await page.request.get(databaseUrl(path), { headers: { 'Cache-Control': 'no-cache' } });
    answers.push({ path: path.replace(id, '<id>'), status: response.status(), body: await response.text() });
  }
  return answers;
}

test('a hidden bag looks exactly like an unknown one everywhere public, then Restore brings it back', async ({ page, browser }) => {
  const outside = await isolate(page.context());
  const id = await publishBag(photo, name);
  const unknown = newListingId();
  await recordFlashes(page);

  // Warm the gallery, the detail, its photo and the history.
  await page.goto('/');
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page).toHaveURL(`/bag/${id}`);
  await expectBag(page, 'Available');
  const shellPublished = await (await page.request.get(`/bag/${id}`)).text();

  // Hide, wait for the acknowledgement, and mark sold out while hidden.
  await hideBag(id);
  await setStock(id, 'Sold out');
  await watchFlashes(page);

  // Refresh of the warmed link.
  await page.reload();
  await watchFlashes(page);
  const hiddenScreen = await expectUnavailable(page, 'refresh');
  // Back to the gallery, which no longer lists it, then Forward to the old link.
  await page.goBack();
  await watchFlashes(page);
  await expect(page.getByRole('heading', { name: 'Gallery' })).toBeVisible();
  await expect(page.getByText('No bags on display right now.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(name);
  await page.goForward();
  await watchFlashes(page);
  expect(await expectUnavailable(page, 'forward')).toBe(hiddenScreen);
  // Direct open, exactly like an unknown ID.
  await page.goto(`/bag/${id}`);
  await watchFlashes(page);
  expect(await expectUnavailable(page, 'direct open')).toBe(hiddenScreen);
  await page.goto(`/bag/${unknown}`);
  expect(await expectUnavailable(page, 'unknown ID')).toBe(hiddenScreen);
  expect(await flashes(page)).toEqual([]);

  // The initial HTML and head are the same generic shop shell for every route.
  const shellHidden = await (await page.request.get(`/bag/${id}`)).text();
  const shellUnknown = await (await page.request.get(`/bag/${unknown}`)).text();
  expect(shellHidden).toBe(shellUnknown);
  expect(shellHidden).toBe(shellPublished);
  for (const html of [shellHidden]) {
    expect(html).not.toContain(name);
    expect(html).not.toMatch(/og:|twitter:|application\/ld\+json|sitemap|serviceWorker/i);
  }
  await expect(page).toHaveTitle('Loop Index · The Bag Issue');
  // Raw database answers: the hidden bag and an unknown one get identical refusals.
  const rawHidden = await rawPublic(page, id);
  expect(rawHidden).toEqual(await rawPublic(page, unknown));
  expect(JSON.stringify(rawHidden)).not.toContain(name);
  expect(JSON.stringify(rawHidden)).not.toContain(photo.jpegBase64.slice(0, 40));

  // A second, fresh signed-out browser.
  const second = await browser.newContext({ viewport: { width: 320, height: 640 } });
  await isolate(second);
  const other = await second.newPage();
  await other.goto(`/bag/${id}`);
  expect(await expectUnavailable(other, 'second browser')).toBe(hiddenScreen);
  await other.goto('/');
  await expect(other.getByText('No bags on display right now.')).toBeVisible();

  // Restore: the same link shows the saved photo and the stock set while hidden.
  await restoreBag(id);
  await page.goto(`/bag/${id}`);
  await expectBag(page, 'Sold out');
  await other.reload();
  await expect(other.getByRole('link', { name, exact: true })).toBeVisible();
  await second.close();
  expect(outside).toEqual([]);
});

test('returning from Instagram after a Hide shows the neutral screen, with no stale flash', async ({ page }) => {
  await isolate(page.context());
  const id = await publishBag(photo, name);
  await recordFlashes(page);
  await page.goto(`/bag/${id}`);
  await expectBag(page, 'Available');
  const open = page.getByRole('link', { name: 'Open Instagram' });
  await expect(open).toHaveAttribute('href', 'https://www.instagram.com/yourbagshop/');
  await open.click();
  await expect(page.getByText('Simulated Instagram page. Nothing was sent.')).toBeVisible();

  await hideBag(id);
  await page.goBack();
  await watchFlashes(page);
  await expectUnavailable(page, 'back from Instagram');
  expect(await flashes(page)).toEqual([]);

  await restoreBag(id);
  await page.reload();
  await expectBag(page, 'Available');
});

test('with the database unreachable, pages show the service error and never stale details or photos', async ({ page }) => {
  let down = false;
  await isolate(page.context(), { databaseDown: () => down });
  const id = await publishBag(photo, name);
  await page.goto('/');
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
  await page.goto(`/bag/${id}`);
  await expectBag(page, 'Available');

  // Hide, then restore, then lose the database: no reuse of what was seen before.
  await hideBag(id);
  await restoreBag(id);
  down = true;
  await recordFlashes(page);
  for (const path of [`/bag/${id}`, '/']) {
    await page.goto(path);
    await watchFlashes(page);
    await expect(page.getByText('We can’t load the catalogue right now. Try again.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(page.locator('main img')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(name);
    await expect(page.locator('main')).not.toContainText(/sold out/i);
    expect(await flashes(page)).toEqual([]);
  }
  down = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
});

test('public pages, metadata and raw responses carry no price and no commerce function', async ({ page }) => {
  await isolate(page.context());
  const id = await publishBag(photo, name);
  const sold = await publishBag(photo, 'Sold satchel', 'Sold out');
  const pages = ['/', `/bag/${id}`, `/bag/${sold}`, `/bag/${newListingId()}`];
  for (const path of pages) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const text = await page.locator('body').innerText();
    expect(containsPriceAmount(text), `${path}: no price amount`).toBe(false);
    expect(text, `${path}: no commerce`).not.toMatch(/add to cart|checkout|buy now|pay now|basket|\bcart\b/i);
    await expect(page.locator('input[name*="price" i], [data-price], [itemprop="price"]')).toHaveCount(0);
    const head = await page.locator('head').innerHTML();
    expect(head).not.toMatch(/price|og:|product|ld\+json/i);
  }
  // The detail tells visitors to ask for the price, and nothing more.
  await page.goto(`/bag/${sold}`);
  await expect(page.getByText('Copy this bag’s link or take a screenshot. DM the link or screenshot to @yourbagshop on Instagram to ask for the price.', { exact: true })).toBeVisible();
  // Raw public records hold only the designed fields.
  const bag = await (await page.request.get(databaseUrl(`bags/${id}`))).json() as Record<string, unknown>;
  const stored = await (await page.request.get(databaseUrl(`photos/${id}`))).json() as Record<string, unknown>;
  expect(Object.keys(bag).sort()).toEqual(['name', 'stock']);
  expect(Object.keys(stored).sort()).toEqual(['height', 'jpegBase64', 'width']);
  const index = await (await page.request.get(databaseUrl('published'))).json() as Record<string, unknown>;
  expect(Object.values(index).every(value => value === true)).toBe(true);
});

test('a taken-down campaign leaves nothing public: page, head and raw answers match a never-saved one', async ({ page }) => {
  await isolate(page.context());
  const rawCampaign = async () => {
    const answers = [];
    for (const path of ['campaign/live', 'campaign/details', 'campaign/poster', 'campaign']) {
      const response = await page.request.get(databaseUrl(path));
      answers.push({ path, status: response.status(), body: await response.text() });
    }
    return answers;
  };
  const never = await rawCampaign();
  await page.goto('/');
  await expect(page.getByText('No bags on display right now.')).toBeVisible();
  const neverScreen = (await page.locator('main').innerHTML()).replace(/ data-motion-state="[a-z]+"/g, '');

  await publishCampaign(photo);
  await page.reload();
  await expect(page.getByRole('region', { name: practiceCampaign.title })).toBeVisible();
  await takeDownCampaign();
  await page.reload();
  await expect(page.getByText('No bags on display right now.')).toBeVisible();
  expect((await page.locator('main').innerHTML()).replace(/ data-motion-state="[a-z]+"/g, '')).toBe(neverScreen);
  expect(await rawCampaign()).toEqual(never);
  const html = await (await page.request.get('/')).text();
  expect(html).not.toContain(practiceCampaign.title);
  await expect(page.locator('head')).not.toContainText(practiceCampaign.title);
});
