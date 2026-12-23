import { afterEach, beforeEach } from 'vitest';
import { provisionPracticeUsers, resetEmulators } from './harness';
import { closeTestSessions } from './sessions';

// `firebase emulators:exec` exports these for admin tools. The client database SDK would
// quietly honour FIREBASE_DATABASE_EMULATOR_HOST, which could hide a wrong app setting, so
// the suites remove both and rely on the app's own explicit loopback configuration.
delete process.env.FIREBASE_DATABASE_EMULATOR_HOST;
delete process.env.FIREBASE_AUTH_EMULATOR_HOST;

// Every test starts from an empty namespace with exactly the two practice accounts.
beforeEach(async () => {
  await resetEmulators();
  await provisionPracticeUsers();
});

afterEach(closeTestSessions);
