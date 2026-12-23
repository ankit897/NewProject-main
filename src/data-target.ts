/**
 * Which data service a page may use. Only an exact, recognised setting connects anything:
 * a missing, placeholder or unknown `VITE_DATA_TARGET` resolves to `null`, and the owner
 * area then stays “not connected” without loading Firebase or making a request.
 *
 * Class 3 recognises one target, the local emulators. Its addresses are fixed loopback
 * constants, not settings, so this target cannot be pointed at a live account by an
 * environment file. Class 6 adds the live target; until then nothing here can reach one.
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

/** Every target this build can use. Class 6 widens this with the live target. */
export type DataTarget = EmulatorTarget;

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
  return null;
}

/** The Realtime Database root for the Firebase SDK, with the rules-covered namespace. */
export function databaseSdkUrl(target: DataTarget): string {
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
  const { host, port, namespace } = target.database;
  const url = new URL(`/${segments.join('/')}.json`, `http://${host}:${port}`);
  url.searchParams.set('ns', namespace);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.href;
}
