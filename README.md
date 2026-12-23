# Bag Showcase · Class 1 local practice

**Goal:** At phone width, follow a bag’s photo card to its detail page and try the owner form. The exercise works on loopback without an account, database or external service. **Loop Index** and **@yourbagshop** are placeholders.

## Preview the photos and form

Start in the folder containing `package.json`. With Node 22.12+ and npm on your path, run `npm run dev`. In this workspace you can use the supplied Node installation:

```sh
cd /home/yogendra.singh2/NewProject
export PATH="$PWD/.local-tools/node/bin:$PATH"
npm run dev
```

Open **http://127.0.0.1:5173/**. Keep the server on loopback. Dependencies are installed in this workspace; a fresh checkout needs `npm ci` and the approved local originals for the practice preview. Stop the server with Ctrl+C.

| Address on the dev server | What to check |
| --- | --- |
| `/` | At 320 CSS px the gallery has one column. Each full photo, bag name and stock label form a single link. Tab to a card and press Enter, or tap anywhere on it. |
| `/bag/60713a12-1925-4161-88a4-45ae13759ac1` | **Burgundy bag**, **Available**, with the portrait photo from `practice/photos/bag1.jpg`. Opening the address directly shows the same bag as the first card. |
| `/bag/a59e752d-c566-4d4f-8ec2-911dd81db9ea` | **Powder blue bag**, **Sold out**, with the landscape photo from `practice/photos/bag2.jpg`. Refresh to check the direct route. The sold-out photo stays in full color. |
| `/owner` | The owner is signed out. In the **Practice owner form**, choose an approved photo, enter a short name and select **Check practice form**. The result is announced on the page. Nothing is saved, uploaded or published. |

`practice/inputs.ts` assigns these two approved files explicitly to the existing IDs. The originals stay unchanged in the ignored `practice/photos/` folder. Their approval is for **local practice only**. Do not put them in `public/`, `dist/`, source control or an external service.

## Check the release shell separately

- `npm test` runs the component and configuration examples, type-checks, builds, then runs Playwright with installed Google Chrome. The browser opens both gallery cards and both direct detail routes on loopback, waits for each original to decode, checks the signed-out release owner view and inspects the built files for practice content. The test servers use ports 5174, 5175 and 4174 and stop after the run. Your own `npm run dev` server on 5173 is never started, stopped or reconfigured by a test. Use `npm run test:unit` or `npm run test:browser` to run them separately.
- To inspect **the built files**, run `npm run build` and then `npm run preview`. Open **http://127.0.0.1:4173/**. Expect **The catalogue is not connected.** Both practice detail addresses show **This bag isn’t available.** The release `/owner` has no form. Every build uses `src/no-inputs.ts`; Vite does not copy a public asset directory. Nothing is deployed.
- `.env` supplies the inert `VITE_CATALOGUE_ORIGIN=https://catalogue.example.invalid`. The displayed Bag Link uses this configured HTTPS origin, not the browser’s address. To revisit a practice detail, use its path on the loopback dev server. Do not put credentials in Vite settings.

## Required layout and accessibility checks

`tests/browser/layout-accessibility.spec.ts`, `motion-behavior.spec.ts` and `surface-fallback.spec.ts` run the Class 1 checks for Requirements 6.1–6.17 at a 320 × 640 viewport. They use a second local server on port 5175 (`PRACTICE_INPUTS=extremes`), which serves `practice/stress-inputs.ts`: the portrait and landscape practice photographs, a generated extreme-ratio fixture, a 60-character name and a 113-character Bag Link from a long configured origin. A build still gets `src/no-inputs.ts`, so neither practice module can reach release output.

`practice/photos/tall-ratio.png` (240 × 1680) is written by `tests/fixtures/geometry-fixture.ts` when the Playwright config loads. It is a generated banded test card for measuring geometry, not a bag photograph, so it carries none of the approval limits that the two real photos do.

`tests/browser/checks.ts` holds the measurements, so **Class 5 applies the same checks to the connected screens**. Each one reads what the browser computed or laid out, not a CSS declaration:

| Check | What it measures |
| --- | --- |
| `auditScreen` | Document and body scroll width against the viewport, with the three widest boxes named; WCAG contrast of every text run and control label over its real composited background; the laid-out box of every action; decoration boxes against photo, text and control boxes; and only the approved finite transform transitions in normal mode, with none in reduced/failure modes. |
| `measurePhoto` | `naturalWidth`/`naturalHeight` against the dimensions read from the source file, the laid-out ratio against the source ratio, `object-fit`, colour effects on the image and every ancestor, generated overlays, hit tests at nine points, and any other box intersecting the photo. |
| `walkFocusOrder` | Tab order with each stop's accessible name, plus the real outline width and its contrast against the backdrop. |
| `readImageSource` | Oriented pixel dimensions from the JPEG frame header or PNG header, including EXIF orientation, so a browser check compares against the file rather than a number typed into a test. |

