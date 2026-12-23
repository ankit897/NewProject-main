import { defineConfig } from '@playwright/test';
import { writeTallGeometryFixture } from './tests/fixtures/geometry-fixture';
import { extremesOrigin, longCatalogueOrigin, practiceOrigin, releaseOrigin } from './tests/browser/fixtures';

// The extreme-ratio fixture is generated, so it exists before any server resolves the import.
writeTallGeometryFixture();

const port = (origin: string) => new URL(origin).port;

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: practiceOrigin,
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
    // Headless Chrome otherwise leaves a Copy link write waiting on a permission prompt that
    // never resolves. Tests that need a refused clipboard replace the API themselves.
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  // Isolated test servers. The learner's own dev server on 5173 is left alone.
  webServer: [
    {
      command: `npm run dev -- --port ${port(practiceOrigin)}`,
      url: practiceOrigin,
      env: { VITE_CATALOGUE_ORIGIN: 'https://class-test.example.invalid', VITE_INSTAGRAM_USERNAME: 'yourbagshop' },
      reuseExistingServer: false,
    },
    {
      command: `npm run dev -- --port ${port(extremesOrigin)}`,
      url: extremesOrigin,
      env: { VITE_CATALOGUE_ORIGIN: longCatalogueOrigin, VITE_INSTAGRAM_USERNAME: 'yourbagshop', PRACTICE_INPUTS: 'extremes' },
      reuseExistingServer: false,
    },
    {
      command: `npm run preview -- --port ${port(releaseOrigin)}`,
      url: releaseOrigin,
      reuseExistingServer: false,
    },
  ],
});
