import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ImageSource } from './image-source';

/**
 * Reusable layout and accessibility measurements for the showcase screens.
 *
 * Every function reports what the browser actually computed or laid out: composited
 * colours, laid-out boxes, real scroll widths and real animation state. Nothing here
 * asserts a CSS declaration or a design token, so the same checks keep their meaning when
 * Class 5 points them at the connected gallery, detail and owner screens.
 */

/** Requirement 6.4: catalogue text and control labels. */
export const textContrastMinimum = 4.5;
/** Non-text contrast for a focus indicator (WCAG 1.4.11), reported beside the text ratios. */
export const focusIndicatorMinimum = 3;
/** Requirement 6.6. */
export const targetMinimumPx = 44;
/** Requirement 6.5. */
export const phoneViewportPx = 320;

export interface ContrastSample {
  where: string;
  text: string;
  ratio: number;
  foreground: string;
  background: string;
  fontPx: number;
  fontWeight: string;
  layeredBackgroundImage: boolean;
}

export interface TargetSample {
  where: string;
  name: string;
  widthPx: number;
  heightPx: number;
  /** Computed minimums of a file input's own button, which has no scriptable box. */
  innerButtonMin: string | null;
}

export interface FitSample {
  documentScrollWidthPx: number;
  bodyScrollWidthPx: number;
  viewportWidthPx: number;
  rootFontPx: number;
  widestRightEdges: { where: string; rightPx: number }[];
}

export interface MotionSample {
  where: string;
  targetKind: string | null;
  targetState: string | null;
  animationName: string;
  animationDurationS: number;
  animationIterationCount: string;
  transitionProperty: string;
  transitionDurationS: number;
  transitionTimingFunction: string;
}

export interface MotionReport {
  running: number;
  declared: MotionSample[];
  scrollBehavior: string;
  rootScrollSnapType: string;
  bodyScrollSnapType: string;
  rootOverflowY: string;
  bodyOverflowY: string;
}

export interface DecorationSample {
  where: string;
  ariaHidden: boolean;
  focusable: boolean;
  pointerEvents: string;
  overlaps: string[];
}

export interface ScreenMeasurement {
  fit: FitSample;
  contrast: ContrastSample[];
  targets: TargetSample[];
  decorations: DecorationSample[];
  motion: MotionReport;
}

export interface FocusStep {
  order: number;
  where: string;
  role: string;
  name: string;
  outline: string;
  outlineWidthPx: number;
  outlineContrast: number;
  fullyVisible: boolean;
}

export interface PhotoRender {
  src: string;
  complete: boolean;
  naturalSize: number[];
  boxSize: number[];
  ratioErrorPx: number;
  objectFit: string;
  imageOrientation: string;
  withinViewport: boolean;
  mat: {
    background: string;
    backgroundAlpha: number;
    boxSize: number[];
  };
  effects: { where: string; property: string; value: string }[];
  /** Hit-tested points inside the viewport, out of nine across the photo. */
  pointsTested: number;
  coveredBy: string[];
  overlappedBy: string[];
}

/**
 * One pass over the rendered page. The helpers live inside the browser callback so the
 * whole measurement is type-checked with the DOM library.
 */
