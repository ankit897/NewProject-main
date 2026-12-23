/**
 * The owner's Firebase session: one app, email/password Auth and the Realtime Database,
 * all connected to the resolved data target before any request can be made.
 *
 * - Sign-in is for a pre-provisioned account only. This module offers no sign-up, no
 *   shared password and no administrator credential; the database rules are what pin
 *   the owner's UID.
 * - `watchAccess` turns the signed-in user into one of three views. Only the configured
 *   owner UID opens the editor; any other account gets visitor access only. Sign-out and
 *   an ended session (a token that can no longer refresh) both report `signed-out`, so a
 *   caller can drop every private value.
 * - Nothing here is shared with public pages: the session lives in the lazily loaded
 *   owner chunk and is never passed to a public read.
 */
import { deleteApp, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase } from 'firebase/database';
import { databaseSdkUrl, type DataTarget } from '../data-target';
import { createOwnerRepository, type OwnerRepository, type OwnerRepositoryOptions } from './owner-repository';

/** What the signed-in user may see. */
export type OwnerAccess =
  | { readonly kind: 'signed-out' }
  /** Signed in, but not as the catalogue owner: visitor access only, no editor. */
  | { readonly kind: 'other-account' }
  | { readonly kind: 'owner'; readonly uid: string };

export type SignInResult = { readonly ok: true } | { readonly ok: false; readonly problem: string };

export interface OwnerSession {
  readonly repository: OwnerRepository;
  signIn(email: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  /** Calls `listener` once the sign-in state is known and again whenever the access changes. */
  watchAccess(listener: (access: OwnerAccess) => void): () => void;
  /** Disconnects and deletes the Firebase app. */
  close(): Promise<void>;
}

export interface OwnerSessionOptions extends OwnerRepositoryOptions {
  /** A stable name keeps the owner signed in across visits; tests open separate sessions. */
  readonly appName?: string;
}

export const ownerAppName = 'bag-showcase-owner';

export function accessFor(user: User | null, ownerUid: string): OwnerAccess {
  if (user === null) return { kind: 'signed-out' };
  return user.uid === ownerUid ? { kind: 'owner', uid: user.uid } : { kind: 'other-account' };
}

const checkCredentials = 'Check the email and password, then try again.';

function signInProblem(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
    case 'auth/missing-password':
      return checkCredentials;
    case 'auth/user-disabled':
      return 'This account can’t sign in. Ask the developer to check the owner account.';
    case 'auth/too-many-requests':
      return 'Too many tries. Wait a few minutes, then try again.';
    case 'auth/network-request-failed':
      return 'We can’t reach sign-in right now. Check the connection, then try again.';
    default:
      return 'Sign-in didn’t work. Try again.';
  }
}

/** Opens the owner's session against `target`. Every connection is set before first use. */
export function openOwnerSession(target: DataTarget, options: OwnerSessionOptions = {}): OwnerSession {
  const app = initializeApp(
    target.kind === 'live'
      ? {
        apiKey: target.apiKey,
        authDomain: target.authDomain,
        projectId: target.projectId,
        databaseURL: databaseSdkUrl(target),
        ...(target.appId ? { appId: target.appId } : {}),
      }
      : { apiKey: target.apiKey, projectId: target.projectId, databaseURL: databaseSdkUrl(target) },
    options.appName ?? ownerAppName,
  );

  // Email/password only, so no popup or redirect resolver is loaded. The SDK keeps the
  // session on this device until sign-out or until the account can no longer refresh.
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  const database = getDatabase(app);
  if (target.kind === 'emulator') {
    // The page shows its own local-emulator note; the SDK's fixed banner would cover controls.
    connectAuthEmulator(auth, target.authEmulatorUrl, { disableWarnings: true });
    // The SDK URL already names the loopback host and the rules-covered namespace; the
    // emulator call marks it as an emulator connection before the first operation.
    connectDatabaseEmulator(database, target.database.host, target.database.port);
  }

  const repository = createOwnerRepository(target, auth, database, options);

  return {
    repository,

    async signIn(email, password) {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return { ok: true };
      } catch (error) {
        return { ok: false, problem: signInProblem(error) };
      }
    },

    signOut: () => signOut(auth),

    watchAccess(listener) {
      let last: string | undefined;
      // ID-token changes include sign-in, sign-out, a switched account and a session that
      // ended because its token could not refresh. Plain token refreshes are deduplicated.
      return onIdTokenChanged(auth, user => {
        const access = accessFor(user, target.ownerUid);
        const key = access.kind === 'owner' ? `owner:${access.uid}` : access.kind;
        if (key === last) return;
        last = key;
        listener(access);
      });
    },

    close: () => deleteApp(app),
  };
}
