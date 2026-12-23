// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, expect, it } from 'vitest';
import { installMotionEnhancement } from './motion-enhancement';

type ControlKind = 'button' | 'link' | 'input';
type MotionTargetKind = 'repeated' | 'expressive';
type ObserverCapability = 'available' | 'unavailable';
type FailurePoint =
  | 'none'
  | 'match-media'
  | 'observer-construction'
  | 'preference-listener'
  | 'entry-marker'
  | 'observe'
  | 'callback-state'
  | 'callback-unobserve';

interface TargetSpec {
  kind: MotionTargetKind;
  controls: ControlKind[];
}

interface Scenario {
  targets: TargetSpec[];
  reducedMotion: boolean;
  observerCapability: ObserverCapability;
  failurePoint: FailurePoint;
}

interface PhaseState {
  phase: 'match-media' | 'observer-construction' | 'preference-listener' | 'observe';
  capable: boolean;
  entryCount: number;
}

interface ObserverHarness {
  intersect(target: Element): void;
}

const capabilityClass = 'motion-capable';
const stateAttribute = 'data-motion-state';
const defaultSeed = 0x1badb002;
const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
const originalObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');

const targetArbitrary = fc.record<TargetSpec>({
  kind: fc.constantFrom<MotionTargetKind>('repeated', 'expressive'),
  controls: fc.array(fc.constantFrom<ControlKind>('button', 'link', 'input'), {
    minLength: 1,
    maxLength: 3,
  }),
});

const targetSetArbitrary = fc.oneof(
  { weight: 1, arbitrary: fc.constant<TargetSpec[]>([]) },
  { weight: 9, arbitrary: fc.array(targetArbitrary, { minLength: 1, maxLength: 8 }) },
);

const scenarioArbitrary = fc.record<Scenario>({
  targets: targetSetArbitrary,
  reducedMotion: fc.boolean(),
  observerCapability: fc.constantFrom<ObserverCapability>('available', 'unavailable'),
  failurePoint: fc.constantFrom<FailurePoint>(
    'none',
    'match-media',
    'observer-construction',
    'preference-listener',
    'entry-marker',
    'observe',
    'callback-state',
    'callback-unobserve',
  ),
});

function restoreWindowProperty(name: 'matchMedia' | 'IntersectionObserver', descriptor?: PropertyDescriptor): void {
  if (descriptor) Object.defineProperty(window, name, descriptor);
  else Reflect.deleteProperty(window, name);
}

function resetDocument(): void {
  document.body.replaceChildren();
  document.documentElement.classList.remove(capabilityClass);
}

afterEach(() => {
  resetDocument();
  restoreWindowProperty('matchMedia', originalMatchMedia);
  restoreWindowProperty('IntersectionObserver', originalObserver);
});

function buildTargets(specs: TargetSpec[]): { targets: HTMLElement[]; controls: HTMLElement[] } {
  const targets: HTMLElement[] = [];
  const controls: HTMLElement[] = [];

  specs.forEach((spec, targetIndex) => {
    const target = document.createElement('section');
    target.dataset.motionTarget = spec.kind;
    target.id = `motion-target-${targetIndex}`;

    spec.controls.forEach((kind, controlIndex) => {
      let control: HTMLElement;
      if (kind === 'link') {
        const link = document.createElement('a');
        link.href = `#${target.id}`;
        link.textContent = `Open ${targetIndex}-${controlIndex}`;
        control = link;
      } else if (kind === 'input') {
        const input = document.createElement('input');
        input.type = 'button';
        input.value = `Choose ${targetIndex}-${controlIndex}`;
        control = input;
      } else {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `Save ${targetIndex}-${controlIndex}`;
        control = button;
      }

      target.append(control);
      controls.push(control);
    });

    document.body.append(target);
    targets.push(target);
  });

  return { targets, controls };
}

function selectedTargetCount(specs: TargetSpec[]): number {
  let expressiveSelected = false;
  let count = 0;

  for (const spec of specs) {
    if (spec.kind === 'expressive') {
      if (expressiveSelected) continue;
      expressiveSelected = true;
    }
    count += 1;
  }

  return count;
}

