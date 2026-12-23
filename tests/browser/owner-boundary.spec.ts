import { expect, test, type BrowserContext } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { extremeSlots, practiceOrigin, releaseOrigin } from './fixtures';

/**
 * Class 3's owner boundary in the built files and in the browser. The Firebase SDK ships
 * only in the lazily imported owner chunk, the gallery and detail routes never request it,
 * and with no data target the owner route requests nothing beyond the app shell either.
 */

/** Text that only the Firebase Auth and Realtime Database SDKs carry. */
const sdkMarkers = ['identitytoolkit.googleapis.com', 'firebaseio.com'];

function builtScripts(): { name: string; text: string }[] {
  const assets = join('dist', 'assets');
  return readdirSync(assets)
    .filter(name => name.endsWith('.js'))
    .map(name => ({ name, text: readFileSync(join(assets, name), 'utf8') }));
}

function sdkChunkNames(): string[] {
  return builtScripts().filter(script => sdkMarkers.some(marker => script.text.includes(marker))).map(script => script.name);
}

/** Records every request, and lets only loopback ones through. */
async function recordRequests(context: BrowserContext): Promise<string[]> {
  const requested: string[] = [];
  context.on('request', request => requested.push(request.url()));
  await context.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return hostname === '127.0.0.1' ? route.continue() : route.abort();
  });
  return requested;
}

test('the release entry carries no Firebase code; only a lazily imported owner chunk does', () => {
  const html = readFileSync(join('dist', 'index.html'), 'utf8');
  const entry = /<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/.exec(html)?.[1];
  expect(entry, 'dist/index.html names one module entry').toBeDefined();

  const sdkChunks = sdkChunkNames();
  expect(sdkChunks.length, 'the owner chunk with the Firebase SDK is in the build').toBeGreaterThan(0);
  expect(sdkChunks).not.toContain(entry);
  // No script tag or modulepreload in the shell points at the SDK.
  for (const name of sdkChunks) expect(html).not.toContain(name);

  const entryText = builtScripts().find(script => script.name === entry)!.text;
  expect(entryText).toMatch(/import\(["']\.\/OwnerArea-[\w-]+\.js["']\)/);
});

test('public routes and an unset owner target request no owner code and contact no service', async ({ page, context }) => {
  const requested = await recordRequests(context);
  const sdkChunks = sdkChunkNames();

  for (const path of ['/', `/bag/${extremeSlots[0]!.id}`, '/owner']) {
    await page.goto(releaseOrigin + path);
    await page.waitForLoadState('networkidle');
  }
  await expect(page.getByText('Signed out. Owner sign-in is not connected. Editing is unavailable.')).toBeVisible();

  expect(requested.length).toBeGreaterThan(0);
  expect(requested.filter(url => new URL(url).origin !== releaseOrigin), 'requests outside the release origin').toEqual([]);
  expect(requested.filter(url => sdkChunks.some(name => new URL(url).pathname === `/assets/${name}`))).toEqual([]);
});

test('the dev server without a data target never requests the owner module or the SDK', async ({ page, context }) => {
  const requested = await recordRequests(context);

  await page.goto(`${practiceOrigin}/owner`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Signed out. Owner sign-in is not connected. Editing is unavailable.')).toBeVisible();

  expect(requested.filter(url => new URL(url).origin !== practiceOrigin), 'requests outside the dev origin').toEqual([]);
  expect(requested.filter(url => /\/src\/owner\/|firebase/i.test(url))).toEqual([]);
});