The browser suite records the values instead of treating normal motion as zero-motion. In normal mode, `motion-behavior.spec.ts` controls the native observer and requires every eligible repeated target to transition once for 180 ms from 6 CSS px, plus exactly one expressive target for 420 ms from 16 CSS px. It records transition events, computed start/end transforms, layout-shift entries, trusted control events, and photo/mat geometry. Reduced motion and every unavailable/failure path still require zero declared or running nonessential motion and the immediate final state. `surface-fallback.spec.ts` repeats contrast, boundary and focus checks in the normal glass state and with the stylesheet’s positive backdrop `@supports` branch forced false. The installed Chrome still reports backdrop filtering support, so the suite records this as a forced fallback-branch check rather than claiming an unsupported-browser observation.

At 320 CSS px, the layout suite also checks every route at 200% root text, portrait/landscape/extreme-tall source geometry, exact served-photo bytes, the 60-character name, the long Bag Link, accessible action names and live results, literal stock text, ≥44 × 44 CSS px action boxes, reserved decoration, and release exclusion of all local-only photos and stress records. Test output and JSON attachments contain the measured contrast, target, motion, layout-shift, scroll and photo values for the current run; this README does not substitute fixed historical numbers for those observations.

## Class 3 · Start the local emulators

The Auth and Realtime Database emulators run on loopback for the demo project `demo-bag-showcase`, so nothing reaches a real Firebase project or account. `firebase-tools` is a dev dependency; no global install or `firebase login` is needed. Its Database emulator needs Java 25 or newer. In this workspace, put the supplied JDK on the path for this command only:

```sh
cd /home/yogendra.singh2/NewProject
export PATH="$PWD/.local-tools/node/bin:$PATH"
export FIREBASE_EMULATORS_PATH="$PWD/.local-tools/firebase-emulators"
PATH="$PWD/.local-tools/jdk/bin:$PATH" npm run emulators
```

Expect **All emulators ready!** with Authentication on `127.0.0.1:9099` and Database on `127.0.0.1:9000`. The first start downloads the Database emulator into `FIREBASE_EMULATORS_PATH`. If `database.rules.json` does not load, the start stops with **Failed to load initial Database Emulator rules** and the line and column. Stop with Ctrl+C.

- **Namespace:** `firebase.local.json` loads the rules into `demo-bag-showcase-default-rtdb` only. Every other namespace, including a REST request without `?ns=`, gets open read/write rules, so a check there passes falsely. Use `http://127.0.0.1:9000/<path>.json?ns=demo-bag-showcase-default-rtdb`.
- **Practice owner:** the rules pin the UID `practice-owner-uid`. Class 6 replaces every occurrence with the verified owner UID in a separate release copy.
- **Editing the rules:** the `name` and `type` checks list the characters JavaScript's `trim()` removes. Most are JSON escapes such as `\u00a0` inside a regex class, because rules regexes have no `\u` escape and this emulator rejects `\s`. Line breaks cannot sit inside a rules literal, so `beginsWith('\\n')` and similar checks use a rules escape instead. Keep both forms.

## Class 3 · Connect the owner area to the emulators

`/owner` now has a real owner area: email/password sign-in for one pre-provisioned owner, a UID gate and a private list of saved bags. It lives in its own lazily loaded chunk with the Firebase Auth and Realtime Database SDKs. The gallery and detail routes never request that chunk.

**Fail closed by default.** Only `VITE_DATA_TARGET=emulator`, exactly, on a page served from `127.0.0.1`, `localhost` or `[::1]`, connects anything. A missing, placeholder or unknown value shows **Signed out. Owner sign-in is not connected. Editing is unavailable.** The page then requests no owner chunk, initialises no Firebase app and contacts no service. Plain `npm run dev`, `npm run build` and the release preview all stay in that state; `tests/browser/owner-boundary.spec.ts` records the requests to prove it. The emulator addresses are fixed loopback constants in `src/data-target.ts`, so an environment file cannot point this target at a live account. The live target belongs to Class 6.

### Try it on the dev server

