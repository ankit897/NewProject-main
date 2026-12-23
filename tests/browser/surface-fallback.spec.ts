import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  auditScreen,
  focusIndicatorMinimum,
  measureScreen,
  phoneViewportPx,
  textContrastMinimum,
  walkFocusOrder,
} from './checks';
import { extremeSlots, extremesOrigin } from './fixtures';

const routes = ['/', ...extremeSlots.map(slot => `/bag/${slot.id}`), '/owner'];

test.use({ viewport: { width: phoneViewportPx, height: 640 }, baseURL: extremesOrigin });

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const request = route.request();
    const local = new URL(request.url()).origin === extremesOrigin;
    return request.method() === 'GET' && local ? route.continue() : route.abort();
  });
});

async function assertAllContrast(page: Page, label: string): Promise<number> {
  const screen = await measureScreen(page);
  const failures = screen.contrast.filter(sample => sample.ratio < textContrastMinimum);
  expect(failures, `${label}: text and control-label contrast`).toEqual([]);
  const worst = [...screen.contrast].sort((left, right) => left.ratio - right.ratio)[0];
  expect(worst, `${label}: at least one text sample`).toBeDefined();
  console.log(`${label}: worst contrast ${worst.ratio}:1 at ${worst.where}`);
  return worst.ratio;
}

async function assertSurfaceMode(page: Page, mode: 'glass' | 'solid'): Promise<boolean> {
  const result = await page.evaluate(() => {
    const supported =
      CSS.supports('backdrop-filter', 'blur(1px)') ||
      CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
    const surfaces = [...document.querySelectorAll<HTMLElement>('.liquid-surface')].map(surface => {
      const style = getComputedStyle(surface);
      return {
        background: style.backgroundColor,
        backdrop: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'),
        borderStyle: style.borderStyle,
        borderWidths: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
        borderColor: style.borderColor,
        boxShadow: style.boxShadow,
      };
    });
    return { supported, surfaces };
  });
  expect(result.surfaces.length).toBeGreaterThan(0);
  if (mode === 'glass') {
    expect(result.supported, 'the primary browser reports backdrop-filter support').toBe(true);
    for (const surface of result.surfaces) {
      expect(surface.background).toBe('rgba(255, 253, 248, 0.6)');
      expect(surface.backdrop).toContain('blur(22px)');
    }
  } else {
    for (const surface of result.surfaces) {
      expect(surface.background).toBe('rgb(255, 253, 248)');
      expect(surface.backdrop).toBe('none');
    }
  }
  for (const surface of result.surfaces) {
    expect(surface.borderStyle).toBe('solid');
    expect(surface.borderWidths.every(width => Number.parseFloat(width) >= 1), 'each surface edge has a visible boundary').toBe(true);
    expect(surface.borderColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(surface.boxShadow).not.toBe('none');
  }
  return result.supported;
}

async function expectPersistentFocus(control: Locator, label: string): Promise<void> {
  const focus = await control.evaluate(node => {
    const style = getComputedStyle(node);
    return {
      focused: document.activeElement === node,
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineOffset: Number.parseFloat(style.outlineOffset),
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
    };
  });
  expect(focus.focused, `${label}: retains focus`).toBe(true);
  expect(focus.outlineStyle, `${label}: visible outline`).not.toBe('none');
  expect(focus.outlineWidth, `${label}: outline width`).toBeGreaterThanOrEqual(2);
  expect(focus.outlineOffset, `${label}: separation from edge`).toBeGreaterThanOrEqual(2);
  expect(focus.outlineColor, `${label}: focus colour`).not.toBe('rgba(0, 0, 0, 0)');
  expect(focus.boxShadow, `${label}: two-colour focus treatment`).not.toBe('none');
}

async function assertSupportedInteractionStates(page: Page, label: string): Promise<void> {
  await page.goto('/owner');
  await auditScreen(page, `${label} owner default`);
  const button = page.getByRole('button', { name: 'Check practice form' });

  await assertAllContrast(page, `${label} default`);
  await button.hover();
  await assertAllContrast(page, `${label} hover`);

  const box = await button.boundingBox();
  if (!box) throw new Error('The practice button has no active-state box.');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await assertAllContrast(page, `${label} active`);
  await page.mouse.up();

  await button.click();
  await expect(page.getByRole('status')).toHaveText('Choose a bag photo and enter a short name.');
  await assertAllContrast(page, `${label} validation error`);

  await button.evaluate(node => { (node as HTMLButtonElement).disabled = true; });
  await expect(button).toBeDisabled();
  await assertAllContrast(page, `${label} disabled`);
  await button.evaluate(node => { (node as HTMLButtonElement).disabled = false; });

  // Validation focuses the first invalid field and changes the browser's sequential-focus
  // origin. Reload before the independent document-order check so Tab starts at the top.
  await page.goto('/owner');
  await auditScreen(page, `${label} focus traversal`);

  const expectedNames = [
    'Back to gallery',
    'Bag photo (required)',
    'Short name (required)',
    'Bag type (optional)',
    'Check practice form',
  ];
  const focus = await walkFocusOrder(page, expectedNames.length);
  expect(focus.map(step => step.name)).toEqual(expectedNames);
  for (const step of focus) {
    expect(step.outlineWidthPx, `${label} ${step.name}: focus width`).toBeGreaterThanOrEqual(2);
    expect(step.outlineContrast, `${label} ${step.name}: focus contrast`).toBeGreaterThanOrEqual(focusIndicatorMinimum);
  }
  await expect(button).toBeFocused();
  await expectPersistentFocus(button, `${label} keyboard focus`);
  await button.hover();
  await expectPersistentFocus(button, `${label} focused hover`);
  await page.keyboard.down('Space');
  await expectPersistentFocus(button, `${label} focused active`);
  await assertAllContrast(page, `${label} focused active`);
  await page.keyboard.up('Space');
}

test('supported liquid-glass screens preserve measured contrast, boundaries and focus in every state', async ({ page }) => {
  for (const route of routes) {
    await page.goto(route);
    await assertSurfaceMode(page, 'glass');
    await auditScreen(page, `glass ${route}`);
  }
  await assertSupportedInteractionStates(page, 'glass');
});

test('the forced-false backdrop @supports branch uses the readable solid fallback', async ({ page }) => {
  let patchedStylesheets = 0;
  await page.route('**/src/styles.css*', async route => {
    const response = await route.fetch();
    const source = await response.text();
    const supportedCondition = '@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))';
    const forcedFalseCondition = '@supports (bag-showcase-backdrop-filter: unsupported-test-branch)';
    const body = source.replace(supportedCondition, forcedFalseCondition);
    if (body === source) throw new Error('The positive backdrop @supports condition was not found.');
    patchedStylesheets++;
    await route.fulfill({ response, body });
  });

  for (const route of routes) {
    await page.goto(route);
    const browserStillSupportsBackdrop = await assertSurfaceMode(page, 'solid');
    expect(
      browserStillSupportsBackdrop,
      'the installed browser still supports backdrop filtering; only the authored positive-support branch is forced false',
    ).toBe(true);
    await auditScreen(page, `forced solid fallback ${route}`);
  }
  expect(patchedStylesheets, 'the unsupported-support branch was exercised').toBeGreaterThan(0);
  await assertSupportedInteractionStates(page, 'forced solid fallback');
});
