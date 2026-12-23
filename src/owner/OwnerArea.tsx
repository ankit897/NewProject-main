import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { newListingId } from '../bag-link';
import type { DataTarget } from '../data-target';
import {
  checkBagName,
  checkBagType,
  maxNameLength,
  maxTypeLength,
  photoPriceTagReminder,
  type BagRecord,
  type PhotoRecord,
  type StockState,
} from '../listing-record';
import type { EditPatch } from '../listing-writes';
import { OwnerIntro } from '../OwnerIntro';
import { usePhotoUrl } from '../photo-url';
import { StockLabel } from '../StockLabel';
import type { CampaignPatch, FreshRead, ListingSummary, OwnerRepository, StoredCampaign, StoredListing, WriteResult } from './owner-repository';
import { maxCampaignMessageLength, maxCampaignTitleLength, posterPriceReminder } from '../campaign-record';
import { openOwnerSession, type OwnerAccess, type OwnerSession, type OwnerSessionOptions } from './owner-session';
import { prepareDisplayPhoto, type PhotoPreparer } from './prepare-photo';

/**
 * The private owner area, loaded as its own chunk only on `/owner` with a recognised data
 * target. Signed out, it offers sign-in for the pre-provisioned owner and nothing else.
 * Signed in with another account, it shows no editor and no private data. Only the owner
 * UID gets the editor, and everything read from the server is keyed to the session:
 * sign-out, an ended session or a switched account unmounts it.
 *
 * Class 4 adds the phone workflow: **Add bag** (photo + name + one **Publish**), and on
 * each saved row a one-tap stock button, **Edit** and a separate **Hide** / **Restore**.
 * Every action is disabled while pending and announced only after the server confirms it.
 * On an uncertain result the area reads the server again before saying anything, and a
 * retry reuses the same listing ID or stock target.
 */

type AreaState =
  | { readonly kind: 'starting' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'ready'; readonly session: OwnerSession; readonly access: OwnerAccess };

/** The owner's unsent new listing. It holds only what the owner entered, never server data. */
interface Draft {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly photo: PreparedChoice | null;
}

interface PreparedChoice {
  readonly photo: PhotoRecord;
  readonly jpeg: Blob;
}

const freshDraft = (): Draft => ({ id: newListingId(), name: '', type: '', photo: null });

function TargetNote({ target }: { target: DataTarget }) {
  if (target.kind !== 'emulator') return null;
  return <p className="owner-note">Local emulators: sign-in and saved changes stay on this computer.</p>;
}

function SignOutButton({ session, onSignOut }: { session: OwnerSession; onSignOut?: () => void }) {
  return <button type="button" className="owner-button" onClick={() => { onSignOut?.(); void session.signOut(); }}>Sign out</button>;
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

/** A prepared or stored photo on its own opaque mat, shown at its own ratio. */
function OwnerPhoto({ source, width, height, alt, className }: {
  source: Blob | PhotoRecord | null; width: number; height: number; alt: string; className: string;
}) {
  const url = usePhotoUrl(source);
  return (
    <div className={`photo-mat ${className}`}>
      {url === null
        ? <span className="photo-placeholder" role="img" aria-label={`${alt} (not loaded)`} />
        : <img src={url} alt={alt} width={width} height={height} />}
    </div>
  );
}

/**
 * A photo input that prepares the chosen file on the phone and hands back only the
 * prepared JPEG. A refused file leaves every other field as it was.
 */
function PhotoPicker({ label, required, preparePhoto, onPrepared, disabled }: {
  label: string;
  required: boolean;
  preparePhoto: PhotoPreparer;
  onPrepared: (choice: PreparedChoice | null) => void;
  disabled: boolean;
}) {
  const [state, setState] = useState<{ kind: 'idle' | 'preparing' | 'ready' } | { kind: 'problem'; problem: string }>({ kind: 'idle' });
  const noteId = useId();
  const statusId = useId();
  const attempt = useRef(0);
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    const mine = ++attempt.current;
    if (!file) {
      setState({ kind: 'idle' });
      onPrepared(null);
      return;
    }
    setState({ kind: 'preparing' });
    const prepared = await preparePhoto(file);
    if (mine !== attempt.current) return; // a newer choice replaced this one
    if (prepared.ok) {
      setState({ kind: 'ready' });
      onPrepared({ photo: prepared.photo, jpeg: prepared.jpeg });
    } else {
      setState({ kind: 'problem', problem: prepared.problem });
      onPrepared(null);
      event.target.value = '';
    }
  }
  let status = '';
  if (state.kind === 'preparing') status = 'Preparing the photo…';
  else if (state.kind === 'ready') status = 'Photo ready. Check the preview.';
  else if (state.kind === 'problem') status = state.problem;
  return <>
    <label>{label}
      <input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        required={required} disabled={disabled} aria-describedby={`${noteId} ${statusId}`}
        aria-invalid={state.kind === 'problem'} onChange={event => void choose(event)} />
    </label>
    {/* A record validator cannot read a price printed inside a photograph. */}
    <p id={noteId} className="owner-note">{photoPriceTagReminder}</p>
    <p id={statusId} className="form-result" role="status" aria-live="polite" aria-atomic="true">{status}</p>
  </>;
}

