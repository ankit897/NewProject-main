import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  permittedSurfaceTokenPairs,
  resolveSurfacePresentation,
  surfaceInteractionStates,
  surfaceUnderlays,
  type RgbaColour,
  type SurfaceResolutionRequest,
} from './surface-presentation';

const requestArbitrary: fc.Arbitrary<SurfaceResolutionRequest> = fc.record({
  tokenPair: fc.constantFrom(...permittedSurfaceTokenPairs),
  interactionState: fc.constantFrom(...surfaceInteractionStates),
  underlay: fc.constantFrom(...surfaceUnderlays),
  backdropFilterSupported: fc.boolean(),
});

function relativeLuminance(colour: RgbaColour): number {
  const linear = (value: number): number => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  };

  return 0.2126 * linear(colour.red) + 0.7152 * linear(colour.green) + 0.0722 * linear(colour.blue);
}

function contrastRatio(foreground: RgbaColour, background: RgbaColour): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

it('resolves unsupported filtering to the existing opaque surface chrome', () => {
  const fallback = resolveSurfacePresentation({
    tokenPair: 'catalogue-text',
    interactionState: 'focus',
    underlay: 'backdrop-lavender-over-peach',
    backdropFilterSupported: false,
  });

  expect(fallback.surface.kind).toBe('solid-fallback');
  expect(fallback.surface.layer).toEqual({ red: 255, green: 253, blue: 248, alpha: 1 });
  expect(fallback.surface.backdropFilter).toBeNull();
  expect(fallback.border).toEqual({
    border: '1px solid rgba(33, 27, 39, 0.22)',
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.9), inset 0 0 0 1px rgba(255, 255, 255, 0.45), 0 18px 40px rgba(33, 27, 39, 0.14)',
  });
  expect(fallback.focus).toEqual({
    outline: '2px solid #513a92',
    outlineOffset: '4px',
    boxShadow: '0 0 0 2px #fffdf8, 0 0 0 4px #fbf7ee',
  });
});

/** **Validates: Requirements 6.4, 6.9** */
it('Feature: bag-showcase, Property 7: Surface resolution preserves readable contrast', () => {
  // Keep fc.assert unwrapped so any failure retains fast-check's seed and shrink path for replay.
  fc.assert(
    fc.property(requestArbitrary, request => {
      const resolved = resolveSurfacePresentation(request);
      const oppositeCapability = resolveSurfacePresentation({
        ...request,
        backdropFilterSupported: !request.backdropFilterSupported,
      });

      expect(resolved.content.foreground.alpha).toBe(1);
      expect(resolved.content.background.alpha).toBe(1);
      expect(contrastRatio(resolved.content.foreground, resolved.content.background)).toBeGreaterThanOrEqual(4.5);

      expect(resolved.border).toEqual(oppositeCapability.border);
      expect(resolved.focus).toEqual(oppositeCapability.focus);

      if (!request.backdropFilterSupported) {
        expect(resolved.surface.kind).toBe('solid-fallback');
        expect(resolved.surface.layer.alpha).toBe(1);
        expect(resolved.surface.backdropFilter).toBeNull();
      }
    }),
    { numRuns: 100, verbose: true },
  );
});
