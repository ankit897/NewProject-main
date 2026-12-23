import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { databaseRestUrl, databaseSdkUrl, emulatorTarget, resolveDataTarget } from './data-target';

it('connects only the exact emulator setting, and only on a loopback page', () => {
  for (const hostname of ['127.0.0.1', 'localhost', '[::1]']) {
    expect(resolveDataTarget({ VITE_DATA_TARGET: 'emulator' }, hostname)).toBe(emulatorTarget);
  }
  // A copied practice build opened elsewhere must not probe the visitor's own machine.
  for (const hostname of ['catalogue.example.invalid', 'loop-index.web.app', '127.0.0.1.example.invalid']) {
    expect(resolveDataTarget({ VITE_DATA_TARGET: 'emulator' }, hostname), hostname).toBeNull();
  }
});

it('fails closed for a missing, placeholder or unknown target', () => {
  const unrecognised: unknown[] = [
    undefined, '', ' ', 'emulator ', ' emulator', 'Emulator', 'EMULATOR', 'emulators', '<DATA_TARGET>',
    '${VITE_DATA_TARGET}', 'live', 'production', 'prod', 'true', true, 1, null,
  ];
  for (const value of unrecognised) {
    expect(resolveDataTarget({ VITE_DATA_TARGET: value }, '127.0.0.1'), String(value)).toBeNull();
  }
  expect(resolveDataTarget({}, '127.0.0.1')).toBeNull();
});

it('points the emulator target at the loopback emulators and the rules-covered namespace', () => {
  const config = JSON.parse(readFileSync('firebase.local.json', 'utf8')) as {
    database: { instance: string; rules: string }[];
    emulators: { auth: { host: string; port: number }; database: { host: string; port: number } };
  };
  expect(emulatorTarget.projectId).toBe('demo-bag-showcase');
  expect(emulatorTarget.authEmulatorUrl).toBe(`http://${config.emulators.auth.host}:${config.emulators.auth.port}`);
  expect(emulatorTarget.database).toEqual({
    host: config.emulators.database.host,
    port: config.emulators.database.port,
    namespace: config.database[0]!.instance,
  });
  expect(new URL(emulatorTarget.authEmulatorUrl).hostname).toBe('127.0.0.1');
  expect(emulatorTarget.database.host).toBe('127.0.0.1');
  // The editor's UID gate and the rules name the same practice owner.
  expect(readFileSync(config.database[0]!.rules, 'utf8')).toContain(`auth.uid === '${emulatorTarget.ownerUid}'`);

  expect(databaseSdkUrl(emulatorTarget)).toBe('http://127.0.0.1:9000?ns=demo-bag-showcase-default-rtdb');
});

it('builds REST addresses that always name the covered namespace', () => {
  expect(databaseRestUrl(emulatorTarget, 'published')).toBe('http://127.0.0.1:9000/published.json?ns=demo-bag-showcase-default-rtdb');
  expect(databaseRestUrl(emulatorTarget, '')).toBe('http://127.0.0.1:9000/.json?ns=demo-bag-showcase-default-rtdb');
  const owner = new URL(databaseRestUrl(emulatorTarget, 'bags/42cc92d1-7607-46bc-84ae-10eaeaa5afe8', { auth: 'a.b+c/d' }));
  expect(owner.pathname).toBe('/bags/42cc92d1-7607-46bc-84ae-10eaeaa5afe8.json');
  expect(owner.searchParams.get('ns')).toBe('demo-bag-showcase-default-rtdb');
  expect(owner.searchParams.get('auth')).toBe('a.b+c/d');

  for (const path of ['../bags', 'bags/../photos', 'bags/', '/bags', 'bags.json', 'bags?ns=open', 'bags#x', 'bags/%2e%2e']) {
    expect(() => databaseRestUrl(emulatorTarget, path), path).toThrow();
  }
  expect(() => databaseRestUrl(emulatorTarget, 'bags', { ns: 'demo-bag-showcase' })).toThrow();
});
