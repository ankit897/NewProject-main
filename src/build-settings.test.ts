import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { checkBuildSettings } from './build-settings';
import { checkLiveSettings, databaseRestUrl, databaseSdkUrl, resolveDataTarget } from './data-target';

/** Reads a dotenv file the way the lesson writes it: `KEY=value`, `#` comments ignored. */
function envFile(path: string): Record<string, string> {
  return Object.fromEntries(readFileSync(path, 'utf8').split('\n')
    .map(line => line.trim())
    .filter(line => line !== '' && !line.startsWith('#'))
    .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
}

/** A well-formed, made-up live set: the shapes are right, the project does not exist. */
const live = {
  VITE_DATA_TARGET: 'live',
  VITE_FIREBASE_API_KEY: 'AIzaSyD-made-up-for-tests-only-0123456789',
  VITE_FIREBASE_AUTH_DOMAIN: 'loop-index-shop.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'loop-index-shop',
  VITE_FIREBASE_APP_ID: '1:123456789012:web:0a1b2c3d4e5f',
  VITE_FIREBASE_DATABASE_URL: 'https://loop-index-shop-default-rtdb.firebaseio.com',
  VITE_OWNER_UID: 'Q2xhc3NTaXhPd25lclVpZDAx',
  VITE_CATALOGUE_ORIGIN: 'https://loop-index-shop.web.app',
};

it('accepts the supplied .env.rehearsal: emulators, the demo project and the loopback preview origin', () => {
  const rehearsal = envFile('.env.rehearsal');
  expect(rehearsal).toEqual({
    VITE_DATA_TARGET: 'emulator',
    VITE_FIREBASE_PROJECT_ID: 'demo-bag-showcase',
    VITE_CATALOGUE_ORIGIN: 'http://127.0.0.1:4173',
  });
  expect(checkBuildSettings('rehearsal', rehearsal)).toMatchObject({ catalogueOrigin: 'http://127.0.0.1:4173', dataTarget: 'emulator' });
});

it('refuses a rehearsal that could reach a live service or use another origin', () => {
  const rehearsal = envFile('.env.rehearsal');
  const refused: Record<string, string | undefined>[] = [
    { ...rehearsal, VITE_DATA_TARGET: 'live' },
    { ...rehearsal, VITE_DATA_TARGET: undefined },
    { ...rehearsal, VITE_FIREBASE_PROJECT_ID: 'loop-index-shop' },
    { ...rehearsal, VITE_FIREBASE_DATABASE_URL: live.VITE_FIREBASE_DATABASE_URL },
    { ...rehearsal, VITE_FIREBASE_API_KEY: live.VITE_FIREBASE_API_KEY },
    { ...rehearsal, VITE_CATALOGUE_ORIGIN: 'https://loop-index-shop.web.app' },
    { ...rehearsal, VITE_CATALOGUE_ORIGIN: 'http://127.0.0.1:5173' },
  ];
  for (const env of refused) expect(() => checkBuildSettings('rehearsal', env), JSON.stringify(env)).toThrow(/refused/);
});

it('keeps the HTTP rehearsal origin out of every other mode', () => {
  expect(() => checkBuildSettings('production', { VITE_CATALOGUE_ORIGIN: 'http://127.0.0.1:4173' })).toThrow('VITE_CATALOGUE_ORIGIN');
  expect(() => checkBuildSettings('emulator', { VITE_DATA_TARGET: 'emulator', VITE_CATALOGUE_ORIGIN: 'http://127.0.0.1:4173' })).toThrow();
});

it('leaves the supplied .env.production template inert until the learner fills it', () => {
  const template = readFileSync('.env.production', 'utf8');
  expect(envFile('.env.production')).toEqual({});
  for (const name of ['VITE_DATA_TARGET=live', 'VITE_FIREBASE_DATABASE_URL=<DB_URL>', 'VITE_OWNER_UID=<OWNER_UID>', 'VITE_CATALOGUE_ORIGIN=https://<SITE_ID>.web.app']) {
    expect(template).toContain(`# ${name}`);
  }
  expect(template).not.toMatch(/password=|secret=|token=|private_key/i);
  // Uncommented but unfilled, every placeholder stops the build.
  const unfilled = Object.fromEntries(template.split('\n').filter(line => line.startsWith('# VITE_'))
    .map(line => line.slice(2)).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  expect(() => checkBuildSettings('production', unfilled)).toThrow(/placeholder|VITE_CATALOGUE_ORIGIN/);
  // The committed project settings still build the inert shell.
  expect(checkBuildSettings('production', { ...envFile('.env'), ...envFile('.env.production') }).dataTarget).toBeNull();
});

it('builds the live target only from a complete, well-formed set', () => {
  expect(checkBuildSettings('production', live)).toMatchObject({ dataTarget: 'live', catalogueOrigin: live.VITE_CATALOGUE_ORIGIN });
  const target = checkLiveSettings(live);
  expect('target' in target && target.target).toMatchObject({ kind: 'live', projectId: 'loop-index-shop', ownerUid: live.VITE_OWNER_UID });
  for (const name of ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_DATABASE_URL', 'VITE_OWNER_UID', 'VITE_FIREBASE_AUTH_DOMAIN'] as const) {
    expect(() => checkBuildSettings('production', { ...live, [name]: undefined }), `${name} missing`).toThrow(name);
    expect(() => checkBuildSettings('production', { ...live, [name]: `<${name}>` }), `${name} placeholder`).toThrow(name);
  }
  const mixed: Record<string, string | undefined>[] = [
    { ...live, VITE_FIREBASE_DATABASE_URL: 'http://127.0.0.1:9000' },
    { ...live, VITE_FIREBASE_DATABASE_URL: 'https://loop-index-shop.firebaseio.com/bags' },
    { ...live, VITE_FIREBASE_PROJECT_ID: 'demo-bag-showcase' },
    { ...live, VITE_OWNER_UID: 'practice-owner-uid' },
    { ...live, VITE_CATALOGUE_ORIGIN: 'https://catalogue.example.invalid' },
    { ...live, VITE_CATALOGUE_ORIGIN: 'http://loop-index-shop.web.app' },
  ];
  for (const env of mixed) expect(() => checkBuildSettings('production', env), JSON.stringify(env)).toThrow();
  expect(() => checkBuildSettings('emulator', live)).toThrow(/emulator mode/);
  expect(() => checkBuildSettings('rehearsal', live)).toThrow(/rehearsal/);
});

it('refuses mixed or unknown targets and live settings without the live target', () => {
  const base = { VITE_CATALOGUE_ORIGIN: 'https://catalogue.example.invalid' };
  expect(() => checkBuildSettings('production', { ...base, VITE_DATA_TARGET: 'prod' })).toThrow(/exactly/);
  expect(() => checkBuildSettings('production', { ...base, VITE_DATA_TARGET: '<DATA_TARGET>' })).toThrow(/exactly/);
  expect(() => checkBuildSettings('production', { ...base, VITE_FIREBASE_DATABASE_URL: live.VITE_FIREBASE_DATABASE_URL })).toThrow(/without VITE_DATA_TARGET=live/);
  expect(() => checkBuildSettings('emulator', { ...base, VITE_DATA_TARGET: 'emulator', VITE_FIREBASE_API_KEY: live.VITE_FIREBASE_API_KEY })).toThrow(/emulator build/);
  expect(checkBuildSettings('emulator', { ...envFile('.env'), ...envFile('.env.emulator') }).dataTarget).toBe('emulator');
  expect(checkBuildSettings('production', base).dataTarget).toBeNull();
});

it('resolves the live target at run time only when complete, and addresses its exact database URL', () => {
  expect(resolveDataTarget({ VITE_DATA_TARGET: 'live' }, 'loop-index-shop.web.app')).toBeNull();
  expect(resolveDataTarget({ ...live, VITE_OWNER_UID: '<OWNER_UID>' }, 'loop-index-shop.web.app')).toBeNull();
  const target = resolveDataTarget(live, '127.0.0.1');
  expect(target?.kind).toBe('live');
  if (target?.kind !== 'live') return;
  expect(databaseSdkUrl(target)).toBe(live.VITE_FIREBASE_DATABASE_URL);
  expect(databaseRestUrl(target, 'published')).toBe(`${live.VITE_FIREBASE_DATABASE_URL}/published.json`);
  expect(new URL(databaseRestUrl(target, 'bags', { auth: 't' })).searchParams.has('ns')).toBe(false);
});
