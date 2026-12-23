import { useCallback, useEffect, useReducer, useRef } from 'react';
import { freshReducer, initialFreshState, type FreshResult, type FreshView } from './fresh-view';

export interface FreshRead<T> {
  readonly view: FreshView<T>;
  /** Start a new read now (the **Retry** button). */
  readonly retry: () => void;
  /** The generation now on screen, for follow-up reads such as **Show more bags**. */
  readonly generation: () => number;
  /** Replace the shown value, but only if `generation` is still current. */
  readonly complete: (generation: number, result: FreshResult<T>) => void;
}

/**
 * Runs `load` for a public view and keeps only current answers (see `fresh-view.ts`).
 * Leaving the page (`pagehide`) or hiding the tab clears the view and aborts the request;
 * coming back from the back-forward cache (`pageshow`) or to a visible tab reads again,
 * showing the neutral pending state until that new read answers.
 */
export function useFreshRead<T>(load: (signal: AbortSignal) => Promise<FreshResult<T>>, key: string): FreshRead<T> {
  const [state, dispatch] = useReducer(freshReducer<T>, undefined, initialFreshState<T>);
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const loader = useRef(load);
  loader.current = load;

  const suspend = useCallback(() => {
    generation.current += 1;
    controller.current?.abort();
    controller.current = null;
    dispatch({ type: 'suspend' });
  }, []);

  const start = useCallback(() => {
    const mine = ++generation.current;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    dispatch({ type: 'start' });
    loader.current(current.signal).then(
      result => dispatch({ type: 'complete', generation: mine, result }),
      () => dispatch({ type: 'complete', generation: mine, result: { kind: 'error' } }),
    );
  }, []);

  useEffect(() => {
    start();
    const onPageHide = () => suspend();
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) start(); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') suspend(); else start(); };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
      suspend();
    };
  }, [key, start, suspend]);

  return {
    view: state.view,
    retry: start,
    generation: useCallback(() => generation.current, []),
    complete: useCallback((mine: number, result: FreshResult<T>) => {
      if (mine === generation.current) dispatch({ type: 'complete', generation: mine, result });
    }, []),
  };
}
