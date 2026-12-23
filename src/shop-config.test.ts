import { expect, it } from 'vitest';
import { displayHandle, instagramProfileUrl, parseInstagramUsername, placeholderInstagramUsername } from './shop-config';
it('uses the placeholder until a username is configured', () => {
  expect(parseInstagramUsername(undefined)).toBe(placeholderInstagramUsername);
  expect(parseInstagramUsername('')).toBe(placeholderInstagramUsername);
  expect(displayHandle(placeholderInstagramUsername)).toBe('@yourbagshop');
});
it('builds the ordinary HTTPS profile address from a validated username', () => {
  expect(parseInstagramUsername('@loop.index_')).toBe('loop.index_');
  expect(instagramProfileUrl('loop.index_')).toBe('https://www.instagram.com/loop.index_/');
});
it('refuses URLs, paths, spaces and malformed usernames', () => {
  for (const value of ['https://instagram.com/x', 'shop/dm', 'two words', '.lead', 'trail.', 'a..b', 'x'.repeat(31), 'shop?x=1']) {
    expect(() => parseInstagramUsername(value)).toThrow('VITE_INSTAGRAM_USERNAME');
  }
});
