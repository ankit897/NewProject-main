/**
 * Class 3: the owner's repository against the local emulators, signed in through the
 * app's own session. Each confirmed write is checked with a fresh REST read in the
 * rules-covered namespace, using an owner token obtained independently of the app.
 */
import { createServer, type AddressInfo } from 'node:net';
import { get, goOffline, goOnline, ref } from 'firebase/database';
import { describe, expect, it, vi } from 'vitest';
import { newListingId } from '../../src/bag-link';
import type { StockState } from '../../src/listing-record';
import type { EditPatch, PublishInput } from '../../src/listing-writes';
import { createOwnerRepository } from '../../src/owner/owner-repository';
import { otherUser, practiceOwner, preparedPhoto, restGet, signInRest, target } from './harness';
import { openTestSession, signedInSession } from './sessions';

const confirmed = { kind: 'confirmed' } as const;

/** What the server holds for one listing right now, read fresh as the owner over REST. */
async function serverListing(id: string): Promise<{ bag: unknown; photo: unknown; marker: unknown }> {
  const token = await signInRest(practiceOwner);
  const [bag, photo, marker] = await Promise.all(
    [`bags/${id}`, `photos/${id}`, `published/${id}`].map(path => restGet(path, token)),
  );
  for (const result of [bag, photo, marker]) expect(result.status).toBe(200);
  return { bag: bag.body, photo: photo.body, marker: marker.body };
}

/** Every saved bag ID, hidden ones included, from the owner's list read. */
async function savedIds(): Promise<string[]> {
  const result = await restGet('bags', await signInRest(practiceOwner));
  expect(result.status).toBe(200);
  return result.body === null ? [] : Object.keys(result.body as object).sort();
}

async function closedLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}

describe('the owner session', () => {
  it('connects the SDK to the rules-covered namespace', async () => {
    const { session, database } = openTestSession();
    // Signed out, the app's own SDK connection is refused a private list: the rules apply.
    await expect(get(ref(database, 'bags'))).rejects.toThrow(/permission denied/i);

    expect(await session.signIn(practiceOwner.email, practiceOwner.password)).toEqual({ ok: true });
    const id = newListingId();
    expect(await session.repository.publish({ id, name: 'Namespace check', photo: preparedPhoto(1) })).toEqual(confirmed);

    // The owner's SDK write is visible in the covered namespace...
    expect((await serverListing(id)).bag).toEqual({ name: 'Namespace check', stock: 'Available' });
    // ...and absent from the emulator's open default namespace.
    const { host, port } = target.database;
    const elsewhere = await fetch(`http://${host}:${port}/bags/${id}.json`, { cache: 'no-store' });
    expect(elsewhere.status).toBe(200);
    expect(await elsewhere.json()).toBeNull();
  });
});

describe('publish', () => {
  it('writes the bag, photo and marker together and confirms after the server answers', async () => {
    const { session } = await signedInSession(practiceOwner);
    const id = newListingId();
    const photo = preparedPhoto(1, 960, 1280);

    expect(await session.repository.publish({ id, name: '  Practice crescent  ', photo })).toEqual(confirmed);

    expect(await serverListing(id)).toEqual({
      bag: { name: 'Practice crescent', stock: 'Available' },
      photo,
      marker: true,
    });
    expect(await savedIds()).toEqual([id]);
    // The public index holds the ID only.
    expect((await restGet('published')).body).toEqual({ [id]: true });
  });

  it('rejects an invalid submission before sending, so nothing is stored', async () => {
    const { session } = await signedInSession(practiceOwner);
    const id = newListingId();
    const photo = preparedPhoto(2);
    const invalidInputs: unknown[] = [
      { id, name: 'Crescent ₹1200', photo },
      { id, name: 'Crescent', photo, price: 1200 },
      { id, name: 'Crescent', photo, stock: 'Sold out' },
      { id, name: '   ', photo },
      { id, name: 'Crescent', photo: { ...photo, jpegBase64: 'iVBORw0KGgo=' } },
      { id: 'not-a-listing-id', name: 'Crescent', photo },
    ];

    for (const input of invalidInputs) {
      expect((await session.repository.publish(input as PublishInput)).kind, JSON.stringify(input)).toBe('invalid');
    }
    expect(await serverListing(id)).toEqual({ bag: null, photo: null, marker: null });
    expect(await savedIds()).toEqual([]);
  });

  it('is refused for another account, which also cannot change a saved listing', async () => {
    const owner = await signedInSession(practiceOwner);
    const other = await signedInSession(otherUser);
    const saved = newListingId();
    expect(await owner.session.repository.publish({ id: saved, name: 'Owner bag', photo: preparedPhoto(3) })).toEqual(confirmed);
    const before = await serverListing(saved);

    const id = newListingId();
    expect(await other.session.repository.publish({ id, name: 'Not the owner', photo: preparedPhoto(4) }))
      .toMatchObject({ kind: 'denied' });
    // The refused multi-path write left no bag, photo or marker behind.
    expect(await serverListing(id)).toEqual({ bag: null, photo: null, marker: null });

    expect(await other.session.repository.edit(saved, { name: 'Renamed elsewhere' })).toMatchObject({ kind: 'denied' });
    expect(await other.session.repository.setStock(saved, 'Sold out')).toMatchObject({ kind: 'denied' });
    expect(await other.session.repository.hide(saved)).toMatchObject({ kind: 'denied' });
    expect(await serverListing(saved)).toEqual(before);
  });
});

