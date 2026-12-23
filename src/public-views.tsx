import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { bagPath, formatBagLink } from './bag-link';
import type { Campaign } from './campaign-record';
import type { DataTarget } from './data-target';
import type { FreshResult } from './fresh-view';
import type { StockState } from './listing-record';
import { usePhotoUrl } from './photo-url';
import { createPublicReader, type PublicReader, type VisitorListing } from './public-reader';
import { ShareActions } from './ShareActions';
import { StockLabel } from './StockLabel';
import { useFreshRead } from './use-fresh-read';

/** One photo on its own opaque mat. `src: null` is a neutral placeholder, never another photo. */
export interface ShownPhoto {
  readonly src: string | null;
  readonly alt: string;
  readonly width?: number;
  readonly height?: number;
}

export interface ShownBag {
  readonly id: string;
  readonly name: string;
  readonly stock: StockState;
  readonly photo: ShownPhoto;
}

export function BagPhoto({ photo }: { photo: ShownPhoto }) {
  return <div className="photo-mat">
    {photo.src === null
      ? <span className="photo-placeholder" role="img" aria-label="Photo unavailable" />
      : <img src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} />}
  </div>;
}

export function BackToGallery() {
  return <nav className="route-nav liquid-surface" aria-label="Catalogue navigation" data-motion-target="repeated">
    <a className="back-link" href="/">Back to gallery</a>
  </nav>;
}

export function GalleryFrame({ handle, children }: { handle: string; children: ReactNode }) {
  return <section aria-labelledby="gallery-title">
    <div className="section-heading">
      <div>
        <p className="section-kicker">Current edit</p>
        <h1 id="gallery-title">Gallery</h1>
      </div>
      <span className="shop-handle">{handle}</span>
    </div>
    {children}
  </section>;
}

export function GalleryCards({ bags }: { bags: readonly ShownBag[] }) {
  return <>
    <p className="gallery-intro">Pick a bag to ask about.</p>
    <ul className="gallery">
      {bags.map(bag => (
        <li key={bag.id} className="listing-card">
          <a className="card" href={bagPath(bag.id)} aria-labelledby={`name-${bag.id}`} aria-describedby={`stock-${bag.id}`}>
            <BagPhoto photo={bag.photo} />
            <div className="card-caption liquid-surface" data-motion-target="repeated">
              <h2 id={`name-${bag.id}`}>{bag.name}</h2>
              <StockLabel stock={bag.stock} id={`stock-${bag.id}`} />
            </div>
          </a>
        </li>
      ))}
    </ul>
  </>;
}

/** The same screen for a hidden, unknown or malformed Bag Link: nothing about the bag. */
export function Unavailable() {
  return <div className="unavailable liquid-surface" data-motion-target="repeated"><h1>This bag isn’t available.</h1></div>;
}

export function BagDetailView({ bag, handle, username, catalogueOrigin }: {
  bag: ShownBag; handle: string; username: string; catalogueOrigin: string;
}) {
  return <article className="detail">
    <header className="detail-heading liquid-surface" data-motion-target="repeated">
      <p className="section-kicker">Bag reference</p>
      <h1>{bag.name}</h1>
      <div className="byline"><span>{handle}</span><StockLabel stock={bag.stock} /></div>
    </header>
    <BagPhoto photo={bag.photo} />
    <ShareActions bagLink={formatBagLink(catalogueOrigin, bag.id)} username={username} />
  </article>;
}

function Pending({ children }: { children: string }) {
  return <p className="empty-state liquid-surface" role="status" aria-live="polite">{children}</p>;
}

function ServiceError({ onRetry }: { onRetry: () => void }) {
  return <div className="unavailable liquid-surface" role="alert">
    <p>We can’t load the catalogue right now. Try again.</p>
    <button type="button" className="action-button" onClick={onRetry}>Retry</button>
  </div>;
}

/** A card or detail with its photo shown from a short-lived blob address. */
function useShownBag(listing: VisitorListing): ShownBag {
  const url = usePhotoUrl(listing.photo);
  return {
    id: listing.id,
    name: listing.name,
    stock: listing.stock,
    photo: { src: listing.photo === null ? null : url, alt: `Photo of ${listing.name}`, width: listing.photo?.width, height: listing.photo?.height },
  };
}

/** Bags read per group: the first group with the index, later ones from **Show more bags**. */
export const galleryGroupSize = 6;

interface GalleryValue {
  readonly ids: readonly string[];
  /** How many index entries have been read so far. */
  readonly read: number;
  readonly cards: readonly VisitorListing[];
  /** The live festival campaign, if any. */
  readonly campaign: Campaign | null;
}

/**
 * The owner's festival poster at the top of the Gallery. The poster keeps its own opaque
 * mat at its source ratio; the title and message sit on a separate glass caption.
 */
export function CampaignBanner({ campaign }: { campaign: Campaign }) {
  const url = usePhotoUrl(campaign.poster);
  const { title, message } = campaign.details;
  return <section className="campaign" aria-labelledby="campaign-title">
    <BagPhoto photo={{ src: url, alt: `Campaign poster: ${title}`, width: campaign.poster.width, height: campaign.poster.height }} />
    <div className="campaign-caption liquid-surface">
      <p className="section-kicker">Now on</p>
      <h2 id="campaign-title">{title}</h2>
      {message !== undefined && <p>{message}</p>}
    </div>
  </section>;
}

