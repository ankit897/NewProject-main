// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, expect, it } from 'vitest';
import { formatBagLink, isListingId, parseBagLink } from './bag-link';
import { linkCopiedMessage, manualCopyMessage, ShareActions } from './ShareActions';

const PROPERTY_SEED = 20_261_224;

const listingId = fc.uuid().map(id => id.toLowerCase()).filter(isListingId);
const configuredOrigin = fc.record({
  host: fc.domain(),
  port: fc.option(fc.integer({ min: 1, max: 65_535 }), { nil: undefined }),
  trailingSlash: fc.boolean(),
}).map(({ host, port, trailingSlash }) => `https://${host}${port === undefined ? '' : `:${port}`}${trailingSlash ? '/' : ''}`);
/** Where the visitor happened to open the page: any path, query or fragment. */
const entryUrl = fc.record({
  path: fc.constantFrom('/', '/bag/', '/owner', '/bag/not-a-bag'),
  query: fc.option(fc.webQueryParameters(), { nil: undefined }),
  hash: fc.option(fc.webFragments(), { nil: undefined }),
});
const clipboardOutcome = fc.constantFrom('copied', 'refused', 'missing', 'throws');

afterEach(cleanup);

// **Validates: Requirements 2.3, 2.4, 4.2**
it('Feature: bag-showcase, Property 4: Every sharing path names the same bag', async () => {
  await fc.assert(
    fc.asyncProperty(listingId, configuredOrigin, entryUrl, clipboardOutcome, async (id, origin, entry, outcome) => {
      window.history.replaceState(null, '', `${entry.path}${entry.query ? `?${entry.query}` : ''}${entry.hash ? `#${entry.hash}` : ''}`);
      const link = formatBagLink(origin, id);
      // The formatted link always parses back to the original ID at the configured origin.
      expect(parseBagLink(link, origin)).toBe(id);
      expect(link).toBe(`${new URL(origin).origin}/bag/${id}`);

      const written: string[] = [];
      const clipboard = outcome === 'missing' ? undefined : {
        writeText: (text: string) => {
          written.push(text);
          if (outcome === 'throws') throw new DOMException('Blocked', 'NotAllowedError');
          return outcome === 'copied' ? Promise.resolve() : Promise.reject(new DOMException('Denied', 'NotAllowedError'));
        },
      };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });

      const view = render(<ShareActions bagLink={link} username="yourbagshop" />);
      try {
        expect(view.container.querySelector('code')?.textContent).toBe(link);
        await act(async () => {
          fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
        });
        if (outcome !== 'missing') expect(written).toEqual([link]);
        if (outcome === 'copied') {
          expect(screen.getByRole('status').textContent).toBe(linkCopiedMessage);
          expect(view.container.querySelector('input')).toBeNull();
        } else {
          expect(screen.getByRole('status').textContent).toBe('');
          const manual = screen.getByLabelText(manualCopyMessage) as HTMLInputElement;
          expect(manual.value).toBe(link);
          expect(manual.readOnly).toBe(true);
          expect(document.activeElement).toBe(manual);
        }
        // The page address never leaks into what the visitor shares.
        expect(view.container.textContent).not.toContain(window.location.href);
      } finally {
        view.unmount();
      }
    }),
    { numRuns: 100, seed: PROPERTY_SEED },
  );
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
});