/** Reads the server after an uncertain write and decides whether the intended change landed. */
async function settleUncertain(
  repository: OwnerRepository,
  id: string,
  landed: (stored: StoredListing) => boolean,
): Promise<{ kind: 'landed'; stored: StoredListing } | { kind: 'not-landed'; stored: StoredListing } | { kind: 'unknown'; problem: string }> {
  const read = await repository.readListing(id);
  if (read.kind !== 'server') return { kind: 'unknown', problem: read.problem };
  return landed(read.value) ? { kind: 'landed', stored: read.value } : { kind: 'not-landed', stored: read.value };
}

const stillUnconfirmed = 'We still can’t confirm this change. Nothing is announced until the catalogue answers. Try again when the connection is back.';

function AddBagForm({ repository, draft, setDraft, preparePhoto, onPublished }: {
  repository: OwnerRepository;
  draft: Draft;
  setDraft: (update: (draft: Draft) => Draft) => void;
  preparePhoto: PhotoPreparer;
  onPublished: (message: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const busy = useRef(false);
  const [pickerKey, setPickerKey] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A second tap while the first is in flight does nothing: the same submission is pending.
    if (busy.current) return;
    if (draft.photo === null) {
      setMessage('Choose a bag photo first.');
      return;
    }
    const name = checkBagName(draft.name);
    if (!name.ok) {
      setMessage(name.problem);
      return;
    }
    const type = draft.type.trim() === '' ? undefined : checkBagType(draft.type);
    if (type && !type.ok) {
      setMessage(type.problem);
      return;
    }
    busy.current = true;
    setPending(true);
    setMessage('Publishing…');
    const { id } = draft;
    const input = { id, name: name.value, ...(type ? { type: type.value } : {}), photo: draft.photo.photo };
    let result: WriteResult | 'landed' = await repository.publish(input);
    if (result.kind === 'uncertain') {
      const settled = await settleUncertain(repository, id, stored => stored.published && stored.bag !== null && stored.photo !== null);
      if (settled.kind === 'landed') result = 'landed';
      else if (settled.kind === 'not-landed') {
        result = { kind: 'failed', problem: 'The catalogue didn’t save this bag. Your photo and name are still here. Tap Publish to try again.' };
      } else result = { kind: 'uncertain', problem: stillUnconfirmed };
    }
    busy.current = false;
    setPending(false);
    if (result === 'landed' || result.kind === 'confirmed') {
      setMessage('');
      setDraft(() => freshDraft());
      setPickerKey(key => key + 1);
      onPublished(`Published “${name.value}”. It’s on display now.`);
    } else {
      // Keep every field and the same listing ID, so a retry cannot create a second bag.
      setMessage(result.problem);
    }
  }

  const preview = draft.photo;
  return (
    <form className="owner-form liquid-surface" aria-labelledby="add-bag-title" aria-busy={pending}
      onSubmit={event => void submit(event)} noValidate>
      <div className="owner-form-heading">
        <h2 id="add-bag-title">Add bag</h2>
        <p>A real photo of the bag and a short name are enough. It goes on display when you tap Publish.</p>
      </div>
      <PhotoPicker key={pickerKey} label="Bag photo (required)" required preparePhoto={preparePhoto} disabled={pending}
        onPrepared={choice => setDraft(current => ({ ...current, photo: choice }))} />
      {preview && <figure className="owner-preview">
        <OwnerPhoto source={preview.jpeg} width={preview.photo.width} height={preview.photo.height}
          alt="Preview of the prepared photo" className="preview-mat" />
        <figcaption>Prepared photo, {preview.photo.width} × {preview.photo.height} px. This is what visitors will see.</figcaption>
      </figure>}
      <label>Short name (required)
        <input name="name" type="text" maxLength={maxNameLength} required value={draft.name} disabled={pending}
          onChange={event => { const name = event.currentTarget.value; setDraft(current => ({ ...current, name })); }} />
      </label>
      <label>Bag type (optional)
        <input name="type" type="text" maxLength={maxTypeLength} value={draft.type} disabled={pending}
          onChange={event => { const type = event.currentTarget.value; setDraft(current => ({ ...current, type })); }} />
      </label>
      <div className="owner-actions">
        <button type="submit" disabled={pending}>Publish</button>
        <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{message}</p>
      </div>
    </form>
  );
}

function EditForm({ row, photo, repository, preparePhoto, onDone, onCancel }: {
  row: ListingSummary;
  photo: PhotoRecord | null;
  repository: OwnerRepository;
  preparePhoto: PhotoPreparer;
  onDone: (stored: StoredListing, message: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(row.bag.name);
  const [type, setType] = useState(row.bag.type ?? '');
  const [replacement, setReplacement] = useState<PreparedChoice | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const busy = useRef(false);
  const titleId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const patch: { name?: string; type?: string | null; photo?: PhotoRecord } = {};
    const checkedName = checkBagName(name);
    if (!checkedName.ok) { setMessage(checkedName.problem); return; }
    if (checkedName.value !== row.bag.name) patch.name = checkedName.value;
    if (type.trim() === '') {
      if (row.bag.type !== undefined) patch.type = null;
    } else {
      const checkedType = checkBagType(type);
      if (!checkedType.ok) { setMessage(checkedType.problem); return; }
      if (checkedType.value !== row.bag.type) patch.type = checkedType.value;
    }
    if (replacement) patch.photo = replacement.photo;
    if (Object.keys(patch).length === 0) { setMessage('Nothing changed yet.'); return; }
    busy.current = true;
    setPending(true);
    setMessage('Saving…');
    const landed = (stored: StoredListing) => stored.bag !== null
      && (patch.name === undefined || stored.bag.name === patch.name)
      && (!('type' in patch) || stored.bag.type === (patch.type ?? undefined))
      && (patch.photo === undefined || stored.photo?.jpegBase64 === patch.photo.jpegBase64);
    const result = await repository.edit(row.id, patch as EditPatch);
    let outcome: { stored: StoredListing } | { problem: string };
    if (result.kind === 'confirmed' || result.kind === 'uncertain') {
      const settled = await settleUncertain(repository, row.id, landed);
      if (settled.kind === 'landed') outcome = { stored: settled.stored };
      else if (settled.kind === 'not-landed') {
        outcome = { problem: result.kind === 'confirmed' ? 'Saved, but another change replaced it. Check the details and save again.' : 'The catalogue didn’t save this change. Your edits are still here. Tap Save to try again.' };
      } else if (result.kind === 'confirmed') {
        // The server confirmed the write; only the follow-up read failed.
        const confirmedName = patch.name ?? row.bag.name;
        const confirmedType = 'type' in patch ? (patch.type ?? undefined) : row.bag.type;
        const bag: BagRecord = confirmedType === undefined
          ? { name: confirmedName, stock: row.bag.stock }
          : { name: confirmedName, type: confirmedType, stock: row.bag.stock };
        outcome = { stored: { id: row.id, bag, photo: patch.photo ?? photo, published: row.published } };
      } else outcome = { problem: stillUnconfirmed };
    } else outcome = { problem: result.problem };
    busy.current = false;
    setPending(false);
    if ('stored' in outcome) onDone(outcome.stored, `Saved changes to “${outcome.stored.bag?.name ?? row.bag.name}”.`);
    else setMessage(outcome.problem);
  }

  return (
    <form className="owner-form owner-edit" aria-labelledby={titleId} aria-busy={pending} noValidate
      onSubmit={event => void submit(event)}>
      <h4 id={titleId}>Edit “{row.bag.name}”</h4>
      <label>Short name (required)
        <input name="name" type="text" maxLength={maxNameLength} required value={name} disabled={pending}
          onChange={event => setName(event.currentTarget.value)} />
      </label>
      <label>Bag type (optional)
        <input name="type" type="text" maxLength={maxTypeLength} value={type} disabled={pending}
          onChange={event => setType(event.currentTarget.value)} />
      </label>
      <PhotoPicker label="Replace photo (optional)" required={false} preparePhoto={preparePhoto} disabled={pending}
        onPrepared={setReplacement} />
      {replacement && <figure className="owner-preview">
        <OwnerPhoto source={replacement.jpeg} width={replacement.photo.width} height={replacement.photo.height}
          alt="Preview of the replacement photo" className="preview-mat" />
        <figcaption>Replacement photo, {replacement.photo.width} × {replacement.photo.height} px.</figcaption>
      </figure>}
      <div className="owner-actions owner-actions-pair">
        <button type="submit" disabled={pending}>Save</button>
        <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel</button>
      </div>
      <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{message}</p>
    </form>
  );
}

type RowAction = 'stock' | 'visibility';

function ListingRow({ row, repository, preparePhoto, onStored, announce, focusRequest, onFocused }: {
  row: ListingSummary;
  repository: OwnerRepository;
  preparePhoto: PhotoPreparer;
  onStored: (stored: StoredListing) => void;
  announce: (message: string) => void;
  focusRequest: RowAction | null;
  onFocused: () => void;
}) {
  const [photo, setPhoto] = useState<PhotoRecord | null>(null);
  const [pending, setPending] = useState<RowAction | 'edit' | null>(null);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState('');
  const nameId = useId();
  const stockButton = useRef<HTMLButtonElement>(null);
  const visibilityButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;
    void repository.readPhoto(row.id).then(read => {
      if (active && read.kind === 'server') setPhoto(read.value);
    });
    return () => { active = false; };
  }, [repository, row.id]);

  // A row that moved between On display and Hidden keeps keyboard focus on its button.
  useEffect(() => {
    if (focusRequest === null) return;
    (focusRequest === 'stock' ? stockButton : visibilityButton).current?.focus();
    onFocused();
  }, [focusRequest, onFocused]);

  async function run(action: RowAction) {
    if (busy.current) return;
    busy.current = true;
    setPending(action);
    setProblem('');
    const { name } = row.bag;
    let write: Promise<WriteResult>;
    let landed: (stored: StoredListing) => boolean;
    let success: string;
    if (action === 'stock') {
      const target: StockState = row.bag.stock === 'Available' ? 'Sold out' : 'Available';
      write = repository.setStock(row.id, target);
      landed = stored => stored.bag?.stock === target;
      success = `“${name}” is marked ${target}.`;
    } else {
      const show = !row.published;
      write = show ? repository.restore(row.id) : repository.hide(row.id);
      landed = stored => stored.published === show;
      success = show ? `“${name}” is back on display at its original link.` : `“${name}” is hidden. Its link now shows “This bag isn’t available.”`;
    }
    const result = await write;
    let stored: StoredListing | null = null;
    let message: string | null = null;
    if (result.kind === 'confirmed' || result.kind === 'uncertain') {
      const settled = await settleUncertain(repository, row.id, landed);
      if (settled.kind === 'landed') stored = settled.stored;
      else if (settled.kind === 'not-landed') {
        stored = settled.stored;
        message = result.kind === 'confirmed'
          ? 'Another change replaced this one. The row shows what is saved now.'
          : 'The catalogue didn’t save this change. The row shows what is saved now. Tap again to retry.';
      } else if (result.kind === 'confirmed') {
        // Confirmed by the server; only the follow-up read failed. Show the confirmed target.
        stored = action === 'stock'
          ? { id: row.id, bag: { ...row.bag, stock: row.bag.stock === 'Available' ? 'Sold out' : 'Available' }, photo, published: row.published }
          : { id: row.id, bag: row.bag, photo, published: !row.published };
      } else message = stillUnconfirmed;
    } else message = result.problem;
    busy.current = false;
    setPending(null);
    if (stored) {
      onStored(stored);
      if (message === null) announce(success);
    }
    if (message !== null) setProblem(message);
  }

  const stockLabel = row.bag.stock === 'Available' ? 'Mark sold out' : 'Mark available';
  const disabled = pending !== null || editing;
  return (
    <li className="owner-row" aria-busy={pending !== null}>
      <OwnerPhoto source={photo} width={photo?.width ?? 1} height={photo?.height ?? 1} alt={`Photo of ${row.bag.name}`} className="owner-thumb" />
      <div className="owner-row-copy">
        <span id={nameId} className="owner-row-name">{row.bag.name}</span>
        {row.bag.type !== undefined && <span className="owner-row-type">{row.bag.type}</span>}
        <StockLabel stock={row.bag.stock} />
      </div>
      <div className="owner-row-actions">
        <button ref={stockButton} type="button" className="owner-button" aria-describedby={nameId} disabled={disabled}
          onClick={() => void run('stock')}>{pending === 'stock' ? 'Saving…' : stockLabel}</button>
        <button ref={editButton} type="button" className="owner-button secondary" aria-describedby={nameId} disabled={disabled}
          aria-expanded={editing} onClick={() => setEditing(true)}>Edit</button>
        <button ref={visibilityButton} type="button" className="owner-button secondary" aria-describedby={nameId} disabled={disabled}
          onClick={() => void run('visibility')}>{pending === 'visibility' ? 'Saving…' : row.published ? 'Hide' : 'Restore'}</button>
      </div>
      {problem !== '' && <p className="form-result row-problem" role="status" aria-live="polite">{problem}</p>}
      {editing && <EditForm row={row} photo={photo} repository={repository} preparePhoto={preparePhoto}
        onCancel={() => { setEditing(false); editButton.current?.focus(); }}
        onDone={(stored, message) => {
          setEditing(false);
          if (stored.photo) setPhoto(stored.photo);
          onStored(stored);
          announce(message);
          editButton.current?.focus();
        }} />}
    </li>
  );
}

