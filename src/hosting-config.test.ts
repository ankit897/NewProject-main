import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

interface HostingHeader { source: string; headers: { key: string; value: string }[] }
const hosting = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting as {
  target: string;
  public: string;
  predeploy?: unknown;
  postdeploy?: unknown;
  rewrites: { source: string; destination: string }[];
  headers: HostingHeader[];
};
const cacheControl = (source: string) =>
  hosting.headers.find(rule => rule.source === source)?.headers.find(header => header.key === 'Cache-Control')?.value;

it('names the classic Hosting target, serves the checked dist folder and binds no real site', () => {
  expect(hosting.target).toBe('catalogue');
  expect(hosting.public).toBe('dist');
  expect(hosting.rewrites).toEqual([{ source: '**', destination: '/index.html' }]);
  // No hook may rebuild or change dist/, and the kit binds no site: .firebaserc is the learner's step.
  expect(hosting.predeploy).toBeUndefined();
  expect(hosting.postdeploy).toBeUndefined();
  expect(existsSync('.firebaserc')).toBe(false);
});

it('serves the checked dist folder and sends direct Bag Links and the owner page to the app shell', () => {
  const destinations = new Map(hosting.rewrites.map(rewrite => [rewrite.source, rewrite.destination]));
  expect(['/bag/**', '/owner', '**'].some(source => destinations.get(source) === '/index.html')).toBe(true);
  for (const source of ['/bag/**', '/owner']) {
    expect(destinations.get(source) ?? destinations.get('**')).toBe('/index.html');
  }
});

it('never lets an HTML route be cached; only fingerprinted assets are long-lived', () => {
  for (const source of ['/', '/index.html', '/bag/**', '/owner']) expect(cacheControl(source), source).toBe('no-store');
  expect(cacheControl('/assets/**')).toBe('public, max-age=31536000, immutable');
  const longLived = hosting.headers.filter(rule => rule.headers.some(header => /max-age=[1-9]/.test(header.value)));
  expect(longLived.map(rule => rule.source)).toEqual(['/assets/**']);
});

it('ships no service worker registration, offline fallback or bundled catalogue', () => {
  const sources = ['src/main.tsx', 'src/App.tsx', 'src/public-views.tsx', 'src/public-reader.ts', 'index.html'];
  for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    expect(text, file).not.toMatch(/serviceWorker|caches\.|localStorage|indexedDB|sessionStorage/);
  }
});
