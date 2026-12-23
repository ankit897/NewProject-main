import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}', 'lesson/*.test.ts'],
    // Emulator-backed tests need running emulators; `npm run test:emulator` runs them.
    exclude: [...configDefaults.exclude, 'tests/emulator/**'],
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    watch: false,
  },
});
