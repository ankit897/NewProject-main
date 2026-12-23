import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * Class 6: the written lesson keeps every live step as text, PENDING until a person records
 * a result, and nothing in the kit can run a live command for them.
 */
const lesson = readFileSync(join('lesson', 'class-6.md'), 'utf8');
const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts;

it('gives Part A its numbered local steps and expected results', () => {
  for (const text of [
    'npx firebase emulators:start --config firebase.local.json --project demo-bag-showcase --only auth,database --import=./lesson/seed',
    'npm run build -- --mode rehearsal',
    'npm run preview -- --mode rehearsal --host 127.0.0.1 --port 4173 --strictPort',
    'http://127.0.0.1:4173', 'Practice crescent', '**Available**', 'Never deploy this rehearsal build',
  ]) expect(lesson).toContain(text);
});

it('writes every live step with its permission, expected result and PENDING status', () => {
  for (const text of [
    'npm run lesson:access -- --live --project "<PROJECT_ID>" --database "<DB_URL>" --id "<PRACTICE_ID>"',
    'npm run build -- --mode production',
    'npm run preview -- --mode production --host 127.0.0.1 --port 4173 --strictPort',
    'npx firebase target:apply hosting catalogue "<SITE_ID>" --project "<PROJECT_ID>"',
    'npx firebase deploy --only hosting:catalogue --project "<PROJECT_ID>"',
    'PERMISSION_DENIED', 'locked mode', 'Spark', 'no linked Cloud Billing account', '70 %',
  ]) expect(lesson).toContain(text);
  const card = lesson.split('\n').filter(line => /^\| B\d/.test(line));
  expect(card.map(line => line.split('|')[1]!.trim())).toEqual(['B1', 'B2', 'B3.1', 'B3.2', 'B3.3', 'B3.4', 'B4', 'B5a', 'B5b', 'B6', 'B7']);
  for (const row of card) expect(row, row).toMatch(/\| PENDING: .+ \|$/);
  expect(lesson).toContain('Current launch status: BLOCKED');
});

it('never lets a script, test or hook run a live command', () => {
  const live = /\b(?:deploy|login|logout|target:apply|use --add|database:set|database:update|database:remove|hosting:disable)\b|--live/;
  for (const [name, command] of Object.entries(scripts)) expect(command, name).not.toMatch(live);
  const firebase = JSON.parse(readFileSync('firebase.json', 'utf8')) as { hosting: Record<string, unknown> };
  expect(Object.keys(firebase.hosting).filter(key => /deploy/.test(key))).toEqual([]);
  // Tests drive the access helper only in rehearsal mode.
  const testFiles = ['tests/emulator', 'tests/browser', 'tests/browser-emulator', 'tests/rehearsal']
    .flatMap(dir => readdirSync(dir).map(file => join(dir, file)));
  for (const file of testFiles) {
    const text = readFileSync(file, 'utf8');
    expect(text, file).not.toMatch(/firebase (?:deploy|login|target:apply)/);
    if (text.includes('access-check.mjs')) expect(text, file).not.toMatch(/'--live'/);
  }
});
