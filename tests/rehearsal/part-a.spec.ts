import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { databaseUrl } from '../emulator/harness';

/**
 * Class 6, tasks 8.3–8.5: the seeded practice kit and the local rehearsal of Part A.
 * Expected results come from lesson/class-6.md. Every address is loopback.
 */
const practiceId = 'a1c7e0d2-5b3f-4e6a-8c9d-0f1e2d3c4b5a';
const seedJpeg = readFileSync(join('lesson', 'seed-source', 'practice-crescent.jpg'));

test.use({ viewport: { width: 320, height: 640 } });

test('a fresh import exposes exactly the one complete practice bag in the seed namespace', async ({ request }) => {
  const index = await request.get(databaseUrl('published'));
  expect(await index.json()).toEqual({ [practiceId]: true });
  expect(await (await request.get(databaseUrl(`bags/${practiceId}`))).json()).toEqual({ name: 'Practice crescent', stock: 'Available' });
  const photo = await (await request.get(databaseUrl(`photos/${practiceId}`))).json() as { jpegBase64: string; width: number; height: number };
  expect(Buffer.from(photo.jpegBase64, 'base64').equals(seedJpeg)).toBe(true);
  expect([photo.width, photo.height]).toEqual([640, 800]);
  // The seed holds practice identities only, and no file in the seed is a real shop photo.
  const accounts = JSON.parse(readFileSync(join('lesson', 'seed', 'auth_export', 'accounts.json'), 'utf8')) as { users: { email: string }[] };
  expect(accounts.users.map(user => user.email).sort()).toEqual(['other@practice.invalid', 'owner@practice.invalid']);
});

test('the rehearsal build from dist shows the seeded bag and reopens its link directly', async ({ page, context }) => {
  const reads: URL[] = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (url.port === '9000') reads.push(url);
    return route.continue();
  });
  await page.goto('/');
  const card = page.getByRole('link', { name: 'Practice crescent', exact: true });
  await expect(card).toBeVisible();
  await expect(card.locator('.stock')).toHaveText('Available');
  await card.click();
  const detail = page.getByRole('article');
  await expect(detail.getByRole('heading', { name: 'Practice crescent' })).toBeVisible();
  const shown = await detail.getByRole('img').evaluate(async (img: HTMLImageElement) => {
    const bytes = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  expect(Buffer.from(shown, 'base64').equals(seedJpeg)).toBe(true);

  await detail.getByRole('button', { name: 'Copy link' }).click();
  await expect(detail.getByRole('status')).toHaveText('Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(`http://127.0.0.1:4173/bag/${practiceId}`);
  const tab = await context.newPage();
  await tab.goto(link);
  await tab.reload();
  await expect(tab.getByRole('article').getByRole('heading', { name: 'Practice crescent' })).toBeVisible();
  await expect(tab.getByRole('article').locator('.stock')).toHaveText('Available');

  // Every data read went to the loopback emulator in the seed's namespace.
  expect(reads.length).toBeGreaterThan(0);
  for (const url of reads) {
    expect(url.origin).toBe('http://127.0.0.1:9000');
    expect(url.searchParams.get('ns')).toBe('demo-bag-showcase-default-rtdb');
    expect(url.searchParams.has('auth')).toBe(false);
  }
});

test('the rehearsal build carries no seed, lesson tools, practice photos or secrets', () => {
  for (const entry of readdirSync('dist-rehearsal', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const bytes = readFileSync(join(entry.parentPath, entry.name));
    expect(entry.name).not.toMatch(/\.(?:jpe?g|png|webp)$/i);
    for (const marker of [practiceId, 'Practice crescent', seedJpeg.toString('base64').slice(0, 64), 'practice-owner-only', 'lesson/', 'Bearer owner']) {
      expect(bytes.includes(marker), `${entry.name} contains ${marker}`).toBe(false);
    }
  }
});
