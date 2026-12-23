import type { Browser } from '@playwright/test';
import { newListingId } from '../../src/bag-link';
import type { PhotoRecord, StockState } from '../../src/listing-record';
import { practiceOwner, restRequest, signInRest } from '../emulator/harness';

/**
 * Owner-side setup for the connected-screen checks: ordinary REST writes signed in as the
 * practice owner, so the rules apply. A synthetic JPEG drawn in Chrome stands in for a
 * prepared display photo: it decodes in the page, unlike the byte-only test photos.
 */
let cached: PhotoRecord | null = null;

export async function syntheticPhoto(browser: Browser): Promise<PhotoRecord> {
  if (cached) return cached;
  const page = await browser.newPage();
  try {
    const jpegBase64 = await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(640, 800);
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#f1eee8';
      context.fillRect(0, 0, 640, 800);
      context.fillStyle = '#6e182c';
      context.fillRect(140, 300, 360, 380);
      context.lineWidth = 24;
      context.strokeStyle = '#6e182c';
      context.beginPath();
      context.arc(320, 300, 120, Math.PI, 0);
      context.stroke();
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    });
    cached = { jpegBase64, width: 640, height: 800 };
    return cached;
  } finally {
    await page.close();
  }
}

export async function ownerToken(): Promise<string> {
  return signInRest(practiceOwner);
}

async function expectOk(result: Promise<{ status: number; body: unknown }>, action: string): Promise<void> {
  const { status, body } = await result;
  if (status !== 200) throw new Error(`${action} failed with HTTP ${status}: ${JSON.stringify(body)}`);
}

export async function publishBag(photo: PhotoRecord, name: string, stock: StockState = 'Available'): Promise<string> {
  const id = newListingId();
  const idToken = await ownerToken();
  await expectOk(restRequest('PATCH', '', {
    idToken,
    body: { [`bags/${id}`]: { name, stock: 'Available' }, [`photos/${id}`]: photo, [`published/${id}`]: true },
  }), 'Publish');
  if (stock !== 'Available') await setStock(id, stock);
  return id;
}

export async function setStock(id: string, stock: StockState): Promise<void> {
  await expectOk(restRequest('PUT', `bags/${id}/stock`, { idToken: await ownerToken(), body: stock }), 'Set stock');
}

/** Removes the marker and returns once the server has acknowledged it. */
export async function hideBag(id: string): Promise<void> {
  await expectOk(restRequest('DELETE', `published/${id}`, { idToken: await ownerToken() }), 'Hide');
}

export async function restoreBag(id: string): Promise<void> {
  await expectOk(restRequest('PUT', `published/${id}`, { idToken: await ownerToken(), body: true }), 'Restore');
}

export const practiceCampaign = { title: 'Diwali edit', message: 'Festive bags all week. Ask us on Instagram.' };

/** Publishes the festival poster, details and marker in one owner write. */
export async function publishCampaign(poster: PhotoRecord): Promise<void> {
  await expectOk(restRequest('PATCH', '', {
    idToken: await ownerToken(),
    body: { 'campaign/details': practiceCampaign, 'campaign/poster': poster, 'campaign/live': true },
  }), 'Publish campaign');
}

export async function takeDownCampaign(): Promise<void> {
  await expectOk(restRequest('DELETE', 'campaign/live', { idToken: await ownerToken() }), 'Take down campaign');
}