export async function measureScreen(page: Page): Promise<ScreenMeasurement> {
  return page.evaluate(() => {
    const describe = (node: Element): string => {
      const classes = node.getAttribute('class');
      return (
        node.tagName.toLowerCase() +
        (classes ? `.${classes.trim().split(/\s+/).join('.')}` : '') +
        (node.id ? `#${node.id}` : '')
      );
    };
    const visible = (node: Element): boolean => {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return false;
      for (let at: Element | null = node; at; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false;
      }
      return !node.closest('[hidden]');
    };
    const ownText = (node: Element): string =>
      [...node.childNodes]
        .filter(child => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())
        .map(child => child.textContent?.trim())
        .join(' ');

    // WCAG relative luminance over the real composited colours.
    type Colour = [number, number, number, number];
    const parse = (value: string): Colour => {
      const parts = (value.match(/[\d.]+/g) ?? []).map(Number);
      if (parts.length < 3) return [0, 0, 0, 0];
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
    };
    // Source-over compositing. Transparent over transparent stays transparent, so the
    // walk up the tree keeps looking for the colour a reader actually sees behind the text.
    const over = (top: Colour, bottom: Colour): Colour => {
      if (top[3] >= 1) return top;
      const alpha = top[3] + bottom[3] * (1 - top[3]);
      if (alpha === 0) return [0, 0, 0, 0];
      const mix = (index: number): number =>
        (top[index] * top[3] + bottom[index] * bottom[3] * (1 - top[3])) / alpha;
      return [mix(0), mix(1), mix(2), alpha];
    };
    const channel = (value: number): number => {
      const unit = value / 255;
      return unit <= 0.03928 ? unit / 12.92 : Math.pow((unit + 0.055) / 1.055, 2.4);
    };
    const luminance = (colour: Colour): number =>
      0.2126 * channel(colour[0]) + 0.7152 * channel(colour[1]) + 0.0722 * channel(colour[2]);
    const contrast = (a: Colour, b: Colour): number => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100;
    };
    // The page's colour field sits on the root as gradients, which background-color cannot
    // describe. The stylesheet lists each tone it can reach in --backdrop-tones; text whose
    // backdrop shows through to the root is measured over the root colour and every tone.
    const rootTones: Colour[] = getComputedStyle(document.documentElement).getPropertyValue('--backdrop-tones')
      .split(/\)\s*,/).map(part => part.trim()).filter(Boolean).map(part => parse(part.endsWith(')') ? part : `${part})`));
    const backdrops = (node: Element): Colour[] => {
      let colour: Colour = [0, 0, 0, 0];
      for (let at: Element | null = node; at; at = at.parentElement) {
        if (at === document.documentElement) {
          const root = parse(getComputedStyle(at).backgroundColor);
          return [root, ...rootTones].map(base => over(over(colour, base), [255, 255, 255, 1]));
        }
        colour = over(colour, parse(getComputedStyle(at).backgroundColor));
        if (colour[3] >= 1) return [colour];
      }
      return [over(colour, [255, 255, 255, 1])];
    };
    const show = (colour: Colour): string => `rgb(${colour.slice(0, 3).map(Math.round).join(' ')})`;
    const round = (value: number, places = 1): number => {
      const scale = Math.pow(10, places);
      return Math.round(value * scale) / scale;
    };
    const seconds = (value: string): number =>
      Math.max(
        0,
        ...value.split(',').map(part => {
          const amount = parseFloat(part);
          if (!Number.isFinite(amount)) return 0;
          return part.includes('ms') ? amount / 1000 : amount;
        }),
      );
    const labelled = (node: Element): string => {
      const labels =
        node instanceof HTMLInputElement || node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement
          ? node.labels
          : null;
      const ids = node.getAttribute('aria-labelledby');
      const referenced = ids
        ? ids
            .split(/\s+/)
            .map(id => document.getElementById(id)?.textContent ?? '')
            .join(' ')
        : null;
      const name =
        node.getAttribute('aria-label') ?? referenced ?? labels?.[0]?.textContent ?? node.textContent ?? '';
      return name.replace(/\s+/g, ' ').trim().slice(0, 48);
    };
    const overlapping = (box: DOMRect, area: DOMRect): boolean =>
      box.left < area.right && area.left < box.right && box.top < area.bottom && area.top < box.bottom;

    const body = [...document.querySelectorAll('body *')];
    const shown = body.filter(visible);

    const contrastSamples: ContrastSample[] = [];
    const sampleContrast = (node: Element, pseudo: string | null, text: string): void => {
      const style = getComputedStyle(node, pseudo);
      // A pseudo-element paints its own background over whatever is behind its host. Of the
      // possible backdrops, keep the one that gives the lowest contrast.
      const candidates = backdrops(node).map(base => {
        const background = pseudo ? over(parse(style.backgroundColor), base) : base;
        const foreground = over(parse(style.color), background);
        return { background, foreground, ratio: contrast(foreground, background) };
      }).sort((a, b) => a.ratio - b.ratio);
      const { background, foreground } = candidates[0]!;
      contrastSamples.push({
        where: describe(node) + (pseudo ?? ''),
        text: text.length > 48 ? `${text.slice(0, 48)}…` : text,
        ratio: contrast(foreground, background),
        foreground: show(foreground),
        background: show(background),
        fontPx: round(parseFloat(style.fontSize)),
        fontWeight: style.fontWeight,
        layeredBackgroundImage: style.backgroundImage !== 'none',
      });
    };
    for (const node of shown) {
      const text = ownText(node);
      if (text) sampleContrast(node, null, text);
      // Controls paint their value and their own button text, neither of which is a text node.
      if (node.matches('input, textarea, select, button')) {
        const value = node instanceof HTMLInputElement ? node.value || node.placeholder : '';
        if (!text) sampleContrast(node, null, value || `(${node.tagName.toLowerCase()} text)`);
        if (node instanceof HTMLInputElement && node.type === 'file') {
          sampleContrast(node, '::file-selector-button', '(file button label)');
        }
      }
    }

    const actionSelector =
      'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
    const targets: TargetSample[] = shown
      .filter(node => node.matches(actionSelector))
      .map(node => {
        const box = node.getBoundingClientRect();
        const file = node instanceof HTMLInputElement && node.type === 'file';
        const button = file ? getComputedStyle(node, '::file-selector-button') : null;
        return {
          where: describe(node),
          name: labelled(node) || node.getAttribute('type') || '',
          widthPx: round(box.width),
          heightPx: round(box.height),
          innerButtonMin: button ? `${button.minInlineSize} x ${button.minBlockSize}` : null,
        };
      });

    const paints = (node: Element): boolean => node.tagName === 'IMG' || ownText(node) !== '';
    const decorations: DecorationSample[] = shown
      .filter(node => node.getAttribute('aria-hidden') === 'true' || getComputedStyle(node).clipPath !== 'none')
      .map(node => {
        const box = node.getBoundingClientRect();
        return {
          where: describe(node),
          ariaHidden: node.getAttribute('aria-hidden') === 'true',
          focusable: node.matches('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'),
          pointerEvents: getComputedStyle(node).pointerEvents,
          overlaps: shown
            .filter(
              other =>
                other !== node &&
                !node.contains(other) &&
                !other.contains(node) &&
                paints(other) &&
                overlapping(box, other.getBoundingClientRect()),
            )
            .map(describe),
        };
      });

    const declared: MotionSample[] = [];
    for (const node of [document.documentElement, document.body, ...body]) {
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(node, pseudo);
        if (pseudo && style.content === 'none') continue;
        const animationDurationS = seconds(style.animationDuration);
        const transitionDurationS = seconds(style.transitionDuration);
        if ((style.animationName !== 'none' && animationDurationS > 0) || transitionDurationS > 0) {
          declared.push({
            where: describe(node) + (pseudo ?? ''),
            targetKind: node.getAttribute('data-motion-target'),
            targetState: node.getAttribute('data-motion-state'),
            animationName: style.animationName,
            animationDurationS,
            animationIterationCount: style.animationIterationCount,
            transitionProperty: style.transitionProperty,
            transitionDurationS,
            transitionTimingFunction: style.transitionTimingFunction,
          });
        }
      }
    }

    const edges = shown
      .map(node => ({ where: describe(node), rightPx: round(node.getBoundingClientRect().right) }))
      .sort((a, b) => b.rightPx - a.rightPx);

    return {
      fit: {
        documentScrollWidthPx: document.documentElement.scrollWidth,
        bodyScrollWidthPx: document.body.scrollWidth,
        viewportWidthPx: document.documentElement.clientWidth,
        rootFontPx: parseFloat(getComputedStyle(document.documentElement).fontSize),
        widestRightEdges: edges.slice(0, 3),
      },
      contrast: contrastSamples,
      targets,
      decorations,
      motion: {
        running: document.getAnimations().length,
        declared,
        scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
        rootScrollSnapType: getComputedStyle(document.documentElement).scrollSnapType,
        bodyScrollSnapType: getComputedStyle(document.body).scrollSnapType,
        rootOverflowY: getComputedStyle(document.documentElement).overflowY,
        bodyOverflowY: getComputedStyle(document.body).overflowY,
      },
    };
  });
}