async function readGroup(reader: PublicReader, ids: readonly string[], signal: AbortSignal): Promise<VisitorListing[] | 'error'> {
  const reads = await Promise.all(ids.map(id => reader.readCard(id, signal)));
  if (reads.some(read => read.kind === 'error')) return 'error';
  return reads.flatMap(read => (read.kind === 'listing' ? [read.listing] : []));
}

function galleryResult(value: GalleryValue): FreshResult<GalleryValue> {
  const noBags = value.cards.length === 0 && value.read >= value.ids.length;
  return noBags && value.campaign === null ? { kind: 'empty' } : { kind: 'shown', value };
}

export function ConnectedGallery({ target, handle }: { target: DataTarget; handle: string }) {
  const reader = useMemo(() => createPublicReader(target), [target]);
  const load = useCallback(async (signal: AbortSignal): Promise<FreshResult<GalleryValue>> => {
    // The campaign is optional: if it can't be read, the Gallery still opens without it.
    const [index, campaign] = await Promise.all([reader.readIndex(signal), reader.readCampaign(signal)]);
    if (index.kind === 'error') return { kind: 'error' };
    const first = index.ids.slice(0, galleryGroupSize);
    const cards = await readGroup(reader, first, signal);
    if (cards === 'error') return { kind: 'error' };
    return galleryResult({ ids: index.ids, read: first.length, cards, campaign: campaign.kind === 'campaign' ? campaign.campaign : null });
  }, [reader]);
  const { view, retry, generation, complete } = useFreshRead(load, 'gallery');
  const [loadingMore, setLoadingMore] = useState(false);
  const more = useRef<AbortController | null>(null);
  useEffect(() => () => more.current?.abort(), []);

  const value = view.kind === 'shown' ? view.value : null;
  const showMore = useCallback(async () => {
    if (value === null || loadingMore || value.read >= value.ids.length) return;
    const mine = generation();
    more.current?.abort();
    const controller = new AbortController();
    more.current = controller;
    setLoadingMore(true);
    const next = value.ids.slice(value.read, value.read + galleryGroupSize);
    const cards = await readGroup(reader, next, controller.signal).catch(() => 'error' as const);
    setLoadingMore(false);
    // A new read (Retry, return to the tab) replaced this one: drop the late answer.
    complete(mine, cards === 'error'
      ? { kind: 'error' }
      : galleryResult({ ...value, read: value.read + next.length, cards: [...value.cards, ...cards] }));
  }, [value, loadingMore, generation, complete, reader]);

  let body: ReactNode;
  if (view.kind === 'pending') body = <Pending>Loading the catalogue…</Pending>;
  else if (view.kind === 'error' || view.kind === 'unavailable') body = <ServiceError onRetry={retry} />;
  else if (view.kind === 'empty') body = <p className="empty-state liquid-surface">No bags on display right now.</p>;
  else {
    const { ids, read, cards, campaign } = view.value;
    body = <>
      {campaign && <CampaignBanner campaign={campaign} />}
      {cards.length === 0 && read >= ids.length && <p className="empty-state liquid-surface">No bags on display right now.</p>}
      {cards.length > 0 && <>
        <p className="gallery-intro">Pick a bag to ask about.</p>
        <ul className="gallery">
          {cards.map(listing => <ConnectedCardItem key={listing.id} listing={listing} />)}
        </ul>
      </>}
      {read < ids.length && (
        <div className="show-more">
          <button type="button" className="action-button" disabled={loadingMore} onClick={() => void showMore()}>
            {loadingMore ? 'Loading more bags…' : 'Show more bags'}
          </button>
        </div>
      )}
    </>;
  }
  return <GalleryFrame handle={handle}>{body}</GalleryFrame>;
}

function ConnectedCardItem({ listing }: { listing: VisitorListing }) {
  const bag = useShownBag(listing);
  return (
    <li className="listing-card">
      <a className="card" href={bagPath(bag.id)} aria-labelledby={`name-${bag.id}`} aria-describedby={`stock-${bag.id}`}>
        <BagPhoto photo={bag.photo} />
        <div className="card-caption liquid-surface" data-motion-target="repeated">
          <h2 id={`name-${bag.id}`}>{bag.name}</h2>
          <StockLabel stock={bag.stock} id={`stock-${bag.id}`} />
        </div>
      </a>
    </li>
  );
}

function ConnectedBag({ listing, ...props }: { listing: VisitorListing; handle: string; username: string; catalogueOrigin: string }) {
  return <BagDetailView bag={useShownBag(listing)} {...props} />;
}

export function ConnectedDetail({ target, id, handle, username, catalogueOrigin }: {
  target: DataTarget; id: string | null; handle: string; username: string; catalogueOrigin: string;
}) {
  const reader = useMemo(() => createPublicReader(target), [target]);
  const load = useCallback(async (signal: AbortSignal): Promise<FreshResult<VisitorListing>> => {
    if (id === null) return { kind: 'unavailable' };
    const read = await reader.readDetail(id, signal);
    if (read.kind === 'listing') return { kind: 'shown', value: read.listing };
    return { kind: read.kind };
  }, [reader, id]);
  const { view, retry } = useFreshRead(load, `detail:${id ?? ''}`);
  let body: ReactNode;
  if (view.kind === 'pending') body = <Pending>Loading this bag…</Pending>;
  else if (view.kind === 'error') body = <ServiceError onRetry={retry} />;
  else if (view.kind === 'shown') body = <ConnectedBag listing={view.value} handle={handle} username={username} catalogueOrigin={catalogueOrigin} />;
  else body = <Unavailable />;
  return <><BackToGallery />{body}</>;
}
