# Implementation Plan: Bag Showcase

## Overview

Build one TypeScript + React/Vite catalogue. Classic Firebase Hosting serves the app shell; Firebase Authentication identifies the single owner; Realtime Database stores both bag records and small display photos. Keeping the photo behind the same publication rule as the record lets **Hide** take both out of public reads. Stock changes are data writes, not website builds. The trade-off is base64 transfer overhead, which Class 6 budgets explicitly. No Cloud Storage bucket, Functions, App Hosting or paid add-on is needed.

This is a plan, not a runbook to execute now. Classes 1–2 use local fixtures; Classes 3–5 use local emulators. Class 6 produces a written build-to-public-URL lesson and a local rehearsal. Its live steps are instructions for a separately authorized learner, never actions for the task runner. Class 7 is a separate offline developer lesson. Read each class’s pass check before starting its exercises. Unstarred work, including the acceptance, security and accessibility checks, is required. Only `*` means optional extra practice.

## Tasks

- [x] 1. Class 1: Lay out a phone-sized issue
  - **Pass before moving on:** At 320 CSS px, the fixture Gallery, detail and owner form show editorial type, readable liquid-glass or solid-fallback chrome, full true-color bag photos on opaque mats, literal stock labels, visible focus and 44 × 44 CSS px controls without overlap or sideways scrolling. With normal motion, repeated chrome/copy/control targets make one 180 ms transition from 6 CSS px and one hero or section treatment makes one 420 ms transition; neither causes layout shift, disables a control, moves or fades a product photo or mat, replays, loops or changes native scrolling. Reduced motion and unavailable or failed enhancement show the immediate final visible state, and unsupported backdrop filtering keeps the readable solid fallback.
  - [x] 1.1 Set up the local React/Vite shell and practice inputs
    - Wire `/`, `/bag/{id}` and `/owner` to separate views. Give the local exercise two owner-approved practice photos and placeholder branding (`Loop Index`, `@yourbagshop`). Keep fixtures and any simulated owner session out of the release build. Configure the catalogue HTTPS origin separately from the browser’s current address.
    - Set up a single-run TypeScript test harness for component, browser and `fast-check` tests. No cloud project, credentials or MCP process is needed.
    - _Requirements: 1.1, 1.3, 3.1, 4.2, 8.1, 8.2, 8.4_
  - [x] 1.2 Build the gallery card, detail and owner form with shared accessible styles
    - Apply the design’s warm paper, editorial heading hierarchy and reserved collage accents. Put navigation, each Listing Card’s chrome/copy and Visitor or Owner action groups on liquid-glass surfaces, with the opaque `--surface-solid` treatment defined first and translucency/backdrop filtering enabled only by a positive `@supports` check. Preserve ≥4.5:1 text and control-label contrast in every state, the persistent focus ring, 44 × 44 CSS px controls and a one-column 320 CSS px layout without horizontal page scrolling.
    - Keep every product photo at its oriented source ratio and full opacity on a separate opaque neutral mat. Do not crop, tint, filter, blur, blend, overlay or animate the photo, its mat or an ancestor that would affect either. Keep literal **Available** or **Sold out** text, useful alt text, semantic labeled controls, polite result announcements, wrapping names/links, hidden decorative semantics and no price or commerce UI.
    - Add one small TypeScript progressive-enhancement controller using native `IntersectionObserver`, with base CSS in the final visible state. Initialize only after the document is ready, reduced motion is not requested, the API exists and observer construction succeeds; register cleanup before adding the root capability class. Reveal each eligible non-photo target once, unobserve it immediately and use one guarded finish-all path for initialization or callback failure that disconnects observation, removes entry markers and the capability class, and restores every target to its visible, static, operable final state. Apply the same cleanup when the motion preference changes. Do not add an animation library or other heavy motion dependency.
    - Give repeated Listing Card chrome/copy and repeated controls one non-repeating 180 millisecond transition from 6 CSS pixels below their final position while they remain fully opaque and operable. Give one editorial hero or section-boundary layer per page a non-repeating 420 millisecond expressive transition; do not add a second expressive transition. Reserve final layout space and change only composited transform or decorative clipping; never target product photos, mats or their moving/fading ancestors. End every effect in a static state, and retain native touch, wheel, keyboard and assistive scrolling without interception, forced positioning, snapping, parallax or replay.
    - _Requirements: 1.2, 1.3, 5.1, 5.2, 5.3, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.14, 6.15, 6.16, 6.17_
  - [x] 1.3 Add the required layout and accessibility checks
    - Keep durable component/browser regressions for portrait, landscape and tall source photos, a 60-character name and a long URL. At 320 CSS px, require no horizontal page overflow; measure every supported glass and fallback state for ≥4.5:1 text/control-label contrast, every action at ≥44 × 44 CSS px and the persistent focus treatment. Check literal stock text, enlarged text, focus order, accessible names, result announcements, reserved accents and source-faithful photos with opaque mats and no crop, dimming, tint, filter, blur, overlay or affected ancestor.
    - With normal motion enabled, record computed starts and ends. Require repeated chrome/copy/control targets to run once at 180 milliseconds from 6 CSS pixels and exactly one hero/section transition to run once at 420 milliseconds, all ending static within the design bounds without replay on reverse scroll or route return. Observe zero layout shift attributable to motion, activate each visible control by pointer and keyboard during its transition, and assert that product-photo/mat opacity, filter, transform and geometry never change. Verify touch, wheel, keyboard and assistive scrolling stay native with no interception, locking, forced repositioning, snap, hijacking or parallax, and verify the dependency/build graph contains no animation runtime.
    - Emulate reduced motion before initial render and while a transition is pending; require no nonessential transition and an immediate final visible, static and operable state. Block the script, remove `IntersectionObserver`, throw during construction and throw in a callback; require guarded cleanup to disconnect any observer, remove entry/capability markers and leave content and controls final-visible and usable. Disable backdrop-filter support and require the opaque solid fallback, visible boundary/focus treatment and ≥4.5:1 contrast. Keep all these checks for the connected screens in Class 5.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.14, 6.15, 6.16, 6.17_
  - [ ]* 1.4 Extra practice: add a tablet-width gallery snapshot
    - Use a separate snapshot test to see when the contact sheet gains a column. This is not a substitute for the required phone checks.
    - _Requirements: 6.1, 8.2_
  - [x] 1.5 Write the property test for surface fallback and contrast
    - **Property 7: Surface resolution preserves readable contrast**
    - Generate permitted text/control token pairs, supported interaction states, allowed underlays and backdrop-filter capability values. Require every resolved surface to maintain at least 4.5:1 composited contrast; unsupported filtering must choose the opaque solid fallback while preserving the specified border and focus treatment.
    - **Validates: Requirements 6.4, 6.9**
  - [x] 1.6 Write the property test for motion failure cleanup
    - **Property 8: Motion fails open to visible, operable content**
    - Generate target sets, reduced-motion preferences, observer capabilities and initialization/callback failure points. Require unavailable, disabled or failed enhancement to finish every target visibly and statically, remove entry/capability markers and leave each control enabled, visible, focusable and operable; permit an entry state only after every normal-mode capability check succeeds.
    - **Validates: Requirements 6.7, 6.10, 6.11, 6.13**
  - [x] 1.7 Write the property test for bounded finite motion
    - **Property 9: Motion plans are bounded, layout-neutral and finite**
    - Generate enabled page motion plans. Require every repeated chrome/copy/control target to run at most once within 8 CSS pixels and 200 milliseconds, with at most one expressive hero/section transition within 500 milliseconds; reject photo or moving-photo-ancestor targets, layout-geometry changes, replay, loops and continuous parallax, and require a static final state.
    - **Validates: Requirements 6.2, 6.12, 6.14, 6.15, 6.16**

