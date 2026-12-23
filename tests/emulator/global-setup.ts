import { assertRulesAreLive } from './harness';

/** Runs once before any emulator test: the rules must be live in the namespace the app uses. */
export default async function setup(): Promise<void> {
  await assertRulesAreLive();
}
