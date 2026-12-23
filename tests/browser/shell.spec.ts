import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const practice = 'http://127.0.0.1:5174';
const release = 'http://127.0.0.1:4174';
const fixtures = [
  { id: '60713a12-1925-4161-88a4-45ae13759ac1', name: 'Burgundy bag', stock: 'Available', file: 'bag1.jpg', size: [3508, 4961] },
  { id: 'a59e752d-c566-4d4f-8ec2-911dd81db9ea', name: 'Powder blue bag', stock: 'Sold out', file: 'bag2.jpg', size: [2843, 1895] },
] as const;

test.use({ viewport: { width: 320, height: 640 } });

// These checks need only GETs from the two loopback servers, including the original JPEGs.
test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const request = route.request();
    if (request.method() === 'GET' && [practice, release].includes(new URL(request.url()).origin)) return route.continue();
    return route.abort();
  });
});

async function expectPhoto(photo: Locator, fixture: typeof fixtures[number]) {
  await expect(photo).toBeVisible();
  await expect(photo).toHaveAccessibleName(new RegExp(fixture.name));
  const image = await photo.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const box = img.getBoundingClientRect();
    return {
      path: new URL(img.currentSrc).pathname,
      complete: img.complete,
      size: [img.naturalWidth, img.naturalHeight],
      ratioErrorPx: Math.abs(box.height - box.width * img.naturalHeight / img.naturalWidth),
    };
  });
  expect(image.path).toBe(`/practice/photos/${fixture.file}`);
  expect(image.complete).toBe(true);
  expect(image.size).toEqual(fixture.size);
  expect(image.ratioErrorPx).toBeLessThan(1);
}

async function expectPhoneFit(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
}

for (const fixture of fixtures) {
  test(`${fixture.file} decodes on its card and its own direct detail`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Gallery' })).toBeVisible();
    await expect(page.getByText('Loop Index', { exact: true })).toBeVisible();
    await expect(page.getByText('@yourbagshop', { exact: true })).toBeVisible();
    const card = page.getByRole('link', { name: fixture.name, exact: true });
    const path = `/bag/${fixture.id}`;
    await expect(card).toHaveAttribute('href', path);
    await expect(card.getByText(fixture.stock, { exact: true })).toBeVisible();
    await expectPhoto(card.getByRole('img'), fixture);
    await expectPhoneFit(page);
    await card.click();
    await expect(page).toHaveURL(practice + path);

    await page.goto(`${path}?from=class#detail`);
    await page.reload();
    const detail = page.getByRole('article');
    await expect(detail.getByRole('heading', { name: fixture.name })).toBeVisible();
    await expect(detail.getByText(fixture.stock, { exact: true })).toBeVisible();
    await expect(detail.getByText('@yourbagshop', { exact: true })).toBeVisible();
    await expect(detail.getByText(`https://class-test.example.invalid${path}`, { exact: true })).toBeVisible();
    await expectPhoto(detail.getByRole('img'), fixture);
    await expectPhoneFit(page);
    await page.getByRole('link', { name: 'Back to gallery' }).click();
    await expect(page.getByRole('heading', { name: 'Gallery' })).toBeVisible();
  });
}

test('only the local owner view offers a no-write form', async ({ page }) => {
  await page.goto('/owner');
  await expect(page.getByText(/Signed out\..*Editing is unavailable/)).toBeVisible();
  const form = page.getByRole('form', { name: 'Practice owner form' });
  await form.getByLabel('Bag photo (required)').setInputFiles(join('practice', 'photos', fixtures[0].file));
  await form.getByLabel('Short name (required)').fill(fixtures[0].name);
  await expectPhoneFit(page);
  const requests: string[] = [];
  page.on('request', request => requests.push(request.method()));
  await form.getByRole('button', { name: 'Check practice form' }).click();
  await expect(form.getByRole('status')).toHaveText('Practice form checked. Nothing was saved or uploaded.');
  expect(requests).toEqual([]);

  await page.goto(`${release}/owner`);
  await expect(page.getByRole('heading', { name: 'Owner' })).toBeVisible();
  await expect(page.getByText(/Signed out\..*Editing is unavailable/)).toBeVisible();
  await expect(page.locator('form, input, button')).toHaveCount(0);
});

test('the built routes and files exclude both practice records and original photos', async ({ page }) => {
  await page.goto(release);
  await expect(page.getByRole('heading', { name: 'Gallery' })).toBeVisible();
  await expect(page.getByText('The catalogue is not connected.')).toBeVisible();
  await expect(page.locator('a[href^="/bag/"], img')).toHaveCount(0);
  for (const { id } of fixtures) {
    await page.goto(`${release}/bag/${id}`);
    await expect(page.getByRole('heading', { name: 'This bag isn’t available.' })).toBeVisible();
    await expect(page.locator('img')).toHaveCount(0);
  }

  const markers = [...fixtures.flatMap(({ id, name, file }) => [id, name, file]), 'Local exercise only.', 'Practice owner form', 'practice/photos/', 'data:image/'];
  const originals = fixtures.map(({ file }) => readFileSync(join('practice', 'photos', file)));
  for (const file of readdirSync('dist', { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    expect(file.name).not.toMatch(/\.(?:jpe?g|png|webp|avif|gif)$/i);
    const bytes = readFileSync(join(file.parentPath, file.name));
    expect(markers.filter(marker => bytes.includes(marker)), file.name).toEqual([]);
    expect(originals.some(photo => bytes.includes(photo) || bytes.includes(photo.toString('base64'))), file.name).toBe(false);
  }
});
