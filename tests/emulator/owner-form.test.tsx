// @vitest-environment jsdom
/**
 * Class 4, task 5.4: the owner's phone form against the local emulators. The page's own
 * form drives every change; a fresh signed-out or owner REST read checks what the server
 * holds. jsdom has no canvas, so these tests hand the form a stand-in photo preparer; the
 * real preparation of real practice photos is checked in Chrome by
 * `tests/browser-emulator/owner-phone.spec.ts`.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { getApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase, goOffline, goOnline } from 'firebase/database';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { photoProblems } from '../../src/photo-geometry';
import { OwnerArea } from '../../src/owner/OwnerArea';
import { ownerAppName } from '../../src/owner/owner-session';
import type { PhotoPreparer } from '../../src/owner/prepare-photo';
import {
  endSession,
  otherUser,
  practiceOwner,
  preparedPhoto,
  restGet,
  resumeAccount,
  signInRest,
  target,
  type PracticeUser,
} from './harness';

const wait = { timeout: 15_000 };
const created: string[] = [];
const revoked: string[] = [];

const originalUrls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };

beforeEach(() => {
  created.length = 0;
  revoked.length = 0;
  let next = 0;
  // Record the temporary photo addresses the page creates and revokes.
  URL.createObjectURL = () => { const url = `blob:test/${++next}`; created.push(url); return url; };
  URL.revokeObjectURL = (url: string) => { revoked.push(url); };
});
afterEach(async () => {
  // Sign the page's own session out before unmounting, so the next test starts signed out.
  const app = getApps().find(candidate => candidate.name === ownerAppName);
  if (app) await getAuth(app).signOut().catch(() => undefined);
  cleanup();
  // The SDK keeps the signed-in user in local storage; the next test starts signed out.
  localStorage.clear();
  URL.createObjectURL = originalUrls.create;
  URL.revokeObjectURL = originalUrls.revoke;
});

/** Stand-in preparer: a file named `tag-N.jpg` becomes practice photo N; anything else is unreadable. */
const preparePhoto: PhotoPreparer = async file => {
  const tag = /^tag-(\d+)\.jpg$/.exec((file as File).name)?.[1];
  if (tag === undefined) return { ok: false, problem: photoProblems.unreadable };
  const photo = preparedPhoto(Number(tag), 960, 1280);
  return { ok: true, photo, jpeg: new Blob([Buffer.from(photo.jpegBase64, 'base64')], { type: 'image/jpeg' }) };
};

function renderOwner(options: { ownerUid?: string; ackTimeoutMs?: number } = {}) {
  const pageTarget = options.ownerUid ? { ...target, ownerUid: options.ownerUid } : target;
  return render(<OwnerArea target={pageTarget} preparePhoto={preparePhoto}
    sessionOptions={options.ackTimeoutMs ? { ackTimeoutMs: options.ackTimeoutMs } : undefined} />);
}

