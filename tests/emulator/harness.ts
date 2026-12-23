/**
 * Shared harness for the emulator-backed suites (`npm run test:emulator`). Class 3's owner
 * repository tests use it now; the direct rules tests reuse it.
 *
 * Every database URL here names the one namespace that carries `database.rules.json`,
 * read from `firebase.local.json` rather than from the app, so a wrong app setting cannot
 * also make its own check pass. Any other namespace on the emulator, including a request
 * without `?ns=`, has open rules and would pass falsely.
 *
 * Emulator admin access (`Authorization: Bearer owner`) appears only in the helpers marked
 * SETUP. Tests perform the operations under test as signed-in or signed-out clients, so
 * the rules apply. Nothing here can reach a live project: every address is loopback.
 */
import { readFileSync } from 'node:fs';
import { emulatorTarget } from '../../src/data-target';

import type { PhotoRecord } from '../../src/listing-record';

interface EmulatorConfig {
  readonly database: readonly { readonly instance: string; readonly rules: string }[];
  readonly emulators: {
    readonly auth: { readonly host: string; readonly port: number };
    readonly database: { readonly host: string; readonly port: number };
  };
}

const emulatorConfig = JSON.parse(readFileSync('firebase.local.json', 'utf8')) as EmulatorConfig;

/** The demo project the emulators run for. Never a live project. */
export const projectId = 'demo-bag-showcase';
/** The only namespace with the reviewed rules. */
export const coveredNamespace = emulatorConfig.database[0]!.instance;
const authOrigin = `http://${emulatorConfig.emulators.auth.host}:${emulatorConfig.emulators.auth.port}`;
const databaseOrigin = `http://${emulatorConfig.emulators.database.host}:${emulatorConfig.emulators.database.port}`;

/** The app's emulator target, which the suites drive. `assertRulesAreLive` checks it against the config. */
export const target = emulatorTarget;

// ------------------------------------------------------------------ practice identities

/** A practice identity that exists only in the local Auth emulator. The addresses are reserved, never real. */
export interface PracticeUser {
  readonly uid: string;
  readonly email: string;
  readonly password: string;
}

/** The owner pinned in `database.rules.json`. */
export const practiceOwner: PracticeUser = {
  uid: 'practice-owner-uid',
  email: 'owner@practice.invalid',
  password: 'practice-owner-only',
};

/** A signed-in account that is not the owner: visitor access only. */
export const otherUser: PracticeUser = {
  uid: 'practice-other-uid',
  email: 'other@practice.invalid',
  password: 'practice-other-only',
};

/**
 * A prepared display JPEG small enough for a test: canonical base64 that starts with the
 * JPEG start-of-image bytes. The tag byte tells one practice photo from another.
 */
export function preparedPhoto(tag: number, width = 1200, height = 900): PhotoRecord {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, tag & 0xff]);
  return { jpegBase64: bytes.toString('base64'), width, height };
}

// ------------------------------------------------------------------ REST, as ordinary clients

/** A REST address in the covered namespace. Pass an ID token to read or write as that user. */
export function databaseUrl(path: string, idToken?: string, query: Readonly<Record<string, string>> = {}): string {
  const url = new URL(`/${path}.json`, databaseOrigin);
  url.searchParams.set('ns', coveredNamespace);
  if (idToken !== undefined) url.searchParams.set('auth', idToken);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.href;
}

export interface RestResult {
  readonly status: number;
  readonly body: unknown;
}

async function asResult(response: Response): Promise<RestResult> {
  const text = await response.text();
  return { status: response.status, body: text === '' ? null : JSON.parse(text) as unknown };
}

/** One REST request in the covered namespace, signed out unless an ID token is given. */
export async function restRequest(
  method: 'GET' | 'PUT' | 'PATCH' | 'POST' | 'DELETE',
  path: string,
  options: { readonly idToken?: string; readonly body?: unknown; readonly query?: Readonly<Record<string, string>> } = {},
): Promise<RestResult> {
  const response = await fetch(databaseUrl(path, options.idToken, options.query), {
    method,
    cache: 'no-store',
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body), headers: { 'Content-Type': 'application/json' } }),
  });
  return asResult(response);
}

export const restGet = (path: string, idToken?: string): Promise<RestResult> => restRequest('GET', path, { idToken });

