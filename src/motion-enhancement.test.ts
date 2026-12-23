// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { installMotionEnhancement } from './motion-enhancement';

const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
const originalObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.classList.remove('motion-capable');
  history.replaceState(null, document.title);
  if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
  else Reflect.deleteProperty(window, 'matchMedia');
  if (originalObserver) Object.defineProperty(window, 'IntersectionObserver', originalObserver);
  else Reflect.deleteProperty(window, 'IntersectionObserver');
  vi.restoreAllMocks();
});

function mediaPreference(matches = false) {
  let changeListener: ((event: MediaQueryListEvent) => void) | undefined;
  const query = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addEventListener: vi.fn((_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === 'function') changeListener = listener as (event: MediaQueryListEvent) => void;
    }),
    removeEventListener: vi.fn(() => { changeListener = undefined; }),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  } as unknown as MediaQueryList;

  return {
    query,
    change(matchesNow: boolean) {
      changeListener?.({ matches: matchesNow, media: query.media } as MediaQueryListEvent);
    },
  };
}

function installFakeObserver(onConstruct?: () => void, onUnobserve?: () => void) {
  let callback: IntersectionObserverCallback | undefined;
  const observe = vi.fn();
  const unobserve = vi.fn(() => onUnobserve?.());
  const disconnect = vi.fn();
  let instance: IntersectionObserver | undefined;

  class FakeObserver {
    readonly root = null;
    readonly rootMargin = '0px 0px -8% 0px';
    readonly thresholds = [0.01];
    constructor(nextCallback: IntersectionObserverCallback) {
      onConstruct?.();
      callback = nextCallback;
      instance = this as unknown as IntersectionObserver;
    }
    observe = observe;
    unobserve = unobserve;
    disconnect = disconnect;
    takeRecords = () => [];
  }

  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: FakeObserver as unknown as typeof IntersectionObserver,
  });

  return {
    observe,
    unobserve,
    disconnect,
    intersect(target: Element) {
      if (!callback || !instance) throw new Error('Observer was not constructed.');
      callback([{ isIntersecting: true, target } as IntersectionObserverEntry], instance);
    },
  };
}

it('enables entry state only after construction and reveals each safe target once', () => {
  document.body.innerHTML = `
    <div id="copy" data-motion-target="repeated"><button>Open</button></div>
    <span id="hero" data-motion-target="expressive"></span>
    <span id="second-hero" data-motion-target="expressive"></span>
    <div id="unsafe" data-motion-target="repeated"><div class="photo-mat"><img alt="Bag"></div></div>
  `;
  const preference = mediaPreference();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => preference.query) });
  const observer = installFakeObserver(() => {
    expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
    expect(document.querySelector('[data-motion-state]')).toBeNull();
  });

  const finish = installMotionEnhancement(document);
  const copy = document.getElementById('copy')!;
  const hero = document.getElementById('hero')!;

  expect(document.documentElement.classList.contains('motion-capable')).toBe(true);
  expect(copy.getAttribute('data-motion-state')).toBe('entry');
  expect(hero.getAttribute('data-motion-state')).toBe('entry');
  expect(document.getElementById('second-hero')?.hasAttribute('data-motion-state')).toBe(false);
  expect(document.getElementById('unsafe')?.hasAttribute('data-motion-state')).toBe(false);
  expect(observer.observe).toHaveBeenCalledTimes(2);

  observer.intersect(copy);
  observer.intersect(copy);
  expect(copy.getAttribute('data-motion-state')).toBe('revealed');
  expect(observer.unobserve).toHaveBeenCalledTimes(1);
  expect((copy.querySelector('button') as HTMLButtonElement).disabled).toBe(false);

  finish();
  expect(observer.disconnect).toHaveBeenCalledTimes(1);
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
  expect(document.querySelector('[data-motion-state]')).toBeNull();
});

it('uses the same finish-all path when reduced motion becomes active', () => {
  document.body.innerHTML = '<div data-motion-target="repeated"><button>Save</button></div>';
  const preference = mediaPreference();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => preference.query) });
  const observer = installFakeObserver();

  installMotionEnhancement(document);
  expect(document.documentElement.classList.contains('motion-capable')).toBe(true);
  expect(document.querySelector('[data-motion-state="entry"]')).not.toBeNull();

  preference.change(true);
  expect(observer.disconnect).toHaveBeenCalledTimes(1);
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
  expect(document.querySelector('[data-motion-state]')).toBeNull();
});

it('fails open when observer construction throws', () => {
  document.body.innerHTML = '<div data-motion-target="repeated"><button>Save</button></div>';
  const preference = mediaPreference();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => preference.query) });
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: class BrokenObserver {
      constructor() { throw new Error('observer unavailable'); }
    },
  });

  expect(() => installMotionEnhancement(document)).not.toThrow();
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
  expect(document.querySelector('[data-motion-state]')).toBeNull();
  expect((document.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
});

it('keeps base final state when reduced motion is active before initialization', () => {
  document.body.innerHTML = '<div data-motion-target="repeated"><button>Save</button></div>';
  const preference = mediaPreference(true);
  const construct = vi.fn();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => preference.query) });
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: class UnusedObserver {
      constructor() { construct(); }
    },
  });

  installMotionEnhancement(document);
  expect(construct).not.toHaveBeenCalled();
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
  expect(document.querySelector('[data-motion-state]')).toBeNull();
  expect((document.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
});

it('keeps base final state when IntersectionObserver is absent', () => {
  document.body.innerHTML = '<div data-motion-target="repeated"><button>Save</button></div>';
  const preference = mediaPreference();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => preference.query) });
  Reflect.deleteProperty(window, 'IntersectionObserver');

  installMotionEnhancement(document);
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
  expect(document.querySelector('[data-motion-state]')).toBeNull();
  expect((document.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
});

it('disconnects and restores every target when an observer callback operation throws', () => {
  document.body.innerHTML = `
    <div id="first" data-motion-target="repeated"><button>Save</button></div>
    <div id="second" data-motion-target="repeated"><button>Open</button></div>
  `;
  const preference = mediaPreference();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => preference.query) });
  const observer = installFakeObserver(undefined, () => { throw new Error('callback failure'); });

  installMotionEnhancement(document);
  observer.intersect(document.getElementById('first')!);

  expect(observer.disconnect).toHaveBeenCalledTimes(1);
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
  expect(document.querySelector('[data-motion-state]')).toBeNull();
  for (const control of document.querySelectorAll<HTMLButtonElement>('button')) expect(control.disabled).toBe(false);
});

it('marks a completed history entry on pagehide so a reconstructed Back entry does not replay', () => {
  document.body.innerHTML = '<div data-motion-target="repeated">Copy</div>';
  const preference = mediaPreference();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => preference.query) });
  const firstObserver = installFakeObserver();

  installMotionEnhancement(document);
  expect(firstObserver.observe).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event('pagehide'));
  expect(firstObserver.disconnect).toHaveBeenCalledTimes(1);
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);

  document.body.innerHTML = '<div data-motion-target="repeated">Copy</div>';
  const returnedObserver = installFakeObserver();
  installMotionEnhancement(document);
  expect(returnedObserver.observe).not.toHaveBeenCalled();
  expect(document.documentElement.classList.contains('motion-capable')).toBe(false);
  expect(document.querySelector('[data-motion-state]')).toBeNull();
});
