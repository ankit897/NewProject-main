/**
 * Class 3, task 3.3: the database rules, tested directly over REST rather than through the
 * app's buttons. Three ordinary clients make every request: signed out, signed in with a
 * different UID, and the pinned practice owner. Each write is followed by a fresh owner
 * read, so a refusal is proven by what the server still holds, not by the status alone.
 *
 * Every request names the rules-covered namespace (see `harness.ts`); nothing here uses
 * emulator admin access except the per-test reset in `setup.ts`.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { newListingId } from '../../src/bag-link';
import { maxPhotoBase64Length, type PhotoRecord } from '../../src/listing-record';
import { otherUser, practiceOwner, preparedPhoto, restGet, restRequest, signInRest, type RestResult } from './harness';

type Client = { readonly label: string; readonly token: () => string | undefined };

let ownerToken: string;
let otherToken: string;

const anonymous: Client = { label: 'signed out', token: () => undefined };
const wrongUid: Client = { label: 'wrong UID', token: () => otherToken };
const owner: Client = { label: 'owner', token: () => ownerToken };
const nonOwners = [anonymous, wrongUid] as const;

const publishedBag = { name: 'Published practice tote', type: 'Tote', stock: 'Available' } as const;
const hiddenBag = { name: 'Hidden practice clutch', stock: 'Sold out' } as const;
const publishedPhoto = preparedPhoto(21, 1200, 900);
const hiddenPhoto = preparedPhoto(22, 900, 1200);

let publishedId: string;
let hiddenId: string;

/** The values every refused response must not echo. */
const privateMarkers = () => [hiddenBag.name, hiddenPhoto.jpegBase64, hiddenId, 'Sold out'];

function expectRefused(result: RestResult, what: string): void {
  expect(result.status, what).toBeGreaterThanOrEqual(400);
  const body = JSON.stringify(result.body);
  for (const marker of privateMarkers()) expect(body, `${what} leaked ${marker}`).not.toContain(marker);
}

function expectAccepted(result: RestResult, what: string): void {
  expect(result.status, `${what}: ${JSON.stringify(result.body)}`).toBe(200);
}

/** One atomic multi-path update at the root, as the SDK's `update()` sends it. */
function multiPath(client: Client, changes: Record<string, unknown>): Promise<RestResult> {
  return restRequest('PATCH', '', { idToken: client.token(), body: changes });
}

function publishChanges(id: string, bag: object, photo: object, marker: unknown = true): Record<string, unknown> {
  return { [`bags/${id}`]: bag, [`photos/${id}`]: photo, [`published/${id}`]: marker };
}

interface ServerState {
  readonly bags: unknown;
  readonly published: unknown;
  readonly photos: Record<string, unknown>;
}

/** A fresh owner read of everything the tests can touch. */
async function serverState(ids: readonly string[]): Promise<ServerState> {
  const bags = await restGet('bags', ownerToken);
  const published = await restGet('published');
  expectAccepted(bags, 'owner bag list');
  expectAccepted(published, 'public index');
  const photos: Record<string, unknown> = {};
  for (const id of ids) {
    const photo = await restGet(`photos/${id}`, ownerToken);
    expectAccepted(photo, `owner photo read ${id}`);
    photos[id] = photo.body;
  }
  return { bags: bags.body, published: published.body, photos };
}

beforeEach(async () => {
  ownerToken = await signInRest(practiceOwner);
  otherToken = await signInRest(otherUser);
  publishedId = newListingId();
  hiddenId = newListingId();
  // The owner publishes both through the rules, then hides one: the setup is itself a rules path.
  expectAccepted(await multiPath(owner, publishChanges(publishedId, publishedBag, publishedPhoto)), 'seed published');
  expectAccepted(await multiPath(owner, publishChanges(hiddenId, { name: hiddenBag.name, stock: 'Available' }, hiddenPhoto)), 'seed hidden');
  expectAccepted(await restRequest('PUT', `bags/${hiddenId}/stock`, { idToken: ownerToken, body: 'Sold out' }), 'seed stock');
  expectAccepted(await restRequest('DELETE', `published/${hiddenId}`, { idToken: ownerToken }), 'seed hide');
});

