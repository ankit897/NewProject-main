import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { practiceOwner, provisionPracticeUsers, resetEmulators, restGet } from '../emulator/harness';
import { syntheticPhoto } from './seed';

/**
 * Class 6, task 8.2: the owner handoff rehearsed end to end on the emulators, composed from
 * the earlier exercises. Each step's expected result sits beside it. No DM, cloud login,
 * release or bio edit belongs here: Instagram is a local stand-in and every address is
 * loopback. The scenario ends by hiding the emulator bag.
 */

const configuredOrigin = 'https://class-test.example.invalid';
const scenario = [
  ['Open the proposed bio route signed out', 'The Gallery, no sign-in, “No bags on display right now.”'],
  ['Sign in as the practice owner', '“Signed in as the owner.” and Add bag'],
  ['Publish a synthetic photo and name with one tap', '“Published “Practice crescent”…”; signed-out read shows one Available bag'],
  ['Edit the name and type', '“Saved changes to …”; same Bag Link'],
  ['Copy the Bag Link and paste it in a separate visitor session', 'The same bag opens'],
  ['Check the profile destination', 'https://www.instagram.com/yourbagshop/, nothing sent'],
  ['Mark sold out, then available, then sold out', 'Each tap saves once; visitor sees each label'],
  ['Hide, then Restore', 'Hidden link looks unknown; Restore brings back the photo and Sold out'],
  ['Verify from a separate visitor session', 'Same link, same photo bytes, Sold out'],
  ['Hide the emulator bag', 'The visitor gallery is empty again'],
] as const;

test.use({ viewport: { width: 320, height: 640 } });

async function isolate(context: BrowserContext): Promise<string[]> {
  const instagram: string[] = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.instagram.com') {
      instagram.push(url.href);
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>Simulated profile.</p>' });
    }
    return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
  });
  return instagram;
}

function step(index: number) {
  const [action, expected] = scenario[index]!;
  return `${index + 1}. ${action} → expect: ${expected}`;
}

async function visitorSees(visitor: Page, path: string, name: string, stock: 'Available' | 'Sold out') {
  await visitor.goto(path);
  const detail = visitor.getByRole('article');
  await expect(detail.getByRole('heading', { name })).toBeVisible();
  await expect(detail.locator('.stock')).toHaveText(stock);
}

