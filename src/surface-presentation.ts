export interface RgbaColour {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;
}

const colour = (red: number, green: number, blue: number, alpha = 1): RgbaColour =>
  Object.freeze({ red, green, blue, alpha });

const tokens = {
  paper: colour(251, 247, 238),
  ink: colour(33, 27, 39),
  mutedInk: colour(90, 80, 96),
  plum: colour(81, 58, 146),
  plumHover: colour(63, 43, 117),
  plumActive: colour(48, 32, 93),
  acidLime: colour(202, 245, 91),
  surfaceSolid: colour(255, 253, 248),
  photoMat: colour(241, 238, 232),
  glass: colour(255, 253, 248, 0.6),
  white: colour(255, 255, 255),
  disabledSurface: colour(226, 221, 213),
} as const;

export const permittedSurfaceTokenPairs = [
  'catalogue-text',
  'secondary-text',
  'surface-link',
  'primary-control-label',
  'available-status-label',
  'sold-out-status-label',
  'field-control-label',
] as const;

export type SurfaceTokenPair = (typeof permittedSurfaceTokenPairs)[number];

export const surfaceInteractionStates = [
  'default',
  'hover',
  'active',
  'focus',
  'error',
  'disabled',
] as const;

export type SurfaceInteractionState = (typeof surfaceInteractionStates)[number];

/**
 * What can sit behind a glass surface: the paper, a photo mat beside it, an acid-lime accent,
 * and the page's colour field (`--backdrop-tones` in styles.css): each soft blob at its peak
 * over paper and the two darkest overlaps. Solid plum is a control and status colour only;
 * no glass surface is placed over it.
 */
export const surfaceUnderlays = [
  'paper',
  'photo-mat',
  'acid-lime',
  'backdrop-lavender',
  'backdrop-peach',
  'backdrop-lime',
  'backdrop-sky',
  'backdrop-lavender-over-peach',
  'backdrop-lavender-over-sky',
] as const;

export type SurfaceUnderlay = (typeof surfaceUnderlays)[number];

export const underlayColours: Readonly<Record<SurfaceUnderlay, RgbaColour>> = {
  paper: tokens.paper,
  'photo-mat': tokens.photoMat,
  'acid-lime': tokens.acidLime,
  'backdrop-lavender': colour(228, 219, 241),
  'backdrop-peach': colour(253, 217, 200),
  'backdrop-lime': colour(229, 246, 172),
  'backdrop-sky': colour(210, 231, 239),
  'backdrop-lavender-over-peach': colour(229, 202, 220),
  'backdrop-lavender-over-sky': colour(206, 210, 242),
};

export interface SurfaceResolutionRequest {
  readonly tokenPair: SurfaceTokenPair;
  readonly interactionState: SurfaceInteractionState;
  readonly underlay: SurfaceUnderlay;
  readonly backdropFilterSupported: boolean;
}

export interface SurfaceBorderTreatment {
  readonly border: string;
  readonly boxShadow: string;
}

export interface SurfaceFocusTreatment {
  readonly outline: string;
  readonly outlineOffset: string;
  readonly boxShadow: string;
}

export interface ResolvedSurfacePresentation {
  readonly surface: {
    readonly kind: 'liquid-glass' | 'solid-fallback';
    readonly layer: RgbaColour;
    readonly background: RgbaColour;
    readonly backdropFilter: 'blur(22px) saturate(160%)' | null;
  };
  readonly content: {
    readonly foreground: RgbaColour;
    readonly background: RgbaColour;
  };
  readonly border: SurfaceBorderTreatment;
  readonly focus: SurfaceFocusTreatment;
}

const borderTreatment: SurfaceBorderTreatment = Object.freeze({
  border: '1px solid rgba(33, 27, 39, 0.22)',
  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.9), inset 0 0 0 1px rgba(255, 255, 255, 0.45), 0 18px 40px rgba(33, 27, 39, 0.14)',
});

const focusTreatment: SurfaceFocusTreatment = Object.freeze({
  outline: '2px solid #513a92',
  outlineOffset: '4px',
  boxShadow: '0 0 0 2px #fffdf8, 0 0 0 4px #fbf7ee',
});

function composite(top: RgbaColour, bottom: RgbaColour): RgbaColour {
  const alpha = top.alpha + bottom.alpha * (1 - top.alpha);
  if (alpha === 0) return colour(0, 0, 0, 0);

  const channel = (topValue: number, bottomValue: number): number =>
    (topValue * top.alpha + bottomValue * bottom.alpha * (1 - top.alpha)) / alpha;

  return colour(
    channel(top.red, bottom.red),
    channel(top.green, bottom.green),
    channel(top.blue, bottom.blue),
    alpha,
  );
}

interface ContentLayers {
  readonly foreground: RgbaColour;
  readonly background: RgbaColour | 'surface';
}

const primaryControlLayers: Record<SurfaceInteractionState, ContentLayers> = {
  default: { foreground: tokens.white, background: tokens.plum },
  hover: { foreground: tokens.white, background: tokens.plumHover },
  active: { foreground: tokens.white, background: tokens.plumActive },
  focus: { foreground: tokens.white, background: tokens.plum },
  error: { foreground: tokens.white, background: tokens.plum },
  disabled: { foreground: tokens.ink, background: tokens.disabledSurface },
};

function resolveContentLayers(
  tokenPair: SurfaceTokenPair,
  interactionState: SurfaceInteractionState,
): ContentLayers {
  switch (tokenPair) {
    case 'catalogue-text':
      return { foreground: tokens.ink, background: 'surface' };
    case 'secondary-text':
      return { foreground: tokens.mutedInk, background: 'surface' };
    case 'surface-link':
      return { foreground: tokens.plum, background: 'surface' };
    case 'primary-control-label':
      return primaryControlLayers[interactionState];
    case 'available-status-label':
      return { foreground: tokens.white, background: tokens.plum };
    case 'sold-out-status-label':
      return { foreground: tokens.ink, background: tokens.acidLime };
    case 'field-control-label':
      return { foreground: tokens.ink, background: tokens.surfaceSolid };
  }
}

/**
 * Resolves only the visual tokens that determine liquid-surface readability.
 * Browser capability selects the translucent or opaque layer; content, border, and
 * focus tokens remain independent of that capability.
 */
export function resolveSurfacePresentation(request: SurfaceResolutionRequest): ResolvedSurfacePresentation {
  const surfaceLayer = request.backdropFilterSupported ? tokens.glass : tokens.surfaceSolid;
  const surfaceBackground = composite(surfaceLayer, underlayColours[request.underlay]);
  const contentLayers = resolveContentLayers(request.tokenPair, request.interactionState);
  const contentBackground =
    contentLayers.background === 'surface'
      ? surfaceBackground
      : composite(contentLayers.background, surfaceBackground);

  return Object.freeze({
    surface: Object.freeze({
      kind: request.backdropFilterSupported ? 'liquid-glass' : 'solid-fallback',
      layer: surfaceLayer,
      background: surfaceBackground,
      backdropFilter: request.backdropFilterSupported ? 'blur(22px) saturate(160%)' : null,
    }),
    content: Object.freeze({
      foreground: contentLayers.foreground,
      background: contentBackground,
    }),
    border: borderTreatment,
    focus: focusTreatment,
  });
}