function ListingGroup({ id, title, rows, empty, ...rowProps }: {
  id: string; title: string; rows: ListingSummary[]; empty: string;
  repository: OwnerRepository; preparePhoto: PhotoPreparer;
  onStored: (stored: StoredListing) => void; announce: (message: string) => void;
  focus: { id: string; action: RowAction } | null;
  onFocused: () => void;
}) {
  const { focus, ...shared } = rowProps;
  return (
    <section className="owner-group" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {rows.length === 0 ? <p>{empty}</p> : (
        <ul className="owner-rows">
          {rows.map(row => <ListingRow key={row.id} row={row} {...shared}
            focusRequest={focus?.id === row.id ? focus.action : null} />)}
        </ul>
      )}
    </section>
  );
}

/** The owner's saved bags, read fresh from the server. Unmounting discards every value. */
function PrivateListings({ repository, preparePhoto, refresh, notice }: {
  repository: OwnerRepository; preparePhoto: PhotoPreparer; refresh: number; notice: string;
}) {
  const [read, setRead] = useState<FreshRead<ListingSummary[]> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [focus, setFocus] = useState<{ id: string; action: RowAction } | null>(null);
  useEffect(() => {
    let active = true;
    setRead(null);
    void repository.readListings().then(result => {
      // A late answer for an ended session or an older attempt is ignored.
      if (active) setRead(result);
    });
    return () => { active = false; };
  }, [repository, attempt, refresh]);
  useEffect(() => { if (notice !== '') setAnnouncement(notice); }, [notice, refresh]);

  const onStored = useCallback((stored: StoredListing) => {
    setRead(current => {
      if (current?.kind !== 'server' || stored.bag === null) return current;
      const bag: BagRecord = stored.bag;
      const before = current.value.find(row => row.id === stored.id);
      if (before && before.published !== stored.published) setFocus({ id: stored.id, action: 'visibility' });
      return { kind: 'server', value: current.value.map(row => row.id === stored.id ? { id: row.id, bag, published: stored.published } : row) };
    });
  }, []);

  const rows = read?.kind === 'server' ? read.value : [];
  let status: string;
  if (read === null) status = 'Loading your bags…';
  else if (read.kind === 'server') status = rows.length === 1 ? '1 saved bag.' : `${rows.length} saved bags.`;
  else status = read.problem;
  const onFocused = useCallback(() => setFocus(null), []);
  const shared = { repository, preparePhoto, onStored, announce: setAnnouncement, focus, onFocused };
  return (
    <section className="owner-listings liquid-surface" aria-labelledby="owner-listings-title" aria-busy={read === null}>
      <h2 id="owner-listings-title">Your bags</h2>
      <p role="status" aria-live="polite" aria-atomic="true">{status}</p>
      <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
      {read?.kind === 'server' && <>
        <ListingGroup id="on-display-title" title="On display" rows={rows.filter(row => row.published)}
          empty="No bags on display right now." {...shared} />
        <ListingGroup id="hidden-title" title="Hidden" rows={rows.filter(row => !row.published)}
          empty="No hidden bags." {...shared} />
      </>}
      {read !== null && read.kind !== 'server' && (
        <button type="button" className="owner-button" onClick={() => setAttempt(count => count + 1)}>Try again</button>
      )}
    </section>
  );
}

