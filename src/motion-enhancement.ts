const capabilityClass = 'motion-capable';
const targetSelector = '[data-motion-target]';
const stateAttribute = 'data-motion-state';
const entryState = 'entry';
const revealedState = 'revealed';
const completedHistoryState = '__bagShowcaseMotionComplete';

function isEligibleTarget(target: HTMLElement, expressiveAlreadySelected: boolean): boolean {
  const kind = target.dataset.motionTarget;
  if (kind !== 'repeated' && kind !== 'expressive') return false;
  if (kind === 'expressive' && expressiveAlreadySelected) return false;

  // A product photo, its mat, or a target containing either can never enter the motion plan.
  return !target.matches('img, .photo-mat') && !target.closest('.photo-mat') && !target.querySelector('img, .photo-mat');
}

function selectTargets(document: Document): HTMLElement[] {
  let expressiveSelected = false;
  const selected: HTMLElement[] = [];

  for (const target of document.querySelectorAll<HTMLElement>(targetSelector)) {
    if (!isEligibleTarget(target, expressiveSelected)) continue;
    selected.push(target);
    if (target.dataset.motionTarget === 'expressive') expressiveSelected = true;
  }

  return selected;
}

/**
 * Installs the optional, native visibility enhancement. The page's base styles are the
 * final visible state, so every early return and `finishAll` path fails open.
 */
export function installMotionEnhancement(document: Document = window.document): () => void {
  const root = document.documentElement;
  let observer: IntersectionObserver | null = null;
  let preference: MediaQueryList | null = null;
  let preferenceListening = false;
  let pageHideListening = false;
  let readyListening = false;
  let started = false;
  let finished = false;
  const targets = new Set<HTMLElement>();

  const historyEntryIsComplete = (): boolean => {
    try {
      const state = document.defaultView?.history.state;
      return Boolean(
        state &&
        typeof state === 'object' &&
        (state as Record<string, unknown>)[completedHistoryState] === true,
      );
    } catch {
      return false;
    }
  };

  const markHistoryEntryComplete = (): void => {
    try {
      const view = document.defaultView;
      if (!view) return;
      const state = view.history.state;
      const record = state && typeof state === 'object' && !Array.isArray(state)
        ? state as Record<string, unknown>
        : {};
      view.history.replaceState({ ...record, [completedHistoryState]: true }, document.title);
    } catch {
      // History state is optional; cleanup still restores the final presentation.
    }
  };

  const finishAll = (): void => {
    if (finished) return;
    finished = true;

    try {
      observer?.disconnect();
    } catch {
      // Final-state restoration below must still run if a browser observer misbehaves.
    }
    observer = null;

    for (const target of targets) target.removeAttribute(stateAttribute);
    root.classList.remove(capabilityClass);

    if (readyListening) {
      document.removeEventListener('DOMContentLoaded', start);
      readyListening = false;
    }

    const view = document.defaultView;
    if (preference && preferenceListening) {
      preference.removeEventListener('change', finishAll);
      preferenceListening = false;
    }
    if (view && pageHideListening) {
      view.removeEventListener('pagehide', finishForPageHide);
      pageHideListening = false;
    }
  };

  const finishForPageHide = (): void => {
    markHistoryEntryComplete();
    finishAll();
  };

  const reveal = (entries: IntersectionObserverEntry[]): void => {
    try {
      const activeObserver = observer;
      if (!activeObserver) throw new Error('Visibility observer is unavailable.');

      for (const entry of entries) {
        if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
        const target = entry.target;
        if (!targets.has(target) || target.getAttribute(stateAttribute) !== entryState) continue;

        target.setAttribute(stateAttribute, revealedState);
        activeObserver.unobserve(target);
      }
    } catch {
      finishAll();
    }
  };

  function start(): void {
    if (started || finished) return;
    started = true;

    try {
      const view = document.defaultView;
      if (!view || typeof view.matchMedia !== 'function') return finishAll();
      if (historyEntryIsComplete()) return finishAll();

      preference = view.matchMedia('(prefers-reduced-motion: reduce)');
      if (preference.matches || typeof view.IntersectionObserver !== 'function') return finishAll();

      const selected = selectTargets(document);
      if (selected.length === 0) return finishAll();
      for (const target of selected) targets.add(target);

      // Construction must succeed before entry markers or the capability class can exist.
      observer = new view.IntersectionObserver(reveal, {
        root: null,
        rootMargin: '0px 0px -8% 0px',
        threshold: 0.01,
      });

      // Register the single cleanup path before enabling any entry-state CSS.
      preference.addEventListener('change', finishAll);
      preferenceListening = true;
      view.addEventListener('pagehide', finishForPageHide, { once: true });
      pageHideListening = true;

      for (const target of targets) target.setAttribute(stateAttribute, entryState);
      root.classList.add(capabilityClass);
      for (const target of targets) observer.observe(target);
    } catch {
      finishAll();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
    readyListening = true;
  } else {
    start();
  }

  return finishAll;
}
