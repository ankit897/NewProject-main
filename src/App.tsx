import { useEffect, useLayoutEffect, useState, type ComponentType } from 'react';
import type { ShellInputs, ShellSlot } from './shell-inputs';
import { parseBagPath } from './bag-link';
import type { DataTarget } from './data-target';
import { OwnerIntro } from './OwnerIntro';
import { BackToGallery, BagDetailView, ConnectedDetail, ConnectedGallery, GalleryCards, GalleryFrame, Unavailable } from './public-views';
import { displayHandle, parseInstagramUsername, placeholderInstagramUsername } from './shop-config';


function FixtureBag({ slot, ...props }: { slot: ShellSlot; handle: string; username: string; catalogueOrigin: string }) {
  return <BagDetailView bag={{ id: slot.id, name: slot.name, stock: slot.stock, photo: slot.photo }} {...props} />;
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

  const username = parseInstagramUsername(instagramUsername);
  let view;
  if (pathname === '/') {
    // A data target means fresh public reads; without one, only local practice slots exist.
    view = dataTarget !== null
      ? <ConnectedGallery target={dataTarget} handle={handle} />
      : <GalleryFrame handle={handle}>
        {inputs.slots.length === 0
          ? <p className="empty-state liquid-surface">The catalogue is not connected.</p>
          : <GalleryCards bags={inputs.slots} />}
      </GalleryFrame>;
  } else if (pathname === '/owner') {
    view = <Owner LocalOwnerForm={inputs.LocalOwnerForm} dataTarget={dataTarget} />;
  } else if (pathname.startsWith('/bag/')) {
    // One canonical ID segment names a bag. A malformed segment shares the same neutral
    // screen as an unknown or hidden bag, so a visited path discloses nothing.
    const id = parseBagPath(pathname);
    if (dataTarget !== null) {
      view = <ConnectedDetail target={dataTarget} id={id} handle={handle} username={username} catalogueOrigin={catalogueOrigin} />;
    } else {
      const slot = id === null ? undefined : inputs.slots.find(candidate => candidate.id === id);
      view = <><BackToGallery />{slot
        ? <FixtureBag slot={slot} handle={handle} username={username} catalogueOrigin={catalogueOrigin} />
        : <Unavailable />}</>;
    }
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
