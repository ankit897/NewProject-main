import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  approvedMotionEffects,
  resolveEnabledMotionPlan,
  type ExpressiveMotionRole,
  type MotionTargetCandidate,
  type PhotoRelationship,
  type RepeatedMotionRole,
} from './motion-plan';

const PROPERTY_SEED = 20_261_219;

const targetIdArbitrary = fc
  .integer({ min: 0, max: 127 })
  .map(index => `target-${index}`);

const photoRelationshipArbitrary: fc.Arbitrary<PhotoRelationship> = fc.constantFrom(
  'none',
  'none',
  'none',
  'product-photo',
  'photo-mat',
  'inside-photo-mat',
  'moving-photo-ancestor',
);

const repeatedTargetArbitrary: fc.Arbitrary<MotionTargetCandidate> = fc.record({
  id: targetIdArbitrary,
  kind: fc.constant('repeated' as const),
  role: fc.constantFrom<RepeatedMotionRole>('chrome', 'copy', 'control'),
  photoRelationship: photoRelationshipArbitrary,
});

const expressiveTargetArbitrary: fc.Arbitrary<MotionTargetCandidate> = fc.record({
  id: targetIdArbitrary,
  kind: fc.constant('expressive' as const),
  role: fc.constantFrom<ExpressiveMotionRole>('hero', 'section'),
  photoRelationship: photoRelationshipArbitrary,
});

const targetArbitrary = fc.oneof(
  repeatedTargetArbitrary,
  repeatedTargetArbitrary,
  repeatedTargetArbitrary,
  expressiveTargetArbitrary,
);

const enabledPageMotionPlanArbitrary = fc.record({
  enabled: fc.constant(true as const),
  targets: fc.uniqueArray(targetArbitrary, {
    minLength: 1,
    maxLength: 32,
    selector: target => target.id,
  }),
});

// **Validates: Requirements 6.2, 6.12, 6.14, 6.15, 6.16**
it('Feature: bag-showcase, Property 9: Motion plans are bounded, layout-neutral and finite', () => {
  expect(approvedMotionEffects.repeated.movementPx).toBe(6);
  expect(approvedMotionEffects.repeated.durationMs).toBe(180);
  expect(approvedMotionEffects.expressive.movementPx).toBe(16);
  expect(approvedMotionEffects.expressive.durationMs).toBe(420);

  fc.assert(
    fc.property(enabledPageMotionPlanArbitrary, page => {
      const plan = resolveEnabledMotionPlan(page.targets);
      const repeated = plan.transitions.filter(transition => transition.target.kind === 'repeated');
      const expressive = plan.transitions.filter(transition => transition.target.kind === 'expressive');
      const expectedRepeated = page.targets.filter(
        target => target.kind === 'repeated' && target.photoRelationship === 'none',
      );
      const expectedExpressive = page.targets.find(
        target => target.kind === 'expressive' && target.photoRelationship === 'none',
      );

      expect(page.enabled).toBe(true);
      expect(plan.enabled).toBe(true);
      expect(repeated.map(transition => transition.target.id)).toEqual(
        expectedRepeated.map(target => target.id),
      );
      expect(expressive.map(transition => transition.target.id)).toEqual(
        expectedExpressive ? [expectedExpressive.id] : [],
      );
      expect(expressive.length).toBeLessThanOrEqual(1);

      const targetIds = plan.transitions.map(transition => transition.target.id);
      expect(new Set(targetIds).size).toBe(targetIds.length);

      for (const transition of plan.transitions) {
        expect(transition.target.photoRelationship).toBe('none');
        expect(transition.transitionCount).toBe(1);
        expect(transition.animatedProperties).toEqual(['transform']);
        expect(transition.reservesFinalLayoutSpace).toBe(true);
        expect(transition.changesLayoutGeometry).toBe(false);
        expect(transition.replay).toBe(false);
        expect(transition.loop).toBe(false);
        expect(transition.continuousParallax).toBe(false);
        expect(transition.finalState).toBe('static');
        expect(Number.isFinite(transition.movementPx)).toBe(true);
        expect(Number.isFinite(transition.durationMs)).toBe(true);

        if (transition.target.kind === 'repeated') {
          expect(['chrome', 'copy', 'control']).toContain(transition.target.role);
          expect(transition.movementPx).toBe(6);
          expect(transition.durationMs).toBe(180);
          expect(transition.movementPx).toBeLessThanOrEqual(8);
          expect(transition.durationMs).toBeLessThanOrEqual(200);
        } else {
          expect(['hero', 'section']).toContain(transition.target.role);
          expect(transition.movementPx).toBe(16);
          expect(transition.durationMs).toBe(420);
          expect(transition.durationMs).toBeLessThanOrEqual(500);
        }
      }
    }),
    {
      numRuns: 100,
      seed: PROPERTY_SEED,
    },
  );
});
