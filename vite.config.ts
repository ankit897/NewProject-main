import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { parseCatalogueOrigin } from './src/catalogue-origin';
import { parseInstagramUsername } from './src/shop-config';

const root = fileURLToPath(new URL('.', import.meta.url));

// Local practice modules, chosen by name only. A build never reads this list.
const practiceInputs = {
  photos: 'practice/inputs.ts',
  extremes: 'practice/stress-inputs.ts',
} as const;

function practiceModule(): string {
  const name = process.env.PRACTICE_INPUTS ?? 'photos';
  if (!Object.hasOwn(practiceInputs, name)) {
    throw new Error(`Set PRACTICE_INPUTS to one of: ${Object.keys(practiceInputs).join(', ')}.`);
  }
  return practiceInputs[name as keyof typeof practiceInputs];
}

export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, root, 'VITE_');
  const origin = parseCatalogueOrigin(env.VITE_CATALOGUE_ORIGIN);
  const instagramUsername = parseInstagramUsername(env.VITE_INSTAGRAM_USERNAME);
  // Select the module before bundling. Even a build with --mode development gets no fixtures.
  const inputs = command === 'serve' && !isPreview ? practiceModule() : 'src/no-inputs.ts';
  return {
    plugins: [react()],
    resolve: { alias: { '#shell-inputs': resolve(root, inputs) } },
    define: {
      'import.meta.env.VITE_CATALOGUE_ORIGIN': JSON.stringify(origin),
      'import.meta.env.VITE_INSTAGRAM_USERNAME': JSON.stringify(instagramUsername),
    },
    publicDir: false,
    // One cache per practice module, so two local servers can run side by side.
    cacheDir: `node_modules/.vite/${inputs.replace(/\W+/g, '-')}`,
    server: {
      host: '127.0.0.1', port: 5173, strictPort: true,
      watch: { ignored: ['**/.local-tools/**', '**/test-results/**'] },
    },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  };
});
