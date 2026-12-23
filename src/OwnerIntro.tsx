import type { ReactNode } from 'react';

/**
 * The heading block every owner state shares. Only the static “not connected” view is a
 * motion target: owner states that appear after loading are never given an entry state,
 * so they always render in their final visible position.
 */
export function OwnerIntro({ children, motionTarget = false }: { children: ReactNode; motionTarget?: boolean }) {
  return <section className="owner-intro liquid-surface" aria-labelledby="owner-title"
    data-motion-target={motionTarget ? 'repeated' : undefined}>
    <p className="section-kicker">Private workspace</p>
    <h1 id="owner-title">Owner</h1>
    {children}
  </section>;
}
