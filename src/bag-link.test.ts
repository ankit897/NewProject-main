import { expect, it } from 'vitest';
import { bagPath, formatBagLink, isListingId, newListingId, parseBagLink, parseBagPath } from './bag-link';

const origin = 'https://catalogue.example.invalid';
const id = '42cc92d1-7607-46bc-84ae-10eaeaa5afe8';

it('issues a fresh lowercase UUID for each new listing', () => {
  const ids = Array.from({ length: 50 }, newListingId);
  for (const issued of ids) {
    expect(isListingId(issued)).toBe(true);
    expect(issued).toBe(issued.toLowerCase());
  }
  expect(new Set(ids).size).toBe(ids.length);
});

it('accepts only a canonical lowercase UUID as a listing ID', () => {
  expect(isListingId(id)).toBe(true);
  for (const value of [
    '',
    id.toUpperCase(),
    '00000000-0000-0000-0000-000000000000',
    '42cc92d1760746bc84ae10eaeaa5afe8',
    `${id} `,
    `${id}/`,
    'burgundy-bag',
    undefined,
    42,
  ]) {
    expect(isListingId(value), String(value)).toBe(false);
  }
});

it('builds the displayed link from the configured origin and the in-site path from the ID', () => {
  expect(formatBagLink(origin, id)).toBe(`${origin}/bag/${id}`);
  expect(formatBagLink('https://catalogue.example:8443/', id)).toBe(`https://catalogue.example:8443/bag/${id}`);
  expect(bagPath(id)).toBe(`/bag/${id}`);
});

it('refuses to format a link from a browser address, a preview host path or a non-canonical ID', () => {
  for (const configured of ['http://127.0.0.1:5173', `${origin}/bag/${id}`, `${origin}/?from=bio`, undefined as unknown as string]) {
    expect(() => formatBagLink(configured, id)).toThrow('VITE_CATALOGUE_ORIGIN');
  }
  expect(() => formatBagLink(origin, id.toUpperCase())).toThrow('lowercase UUID');
  expect(() => bagPath('burgundy-bag')).toThrow('lowercase UUID');
});

it('keeps the copied link identical across renames and entry addresses', () => {
  // The link depends on the configured origin and the ID alone, so editing the record,
  // arriving with tracking parameters or landing on a preview host cannot change it.
  const link = formatBagLink(origin, id);
  expect(formatBagLink(origin, id)).toBe(link);
  expect(parseBagLink(link, origin)).toBe(id);
  expect(parseBagLink(link)).toBe(id);
});

it('reads one canonical segment out of a visited path', () => {
  expect(parseBagPath(`/bag/${id}`)).toBe(id);
  for (const pathname of ['/', '/owner', '/bag/', `/bag/${id}/`, `/bag/${id}/photo`, `/bag/${id.toUpperCase()}`, '/bag/burgundy-bag', `/bags/${id}`]) {
    expect(parseBagPath(pathname), pathname).toBeNull();
  }
});

it('treats a decorated, insecure or foreign link as naming no bag', () => {
  for (const link of [
    `${origin}/bag/${id}?igshid=17841400000000000`,
    `${origin}/bag/${id}#ask`,
    `http://catalogue.example.invalid/bag/${id}`,
    `https://user@catalogue.example.invalid/bag/${id}`,
    `${origin}/owner`,
    `${origin}/bag/${id}/photo`,
    'not a url',
  ]) {
    expect(parseBagLink(link), link).toBeNull();
  }
  // A well-formed link from another host is not this catalogue's Bag Link.
  expect(parseBagLink(`https://preview-7d2.web.app/bag/${id}`, origin)).toBeNull();
  expect(parseBagLink(`https://preview-7d2.web.app/bag/${id}`)).toBe(id);
});
