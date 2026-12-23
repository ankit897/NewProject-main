/**
 * Which public result a page may show, as a small state machine. Every read belongs to one
 * generation. Starting a read, leaving the page, hiding the tab or coming back (including
 * from the back-forward cache) starts a new generation and clears the view, so only a
 * completion for the current generation can paint anything. An older completion, however
 * late, is ignored; a failure never brings back earlier details.
 */
export type FreshResult<T> =
  | { readonly kind: 'shown'; readonly value: T }
  | { readonly kind: 'empty' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'error' };

export type FreshView<T> = { readonly kind: 'pending' } | FreshResult<T>;

export interface FreshState<T> {
  readonly generation: number;
  readonly view: FreshView<T>;
}

export type FreshEvent<T> =
  /** A new read begins: direct open, Retry, `pageshow` or a visible tab. */
  | { readonly type: 'start' }
  /** The page is leaving or the tab is hidden: clear everything and accept no answers. */
  | { readonly type: 'suspend' }
  | { readonly type: 'complete'; readonly generation: number; readonly result: FreshResult<T> };

export function initialFreshState<T>(): FreshState<T> {
  return { generation: 0, view: { kind: 'pending' } };
}

export function freshReducer<T>(state: FreshState<T>, event: FreshEvent<T>): FreshState<T> {
  switch (event.type) {
    case 'start':
    case 'suspend':
      return { generation: state.generation + 1, view: { kind: 'pending' } };
    case 'complete':
      if (event.generation !== state.generation) return state;
      return { generation: state.generation, view: event.result };
  }
}
