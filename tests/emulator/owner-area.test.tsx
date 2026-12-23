// @vitest-environment jsdom
/**
 * Class 3: the owner page on the emulators, rendered through `App` so the owner chunk
 * loads the same way it does on `/owner`. Sign-in goes through the page's own form.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../src/App';
import { newListingId } from '../../src/bag-link';
import { ownerAppName } from '../../src/owner/owner-session';
import { endSession, otherUser, practiceOwner, preparedPhoto, target, type PracticeUser } from './harness';
import { signedInSession } from './sessions';

afterEach(cleanup);

const wait = { timeout: 10_000 };
const shownName = 'Practice crescent';
const hiddenName = 'Secret satchel';

/** One bag on display and one hidden, saved by the owner through the app's repository. */
async function seedListings(): Promise<void> {
  const { session } = await signedInSession(practiceOwner);
  const shown = newListingId();
  const hidden = newListingId();
  expect(await session.repository.publish({ id: shown, name: shownName, photo: preparedPhoto(1) })).toEqual({ kind: 'confirmed' });
  expect(await session.repository.publish({ id: hidden, name: hiddenName, type: 'Satchel', photo: preparedPhoto(2) }))
    .toEqual({ kind: 'confirmed' });
  expect(await session.repository.hide(hidden)).toEqual({ kind: 'confirmed' });
  await session.signOut();
}

function renderOwnerPage() {
  return render(<App pathname="/owner" inputs={{ slots: [] }} catalogueOrigin="https://catalogue.example.invalid"
    dataTarget={target} />);
}

async function signInThroughForm(user: Pick<PracticeUser, 'email' | 'password'>): Promise<void> {
  const form = await screen.findByRole('form', { name: 'Owner sign-in' }, wait);
  fireEvent.change(within(form).getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(within(form).getByLabelText('Password'), { target: { value: user.password } });
  fireEvent.click(within(form).getByRole('button', { name: 'Sign in' }));
}

function expectNoPrivateData(): void {
  expect(screen.queryByRole('region', { name: 'Your bags' })).toBeNull();
  expect(screen.queryByText(shownName)).toBeNull();
  expect(screen.queryByText(hiddenName)).toBeNull();
}

it('gives another signed-in account no editor and no private data', async () => {
  await seedListings();
  renderOwnerPage();

  // Signed out: a sign-in form for the existing owner, and no way to create an account.
  const form = await screen.findByRole('form', { name: 'Owner sign-in' }, wait);
  expect(screen.queryByRole('button', { name: /sign up|create|register/i })).toBeNull();
  expect(screen.queryByRole('link', { name: /sign up|create|register/i })).toBeNull();
  expectNoPrivateData();

  await signInThroughForm({ email: practiceOwner.email, password: 'not-the-password' });
  expect(await within(form).findByText('Check the email and password, then try again.', undefined, wait)).toBeDefined();
  expectNoPrivateData();

  await signInThroughForm(otherUser);
  expect(await screen.findByText(/This account can’t edit the catalogue/, undefined, wait)).toBeDefined();
  expectNoPrivateData();
  expect(screen.queryByLabelText('Password')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('form', { name: 'Owner sign-in' }, wait)).toBeDefined();
});

it('shows the owner the private list and clears it on sign-out', async () => {
  await seedListings();
  renderOwnerPage();
  await signInThroughForm(practiceOwner);

  const onDisplay = await screen.findByRole('region', { name: 'On display' }, wait);
  const hidden = screen.getByRole('region', { name: 'Hidden' });
  expect(within(onDisplay).getByText(shownName)).toBeDefined();
  expect(within(hidden).getByText(hiddenName)).toBeDefined();
  expect(within(hidden).getByText('Satchel')).toBeDefined();
  expect(within(hidden).getByText('Available', { exact: true })).toBeDefined();
  expect(screen.getByText('2 saved bags.')).toBeDefined();
  expect(screen.queryByRole('form', { name: 'Owner sign-in' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('form', { name: 'Owner sign-in' }, wait)).toBeDefined();
  expectNoPrivateData();
});

it('clears the private list when the owner session ends', async () => {
  await seedListings();
  renderOwnerPage();
  await signInThroughForm(practiceOwner);
  expect(await screen.findByText(hiddenName, undefined, wait)).toBeDefined();

  // SETUP: the server stops renewing this session. The next routine token refresh fails.
  await endSession(practiceOwner);
  const auth = getAuth(getApp(ownerAppName));
  await expect(auth.currentUser!.getIdToken(true)).rejects.toMatchObject({ code: 'auth/user-disabled' });

  expect(await screen.findByRole('form', { name: 'Owner sign-in' }, wait)).toBeDefined();
  expectNoPrivateData();
});