function assertControlsOperable(controls: HTMLElement[]): void {
  for (const control of controls) {
    expect(control.hidden).toBe(false);
    expect(control.closest('[hidden], [aria-hidden="true"]')).toBeNull();
    expect(control.getAttribute('aria-disabled')).not.toBe('true');
    if (control instanceof HTMLButtonElement || control instanceof HTMLInputElement) {
      expect(control.disabled).toBe(false);
    }

    const style = window.getComputedStyle(control);
    expect(style.display).not.toBe('none');
    expect(style.visibility).not.toBe('hidden');
    expect(style.opacity).not.toBe('0');

    expect(control.tabIndex).toBeGreaterThanOrEqual(0);
    control.focus();
    expect(document.activeElement).toBe(control);

    let activations = 0;
    const onClick = (event: Event) => {
      event.preventDefault();
      activations += 1;
    };
    control.addEventListener('click', onClick);
    control.click();
    control.removeEventListener('click', onClick);
    expect(activations).toBe(1);
  }
}

function assertFinalState(targets: HTMLElement[], controls: HTMLElement[]): void {
  expect(document.documentElement.classList.contains(capabilityClass)).toBe(false);
  expect(document.querySelector(`[${stateAttribute}]`)).toBeNull();

  for (const target of targets) {
    expect(target.hidden).toBe(false);
    expect(target.getAttribute('aria-hidden')).not.toBe('true');
    expect(target.style.transform).toBe('');
    expect(target.style.animation).toBe('');
    expect(target.style.transition).toBe('');
  }

  assertControlsOperable(controls);
}

function patchEntryMarkerFailure(target: HTMLElement | undefined): void {
  if (!target) return;
  const setAttribute = target.setAttribute.bind(target);
  Object.defineProperty(target, 'setAttribute', {
    configurable: true,
    value(name: string, value: string) {
      if (name === stateAttribute && value === 'entry') throw new Error('entry marker failed');
      setAttribute(name, value);
    },
  });
}

function patchCallbackStateFailure(target: HTMLElement): void {
  const setAttribute = target.setAttribute.bind(target);
  Object.defineProperty(target, 'setAttribute', {
    configurable: true,
    value(name: string, value: string) {
      if (name === stateAttribute && value === 'revealed') throw new Error('callback state failed');
      setAttribute(name, value);
    },
  });
}

function installGeneratedEnvironment(
  scenario: Scenario,
  recordPhase: (phase: PhaseState['phase']) => void,
): { mediaQuery: MediaQueryList; observer?: ObserverHarness } {
  const listeners = new Set<EventListenerOrEventListenerObject>();
  const mediaQuery = {
    matches: scenario.reducedMotion,
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addEventListener(_type: string, listener: EventListenerOrEventListenerObject) {
      recordPhase('preference-listener');
      if (scenario.failurePoint === 'preference-listener') throw new Error('preference listener failed');
      listeners.add(listener);
    },
    removeEventListener(_type: string, listener: EventListenerOrEventListenerObject) {
      listeners.delete(listener);
    },
    addListener() {},
    removeListener() {},
    dispatchEvent() { return true; },
  } as unknown as MediaQueryList;

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => {
      recordPhase('match-media');
      if (scenario.failurePoint === 'match-media') throw new Error('media query failed');
      return mediaQuery;
    },
  });

  if (scenario.observerCapability === 'unavailable') {
    Reflect.deleteProperty(window, 'IntersectionObserver');
    return { mediaQuery };
  }

  let callback: IntersectionObserverCallback | undefined;
  let instance: IntersectionObserver | undefined;

  class GeneratedObserver {
    readonly root = null;
    readonly rootMargin = '0px 0px -8% 0px';
    readonly thresholds = [0.01];

    constructor(nextCallback: IntersectionObserverCallback) {
      recordPhase('observer-construction');
      if (scenario.failurePoint === 'observer-construction') throw new Error('observer construction failed');
      callback = nextCallback;
      instance = this as unknown as IntersectionObserver;
    }

    observe(target: Element): void {
      recordPhase('observe');
      if (scenario.failurePoint === 'observe') throw new Error('observer registration failed');
      void target;
    }

    unobserve(_target: Element): void {
      if (scenario.failurePoint === 'callback-unobserve') throw new Error('observer callback failed');
    }

    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }

  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    value: GeneratedObserver as unknown as typeof IntersectionObserver,
  });

  return {
    mediaQuery,
    observer: {
      intersect(target: Element) {
        if (!callback || !instance) throw new Error('observer was not initialized');
        callback([{ isIntersecting: true, target } as IntersectionObserverEntry], instance);
      },
    },
  };
}