1. Terminal 1: start the emulators as in the previous section.
2. Create the practice owner once per emulator start. The emulators begin empty, so this one local setup request uses the Auth emulator's admin access. That access is for local setup only and never appears in app code:

   ```sh
   curl -s -X POST -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
     'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-bag-showcase/accounts' \
     -d '{"localId":"practice-owner-uid","email":"owner@practice.invalid","password":"practice-owner-only"}'
   ```

   `.invalid` is a reserved domain, so the address can never belong to a real person. The same practice identities are defined in `tests/emulator/harness.ts`. They never appear in `src/` or `dist/`.
3. Terminal 2: run `npm run dev:emulator`. The `emulator` mode loads `.env.emulator`, which sets only `VITE_DATA_TARGET=emulator`. Open **http://127.0.0.1:5173/owner**. This uses the same port as `npm run dev`, so stop that server first.

| Step | Expected result |
| --- | --- |
| Open `/owner` | **Owner sign-in**, the note *Local emulators: sign-in and saved changes stay on this computer.*, and no sign-up path. |
| Sign in as the practice owner | **Signed in as the owner.**, **Sign out**, and **Your bags** with **On display** and **Hidden** lists read fresh from the database. |
| Sign in with another account | *This account can’t edit the catalogue.* No list and no private data. |
| Sign out, or let the session end | The private list disappears and the sign-in form returns. |

The Class 1 practice form still appears below on the dev server. It saves nothing, as before. Publish, Edit, stock and Hide/Restore buttons arrive with the phone form in Class 4.

### How the owner repository reports a change

`src/owner/owner-repository.ts` validates every input with the Class 2 checks before sending anything, so a price in a name or a malformed photo never reaches the network. It then sends one multi-path update. Publish writes `bags/{id}` with **Available**, `photos/{id}` and `published/{id}` together. Edit writes only the supplied name, type or photo. Set stock writes only `bags/{id}/stock`. Hide removes only the marker, and Restore sets only the marker. The database rules decide who may write.

| Result | Meaning |
| --- | --- |
| `confirmed` | The server acknowledged the write. |
| `invalid` | Rejected locally. Nothing was sent. |
| `denied` | The rules refused it. Nothing changed. |
| `failed` | It definitely did not happen for another reason. |
| `uncertain` | No acknowledgement within the timeout (10 s by default), or the connection dropped. Call `readListing(id)`, then retry with the same ID or stock target if needed. |

The SDK shows a write in its local view before the server answers, and the SDK's `get()` can return that unconfirmed value while offline. Fresh owner reads therefore use the database REST API with the owner's ID token. A failed request stays `uncertain` and is never filled in from memory. Public reads (Class 5) never receive that token.

### Run the emulator suite

```sh
cd /home/yogendra.singh2/NewProject
export PATH="$PWD/.local-tools/node/bin:$PATH"
export FIREBASE_EMULATORS_PATH="$PWD/.local-tools/firebase-emulators"
PATH="$PWD/.local-tools/jdk/bin:$PATH" npm run test:emulator
```

`firebase emulators:exec` starts both emulators, runs `vitest.emulator.config.ts` and stops them again. Stop any `npm run emulators` first, because the ports are the same. `npm run test:unit` excludes `tests/emulator/**`, so it still runs without emulators.

- `tests/emulator/global-setup.ts` stops the run unless `firebase.local.json` agrees with the app's emulator target and signed-out reads of `/` and `/bags` are refused in the rules-covered namespace.
- `tests/emulator/setup.ts` removes the `FIREBASE_*_EMULATOR_HOST` variables that `emulators:exec` exports, so only the app's own configuration is tested. Before every test it clears all accounts and data and provisions the owner and a second, non-owner account.
- `tests/emulator/harness.ts` has the practice identities, REST helpers that always send `?ns=demo-bag-showcase-default-rtdb`, an independent REST sign-in and the setup-only admin helpers. `tests/emulator/sessions.ts` opens the app's own owner sessions.
- `owner-repository.test.ts` checks every operation against a fresh REST read: the covered namespace, atomic publish, field-only edits and stock changes, marker-only hide and restore (including reading and replacing a hidden photo), refusal for another account, and the uncertain paths. `owner-area.test.tsx` signs in through the page form and checks the UID gate, sign-out and an ended session.
- `rules.test.ts` tests the rules directly over REST as three ordinary clients: signed out, a different UID and the owner. It covers root, parent, shallow, query and named reads of published and hidden bags and photos; create, edit, stock, photo, hide and restore writes; malformed or extra fields, an oversized photo, invalid markers and IDs, deletions; and a publish with one invalid part, which must leave no bag, photo or marker behind. Every refusal is confirmed by a fresh owner read.