describe('edit and stock', () => {
  it('edits only the supplied name, type or photo', async () => {
    const { session } = await signedInSession(practiceOwner);
    const id = newListingId();
    const photo = preparedPhoto(5);
    expect(await session.repository.publish({ id, name: 'Shoulder bag', type: 'Tote', photo })).toEqual(confirmed);
    expect(await session.repository.setStock(id, 'Sold out')).toEqual(confirmed);

    expect(await session.repository.edit(id, { name: '  Crescent clutch ' })).toEqual(confirmed);
    expect(await serverListing(id)).toEqual({
      bag: { name: 'Crescent clutch', type: 'Tote', stock: 'Sold out' },
      photo,
      marker: true,
    });

    expect(await session.repository.edit(id, { type: null })).toEqual(confirmed);
    expect(await serverListing(id)).toEqual({ bag: { name: 'Crescent clutch', stock: 'Sold out' }, photo, marker: true });

    const replacement = preparedPhoto(6, 900, 1200);
    expect(await session.repository.edit(id, { type: 'Clutch', photo: replacement })).toEqual(confirmed);
    const edited = { bag: { name: 'Crescent clutch', type: 'Clutch', stock: 'Sold out' }, photo: replacement, marker: true };
    expect(await serverListing(id)).toEqual(edited);

    // Rejected before sending: the stored listing stays exactly as it was.
    const rejected: EditPatch[] = [{ name: 'Crescent clutch 2.5k' }, { type: '   ' }, { photo: { ...replacement, width: 0 } }, {}];
    for (const patch of rejected) {
      expect((await session.repository.edit(id, patch)).kind, JSON.stringify(patch)).toBe('invalid');
    }
    expect(await serverListing(id)).toEqual(edited);
    expect(await savedIds()).toEqual([id]);
  });

  it('sets only the stock, repeats the same target harmlessly and works while hidden', async () => {
    const { session } = await signedInSession(practiceOwner);
    const id = newListingId();
    const photo = preparedPhoto(7);
    expect(await session.repository.publish({ id, name: 'Practice tote', photo })).toEqual(confirmed);
    expect(await session.repository.hide(id)).toEqual(confirmed);

    expect(await session.repository.setStock(id, 'Sold out')).toEqual(confirmed);
    const soldOut = { bag: { name: 'Practice tote', stock: 'Sold out' }, photo, marker: null };
    expect(await serverListing(id)).toEqual(soldOut);

    expect(await session.repository.setStock(id, 'Sold out')).toEqual(confirmed);
    expect(await serverListing(id)).toEqual(soldOut);

    expect((await session.repository.setStock(id, 'sold out' as StockState)).kind).toBe('invalid');
    expect(await serverListing(id)).toEqual(soldOut);

    expect(await session.repository.setStock(id, 'Available')).toEqual(confirmed);
    expect(await serverListing(id)).toEqual({ ...soldOut, bag: { name: 'Practice tote', stock: 'Available' } });
  });
});

