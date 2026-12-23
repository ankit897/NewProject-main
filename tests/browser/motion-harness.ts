import type { Page } from '@playwright/test';

export interface HarnessOptions {
  preventAnchorNavigation?: boolean;
}

export interface HarnessTargetSnapshot {
  key: string;
  kind: 'repeated' | 'expressive';
  state: string | null;
  transform: string;
  translateY: number;
  opacity: string;
  filter: string;
  transitionDurationS: number;
  offset: { top: number; left: number; width: number; height: number };
}

export interface HarnessTransitionEvent {
  phase: 'transitionrun' | 'transitionstart' | 'transitionend' | 'transitioncancel';
  key: string;
  kind: string | undefined;
  state: string | undefined;
  property: string;
  elapsedTimeS: number;
  transitionDurationS: number;
  transform: string;
  translateY: number;
  opacity: string;
  filter: string;
  timeStamp: number;
}

export interface HarnessInteraction {
  type: 'click' | 'keydown' | 'input';
  controlKey: string;
  trusted: boolean;
  timeStamp: number;
  key?: string;
}

export interface HarnessPhotoSnapshot {
  key: string;
  tag: string;
  rect: { x: number; y: number; width: number; height: number };
  offset: { top: number; left: number; width: number; height: number };
  opacity: string;
  filter: string;
  transform: string;
  background: string;
}

/**
 * Install a deterministic native-API observer before the app loads. Tests decide when
 * an observed target intersects, while the production controller and CSS run unchanged.
 */