function runScenario(scenario: Scenario): void {
  resetDocument();
  const { targets, controls } = buildTargets(scenario.targets);
  const phases: PhaseState[] = [];
  const recordPhase = (phase: PhaseState['phase']) => {
    phases.push({
      phase,
      capable: document.documentElement.classList.contains(capabilityClass),
      entryCount: document.querySelectorAll(`[${stateAttribute}="entry"]`).length,
    });
  };

  if (scenario.failurePoint === 'entry-marker') patchEntryMarkerFailure(targets[0]);

  let finish: (() => void) | undefined;
  try {
    const environment = installGeneratedEnvironment(scenario, recordPhase);
    expect(() => {
      finish = installMotionEnhancement(document);
    }).not.toThrow();

    const selectedCount = selectedTargetCount(scenario.targets);
    const activeAfterInstall =
      !scenario.reducedMotion
      && scenario.observerCapability === 'available'
      && selectedCount > 0
      && (scenario.failurePoint === 'none'
        || scenario.failurePoint === 'callback-state'
        || scenario.failurePoint === 'callback-unobserve');

    for (const phase of phases) {
      if (phase.capable || phase.entryCount > 0) {
        expect(phase.phase).toBe('observe');
        expect(scenario.reducedMotion).toBe(false);
        expect(scenario.observerCapability).toBe('available');
      }
    }

    if (!activeAfterInstall) {
      assertFinalState(targets, controls);
      return;
    }

    expect(document.documentElement.classList.contains(capabilityClass)).toBe(true);
    expect(document.querySelectorAll(`[${stateAttribute}="entry"]`)).toHaveLength(selectedCount);
    assertControlsOperable(controls);

    const firstEntry = document.querySelector<HTMLElement>(`[${stateAttribute}="entry"]`);
    expect(firstEntry).not.toBeNull();

    if (scenario.failurePoint === 'callback-state') patchCallbackStateFailure(firstEntry!);
    environment.observer!.intersect(firstEntry!);

    if (scenario.failurePoint === 'callback-state' || scenario.failurePoint === 'callback-unobserve') {
      assertFinalState(targets, controls);
      return;
    }

    expect(firstEntry!.getAttribute(stateAttribute)).toBe('revealed');
    expect(document.documentElement.classList.contains(capabilityClass)).toBe(true);
    assertControlsOperable(controls);

    finish!();
    assertFinalState(targets, controls);
  } finally {
    finish?.();
    restoreWindowProperty('matchMedia', originalMatchMedia);
    restoreWindowProperty('IntersectionObserver', originalObserver);
    resetDocument();
  }
}

// **Validates: Requirements 6.7, 6.10, 6.11, 6.13**
it('Feature: bag-showcase, Property 8: Motion fails open to visible, operable content', () => {
  const requestedSeed = Number(process.env.FC_SEED);
  const seed = Number.isInteger(requestedSeed) ? requestedSeed : defaultSeed;

  // fast-check reports the seed and shrink path on failure. FC_SEED and FC_PATH replay either value.
  fc.assert(fc.property(scenarioArbitrary, runScenario), {
    numRuns: 200,
    seed,
    path: process.env.FC_PATH,
    verbose: 2,
  });
});