async function signIn(user: PracticeUser, listLoads = true): Promise<void> {
  const form = await screen.findByRole('form', { name: 'Owner sign-in' }, wait);
  fireEvent.change(within(form).getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(within(form).getByLabelText('Password'), { target: { value: user.password } });
  fireEvent.click(within(form).getByRole('button', { name: 'Sign in' }));
  await screen.findByRole('form', { name: 'Add bag' }, wait);
  if (listLoads) await screen.findByText(/saved bags?\./, undefined, wait);
}

function addBagForm() {
  return within(screen.getByRole('form', { name: 'Add bag' }));
}

async function choosePhoto(form: ReturnType<typeof within>, name: string, label = 'Bag photo (required)') {
  const input = form.getByLabelText(label) as HTMLInputElement;
  await act(async () => {
    fireEvent.change(input, { target: { files: [new File([new Uint8Array([1, 2, 3])], name, { type: 'image/jpeg' })] } });
  });
}

/** What a signed-out visitor can read right now. */
async function publicIndex(): Promise<Record<string, true>> {
  const index = await restGet('published');
  expect(index.status).toBe(200);
  return (index.body ?? {}) as Record<string, true>;
}

async function ownerBags(): Promise<Record<string, unknown>> {
  const bags = await restGet('bags', await signInRest(practiceOwner));
  expect(bags.status).toBe(200);
  return (bags.body ?? {}) as Record<string, unknown>;
}

function row(name: string) {
  return within(screen.getByText(name, { selector: '.owner-row-name' }).closest('li')!);
}

async function findRow(name: string) {
  return within((await screen.findByText(name, { selector: '.owner-row-name' }, wait)).closest('li')!);
}

it('publishes a photo and short name with one tap, as one complete Available bag', async () => {
  renderOwner();
  await signIn(practiceOwner);
  const form = addBagForm();
  await choosePhoto(form, 'tag-1.jpg');
  expect(await form.findByRole('img', { name: 'Preview of the prepared photo' })).toBeDefined();
  expect(form.getByText(/960 × 1280 px/)).toBeDefined();
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: '  Practice crescent ' } });
  // No price field, no stock choice and no separate upload step.
  expect(form.queryByLabelText(/price/i)).toBeNull();
  expect(form.queryByRole('button', { name: /upload|save/i })).toBeNull();
  fireEvent.click(form.getByRole('button', { name: 'Publish' }));

  expect(await screen.findByText('Published “Practice crescent”. It’s on display now.', undefined, wait)).toBeDefined();
  const ids = Object.keys(await publicIndex());
  expect(ids).toHaveLength(1);
  const [id] = ids;
  expect(await restGet(`bags/${id}`)).toEqual({ status: 200, body: { name: 'Practice crescent', stock: 'Available' } });
  expect(await restGet(`photos/${id}`)).toEqual({ status: 200, body: preparedPhoto(1, 960, 1280) });
  // The form starts again empty for the next bag, and the new row is on display.
  expect((addBagForm().getByLabelText('Short name (required)') as HTMLInputElement).value).toBe('');
  const onDisplay = within(await screen.findByRole('region', { name: 'On display' }, wait));
  expect(await onDisplay.findByText('Practice crescent', undefined, wait)).toBeDefined();
  // The preview's temporary address was revoked once the form reset.
  expect(revoked.length).toBeGreaterThan(0);
});

it('keeps the name and publishes nothing when the photo is unreadable', async () => {
  renderOwner();
  await signIn(practiceOwner);
  const form = addBagForm();
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: 'Practice crescent' } });
  await choosePhoto(form, 'notes.txt');
  expect(await form.findByText(photoProblems.unreadable)).toBeDefined();
  expect((form.getByLabelText('Short name (required)') as HTMLInputElement).value).toBe('Practice crescent');
  fireEvent.click(form.getByRole('button', { name: 'Publish' }));
  expect(await form.findByText('Choose a bag photo first.')).toBeDefined();
  expect(await publicIndex()).toEqual({});
  expect(await ownerBags()).toEqual({});
});

