export type RepeatedMotionRole = 'chrome' | 'copy' | 'control';
export type ExpressiveMotionRole = 'hero' | 'section';

export type PhotoRelationship =
  | 'none'
  | 'product-photo'
  | 'photo-mat'
  | 'inside-photo-mat'
  | 'moving-photo-ancestor';

interface MotionTargetBase {
  readonly id: string;
  readonly photoRelationship: PhotoRelationship;
}

export type MotionTargetCandidate =
  | (MotionTargetBase & {
      readonly kind: 'repeated';
      readonly role: RepeatedMotionRole;
    })
  | (MotionTargetBase & {
      readonly kind: 'expressive';
      readonly role: ExpressiveMotionRole;
    });

export type EligibleMotionTarget = MotionTargetCandidate & {
  readonly photoRelationship: 'none';
};

const finiteStaticEffect = {
  transitionCount: 1,
  animatedProperties: ['transform'],
  reservesFinalLayoutSpace: true,
  changesLayoutGeometry: false,
  replay: false,
  loop: false,
  continuousParallax: false,
  finalState: 'static',
} as const;

/** Approved implementation values. Requirement limits are intentionally wider. */
export const approvedMotionEffects = {
  repeated: {
    ...finiteStaticEffect,
    movementPx: 6,
    durationMs: 180,
  },
  expressive: {
    ...finiteStaticEffect,
    movementPx: 16,
    durationMs: 420,
  },
} as const;

export interface ResolvedMotionTransition {
  readonly target: EligibleMotionTarget;
  readonly transitionCount: 1;
  readonly animatedProperties: readonly ['transform'];
  readonly reservesFinalLayoutSpace: true;
  readonly changesLayoutGeometry: false;
  readonly replay: false;
  readonly loop: false;
  readonly continuousParallax: false;
  readonly finalState: 'static';
  readonly movementPx: 6 | 16;
  readonly durationMs: 180 | 420;
}

export interface EnabledMotionPlan {
  readonly enabled: true;
  readonly transitions: readonly ResolvedMotionTransition[];
}

function isEligibleTarget(target: MotionTargetCandidate): target is EligibleMotionTarget {
  return target.photoRelationship === 'none';
}

/**
 * Resolves the finite normal-motion plan after capability checks have enabled motion.
 * Selection mirrors the DOM controller: document order, safe non-photo targets only,
 * no duplicate target, and only the first eligible expressive target on the page.
 */
export function resolveEnabledMotionPlan(
  candidates: readonly MotionTargetCandidate[],
): EnabledMotionPlan {
  const transitions: ResolvedMotionTransition[] = [];
  const consideredTargetIds = new Set<string>();
  let expressiveSelected = false;

  for (const target of candidates) {
    if (consideredTargetIds.has(target.id)) continue;
    consideredTargetIds.add(target.id);

    if (!isEligibleTarget(target)) continue;
    if (target.kind === 'expressive' && expressiveSelected) continue;

    const effect = target.kind === 'repeated'
      ? approvedMotionEffects.repeated
      : approvedMotionEffects.expressive;

    transitions.push({ target, ...effect });
    if (target.kind === 'expressive') expressiveSelected = true;
  }

  return { enabled: true, transitions };
}