describe('reads', () => {
  it('lists only live IDs in the public index, for every client', async () => {
    for (const client of [anonymous, wrongUid, owner]) {
      const index = await restGet('published', client.token());
      expectAccepted(index, `${client.label} index`);
      expect(index.body, client.label).toEqual({ [publishedId]: true });
    }
    // Shallow and ordered index reads reveal no more than the plain read.
    const shallow = await restRequest('GET', 'published', { query: { shallow: 'true' } });
    expect(shallow.body).toEqual({ [publishedId]: true });
  });

  it.each(nonOwners)('refuses root, parent, shallow and query reads to a $label client', async client => {
    const reads: [string, Record<string, string>][] = [
      ['', {}],
      ['', { shallow: 'true' }],
      ['bags', {}],
      ['bags', { shallow: 'true' }],
      ['bags', { orderBy: '"$key"', limitToFirst: '5' }],
      ['photos', {}],
      ['photos', { shallow: 'true' }],
      ['photos', { orderBy: '"$key"', limitToFirst: '5' }],
    ];
    for (const [path, query] of reads) {
      expectRefused(await restRequest('GET', path, { idToken: client.token(), query }), `${client.label} GET /${path} ${JSON.stringify(query)}`);
    }
  });

  it.each(nonOwners)('serves a published bag and photo by name, and nothing hidden, to a $label client', async client => {
    const token = client.token();
    expect(await restGet(`bags/${publishedId}`, token)).toEqual({ status: 200, body: publishedBag });
    expect(await restGet(`photos/${publishedId}`, token)).toEqual({ status: 200, body: publishedPhoto });
    expect(await restGet(`bags/${publishedId}/name`, token)).toEqual({ status: 200, body: publishedBag.name });

    for (const path of [`bags/${hiddenId}`, `bags/${hiddenId}/name`, `bags/${hiddenId}/stock`, `photos/${hiddenId}`,
      `photos/${hiddenId}/jpegBase64`]) {
      expectRefused(await restGet(path, token), `${client.label} GET /${path}`);
    }
    // The hidden marker reads exactly like an unknown one.
    const unknownId = newListingId();
    expect(await restGet(`published/${hiddenId}`, token)).toEqual(await restGet(`published/${unknownId}`, token));
    expect((await restGet(`bags/${unknownId}`, token)).status).toBe((await restGet(`bags/${hiddenId}`, token)).status);
    expect((await restGet(`photos/${unknownId}`, token)).status).toBe((await restGet(`photos/${hiddenId}`, token)).status);
  });

  it('lets the owner list bag metadata and read a named hidden photo, but not the root or photo list', async () => {
    const bags = await restGet('bags', ownerToken);
    expect(bags).toEqual({ status: 200, body: { [publishedId]: publishedBag, [hiddenId]: hiddenBag } });
    expect(await restGet(`bags/${hiddenId}`, ownerToken)).toEqual({ status: 200, body: hiddenBag });
    expect(await restGet(`photos/${hiddenId}`, ownerToken)).toEqual({ status: 200, body: hiddenPhoto });
    expect((await restGet('', ownerToken)).status).toBe(401);
    expect((await restGet('photos', ownerToken)).status).toBe(401);
  });
});