/** Reads the campaign after a write and decides whether the intended change landed. */
async function settleCampaign(repository: OwnerRepository, result: WriteResult, landed: (stored: StoredCampaign) => boolean):
  Promise<{ stored: StoredCampaign } | { problem: string; stored?: StoredCampaign }> {
  if (result.kind !== 'confirmed' && result.kind !== 'uncertain') return { problem: result.problem };
  const read = await repository.readCampaign();
  if (read.kind !== 'server') return { problem: result.kind === 'confirmed' ? read.problem : stillUnconfirmed };
  if (landed(read.value)) return { stored: read.value };
  return {
    stored: read.value,
    problem: result.kind === 'confirmed'
      ? 'Another change replaced this one. The campaign shows what is saved now.'
      : 'The catalogue didn’t save this change. Your entries are still here. Try again.',
  };
}

function CampaignForm({ saved, repository, preparePhoto, onDone, onCancel }: {
  saved: StoredCampaign | null;
  repository: OwnerRepository;
  preparePhoto: PhotoPreparer;
  onDone: (stored: StoredCampaign, message: string) => void;
  onCancel?: () => void;
}) {
  const editing = saved?.details != null && saved.poster != null;
  const [title, setTitle] = useState(saved?.details?.title ?? '');
  const [message, setMessage] = useState(saved?.details?.message ?? '');
  const [poster, setPoster] = useState<PreparedChoice | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState('');
  const busy = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const trimmedMessage = message.trim();
    let write: () => Promise<WriteResult>;
    let landed: (stored: StoredCampaign) => boolean;
    if (!editing) {
      if (poster === null) { setResult('Choose a poster first.'); return; }
      const input = { title, ...(trimmedMessage === '' ? {} : { message: trimmedMessage }), poster: poster.photo };
      write = () => repository.publishCampaign(input);
      landed = stored => stored.live && stored.poster?.jpegBase64 === poster.photo.jpegBase64 && stored.details?.title === title.trim();
    } else {
      const patch: { title?: string; message?: string | null; poster?: PhotoRecord } = {};
      if (title.trim() !== saved.details!.title) patch.title = title;
      if (trimmedMessage === '' && saved.details!.message !== undefined) patch.message = null;
      if (trimmedMessage !== '' && trimmedMessage !== saved.details!.message) patch.message = trimmedMessage;
      if (poster) patch.poster = poster.photo;
      if (Object.keys(patch).length === 0) { setResult('Nothing changed yet.'); return; }
      write = () => repository.editCampaign(patch as CampaignPatch);
      landed = stored => (patch.title === undefined || stored.details?.title === patch.title.trim())
        && (!('message' in patch) || stored.details?.message === (patch.message ?? undefined))
        && (patch.poster === undefined || stored.poster?.jpegBase64 === patch.poster.jpegBase64);
    }
    busy.current = true;
    setPending(true);
    setResult(editing ? 'Saving…' : 'Publishing…');
    const outcome = await settleCampaign(repository, await write(), landed);
    busy.current = false;
    setPending(false);
    if ('problem' in outcome) setResult(outcome.problem);
    else onDone(outcome.stored, editing ? 'Saved the campaign.' : `Published the campaign “${outcome.stored.details?.title ?? title.trim()}”. It’s at the top of the Gallery now.`);
  }

  return (
    <form className="owner-form owner-edit" aria-labelledby="campaign-form-title" aria-busy={pending} noValidate onSubmit={event => void submit(event)}>
      <h4 id="campaign-form-title">{editing ? 'Edit campaign' : 'New campaign'}</h4>
      <PhotoPicker label={editing ? 'Replace poster (optional)' : 'Poster (required)'} required={!editing} preparePhoto={preparePhoto}
        disabled={pending} onPrepared={setPoster} />
      <p className="owner-note">{posterPriceReminder}</p>
      {poster && <figure className="owner-preview">
        <OwnerPhoto source={poster.jpeg} width={poster.photo.width} height={poster.photo.height} alt="Preview of the prepared poster" className="preview-mat" />
        <figcaption>Prepared poster, {poster.photo.width} × {poster.photo.height} px.</figcaption>
      </figure>}
      <label>Campaign title (required)
        <input name="title" type="text" maxLength={maxCampaignTitleLength} required value={title} disabled={pending}
          onChange={event => setTitle(event.currentTarget.value)} />
      </label>
      <label>Message (optional)
        <input name="message" type="text" maxLength={maxCampaignMessageLength} value={message} disabled={pending}
          onChange={event => setMessage(event.currentTarget.value)} />
      </label>
      <div className="owner-actions owner-actions-pair">
        <button type="submit" disabled={pending}>{editing ? 'Save' : 'Publish campaign'}</button>
        {onCancel && <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel</button>}
      </div>
      <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{result}</p>
    </form>
  );
}

