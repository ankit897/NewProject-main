import { defineConfig } from '@playwright/test';
import { writePhonePhotoFixtures } from './tests/fixtures/phone-photo-fixtures';

/**
 * Browser checks that need the local Auth and Database emulators. Run them with
 * `npm run test:emulator`, which starts the emulators first; nothing here can reach a
 * live project. The dev server runs in `emulator` mode on its own port.
 */
writePhonePhotoFixtures();

export const emulatorPageOrigin = 'http://127.0.0.1:5176';

export default defineConfig({
  testDir: './tests/browser-emulator',
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: emulatorPageOrigin,
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
    // See playwright.config.ts: tests that need a refused clipboard replace the API themselves.
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: [
    {
      command: 'npx vite --mode emulator --port 5176',
      url: emulatorPageOrigin,
      env: { VITE_CATALOGUE_ORIGIN: 'https://class-test.example.invalid', VITE_INSTAGRAM_USERNAME: 'yourbagshop' },
      reuseExistingServer: false,
    },
  ],
});