/**
 * Requirement 6.2. The rendered photo against the file it came from: same oriented pixel
 * dimensions, the source ratio in the laid-out box, no colour effect on the image or any
 * ancestor, and nothing painted or hit-tested over it.
 */
export async function measurePhoto(photo: Locator): Promise<PhotoRender> {
  return photo.evaluate(async (node: HTMLImageElement) => {
    const describe = (element: Element): string => {
      const classes = element.getAttribute('class');
      return element.tagName.toLowerCase() + (classes ? `.${classes.trim().split(/\s+/).join('.')}` : '');
    };
    const visible = (element: Element): boolean => {
      const area = element.getBoundingClientRect();
      return area.width > 0 && area.height > 0 && getComputedStyle(element).visibility !== 'hidden';
    };
    await node.decode();
    // Hit testing uses viewport coordinates, so bring the photo into view before reading
    // its box. A card further down the gallery is otherwise untestable.
    node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);

    const effects: { where: string; property: string; value: string }[] = [];
    for (let at: Element | null = node; at; at = at.parentElement) {
      const parent = getComputedStyle(at);
      const identity: [string, string, string][] = [
        ['filter', parent.filter, 'none'],
        ['backdropFilter', parent.backdropFilter, 'none'],
        ['mixBlendMode', parent.mixBlendMode, 'normal'],
        ['backgroundBlendMode', parent.backgroundBlendMode, 'normal'],
        ['opacity', parent.opacity, '1'],
        ['transform', parent.transform, 'none'],
        ['clipPath', parent.clipPath, 'none'],
        ['maskImage', parent.maskImage, 'none'],
      ];
      for (const [property, value, expected] of identity) {
        // A layered background (the page's colour field) reports one blend mode per layer.
        const values = property === 'backgroundBlendMode' ? value.split(/,\s*/) : [value];
        if (values.some(part => part !== expected)) effects.push({ where: describe(at), property, value });
      }
      for (const pseudo of ['::before', '::after']) {
        const generated = getComputedStyle(at, pseudo);
        if (generated.content !== 'none' && generated.position === 'absolute') {
          effects.push({ where: describe(at) + pseudo, property: 'content', value: generated.content });
        }
      }
    }

    const coveredBy: string[] = [];
    const points: [number, number][] = [
      [0.05, 0.05], [0.5, 0.05], [0.95, 0.05],
      [0.05, 0.5], [0.5, 0.5], [0.95, 0.5],
      [0.05, 0.95], [0.5, 0.95], [0.95, 0.95],
    ];
    let pointsTested = 0;
    for (const [fx, fy] of points) {
      const x = box.left + box.width * fx;
      const y = box.top + box.height * fy;
      if (x < 0 || y < 0 || x > document.documentElement.clientWidth || y > document.documentElement.clientHeight) {
        continue; // Outside the viewport: elementFromPoint cannot answer.
      }
      pointsTested++;
      const top = document.elementFromPoint(x, y);
      if (top !== node) coveredBy.push(`${top ? describe(top) : 'nothing'} at ${fx},${fy}`);
    }

    const overlappedBy = [...document.querySelectorAll('body *')]
      .filter(
        other =>
          other !== node &&
          !other.contains(node) &&
          !node.contains(other) &&
          visible(other) &&
          (() => {
            const area = other.getBoundingClientRect();
            return box.left < area.right && area.left < box.right && box.top < area.bottom && area.top < box.bottom;
          })(),
      )
      .map(describe);

    const mat = node.closest('.photo-mat');
    if (!(mat instanceof HTMLElement)) throw new Error('Photo is not inside its opaque mat.');
    const matBox = mat.getBoundingClientRect();
    const matBackground = getComputedStyle(mat).backgroundColor;
    const matParts = (matBackground.match(/[\d.]+/g) ?? []).map(Number);

    return {
      src: new URL(node.currentSrc).pathname,
      complete: node.complete,
      naturalSize: [node.naturalWidth, node.naturalHeight],
      boxSize: [Math.round(box.width * 100) / 100, Math.round(box.height * 100) / 100],
      ratioErrorPx: Math.round(Math.abs(box.height - (box.width * node.naturalHeight) / node.naturalWidth) * 1000) / 1000,
      objectFit: style.objectFit,
      imageOrientation: style.imageOrientation,
      withinViewport: box.left >= -0.5 && box.right <= document.documentElement.clientWidth + 0.5,
      mat: {
        background: matBackground,
        backgroundAlpha: matParts.length > 3 ? matParts[3] : 1,
        boxSize: [Math.round(matBox.width * 100) / 100, Math.round(matBox.height * 100) / 100],
      },
      effects,
      pointsTested,
      coveredBy,
      overlappedBy,
    };
  });
}