/** The festival poster: publish it, edit it, take it down and show it again. */
function CampaignSection({ repository, preparePhoto }: { repository: OwnerRepository; preparePhoto: PhotoPreparer }) {
  const [read, setRead] = useState<FreshRead<StoredCampaign> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    setRead(null);
    void repository.readCampaign().then(result => { if (active) setRead(result); });
    return () => { active = false; };
  }, [repository, attempt]);

  const stored = read?.kind === 'server' ? read.value : null;
  const saved = stored !== null && stored.details !== null && stored.poster !== null;

  async function toggle() {
    if (busy.current || stored === null) return;
    busy.current = true;
    setPending(true);
    setAnnouncement('');
    const show = !stored.live;
    const outcome = await settleCampaign(repository, await repository.setCampaignLive(show), next => next.live === show);
    busy.current = false;
    setPending(false);
    if (outcome.stored) setRead({ kind: 'server', value: outcome.stored });
    setAnnouncement('problem' in outcome ? outcome.problem
      : show ? 'The campaign is back at the top of the Gallery.' : 'The campaign is taken down. Visitors no longer see it.');
  }

  let body;
  if (read === null) body = <p role="status">Loading the campaign…</p>;
  else if (read.kind !== 'server') {
    body = <><p role="status">{read.problem}</p>
      <button type="button" className="owner-button" onClick={() => setAttempt(count => count + 1)}>Try again</button></>;
  } else if (!saved || editing) {
    body = <CampaignForm saved={saved ? stored : null} repository={repository} preparePhoto={preparePhoto}
      onCancel={editing ? () => setEditing(false) : undefined}
      onDone={(next, message) => { setEditing(false); setRead({ kind: 'server', value: next }); setAnnouncement(message); }} />;
  } else {
    body = <div className="owner-campaign">
      <OwnerPhoto source={stored.poster} width={stored.poster!.width} height={stored.poster!.height}
        alt={`Campaign poster: ${stored.details!.title}`} className="owner-thumb" />
      <div className="owner-row-copy">
        <span className="owner-row-name">{stored.details!.title}</span>
        {stored.details!.message !== undefined && <span className="owner-row-type">{stored.details!.message}</span>}
        <span>{stored.live ? 'On the Gallery now.' : 'Taken down. Visitors don’t see it.'}</span>
      </div>
      <div className="owner-row-actions">
        <button type="button" className="owner-button secondary" disabled={pending} onClick={() => setEditing(true)}>Edit campaign</button>
        <button type="button" className="owner-button" disabled={pending} onClick={() => void toggle()}>
          {pending ? 'Saving…' : stored.live ? 'Take down' : 'Show on gallery'}
        </button>
      </div>
    </div>;
  }
  return (
    <section className="owner-listings liquid-surface" aria-labelledby="campaign-section-title" aria-busy={read === null || pending}>
      <h2 id="campaign-section-title">Festival campaign</h2>
      <p className="owner-note">An optional poster at the top of the Gallery, for a festival or a new drop. Take it down any time; nothing is deleted.</p>
      {body}
      <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
    </section>
  );
}