## Class 4 · Publish and maintain a bag from a phone

Signed in as the owner on `/owner` (emulator mode), the page shows **Add bag**, then **Your bags** with **On display** and **Hidden** lists.

| Step | Expected result |
| --- | --- |
| Choose a real bag photo | *Preparing the photo…*, then *Photo ready. Check the preview.* and the prepared preview with its pixel size. The photo is turned upright, converted to sRGB, shrunk to a 1280 px long edge without cropping or enlarging, and re-encoded as a JPEG of about 180 KiB (240 KiB at most). File name, EXIF and GPS data are dropped. Nothing is uploaded yet. |
| Enter a short name and tap **Publish** once | *Published “…”. It’s on display now.* A signed-out read shows one complete **Available** bag. The type is optional; there is no price, stock or upload field. |
| Choose an unreadable, HEIC, oversized or huge-pixel file | A message suggesting a smaller JPEG, PNG or WebP (or exporting HEIC as JPEG). The name and type stay; nothing is published. |
| Tap **Mark sold out** / **Mark available** | One tap saves the change. The button is disabled until the server confirms. Works while hidden too. |
| **Edit** → change name, type or photo → **Save** | Only the changed fields are written. The Bag Link stays the same. |
| **Hide** / **Restore** | Only the marker moves. Hidden bags keep their photo, name and stock and come back at the same link. |

Results are announced only after the server confirms. If the answer is lost, the page reads the server again before saying anything, keeps your input, and a retry reuses the same listing ID or stock target, so no duplicate bag appears. An unsent new bag survives an ended session; **Sign out** discards it.

`npm run test:emulator` now also runs `playwright.emulator.config.ts`: Chrome at 320 px against the emulators prepares the real practice photos (portrait, a rotated copy with camera EXIF and GPS, and seeded noise), checks the stored bytes and size, refuses bad files, and runs the publish → stock → edit → hide → restore workflow. `tests/emulator/owner-form.test.tsx` covers double taps, a rules-denied write, an ended session and a lost acknowledgement through the page's own form.

## Class 5 · Share the right bag and revisit it safely

With a data target (`npm run dev:emulator`), `/` and `/bag/{id}` read the catalogue fresh from the database over anonymous REST: `cache: 'no-store'`, `credentials: 'omit'`, never the owner's token, even in the owner's own browser. Without a target (plain `npm run dev`, every build so far) the practice slots or **The catalogue is not connected.** appear as before.

| What the visitor does | Expected result |
| --- | --- |
| Open `/` | *Loading the catalogue…*, then one card per published bag in ID order, six at a time with **Show more bags**. A successful empty read says **No bags on display right now.** A failed read says *We can’t load the catalogue right now. Try again.* with **Retry**, never a stored copy. |
| Open a published Bag Link | The bag's name, handle, stock and full photo, then “Copy this bag’s link or take a screenshot. DM the link or screenshot to @yourbagshop on Instagram to ask for the price.”, the selectable Bag Link, **Copy link** and **Open Instagram** (`https://www.instagram.com/{username}/`). Sold-out bags keep both actions. |
| Tap **Copy link** | *Link copied*. If the clipboard is refused or missing, a focused read-only field holds the same link: *Press and hold to copy this link.* |
| Open a hidden, unknown or malformed link | The same **This bag isn’t available.** screen with **Back to gallery**: no ID, image or share controls. |
| Leave, hide the tab, use Back/Forward or return from Instagram | The bag is cleared on `pagehide` or a hidden tab and read again on `pageshow` or return. Older answers are ignored, so a hidden bag never flashes back. |

`firebase.json` is the local Hosting configuration only (nothing is deployed): `dist/` as the public folder, `/bag/**` and `/owner` rewritten to `index.html`, `Cache-Control: no-store` on every HTML route and a long cache only on fingerprinted `/assets/**`. The title and description are shop-only on every route. Hosting headers do not control the database origin's caching; Class 6 observes that separately.

Tests: `src/public-reader.test.ts`, Properties 4 and 6 (`share-link.property.test.tsx`, `stale-read.property.test.tsx`), `src/hosting-config.test.ts` and `tests/browser/release-privacy.spec.ts` run with `npm test`. `npm run test:emulator` adds `tests/emulator/public-views.test.tsx` and, in Chrome, `public-privacy.spec.ts` (hidden versus unknown on refresh, Back/Forward, return from a local Instagram stand-in, a second browser, raw responses and initial HTML, then Restore and the database offline) and `connected-screens.spec.ts` (both sharing actions and the Class 1 phone checks on every connected visitor and owner state).

