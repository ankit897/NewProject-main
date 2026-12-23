// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import fc from 'fast-check';
import { inputs } from '../practice/inputs';
import { App } from './App';

afterEach(cleanup);
const origin = 'https://catalogue.example.invalid';

it('puts the photo, descriptive name and stock inside each card’s only link', () => {
  render(<App pathname="/" inputs={inputs} catalogueOrigin={origin} />);
  const rows = screen.getAllByRole('listitem');
  expect(rows).toHaveLength(2);
  for (const [index, slot] of inputs.slots.entries()) {
    const row = within(rows[index]);
    expect(row.getAllByRole('link')).toHaveLength(1);
    const link = row.getByRole('link', { name: slot.name, description: slot.stock });
    expect(link.getAttribute('href')).toBe(`/bag/${slot.id}`);
    const card = within(link);
    expect(card.getByRole('img', { name: slot.photo.alt }).getAttribute('src')).toBe(slot.photo.src);
    expect(card.getByRole('heading', { name: slot.name })).toBeDefined();
    expect(card.getByText(slot.stock, { exact: true })).toBeDefined();
  }
});

it.each(inputs.slots)('shows $name with its matching details on a direct visit', slot => {
  const path = `/bag/${slot.id}`;
  render(<App pathname={path} inputs={inputs} catalogueOrigin={origin} />);
  const detail = within(screen.getByRole('article'));
  expect(detail.getByRole('heading', { name: slot.name })).toBeDefined();
  expect(detail.getByText(slot.stock, { exact: true })).toBeDefined();
  expect(detail.getByText('@yourbagshop')).toBeDefined();
  expect(detail.getByRole('img', { name: slot.photo.alt }).getAttribute('src')).toBe(slot.photo.src);
  expect(detail.getByText(origin + path)).toBeDefined();
});

it('labels the practice fields and announces an incomplete form without publishing', () => {
  render(<App pathname="/owner" inputs={inputs} catalogueOrigin={origin} />);
  const exercise = within(screen.getByRole('form', { name: 'Practice owner form' }));
  expect(exercise.getByLabelText('Bag photo (required)').getAttribute('type')).toBe('file');
  expect(exercise.getByLabelText('Short name (required)').hasAttribute('required')).toBe(true);
  expect(exercise.getByLabelText('Bag type (optional)').hasAttribute('required')).toBe(false);
  const status = exercise.getByRole('status');
  expect(status.getAttribute('aria-live')).toBe('polite');
  fireEvent.click(exercise.getByRole('button', { name: 'Check practice form' }));
  expect(status.textContent).toBe('Choose a bag photo and enter a short name.');
});

it('keeps the owner page not connected, with no sign-in or owner chunk, when no data target is set', () => {
  for (const dataTarget of [undefined, null]) {
    const view = render(<App pathname="/owner" inputs={{ slots: [] }} catalogueOrigin={origin} dataTarget={dataTarget} />);
    expect(screen.getByRole('heading', { name: 'Owner' })).toBeDefined();
    expect(screen.getByText('Signed out. Owner sign-in is not connected. Editing is unavailable.')).toBeDefined();
    // The owner chunk is requested only by the connected view, which never renders here.
    expect(screen.queryByText('Opening the owner area…')).toBeNull();
    expect(screen.queryByRole('form', { name: 'Owner sign-in' })).toBeNull();
    expect(view.container.querySelector('input[type="password"], button')).toBeNull();
    view.unmount();
  }
});

it('loads the fast-check harness and opens one unassigned detail path', () => {
  expect(fc.readConfigureGlobal().numRuns).toBe(100);
  // One reproducible example to exercise the generator, not a numbered spec property.
  const [id] = fc.sample(fc.uuid(), { seed: 101, numRuns: 1 });
  render(<App pathname={`/bag/${id}`} inputs={inputs} catalogueOrigin={origin} />);
  expect(screen.getByRole('heading', { name: 'This bag isn’t available.' })).toBeDefined();
  expect(screen.queryByText(id)).toBeNull();
});

it('keeps every gallery photo outside glass and motion targets', () => {
  const { container } = render(<App pathname="/" inputs={inputs} catalogueOrigin={origin} />);
  expect(container.querySelectorAll('.card-caption.liquid-surface[data-motion-target="repeated"]')).toHaveLength(inputs.slots.length);
  expect(container.querySelectorAll('[data-motion-target="expressive"]')).toHaveLength(1);
  for (const photo of container.querySelectorAll('.photo-mat img')) {
    expect(photo.closest('.liquid-surface, [data-motion-target]')).toBeNull();
    expect(photo.parentElement?.className).toBe('photo-mat');
  }
});

it('uses separate glass surfaces for route navigation, bag reference and owner actions', () => {
  const detail = render(<App pathname={`/bag/${inputs.slots[0].id}`} inputs={inputs} catalogueOrigin={origin} />);
  expect(detail.container.querySelector('nav.liquid-surface')).not.toBeNull();
  expect(detail.container.querySelector('.visitor-actions.liquid-surface')).not.toBeNull();
  // The copy and each sharing action are separate repeated targets inside that glass group.
  expect(detail.container.querySelectorAll('.visitor-actions [data-motion-target="repeated"]')).toHaveLength(3);
  expect(detail.container.querySelector('.detail .photo-mat')?.closest('.liquid-surface, [data-motion-target]')).toBeNull();
  detail.unmount();

  const owner = render(<App pathname="/owner" inputs={inputs} catalogueOrigin={origin} />);
  const form = owner.container.querySelector('form.owner-form.liquid-surface');
  expect(form).not.toBeNull();
  expect(form?.querySelector('[name="price"]')).toBeNull();
  expect(form!.querySelectorAll('[data-motion-target="repeated"]').length).toBeGreaterThan(0);
});
