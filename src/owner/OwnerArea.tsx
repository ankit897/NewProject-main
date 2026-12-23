import { useEffect, useState, type FormEvent } from 'react';
import type { DataTarget } from '../data-target';
import { OwnerIntro } from '../OwnerIntro';
import { StockLabel } from '../StockLabel';
import type { FreshRead, ListingSummary, OwnerRepository } from './owner-repository';
import { openOwnerSession, type OwnerAccess, type OwnerSession } from './owner-session';

/**
 * The private owner area, loaded as its own chunk only on `/owner` with a recognised data
 * target. Signed out, it offers sign-in for the pre-provisioned owner and nothing else.
 * Signed in with another account, it shows no editor and no private data. Only the owner
 * UID gets the private list, and that list is keyed to the session: sign-out, an ended
 * session or a switched account unmounts it, so no private value survives in state.
 */

type AreaState =
  | { readonly kind: 'starting' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'ready'; readonly session: OwnerSession; readonly access: OwnerAccess };

function TargetNote({ target }: { target: DataTarget }) {
  if (target.kind !== 'emulator') return null;
  return <p className="owner-note">Local emulators: sign-in and saved changes stay on this computer.</p>;
}

function SignOutButton({ session }: { session: OwnerSession }) {
  return <button type="button" className="owner-button" onClick={() => void session.signOut()}>Sign out</button>;
}

function SignInForm({ session }: { session: OwnerSession }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setMessage('Signing in…');
    const result = await session.signIn(String(fields.get('email') ?? ''), String(fields.get('password') ?? ''));
    // On success the access listener replaces this form. Only a refusal stays here.
    if (!result.ok) {
      setPending(false);
      setMessage(result.problem);
    }
  }

  return (
    <form className="owner-form liquid-surface" aria-labelledby="sign-in-title" aria-busy={pending}
      onSubmit={event => void submit(event)}>
      <div className="owner-form-heading">
        <h2 id="sign-in-title">Owner sign-in</h2>
        <p>Only the catalogue owner’s account opens the editor. There is no sign-up.</p>
      </div>
      <label>Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label>Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <div className="owner-actions">
        <button type="submit" disabled={pending}>Sign in</button>
        <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{message}</p>
      </div>
    </form>
  );
}

function ListingGroup({ id, title, rows, empty }: { id: string; title: string; rows: ListingSummary[]; empty: string }) {
  return (
    <section className="owner-group" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {rows.length === 0 ? <p>{empty}</p> : (
        <ul className="owner-rows">
          {rows.map(row => (
            <li key={row.id} className="owner-row">
              <span className="owner-row-name">{row.bag.name}</span>
              {row.bag.type !== undefined && <span className="owner-row-type">{row.bag.type}</span>}
              <StockLabel stock={row.bag.stock} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The owner's saved bags, read fresh from the server. Unmounting discards every value. */
function PrivateListings({ repository }: { repository: OwnerRepository }) {
  const [read, setRead] = useState<FreshRead<ListingSummary[]> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setRead(null);
    void repository.readListings().then(result => {
      // A late answer for an ended session or an older attempt is ignored.
      if (active) setRead(result);
    });
    return () => { active = false; };
  }, [repository, attempt]);

  const rows = read?.kind === 'server' ? read.value : [];
  let status: string;
  if (read === null) status = 'Loading your bags…';
  else if (read.kind === 'server') status = rows.length === 1 ? '1 saved bag.' : `${rows.length} saved bags.`;
  else status = read.problem;

  return (
    <section className="owner-listings liquid-surface" aria-labelledby="owner-listings-title" aria-busy={read === null}>
      <h2 id="owner-listings-title">Your bags</h2>
      <p role="status" aria-live="polite" aria-atomic="true">{status}</p>
      {read?.kind === 'server' && <>
        <ListingGroup id="on-display-title" title="On display" rows={rows.filter(row => row.published)}
          empty="No bags on display right now." />
        <ListingGroup id="hidden-title" title="Hidden" rows={rows.filter(row => !row.published)}
          empty="No hidden bags." />
      </>}
      {read !== null && read.kind !== 'server' && (
        <button type="button" className="owner-button" onClick={() => setAttempt(count => count + 1)}>Try again</button>
      )}
    </section>
  );
}

export function OwnerArea({ target }: { target: DataTarget }) {
  const [state, setState] = useState<AreaState>({ kind: 'starting' });

  useEffect(() => {
    let session: OwnerSession;
    try {
      session = openOwnerSession(target);
    } catch {
      setState({ kind: 'unavailable' });
      return;
    }
    let active = true;
    const stop = session.watchAccess(access => {
      if (active) setState({ kind: 'ready', session, access });
    });
    return () => {
      active = false;
      stop();
      void session.close();
    };
  }, [target]);

  if (state.kind === 'starting') {
    return <OwnerIntro><p role="status">Checking the owner sign-in…</p><TargetNote target={target} /></OwnerIntro>;
  }
  if (state.kind === 'unavailable') {
    return <OwnerIntro><p role="status">Owner sign-in couldn’t start. Editing is unavailable.</p></OwnerIntro>;
  }

  const { session, access } = state;
  switch (access.kind) {
    case 'signed-out':
      return <>
        <OwnerIntro>
          <p>Signed out. Sign in with the owner account to manage the catalogue.</p>
          <TargetNote target={target} />
        </OwnerIntro>
        <SignInForm session={session} />
      </>;
    case 'other-account':
      return (
        <OwnerIntro>
          <p>This account can’t edit the catalogue. Sign out, then sign in with the owner account.</p>
          <SignOutButton session={session} />
        </OwnerIntro>
      );
    case 'owner':
      return <>
        <OwnerIntro>
          <p>Signed in as the owner.</p>
          <TargetNote target={target} />
          <SignOutButton session={session} />
        </OwnerIntro>
        {/* Keyed to the session: a new sign-in starts from an empty list. */}
        <PrivateListings key={access.uid} repository={session.repository} />
      </>;
  }
}