## Class 6 · From a checked build to two public links

Follow `lesson/class-6.md`. **Part A** is a local rehearsal: import `lesson/seed/` into the emulators, `npm run build -- --mode rehearsal`, `npm run preview -- --mode rehearsal …`, and open the seeded **Practice crescent** from `dist/`. **Part B** is the live path written as text only; every live step is **PENDING** until the owner gives separate permission and you record what you observed. Launch status is **BLOCKED** (`lesson/budget.ts`).

| File | Purpose |
| --- | --- |
| `lesson/budget.ts` | The design's sample month against every Spark meter, with what happens at each limit. Stays **BLOCKED** without launch evidence. |
| `lesson/seed/`, `lesson/seed-source/` | Emulator import with one synthetic bag and two practice identities; `npm run lesson:make-seed` rebuilds it. |
| `.env.rehearsal` | `VITE_DATA_TARGET=emulator`, project `demo-bag-showcase`, origin `http://127.0.0.1:4173`. |
| `.env.production` | Template, all lines commented out. A missing, placeholder or mixed value stops the build (`src/build-settings.ts`). |
| `lesson/access-check.mjs` | `npm run lesson:access`: the four-row access check, rehearsal on the emulators by default; live mode only for a person at a terminal with `--live` and every target named. |
| `firebase.json` | Classic Hosting target `catalogue`, `public: dist`, `**` → `/index.html`, `no-store` HTML. No site is bound. |

`npm run test:emulator` ends with `npm run test:rehearsal`, which imports the seed and repeats Part A against a rehearsal build in `dist-rehearsal/`.

## Class 7 · Read one offline sample with MCP (developer only)

See `lesson/class-7.md`. The server, client, sample file and their single dev dependency live in `lesson/mcp/` with its own `package.json` and lockfile: `cd lesson/mcp && npm ci && npm run client && npm test`. The website never imports it. Its tests and build pass with that folder uninstalled.

## Learning results versus launch readiness

These are two separate records. The first can pass now; the second cannot until a person gathers live evidence.

**Learning results (local, all automated checks passing):**

| Class | Local pass check | Where it is checked |
| --- | --- | --- |
| 1 | 320 px layout, contrast, 44 px targets, motion and fallback rules | `npm test` (Playwright, Properties 7–9) |
| 2 | Permanent Bag Links; hide/restore keeps content | `npm test` (Properties 1–3) |
| 3 | Rules deny signed-out and wrong-UID clients; atomic publish | `npm run test:emulator` (`rules.test.ts`, owner tests) |
| 4 | Photo + name + one Publish; one-tap stock; invalid file refused | `npm run test:emulator` (jsdom and Chrome), Property 5 |
| 5 | Same link copied or manually copied; hidden looks unknown; no stale details | `npm run test:emulator`, Properties 4 and 6 |
| 6 | Part A rehearsal from a built folder against the seed; budget fixture | `npm run test:rehearsal`, `lesson/budget.test.ts` |
| 7 | Offline MCP sample read; site independent of the lesson | `cd lesson/mcp && npm test`, `src/mcp-independence.test.ts` |

**Launch readiness: BLOCKED.** No owner account, project, billing status, usage meter or production cache behaviour has been inspected. Every Part B step in `lesson/class-6.md` (B1–B7) is **PENDING** with its missing permission or check. The Instagram bio stays unchanged. The real handle (`VITE_INSTAGRAM_USERNAME`) and branding still need the owner's confirmation.

## Liquid glass and the festival campaign (owner requests)

**Look:** the page now has a soft colour field (lavender, peach, lime and sky blobs, at most 45 % over the paper) behind see-through glass (`rgba(255, 253, 248, 0.6)`, `blur(22px) saturate(160%)`, a white rim highlight and rounder corners). Bag photos and posters keep their opaque mats. Every colour the field can show is listed in `--backdrop-tones` in `src/styles.css`. Property 7 and the browser contrast audit measure text over each one, so text stays at 4.5:1 or better. Without backdrop-filter support the surfaces fall back to solid `#FFFDF8`, as before.

**Festival campaign:** in `/owner`, **Festival campaign** → choose a poster, enter a title (and an optional message) → **Publish campaign**. It appears at the top of the Gallery. **Edit campaign** changes the title, message or poster; **Take down** removes it from the Gallery without deleting it; **Show on gallery** brings it back. Prices stay out of the title and message (the page refuses them) and should stay off the poster too.
