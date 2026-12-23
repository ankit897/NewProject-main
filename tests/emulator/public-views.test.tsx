// @vitest-environment jsdom
/**
 * Class 5, tasks 6.1–6.2: the gallery and detail against the emulators through anonymous
 * REST reads, including the owner's own browser, **Show more bags**, the service-error
 * Retry and the privacy rules on `pagehide`, `pageshow` and hidden tabs.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { newListingId } from '../../src/bag-link';
import { galleryGroupSize } from '../../src/public-views';
import { practiceOwner, preparedPhoto, signInRest, target } from './harness';
import { signedInSession } from './sessions';

const wait = { timeout: 10_000 };
const origin = 'https://catalogue.example.invalid';
const realFetch = globalThis.fetch;
const requests: { url: URL; init?: RequestInit }[] = [];
const originalUrls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };

beforeEach(() => {
  requests.length = 0;
  globalThis.fetch = (input, init) => {
    const url = new URL(String(input));
    // Record only the page's own database reads, not the tests' setup calls.
    if (url.port === String(target.database.port) && init?.credentials === 'omit' && init.cache === 'no-store' && !url.searchParams.has('auth')) {
      requests.push({ url, init });
    }
    return realFetch(input, init);
  };
  let next = 0;
  URL.createObjectURL = () => `blob:test/${++next}`;
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  URL.createObjectURL = originalUrls.create;
  URL.revokeObjectURL = originalUrls.revoke;
});

async function ownerRepository() {
  return (await signedInSession(practiceOwner)).session.repository;
}

async function seed(names: { name: string; hidden?: boolean; soldOut?: boolean }[]): Promise<string[]> {
  const repository = await ownerRepository();
  const ids: string[] = [];
  for (const [index, entry] of names.entries()) {
    const id = newListingId();
    expect(await repository.publish({ id, name: entry.name, photo: preparedPhoto(index + 1) })).toEqual({ kind: 'confirmed' });
    if (entry.soldOut) expect(await repository.setStock(id, 'Sold out')).toEqual({ kind: 'confirmed' });
    if (entry.hidden) expect(await repository.hide(id)).toEqual({ kind: 'confirmed' });
    ids.push(id);
  }
  return ids;
}

function renderAt(pathname: string, dataTarget = target) {
  return render(<App pathname={pathname} inputs={{ slots: [] }} catalogueOrigin={origin} dataTarget={dataTarget} />);
}

it('shows one card per published bag, sorted by ID, from anonymous uncached reads', async () => {
  const ids = await seed([{ name: 'Shown tote' }, { name: 'Hidden clutch', hidden: true }, { name: 'Sold satchel', soldOut: true }]);
  renderAt('/');
  expect(screen.getByRole('status').textContent).toBe('Loading the catalogue…');
  const cards = await screen.findAllByRole('listitem', undefined, wait);
  const shown = [{ id: ids[0]!, name: 'Shown tote', stock: 'Available' }, { id: ids[2]!, name: 'Sold satchel', stock: 'Sold out' }]
    .sort((a, b) => a.id.localeCompare(b.id));
  expect(cards).toHaveLength(2);
  for (const [index, card] of cards.entries()) {
    const link = within(card).getByRole('link', { name: shown[index]!.name, description: shown[index]!.stock });
    expect(link.getAttribute('href')).toBe(`/bag/${shown[index]!.id}`);
    expect(within(card).getByRole('img', { name: `Photo of ${shown[index]!.name}` }).getAttribute('src')).toMatch(/^blob:/);
  }
  expect(screen.queryByText('Hidden clutch')).toBeNull();
  expect(requests.some(request => request.url.pathname.includes(ids[1]!))).toBe(false);
});

it('never attaches the owner session, even when the owner is signed in on this device', async () => {
  const [id] = await seed([{ name: 'Owner device tote' }]);
  // The owner is signed in in this same browser while the public pages read.
  await signInRest(practiceOwner);
  renderAt(`/bag/${id}`);
  await screen.findByRole('heading', { name: 'Owner device tote' }, wait);
  expect(requests.length).toBeGreaterThanOrEqual(3);
  for (const { url, init } of requests) {
    expect(url.searchParams.has('auth')).toBe(false);
    expect(init).toMatchObject({ cache: 'no-store', credentials: 'omit' });
  }
});

it('says the catalogue is empty only after a successful empty read, and offers Retry on a service failure', async () => {
  renderAt('/');
  expect(await screen.findByText('No bags on display right now.', undefined, wait)).toBeDefined();
  cleanup();

  const offline = { ...target, database: { ...target.database, port: 1 } };
  renderAt('/', offline);
  expect(await screen.findByText('We can’t load the catalogue right now. Try again.', undefined, wait)).toBeDefined();
  expect(screen.queryByText('No bags on display right now.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(screen.getByRole('status').textContent).toBe('Loading the catalogue…');
  expect(await screen.findByRole('button', { name: 'Retry' }, wait)).toBeDefined();
});

it('reads bags in small groups and reaches the rest with Show more bags', async () => {
  const count = galleryGroupSize + 2;
  await seed(Array.from({ length: count }, (_unused, index) => ({ name: `Bag ${String(index + 1).padStart(2, '0')}` })));
  renderAt('/');
  await vi.waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(galleryGroupSize), wait);
  fireEvent.click(screen.getByRole('button', { name: 'Show more bags' }));
  await vi.waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(count), wait);
  expect(screen.queryByRole('button', { name: 'Show more bags' })).toBeNull();
});

it('shows the same neutral screen for hidden, unknown and malformed links', async () => {
  const [hidden] = await seed([{ name: 'Secret satchel', hidden: true }]);
  const screens: string[] = [];
  for (const path of [`/bag/${hidden}`, `/bag/${newListingId()}`, '/bag/NOT-A-BAG', `/bag/${hidden}/extra`]) {
    const view = renderAt(path);
    await screen.findByRole('heading', { name: 'This bag isn’t available.' }, wait);
    expect(screen.getByRole('link', { name: 'Back to gallery' })).toBeDefined();
    const main = view.container.querySelector('main')!;
    expect(main.querySelector('img, button, input, code')).toBeNull();
    screens.push(main.innerHTML);
    expect(view.container.innerHTML).not.toContain(hidden);
    expect(view.container.innerHTML).not.toContain('Secret satchel');
    view.unmount();
  }
  expect(new Set(screens).size).toBe(1);
});

it('clears a bag on pagehide or a hidden tab, and reads again on pageshow or return', async () => {
  const [id] = await seed([{ name: 'Practice crescent', soldOut: true }]);
  const view = renderAt(`/bag/${id}`);
  await screen.findByRole('heading', { name: 'Practice crescent' }, wait);

  act(() => { window.dispatchEvent(new Event('pagehide')); });
  expect(view.container.textContent).not.toContain('Practice crescent');
  expect(view.container.querySelector('img')).toBeNull();

  // The owner hides it while the page sits in the back-forward cache.
  const repository = await ownerRepository();
  expect(await repository.hide(id!)).toEqual({ kind: 'confirmed' });
  act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); });
  expect(screen.getByRole('status').textContent).toBe('Loading this bag…');
  expect(await screen.findByRole('heading', { name: 'This bag isn’t available.' }, wait)).toBeDefined();
  expect(view.container.textContent).not.toContain('Practice crescent');

  // Restore while the tab is hidden; returning shows the saved photo and stock again.
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  visibility.mockReturnValue('hidden');
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(view.container.textContent).not.toContain('This bag isn’t available.');
  expect(await repository.restore(id!)).toEqual({ kind: 'confirmed' });
  visibility.mockReturnValue('visible');
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(await screen.findByRole('heading', { name: 'Practice crescent' }, wait)).toBeDefined();
  expect(screen.getByText('Sold out', { exact: true })).toBeDefined();
  visibility.mockRestore();
});