describe('writes by clients other than the owner', () => {
  it.each(nonOwners)('refuses every catalogue change from a $label client, even with a known ID', async client => {
    const ids = [publishedId, hiddenId];
    const before = await serverState(ids);
    const freshId = newListingId();
    const token = client.token();
    const attempts: [string, () => Promise<RestResult>][] = [
      ['create', () => multiPath(client, publishChanges(freshId, { name: 'Intruder bag', stock: 'Available' }, preparedPhoto(23)))],
      ['create bag only', () => restRequest('PUT', `bags/${freshId}`, { idToken: token, body: { name: 'Intruder', stock: 'Available' } })],
      ['edit name', () => restRequest('PUT', `bags/${publishedId}/name`, { idToken: token, body: 'Renamed' })],
      ['edit type', () => restRequest('PUT', `bags/${publishedId}/type`, { idToken: token, body: 'Clutch' })],
      ['edit hidden', () => multiPath(client, { [`bags/${hiddenId}/name`]: 'Renamed hidden' })],
      ['stock', () => restRequest('PUT', `bags/${publishedId}/stock`, { idToken: token, body: 'Sold out' })],
      ['stock hidden', () => multiPath(client, { [`bags/${hiddenId}/stock`]: 'Available' })],
      ['photo', () => restRequest('PUT', `photos/${publishedId}`, { idToken: token, body: preparedPhoto(24) })],
      ['hide', () => restRequest('DELETE', `published/${publishedId}`, { idToken: token })],
      ['hide by update', () => multiPath(client, { [`published/${publishedId}`]: null })],
      ['restore', () => restRequest('PUT', `published/${hiddenId}`, { idToken: token, body: true })],
      ['delete bag', () => restRequest('DELETE', `bags/${publishedId}`, { idToken: token })],
      ['delete photo', () => restRequest('DELETE', `photos/${publishedId}`, { idToken: token })],
      ['root write', () => restRequest('PUT', '', { idToken: token, body: { published: {} } })],
      ['other path', () => restRequest('PUT', 'notes/x', { idToken: token, body: 'hello' })],
    ];
    for (const [what, attempt] of attempts) expectRefused(await attempt(), `${client.label} ${what}`);
    expect(await serverState([...ids, freshId])).toEqual({ ...before, photos: { ...before.photos, [freshId]: null } });
  });
});