/** Signs in over the Auth emulator's REST API, independently of the app, and returns an ID token. */
export async function signInRest(user: PracticeUser): Promise<string> {
  const url = new URL('/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword', authOrigin);
  url.searchParams.set('key', target.apiKey);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: user.password, returnSecureToken: true }),
  });
  const body = await response.json() as { idToken?: string; localId?: string };
  if (!response.ok || body.idToken === undefined || body.localId !== user.uid) {
    throw new Error(`Practice sign-in for ${user.email} failed with HTTP ${response.status}.`);
  }
  return body.idToken;
}

// ------------------------------------------------------------------ SETUP: emulator admin access

const adminHeaders = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

async function expectAdminOk(response: Response, action: string): Promise<void> {
  if (!response.ok) throw new Error(`${action} failed with HTTP ${response.status}: ${await response.text()}`);
}

/** SETUP. Removes every Auth account and every value in the covered namespace. */
export async function resetEmulators(): Promise<void> {
  await expectAdminOk(
    await fetch(new URL(`/emulator/v1/projects/${projectId}/accounts`, authOrigin), { method: 'DELETE' }),
    'Clearing the Auth emulator',
  );
  await expectAdminOk(
    await fetch(new URL(`/.json?ns=${encodeURIComponent(coveredNamespace)}`, databaseOrigin), {
      method: 'DELETE',
      headers: adminHeaders,
    }),
    'Clearing the database namespace',
  );
}

async function createAccount(user: PracticeUser): Promise<void> {
  await expectAdminOk(
    await fetch(new URL(`/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`, authOrigin), {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ localId: user.uid, email: user.email, password: user.password }),
    }),
    `Creating ${user.email}`,
  );
}

/** SETUP. Creates the pinned practice owner and the other, non-owner account. */
export async function provisionPracticeUsers(): Promise<void> {
  await createAccount(practiceOwner);
  await createAccount(otherUser);
}

/**
 * SETUP. Disables an account, so its session ends the next time its token refreshes —
 * the server side of an expired or revoked owner session.
 */
export async function endSession(user: PracticeUser): Promise<void> {
  await expectAdminOk(
    await fetch(new URL(`/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`, authOrigin), {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ localId: user.uid, disableUser: true }),
    }),
    `Disabling ${user.email}`,
  );
}

// ------------------------------------------------------------------ guards

/**
 * Fails fast unless the emulators are running with the reviewed rules in the namespace the
 * app uses. A signed-out read of the root and of `/bags` must both be refused; an open
 * namespace would accept them.
 */
export async function assertRulesAreLive(): Promise<void> {
  const { auth, database } = emulatorConfig.emulators;
  const expected = { auth: target.authEmulatorUrl, host: target.database.host, port: target.database.port };
  const configured = { auth: authOrigin, host: database.host, port: database.port };
  if (JSON.stringify(expected) !== JSON.stringify(configured) || auth.host !== '127.0.0.1') {
    throw new Error(`firebase.local.json (${JSON.stringify(configured)}) and the app's emulator target (${JSON.stringify(expected)}) disagree.`);
  }
  if (target.database.namespace !== coveredNamespace) {
    throw new Error(`The app uses namespace ${target.database.namespace}, but the rules load into ${coveredNamespace}.`);
  }
  if (!readFileSync(emulatorConfig.database[0]!.rules, 'utf8').includes(`auth.uid === '${practiceOwner.uid}'`)) {
    throw new Error(`database.rules.json does not pin the practice owner ${practiceOwner.uid}.`);
  }

  for (const path of ['', 'bags']) {
    let result: RestResult;
    try {
      result = await restGet(path);
    } catch (error) {
      throw new Error(`The Database emulator is not answering at ${databaseOrigin}. Run the suite with \`npm run test:emulator\`.`, { cause: error });
    }
    if (result.status !== 401) {
      throw new Error(`A signed-out read of /${path} in ${coveredNamespace} returned HTTP ${result.status}; the rules are not live.`);
    }
  }

  try {
    await expectAdminOk(await fetch(authOrigin), 'Reaching the Auth emulator');
  } catch (error) {
    throw new Error(`The Auth emulator is not answering at ${authOrigin}. Run the suite with \`npm run test:emulator\`.`, { cause: error });
  }
}

/** SETUP. Re-enables an account that `endSession` disabled, so the owner can sign in again. */
export async function resumeAccount(user: PracticeUser): Promise<void> {
  await expectAdminOk(
    await fetch(new URL(`/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`, authOrigin), {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ localId: user.uid, disableUser: false }),
    }),
    `Re-enabling ${user.email}`,
  );
}
