/**
 * Checks a build's settings before Vite bundles anything (Class 6, task 8.4), so a missing,
 * placeholder or mixed target fails the build instead of reaching a page that could make
 * a request. `vite.config.ts` calls this for every command.
 *
 * | Mode / target              | Allowed                                                                 |
 * | -------------------------- | ----------------------------------------------------------------------- |
 * | `--mode rehearsal`         | exactly `VITE_DATA_TARGET=emulator`, project `demo-bag-showcase` and     |
 * |                            | `VITE_CATALOGUE_ORIGIN=http://127.0.0.1:4173`; no live setting at all    |
 * | `VITE_DATA_TARGET=live`    | a complete, well-formed live set and a bare HTTPS origin; never in the   |
 * |                            | `rehearsal` or `emulator` mode                                           |
 * | `VITE_DATA_TARGET=emulator`| no live setting; project, if given, `demo-bag-showcase`                  |
 * | no target                  | no live setting: the inert, not-connected shell                          |
 *
 * Nothing here contacts a service; it only reads the values Vite loaded.
 */
import { parseCatalogueOrigin, rehearsalCatalogueOrigin } from './catalogue-origin';
import { checkLiveSettings, emulatorTarget, emulatorTargetSetting, liveSettingNames, liveTargetSetting } from './data-target';
import { parseInstagramUsername } from './shop-config';

export interface BuildSettings {
  readonly catalogueOrigin: string;
  readonly instagramUsername: string;
  readonly dataTarget: 'emulator' | 'live' | null;
}

export const rehearsalMode = 'rehearsal';

function fail(problems: readonly string[]): never {
  throw new Error(`These build settings are refused, so nothing was built:\n- ${problems.join('\n- ')}`);
}

export function checkBuildSettings(mode: string, env: Readonly<Record<string, string | undefined>>): BuildSettings {
  const target = env.VITE_DATA_TARGET;
  const liveSet = liveSettingNames.filter(name => env[name] !== undefined && env[name] !== '');
  const instagramUsername = parseInstagramUsername(env.VITE_INSTAGRAM_USERNAME);

  if (mode === rehearsalMode) {
    const problems: string[] = [];
    if (target !== emulatorTargetSetting) problems.push('A rehearsal build needs VITE_DATA_TARGET=emulator.');
    if (env.VITE_FIREBASE_PROJECT_ID !== emulatorTarget.projectId) problems.push(`A rehearsal build needs VITE_FIREBASE_PROJECT_ID=${emulatorTarget.projectId}.`);
    const extra = liveSet.filter(name => name !== 'VITE_FIREBASE_PROJECT_ID');
    if (extra.length > 0) problems.push(`A rehearsal build cannot carry live settings: remove ${extra.join(', ')}.`);
    if (env.VITE_CATALOGUE_ORIGIN !== rehearsalCatalogueOrigin) problems.push(`A rehearsal build needs VITE_CATALOGUE_ORIGIN=${rehearsalCatalogueOrigin}.`);
    if (problems.length > 0) fail(problems);
    return { catalogueOrigin: rehearsalCatalogueOrigin, instagramUsername, dataTarget: 'emulator' };
  }

  const catalogueOrigin = parseCatalogueOrigin(env.VITE_CATALOGUE_ORIGIN);

  if (target === liveTargetSetting) {
    const problems: string[] = [];
    if (mode === emulatorTargetSetting) problems.push('The emulator mode cannot build the live target.');
    const live = checkLiveSettings(env);
    if ('problems' in live) problems.push(...live.problems);
    if (/\.invalid$|^https:\/\/(?:127\.|localhost)/.test(catalogueOrigin)) {
      problems.push('VITE_CATALOGUE_ORIGIN must be the confirmed https://<SITE_ID>.web.app origin, not a placeholder or loopback address.');
    }
    if (problems.length > 0) fail(problems);
    return { catalogueOrigin, instagramUsername, dataTarget: 'live' };
  }

  if (target === emulatorTargetSetting) {
    const extra = liveSet.filter(name => !(name === 'VITE_FIREBASE_PROJECT_ID' && env[name] === emulatorTarget.projectId));
    if (extra.length > 0) fail([`An emulator build cannot carry live settings: remove ${extra.join(', ')}.`]);
    return { catalogueOrigin, instagramUsername, dataTarget: 'emulator' };
  }

  if (target !== undefined && target !== '') {
    fail([`VITE_DATA_TARGET is “${target}”. Use exactly “emulator” or “live”, or leave it unset for the not-connected shell.`]);
  }
  if (liveSet.length > 0) fail([`Live settings without VITE_DATA_TARGET=live: remove ${liveSet.join(', ')} or set the target.`]);
  return { catalogueOrigin, instagramUsername, dataTarget: null };
}