describe('writes by the owner', () => {
  it('publishes a valid listing atomically, then edits, sets stock, replaces the photo, hides and restores it', async () => {
    const id = newListingId();
    const photo = preparedPhoto(25, 1280, 853);
    expectAccepted(await multiPath(owner, publishChanges(id, { name: 'Practice crescent', stock: 'Available' }, photo)), 'publish');
    // A signed-out visitor sees the whole listing at once.
    expect(await restGet(`bags/${id}`)).toEqual({ status: 200, body: { name: 'Practice crescent', stock: 'Available' } });
    expect(await restGet(`photos/${id}`)).toEqual({ status: 200, body: photo });

    expectAccepted(await multiPath(owner, { [`bags/${id}/name`]: 'Crescent clutch', [`bags/${id}/type`]: 'Clutch' }), 'edit');
    expectAccepted(await restRequest('PUT', `bags/${id}/stock`, { idToken: ownerToken, body: 'Sold out' }), 'stock');
    const replacement = preparedPhoto(26, 900, 1200);
    expectAccepted(await restRequest('PUT', `photos/${id}`, { idToken: ownerToken, body: replacement }), 'photo');
    expectAccepted(await multiPath(owner, { [`bags/${id}/type`]: null }), 'remove type');
    expectAccepted(await multiPath(owner, { [`published/${id}`]: null }), 'hide');
    expect((await restGet(`bags/${id}`)).status).toBe(401);
    expect((await restGet(`photos/${id}`)).status).toBe(401);
    // Edits and stock taps still work while hidden.
    expectAccepted(await restRequest('PUT', `bags/${id}/stock`, { idToken: ownerToken, body: 'Available' }), 'stock hidden');
    expectAccepted(await restRequest('PUT', `bags/${id}/stock`, { idToken: ownerToken, body: 'Sold out' }), 'stock hidden again');
    expectAccepted(await restRequest('PUT', `published/${id}`, { idToken: ownerToken, body: true }), 'restore');
    expect(await restGet(`bags/${id}`)).toEqual({ status: 200, body: { name: 'Crescent clutch', stock: 'Sold out' } });
    expect(await restGet(`photos/${id}`)).toEqual({ status: 200, body: replacement });
  });

  it('refuses malformed and extra fields, oversized or non-JPEG photos, invalid markers and IDs', async () => {
    const ids = [publishedId, hiddenId];
    const before = await serverState(ids);
    const id = publishedId;
    // Canonical base64 that starts with the JPEG bytes but is one quartet over the limit.
    const oversized = `/9j/${'A'.repeat(maxPhotoBase64Length)}`;
    expect(oversized.length).toBe(maxPhotoBase64Length + 4);
    const badBags: unknown[] = [
      { name: '', stock: 'Available' },
      { name: 'x'.repeat(61), stock: 'Available' },
      { name: ' Padded', stock: 'Available' },
      { name: 'Padded\n', stock: 'Available' },
      { name: 42, stock: 'Available' },
      { name: 'Tote', type: 'x'.repeat(31), stock: 'Available' },
      { name: 'Tote', type: '', stock: 'Available' },
      { name: 'Tote', stock: 'sold out' },
      { name: 'Tote', stock: true },
      { name: 'Tote' },
      { stock: 'Available' },
      { name: 'Tote', stock: 'Available', price: 1200 },
      { name: 'Tote', stock: 'Available', notes: 'private' },
    ];
    for (const bag of badBags) {
      expectRefused(await restRequest('PUT', `bags/${id}`, { idToken: ownerToken, body: bag }), `bag ${JSON.stringify(bag)}`);
    }
    const goodPhoto = preparedPhoto(27);
    const badPhotos: unknown[] = [
      { ...goodPhoto, jpegBase64: oversized },
      { ...goodPhoto, jpegBase64: 'iVBORw0KGgo=' },
      { ...goodPhoto, jpegBase64: '/9j/not base64!' },
      { ...goodPhoto, jpegBase64: '/9j/4AAQ=A==' },
      { ...goodPhoto, width: 0 },
      { ...goodPhoto, height: -1 },
      { ...goodPhoto, width: 1281 },
      { ...goodPhoto, width: 12.5 },
      { ...goodPhoto, width: '1200' },
      { jpegBase64: goodPhoto.jpegBase64, width: 10 },
      { ...goodPhoto, filename: 'IMG_0001.jpg' },
      { ...goodPhoto, exif: { gps: '0,0' } },
    ];
    for (const photo of badPhotos) {
      const label = JSON.stringify(photo).slice(0, 80);
      expectRefused(await restRequest('PUT', `photos/${id}`, { idToken: ownerToken, body: photo }), `photo ${label}`);
    }
    for (const marker of [false, 'true', 1, { on: true }]) {
      expectRefused(await restRequest('PUT', `published/${hiddenId}`, { idToken: ownerToken, body: marker }), `marker ${JSON.stringify(marker)}`);
    }
    for (const badId of [publishedId.toUpperCase(), '00000000-0000-0000-0000-000000000000', 'not-a-listing-id']) {
      expectRefused(await multiPath(owner, publishChanges(badId, { name: 'Tote', stock: 'Available' }, goodPhoto)), `id ${badId}`);
    }
    // Field-level writes cannot smuggle extra keys or broken values either.
    expectRefused(await restRequest('PUT', `bags/${id}/price`, { idToken: ownerToken, body: 1200 }), 'price field');
    expectRefused(await restRequest('PUT', `photos/${id}/original`, { idToken: ownerToken, body: 'raw' }), 'photo extra field');
    expectRefused(await restRequest('PUT', `bags/${id}/stock`, { idToken: ownerToken, body: 'Reserved' }), 'stock value');
    expect(await serverState(ids)).toEqual(before);
  });

  it('cannot delete a bag, a photo or a required field, and a marker needs a complete bag and photo', async () => {
    const ids = [publishedId, hiddenId];
    const before = await serverState(ids);
    const deletions: [string, () => Promise<RestResult>][] = [
      ['bag', () => restRequest('DELETE', `bags/${hiddenId}`, { idToken: ownerToken })],
      ['bag by update', () => multiPath(owner, { [`bags/${publishedId}`]: null })],
      ['photo', () => restRequest('DELETE', `photos/${hiddenId}`, { idToken: ownerToken })],
      ['photo by update', () => multiPath(owner, { [`photos/${publishedId}`]: null })],
      ['name', () => restRequest('DELETE', `bags/${publishedId}/name`, { idToken: ownerToken })],
      ['stock', () => restRequest('DELETE', `bags/${publishedId}/stock`, { idToken: ownerToken })],
      ['photo width', () => restRequest('DELETE', `photos/${publishedId}/width`, { idToken: ownerToken })],
      ['all bags', () => restRequest('DELETE', 'bags', { idToken: ownerToken })],
      ['whole tree', () => restRequest('DELETE', '', { idToken: ownerToken })],
      ['hide and delete together', () => multiPath(owner, { [`published/${publishedId}`]: null, [`bags/${publishedId}`]: null })],
    ];
    for (const [what, attempt] of deletions) expectRefused(await attempt(), `delete ${what}`);

    // A marker alone, or with only one of its two records, is refused.
    const lonely = newListingId();
    expectRefused(await restRequest('PUT', `published/${lonely}`, { idToken: ownerToken, body: true }), 'marker without records');
    expectRefused(await multiPath(owner, { [`bags/${lonely}`]: { name: 'Bag only', stock: 'Available' }, [`published/${lonely}`]: true }), 'marker without photo');
    expectRefused(await multiPath(owner, { [`photos/${lonely}`]: preparedPhoto(28), [`published/${lonely}`]: true }), 'marker without bag');
    expect(await serverState([...ids, lonely])).toEqual({ ...before, photos: { ...before.photos, [lonely]: null } });
  });

  it('leaves no bag, photo or marker behind when one part of a publish is invalid', async () => {
    const ids = [publishedId, hiddenId];
    const before = await serverState(ids);
    const goodBag = { name: 'Practice crescent', stock: 'Available' };
    const goodPhoto = preparedPhoto(29);
    const brokenParts: [string, Record<string, unknown>][] = [
      ['invalid bag', { name: 'Practice crescent', stock: 'Available', price: 1200 }],
      ['invalid photo', { ...goodPhoto, jpegBase64: `/9j/${'A'.repeat(maxPhotoBase64Length)}` }],
      ['invalid marker', { marker: 'yes' }],
    ];
    const tried: string[] = [];
    for (const [what, broken] of brokenParts) {
      const id = newListingId();
      tried.push(id);
      const changes = what === 'invalid bag'
        ? publishChanges(id, broken, goodPhoto)
        : what === 'invalid photo'
          ? publishChanges(id, goodBag, broken as unknown as PhotoRecord)
          : publishChanges(id, goodBag, goodPhoto, broken.marker);
      expectRefused(await multiPath(owner, changes), `publish with ${what}`);
      // Each part on its own would have been fine to write; the refusal covered the whole update.
      for (const path of [`bags/${id}`, `photos/${id}`, `published/${id}`]) {
        expect(await restGet(path, ownerToken), `${what}: ${path}`).toEqual({ status: 200, body: null });
      }
    }
    expect(await serverState([...ids, ...tried])).toEqual({
      ...before,
      photos: { ...before.photos, ...Object.fromEntries(tried.map(id => [id, null])) },
    });

    // The same publish with every part valid succeeds.
    const id = newListingId();
    expectAccepted(await multiPath(owner, publishChanges(id, goodBag, goodPhoto)), 'valid publish');
    expect(await restGet('published')).toEqual({ status: 200, body: { [publishedId]: true, [id]: true } });
  });
});