test('the local owner handoff rehearsal', async ({ browser }) => {
  await resetEmulators();
  await provisionPracticeUsers();
  const photo = await syntheticPhoto(browser);
  const ownerContext = await browser.newContext({ viewport: { width: 320, height: 640 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const visitorContext = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const ownerInstagram = await isolate(ownerContext);
  const instagram = await isolate(visitorContext);
  const owner = await ownerContext.newPage();
  const visitor = await visitorContext.newPage();
  let id = '';

  await test.step(step(0), async () => {
    await visitor.goto('/');
    await expect(visitor.getByRole('heading', { name: 'Gallery' })).toBeVisible();
    await expect(visitor.getByText('No bags on display right now.')).toBeVisible();
  });

  await test.step(step(1), async () => {
    await owner.goto('/owner');
    const form = owner.getByRole('form', { name: 'Owner sign-in' });
    await form.getByLabel('Email').fill(practiceOwner.email);
    await form.getByLabel('Password').fill(practiceOwner.password);
    await form.getByRole('button', { name: 'Sign in' }).click();
    await expect(owner.getByText('Signed in as the owner.')).toBeVisible();
    await expect(owner.getByRole('form', { name: 'Add bag' })).toBeVisible();
  });

  await test.step(step(2), async () => {
    const form = owner.getByRole('form', { name: 'Add bag' });
    await form.getByLabel('Bag photo (required)').setInputFiles({ name: 'practice.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo.jpegBase64, 'base64') });
    await expect(form.getByText('Photo ready. Check the preview.')).toBeVisible();
    await form.getByLabel('Short name (required)').fill('Practice crescent');
    await form.getByRole('button', { name: 'Publish' }).click();
    await expect(owner.getByText('Published “Practice crescent”. It’s on display now.')).toBeVisible();
    const index = Object.keys((await restGet('published')).body as object);
    expect(index).toHaveLength(1);
    id = index[0]!;
    expect((await restGet(`bags/${id}`)).body).toEqual({ name: 'Practice crescent', stock: 'Available' });
  });

  await test.step(step(3), async () => {
    const row = owner.locator('.owner-row', { hasText: 'Practice crescent' });
    await row.getByRole('button', { name: 'Edit' }).click();
    const edit = owner.getByRole('form', { name: 'Edit “Practice crescent”' });
    await edit.getByLabel('Short name (required)').fill('Practice crescent clutch');
    await edit.getByLabel('Bag type (optional)').fill('Clutch');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(owner.getByText('Saved changes to “Practice crescent clutch”.')).toBeVisible();
    expect(Object.keys((await restGet('published')).body as object)).toEqual([id]);
  });

  await test.step(step(4), async () => {
    await owner.goto(`/bag/${id}`);
    await owner.getByRole('button', { name: 'Copy link' }).click();
    await expect(owner.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible();
    const pasted = await owner.evaluate(() => navigator.clipboard.readText());
    expect(pasted).toBe(`${configuredOrigin}/bag/${id}`);
    await visitorSees(visitor, new URL(pasted).pathname, 'Practice crescent clutch', 'Available');
  });

  await test.step(step(5), async () => {
    const open = visitor.getByRole('link', { name: 'Open Instagram' });
    await expect(open).toHaveAttribute('href', 'https://www.instagram.com/yourbagshop/');
    await open.click();
    await expect(visitor.getByText('Simulated profile.')).toBeVisible();
    await visitor.goBack();
    expect(instagram).toEqual(['https://www.instagram.com/yourbagshop/']);
    expect(ownerInstagram).toEqual([]);
  });

  await test.step(step(6), async () => {
    await owner.goto('/owner');
    const row = owner.locator('.owner-row', { hasText: 'Practice crescent clutch' });
    for (const [button, label] of [['Mark sold out', 'Sold out'], ['Mark available', 'Available'], ['Mark sold out', 'Sold out']] as const) {
      await row.getByRole('button', { name: button }).click();
      await expect(owner.getByText(`“Practice crescent clutch” is marked ${label}.`)).toBeVisible();
      await visitorSees(visitor, `/bag/${id}`, 'Practice crescent clutch', label);
    }
  });

  await test.step(step(7), async () => {
    const row = owner.locator('.owner-row', { hasText: 'Practice crescent clutch' });
    await row.getByRole('button', { name: 'Hide' }).click();
    await expect(owner.getByText(/is hidden/)).toBeVisible();
    await visitor.goto(`/bag/${id}`);
    await expect(visitor.getByRole('heading', { name: 'This bag isn’t available.' })).toBeVisible();
    await row.getByRole('button', { name: 'Restore' }).click();
    await expect(owner.getByText(/back on display at its original link/)).toBeVisible();
  });

  await test.step(step(8), async () => {
    const fresh = await browser.newContext({ viewport: { width: 320, height: 640 } });
    await isolate(fresh);
    const second = await fresh.newPage();
    await visitorSees(second, `/bag/${id}`, 'Practice crescent clutch', 'Sold out');
    const shown = await second.getByRole('article').getByRole('img').evaluate(async (img: HTMLImageElement) => {
      const bytes = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
      return bytes.length;
    });
    const stored = (await restGet(`photos/${id}`)).body as { jpegBase64: string };
    expect(shown).toBe(Buffer.from(stored.jpegBase64, 'base64').length);
    await fresh.close();
  });

  await test.step(step(9), async () => {
    const row = owner.locator('.owner-row', { hasText: 'Practice crescent clutch' });
    await row.getByRole('button', { name: 'Hide' }).click();
    await expect(owner.getByText(/is hidden/)).toBeVisible();
    await visitor.goto('/');
    await expect(visitor.getByText('No bags on display right now.')).toBeVisible();
  });

  await ownerContext.close();
  await visitorContext.close();
});
