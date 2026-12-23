// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { App } from './App';
import {
  edit,
  emptyCatalogue,
  hide,
  photoDataUrl,
  publish,
  restore,
  setStock,
  toShellInputs,
  type Catalogue,
} from './catalogue';
import type { PhotoRecord, RecordCheck } from './listing-record';

afterEach(cleanup);

const origin = 'https://catalogue.example.invalid';
const idA = '60713a12-1925-4161-88a4-45ae13759ac1';
const idB = 'a59e752d-c566-4d4f-8ec2-911dd81db9ea';
const unknownId = 'c7d4f0b2-3e81-4a6d-9f52-8b1c0a6e4d37';

function photoBytes(tag: number): PhotoRecord {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, tag & 0xff]);
  return { jpegBase64: bytes.toString('base64'), width: 1200, height: 900 };
}

function expectOk(result: RecordCheck<Catalogue>): Catalogue {
  if (!result.ok) throw new Error(`expected an accepted change, got: ${result.problem}`);
  return result.value;
}

function renderAt(pathname: string, catalogue: Catalogue) {
  return render(<App pathname={pathname} inputs={toShellInputs(catalogue, origin)} catalogueOrigin={origin} />);
}

function htmlAt(pathname: string, catalogue: Catalogue): string {
  const view = renderAt(pathname, catalogue);
  const html = view.container.innerHTML;
  view.unmount();
  return html;
}

it('drives the gallery from the published ids, one card per bag', () => {
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: 'Shoulder bag', photo: photoBytes(10) }));
  catalogue = expectOk(publish(catalogue, { id: idB, name: 'Shoulder bag', photo: photoBytes(20) }));

  renderAt('/', catalogue);
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  // Two bags share a name, but each card links to its own listing.
  const links = screen.getAllByRole('link', { name: 'Shoulder bag' });
  expect(links.map(link => link.getAttribute('href')).sort()).toEqual([`/bag/${idA}`, `/bag/${idB}`]);
});

it('renders a hidden bag’s link exactly like an unknown id and restores the renamed bag', () => {
  const sameName = 'Shoulder bag';
  const photoA = photoBytes(10);
  const photoB = photoBytes(20);
  let catalogue = expectOk(publish(emptyCatalogue(), { id: idA, name: sameName, photo: photoA }));
  catalogue = expectOk(publish(catalogue, { id: idB, name: sameName, photo: photoB }));

  // Detail of A opens before any change.
  renderAt(`/bag/${idA}`, catalogue);
  expect(within(screen.getByRole('article')).getByRole('heading', { name: sameName })).toBeDefined();
  cleanup();

  // Rename A, mark it sold out, hide it.
  catalogue = expectOk(edit(catalogue, idA, { name: 'Crescent clutch' }));
  catalogue = expectOk(setStock(catalogue, idA, 'Sold out'));
  catalogue = expectOk(hide(catalogue, idA));

  // A's link now renders identically to an unknown id, with no echoed id or old name.
  const hiddenHtml = htmlAt(`/bag/${idA}`, catalogue);
  const unknownHtml = htmlAt(`/bag/${unknownId}`, catalogue);
  expect(hiddenHtml).toBe(unknownHtml);
  expect(hiddenHtml).toMatch(/isn.t available/);
  expect(hiddenHtml).not.toContain(idA);
  expect(hiddenHtml).not.toContain('Crescent clutch');

  // The other bag never changes.
  renderAt(`/bag/${idB}`, catalogue);
  const stillB = within(screen.getByRole('article'));
  expect(stillB.getByRole('heading', { name: sameName })).toBeDefined();
  expect(stillB.getByText('Available', { exact: true })).toBeDefined();
  expect(stillB.getByRole('img').getAttribute('src')).toBe(photoDataUrl(photoB));
  cleanup();

  // Restore A: the original link shows the renamed bag, the same photo and Sold out.
  catalogue = expectOk(restore(catalogue, idA));
  renderAt(`/bag/${idA}`, catalogue);
  const restoredA = within(screen.getByRole('article'));
  expect(restoredA.getByRole('heading', { name: 'Crescent clutch' })).toBeDefined();
  expect(restoredA.getByText('Sold out', { exact: true })).toBeDefined();
  expect(restoredA.getByRole('img').getAttribute('src')).toBe(photoDataUrl(photoA));
  expect(restoredA.getByText(`${origin}/bag/${idA}`)).toBeDefined();
});
