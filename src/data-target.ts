/**
 * Which data service a page may use. Only an exact, recognised setting connects anything:
 * a missing, placeholder or unknown `VITE_DATA_TARGET` resolves to `null`, and the owner
 * area then stays “not connected” without loading Firebase or making a request.
 *
 * The emulator target's addresses are fixed loopback constants, not settings, so it cannot
 * be pointed at a live account by an environment file. Class 6 adds the live target, which
 * needs `VITE_DATA_TARGET=live` plus a complete, well-formed set of the confirmed project's
 * public web-app settings; anything missing, malformed or still a placeholder resolves to
 * `null`. `src/build-settings.ts` refuses the same settings at build time, before any page
 * can make a request.
 *
 * This module stays in the main bundle and imports no Firebase code.
 */

/** A Firebase project served by the local emulators on this machine. */
export interface EmulatorTarget {
  readonly kind: 'emulator';
  readonly projectId: string;
  /** The Auth emulator needs a non-empty key. It accepts any value; this one is not a credential. */
  readonly apiKey: string;
  /** The owner UID pinned in the database rules. The editor opens only for this UID. */
  readonly ownerUid: string;
  readonly authEmulatorUrl: string;
  readonly database: {
    readonly host: string;
    readonly port: number;
    /**
     * The rules load into this namespace only. Every other namespace on the emulator,
     * including a request without `?ns=`, has open rules, so each URL names it explicitly.
     */
    readonly namespace: string;
  };
}

/** The local Auth and Realtime Database emulators for the demo project in `firebase.local.json`. */
export const emulatorTarget: EmulatorTarget = Object.freeze({
  kind: 'emulator',
  projectId: 'demo-bag-showcase',
  apiKey: 'demo-bag-showcase-emulator-only',
  ownerUid: 'practice-owner-uid',
  authEmulatorUrl: 'http://127.0.0.1:9099',
  database: Object.freeze({ host: '127.0.0.1', port: 9000, namespace: 'demo-bag-showcase-default-rtdb' }),
});

/**
 * The confirmed Firebase project (Class 6, Part B4). Every value is a public web-app setting
 * copied from the owner's console; none is a password, token or private key.
 */
export interface LiveTarget {
  readonly kind: 'live';
  readonly projectId: string;
  readonly apiKey: string;
  readonly authDomain: string;
  readonly appId?: string;
  /** The verified owner UID pinned in the published rules. */
  readonly ownerUid: string;
  /** The exact database URL, such as `https://<instance>.firebaseio.com`, with no path. */
  readonly databaseUrl: string;
}

/** Every target a build can use. */
export type DataTarget = EmulatorTarget | LiveTarget;

/** The only setting that selects the confirmed live project. */
export const liveTargetSetting = 'live';

/** The live settings, by environment name. `VITE_FIREBASE_APP_ID` is optional. */
export const liveSettingNames = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_DATABASE_URL',
  'VITE_OWNER_UID',
] as const;

const liveChecks: Record<(typeof liveSettingNames)[number], { pattern: RegExp; optional?: boolean; hint: string }> = {
  VITE_FIREBASE_API_KEY: { pattern: /^[A-Za-z0-9_-]{30,60}$/, hint: 'the web app’s API key from Project settings → General' },
  VITE_FIREBASE_AUTH_DOMAIN: { pattern: /^[a-z0-9-]+\.(?:firebaseapp\.com|web\.app)$/, hint: '<PROJECT_ID>.firebaseapp.com' },
  VITE_FIREBASE_PROJECT_ID: { pattern: /^(?!demo-)[a-z][a-z0-9-]{4,28}[a-z0-9]$/, hint: 'the literal project ID, not a demo- project' },
  VITE_FIREBASE_APP_ID: { pattern: /^1:\d+:web:[0-9a-f]+$/, optional: true, hint: 'the registered web app’s ID' },
  VITE_FIREBASE_DATABASE_URL: {
    pattern: /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:firebaseio\.com|firebasedatabase\.app)$/,
    hint: 'the exact https://<instance>.firebaseio.com or …firebasedatabase.app URL',
  },
  VITE_OWNER_UID: { pattern: /^(?!practice-)[A-Za-z0-9]{20,128}$/, hint: 'the verified owner UID from Authentication → Users' },
};

