import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * The emulator-backed suites. Run them with `npm run test:emulator`, which starts the
 * loopback Auth and Database emulators, runs this config and stops them again. The files
 * share one emulator, so they run one at a time and every test starts from a reset.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    include: ['tests/emulator/**/*.test.{ts,tsx}'],
    environment: 'node',
    globalSetup: ['./tests/emulator/global-setup.ts'],
    setupFiles: ['./tests/emulator/setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    watch: false,
  },
});