it('edits photo, name and type, taps stock while published and hidden, then restores at the same link', async () => {
  renderOwner();
  await signIn(practiceOwner);
  let form = addBagForm();
  await choosePhoto(form, 'tag-2.jpg');
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: 'Shoulder bag' } });
  fireEvent.change(form.getByLabelText('Bag type (optional)'), { target: { value: 'Tote' } });
  fireEvent.click(form.getByRole('button', { name: 'Publish' }));
  await screen.findByText(/Published “Shoulder bag”/, undefined, wait);
  const [id] = Object.keys(await publicIndex());

  // Edit: new name, type cleared, photo replaced. Only those fields change.
  let saved = await findRow('Shoulder bag');
  fireEvent.click(await saved.findByRole('button', { name: 'Edit' }, wait));
  const edit = within(screen.getByRole('form', { name: 'Edit “Shoulder bag”' }));
  fireEvent.change(edit.getByLabelText('Short name (required)'), { target: { value: 'Crescent clutch' } });
  fireEvent.change(edit.getByLabelText('Bag type (optional)'), { target: { value: '' } });
  await choosePhoto(edit, 'tag-3.jpg', 'Replace photo (optional)');
  fireEvent.click(edit.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Saved changes to “Crescent clutch”.', undefined, wait)).toBeDefined();
  expect(await restGet(`bags/${id}`)).toEqual({ status: 200, body: { name: 'Crescent clutch', stock: 'Available' } });
  expect(await restGet(`photos/${id}`)).toEqual({ status: 200, body: preparedPhoto(3, 960, 1280) });
  expect(Object.keys(await publicIndex())).toEqual([id]);

  // One tap changes stock; there is no separate save.
  saved = row('Crescent clutch');
  fireEvent.click(saved.getByRole('button', { name: 'Mark sold out' }));
  expect(await screen.findByText('“Crescent clutch” is marked Sold out.', undefined, wait)).toBeDefined();
  expect((await restGet(`bags/${id}/stock`)).body).toBe('Sold out');
  expect(row('Crescent clutch').getByText('Sold out', { exact: true })).toBeDefined();

  // Hide takes it out of public reads without deleting anything.
  fireEvent.click(row('Crescent clutch').getByRole('button', { name: 'Hide' }));
  expect(await screen.findByText(/“Crescent clutch” is hidden/, undefined, wait)).toBeDefined();
  expect(await publicIndex()).toEqual({});
  expect((await restGet(`bags/${id}`)).status).toBe(401);
  const hidden = within(screen.getByRole('region', { name: 'Hidden' }));
  expect(hidden.getByText('Crescent clutch')).toBeDefined();
  expect(document.activeElement?.textContent).toBe('Restore');

  // Stock still taps while hidden.
  fireEvent.click(row('Crescent clutch').getByRole('button', { name: 'Mark available' }));
  expect(await screen.findByText('“Crescent clutch” is marked Available.', undefined, wait)).toBeDefined();
  fireEvent.click(await row('Crescent clutch').findByRole('button', { name: 'Mark sold out' }, wait));
  expect(await screen.findByText('“Crescent clutch” is marked Sold out.', undefined, wait)).toBeDefined();

  fireEvent.click(row('Crescent clutch').getByRole('button', { name: 'Restore' }));
  expect(await screen.findByText(/back on display at its original link/, undefined, wait)).toBeDefined();
  expect(Object.keys(await publicIndex())).toEqual([id]);
  expect(await restGet(`bags/${id}`)).toEqual({ status: 200, body: { name: 'Crescent clutch', stock: 'Sold out' } });
  expect(await restGet(`photos/${id}`)).toEqual({ status: 200, body: preparedPhoto(3, 960, 1280) });
  expect(Object.keys(await ownerBags())).toEqual([id]);
});

it('treats a double tap on Publish as one submission', async () => {
  renderOwner();
  await signIn(practiceOwner);
  const form = addBagForm();
  await choosePhoto(form, 'tag-4.jpg');
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: 'Double tap tote' } });
  const publish = form.getByRole('button', { name: 'Publish' });
  fireEvent.click(publish);
  fireEvent.click(publish);
  expect((publish as HTMLButtonElement).disabled).toBe(true);
  await screen.findByText(/Published “Double tap tote”/, undefined, wait);
  expect(Object.keys(await ownerBags())).toHaveLength(1);
  expect(Object.keys(await publicIndex())).toHaveLength(1);
});

it('reports a write the rules deny, keeps the input and announces nothing', async () => {
  // The page gate is opened for the other account; the database rules still refuse it.
  renderOwner({ ownerUid: otherUser.uid });
  await signIn(otherUser, false);
  const form = addBagForm();
  await choosePhoto(form, 'tag-5.jpg');
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: 'Not the owner' } });
  fireEvent.click(form.getByRole('button', { name: 'Publish' }));
  expect(await form.findByText(/catalogue refused this change/, undefined, wait)).toBeDefined();
  expect(screen.queryByText(/Published “/)).toBeNull();
  expect((form.getByLabelText('Short name (required)') as HTMLInputElement).value).toBe('Not the owner');
  expect(form.getByRole('img', { name: 'Preview of the prepared photo' })).toBeDefined();
  expect(await publicIndex()).toEqual({});
  expect(await ownerBags()).toEqual({});
});