- [x] 2. Class 2: Give every bag a permanent address
  - **Pass before moving on:** Give two practice bags the same name. Rename one, mark it sold out and hide it. Its saved link now looks like an unknown bag’s link. Restore it: the original link shows the renamed bag, the same photo and **Sold out**. The other bag never changes.
  - [x] 2.1 Define the TypeScript record shapes and Bag Link formatter
    - Model `/bags/{id}` (trimmed 1–60 character name, optional short type, stock), `/photos/{id}` (prepared JPEG bytes as base64, width, height) and `/published/{id}` (`true` or absent). Allow only the designed keys; reject obvious price amounts in listing text. Remind the owner to keep price tags out of photos.
    - Generate one lowercase UUID at the start of a new listing; retain it for that submission and never recycle it. Format links from the configured HTTPS origin and parse a single canonical ID segment. A rename, preview hostname, query string or hash must not change the copied link. Use this formatter for the fixture cards.
    - _Requirements: 1.2, 2.3, 3.2, 4.2, 4.3, 5.1, 5.2_
  - [x] 2.2 Connect the fixture screens to an in-memory catalogue
    - Publish a complete bag, display photo and marker together with default **Available**. Build card and detail views from the published IDs, using only public fields. The index holds IDs, never names or photos.
    - Make edit change only the supplied fields; set stock to the intended value. Hide removes only the marker; Restore puts it back. Neither deletes the saved bag or photo. Show the same neutral result for hidden and unknown IDs.
    - _Requirements: 1.2, 1.3, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 6.3_
  - [x] 2.3 Write the property test for public projections
    - **Property 1: Public cards and details agree**
    - Generate mixed catalogues. Check one matching card/detail per published ID, matching photo, name, stock and link, no hidden cards or prices, and identical hidden/unknown results.
    - **Validates: Requirements 1.2, 1.3, 4.3, 4.4, 5.2, 6.3**
  - [x] 2.4 Write the property test for changes to saved bags
    - **Property 2: Stock and visibility change independently**
    - Generate edit, set-stock, hide and restore sequences. Check field isolation, repeated writes to the same stock target, stable ID/link and preservation of the saved content, including intentional edits while hidden.
    - **Validates: Requirements 3.3, 4.1, 4.2, 4.3, 4.5**
  - [x] 2.5 Write the property test for the minimum publish input
    - **Property 3: Minimal publish is complete or rejected**
    - A valid new ID, prepared photo and valid name produce one complete create with default stock and no required type. Invalid inputs or extra fields such as price cannot produce a valid create.
    - **Validates: Requirements 3.2, 5.1**