/**
 * Checks the live settings and lists every problem. A value that is missing, still a
 * placeholder such as `<PROJECT_ID>`, or not in the expected shape is a problem.
 */
export function checkLiveSettings(env: Readonly<Record<string, unknown>>): { target: LiveTarget } | { problems: string[] } {
  const problems: string[] = [];
  const value = (name: (typeof liveSettingNames)[number]): string | undefined => {
    const raw = env[name];
    const check = liveChecks[name];
    if (raw === undefined || raw === '') {
      if (!check.optional) problems.push(`${name} is missing: set ${check.hint}.`);
      return undefined;
    }
    if (typeof raw !== 'string' || !check.pattern.test(raw)) {
      problems.push(`${name} is not ${check.hint}${typeof raw === 'string' && /[<>]/.test(raw) ? ' (it still holds a placeholder)' : ''}.`);
      return undefined;
    }
    return raw;
  };
  const apiKey = value('VITE_FIREBASE_API_KEY');
  const authDomain = value('VITE_FIREBASE_AUTH_DOMAIN');
  const projectId = value('VITE_FIREBASE_PROJECT_ID');
  const appId = value('VITE_FIREBASE_APP_ID');
  const databaseUrl = value('VITE_FIREBASE_DATABASE_URL');
  const ownerUid = value('VITE_OWNER_UID');
  if (problems.length > 0 || !apiKey || !authDomain || !projectId || !databaseUrl || !ownerUid) return { problems };
  return { target: Object.freeze({ kind: 'live', projectId, apiKey, authDomain, ...(appId ? { appId } : {}), ownerUid, databaseUrl }) };
}

/** The only setting that selects the emulators. Matching is exact: no trimming or case folding. */
export const emulatorTargetSetting = 'emulator';

/** The emulator target is honoured only on a page served from this machine. */
const loopbackHostnames: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Resolves the page's data target from Vite's environment, or `null` for “not connected”.
 * An emulator build opened from any other host also resolves to `null`, so a copied
 * practice build never probes a visitor's own machine.
 */
export function resolveDataTarget(env: Readonly<Record<string, unknown>>, pageHostname: string): DataTarget | null {
  if (env.VITE_DATA_TARGET === emulatorTargetSetting && loopbackHostnames.has(pageHostname)) return emulatorTarget;
  if (env.VITE_DATA_TARGET === liveTargetSetting) {
    const live = checkLiveSettings(env);
    return 'target' in live ? live.target : null;
  }
  return null;
}

/** The Realtime Database root for the Firebase SDK: the emulator's covered namespace, or the exact live URL. */
export function databaseSdkUrl(target: DataTarget): string {
  if (target.kind === 'live') return target.databaseUrl;
  const { host, port, namespace } = target.database;
  return `http://${host}:${port}?ns=${encodeURIComponent(namespace)}`;
}

/** Path segments are plain keys such as `bags` or a listing UUID: no dots, slashes or escapes. */
const pathSegment = /^[A-Za-z0-9_-]+$/;

/**
 * A REST address for one database path in the rules-covered namespace. `query` adds
 * parameters such as `auth` for an owner read; a public read passes none.
 */
export function databaseRestUrl(target: DataTarget, path: string, query: Readonly<Record<string, string>> = {}): string {
  const segments = path === '' ? [] : path.split('/');
  if (!segments.every(segment => pathSegment.test(segment))) {
    throw new Error(`Not a catalogue path: “${path}”.`);
  }
  if (Object.hasOwn(query, 'ns')) throw new Error('The namespace comes from the data target, not from a caller.');
  let url: URL;
  if (target.kind === 'live') {
    url = new URL(`/${segments.join('/')}.json`, target.databaseUrl);
  } else {
    const { host, port, namespace } = target.database;
    url = new URL(`/${segments.join('/')}.json`, `http://${host}:${port}`);
    url.searchParams.set('ns', namespace);
  }
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.href;
}
