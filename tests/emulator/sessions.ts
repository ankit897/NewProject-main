import { getApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import { openOwnerSession, type OwnerSession, type OwnerSessionOptions } from '../../src/owner/owner-session';
import { target, type PracticeUser } from './harness';

/**
 * The app's own owner sessions, opened against the emulator target exactly as the owner
 * page opens them. Each gets its own Firebase app, so two clients in one test cannot share
 * a sign-in. `closeTestSessions` runs after every test.
 */
export interface TestSession {
  readonly session: OwnerSession;
  /** The same SDK instances the session uses, for simulating a dropped connection. */
  readonly auth: Auth;
  readonly database: Database;
}

const open = new Set<OwnerSession>();
let opened = 0;

export function openTestSession(options: Omit<OwnerSessionOptions, 'appName'> = {}): TestSession {
  const appName = `owner-test-${++opened}`;
  const session = openOwnerSession(target, { ...options, appName });
  open.add(session);
  const app = getApp(appName);
  return { session, auth: getAuth(app), database: getDatabase(app) };
}

/** Opens a session and signs in through the app's own sign-in path. */
export async function signedInSession(
  user: PracticeUser,
  options: Omit<OwnerSessionOptions, 'appName'> = {},
): Promise<TestSession> {
  const opened = openTestSession(options);
  const result = await opened.session.signIn(user.email, user.password);
  if (!result.ok) throw new Error(`The app could not sign in ${user.email}: ${result.problem}`);
  return opened;
}

export async function closeTestSessions(): Promise<void> {
  const closing = [...open].map(session => session.close());
  open.clear();
  await Promise.all(closing);
}