export async function installControlledObserver(page: Page, options: HarnessOptions = {}): Promise<void> {
  await page.addInitScript(({ preventAnchorNavigation }) => {
    type MotionEventRecord = {
      phase: string;
      key: string;
      kind: string | undefined;
      state: string | undefined;
      property: string;
      elapsedTimeS: number;
      transitionDurationS: number;
      transform: string;
      translateY: number;
      opacity: string;
      filter: string;
      timeStamp: number;
    };
    type InteractionRecord = {
      type: string;
      controlKey: string;
      trusted: boolean;
      timeStamp: number;
      key?: string;
    };
    type ShiftRecord = { value: number; startTime: number; hadRecentInput: boolean };

    let nextTargetKey = 0;
    let nextControlKey = 0;
    const transitions: MotionEventRecord[] = [];
    const interactions: InteractionRecord[] = [];
    const shifts: ShiftRecord[] = [];
    const pageShows: { persisted: boolean; timeStamp: number }[] = [];

    const seconds = (value: string): number => {
      const first = value.split(',')[0]?.trim() ?? '0s';
      const amount = Number.parseFloat(first);
      if (!Number.isFinite(amount)) return 0;
      return first.endsWith('ms') ? amount / 1000 : amount;
    };
    const translateY = (value: string): number => {
      if (value === 'none') return 0;
      try {
        return new DOMMatrixReadOnly(value).m42;
      } catch {
        return Number.NaN;
      }
    };
    const targetKey = (target: HTMLElement): string => {
      if (!target.dataset.motionTestKey) target.dataset.motionTestKey = `target-${++nextTargetKey}`;
      return target.dataset.motionTestKey;
    };
    const controlKey = (control: HTMLElement): string => {
      if (!control.dataset.motionControlKey) control.dataset.motionControlKey = `control-${++nextControlKey}`;
      return control.dataset.motionControlKey;
    };
    const action = (target: EventTarget | null): HTMLElement | null =>
      target instanceof Element
        ? target.closest<HTMLElement>('a[href], button, input, select, textarea, summary, [role="button"], [role="link"]')
        : null;

    for (const phase of ['transitionrun', 'transitionstart', 'transitionend', 'transitioncancel'] as const) {
      document.addEventListener(phase, event => {
        if (!(event instanceof TransitionEvent) || !(event.target instanceof HTMLElement)) return;
        const target = event.target;
        if (!target.matches('[data-motion-target]')) return;
        const style = getComputedStyle(target);
        transitions.push({
          phase,
          key: targetKey(target),
          kind: target.dataset.motionTarget,
          state: target.dataset.motionState,
          property: event.propertyName,
          elapsedTimeS: event.elapsedTime,
          transitionDurationS: seconds(style.transitionDuration),
          transform: style.transform,
          translateY: translateY(style.transform),
          opacity: style.opacity,
          filter: style.filter,
          timeStamp: event.timeStamp,
        });
      }, true);
    }

    document.addEventListener('click', event => {
      const control = action(event.target);
      if (!control) return;
      interactions.push({
        type: 'click',
        controlKey: controlKey(control),
        trusted: event.isTrusted,
        timeStamp: event.timeStamp,
      });
      if (preventAnchorNavigation && control.matches('a[href]')) event.preventDefault();
    }, true);
    document.addEventListener('keydown', event => {
      const control = action(event.target);
      if (!control) return;
      interactions.push({
        type: 'keydown',
        controlKey: controlKey(control),
        trusted: event.isTrusted,
        timeStamp: event.timeStamp,
        key: event.key,
      });
    }, true);
    document.addEventListener('input', event => {
      const control = action(event.target);
      if (!control) return;
      interactions.push({
        type: 'input',
        controlKey: controlKey(control),
        trusted: event.isTrusted,
        timeStamp: event.timeStamp,
      });
    }, true);
    addEventListener('pageshow', event => pageShows.push({ persisted: event.persisted, timeStamp: event.timeStamp }));

    class ControlledIntersectionObserver {
      readonly root = null;
      readonly rootMargin: string;
      readonly thresholds: readonly number[];
      readonly observed = new Set<Element>();
      disconnectCount = 0;
      unobserveCount = 0;

      constructor(
        readonly callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        this.rootMargin = options?.rootMargin ?? '0px';
        const threshold = options?.threshold ?? 0;
        this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
        observers.push(this);
      }

      observe(target: Element): void {
        this.observed.add(target);
        if (target instanceof HTMLElement) targetKey(target);
      }

      unobserve(target: Element): void {
        this.unobserveCount++;
        this.observed.delete(target);
      }

      disconnect(): void {
        this.disconnectCount++;
        this.observed.clear();
      }

      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }

    const observers: ControlledIntersectionObserver[] = [];
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      writable: true,
      value: ControlledIntersectionObserver,
    });

    const supportedEntryTypes = PerformanceObserver.supportedEntryTypes ?? [];
    const layoutShiftSupported = supportedEntryTypes.includes('layout-shift');
    if (layoutShiftSupported) {
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
          shifts.push({ value: shift.value, startTime: shift.startTime, hadRecentInput: shift.hadRecentInput });
        }
      });
      observer.observe({ type: 'layout-shift', buffered: true });
    }

    const harness = {
      transitions,
      interactions,
      shifts,
      pageShows,
      observers,
      layoutShiftSupported,
      assignKeys(): void {
        for (const target of document.querySelectorAll<HTMLElement>('[data-motion-target]')) targetKey(target);
        for (const control of document.querySelectorAll<HTMLElement>(
          'a[href], button, input, select, textarea, summary, [role="button"], [role="link"]',
        )) controlKey(control);
      },
      reveal(keys?: string[]): number {
        const observer = observers.at(-1);
        if (!observer) throw new Error('No controlled observer was constructed.');
        const selected = [...observer.observed].filter(target =>
          target instanceof HTMLElement && (!keys || keys.includes(targetKey(target))),
        );
        observer.callback(
          selected.map(target => ({ isIntersecting: true, target }) as unknown as IntersectionObserverEntry),
          observer as unknown as IntersectionObserver,
        );
        return selected.length;
      },
      staleNotify(isIntersecting: boolean): void {
        const observer = observers.at(-1);
        if (!observer) throw new Error('No controlled observer was constructed.');
        const all = [...document.querySelectorAll<HTMLElement>('[data-motion-target][data-motion-test-key]')];
        observer.callback(
          all.map(target => ({ isIntersecting, target }) as unknown as IntersectionObserverEntry),
          observer as unknown as IntersectionObserver,
        );
      },
    };

    Object.defineProperty(window, '__motionHarness', { configurable: true, value: harness });
  }, { preventAnchorNavigation: options.preventAnchorNavigation ?? false });
}