- [x] 3. Class 3: Put the owner boundary in the database
  - **Pass before moving on:** In the emulators the practice owner can read and update a hidden photo. A signed-out client and a signed-in client with a different UID cannot read that bag or photo, list the private collections, or change anything, even when they know the ID.
  - [x] 3.1 Configure the Auth/Realtime Database emulators and write deny-by-default rules
    - Use a demo project and a pinned practice owner UID. Grant no root reads or writes. Only `/published` is publicly listable. At a named bag **and** photo, require a current `true` marker for public reads. The owner may list bag metadata and read a named hidden photo. Do not grant public parent or shallow reads on `/bags` or `/photos`.
    - Grant writes only at the specified paths to the pinned UID. Validate canonical IDs, exact keys, name/type bounds, stock, bounded JPEG encoding and positive display dimensions. Reject bag/photo deletion; allow marker removal, or `true` only for a complete bag and photo in the resulting atomic write. Leave every other path denied.
    - _Requirements: 1.2, 1.3, 3.1, 3.2, 4.3, 4.4, 4.5, 5.1, 5.2_
  - [x] 3.2 Connect the lazy-loaded owner area to the emulator repository
    - Use the official Firebase email/password Auth and database SDKs with a pre-provisioned owner. Gate the editor on the UID, clear private views on sign-out/expiry and enforce the actual permissions with rules. No app sign-up, shared password, Admin SDK key or database secret. Never pass an owner session to public reads.
    - Wire Class 2’s operations to atomic create and field-specific updates. Provide an acknowledged-write result and a fresh owner read for uncertain outcomes. Keep the development connections local; an unset target must not fall back to a live account.
    - _Requirements: 3.1, 3.2, 3.3, 4.1, 4.3, 4.5, 8.1, 8.4_
  - [x] 3.3 Add required direct rules tests for anonymous, wrong-UID and owner clients
    - Check index, root, parent, shallow, named record and named photo reads, both published and hidden. Check create, edit, stock, photo write, hide and restore permissions directly, not just whether buttons appear. A public index contains only live IDs; denied responses contain no private content.
    - Check malformed/extra fields, oversized photo, invalid marker, deletion and a publish with one invalid part. Assert the rejected multi-path write leaves **no** new bag, photo or marker. Also prove a valid owner publish succeeds.
    - _Requirements: 1.2, 1.3, 3.1, 3.2, 4.3, 4.4, 4.5, 5.1, 5.2, 7.5_

- [x] 4. Checkpoint: keep real data out until the local access checks pass
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 3.1, 4.3, 4.4, 8.2_

- [x] 5. Class 4: Publish and maintain a bag from a phone
  - **Pass before moving on:** In the local phone rehearsal, choose a real bag photo, enter just its short name and tap **Publish** once. A signed-out read shows one complete **Available** bag. An invalid file gives a useful error and no public entry. One stock tap changes the label without a separate Save.
  - [x] 5.1 Connect a phone image picker, display-photo preparation and preview
    - Bound input size and decoded pixels before large allocations. Honor orientation, convert to sRGB, resize without cropping or upscaling (long edge ≤1280 px), and re-encode to JPEG without filename, EXIF or GPS. Aim for 180 KiB; reject above 240 KiB (327,680 base64 characters). Store only the prepared photo. Revoke temporary display URLs when finished.
    - Show the actual prepared preview. For an unreadable/oversized image keep the name and form intact; suggest a smaller JPEG, PNG or WebP, or exporting JPEG for unsupported HEIC. Do not upload until Publish or an edit is saved.
    - _Requirements: 3.2, 3.3, 4.3, 6.2_
  - [x] 5.2 Wire Publish, edit, one-tap stock and Hide/Restore to the owner form
    - Publish name + prepared photo with one multi-path write; type is optional. In **On display** and **Hidden**, offer **Edit**, **Mark sold out** / **Mark available** and a separate **Hide** / **Restore**. Save only the changed fields. No price input, rebuild, extra stock-save step or destructive hide.
    - Disable pending actions and announce success only after server acknowledgement. Preserve input on failure. On an uncertain result, re-read record and marker before retrying with the same ID or stock target. An edit in another tab must not undo Hide.
    - _Requirements: 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.5, 5.1, 6.3, 7.6_
  - [x] 5.3 Write the property test for photo sizing and storage
    - **Property 5: Display-photo geometry and stored bytes are preserved**
    - Generate oriented dimensions, including tall/wide extremes, and valid prepared JPEGs. Check uniform scaling, no enlargement, at most one pixel of rounding per dimension and exact byte recovery from base64. Compare to the prepared JPEG, not the camera original.
    - **Validates: Requirements 3.2, 6.2**
  - [x] 5.4 Add required phone-form-to-emulator tests
    - Cover minimal publish, invalid file, changed photo/name/type at the old link, one-tap stock while published and hidden, then Restore. Check preview orientation, stripped metadata and size limits on real practice images. Double tap, denied write, expired session and lost acknowledgement must not create a duplicate or announce an unconfirmed save.
    - _Requirements: 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.5, 5.1, 6.2, 7.5_

