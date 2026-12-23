import { join } from 'node:path';
import { tallGeometryFixture } from '../fixtures/geometry-fixture';

/**
 * Isolated loopback servers for the automated checks. The learner's own `npm run dev`
 * server on 5173 is never started, stopped or reconfigured from a test.
 */
export const practiceOrigin = 'http://127.0.0.1:5174';
export const releaseOrigin = 'http://127.0.0.1:4174';
export const extremesOrigin = 'http://127.0.0.1:5175';

/** A long configured origin, so every Bag Link on the extremes server is a long URL. */
export const longCatalogueOrigin = 'https://loop-index-the-bag-issue-practice-catalogue-stress-check.web.app';

export interface ExtremeSlot {
  readonly id: string;
  readonly name: string;
  readonly stock: 'Available' | 'Sold out';
  /** File under `practice/photos/`, read back from disk to compare against the render. */
  readonly file: string;
  readonly shape: 'portrait' | 'landscape' | 'tall';
}

/**
 * The three ratios Class 1 must survive at phone width, with the longest allowed name.
 * `bag1`/`bag2` are the owner-approved local practice photographs. The tall entry is a
 * generated geometry fixture, not a bag photograph.
 */
export const extremeSlots: readonly ExtremeSlot[] = [
  {
    id: '60713a12-1925-4161-88a4-45ae13759ac1',
    name: 'Burgundy bag',
    stock: 'Available',
    file: 'bag1.jpg',
    shape: 'portrait',
  },
  {
    id: 'a59e752d-c566-4d4f-8ec2-911dd81db9ea',
    name: 'Powder blue bag',
    stock: 'Sold out',
    file: 'bag2.jpg',
    shape: 'landscape',
  },
  {
    id: 'c7d4f0b2-3e81-4a6d-9f52-8b1c0a6e4d37',
    name: 'Tall geometry fixture with averylongunbreakablenametokenhere',
    stock: 'Available',
    file: tallGeometryFixture.path.split('/').at(-1)!,
    shape: 'tall',
  },
];

export const photoDirectory = join('practice', 'photos');

export function sourcePath(slot: Pick<ExtremeSlot, 'file'>): string {
  return join(photoDirectory, slot.file);
}
