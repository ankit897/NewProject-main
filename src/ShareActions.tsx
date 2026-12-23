import { useEffect, useId, useRef, useState } from 'react';
import { displayHandle, instagramProfileUrl } from './shop-config';

/**
 * The two ways a visitor asks about a bag (Class 5, task 6.3). The instruction, the
 * selectable Bag Link, **Copy link** and **Open Instagram** sit together on every published
 * detail, sold-out bags included. The site never writes, attaches or sends a message.
 */
export function dmInstruction(username: string): string {
  return `Copy this bag’s link or take a screenshot. DM the link or screenshot to ${displayHandle(username)} on Instagram to ask for the price.`;
}

export const linkCopiedMessage = 'Link copied';
export const manualCopyMessage = 'Press and hold to copy this link.';

type CopyState = 'idle' | 'copied' | 'manual';

export function ShareActions({ bagLink, username }: { bagLink: string; username: string }) {
  const [copy, setCopy] = useState<CopyState>('idle');
  const manual = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const manualId = useId();

  useEffect(() => {
    if (copy !== 'manual') return;
    manual.current?.focus();
    manual.current?.select();
  }, [copy]);

  function copyLink() {
    setCopy('idle');
    let writing: Promise<void>;
    try {
      // Called inside the tap, so the browser treats it as a user-initiated copy.
      writing = navigator.clipboard.writeText(bagLink);
    } catch {
      setCopy('manual');
      return;
    }
    writing.then(() => setCopy('copied'), () => setCopy('manual'));
  }

  return (
    <section className="visitor-actions liquid-surface" aria-labelledby={titleId}>
      {/* The copy and each control are separate repeated motion targets, so every action reveals on its own. */}
      <div className="share-copy" data-motion-target="repeated">
        <h2 id={titleId}>Ask about this bag</h2>
        <p className="dm-instruction">{dmInstruction(username)}</p>
        <dl className="bag-link"><dt>Bag Link</dt><dd><code>{bagLink}</code></dd></dl>
      </div>
      <div className="share-buttons">
        <button type="button" className="action-button" data-motion-target="repeated" onClick={copyLink}>Copy link</button>
        <a className="action-button secondary" data-motion-target="repeated" href={instagramProfileUrl(username)}
          rel="noopener noreferrer">Open Instagram</a>
      </div>
      {copy === 'manual' && (
        <label className="manual-copy" htmlFor={manualId}>{manualCopyMessage}
          <input id={manualId} ref={manual} type="text" readOnly value={bagLink} onFocus={event => event.currentTarget.select()} />
        </label>
      )}
      <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{copy === 'copied' ? linkCopiedMessage : ''}</p>
    </section>
  );
}
