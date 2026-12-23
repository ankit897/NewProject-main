/**
 * Class 6, task 8.8: `lesson:access` exercises the four access rows on the emulators, and an
 * unexpected session stops it before any write. Output is labelled as a rehearsal.
 */
import { spawn } from 'node:child_process';
import { expect, it } from 'vitest';
import { newListingId } from '../../src/bag-link';
import { practiceOwner, restGet, signInRest } from './harness';

function run(args: string[]): Promise<{ code: number | null; out: string }> {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['lesson/access-check.mjs', ...args], {
      env: { PATH: process.env.PATH ?? '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { out += chunk; });
    child.on('close', code => resolve({ code, out }));
  });
}

it('runs the four rows on the emulators with the expected server results and fresh reads', async () => {
  const id = newListingId();
  const { code, out } = await run(['--rehearsal-auto', '--id', id]);
  expect(out).toContain('REHEARSAL ONLY (local emulators, demo-bag-showcase)');
  expect(code, out).toBe(0);
  const summary = JSON.parse(out.split('\n').find(line => line.startsWith('{"mode"'))!) as { mode: string; results: unknown[] };
  expect(summary.mode).toBe('rehearsal');
  expect(summary.results).toEqual([
    { row: 1, session: 'practice-owner-uid', server: 'accepted', stock: 'Available' },
    { row: 2, session: 'signed out', server: 'PERMISSION_DENIED', stock: 'Available' },
    { row: 3, session: 'practice-other-uid', server: 'PERMISSION_DENIED', stock: 'Available' },
    { row: 4, session: 'practice-owner-uid', server: 'accepted', stock: 'Sold out' },
  ]);
  expect(out).toContain('This is a local rehearsal result, not a live pass.');
  expect(out).not.toContain(practiceOwner.password);
  expect((await restGet(`bags/${id}`)).body).toEqual({ name: 'Practice crescent', stock: 'Sold out' });
});

it('stops before any write when a session is not the expected owner', async () => {
  const id = newListingId();
  const { code, out } = await run(['--rehearsal-auto', '--id', id, '--owner-uid', 'someone-else-uid']);
  expect(code).toBe(1);
  expect(out).toMatch(/not the card's someone-else-uid\. Stop before any write\./);
  expect(out).not.toContain('Row 1');
  expect((await restGet(`bags/${id}`, await signInRest(practiceOwner))).body).toBeNull();
});
