// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, expect, it } from 'vitest';
import { freshReducer, initialFreshState, type FreshEvent, type FreshResult, type FreshState } from './fresh-view';
import { useFreshRead } from './use-fresh-read';

const PROPERTY_SEED = 20_261_225;

type Bag = { readonly name: string };

const result: fc.Arbitrary<FreshResult<Bag>> = fc.oneof(
  fc.constantFrom('Practice crescent', 'Hidden satchel', 'Sold tote').map(name => ({ kind: 'shown' as const, value: { name } })),
  fc.constant({ kind: 'unavailable' as const }),
  fc.constant({ kind: 'error' as const }),
  fc.constant({ kind: 'empty' as const }),
);

/** Navigation, suspend/resume and completions that may arrive late, early or out of order. */
const step = fc.oneof(
  fc.constant({ type: 'start' as const }),
  fc.constant({ type: 'suspend' as const }),
  fc.record({ type: fc.constant('complete' as const), back: fc.integer({ min: 0, max: 3 }), result }),
);

afterEach(cleanup);

// **Validates: Requirements 1.3, 4.3, 4.4**
it('Feature: bag-showcase, Property 6: An old response cannot reopen a hidden bag', async () => {
  // The state machine: only a completion for the current generation can paint.
  fc.assert(
    fc.property(fc.array(step, { minLength: 1, maxLength: 40 }), steps => {
      let state: FreshState<Bag> = initialFreshState();
      for (const next of steps) {
        const event: FreshEvent<Bag> = next.type === 'complete'
          ? { type: 'complete', generation: Math.max(0, state.generation - next.back), result: next.result }
          : next;
        const before = state;
        state = freshReducer(state, event);
        if (event.type !== 'complete') {
          // A new read or a suspension clears whatever was shown.
          expect(state.generation).toBe(before.generation + 1);
          expect(state.view).toEqual({ kind: 'pending' });
        } else if (event.generation !== before.generation) {
          // A stale answer changes nothing, including after a newer unavailable or error.
          expect(state).toBe(before);
        } else {
          expect(state.view).toEqual(event.result);
        }
      }
    }),
    { numRuns: 100, seed: PROPERTY_SEED },
  );

  // The hook in a page: real promises settling in any order, with pagehide/pageshow and Retry.
  const hookStep = fc.oneof(
    fc.constant({ type: 'retry' as const }),
    fc.constant({ type: 'pagehide' as const }),
    fc.constant({ type: 'pageshow' as const }),
    fc.record({ type: fc.constant('settle' as const), pick: fc.nat(), result, fail: fc.boolean() }),
  );
  await fc.assert(
    fc.asyncProperty(fc.array(hookStep, { minLength: 1, maxLength: 25 }), async steps => {
      const reads: { resolve: (value: FreshResult<Bag>) => void; reject: (error: Error) => void; settled: boolean }[] = [];
      let current = -1;
      let exposed: ReturnType<typeof useFreshRead<Bag>> | null = null;
      function Probe() {
        exposed = useFreshRead<Bag>(() => new Promise((resolve, reject) => {
          current = reads.length;
          reads.push({ resolve, reject, settled: false });
        }), 'probe');
        const { view } = exposed;
        return <p>{view.kind === 'shown' ? `shown:${view.value.name}` : view.kind}</p>;
      }
      const page = render(<Probe />);
      /** What the current read last answered, or pending. */
      let expected = 'pending';
      try {
        for (const next of steps) {
          await act(async () => {
            if (next.type === 'retry') { exposed!.retry(); expected = 'pending'; }
            else if (next.type === 'pagehide') { window.dispatchEvent(new Event('pagehide')); current = -1; expected = 'pending'; }
            else if (next.type === 'pageshow') { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); expected = 'pending'; }
            else if (reads.length > 0) {
              const index = next.pick % reads.length;
              const read = reads[index]!;
              if (read.settled) return;
              read.settled = true;
              if (next.fail) read.reject(new Error('network'));
              else read.resolve(next.result);
              await Promise.resolve();
              if (index === current) {
                const answer = next.fail ? { kind: 'error' as const } : next.result;
                expected = answer.kind === 'shown' ? `shown:${answer.value.name}` : answer.kind;
              }
            }
          });
          expect(page.container.textContent).toBe(expected);
        }
      } finally {
        page.unmount();
      }
    }),
    { numRuns: 100, seed: PROPERTY_SEED },
  );
});
