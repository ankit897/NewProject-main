import { expect, it } from 'vitest';
import { emulatorTarget } from './data-target';
import { createPublicReader, type Fetcher } from './public-reader';

const id = '42cc92d1-7607-46bc-84ae-10eaeaa5afe8';
const other = '60713a12-1925-4161-88a4-45ae13759ac1';
const bag = { name: 'Practice crescent', stock: 'Sold out' };
const photo = { jpegBase64: '/9j/4AAQ', width: 900, height: 1200 };

type Answer = { status: number; body?: unknown } | 'network-error';

/** A scripted database: each path answers in turn from its list (the last answer repeats). */
function scripted(answers: Record<string, Answer[]>) {
  const calls: { path: string; init: RequestInit; url: URL }[] = [];
  const fetcher: Fetcher = async (input, init) => {
    const url = new URL(input);
    const path = url.pathname.replace(/^\//, '').replace(/\.json$/, '');
    calls.push({ path, init, url });
    const queue = answers[path] ?? [{ status: 401, body: { error: 'Permission denied' } }];
    const answer = queue.length > 1 ? queue.shift()! : queue[0]!;
    if (answer === 'network-error') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(answer.body ?? null), { status: answer.status });
  };
  return { fetcher, calls };
}

it('sends only anonymous, uncached GETs to the covered namespace', async () => {
  const { fetcher, calls } = scripted({ published: [{ status: 200, body: { [id]: true } }] });
  await createPublicReader(emulatorTarget, fetcher).readIndex();
  expect(calls).toHaveLength(1);
  const [call] = calls;
  expect(call!.init).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'omit' });
  expect(call!.url.searchParams.get('ns')).toBe(emulatorTarget.database.namespace);
  expect(call!.url.searchParams.has('auth')).toBe(false);
  expect(new Headers(call!.init.headers).has('authorization')).toBe(false);
});

it('reads live IDs only from the index, in a stable order', async () => {
  const { fetcher } = scripted({
    published: [{ status: 200, body: { [other]: true, [id]: true, 'not-an-id': true, 'c7d4f0b2-3e81-4a6d-9f52-8b1c0a6e4d37': false } }],
  });
  expect(await createPublicReader(emulatorTarget, fetcher).readIndex()).toEqual({ kind: 'ids', ids: [id, other] });
  const empty = scripted({ published: [{ status: 200, body: null }] });
  expect(await createPublicReader(emulatorTarget, empty.fetcher).readIndex()).toEqual({ kind: 'ids', ids: [] });
  for (const answer of [{ status: 503 }, 'network-error', { status: 200, body: ['x'] }] as Answer[]) {
    const failing = scripted({ published: [answer] });
    expect(await createPublicReader(emulatorTarget, failing.fetcher).readIndex()).toEqual({ kind: 'error' });
  }
});

it('opens a detail only after its marker reads true, then reads the bag and photo', async () => {
  const { fetcher, calls } = scripted({
    [`published/${id}`]: [{ status: 200, body: true }],
    [`bags/${id}`]: [{ status: 200, body: bag }],
    [`photos/${id}`]: [{ status: 200, body: photo }],
  });
  expect(await createPublicReader(emulatorTarget, fetcher).readDetail(id)).toEqual({
    kind: 'listing',
    listing: { id, name: bag.name, stock: 'Sold out', photo },
  });
  expect(calls[0]!.path).toBe(`published/${id}`);
});

it('gives hidden, unknown and malformed links the same unavailable result without reading records', async () => {
  const hidden = scripted({ [`published/${id}`]: [{ status: 200, body: null }] });
  expect(await createPublicReader(emulatorTarget, hidden.fetcher).readDetail(id)).toEqual({ kind: 'unavailable' });
  expect(hidden.calls.map(call => call.path)).toEqual([`published/${id}`]);
  const malformed = scripted({});
  expect(await createPublicReader(emulatorTarget, malformed.fetcher).readDetail('NOT-AN-ID')).toEqual({ kind: 'unavailable' });
  expect(malformed.calls).toEqual([]);
  const badRecord = scripted({
    [`published/${id}`]: [{ status: 200, body: true }],
    [`bags/${id}`]: [{ status: 200, body: { ...bag, price: 1200 } }],
    [`photos/${id}`]: [{ status: 200, body: photo }],
  });
  expect(await createPublicReader(emulatorTarget, badRecord.fetcher).readDetail(id)).toEqual({ kind: 'unavailable' });
});