/**
 * Keyboard order, accessible name and the real focus indicator at each stop. Tab is
 * pressed from the start of the document, so Chrome reports genuine `:focus-visible`.
 */
export async function walkFocusOrder(page: Page, stops: number): Promise<FocusStep[]> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const steps: FocusStep[] = [];
  // One extra press absorbs a first Tab that only moves focus into the document.
  for (let order = 1; order <= stops + 1 && steps.length < stops; order++) {
    await page.keyboard.press('Tab');
    const step = await page.evaluate(() => {
      const node = document.activeElement;
      if (!node || node === document.body || node === document.documentElement) return null;
      type Colour = [number, number, number, number];
      const parse = (value: string): Colour => {
        const parts = (value.match(/[\d.]+/g) ?? []).map(Number);
        if (parts.length < 3) return [0, 0, 0, 0];
        return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
      };
      const over = (top: Colour, bottom: Colour): Colour => {
        if (top[3] >= 1) return top;
        const alpha = top[3] + bottom[3] * (1 - top[3]);
        if (alpha === 0) return [0, 0, 0, 0];
        const mix = (index: number): number =>
          (top[index] * top[3] + bottom[index] * bottom[3] * (1 - top[3])) / alpha;
        return [mix(0), mix(1), mix(2), alpha];
      };
      const channel = (value: number): number => {
        const unit = value / 255;
        return unit <= 0.03928 ? unit / 12.92 : Math.pow((unit + 0.055) / 1.055, 2.4);
      };
      const luminance = (colour: Colour): number =>
        0.2126 * channel(colour[0]) + 0.7152 * channel(colour[1]) + 0.0722 * channel(colour[2]);
      const contrast = (a: Colour, b: Colour): number => {
        const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100;
      };
      const backdrop = (element: Element): Colour => {
        let colour: Colour = [0, 0, 0, 0];
        for (let at: Element | null = element; at; at = at.parentElement) {
          colour = over(colour, parse(getComputedStyle(at).backgroundColor));
          if (colour[3] >= 1) return colour;
        }
        return over(colour, [255, 255, 255, 1]);
      };
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      const behind = backdrop(node.parentElement ?? node);
      const labels =
        node instanceof HTMLInputElement || node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement
          ? node.labels
          : null;
      const ids = node.getAttribute('aria-labelledby');
      const referenced = ids
        ? ids
            .split(/\s+/)
            .map(id => document.getElementById(id)?.textContent ?? '')
            .join(' ')
        : null;
      const classes = node.getAttribute('class');
      return {
        where: node.tagName.toLowerCase() + (classes ? `.${classes.trim().split(/\s+/).join('.')}` : ''),
        role: node.getAttribute('role') ?? node.tagName.toLowerCase(),
        name: (node.getAttribute('aria-label') ?? referenced ?? labels?.[0]?.textContent ?? node.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60),
        outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        outlineWidthPx: style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineWidth),
        outlineContrast: contrast(over(parse(style.outlineColor), behind), behind),
        fullyVisible: box.top >= 0 && box.bottom <= document.documentElement.clientHeight,
      };
    });
    if (!step) {
      if (steps.length > 0) break; // Focus left the page: that was the last stop.
      continue;
    }
    steps.push({ order: steps.length + 1, ...step });
  }
  return steps;
}