describe('hide and restore', () => {
  it('move only the marker, while the owner still reads and replaces the hidden photo', async () => {
    const { session } = await signedInSession(practiceOwner);
    const id = newListingId();
    const photo = preparedPhoto(8);
    const bag = { name: 'Practice satchel', type: 'Satchel', stock: 'Sold out' };
    expect(await session.repository.publish({ id, name: bag.name, type: bag.type, photo })).toEqual(confirmed);
    expect(await session.repository.setStock(id, 'Sold out')).toEqual(confirmed);

    expect(await session.repository.hide(id)).toEqual(confirmed);
    expect(await serverListing(id)).toEqual({ bag, photo, marker: null });

    // A signed-out visitor cannot read the hidden bag or photo, even by ID; the owner can.
    expect((await restGet(`bags/${id}`)).status).toBe(401);
    expect((await restGet(`photos/${id}`)).status).toBe(401);
    expect(await session.repository.readListing(id)).toEqual({ kind: 'server', value: { id, bag, photo, published: false } });

    const replacement = preparedPhoto(9, 1280, 640);
    expect(await session.repository.edit(id, { photo: replacement })).toEqual(confirmed);
    expect(await serverListing(id)).toEqual({ bag, photo: replacement, marker: null });

    // Restore republishes the saved content and stock under the same ID.
    expect(await session.repository.restore(id)).toEqual(confirmed);
    expect(await serverListing(id)).toEqual({ bag, photo: replacement, marker: true });
    expect(await savedIds()).toEqual([id]);
  });
});

describe('uncertain outcomes', () => {
  it('reports silence as uncertain; a fresh server read and a same-target retry settle it', async () => {
    const { session, database } = await signedInSession(practiceOwner, { ackTimeoutMs: 1_500 });
    const id = newListingId();
    expect(await session.repository.publish({ id, name: 'Practice crescent', photo: preparedPhoto(10) })).toEqual(confirmed);

    goOffline(database);
    expect(await session.repository.setStock(id, 'Sold out')).toMatchObject({ kind: 'uncertain' });

    // The SDK's local view already shows the unconfirmed write as if it were saved...
    expect((await get(ref(database, `bags/${id}/stock`))).val()).toBe('Sold out');
    // ...but the fresh owner read asks the server, which still has the old value.
    expect(await session.repository.readListing(id)).toMatchObject({
      kind: 'server',
      value: { bag: { stock: 'Available' }, published: true },
    });

    goOnline(database);
    // The SDK delivers the queued write after reconnecting; only a server read shows it.
    await vi.waitFor(async () => {
      expect(await session.repository.readListing(id)).toMatchObject({ kind: 'server', value: { bag: { stock: 'Sold out' } } });
    }, { timeout: 10_000, interval: 100 });

    // Retrying the same target cannot flip the bag back.
    expect(await session.repository.setStock(id, 'Sold out')).toEqual(confirmed);
    expect((await serverListing(id)).bag).toEqual({ name: 'Practice crescent', stock: 'Sold out' });
  });

  it('reports a dropped connection as uncertain at once, and a retry keeps the same listing id', async () => {
    const { session, database } = await signedInSession(practiceOwner, { ackTimeoutMs: 20_000 });
    const first = newListingId();
    expect(await session.repository.publish({ id: first, name: 'Connected first', photo: preparedPhoto(11) })).toEqual(confirmed);

    const id = newListingId();
    const submission = { id, name: 'Practice satchel', photo: preparedPhoto(12) };
    const started = Date.now();
    const pending = session.repository.publish(submission);
    goOffline(database);
    expect(await pending).toMatchObject({ kind: 'uncertain', problem: expect.stringMatching(/connection dropped/i) });
    expect(Date.now() - started).toBeLessThan(5_000); // the drop decided, not the 20 s timeout

    // The server holds the whole listing or none of it, never a part.
    const fresh = await session.repository.readListing(id);
    expect(fresh.kind).toBe('server');
    if (fresh.kind === 'server') {
      expect(new Set([fresh.value.bag !== null, fresh.value.photo !== null, fresh.value.published]).size).toBe(1);
    }

    goOnline(database);
    expect(await session.repository.publish(submission)).toEqual(confirmed);
    expect(await serverListing(id)).toEqual({
      bag: { name: 'Practice satchel', stock: 'Available' },
      photo: submission.photo,
      marker: true,
    });
    expect(await savedIds()).toEqual([first, id].sort());
  });

  it('keeps a fresh read uncertain when the server cannot be asked', async () => {
    const { session, auth, database } = await signedInSession(practiceOwner);
    const id = newListingId();
    expect(await session.repository.publish({ id, name: 'Practice crescent', photo: preparedPhoto(13) })).toEqual(confirmed);

    // Same signed-in owner, but the REST endpoint refuses connections: no answer, no guess.
    const unreachable = { ...target, database: { ...target.database, port: await closedLoopbackPort() } };
    const repository = createOwnerRepository(unreachable, auth, database);
    expect(await repository.readListing(id)).toMatchObject({ kind: 'uncertain' });
    expect(await repository.readListings()).toMatchObject({ kind: 'uncertain' });

    // Signed out, the owner read is refused rather than answered from memory.
    const signedOut = openTestSession();
    expect(await signedOut.session.repository.readListing(id)).toMatchObject({ kind: 'denied' });
  });
});
