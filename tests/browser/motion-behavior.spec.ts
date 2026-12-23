import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  installControlledObserver,
  interactionEvents,
  photoSnapshots,
  revealAll,
  revealOne,
  targetSnapshots,
  transitionEvents,
  waitForMotionEntry,
  type HarnessPhotoSnapshot,
  type HarnessTargetSnapshot,
  type HarnessTransitionEvent,
} from './motion-harness';
import { extremeSlots, extremesOrigin, releaseOrigin, sourcePath } from './fixtures';
import { phoneViewportPx } from './checks';

const tallSlot = extremeSlots.find(slot => slot.shape === 'tall')!;
const actionSelector = 'a[href], button, input, select, textarea, summary, [role="button"], [role="link"]';
const measuredRoutes = [
  { name: 'gallery', path: '/' },
  { name: 'detail', path: `/bag/${tallSlot.id}` },
  { name: 'owner', path: '/owner' },
] as const;

test.use({ viewport: { width: phoneViewportPx, height: 640 }, baseURL: extremesOrigin, hasTouch: true });

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const request = route.request();
    const origin = new URL(request.url()).origin;
    const local = origin === extremesOrigin || origin === releaseOrigin;
    return request.method() === 'GET' && local ? route.continue() : route.abort();
  });
});

function closeTo(actual: number, expected: number, label: string, tolerance = 0.15): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} is within ${tolerance} of ${expected}`).toBeLessThanOrEqual(tolerance);
}

function expectStaticPhotos(samples: HarnessPhotoSnapshot[], label: string): void {
  for (const sample of samples) {
    expect(sample.opacity, `${label} ${sample.key}: opacity`).toBe('1');
    expect(sample.filter, `${label} ${sample.key}: filter`).toBe('none');
    expect(sample.transform, `${label} ${sample.key}: transform`).toBe('none');
    if (sample.tag === 'div') expect(sample.background, `${label} ${sample.key}: opaque mat`).toBe('rgb(241, 238, 232)');
  }
}

function expectSamePhotoPresentation(
  before: HarnessPhotoSnapshot[],
  after: HarnessPhotoSnapshot[],
  label: string,
): void {
  expect(after.map(sample => sample.key), `${label}: same photo/mat nodes`).toEqual(before.map(sample => sample.key));
  for (const [index, sample] of after.entries()) {
    const first = before[index];
    expect(sample.rect, `${label} ${sample.key}: painted geometry`).toEqual(first.rect);
    expect(sample.offset, `${label} ${sample.key}: reserved geometry`).toEqual(first.offset);
    expect(sample.opacity, `${label} ${sample.key}: opacity`).toBe(first.opacity);
    expect(sample.filter, `${label} ${sample.key}: filter`).toBe(first.filter);
    expect(sample.transform, `${label} ${sample.key}: transform`).toBe(first.transform);
    expect(sample.background, `${label} ${sample.key}: mat/background`).toBe(first.background);
  }
}

function byKey(events: HarnessTransitionEvent[], key: string, phase: HarnessTransitionEvent['phase']): HarnessTransitionEvent[] {
  return events.filter(event => event.key === key && event.phase === phase);
}

async function waitForTransitionCount(page: Page, phase: string, count: number): Promise<void> {
  await page.waitForFunction(
    ({ wantedPhase, wantedCount }) => {
      const harness = (window as unknown as {
        __motionHarness: { transitions: { phase: string }[] };
      }).__motionHarness;
      return harness.transitions.filter(event => event.phase === wantedPhase).length >= wantedCount;
    },
    { wantedPhase: phase, wantedCount: count },
  );
}

for (const route of measuredRoutes) {
  test(`normal motion records one bounded reveal per eligible target on the ${route.name}`, async ({ page }) => {
    await installControlledObserver(page);
    await page.goto(route.path);
    await waitForMotionEntry(page);

    const before = await targetSnapshots(page);
    const repeated = before.filter(target => target.kind === 'repeated');
    const expressive = before.filter(target => target.kind === 'expressive');
    expect(repeated.length, `${route.name}: repeated targets`).toBeGreaterThan(0);
    expect(expressive, `${route.name}: exactly one expressive target`).toHaveLength(1);
    expect(before.every(target => target.state === 'entry'), `${route.name}: starts in entry state`).toBe(true);
    for (const target of repeated) {
      closeTo(target.translateY, 6, `${route.name} ${target.key} repeated start`);
      expect(target.transitionDurationS, `${route.name} ${target.key}: entry does not animate into place`).toBe(0);
      expect(target.opacity).toBe('1');
      expect(target.filter).toBe('none');
    }
    closeTo(expressive[0].translateY, 16, `${route.name} expressive start`);
    expect(expressive[0].transitionDurationS, `${route.name}: expressive entry does not animate into place`).toBe(0);

    const photosBefore = await photoSnapshots(page);
    expectStaticPhotos(photosBefore, `${route.name} before reveal`);
    const triggerTime = await page.evaluate(() => performance.now());
    expect(await revealAll(page), `${route.name}: every selected target was observed`).toBe(before.length);

    const afterTrigger = await targetSnapshots(page);
    for (const target of afterTrigger) {
      const duration = target.kind === 'repeated' ? 0.18 : 0.42;
      closeTo(target.transitionDurationS, duration, `${route.name} ${target.key} computed duration`, 0.0001);
      expect(target.state).toBe('revealed');
      expect(target.opacity).toBe('1');
      expect(target.filter).toBe('none');
    }

    await waitForTransitionCount(page, 'transitionstart', before.length);
    await page.waitForTimeout(70);
    const photosDuring = await photoSnapshots(page);
    expectSamePhotoPresentation(photosBefore, photosDuring, `${route.name} during reveal`);

    await waitForTransitionCount(page, 'transitionend', before.length);
    const after = await targetSnapshots(page);
    const photosAfter = await photoSnapshots(page);
    expectSamePhotoPresentation(photosBefore, photosAfter, `${route.name} after reveal`);

    const events = await transitionEvents(page);
    expect(events.filter(event => event.phase === 'transitioncancel'), `${route.name}: no cancelled run`).toEqual([]);
    for (const target of before) {
      const runs = byKey(events, target.key, 'transitionrun');
      const starts = byKey(events, target.key, 'transitionstart');
      const ends = byKey(events, target.key, 'transitionend');
      expect(runs, `${route.name} ${target.key}: one run`).toHaveLength(1);
      expect(starts, `${route.name} ${target.key}: one start`).toHaveLength(1);
      expect(ends, `${route.name} ${target.key}: one end`).toHaveLength(1);
      expect(ends[0].property).toBe('transform');
      const duration = target.kind === 'repeated' ? 0.18 : 0.42;
      closeTo(ends[0].elapsedTimeS, duration, `${route.name} ${target.key} elapsed time`, 0.0001);
      closeTo(ends[0].transitionDurationS, duration, `${route.name} ${target.key} computed end duration`, 0.0001);
      expect(ends[0].opacity).toBe('1');
      expect(ends[0].filter).toBe('none');

      const final = after.find(sample => sample.key === target.key)!;
      closeTo(final.translateY, 0, `${route.name} ${target.key} final transform`, 0.01);
      expect(final.offset, `${route.name} ${target.key}: final layout space stays reserved`).toEqual(target.offset);
    }

    await page.waitForTimeout(50);
    const shiftReport = await page.evaluate(start => {
      const harness = (window as unknown as {
        __motionHarness: {
          layoutShiftSupported: boolean;
          shifts: { value: number; startTime: number; hadRecentInput: boolean }[];
        };
      }).__motionHarness;
      return {
        supported: harness.layoutShiftSupported,
        entries: harness.shifts.filter(entry => entry.startTime >= start),
      };
    }, triggerTime);
    expect(shiftReport.supported, `${route.name}: LayoutShift entries are observable`).toBe(true);
    expect(shiftReport.entries, `${route.name}: zero layout shift attributable to motion`).toEqual([]);

    const eventCount = events.length;
    await page.evaluate(() => {
      const harness = (window as unknown as {
        __motionHarness: { staleNotify(isIntersecting: boolean): void };
      }).__motionHarness;
      harness.staleNotify(false);
      harness.staleNotify(true);
      scrollTo(0, document.documentElement.scrollHeight);
      scrollTo(0, 0);
    });
    await page.waitForTimeout(450);
    expect((await transitionEvents(page)).length, `${route.name}: reverse visibility and scroll do not replay`).toBe(eventCount);

    const report = {
      route: route.path,
      repeated: repeated.map(target => ({ key: target.key, startPx: target.translateY, durationMs: 180 })),
      expressive: { key: expressive[0].key, startPx: expressive[0].translateY, durationMs: 420 },
      transitionEvents: events,
      layoutShifts: shiftReport.entries,
      photos: photosAfter,
    };
    await test.info().attach(`${route.name}-normal-motion.json`, {
      body: JSON.stringify(report, null, 2),
      contentType: 'application/json',
    });
    console.log(
      `${route.name}: ${repeated.length} repeated × 180ms from 6px; 1 expressive × 420ms from 16px; ` +
      `layout-shift 0; photo/mat samples ${photosAfter.length}`,
    );
  });
}

interface ControlRecord {
  controlKey: string;
  targetKey: string;
  tag: string;
  type: string;
  name: string;
}

async function controlsOnPage(page: Page): Promise<ControlRecord[]> {
  return page.locator(actionSelector).evaluateAll(nodes => nodes.map(node => {
    const control = node as HTMLElement;
    const target = control.closest<HTMLElement>('[data-motion-state="entry"]') ??
      control.querySelector<HTMLElement>('[data-motion-state="entry"]');
    if (!target) throw new Error(`No pending motion target is associated with ${control.outerHTML}.`);
    const input = control instanceof HTMLInputElement ? control : null;
    const labels = input?.labels;
    return {
      controlKey: control.dataset.motionControlKey!,
      targetKey: target.dataset.motionTestKey!,
      tag: control.tagName.toLowerCase(),
      type: input?.type ?? '',
      name: (control.getAttribute('aria-label') ?? labels?.[0]?.textContent ?? control.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
    };
  }));
}

async function waitForTargetPhase(page: Page, key: string, phase: string): Promise<void> {
  await page.waitForFunction(
    ({ targetKey, wantedPhase }) => {
      const harness = (window as unknown as {
        __motionHarness: { transitions: { key: string; phase: string }[] };
      }).__motionHarness;
      return harness.transitions.some(event => event.key === targetKey && event.phase === wantedPhase);
    },
    { targetKey: key, wantedPhase: phase },
  );
}

async function assertInteractionDuringTransition(
  page: Page,
  control: ControlRecord,
  interactionType: 'click' | 'keydown',
): Promise<void> {
  await waitForTargetPhase(page, control.targetKey, 'transitionend');
  const transitions = await transitionEvents(page);
  const start = byKey(transitions, control.targetKey, 'transitionstart')[0];
  const end = byKey(transitions, control.targetKey, 'transitionend')[0];
  const interactions = (await interactionEvents(page)).filter(
    event => event.controlKey === control.controlKey && event.type === interactionType,
  );
  expect(interactions.length, `${control.name}: received a trusted ${interactionType}`).toBeGreaterThan(0);
  const during = interactions.find(event => event.timeStamp >= start.timeStamp && event.timeStamp <= end.timeStamp);
  expect(during, `${control.name}: ${interactionType} arrived while its 180ms transition was active`).toBeDefined();
  expect(during?.trusted, `${control.name}: browser-generated interaction`).toBe(true);
}

async function prepareControlPage(page: Page, path: string): Promise<ControlRecord[]> {
  await page.goto(path);
  await waitForMotionEntry(page);
  const controls = await controlsOnPage(page);
  expect(new Set(controls.map(control => control.targetKey)).size, `${path}: one pending target per action`).toBe(controls.length);
  return controls;
}

for (const mode of ['pointer', 'keyboard'] as const) {
  test(`every visible action remains ${mode}-operable during its repeated transition`, async ({ page }) => {
    await installControlledObserver(page, { preventAnchorNavigation: true });
    // This check is about operability, not copying. A real headless-Chrome clipboard write
    // can leave a later page's file chooser unopened, so Copy link gets a resolved stand-in;
    // the connected-screen suite exercises the real clipboard.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
    });
    const exercised: string[] = [];

    for (const route of measuredRoutes) {
      const controls = await prepareControlPage(page, route.path);
      for (const control of controls) {
        const locator = page.locator(`[data-motion-control-key="${control.controlKey}"]`);
        await locator.scrollIntoViewIfNeeded();
        await expect(locator, `${route.name} ${control.name}: visible`).toBeVisible();
        await expect(locator, `${route.name} ${control.name}: enabled`).toBeEnabled();

        if (mode === 'keyboard') {
          await locator.focus();
          await expect(locator).toBeFocused();
        }
        expect(await revealOne(page, control.targetKey), `${control.name}: target was pending`).toBe(1);
        await waitForTargetPhase(page, control.targetKey, 'transitionstart');

        if (mode === 'pointer') {
          const box = await locator.boundingBox();
          if (!box) throw new Error(`${control.name} has no pointer box.`);
          if (control.type === 'file') {
            const chooserPromise = page.waitForEvent('filechooser', { timeout: 5000 });
            // Confirm the pointer lands on the file input itself. This page round trip also lets
            // the transition's first frame paint: a click in the same frame as transitionstart
            // occasionally opened no chooser in headless Chrome. The click still has to fall
            // inside the transition, which assertInteractionDuringTransition checks below.
            const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 120) ?? 'nothing',
              [box.x + box.width / 2, box.y + box.height / 2] as const);
            expect(hit, `${control.name}: pointer target`).toMatch(/^<input[^>]*type="file"/);
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            const chooser = await chooserPromise;
            await chooser.setFiles(sourcePath(extremeSlots[0]));
          } else {
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          }
          await assertInteractionDuringTransition(page, control, 'click');
        } else if (control.type === 'file') {
          const chooserPromise = page.waitForEvent('filechooser');
          await page.keyboard.press('Space');
          const chooser = await chooserPromise;
          await chooser.setFiles(sourcePath(extremeSlots[0]));
          await assertInteractionDuringTransition(page, control, 'click');
        } else if (control.tag === 'input') {
          await page.keyboard.type('x');
          await assertInteractionDuringTransition(page, control, 'keydown');
        } else {
          await page.keyboard.press('Enter');
          await assertInteractionDuringTransition(page, control, 'click');
        }
        exercised.push(`${route.name}: ${control.name || `${control.tag} ${control.type}`} (${mode})`);
      }
    }

    expect(exercised.length).toBeGreaterThan(0);
    console.log(`${mode} controls during transitions: ${exercised.join(' | ')}`);
  });
}

async function expectFailOpen(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Gallery' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/motion-capable/);
  await expect(page.locator('[data-motion-state]')).toHaveCount(0);
  const result = await page.evaluate(() => {
    const targets = [...document.querySelectorAll<HTMLElement>('[data-motion-target]')].map(target => {
      const style = getComputedStyle(target);
      return {
        visibility: style.visibility,
        opacity: style.opacity,
        transform: style.transform,
        transitionDuration: style.transitionDuration,
      };
    });
    const controls = [...document.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [role="button"], [role="link"]',
    )].map(control => ({
      disabled: control instanceof HTMLButtonElement || control instanceof HTMLInputElement ? control.disabled : false,
      visibility: getComputedStyle(control).visibility,
      pointerEvents: getComputedStyle(control).pointerEvents,
      box: [control.getBoundingClientRect().width, control.getBoundingClientRect().height],
    }));
    return { targets, controls };
  });
  expect(result.targets.every(target =>
    target.visibility === 'visible' &&
    target.opacity === '1' &&
    target.transform === 'none' &&
    target.transitionDuration === '0s',
  )).toBe(true);
  expect(result.controls.every(control =>
    !control.disabled &&
    control.visibility === 'visible' &&
    control.pointerEvents !== 'none' &&
    control.box[0] >= 44 &&
    control.box[1] >= 44,
  )).toBe(true);
}

test('blocking the optional motion module leaves the rendered app final-visible', async ({ page }) => {
  let blocked = 0;
  await page.route('**/src/motion-enhancement.ts*', route => {
    blocked++;
    return route.abort('blockedbyclient');
  });
  await page.goto('/');
  await expect.poll(() => blocked, { message: 'the optional motion module request was blocked' }).toBeGreaterThan(0);
  await expectFailOpen(page);
});

test('missing IntersectionObserver leaves the rendered app final-visible', async ({ page }) => {
  await page.addInitScript(() => {
    let reads = 0;
    Object.defineProperty(window, '__observerReads', { get: () => reads });
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      get() {
        reads++;
        return undefined;
      },
    });
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __observerReads: number }).__observerReads,
  )).toBeGreaterThan(0);
  await expectFailOpen(page);
});

test('observer construction failure leaves no capability or entry markers', async ({ page }) => {
  await page.addInitScript(() => {
    let constructions = 0;
    class BrokenObserver {
      constructor() {
        constructions++;
        throw new Error('construction failure under test');
      }
    }
    Object.defineProperty(window, '__observerConstructions', { get: () => constructions });
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: BrokenObserver });
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __observerConstructions: number }).__observerConstructions,
  )).toBe(1);
  await expectFailOpen(page);
});

test('observer callback failure disconnects and restores every target', async ({ page }) => {
  await page.addInitScript(() => {
    const state = { callbackCount: 0, disconnectCount: 0, observeCount: 0 };
    class CallbackFailureObserver {
      private scheduled = false;
      private readonly targets: Element[] = [];
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(target: Element): void {
        state.observeCount++;
        this.targets.push(target);
        if (this.scheduled) return;
        this.scheduled = true;
        queueMicrotask(() => {
          state.callbackCount++;
          this.callback(
            this.targets.map(entryTarget => ({ isIntersecting: true, target: entryTarget }) as unknown as IntersectionObserverEntry),
            this as unknown as IntersectionObserver,
          );
        });
      }
      unobserve(): void { throw new Error('callback failure under test'); }
      disconnect(): void { state.disconnectCount++; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '0px 0px -8% 0px';
      readonly thresholds = [0.01];
    }
    Object.defineProperty(window, '__callbackFailureState', { value: state });
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: CallbackFailureObserver });
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __callbackFailureState: { disconnectCount: number } }).__callbackFailureState.disconnectCount,
  )).toBe(1);
  const state = await page.evaluate(() =>
    (window as unknown as {
      __callbackFailureState: { callbackCount: number; disconnectCount: number; observeCount: number };
    }).__callbackFailureState,
  );
  expect(state.callbackCount).toBe(1);
  expect(state.observeCount).toBeGreaterThan(0);
  expect(state.disconnectCount).toBe(1);
  await expectFailOpen(page);
});

test('switching to reduced motion while a reveal is pending finishes everything immediately', async ({ page }) => {
  await installControlledObserver(page);
  await page.goto('/');
  await waitForMotionEntry(page);
  const before = await targetSnapshots(page);
  const repeated = before.find(target => target.kind === 'repeated')!;
  expect(await revealOne(page, repeated.key)).toBe(1);
  await waitForTargetPhase(page, repeated.key, 'transitionstart');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).not.toHaveClass(/motion-capable/);
  await expect(page.locator('[data-motion-state]')).toHaveCount(0);
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const final = await page.locator('[data-motion-target]').evaluateAll(targets => targets.map(target => {
    const style = getComputedStyle(target);
    return { opacity: style.opacity, transform: style.transform, transition: style.transitionDuration };
  }));
  expect(final.every(target => target.opacity === '1' && target.transform === 'none' && target.transition === '0s')).toBe(true);
  const observer = await page.evaluate(() => {
    const harness = (window as unknown as {
      __motionHarness: { observers: { disconnectCount: number }[] };
    }).__motionHarness;
    return { disconnectCount: harness.observers[0].disconnectCount };
  });
  expect(observer.disconnectCount).toBe(1);
});

test('a completed production-preview route does not replay after Back returns to it', async ({ page }) => {
  await installControlledObserver(page);
  await page.goto(`${releaseOrigin}/owner`);
  await waitForMotionEntry(page);
  const selected = await targetSnapshots(page);
  expect(await revealAll(page)).toBe(selected.length);
  await waitForTransitionCount(page, 'transitionend', selected.length);
  const initialEvents = (await transitionEvents(page)).length;

  await page.getByRole('link', { name: 'Back to gallery' }).click();
  await expect(page.getByRole('heading', { name: 'Gallery' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Owner' })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('html')).not.toHaveClass(/motion-capable/);
  await expect(page.locator('[data-motion-state]')).toHaveCount(0);
  const returnState = await page.evaluate(() => {
    const harness = (window as unknown as {
      __motionHarness: {
        transitions: unknown[];
        pageShows: { persisted: boolean }[];
      };
    }).__motionHarness;
    return { events: harness.transitions.length, pageShows: harness.pageShows };
  });
  expect(
    [0, initialEvents],
    'a fresh reconstruction has no transition events; a cached entry retains only its original events',
  ).toContain(returnState.events);
  console.log(`route return: ${returnState.events} transition events; pageshow persisted ${returnState.pageShows.some(show => show.persisted)}`);
});

test('wheel, keyboard, touch-source and focus-driven scrolling remain native and non-parallax', async ({ page, context }) => {
  await installControlledObserver(page);
  await page.goto('/');
  await waitForMotionEntry(page);

  const staticScrollState = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const dispatch = (event: Event): boolean => {
      document.scrollingElement?.dispatchEvent(event);
      return event.defaultPrevented;
    };
    return {
      root: { behavior: root.scrollBehavior, snap: root.scrollSnapType, overflow: root.overflowY },
      body: { behavior: body.scrollBehavior, snap: body.scrollSnapType, overflow: body.overflowY },
      prevented: {
        wheel: dispatch(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 })),
        touch: dispatch(new Event('touchmove', { bubbles: true, cancelable: true })),
        keyboard: dispatch(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'PageDown' })),
      },
    };
  });
  expect(staticScrollState.root.behavior).toBe('auto');
  expect(staticScrollState.body.behavior).toBe('auto');
  expect(staticScrollState.root.snap).toBe('none');
  expect(staticScrollState.body.snap).toBe('none');
  expect([staticScrollState.root.overflow, staticScrollState.body.overflow]).not.toContain('hidden');
  expect(staticScrollState.prevented).toEqual({ wheel: false, touch: false, keyboard: false });

  const firstPhoto = page.locator('.photo-mat img').first();
  const beforePhoto = await firstPhoto.evaluate(image => {
    const rect = image.getBoundingClientRect();
    const style = getComputedStyle(image);
    return {
      documentY: rect.top + scrollY,
      width: rect.width,
      height: rect.height,
      transform: style.transform,
      opacity: style.opacity,
      filter: style.filter,
    };
  });

  await page.evaluate(() => scrollTo(0, 0));
  await page.mouse.move(160, 320);
  await page.mouse.wheel(0, 450);
  await expect.poll(() => page.evaluate(() => scrollY), { message: 'wheel advances native scroll' }).toBeGreaterThan(0);
  const wheelY = await page.evaluate(() => scrollY);
  await page.waitForTimeout(200);
  closeTo(await page.evaluate(() => scrollY), wheelY, 'wheel position is not snapped or forced', 2);

  const afterWheelPhoto = await firstPhoto.evaluate(image => {
    const rect = image.getBoundingClientRect();
    const style = getComputedStyle(image);
    return {
      documentY: rect.top + scrollY,
      width: rect.width,
      height: rect.height,
      transform: style.transform,
      opacity: style.opacity,
      filter: style.filter,
    };
  });
  closeTo(afterWheelPhoto.documentY, beforePhoto.documentY, 'photo has no parallax', 0.1);
  closeTo(afterWheelPhoto.width, beforePhoto.width, 'photo width while scrolling', 0.1);
  closeTo(afterWheelPhoto.height, beforePhoto.height, 'photo height while scrolling', 0.1);
  expect(afterWheelPhoto.transform).toBe('none');
  expect(afterWheelPhoto.opacity).toBe('1');
  expect(afterWheelPhoto.filter).toBe('none');

  await page.evaluate(() => scrollTo(0, 0));
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.evaluate(() => scrollY), { message: 'PageDown advances native scroll' }).toBeGreaterThan(0);
  const keyboardY = await page.evaluate(() => scrollY);

  await page.evaluate(() => scrollTo(0, 250));
  const touchStart = await page.evaluate(() => scrollY);
  const client = await context.newCDPSession(page);
  await client.send('Input.synthesizeScrollGesture', {
    x: 160,
    y: 420,
    yDistance: -260,
    speed: 800,
    gestureSourceType: 'touch',
  });
  await expect.poll(() => page.evaluate(() => scrollY), { message: 'touch-source gesture changes native scroll' }).not.toBe(touchStart);
  const touchY = await page.evaluate(() => scrollY);

  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('link', { name: tallSlot.name, exact: true }).focus();
  await expect.poll(() => page.evaluate(() => scrollY), { message: 'focus-driven browser scrolling reaches the last card' }).toBeGreaterThan(0);
  const focusY = await page.evaluate(() => scrollY);

  console.log(`native scroll positions: wheel ${wheelY}px; keyboard ${keyboardY}px; touch-source ${touchY}px; focus-driven ${focusY}px`);
});

test('the dependency lock and built assets contain no animation runtime', () => {
  const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const packageLock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
    packages?: Record<string, unknown>;
  };
  const runtimePackage = /^(?:framer-motion|motion|gsap|animejs|lottie-web|@lottiefiles\/.*|@motionone\/.*|react-spring|@react-spring\/.*|popmotion|velocity-animate)$/;
  const declared = [...Object.keys(packageJson.dependencies ?? {}), ...Object.keys(packageJson.devDependencies ?? {})];
  expect(declared.filter(name => runtimePackage.test(name)), 'declared animation runtimes').toEqual([]);

  const locked = Object.keys(packageLock.packages ?? {})
    .filter(path => path.includes('node_modules/'))
    .map(path => path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length));
  expect(locked.filter(name => runtimePackage.test(name)), 'locked animation runtimes').toEqual([]);

  const sourceImports: string[] = [];
  for (const root of ['src', 'practice']) {
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
      const path = join(entry.parentPath, entry.name);
      const source = readFileSync(path, 'utf8');
      for (const match of source.matchAll(/(?:from\s+|import\s*\()(['"])([^'"]+)\1/g)) sourceImports.push(match[2]);
    }
  }
  expect(sourceImports.filter(specifier => runtimePackage.test(specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')))).toEqual([]);

  const forbiddenBuiltMarkers = [/framer-motion/i, /\bgsap\b/i, /animejs/i, /lottie-web/i, /@motionone\//i, /react-spring/i, /\bpopmotion\b/i];
  const builtHits: string[] = [];
  for (const entry of readdirSync('dist', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|css|html)$/.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    const text = readFileSync(path, 'utf8');
    if (forbiddenBuiltMarkers.some(marker => marker.test(text))) builtHits.push(path);
  }
  expect(builtHits, 'built animation runtime markers').toEqual([]);
  console.log(`dependency graph: ${declared.length} declared packages, ${locked.length} locked packages, 0 animation runtimes`);
});