it('keeps an unsent bag through an ended session and publishes it once after signing in again', async () => {
  renderOwner();
  await signIn(practiceOwner);
  const form = addBagForm();
  await choosePhoto(form, 'tag-6.jpg');
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: 'Session satchel' } });

  // SETUP: the server stops renewing this session.
  await endSession(practiceOwner);
  await expect(getAuth(getApp(ownerAppName)).currentUser!.getIdToken(true)).rejects.toMatchObject({ code: 'auth/user-disabled' });
  expect(await screen.findByRole('form', { name: 'Owner sign-in' }, wait)).toBeDefined();
  expect(screen.queryByRole('form', { name: 'Add bag' })).toBeNull();
  expect(screen.queryByText(/Published “/)).toBeNull();

  await resumeAccount(practiceOwner);
  expect(await ownerBags()).toEqual({});
  await signIn(practiceOwner);
  const again = addBagForm();
  expect((again.getByLabelText('Short name (required)') as HTMLInputElement).value).toBe('Session satchel');
  fireEvent.click(again.getByRole('button', { name: 'Publish' }));
  await screen.findByText(/Published “Session satchel”/, undefined, wait);
  expect(Object.keys(await ownerBags())).toHaveLength(1);
});

it('never announces a publish whose acknowledgement was lost, and a retry reuses the same ID', async () => {
  renderOwner({ ackTimeoutMs: 1_500 });
  await signIn(practiceOwner);
  const form = addBagForm();
  await choosePhoto(form, 'tag-7.jpg');
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: 'Offline crescent' } });

  const database = getDatabase(getApp(ownerAppName));
  goOffline(database);
  fireEvent.click(form.getByRole('button', { name: 'Publish' }));
  // No acknowledgement: the page reads the server, finds nothing, and says so.
  expect(await form.findByText(/didn’t save this bag/, undefined, wait)).toBeDefined();
  expect(screen.queryByText(/Published “/)).toBeNull();
  expect((form.getByLabelText('Short name (required)') as HTMLInputElement).value).toBe('Offline crescent');
  expect(await ownerBags()).toEqual({});

  // Back online, the SDK may still deliver the queued write. Retrying sends the same ID.
  goOnline(database);
  fireEvent.click(form.getByRole('button', { name: 'Publish' }));
  await screen.findByText(/Published “Offline crescent”/, undefined, wait);
  await vi.waitFor(async () => expect(Object.keys(await ownerBags())).toHaveLength(1), { timeout: 5_000 });
  expect(Object.keys(await publicIndex())).toHaveLength(1);
});

it('settles a stock tap whose connection dropped by reading the server before announcing', async () => {
  renderOwner({ ackTimeoutMs: 20_000 });
  await signIn(practiceOwner);
  const form = addBagForm();
  await choosePhoto(form, 'tag-8.jpg');
  fireEvent.change(form.getByLabelText('Short name (required)'), { target: { value: 'Dropped tote' } });
  fireEvent.click(form.getByRole('button', { name: 'Publish' }));
  await screen.findByText(/Published “Dropped tote”/, undefined, wait);
  const [id] = Object.keys(await publicIndex());

  const database = getDatabase(getApp(ownerAppName));
  fireEvent.click((await findRow('Dropped tote')).getByRole('button', { name: 'Mark sold out' }));
  goOffline(database);
  // Either the server has the new stock (announced) or not (reported); the label always matches the server.
  await vi.waitFor(() => {
    const done = screen.queryByText('“Dropped tote” is marked Sold out.') ?? screen.queryByText(/didn’t save this change/);
    expect(done).not.toBeNull();
  }, wait);
  const stock = (await restGet(`bags/${id}/stock`)).body;
  expect(row('Dropped tote').getByText(String(stock), { exact: true, selector: '.stock' })).toBeDefined();
  if (stock === 'Available') expect(screen.queryByText('“Dropped tote” is marked Sold out.')).toBeNull();
  goOnline(database);
});