function OwnerWorkspace({ repository, preparePhoto, draft, setDraft }: {
  repository: OwnerRepository; preparePhoto: PhotoPreparer; draft: Draft; setDraft: (update: (draft: Draft) => Draft) => void;
}) {
  const [published, setPublished] = useState({ count: 0, message: '' });
  return <>
    <AddBagForm repository={repository} draft={draft} setDraft={setDraft} preparePhoto={preparePhoto}
      onPublished={message => setPublished(current => ({ count: current.count + 1, message }))} />
    <PrivateListings repository={repository} preparePhoto={preparePhoto} refresh={published.count} notice={published.message} />
    <CampaignSection repository={repository} preparePhoto={preparePhoto} />
  </>;
}

export interface OwnerAreaProps {
  readonly target: DataTarget;
  /** Replaced only by tests that run without a canvas. */
  readonly preparePhoto?: PhotoPreparer;
  /** Session settings such as the acknowledgement timeout; the page uses the defaults. */
  readonly sessionOptions?: OwnerSessionOptions;
}

export function OwnerArea({ target, preparePhoto = prepareDisplayPhoto, sessionOptions }: OwnerAreaProps) {
  const [state, setState] = useState<AreaState>({ kind: 'starting' });
  // The unsent new listing survives an ended session, so signing in again loses nothing and
  // a retry keeps its ID. Signing out on purpose discards it.
  const [draft, setDraftState] = useState<Draft>(freshDraft);
  const setDraft = useCallback((update: (draft: Draft) => Draft) => setDraftState(update), []);
  useEffect(() => {
    let session: OwnerSession;
    try {
      session = openOwnerSession(target, sessionOptions);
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
    // Options are fixed for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          <SignOutButton session={session} onSignOut={() => setDraftState(freshDraft())} />
        </OwnerIntro>
        {/* Keyed to the session: a new sign-in starts from a fresh server read. */}
        <OwnerWorkspace key={access.uid} repository={session.repository} preparePhoto={preparePhoto}
          draft={draft} setDraft={setDraft} />
      </>;
  }
}