- [x] 6. Class 5: Share the right bag and revisit it safely
  - **Pass before moving on:** Paste a copied link into a fresh signed-out browser; the same bag opens. Deny clipboard access and manually copy the identical link. After an acknowledged Hide, the warmed link, Back and returning to the tab all show **“This bag isn’t available.”** just like an unknown ID. Restore brings back the same photo and saved stock at that link.
  - [x] 6.1 Wire the gallery and detail to fresh, anonymous Realtime Database REST reads
    - Read `/published.json` for IDs only, sort deterministically, then fetch named records/photos in small groups, with **Show more bags**. A direct link checks its marker before reading bag and photo. Use `no-store`, omit credentials even in an owner browser, and never serve a stored catalogue. If visibility changes mid-read, recheck the marker and discard the partial result.
    - Distinguish pending, confirmed empty and service failure with **Retry**. Malformed, hidden and unknown details get the same neutral screen with **Back to gallery**, no echoed ID, image or share controls. On bad image data use a neutral placeholder, never another bag’s photo.
    - _Requirements: 1.1, 1.2, 1.3, 4.3, 4.4, 4.5, 5.2, 6.3_
  - [x] 6.2 Connect navigation and Hosting configuration to the privacy boundary
    - Clear bag text, image URLs and actions on route exit, `pagehide` and hidden tabs. On direct open, `pageshow` (including Back/Forward) or visible-tab return, show pending until a new read succeeds. Ignore older completions. Offline/quota errors must not reuse content or imply a bag sold.
    - Configure classic Hosting rewrites for `/bag/*` and `/owner`; use a generic shop-only shell and `Cache-Control: no-store` on HTML routes. Only fingerprinted, content-free assets may be long-cached. No per-bag title, preview image, structured data, sitemap entry, embedded catalogue, bundled photo, service worker or offline fallback. Hosting headers cannot establish the database origin’s cache behavior.
    - _Requirements: 1.1, 1.3, 4.2, 4.3, 4.4, 5.2_
  - [x] 6.3 Wire both sharing actions on every published detail, including sold-out bags
    - Show exactly: “Copy this bag’s link or take a screenshot. DM the link or screenshot to @yourbagshop on Instagram to ask for the price.” Substitute the configured handle. Keep name, handle, stock and full photo together for the screenshot. Display the wrapping, selectable canonical Bag Link.
    - **Copy link** writes that URL to the clipboard during the tap; announce “Link copied” only on success. On denial/missing API, focus a read-only field with the same URL and “Press and hold to copy this link.” **Open Instagram** links to `https://www.instagram.com/{username}/` using the validated configured username. The visitor chooses the screenshot or link, enters a message, attaches and sends it on Instagram. The site never prefills, attaches or sends anything.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 4.2, 5.2, 5.3_
  - [x] 6.4 Write the property test for share-link identity
    - **Property 4: Every sharing path names the same bag**
    - Vary valid IDs, configured origins, entry URLs and clipboard outcomes. Parsing the formatted link returns the original ID; displayed, clipboard and manual-copy values always equal that link.
    - **Validates: Requirements 2.3, 2.4, 4.2**
  - [x] 6.5 Write the property test for stale reads
    - **Property 6: An old response cannot reopen a hidden bag**
    - Generate navigation, suspension, resume, error and out-of-order completion sequences. No old response can repaint a bag after a new read starts, fails or returns unavailable; only current confirmed data can be shown.
    - **Validates: Requirements 1.3, 4.3, 4.4**
  - [x] 6.6 Add the required public privacy and no-price regression suite
    - Warm gallery, detail, photo and history; Hide and wait for acknowledgement. Compare hidden versus unknown on direct open, refresh, Back, return from Instagram (simulated locally) and a second signed-out browser. Inspect initial HTML, head, rendered view, index and direct bag/photo responses. Restore, then repeat the offline case: no stale flash, detail leak or cached-image fallback.
    - Inspect record shapes, owner forms, public pages, metadata, raw responses and built assets for price fields/amounts, private data or commerce functions. The instruction to **ask** for a price belongs on the detail page. Hide stops future public reads; it cannot recall screenshots or copies visitors already have.
    - _Requirements: 1.1, 1.2, 1.3, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 7.5_
  - [x] 6.7 Add required sharing and accessibility checks on the connected screens
    - Check the exact instruction and handle, successful paste, denied/unavailable clipboard fallback and ordinary HTTPS profile destination. Intercept the external link locally; do not contact Instagram or send a DM. Exercise both stock states. Apply Class 1’s 320 px, contrast, target size, keyboard, screen-reader name/status, enlarged-text and motion checks to visitor and owner success, pending, disabled and error states.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 7.5_

- [x] 7. Checkpoint: finish the local visitor and owner journeys
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 2.1, 3.2, 4.4, 6.5, 7.5, 8.2_