describe('the festival campaign', () => {
  const details = { title: 'Diwali edit', message: 'New festive bags this week.' };
  const poster = preparedPhoto(40, 1280, 720);
  const campaignChanges = (marker: unknown = true) => ({ 'campaign/details': details, 'campaign/poster': poster, 'campaign/live': marker });

  it('is public only while live, and taking it down hides details and poster like they never existed', async () => {
    // Nothing saved yet: every client sees the same refusal shape as later when taken down.
    const before = [await restGet('campaign/live'), await restGet('campaign/details'), await restGet('campaign/poster')];
    expectAccepted(await multiPath(owner, campaignChanges()), 'publish campaign');
    for (const client of nonOwners) {
      expect(await restGet('campaign/live', client.token())).toEqual({ status: 200, body: true });
      expect(await restGet('campaign/details', client.token())).toEqual({ status: 200, body: details });
      expect(await restGet('campaign/poster', client.token())).toEqual({ status: 200, body: poster });
      expectRefused(await restGet('campaign', client.token()), `${client.label} parent read`);
    }
    expectAccepted(await restRequest('DELETE', 'campaign/live', { idToken: ownerToken }), 'take down');
    const after = [await restGet('campaign/live'), await restGet('campaign/details'), await restGet('campaign/poster')];
    expect(after).toEqual(before);
    expect(JSON.stringify(after)).not.toContain('Diwali');
    // The owner still reads the saved campaign and can show it again unchanged.
    expect(await restGet('campaign/details', ownerToken)).toEqual({ status: 200, body: details });
    expectAccepted(await restRequest('PUT', 'campaign/live', { idToken: ownerToken, body: true }), 'show again');
    expect(await restGet('campaign/poster')).toEqual({ status: 200, body: poster });
  });

  it.each(nonOwners)('refuses every campaign write from a $label client', async client => {
    const token = client.token();
    for (const [what, attempt] of [
      ['publish', () => multiPath(client, campaignChanges())],
      ['details', () => restRequest('PUT', 'campaign/details', { idToken: token, body: details })],
      ['poster', () => restRequest('PUT', 'campaign/poster', { idToken: token, body: poster })],
    ] as const) expectRefused(await attempt(), `${client.label} ${what}`);
    expectAccepted(await multiPath(owner, campaignChanges()), 'owner publish');
    for (const [what, attempt] of [
      ['take down', () => restRequest('DELETE', 'campaign/live', { idToken: token })],
      ['retitle', () => restRequest('PUT', 'campaign/details/title', { idToken: token, body: 'Hijacked' })],
    ] as const) expectRefused(await attempt(), `${client.label} ${what}`);
    expect(await restGet('campaign/details')).toEqual({ status: 200, body: details });
  });

  it('refuses malformed details, an oversized poster, a bare marker and deletion, leaving nothing partial', async () => {
    const bad: unknown[] = [
      { title: '' }, { title: ' Padded' }, { title: 'x'.repeat(61) }, { title: 'Sale', message: 'x'.repeat(141) },
      { title: 'Sale', price: 999 }, { message: 'No title' },
    ];
    for (const body of bad) expectRefused(await restRequest('PUT', 'campaign/details', { idToken: ownerToken, body }), `details ${JSON.stringify(body).slice(0, 60)}`);
    for (const body of [{ ...poster, jpegBase64: `/9j/${'A'.repeat(maxPhotoBase64Length)}` }, { ...poster, width: 1281 }, { ...poster, extra: 1 }]) {
      expectRefused(await restRequest('PUT', 'campaign/poster', { idToken: ownerToken, body }), 'poster');
    }
    expectRefused(await restRequest('PUT', 'campaign/live', { idToken: ownerToken, body: true }), 'marker without campaign');
    expectRefused(await multiPath(owner, { 'campaign/details': details, 'campaign/live': true }), 'marker without poster');
    expectRefused(await multiPath(owner, campaignChanges('yes')), 'invalid marker');
    for (const path of ['campaign/details', 'campaign/poster', 'campaign/live']) {
      expect(await restGet(path, ownerToken), path).toEqual({ status: 200, body: null });
    }
    expectAccepted(await multiPath(owner, campaignChanges()), 'valid publish');
    for (const path of ['campaign/details', 'campaign/poster', 'campaign']) {
      expectRefused(await restRequest('DELETE', path, { idToken: ownerToken }), `delete ${path}`);
    }
  });
});