async function attach(label: string, payload: unknown): Promise<void> {
  await test
    .info()
    .attach(`${label.replace(/\W+/g, '-')}.json`, { body: JSON.stringify(payload, null, 2), contentType: 'application/json' });
}

/** Requirement 6.2, against dimensions read from the source file itself. */
export function expectPhotoMatchesSource(render: PhotoRender, source: ImageSource, label: string): void {
  expect(render.complete, `${label}: decoded`).toBe(true);
  expect(render.naturalSize, `${label}: oriented source pixels`).toEqual([...source.oriented]);
  expect(render.ratioErrorPx, `${label}: laid-out ratio against the source ratio`).toBeLessThan(1);
  expect(render.objectFit, `${label}: no crop`).toBe('contain');
  expect(render.withinViewport, `${label}: inside the phone viewport`).toBe(true);
  expect(render.mat.backgroundAlpha, `${label}: photo mat is opaque`).toBe(1);
  expect(render.mat.background, `${label}: approved neutral mat`).toBe('rgb(241, 238, 232)');
  expect(render.mat.boxSize[0], `${label}: mat contains photo width`).toBeGreaterThanOrEqual(render.boxSize[0]);
  expect(render.mat.boxSize[1], `${label}: mat contains photo height`).toBeGreaterThanOrEqual(render.boxSize[1]);
  expect(render.effects, `${label}: colour, clipping, opacity or transform effects on the photo or an ancestor`).toEqual([]);
  expect(render.pointsTested, `${label}: points available to hit-test`).toBeGreaterThanOrEqual(6);
  expect(render.coveredBy, `${label}: elements hit-tested above the photo`).toEqual([]);
  expect(render.overlappedBy, `${label}: boxes overlapping the photo`).toEqual([]);
}

