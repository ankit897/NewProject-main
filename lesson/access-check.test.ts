import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

/**
 * Class 6, task 8.8: the live mode of `lesson:access` refuses before any connection unless a
 * person at a terminal names every target. These runs have no terminal and no emulators, so
 * any attempt to connect would show up as a row or a sign-in in the output.
 */
function run(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, ['lesson/access-check.mjs', ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 10_000,
  });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

const card = ['--project', 'loop-index-shop', '--database', 'https://loop-index-shop-default-rtdb.firebaseio.com', '--id', 'a1c7e0d2-5b3f-4e6a-8c9d-0f1e2d3c4b5a'];

it.each([
  [['--live', ...card], {}, /needs a person at an interactive terminal/],
  [['--live', ...card], { CI: 'true' }, /refuses to run in CI/],
  [['--live', '--rehearsal-auto', ...card], {}, /never runs unattended/],
  [['--live', '--owner-uid', 'x', ...card], {}, /never runs unattended/],
  [['--project', 'loop-index-shop'], {}, /Without --live this is a rehearsal/],
  [['--database', 'https://loop-index-shop-default-rtdb.firebaseio.com'], {}, /Without --live this is a rehearsal/],
  [['--id', 'NOT-A-UUID'], {}, /reserved, unused lowercase UUID/],
  [['--live', '--deploy'], {}, /Unknown argument/],
  [['--live', '--project'], {}, /needs a value/],
] as const)('refuses %j before contacting anything', (args, env, message) => {
  const { code, out } = run([...args], env);
  expect(code).toBe(2);
  expect(out).toMatch(message);
  expect(out).not.toMatch(/Row 1|Session UID|Server:/);
});

it('accepts live mode only with a terminal and the card’s literal project, database URL and practice ID', async () => {
  const { parseArguments } = await import('./access-check.mjs');
  const terminal = { stdin: true, stdout: true };
  expect(parseArguments(['--live', ...card], {}, terminal)).toMatchObject({
    live: true, project: 'loop-index-shop', database: 'https://loop-index-shop-default-rtdb.firebaseio.com',
  });
  const refused = [
    ['--live', '--project', 'loop-index-shop', '--id', card[5]!],
    ['--live', '--project', 'demo-bag-showcase', '--database', card[3]!, '--id', card[5]!],
    ['--live', '--project', '<PROJECT_ID>', '--database', card[3]!, '--id', card[5]!],
    ['--live', '--project', 'loop-index-shop', '--database', 'http://127.0.0.1:9000', '--id', card[5]!],
    ['--live', '--project', 'loop-index-shop', '--database', '<DB_URL>', '--id', card[5]!],
  ];
  for (const args of refused) expect(() => parseArguments(args, {}, terminal), args.join(' ')).toThrow();
  expect(parseArguments([], {}, { stdin: false, stdout: false })).toMatchObject({ live: false });
});