export async function waitForMotionEntry(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const root = document.documentElement;
    const harness = (window as unknown as { __motionHarness?: { observers: unknown[] } }).__motionHarness;
    return Boolean(
      harness &&
      harness.observers.length === 1 &&
      root.classList.contains('motion-capable') &&
      document.querySelector('[data-motion-state="entry"]'),
    );
  });
  await page.evaluate(() => {
    const harness = (window as unknown as { __motionHarness: { assignKeys(): void } }).__motionHarness;
    harness.assignKeys();
    // Force the browser to commit the entry transforms before reveal changes state.
    for (const target of document.querySelectorAll<HTMLElement>('[data-motion-state="entry"]')) {
      void getComputedStyle(target).transform;
    }
  });
}

export async function targetSnapshots(page: Page): Promise<HarnessTargetSnapshot[]> {
  return page.locator('[data-motion-state]').evaluateAll(targets => {
    const seconds = (value: string): number => {
      const first = value.split(',')[0]?.trim() ?? '0s';
      const amount = Number.parseFloat(first);
      return first.endsWith('ms') ? amount / 1000 : amount;
    };
    const translateY = (value: string): number => value === 'none' ? 0 : new DOMMatrixReadOnly(value).m42;
    return targets.map(node => {
      const target = node as HTMLElement;
      const style = getComputedStyle(target);
      return {
        key: target.dataset.motionTestKey!,
        kind: target.dataset.motionTarget as 'repeated' | 'expressive',
        state: target.dataset.motionState ?? null,
        transform: style.transform,
        translateY: translateY(style.transform),
        opacity: style.opacity,
        filter: style.filter,
        transitionDurationS: seconds(style.transitionDuration),
        offset: {
          top: target.offsetTop,
          left: target.offsetLeft,
          width: target.offsetWidth,
          height: target.offsetHeight,
        },
      };
    });
  });
}

export async function photoSnapshots(page: Page): Promise<HarnessPhotoSnapshot[]> {
  return page.locator('.photo-mat, .photo-mat img').evaluateAll(nodes =>
    nodes.map((node, index) => {
      const element = node as HTMLElement;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        key: `${element.matches('img') ? 'photo' : 'mat'}-${Math.floor(index / 2)}`,
        tag: element.tagName.toLowerCase(),
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        offset: {
          top: element.offsetTop,
          left: element.offsetLeft,
          width: element.offsetWidth,
          height: element.offsetHeight,
        },
        opacity: style.opacity,
        filter: style.filter,
        transform: style.transform,
        background: style.backgroundColor,
      };
    }),
  );
}

export async function revealAll(page: Page): Promise<number> {
  return page.evaluate(() => {
    const harness = (window as unknown as { __motionHarness: { reveal(keys?: string[]): number } }).__motionHarness;
    return harness.reveal();
  });
}

export async function revealOne(page: Page, key: string): Promise<number> {
  return page.evaluate(targetKey => {
    const harness = (window as unknown as { __motionHarness: { reveal(keys?: string[]): number } }).__motionHarness;
    return harness.reveal([targetKey]);
  }, key);
}

export async function transitionEvents(page: Page): Promise<HarnessTransitionEvent[]> {
  return page.evaluate(() => {
    const harness = (window as unknown as { __motionHarness: { transitions: HarnessTransitionEvent[] } }).__motionHarness;
    return harness.transitions;
  });
}

export async function interactionEvents(page: Page): Promise<HarnessInteraction[]> {
  return page.evaluate(() => {
    const harness = (window as unknown as { __motionHarness: { interactions: HarnessInteraction[] } }).__motionHarness;
    return harness.interactions;
  });
}
