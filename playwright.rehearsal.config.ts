import { defineConfig } from '@playwright/test';

/**
 * Class 6, Part A as an automated check: a `--mode rehearsal` production build, served by
 * `vite preview` on the rehearsal origin, against emulators started from `lesson/seed`.
 * Run it with `npm run test:rehearsal`. The build goes to `dist-rehearsal/` so the release
 * shell in `dist/` is left alone; the lesson's manual steps use `dist/` itself.
 */
export default defineConfig({
  testDir: './tests/rehearsal',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: {
    command: 'npm run build -- --mode rehearsal --outDir dist-rehearsal --emptyOutDir && npx vite preview --mode rehearsal --outDir dist-rehearsal --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
