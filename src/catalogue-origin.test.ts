import { expect, it } from 'vitest';
import { parseCatalogueOrigin } from './catalogue-origin';

it('reads a configured HTTPS origin and preserves a non-default port', () => {
  expect(parseCatalogueOrigin('https://catalogue.example:8443/')).toBe('https://catalogue.example:8443');
});

it('refuses a missing origin, HTTP, credentials, paths, queries and fragments', () => {
  for (const input of [undefined, '', 'http://127.0.0.1:5173', 'https://user@shop.example',
    'https://shop.example/bag/1', 'https://shop.example/?from=bio', 'https://shop.example/#owner']) {
    expect(() => parseCatalogueOrigin(input)).toThrow('VITE_CATALOGUE_ORIGIN');
  }
});
