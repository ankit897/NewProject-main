import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveSurfacePresentation, underlayColours } from './surface-presentation';

/** The stylesheet and Property 7 must describe the same glass and the same colour field. */
const css = readFileSync('src/styles.css', 'utf8');
const property = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim();

it('uses the glass layer, blur and highlight that Property 7 checks', () => {
  const glass = resolveSurfacePresentation({ tokenPair: 'secondary-text', interactionState: 'default', underlay: 'paper', backdropFilterSupported: true });
  const { red, green, blue, alpha } = glass.surface.layer;
  expect(property('--glass')).toBe(`rgba(${red}, ${green}, ${blue}, ${alpha})`);
  expect(property('--glass-blur')).toBe(glass.surface.backdropFilter);
  expect(glass.border.boxShadow).toBe('inset 0 1px 0 rgba(255, 255, 255, 0.9), inset 0 0 0 1px rgba(255, 255, 255, 0.45), 0 18px 40px rgba(33, 27, 39, 0.14)');
  expect(property('--glass-highlight')).toBe('rgba(255, 255, 255, 0.9)');
  expect(property('--glass-rim')).toBe('rgba(255, 255, 255, 0.45)');
  expect(property('--glass-shadow')).toBe('0 18px 40px rgba(33, 27, 39, 0.14)');
});

it('lists every colour-field tone the property test uses, and blobs no stronger than 45 %', () => {
  const tones = property('--backdrop-tones')!.split(/\)\s*,\s*/).map(tone => tone.replace(/[^\d ]/g, '').trim());
  const expected = Object.entries(underlayColours)
    .filter(([name]) => name.startsWith('backdrop-'))
    .map(([, { red, green, blue }]) => `${red} ${green} ${blue}`);
  expect(tones).toEqual(expected);
  for (const name of ['--blob-lavender', '--blob-peach', '--blob-lime', '--blob-sky']) {
    expect(Number(/,\s*([\d.]+)\)$/.exec(property(name)!)?.[1])).toBeLessThanOrEqual(0.45);
  }
});
