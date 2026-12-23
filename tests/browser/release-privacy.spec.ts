import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { containsPriceAmount } from '../../src/listing-record';

/**
 * Class 5, task 6.6: the built files. The release is a generic shop shell with no bag
 * content, per-bag metadata, price field, commerce function, service worker or offline copy.
 */
function builtFiles(): { name: string; text: string }[] {
  return readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => ({ name: join(entry.parentPath, entry.name), text: readFileSync(join(entry.parentPath, entry.name), 'utf8') }));
}

test('the built shell has shop-only metadata and no per-bag head content', () => {
  const html = readFileSync(join('dist', 'index.html'), 'utf8');
  expect(html).toContain('<title>Loop Index · The Bag Issue</title>');
  expect(html).not.toMatch(/og:|twitter:|application\/ld\+json|itemprop|rel="(?:manifest|preload)"[^>]*image|sitemap/i);
  expect(containsPriceAmount(html.replace(/<[^>]+>/g, ' '))).toBe(false);
});

test('the built files carry no price field, commerce function, service worker or offline fallback', () => {
  const files = builtFiles();
  expect(files.map(file => file.name).filter(name => /sw\.js|service-worker|workbox|manifest\.webmanifest|sitemap/i.test(name))).toEqual([]);
  for (const { name, text } of files) {
    expect(text, `${name}: price field`).not.toMatch(/["']price["']\s*:|name\s*[:=]\s*["']price|\bprice\s*:\s*\d/i);
    expect(text, `${name}: commerce`).not.toMatch(/add to cart|checkout|stripe|paypal|razorpay|paymentrequest|\bbuy now\b/i);
    expect(text, `${name}: service worker`).not.toMatch(/serviceWorker\.register|caches\.open|localStorage\.setItem\(["']catalogue/i);
    expect(text, `${name}: MCP lesson`).not.toMatch(/bag-sample:\/\/|modelcontextprotocol|lesson\//);
  }
});
