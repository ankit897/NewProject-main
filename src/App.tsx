import { useEffect, useLayoutEffect, useState, type ComponentType } from 'react';
import type { ShellInputs, ShellSlot } from './shell-inputs';
import { bagPath, formatBagLink, parseBagPath } from './bag-link';
import type { DataTarget } from './data-target';
import { OwnerIntro } from './OwnerIntro';
import { StockLabel } from './StockLabel';
import { displayHandle, placeholderInstagramUsername } from './shop-config';


function BagPhoto({ photo }: Pick<ShellSlot, 'photo'>) {
  return <div className="photo-mat"><img src={photo.src} alt={photo.alt} /></div>;
}

function Gallery({ slots, handle }: Pick<ShellInputs, 'slots'> & { handle: string }) {
  return <section aria-labelledby="gallery-title">
    <div className="section-heading">
      <div>
        <p className="section-kicker">Current edit</p>
        <h1 id="gallery-title">Gallery</h1>
      </div>
      <span className="shop-handle">{handle}</span>
    </div>
    {slots.length === 0 ? <p className="empty-state liquid-surface">The catalogue is not connected.</p> : <>
      <p className="gallery-intro">Pick a bag to ask about.</p>
      <ul className="gallery">
        {slots.map(slot => (
          <li key={slot.id} className="listing-card">
            <a className="card" href={bagPath(slot.id)} aria-labelledby={`name-${slot.id}`} aria-describedby={`stock-${slot.id}`}>
              <BagPhoto photo={slot.photo} />
              <div className="card-caption liquid-surface" data-motion-target="repeated">
                <h2 id={`name-${slot.id}`}>{slot.name}</h2>
                <StockLabel stock={slot.stock} id={`stock-${slot.id}`} />
              </div>
            </a>
          </li>
        ))}
      </ul>
    </>}
  </section>;
}

function BackToGallery() {
  return <nav className="route-nav liquid-surface" aria-label="Catalogue navigation" data-motion-target="repeated">
    <a className="back-link" href="/">Back to gallery</a>
  </nav>;
}

function BagDetail({ slot, catalogueOrigin, handle }: { slot?: ShellSlot; catalogueOrigin: string; handle: string }) {
  return <>
    <BackToGallery />
    {slot ? <article className="detail">
      <header className="detail-heading liquid-surface" data-motion-target="repeated">
        <p className="section-kicker">Bag reference</p>
        <h1>{slot.name}</h1>
        <div className="byline"><span>{handle}</span><StockLabel stock={slot.stock} /></div>
      </header>
      <BagPhoto photo={slot.photo} />
      <section className="visitor-actions liquid-surface" aria-labelledby={`bag-link-title-${slot.id}`} data-motion-target="repeated">
        <h2 id={`bag-link-title-${slot.id}`}>Bag Link</h2>
        <p>Keep this reference with the bag when you contact the shop.</p>
        <dl className="bag-link"><dt>Selectable link</dt><dd><code>{formatBagLink(catalogueOrigin, slot.id)}</code></dd></dl>
      </section>
    </article> : <div className="unavailable liquid-surface" data-motion-target="repeated"><h1>This bag isn’t available.</h1></div>}
  </>;
}

type OwnerAreaComponent = ComponentType<{ target: DataTarget }>;

/**
 * Loads the owner area, and with it the Firebase SDK, as a separate chunk. Only `/owner`
 * with a recognised data target asks for it; the gallery and detail never do. A failed
 * chunk request leaves a readable message instead of an empty page.
 */
function ConnectedOwner({ target }: { target: DataTarget }) {
  const [loaded, setLoaded] = useState<{ OwnerArea: OwnerAreaComponent } | 'failed' | null>(null);

  useEffect(() => {
    let active = true;
    import('./owner/OwnerArea').then(
      module => { if (active) setLoaded({ OwnerArea: module.OwnerArea }); },
      () => { if (active) setLoaded('failed'); },
    );
    return () => { active = false; };
  }, []);

  if (loaded === null) return <OwnerIntro><p role="status">Opening the owner area…</p></OwnerIntro>;
  if (loaded === 'failed') {
    return <OwnerIntro><p role="status">The owner area didn’t load. Check the connection, then reload this page.</p></OwnerIntro>;
  }
  return <loaded.OwnerArea target={target} />;
}

function Owner({ LocalOwnerForm, dataTarget }: Pick<ShellInputs, 'LocalOwnerForm'> & { dataTarget: DataTarget | null }) {
  return <>
    <BackToGallery />
    {/* No recognised target: no sign-in, no owner chunk and no request. */}
    {dataTarget === null
      ? <OwnerIntro motionTarget><p>Signed out. Owner sign-in is not connected. Editing is unavailable.</p></OwnerIntro>
      : <ConnectedOwner target={dataTarget} />}
    {LocalOwnerForm && <LocalOwnerForm />}
  </>;
}

interface AppProps {
  pathname: string;
  inputs: ShellInputs;
  catalogueOrigin: string;
  /** The resolved data target, or `null` when the owner area must stay not connected. */
  dataTarget?: DataTarget | null;
  /** The configured shop username, shown as `@username`. */
  instagramUsername?: string;
}

export function App({ pathname, inputs, catalogueOrigin, dataTarget = null, instagramUsername = placeholderInstagramUsername }: AppProps) {
  const handle = displayHandle(instagramUsername);
  useLayoutEffect(() => {
    let active = true;
    let finish: (() => void) | undefined;

    // The enhancement is a separate optional chunk. If that request fails, base CSS
    // already presents every target in its final visible and operable state.
    void import('./motion-enhancement')
      .then(({ installMotionEnhancement }) => {
        if (active) finish = installMotionEnhancement();
      })
      .catch(() => {
        // Motion is progressive enhancement; there is nothing to recover in the UI.
      });

    return () => {
      active = false;
      finish?.();
    };
  }, [pathname]);

  let view;
  if (pathname === '/') {
    view = <Gallery slots={inputs.slots} handle={handle} />;
  } else if (pathname === '/owner') {
    view = <Owner LocalOwnerForm={inputs.LocalOwnerForm} dataTarget={dataTarget} />;
  } else if (pathname.startsWith('/bag/')) {
    // One canonical ID segment names a bag. A malformed segment shares the same neutral
    // screen as an unknown or hidden bag, so a visited path discloses nothing.
    const id = parseBagPath(pathname);
    view = <BagDetail slot={id === null ? undefined : inputs.slots.find(slot => slot.id === id)} catalogueOrigin={catalogueOrigin} handle={handle} />;
  } else {
    view = <><div className="unavailable liquid-surface" data-motion-target="repeated"><h1>Page not found</h1></div><BackToGallery /></>;
  }

  return <div className="issue">
    <header className="masthead liquid-surface">
      <div><p className="brand">Loop Index</p><p className="issue-title">The Bag Issue</p></div>
      <span className="tape" aria-hidden="true" data-motion-target="expressive" />
    </header>
    <main>{view}</main>
    <footer>
      {inputs.notice && <p>{inputs.notice}</p>}
      <p>Configured catalogue origin: <code>{catalogueOrigin}</code></p>
    </footer>
  </div>;
}