it('rechecks the marker when a named read is refused mid-load', async () => {
  const hiddenMidRead = scripted({
    [`published/${id}`]: [{ status: 200, body: true }, { status: 200, body: null }],
    [`bags/${id}`]: [{ status: 200, body: bag }],
    [`photos/${id}`]: [{ status: 401 }],
  });
  expect(await createPublicReader(emulatorTarget, hiddenMidRead.fetcher).readDetail(id)).toEqual({ kind: 'unavailable' });
  expect(hiddenMidRead.calls.filter(call => call.path === `published/${id}`)).toHaveLength(2);
  const refusedButLive = scripted({
    [`published/${id}`]: [{ status: 200, body: true }],
    [`bags/${id}`]: [{ status: 401 }],
    [`photos/${id}`]: [{ status: 200, body: photo }],
  });
  expect(await createPublicReader(emulatorTarget, refusedButLive.fetcher).readDetail(id)).toEqual({ kind: 'error' });
});

it('treats a service failure as an error, never as sold out or unavailable', async () => {
  for (const failure of [{ status: 500 }, 'network-error'] as Answer[]) {
    const marker = scripted({ [`published/${id}`]: [failure] });
    expect(await createPublicReader(emulatorTarget, marker.fetcher).readDetail(id)).toEqual({ kind: 'error' });
    const record = scripted({ [`published/${id}`]: [{ status: 200, body: true }], [`bags/${id}`]: [failure], [`photos/${id}`]: [{ status: 200, body: photo }] });
    expect(await createPublicReader(emulatorTarget, record.fetcher).readDetail(id)).toEqual({ kind: 'error' });
    const card = scripted({ [`bags/${id}`]: [{ status: 200, body: bag }], [`photos/${id}`]: [failure] });
    expect(await createPublicReader(emulatorTarget, card.fetcher).readCard(id)).toEqual({ kind: 'error' });
  }
});

it('keeps a bag with unusable image data but never substitutes another photo', async () => {
  const { fetcher } = scripted({
    [`bags/${id}`]: [{ status: 200, body: bag }],
    [`photos/${id}`]: [{ status: 200, body: { jpegBase64: 'iVBORw0KGgo=', width: 10, height: 10 } }],
  });
  expect(await createPublicReader(emulatorTarget, fetcher).readCard(id)).toEqual({
    kind: 'listing',
    listing: { id, name: bag.name, stock: 'Sold out', photo: null },
  });
});

it('leaves out a card hidden after the index was read', async () => {
  const { fetcher } = scripted({ [`bags/${id}`]: [{ status: 401 }], [`photos/${id}`]: [{ status: 401 }] });
  expect(await createPublicReader(emulatorTarget, fetcher).readCard(id)).toEqual({ kind: 'unavailable' });
});

it('reads the campaign only while live, and treats a take-down mid-read as no campaign', async () => {
  const details = { title: 'Diwali edit', message: 'New festive bags this week.' };
  const live = scripted({ 'campaign/live': [{ status: 200, body: true }], 'campaign/details': [{ status: 200, body: details }], 'campaign/poster': [{ status: 200, body: photo }] });
  expect(await createPublicReader(emulatorTarget, live.fetcher).readCampaign()).toEqual({ kind: 'campaign', campaign: { details, poster: photo } });
  const down = scripted({ 'campaign/live': [{ status: 200, body: null }] });
  expect(await createPublicReader(emulatorTarget, down.fetcher).readCampaign()).toEqual({ kind: 'none' });
  expect(down.calls.map(call => call.path)).toEqual(['campaign/live']);
  const midRead = scripted({ 'campaign/live': [{ status: 200, body: true }], 'campaign/details': [{ status: 401 }], 'campaign/poster': [{ status: 401 }] });
  expect(await createPublicReader(emulatorTarget, midRead.fetcher).readCampaign()).toEqual({ kind: 'none' });
  const priced = scripted({ 'campaign/live': [{ status: 200, body: true }], 'campaign/details': [{ status: 200, body: { title: 'Sale ₹999' } }], 'campaign/poster': [{ status: 200, body: photo }] });
  expect(await createPublicReader(emulatorTarget, priced.fetcher).readCampaign()).toEqual({ kind: 'none' });
  const failing = scripted({ 'campaign/live': ['network-error'] });
  expect(await createPublicReader(emulatorTarget, failing.fetcher).readCampaign()).toEqual({ kind: 'error' });
});