- [x] 8. Class 6: Teach the path from a checked Vite build to two public links
  - **Local pass:** The budget example still says **BLOCKED** without launch evidence. The learner can follow Part A of `lesson/class-6.md` without a cloud account, see the seeded bag from `dist/` and reopen its link directly. They can finish the written lesson with every unperformed live step marked **PENDING** and its reason recorded.
  - **Boundary for every task, including “run all”:** Build the kit and write the numbered learner instructions from the [Class 6 walkthrough, Parts A and B](./design.md#class-6-walkthrough-from-a-local-build-to-two-public-links). For each step give the command or console path, what the learner should see and when to stop. Put live commands in lesson text only; no task, test, CI job or build hook may invoke a live check, change an account, publish rules, deploy or edit the bio. Only the learner can record a live result after separate, explicit owner permission for that action on that target.
  - [x] 8.1 Turn the design’s budget into a local TypeScript test fixture
    - Model 24 bags **including hidden ones**, average/max JPEG 180/240 KiB, base64 expansion and 2 KiB metadata per bag. Use 500 visits/month (60 peak day), six gallery photos plus one detail/visit, 100 extra photo reads, 30 owner changes including ten photo uploads, and 25% download overhead. Budget 0.5 MB of static delivery per visit/change and ten retained 2 MB releases. Separate uploads, DB downloads and Hosting transfer; use decimal provider MB/GB versus binary image KiB.
    - Check about 5.95 MB stored and 1.11 GB/month downloaded at average photo size (under 8 MB and 1.5 GB at the cap); ≤20 MB of Hosting storage, 265 MB/month and 31 MB on the sample peak day. Compare each design meter: database storage/downloads, instance/connection/string limits, Hosting storage and **both** transfer figures, and email/password account/reset quotas. Include the stop/refusal/reset outcome for each. Use a missing-evidence example that stays blocked even when the arithmetic passes. This fixture is not a billing monitor or deployment switch.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.1, 8.2_
  - [x] 8.2 Compose an automated local handoff rehearsal from the earlier exercises
    - In a fresh emulator state, open the proposed bio route signed out, sign in as the practice owner, publish a synthetic bag, edit, copy/paste, check the profile destination, change stock both ways, hide and restore. Verify the saved link/photo/status from a separate visitor session, then hide the **emulator** bag. Keep the expected results alongside the scenario. No DM, cloud login, release or bio edit belongs in the test.
    - _Requirements: 1.1, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.5, 7.5, 7.6, 8.2, 8.10_
  - [x] 8.3 Supply the importable practice kit (Part A1–A2)
    - Add loopback-only `firebase.local.json` for `demo-bag-showcase`: Auth at `127.0.0.1:9099`, Realtime Database at `127.0.0.1:9000`, using the reviewed practice rules. Supply `lesson/seed/` in emulator import format, with practice-only identities and one published **Practice crescent**, **Available**, with a synthetic JPEG and stable UUID. Keep the seed outside `public/` and `dist/`.
    - **Check locally:** A fresh import exposes that one complete bag in the seed’s namespace; it needs no cloud login, customer data or shop photo.
    - _Requirements: 7.9, 8.5, 8.6, 8.10_
  - [x] 8.4 Separate rehearsal settings from release settings (Part A1 and B4)
    - Supply Vite `build` and `preview` scripts in `package.json`. In `.env.rehearsal` set `VITE_DATA_TARGET=emulator`, project `demo-bag-showcase` and `VITE_CATALOGUE_ORIGIN=http://127.0.0.1:4173`. Wire Auth, owner SDK writes **and anonymous REST reads** to the kit’s loopback endpoints and matching database namespace. Allow this HTTP origin only in rehearsal.
    - Supply a `.env.production` template for the learner to fill later: `VITE_DATA_TARGET=live`, emulators off, the confirmed project’s public web-app settings, exact database URL and canonical HTTPS Hosting origin. No passwords, tokens or private keys. **Check locally:** missing, placeholder or mixed targets fail before a request; rehearsal cannot fall back to a live service. Neither script publishes anything.
    - _Requirements: 7.7, 8.5, 8.6, 8.7, 8.10_
  - [x] 8.5 Write the two-terminal local exercise in `lesson/class-6.md` (Part A)
    - List prerequisites: Classes 1–5 app, installed Node/npm dependencies, Firebase CLI, compatible Java and downloaded Auth/Database emulators. Start in the folder containing `package.json`. Number these learner actions, pairing each with its result:
    - **Load:** Check `.env.rehearsal` against 8.4. In terminal 1 manually run `firebase emulators:start --config firebase.local.json --project demo-bag-showcase --only auth,database --import=./lesson/seed`. Expect both emulators ready on the listed loopback ports; leave this terminal open.
    - **Build:** In terminal 2 run `npm run build -- --mode rehearsal`. Expect success and a fresh `dist/index.html` with compiled files in `dist/assets/`. **Preview:** Run `npm run preview -- --mode rehearsal --host 127.0.0.1 --port 4173 --strictPort`. This serves `dist/`; the dev server does not check that folder.
    - **See it:** Open `http://127.0.0.1:4173`, check the seed JPEG, **Practice crescent** and **Available**, then copy its Bag Link, paste it in a new tab and refresh. Expect the same bag and Network reads at `127.0.0.1:9000` in the seed’s namespace. Stop both terminals with Ctrl+C. Stop on any mismatch. Never deploy this build. Record **local pass** only if observed; read Part B without executing it when a gate or permission is missing.
    - _Requirements: 8.2, 8.5, 8.6, 8.10_
  - [x] 8.6 Add the read-only target and permission card to the lesson (Part B1)
    - Start Part B with blank fields for **named action, exact target, owner permission, expected result, observed result and status**. The learner first needs permission to inspect the owner’s named targets. Before **any live change**, match the owner’s intended values to these screens:
    - Console avatar and `firebase login:list` → active `<ACCOUNT>`; Project settings → General → literal `<PROJECT_ID>` and registered web app. Realtime Database → instance selector → Data and Rules → `<INSTANCE_ID>`, full `<DB_URL>`, an **empty first-launch database in locked mode** (`.read` and `.write` false, no child grants).
    - Hosting → intended **classic Hosting** site → `<SITE_ID>` and `https://<SITE_ID>.web.app` (site ID can differ from project ID). Authentication → Users → `<OWNER_UID>` and distinct, already authorized `<OTHER_UID>`, not email addresses. Reserve an unused UUID `<PRACTICE_ID>` for the synthetic bag.
    - **Proceed only if** the whole card matches and the [zero-cost release gate](./design.md#free-business-launch-evidence-and-decision) passes, including Spark, no linked billing, business use, capacity and cutoff evidence. Require new, explicit permission for **each** following action on its named target. On missing evidence/permission, a mismatch, an open/shared database or a billing prompt: stop, leave unperformed steps **PENDING**, and use Part A. Never switch accounts, provision a substitute or clear a database to make it match.
    - _Requirements: 7.1, 7.4, 7.7, 7.8, 8.5, 8.7, 8.10_
  - [x] 8.7 Write the rules-only publication step (Part B2)
    - With separate owner permission for **rules only** on `<PROJECT_ID>/<INSTANCE_ID>`, the learner pins the verified `<OWNER_UID>` as sole writer in a release copy of the reviewed `database.rules.json`. In that project → Realtime Database → instance showing `<DB_URL>` → Rules, paste the reviewed rules and select **Publish**. Do not publish demo rules or grant all signed-in users access.
    - **Expect:** reopening Rules on that same instance shows the intended UID and only the designed public reads. A mismatch stops the lesson. This check does not yet prove who can write; no real bag or photo belongs in the database.
    - _Requirements: 3.1, 7.7, 7.8, 7.9, 8.5_
  - [x] 8.8 Supply the practice-write helper outside `dist/` (Part B3)
    - Add the `lesson:access` npm script backed by an ordinary Firebase client under `lesson/`. Default to the demo emulators. Restrict the exercise to the synthetic bag and stock edits below. Live mode must be human-invoked, require `--live` plus explicit project, database URL and practice ID, and refuse unattended use. It is never part of a build, CI or “run all”.
    - Use separate client sessions for the existing practice identities and sign in privately. Before **each write**, display the actual project/URL/ID, actual session UID (or “signed out”) and proposed change; require a match to the card and confirmation of separate permission for this write. Show the server result and a fresh read, without logging credentials. No Admin SDK, database secret, console write, CLI account switch or user provisioning.
    - **Check locally:** the helper exercises the rows on emulators; missing targets, unexpected sessions or absent confirmation cannot trigger a live write. Local output is labeled rehearsal only.
    - _Requirements: 3.1, 7.7, 7.8, 7.9, 8.5, 8.10_
  - [x] 8.9 Write the confirmed-database access exercise and its stop rule (Part B3)
    - After B1–B2, show the learner this manual invocation: `npm run lesson:access -- --live --project "<PROJECT_ID>" --database "<DB_URL>" --id "<PRACTICE_ID>"`. Use only the approved synthetic JPEG and **Practice crescent**. Give each row its own permission and result field at this exact target:
    - **Owner UID:** publish the synthetic name/photo → server accepts; fresh read shows **Available**.
    - **Signed out:** set stock to **Sold out** → `PERMISSION_DENIED`; fresh read still shows **Available**.
    - **Other signed-in UID:** try the identical valid stock write → `PERMISSION_DENIED`; fresh read still shows **Available**.
    - **Owner UID:** make that same stock write → server accepts; fresh read shows **Sold out**.
    - Stop on a failed sign-in, timeout or unexpected allow, denial or value. Require all four observed results on the **confirmed database before any real catalogue content, including photos**. Emulator tests, UI controls and admin access cannot pass this gate. Even a live pass does not authorize real uploads; the lesson uses synthetic data throughout.
    - _Requirements: 3.1, 7.5, 7.7, 7.8, 7.9, 8.5, 8.7, 8.10_
  - [x] 8.10 Write the final-build preview exercise (Part B4)
    - With permission to **read the practice bag on `<DB_URL>`**, have the learner fill `.env.production` from the matched card: `VITE_DATA_TARGET=live`, confirmed public web-app settings, exact `<DB_URL>` and `VITE_CATALOGUE_ORIGIN=https://<SITE_ID>.web.app`. Run `npm run build -- --mode production`. Expect a **fresh** `dist/index.html` and compiled `dist/assets/`, without the seed, lesson tools, secrets or bag data.
    - Manually run `npm run preview -- --mode production --host 127.0.0.1 --port 4173 --strictPort`. In the loopback preview, expect a Network read from **that database**, the practice JPEG, **Practice crescent**, **Sold out**, and **Copy link** equal to `https://<SITE_ID>.web.app/bag/<PRACTICE_ID>`. A loopback link or emulator read fails. Stop preview with Ctrl+C. Vite fixes settings at build time: if anything changes, rebuild and repeat the checks. Keep this checked `dist/` unchanged for Hosting. Preview is not proof of a public URL.
    - _Requirements: 7.7, 7.8, 8.5, 8.6, 8.7_
  - [x] 8.11 Prepare classic Hosting config and write the site-binding check (Part B5)
    - In the local `firebase.json`, keep the privacy headers and configure classic `hosting` with `"target":"catalogue"`, `"public":"dist"` and `"rewrites":[{"source":"**","destination":"/index.html"}]` so direct Bag Links reach the app. Do not bind a real site in the kit or add a hook that changes `dist/`.
    - In the lesson, have the learner inspect `.firebaserc` → `targets` → `<PROJECT_ID>` → `hosting` → `catalogue`. **Only if unbound**, with permission for this project/site binding, manually run `firebase target:apply hosting catalogue "<SITE_ID>" --project "<PROJECT_ID>"`. Reopen the mapping: expect **only** the verified `<SITE_ID>`. Stop on another mapping or a rebuild hook; do not use a default project alias, assume the site ID or overwrite a mismatch.
    - _Requirements: 1.3, 7.7, 7.8, 8.5, 8.7_
  - [x] 8.12 Write the Hosting-only release and URL receipt (Part B5)
    - Give the learner this command **only for a separately authorized release to `<PROJECT_ID>/<SITE_ID>`**, after the zero-cost gate, access matrix, final `dist/` preview and site binding pass: `firebase deploy --only hosting:catalogue --project "<PROJECT_ID>"`. Publish exactly the checked folder; do not rebuild or release rules, Functions or another site with it.
    - **Expect:** success for the named classic Hosting site. Copy the actual **Hosting URL** from the CLI output or Firebase Console → Hosting → that site’s domains. Compare it with the build’s canonical HTTPS origin; stop if they differ. A predicted `web.app` address is not a receipt. Leave the field **PENDING** if no release occurred.
    - _Requirements: 7.4, 7.7, 7.8, 7.9, 8.5, 8.7, 8.10_
  - [x] 8.13 Add two signed-out phone checks for the actual public links (Part B6)
    - With permission to visit the named site and practice bag, paste the **issued Hosting URL** into a fresh, signed-out phone browser. Expect the Gallery without login. Open **Practice crescent** and tap **Copy link**. No bio edit is needed to visit either address.
    - Paste that **full Bag Link** directly into a fresh signed-out browser session on the second phone and refresh. Expect the same verified HTTPS domain, `/bag/<PRACTICE_ID>`, the matching synthetic JPEG, **Practice crescent** and **Sold out**. A 404, login prompt, wrong bag or Gallery instead of detail fails. Record both exact URLs and what appeared only after observing each; a localhost address, placeholder or test report cannot pass.
    - _Requirements: 1.1, 1.3, 7.5, 7.8, 8.5, 8.8, 8.10_
  - [x] 8.14 End the lesson with the owner’s teach-back and link handoff (Part B7)
    - With separate permission to hand the verified links to the named owner, have the **owner** use Part A’s emulator to publish a synthetic photo + name in one tap, edit it, change stock both ways, hide and restore. Expect the original Bag Link to return the edited bag with its saved stock. The owner points out Hosting Usage and Realtime Database Usage in the inspection record, explains weekly and pre-promotion checks, and says what to do at 70% of any allowance or a forecast overrun: pause promotion/new uploads and review photo sizes. Hiding does not free storage or undo transfer.
    - Hand the owner the **exact phone-verified Gallery URL and published practice Bag Link**, the private `/owner` bookmark and the operating checklist in Notes. Leave the live practice bag published so the owner can open it. Any later live Hide or bio edit needs separate permission and is not a lesson task. A local teach-back can be rehearsed without live access; the live handoff stays **PENDING** until the two verified links are actually delivered.
    - _Requirements: 4.2, 7.5, 7.6, 7.8, 8.5, 8.8, 8.9, 8.10_

- [x] 9. Class 7: Read one offline sample with MCP (developer only)
  - **Pass before finishing:** The local client lists exactly `bag-sample://lesson/card` and reads `{"name":"Practice crescent","stock":"Available"}`. A different URI is refused. The website build and every visitor and owner action still work with the lesson entirely absent.
  - [x] 9.1 Wire an isolated stdio resource fixture to a lesson client
    - Keep the server, client, development dependencies and one read-only sample JSON file in a separate lesson folder, outside the app entry points and Hosting output. The client uses `resources/list` then `resources/read` for the exact URI. No MCP tools, writes, arbitrary filesystem paths, network transport, production credentials, Firebase or Instagram connection.
    - _Requirements: 8.2, 8.3, 8.4_
  - [x] 9.2 Add required offline resource and website-independence tests
    - Check the exact sample and refusal of any other URI, with network disabled and no secrets. Check app dependencies and Hosting output; exercise the visitor and owner suites without installing or running the lesson. The owner never needs MCP.
    - _Requirements: 8.3, 8.4_

- [x] 10. Final checkpoint: review the learning results separately from launch readiness
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 7.4, 7.5, 8.2, 8.3, 8.4_

- [x] 11. Festival campaign poster (Requirement 8.12, added at the owner's request)
  - [x] 11.1 Model `/campaign/details` (trimmed title 1–60, optional message 1–140, no price amounts), `/campaign/poster` (one prepared display JPEG) and `/campaign/live` (`true` or absent), with rules that make details and poster public only while live, owner-only writes, a marker only with complete details and poster, and no deletion
    - _Requirements: 3.1, 4.3, 5.1, 5.2, 8.12_
  - [x] 11.2 Show a live campaign at the top of the Gallery (poster on its own opaque mat, words on glass) and let the owner publish it with one tap, edit it, take it down and show it again from `/owner`
    - _Requirements: 3.2, 3.3, 6.2, 6.8, 8.12_
  - [x] 11.3 Add rules, form-to-emulator, privacy and phone accessibility checks; count the poster in the budget fixture
    - _Requirements: 4.3, 4.4, 6.4, 6.5, 6.6, 7.3, 8.12_

## Notes

- Properties 1–9 are each a **required** separate TypeScript `fast-check` test file: tasks 2.3–2.5, 5.3 and 6.4–6.5 preserve Properties 1–6, while tasks 1.5–1.7 cover the revised surface and motion Properties 7–9. Use at least 100 generated cases per property in memory, tag each test `Feature: bag-showcase, Property {number}: {property_text}` using its design title and retain failing seeds. Properties do not replace database, browser, accessibility or physical-phone checks. The optional tablet snapshot has no dependent work.
- **Launch status: BLOCKED.** These are human release gates. Leave each unperformed live step **PENDING** with its missing check or permission, separately from the local rehearsal result. All local classes, including the offline MCP lesson, can finish in that state. Neither plan approval nor “run all” grants live permission or supplies live evidence.

### Before any live rehearsal

| Open gate | Evidence needed to pass |
| --- | --- |
| Owner approval and intended destination | Record permission to inspect the named targets. Match the Class 6 target card: owner-controlled provider/CLI account, project ID and web app, empty locked database instance and full URL, classic Hosting site and canonical domain, owner UID and distinct authorized practice UID. Confirm the intended Instagram business account/handle and private editor bookmark. Record rights to branding/photos separately. Approve only synthetic content for this exercise; permission for one named action on one target does not cover the next. |
| Official commercial terms, limits and no billing | Record the date, owner’s region, official URLs and findings from [Firebase Terms](https://firebase.google.com/terms), [Spark plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [Hosting quotas](https://firebase.google.com/docs/hosting/usage-quotas-pricing), the [pricing table](https://firebase.google.com/pricing), [database billing](https://firebase.google.com/docs/database/usage/billing), [database limits](https://firebase.google.com/docs/database/usage/limits), the [cutoff FAQ](https://firebase.google.com/docs/database/faq-and-troubleshooting) and [Auth limits](https://firebase.google.com/docs/auth/limits). Confirm commercial use at **$0 setup and $0 recurring** for the intended use. Confirm **Spark** on the actual project, **no linked Google Cloud Billing account**, no paid trial/services, no automatic charges and owner control of who can link billing. An alert is not a cap. |
| Capacity and cutoff | Compare the actual release size, sample photo/visit and peak forecast with **every** Class 6 meter. Reconcile the design’s Hosting figures (**10 GB/month** in the guide versus **360 MB/day** in the table): budget under both and verify which cutoffs, grace periods and resets apply. Record what stops or is refused at each limit and what restores service. Unknown permission, capacity, cutoff or billing protection keeps the rehearsal local and the bio unchanged. |

### Before the owner puts the address in the bio

| Open gate | Evidence needed to pass |
| --- | --- |
| Owner’s phone and privacy | Use the **local** practice bag for the owner’s Publish, edit, stock, Hide and Restore teach-back. Warm the link and gallery, Hide and wait for acknowledgement. Reopen, refresh, use Back and return from Instagram: hidden looks like unknown, with no stale details or preview. Signed-out index, direct bag and direct display-photo reads reveal nothing about the hidden bag; the editor retains it. Restore returns the same link, photo and saved **Sold out** status. Record live permissions only from the confirmed-database exercise in 8.9. Production database-origin cache behavior and Hosting headers need their own authorized observations; mark them pending if unobserved. Do not hide the live handoff listing as part of Class 6. |
| **Second physical phone, signed out** | With permission for the named checks, open the issued Gallery URL in Instagram’s phone browser; expect the Gallery without login. Paste and refresh the exact copied practice Bag Link in a fresh signed-out normal browser on a second phone; expect its matching JPEG, short name and **Sold out**, not the Gallery. Compare to the screenshot, check manual-copy fallback and the correct profile **without sending a DM**. Recheck mobile controls with the final palette. Emulator results or a second tab on the first phone do not pass this gate. |
| Owner handoff and final decision | After both public phone checks, hand the owner the verified Gallery URL **and** the verified practice Bag Link, private editor bookmark, handle, project ID, recovery method with console MFA, originals and a **private** copy of source, rules and catalogue export. Keep the live practice bag published at handoff. Keep hidden records/photos and credentials out of public repositories and Hosting. The owner locates Hosting and Realtime Database Usage, checks weekly and before promotions, and knows the cutoff for each meter. At **70%** of any allowance or forecast overrun, pause promotion/new uploads and review photo sizes. Hide does not free storage or undo transfer. Keep a private backup; removing obsolete content or choosing a paid plan needs separate owner approval. Otherwise allow downtime until reset where applicable. |

Without evidence for **all** gates and the owner’s final sign-off, keep the bio unchanged. Nothing in this plan deploys the site, enables billing or changes Instagram. Any later release or bio change is a separate, manually authorized action.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "1.4", "1.5", "1.6", "1.7"] },
    { "id": 3, "tasks": ["2.1"] },
    { "id": 4, "tasks": ["2.2"] },
    { "id": 5, "tasks": ["2.3", "2.4", "2.5"] },
    { "id": 6, "tasks": ["3.1"] },
    { "id": 7, "tasks": ["3.2"] },
    { "id": 8, "tasks": ["3.3"] },
    { "id": 9, "tasks": ["5.1"] },
    { "id": 10, "tasks": ["5.2", "5.3"] },
    { "id": 11, "tasks": ["5.4"] },
    { "id": 12, "tasks": ["6.1"] },
    { "id": 13, "tasks": ["6.2"] },
    { "id": 14, "tasks": ["6.3"] },
    { "id": 15, "tasks": ["6.4", "6.5", "6.6", "6.7"] },
    { "id": 16, "tasks": ["8.1", "8.2"] },
    { "id": 17, "tasks": ["8.3"] },
    { "id": 18, "tasks": ["8.4"] },
    { "id": 19, "tasks": ["8.5"] },
    { "id": 20, "tasks": ["8.6"] },
    { "id": 21, "tasks": ["8.7", "8.8"] },
    { "id": 22, "tasks": ["8.9"] },
    { "id": 23, "tasks": ["8.10"] },
    { "id": 24, "tasks": ["8.11"] },
    { "id": 25, "tasks": ["8.12"] },
    { "id": 26, "tasks": ["8.13"] },
    { "id": 27, "tasks": ["8.14"] },
    { "id": 28, "tasks": ["9.1"] },
    { "id": 29, "tasks": ["9.2"] }
  ]
}
```