export interface ScreenReport extends ScreenMeasurement {
  label: string;
  worstContrast?: ContrastSample;
  smallestTarget?: TargetSample;
}

export interface AuditOptions {
  /** Normal mode permits only the approved finite transform transitions. */
  motion?: 'normal' | 'none';
}

/** Wait for the optional controller to install and for currently visible transitions to end. */
export async function waitForMotionSettled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.classList.contains('motion-capable') ||
    typeof IntersectionObserver !== 'function',
  );
  await page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  await page.waitForFunction(() => {
    if (!document.documentElement.classList.contains('motion-capable')) return true;
    const revealBottom = innerHeight * 0.92;
    return [...document.querySelectorAll<HTMLElement>('[data-motion-state="entry"]')].every(target => {
      const box = target.getBoundingClientRect();
      return box.bottom <= 0 || box.top >= revealBottom;
    });
  });
  await page.waitForFunction(() => document.getAnimations().length === 0);
}

/**
 * Measure one screen state and assert Requirements 6.1, 6.4, 6.5, 6.6 and 6.7 on it.
 * Class 5 calls this for the connected visitor and owner screens, including their
 * success, pending, disabled and error states.
 */
export async function auditScreen(page: Page, label: string, options: AuditOptions = {}): Promise<ScreenReport> {
  const expectedMotion = options.motion ?? 'normal';
  await waitForMotionSettled(page);
  const measurement = await measureScreen(page);
  const { fit, contrast, targets, decorations, motion } = measurement;
  const report: ScreenReport = {
    label,
    ...measurement,
    worstContrast: [...contrast].sort((a, b) => a.ratio - b.ratio)[0],
    smallestTarget: [...targets].sort(
      (a, b) => Math.min(a.widthPx, a.heightPx) - Math.min(b.widthPx, b.heightPx),
    )[0],
  };
  await attach(label, report);

  expect(
    fit.documentScrollWidthPx,
    `${label}: page scroll width; widest boxes ${JSON.stringify(fit.widestRightEdges)}`,
  ).toBeLessThanOrEqual(fit.viewportWidthPx);
  expect(fit.bodyScrollWidthPx, `${label}: body scroll width`).toBeLessThanOrEqual(fit.viewportWidthPx);

  expect(contrast.length, `${label}: found text to measure`).toBeGreaterThan(0);
  const dim = contrast.filter(sample => sample.ratio < textContrastMinimum || sample.layeredBackgroundImage);
  expect(dim, `${label}: text below ${textContrastMinimum}:1, or text on a layered background`).toEqual([]);

  const small = targets.filter(target => target.widthPx < targetMinimumPx || target.heightPx < targetMinimumPx);
  expect(small, `${label}: action targets under ${targetMinimumPx} CSS px`).toEqual([]);

  const intruding = decorations.filter(
    decoration =>
      decoration.overlaps.length > 0 ||
      !decoration.ariaHidden ||
      decoration.focusable ||
      decoration.pointerEvents !== 'none',
  );
  expect(intruding, `${label}: decoration over content, focusable, or in the reading order`).toEqual([]);

  if (expectedMotion === 'none') {
    expect(motion.declared, `${label}: reduced/unavailable mode declares no motion`).toEqual([]);
  } else {
    const unapproved = motion.declared.filter(sample => {
      if (sample.animationName !== 'none' || sample.animationDurationS !== 0) return true;
      if (sample.animationIterationCount !== '1') return true;
      if (sample.transitionProperty !== 'transform') return true;
      if (sample.targetState !== 'revealed') return true;
      if (sample.targetKind === 'repeated') return Math.abs(sample.transitionDurationS - 0.18) > 0.0001;
      if (sample.targetKind === 'expressive') return Math.abs(sample.transitionDurationS - 0.42) > 0.0001;
      return true;
    });
    expect(unapproved, `${label}: only approved finite transform transitions are declared`).toEqual([]);
  }
  expect(motion.running, `${label}: running animations after settlement`).toBe(0);
  expect(motion.scrollBehavior, `${label}: native scroll behaviour`).toBe('auto');
  expect(motion.rootScrollSnapType, `${label}: root scroll snapping`).toBe('none');
  expect(motion.bodyScrollSnapType, `${label}: body scroll snapping`).toBe('none');
  expect([motion.rootOverflowY, motion.bodyOverflowY], `${label}: scrolling is not locked`).not.toContain('hidden');
  expect([motion.rootOverflowY, motion.bodyOverflowY], `${label}: scrolling is not clipped`).not.toContain('clip');
  return report;
}

/** One line per screen, so a run prints the numbers that were actually observed. */
export function summarise(report: ScreenReport): string {
  const target = report.smallestTarget;
  return [
    `${report.label}:`,
    `scrollWidth ${report.fit.documentScrollWidthPx}/${report.fit.viewportWidthPx}px`,
    `root ${report.fit.rootFontPx}px`,
    `worst text contrast ${report.worstContrast?.ratio ?? 'n/a'}:1 (${report.worstContrast?.where ?? '-'})`,
    `smallest target ${target ? `${target.widthPx}x${target.heightPx}px ${target.where}` : 'none'}`,
    `${report.contrast.length} text runs, ${report.targets.length} targets, ${report.motion.declared.length} approved transition declarations`,
  ].join(' · ');
}
