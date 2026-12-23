// @vitest-environment jsdom
/**
 * Requirement 8.12: the owner publishes, edits, takes down and restores a festival poster
 * through the page's own form; visitors see it at the top of the Gallery only while live.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { App } from '../../src/App';
import { OwnerArea } from '../../src/owner/OwnerArea';
import { ownerAppName } from '../../src/owner/owner-session';
import type { PhotoPreparer } from '../../src/owner/prepare-photo';
import { practiceOwner, preparedPhoto, restGet, target } from './harness';

const wait = { timeout: 15_000 };
const originalUrls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
const preparePhoto: PhotoPreparer = async file => {
  const tag = Number(/^tag-(\d+)\.jpg$/.exec((file as File).name)?.[1] ?? 0);
  const photo = preparedPhoto(tag, 1280, 720);
  return { ok: true, photo, jpeg: new Blob([Buffer.from(photo.jpegBase64, 'base64')], { type: 'image/jpeg' }) };
};

beforeEach(() => {
  let next = 0;
  URL.createObjectURL = () => `blob:test/${++next}`;
  URL.revokeObjectURL = () => undefined;
});
afterEach(async () => {
  const app = getApps().find(candidate => candidate.name === ownerAppName);
  if (app) await getAuth(app).signOut().catch(() => undefined);
  cleanup();
  localStorage.clear();
  URL.createObjectURL = originalUrls.create;
  URL.revokeObjectURL = originalUrls.revoke;
});

async function signIn() {
  const form = await screen.findByRole('form', { name: 'Owner sign-in' }, wait);
  fireEvent.change(within(form).getByLabelText('Email'), { target: { value: practiceOwner.email } });
  fireEvent.change(within(form).getByLabelText('Password'), { target: { value: practiceOwner.password } });
  fireEvent.click(within(form).getByRole('button', { name: 'Sign in' }));
  return within(await screen.findByRole('region', { name: 'Festival campaign' }, wait));
}

async function choose(section: ReturnType<typeof within>, label: string, name: string) {
  await act(async () => {
    fireEvent.change(section.getByLabelText(label), { target: { files: [new File([new Uint8Array([1])], name, { type: 'image/jpeg' })] } });
  });
}

async function gallery() {
  const view = render(<App pathname="/" inputs={{ slots: [] }} catalogueOrigin="https://catalogue.example.invalid" dataTarget={target} />);
  await screen.findByText(/No bags on display right now\.|Pick a bag/, undefined, wait);
  const html = view.container.innerHTML;
  view.unmount();
  return html;
}

it('publishes a poster with one tap, edits it, takes it down and shows it again', async () => {
  expect(await gallery()).not.toContain('campaign');
  const owner = render(<OwnerArea target={target} preparePhoto={preparePhoto} />);
  let section = await signIn();
  await section.findByRole('form', { name: 'New campaign' }, wait);
  fireEvent.change(section.getByLabelText('Campaign title (required)'), { target: { value: 'Diwali edit' } });
  fireEvent.click(section.getByRole('button', { name: 'Publish campaign' }));
  expect(await section.findByText('Choose a poster first.')).toBeDefined();
  await choose(section, 'Poster (required)', 'tag-41.jpg');
  fireEvent.change(section.getByLabelText('Message (optional)'), { target: { value: 'Festive bags all week.' } });
  fireEvent.click(section.getByRole('button', { name: 'Publish campaign' }));
  expect(await section.findByText(/Published the campaign “Diwali edit”/, undefined, wait)).toBeDefined();
  expect(await restGet('campaign/details')).toEqual({ status: 200, body: { title: 'Diwali edit', message: 'Festive bags all week.' } });
  expect(section.getByText('On the Gallery now.')).toBeDefined();

  // Edit: a new title, no message, the same poster.
  fireEvent.click(section.getByRole('button', { name: 'Edit campaign' }));
  fireEvent.change(section.getByLabelText('Campaign title (required)'), { target: { value: 'Eid edit' } });
  fireEvent.change(section.getByLabelText('Message (optional)'), { target: { value: '' } });
  fireEvent.click(section.getByRole('button', { name: 'Save' }));
  expect(await section.findByText('Saved the campaign.', undefined, wait)).toBeDefined();
  expect(await restGet('campaign/details')).toEqual({ status: 200, body: { title: 'Eid edit' } });
  expect(await restGet('campaign/poster')).toEqual({ status: 200, body: preparedPhoto(41, 1280, 720) });

  // Take down: visitors get nothing, the saved campaign stays with the owner.
  fireEvent.click(section.getByRole('button', { name: 'Take down' }));
  expect(await section.findByText('The campaign is taken down. Visitors no longer see it.', undefined, wait)).toBeDefined();
  expect((await restGet('campaign/details')).status).toBe(401);
  expect((await restGet('campaign/poster')).status).toBe(401);
  owner.unmount();
  const hidden = await gallery();
  expect(hidden).not.toContain('Eid edit');
  expect(hidden).not.toContain('Campaign poster');

  render(<OwnerArea target={target} preparePhoto={preparePhoto} />);
  section = within(await screen.findByRole('region', { name: 'Festival campaign' }, wait));
  fireEvent.click(await section.findByRole('button', { name: 'Show on gallery' }, wait));
  expect(await section.findByText('The campaign is back at the top of the Gallery.', undefined, wait)).toBeDefined();
  cleanup();
  const shown = render(<App pathname="/" inputs={{ slots: [] }} catalogueOrigin="https://catalogue.example.invalid" dataTarget={target} />);
  const banner = within(await screen.findByRole('region', { name: 'Eid edit' }, wait));
  expect(banner.getByRole('img', { name: 'Campaign poster: Eid edit' }).getAttribute('src')).toMatch(/^blob:/);
  // A live campaign with no bags still says so.
  expect(screen.getByText('No bags on display right now.')).toBeDefined();
  shown.unmount();
});

it('refuses a priced title before sending anything', async () => {
  render(<OwnerArea target={target} preparePhoto={preparePhoto} />);
  const section = await signIn();
  await section.findByRole('form', { name: 'New campaign' }, wait);
  await choose(section, 'Poster (required)', 'tag-42.jpg');
  fireEvent.change(section.getByLabelText('Campaign title (required)'), { target: { value: 'Sale ₹999' } });
  fireEvent.click(section.getByRole('button', { name: 'Publish campaign' }));
  expect(await section.findByText('Leave prices out of the campaign title. Visitors ask for prices by DM.', undefined, wait)).toBeDefined();
  expect((await restGet('campaign/live')).body).toBeNull();
});
