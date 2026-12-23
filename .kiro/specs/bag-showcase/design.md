# Design Document: Bag Showcase

## Overview

A visitor opens the shop’s Instagram bio, picks a bag and sends the owner a reference. The owner runs the catalogue from a bookmarked phone page. **Sold out** keeps a bag on display; **Hide** takes the bag and its photo out of public reads without deleting either. Prices and sales stay in the conversation on Instagram.

**Build one TypeScript + React/Vite app on Firebase Spark:** classic Firebase Hosting for the web pages, Firebase Authentication for the owner, and one Realtime Database for bag records and small display photos. One project, one security policy, no custom server or build when stock changes. The trade-off is a small custom owner form and about one-third more photo bytes on the wire than binary file storage. That is reasonable for the 24-bag budget below, not for an original-resolution photo library. Keep originals with the owner. **The design fits the sample budget; the real business launch is blocked pending the checks below.**

**Why change the candidate?** [Cloudflare Pages](https://developers.cloudflare.com/pages/functions/pricing/) would serve the static front end well. Sanity Studio supplies login, uploads and publishing. However, [Sanity Free datasets are public](https://www.sanity.io/pricing): filtering a published document by a `hidden` field in React or in one query does not restrict other queries. [Drafts are private to authenticated readers with permission](https://www.sanity.io/docs/content-lake/drafts), but unpublishing a bag does not make its separate [asset documents undiscoverable in a public dataset](https://www.sanity.io/docs/content-lake/manage-assets). That is different from someone keeping an already downloaded photo. Also, a normal Studio edit followed by Publish is not a one-tap stock change; it would need a [custom document action](https://www.sanity.io/docs/studio/document-actions). Keeping React/Vite and using one rules-backed store avoids that extra publishing machinery. No Sanity or Cloudflare account is needed on the chosen path.

### What the client will see: “Loop Index / The Bag Issue”

**Loop Index** and **@yourbagshop** are placeholders, not a claimed name or account. On a warm editorial paper background, an oversized, tight-set Georgia Bold Italic masthead reads *The Bag Issue*. An acid-lime strip of torn tape sits in a reserved corner of the masthead; a thin ink rule separates it from the photos. Restrained liquid-glass surfaces frame navigation, each Listing Card shell and action groups, while each photograph remains in a plain opaque mat with glass only around, never over, the image. The effect is a zine cover with a polished contact sheet inside. The bags themselves look like the owner’s photographs.

| Phone screen | Layout and actions |
| --- | --- |
| Gallery `/` | Masthead, handle, then “Pick a bag to ask about.” One column at 320 CSS px, two when each card has room. Each card is a single link: real bag photo on a plain mat, short name in bold, then a bordered **Available** or **Sold out** label. No dimming of sold-out photos. Fetch cards in small groups as they come into view; a **Show more bags** button also reaches the rest. |
| Detail `/bag/{id}` | **Back to gallery**, bag name, handle and status next to the full, uncropped photo, so a screenshot identifies the item. Fit tall photos inside the screen without stretching. Below: the DM instruction, a wrapping selectable Bag Link, then full-width **Copy link** and **Open Instagram** controls. Both actions remain on sold-out pages. |
| Owner `/owner` | After sign-in: **Add bag**, then **On display** and **Hidden** lists. Each row shows a small true-color photo, name, current status and an action labeled **Mark sold out** or **Mark available**. One tap saves that change. **Edit** and a separate **Hide** or **Restore** button sit below it. New bag form: photo picker with preview, short name, optional type, **Publish**. No separate Upload, approval or stock-save step. |

**Exact detail copy** (substitute the configured handle): “Copy this bag’s link or take a screenshot. DM the link or screenshot to @yourbagshop on Instagram to ask for the price.” An example message for the owner to demonstrate is “Hi! What’s the price of the bag in this link? {Bag Link}” or, with a screenshot attached, “Hi! What’s the price of the bag in this screenshot?” The site never fills, attaches or sends a DM.

### Visual tokens and image treatment

Use a small, fixed token set so the editorial direction is easy to reproduce and audit:

| Token | Concrete value and use |
| --- | --- |
| Warm editorial background | `--paper: #FBF7EE`; the default page canvas. Primary ink `--ink: #211B27` is 15.7:1 on this background. |
| Editorial display type | `Georgia, "Times New Roman", serif`, bold italic for short mastheads and section headings. Body text and controls use `system-ui, sans-serif`; neither data nor interaction depends on the display style. |
| Liquid-glass surface | `--glass: rgba(255, 253, 248, 0.60)` with `backdrop-filter: blur(22px) saturate(160%)` (revised from 0.90 / 14px at the owner's request so the glass reads as glass). The page canvas carries a soft colour field: four radial blobs (lavender, peach, lime, sky) at most 45 % over `--paper`, fixed to the viewport. Every reachable tone, including the darkest overlaps, is listed in `--backdrop-tones` and checked by Property 7 and the browser contrast audit. Glass never sits over solid plum. Use it for navigation, each Listing Card shell/copy and action groups, with the opaque photo mat interrupting the glass layer so glass never crosses the image rectangle. |
| Glass border and highlight | `--glass-border: rgba(33, 27, 39, 0.22)` for a 1 CSS pixel border; `--glass-highlight: rgba(255, 255, 255, 0.9)` for an inset top highlight and `--glass-rim: rgba(255, 255, 255, 0.45)` for an inset rim. Neither replaces a visible control boundary. |
| Glass shadow | `--glass-shadow: 0 18px 40px rgba(33, 27, 39, 0.14)`; use one soft shadow, without animated glow or depth. |
| Solid fallback | `--surface-solid: #FFFDF8` for cards, navigation and action groups when backdrop filtering is absent; `--photo-mat: #F1EEE8` remains opaque in every mode. |
| Accent pairs | `#FFFFFF` on plum `#513A92` is 8.86:1; ink `#211B27` on acid lime `#CAF55B` is 13.37:1. Reserve them for actions, status and small collage accents. |
| Focus | A persistent two-color ring: 2 CSS pixels of `#FBF7EE`, then an outer 2 CSS pixel ring of `#513A92`, with at least 2 CSS pixels of separation from the control edge. Do not remove it on glass, fallback, hover, active or disabled-looking states. |

The permitted text and control-label pairs remain at least 4.5:1 in default, hover, active, focus, error and disabled states. Do not lower text or label opacity to indicate state. Recheck every substituted client palette and the composited glass result before release; if a combination misses 4.5:1, use `--surface-solid` rather than weakening the text.

Each photo sits in its own `--photo-mat` region at the oriented source aspect ratio with `object-fit: contain`. The image stays at full opacity with no CSS filter, tint, blend mode, blur, overlay or animated ancestor. Glass, collage marks and highlights stop at the mat boundary. Motion targets may animate the card’s separate glass chrome or copy, but never the photo, its mat or a parent that would move or fade them. Daylight photography and the owner preview help with color; individual screens still differ, but the app does not alter the prepared sRGB display JPEG’s color values.

Use semantic headings, labels, native links/buttons, useful photo alt text and a polite live region for results. Give each action at least 44 × 44 CSS pixels. Wrap long words and URLs, stack controls, and drop margin art rather than overflow at 320 CSS pixels. Decorative collage accents stay outside photos, text and controls and remain hidden from assistive technology.

### Motion and progressive enhancement

The normal-motion treatment balances the selected subtle and expressive directions:

- Repeated Listing Card chrome/copy and repeated controls make one 180 millisecond transition from at most 6 CSS pixels below their final position. The limit is 200 milliseconds and 8 CSS pixels. They remain fully opaque, enabled and operable throughout. A parent containing a product photo is never a motion target.
- One Hero Region or one section boundary per page may use the expressive treatment: a 420 millisecond transition of editorial heading/decorative-rule layers from at most 16 CSS pixels away or a shortened rule to the final composition. It never targets a product photo or control. No second expressive transition runs on that page.
- Every target is revealed once, is then unobserved, and remains static. Layout space is final before the transition starts; only composited transform or decorative clipping changes, so surrounding layout does not move.
- Scrolling remains native on every public page and Owner form. Do not intercept wheel, touch, keyboard or assistive scroll input; do not use scroll snapping, scroll hijacking, looping motion, continuous parallax, animated product photography or automatic replay on scroll reversal or route backtracking.

Base CSS is the final visible state. A small TypeScript controller uses the native `IntersectionObserver` only after the document is ready, reduced motion is not requested, the API exists and observer construction succeeds. It registers cleanup before adding a `motion-capable` class; only that class may enable an entry state. The observer adds the final-state marker once and immediately stops observing that target. Initialization and callback work stay inside one guarded controller whose failure path disconnects the observer, removes all entry-state markers and the root capability class, and restores every target to its final visible state. If script loading fails or JavaScript is blocked, the capability class is never added, so content starts and stays visible.

`prefers-reduced-motion: reduce` prevents the capability class from being added and overrides nonessential transitions, animations and transforms to their final values. A preference change while the page is open runs the same finish-all cleanup. The design uses native CSS and this small observer controller, not an animation library.

Define the solid fallback first. Add translucency and backdrop filtering only inside a positive `@supports` check for `backdrop-filter` or its WebKit-prefixed form. Unsupported browsers therefore keep `--surface-solid`, the same border, static highlight, shadow, focus treatment and ≥4.5:1 text and control-label contrast without depending on script.

## Architecture

```text
Instagram bio or shared link → HTTPS web.app → React visitor views
                                             → anonymous HTTPS reads → Realtime Database + Rules
Owner bookmark → same site's owner form → Firebase Auth → owner SDK writes ────────────────┘
Developer lesson → local sample via stdio MCP     (no connection to either path)
```

Hosting contains only the app shell, CSS and scripts. The database is the origin for every listing and display photo. The public reader never attaches an owner session, even in the owner’s browser. The lazy-loaded owner area uses the official Firebase Auth and database SDKs. The presentation layer adds only native CSS and one small optional `IntersectionObserver` controller; it introduces no animation runtime, data dependency or alternate navigation path. No visitor sign-in, analytics, public bucket, functions, image CDN or MCP dependency. Use one configured HTTPS origin, brand, palette and Instagram username. Verify the real handle before launch; construct an HTTPS Instagram **profile** URL from a validated username, not from arbitrary owner-supplied URLs.

## Components and Interfaces

| Interface | Contract |
| --- | --- |
| `Gallery` / `PublicReader` | Read `/published.json` for IDs only. For each card read the named bag and photo at the database origin. Sort IDs deterministically; a hidden bag is never included just because the browser once saw its ID. |
| `BagDetail` / `PublicReader` | For a well-formed ID, read `/published/{id}.json`. A missing marker (`null`) means unavailable. If true, read `/bags/{id}.json` and `/photos/{id}.json`; rules check visibility on both reads. A removal mid-read discards the item. A failed service check is an error, not evidence that a bag was sold. |
| `ShareActions` | Format `{configured HTTPS origin}/bag/{canonical id}` once. **Copy link** calls `navigator.clipboard.writeText` in the tap handler. Announce “Link copied” only on success; on denial or missing API, focus a read-only selectable field with exactly the same URL: “Press and hold to copy this link.” **Open Instagram** is a normal link to `https://www.instagram.com/{username}/`; browser or app may handle it. |
| `OwnerEditor` / `OwnerRepository` | Sign in with the pre-provisioned owner email/password. List private metadata, prepare a display photo on the phone, and issue only the field updates below. Acknowledge success after the database confirms the write. No app sign-up, shared editor password or phone/SMS auth. |
| `ListingPhoto` / `LiquidGlassFrame` | Keep each display JPEG in a dedicated opaque neutral mat with source-ratio geometry and no visual effects. Render navigation, card copy and action groups in separate glass/fallback regions around that mat; no overlay or animated ancestor may cross the photo boundary. |
| `MotionEnhancement` | Resolve a finite motion plan from reduced-motion preference and capability checks. Observe only eligible non-photo targets, reveal each once within its assigned bounds, and expose one `finishAll` failure path that returns every target to the final visible, static and operable state. It never owns scrolling or control state. |

### Fresh links and previews

Rewrite `/bag/*` and `/owner` to the same generic HTML shell. A valid published bag, a hidden bag and an unknown ID initially get the same HTTP 200 shell; the detail lookup determines the screen. The title/description and any social preview are **shop-only on every route**, even while a bag is published. No per-bag OG image/title, structured data, sitemap entries, embedded JSON, prerendered pages or product photos in the build. This gives up rich per-bag previews, so old previews generated by this site cannot disclose a hidden bag.

Use direct [Realtime Database REST reads](https://firebase.google.com/docs/database/rest/retrieve-data) with `cache: 'no-store'` and no credentials for public data. No proxy cache, offline SDK fallback, persistent catalogue store, service worker or stale-while-revalidate. Set `Cache-Control: no-store` on Hosting’s HTML routes; only fingerprinted, content-free static assets may have long cache lifetimes. Hosting headers do not control the database origin: check its actual cache behavior at rehearsal.

Clear item text, images, object URLs and actions on route exit, `pagehide` or when the tab is hidden. On direct open, back/forward (`pageshow`, including back-forward cache), or return to the visible tab, show a neutral pending view and read again before painting a bag. Ignore late responses from a previous navigation. After an acknowledged Hide, opening the old link must show **“This bag isn’t available.”** and **Back to gallery**, exactly as for an unknown ID, with no echoed ID or last-known details. Copies, screenshots, external caches already holding someone’s content and a page already seen by a visitor cannot be recalled.

## Data Models

| Location | Shape and authority |
| --- | --- |
| `/bags/{id}` | `name` (trimmed, 1–60 characters), optional `type` (short category), `stock` (exactly `Available` or `Sold out`). No price, private notes, account identifiers or arbitrary extra fields. |
| `/photos/{id}` | One display JPEG, stored as base64 text with its actual width and height. No original, filename, EXIF/GPS, public asset URL or list of past versions. Use a short-lived browser blob URL to display it; revoke it when done. |
| `/published/{id}` | Exactly `true` means published; absent means hidden or nonexistent. This is the only visibility flag. No record, photo or stock state is duplicated in the public index. |

Generate a lowercase UUID once when starting a new listing. Never derive it from a name, a photo or a list position; never recycle it. For example, `https://<site-id>.web.app/bag/42cc92d1-7607-46bc-84ae-10eaeaa5afe8` is the shape of a Bag Link, not a live address. Parse a single canonical ID segment. Copy the configured production origin, never a preview host, query string, hash or owner route. Keep the project/site name when changing the shop brand.

### Write and read permissions

Start the database in locked mode. Pin the one pre-verified Firebase Auth **UID** in deployed rules. The owner retains the project account and recovery access. An authenticated person with a different UID has only visitor reads. A login screen, a public Firebase web config and a guessed UUID are not authorization. Never ship an Admin SDK key or database secret; SDK writes run as the owner, not as a server administrator.

- No root read/write grant. Only `/published` can be anonymously listed, and it contains just live IDs. A public read of a particular `/bags/{id}` **or** `/photos/{id}` requires `published/{id} == true` in the current database. Parent lists, including shallow queries on `/bags` or `/photos`, have no public grant. The owner can list bag metadata and read a named photo even when hidden. [Realtime Database grants cascade; rules do not filter a parent read](https://firebase.google.com/docs/database/security/core-syntax).
- At the named bag, photo and marker paths, allow writes only for that UID. Enforce ID format, exact child keys, required fields, lengths, enum values, bounded JPEG encoding and positive dimensions in database rules. Do not grant deletion of bags/photos; only the visibility marker can be removed. A true marker must reference a complete bag and photo in the post-write tree. Deny every other path. Public clients have no upload, update, restore or delete permission.
- Decode a real, supported phone image, apply camera orientation, convert to sRGB, downsize without cropping/upscaling (long edge ≤1280 px), and re-encode to JPEG without original metadata. Target 180 KiB, hard limit 240 KiB (327,680 base64 characters); bound input size and decoded pixels before allocating large buffers. Never store a raw upload or render supplied HTML/SVG. Rules bound the stored shape/size; the owner’s preview confirms it depicts the actual bag. Reject obvious price amounts in text and ask the owner to keep price tags out of the shot. No OCR, price field, cart, checkout or payment integration.

### Owner state transitions

| Owner action | Committed change | What a new visitor sees |
| --- | --- | --- |
| **Publish** with only photo and name | One [atomic multi-path update](https://firebase.google.com/docs/database/web/read-and-write): bag with `Available`, prepared photo, and true marker, under the same new ID. Keep the ID for the pending submission. | A complete card and detail, never a half-uploaded item. |
| **Edit → Save** | Patch changed name/type or replace the one photo. Do not write the marker or reset stock. | Same Bag Link; updated content only if published. |
| **Mark sold out** / **Mark available** | Write the intended stock value only, even for a hidden bag. Disable the button while pending. Retrying the same target cannot flip it back. | New text on the same published bag, or still unavailable if hidden. |
| **Hide** / **Restore** | Remove / set the marker only. No rebuild, deletion of content or second Publish. | Old link is unavailable / live again, with the saved stock and photo. |

Use field-specific updates so an edit from one tab cannot accidentally undo a hide from another. For two edits to the same field, the last confirmed write wins. On an ambiguous acknowledgment, re-read the owner record and marker before retrying; do not create another ID or replay a whole stale form.
### Festival campaign (Requirement 8.12)

| Location | Shape and authority |
| --- | --- |
| `/campaign/details` | `title` (trimmed, 1–60), optional `message` (trimmed, 1–140). No price amounts; the owner is reminded to keep prices off the poster. |
| `/campaign/poster` | One prepared display JPEG, the same shape and limits as `/photos/{id}`. |
| `/campaign/live` | Exactly `true` while the poster is on the Gallery; absent when taken down or never saved. |

Details and poster are publicly readable only while `live` is `true`; the owner can always read them. Only the pinned UID writes. **Publish campaign** writes all three paths in one update; **Edit campaign** changes only the supplied fields; **Take down** / **Show on gallery** move only the marker, so nothing is deleted. On the Gallery the poster sits on its own opaque mat at its source ratio with the title and message on a separate glass caption; a taken-down campaign leaves the page and raw responses exactly as if none had been saved. A campaign read failure never blocks the Gallery. The poster adds one stored image and one read per visit to the budget.

## Correctness Properties

*A property is a behavior that must hold across all valid executions. These properties connect the requirements to automated checks; browser examples still cover visual composition and interaction details that are not meaningful randomized inputs.*

### Property 1: Public cards and details agree

For all valid catalogues, the complete gallery contains exactly one card per published ID and none for other IDs. Each card and its detail agree on ID, photo, name, literal stock label and Bag Link. Only the specified public fields appear; no price field or amount is generated. Hidden and unknown IDs produce the same detail result, with no bag data.

**Validates: Requirements 1.2, 1.3, 4.3, 4.4, 5.2, 6.3**

### Property 2: Stock and visibility change independently

For all saved bags and sequences of edit, set-stock, hide and restore operations, only the targeted fields change. Setting stock twice to the same target has the same effect as once. Hiding then restoring a published bag without intervening edits recovers the original record, photo and stock; intentional edits made while hidden survive restoration. The ID and Bag Link remain constant throughout.

**Validates: Requirements 3.3, 4.1, 4.2, 4.3, 4.5**

### Property 3: Minimal publish is complete or rejected

For all valid new IDs, nonblank valid names and prepared photos, submitting just the name and photo produces one create operation containing the matching bag, photo and published marker, with `Available` stock and no required type. Inputs outside the write schema, including extra price fields, do not produce a valid create operation.

**Validates: Requirements 3.2, 5.1**

### Property 4: Every sharing path names the same bag

For all valid IDs and configured catalogue origins, parsing the formatted Bag Link returns the original ID. The displayed URL, clipboard payload and manual-copy value equal that formatted URL, independent of the browser’s entry URL, query parameters or clipboard outcome.

**Validates: Requirements 2.3, 2.4, 4.2**

### Property 5: Display-photo geometry, bytes and presentation are preserved

For all supported oriented source dimensions, the resize plan uses one scale factor on both axes, never enlarges the source, and rounds to output pixels with at most one pixel of rounding error per dimension. For all valid prepared JPEGs and supported presentation states, decoding the stored base64 yields the exact prepared bytes, and the presentation plan keeps the photo on an opaque neutral mat at full opacity with no tint, filter, blend, blur, overlay, transform, parallax or motion target affecting the photo. Glass regions and motion targets stop outside the photo mat. The byte comparison is to the prepared display JPEG, not the uncompressed camera original.

**Validates: Requirements 3.2, 6.2, 6.8**

### Property 6: An old response cannot reopen a hidden bag

For all sequences of navigation, suspend/resume, fetch completion and failure events, the detail view can show bag data only after a successful published read for the **current** navigation. Starting another read clears the prior view. Older completions cannot overwrite a newer unavailable result; a failed check never resurrects saved details.

**Validates: Requirements 1.3, 4.3, 4.4**

### Property 7: Surface resolution preserves readable contrast

For all permitted text and control-label token pairs, supported interaction states, allowed underlays and backdrop-filter capability values, the resolved liquid-glass or solid-fallback surface has a composited contrast ratio of at least 4.5:1. When backdrop filtering is unsupported, resolution always chooses the opaque solid fallback while preserving the specified border and focus treatment.

**Validates: Requirements 6.4, 6.9**

### Property 8: Motion fails open to visible, operable content

For any set of motion targets, reduced-motion preference, observer capability and initialization or callback failure point, an unavailable, disabled or failed enhancement resolves every target to its final visible state. It removes entry markers and leaves every control’s enabled, visible, focusable and operable state unchanged. An entry state can exist only after all normal-mode capability checks succeed.

**Validates: Requirements 6.7, 6.10, 6.11, 6.13**

### Property 9: Motion plans are bounded, layout-neutral and finite

For any enabled page motion plan, every repeated Listing Card chrome/copy or control target transitions at most once, moves no more than 8 CSS pixels and lasts no more than 200 milliseconds; the plan contains at most one expressive Hero Region or section-boundary transition lasting no more than 500 milliseconds. No target includes a product photo or its moving ancestor, no transition changes reserved layout geometry, and every effect ends in a static final state without replay, loop or continuous parallax.

**Validates: Requirements 6.2, 6.12, 6.14, 6.15, 6.16**

## Error Handling

| Condition | Visible result and recovery |
| --- | --- |
| Loading / empty gallery | Show a neutral loading state; only a successful empty index shows “No bags on display right now.” Neither requires sign-in. |
| Malformed, unknown or hidden link | Same unavailable screen and shop-only metadata. If a previously authorized read is denied mid-load, check the marker again; omit a now-hidden card. Never render partial details on an unconfirmed detail page. |
| Offline, quota cutoff or origin error | “We can’t load the catalogue right now. Try again.” **Retry** starts a fresh read. No cached photo/name fallback and no claim that a bag is sold. If Hosting itself is disabled, the provider may show its own error before the app loads. |
| Unreadable or oversized photo | Preserve the form. Explain “Choose a smaller JPEG, PNG or WebP.” Decode phone formats only where supported; suggest exporting a JPEG for an unsupported HEIC. If the server returns invalid image data, show a neutral placeholder, never a different bag’s photo. |
| Sign-in, write failure or uncertain result | A non-owner sees no editor; an expired owner session prompts sign-in. Keep the edited fields in the current form, report the pending/failed state, and check server state on reconnect. Never announce “Published” from local optimistic state. |
| Clipboard or app handoff unavailable | Offer manual copy as above. The visible handle and ordinary web profile link still work without the Instagram app. The visitor decides whether to log in and send anything. |
| Backdrop filtering unsupported | Use the opaque `#FFFDF8` solid fallback immediately. Keep the same border, static highlight, shadow, focus ring and contrast-qualified ink/control pairs; do not hide or simplify any action. |
| Motion unavailable, reduced or failed | Keep or restore final visible styles for all targets, disconnect observation and remove motion-only markers. Controls retain their normal enabled and focus behavior. Content use and native scrolling never depend on the enhancement. |

## Testing Strategy

- **Property tests:** TypeScript `fast-check` with a single-run test runner, **at least 100 generated cases per property**, in memory. Tag each test `Feature: bag-showcase, Property {number}: {property_text}` using its property title. Generate mixed published/hidden and both stock states, boundary-length names, UUIDs, extreme portrait/landscape ratios, valid prepared bytes, out-of-order fetches, surface/state/support combinations, target sets, capability/failure stages and motion plans. Retain failing seeds. No cloud calls in this suite.
- **Examples and integrations:** Use a local Firebase emulator with anonymous, wrong-UID and owner sessions. Check direct list, item, photo and write permissions separately from the UI, including parent/shallow reads, a missing marker, an oversized photo, invalid marker and a rejected multi-path publish with no partial record. Inspect form fields, raw response shapes, routes and HTML/head for accidental price, commerce or listing metadata. Mock clipboard refusal; verify actual copying and the profile link on a phone without sending a message.
- **Visual and device checks:** Use portrait, landscape and tall real photographs beside their prepared source, plus the longest supported name. At 320 CSS pixels check public and owner screens for no horizontal page scroll; measure every action box and every text/control-label contrast pair, including glass compositing, focus, error and disabled states. Verify the editorial hierarchy remains readable, collage accents do not obstruct content, glass stops outside each opaque photo mat, and photo pixels are not dimmed, tinted, blurred, cropped or overlaid. Test keyboard order, screen reader names/status and increased text size. Repeat in Instagram’s browser and a normal mobile browser.
- **Normal-motion checks:** With reduced motion off and `IntersectionObserver` available, scroll down, up and back to each target. Record transition starts/ends and computed transforms: repeated card chrome/copy and controls run once, move no more than 8 CSS pixels and end within 200 milliseconds; no more than one hero/section transition runs and it ends within 500 milliseconds; nothing replays or continues moving. Product-photo opacity, filter and transform remain unchanged. Observe layout shifts during each transition and require zero shift attributable to motion. During an active transition, activate every visible control by pointer and keyboard and confirm no disabled, hidden, focus or action loss. Confirm touch, wheel, keyboard and assistive scrolling stay native with no snap, hijack or parallax.
- **Reduced-motion checks:** Emulate `prefers-reduced-motion: reduce` before initial render and toggle it while a normal transition is pending. Assert no nonessential transition or animation starts, every target is immediately in its final visible state, product photos remain static, and all controls and native scrolling remain usable.
- **Fallback and failure checks:** Test a browser without backdrop-filter support and require opaque `#FFFDF8` surfaces, visible boundaries/focus and ≥4.5:1 text and control-label contrast. Then block the motion script, remove `IntersectionObserver`, throw during observer construction and throw in a callback. In every case, content and controls must finish visible and static with readable solid/glass styling; the catalogue and owner workflow remain usable. These are fallback/readability checks, not permission to weaken the primary design.
- **Privacy regression:** Warm a published detail, gallery, photo request and back history. Hide the practice bag and wait for acknowledgment. Reopen from the copied link, refresh, return from Instagram, use Back, and open in a second signed-out browser. Compare against an unknown ID, including initial HTML, head and raw database results. Repeat after restore and with the origin offline. No stale item may flash on resume or survive an error. These are proposed tests, not reported passes.

## Free business launch: evidence and decision

**Target:** $0 setup and $0 recurring platform fees for the stated usage, on the included `web.app` address. No custom domain, payment service or paid trial. **Status: BLOCKED for a real launch.** The published terms and model support the design; no owner account, billing linkage, usage meter or production cache behavior has been inspected. There is also a specific Hosting limit discrepancy below.

**Official evidence checked 2026-12-19.** [Firebase Terms, modified 2026-12-04](https://firebase.google.com/terms), expressly cover trade/business use and identify the terms governing Hosting, Realtime Database and Auth. This is the owner’s own catalogue using their photos, not resale of the hosting service. [Firebase’s plan guide](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) distinguishes no-payment-information Spark from billing-linked Blaze; [classic Hosting](https://firebase.google.com/docs/hosting) includes HTTPS provider subdomains. Linking a Cloud Billing account, even through another Google Cloud product, can change the plan to Blaze. Do not link one. [Cloud Storage for Firebase requires Blaze](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024); this design uses **no Storage bucket**. No App Hosting, Functions, paid backups, SMS, billing-enabled extension or other paid service. Provider material in this guide: Content was rephrased for compliance with licensing restrictions.

**Illustrative month, not a traffic guarantee:** 24 bags including hidden stock; one 180 KiB average display JPEG (240 KiB maximum) each. Assume 500 visits, peak 60 in one day; six gallery photos and one fresh detail fetch per visit; 30 owner changes, including ten new/replacement photo uploads, and 100 extra photo fetches for previews or retries. Allow 0.5 MB of static delivery per visit or owner change. Metered GB/MB below are decimal; image KiB are binary.

| Meter and official source | Budget at this usage | What happens at the limit on Spark |
| --- | --- | --- |
| [Database storage and downloads](https://firebase.google.com/docs/database/usage/billing), [cutoff FAQ](https://firebase.google.com/docs/database/faq-and-troubleshooting): **1 GB stored; 10 GB/month downloaded** | Average photo encodes to 240 KiB. With 2 KiB per bag for records/index, `24 × 242 KiB ≈ 5.95 MB`; even at the image cap, under 8 MB. `(500 × 7 + 100) × 240 KiB ≈ 0.885 GB` downloaded; add 25% for records, protocol, console and retries: **1.11 GB/month** (under **1.5 GB** even at the photo cap). Ten max-size uploads add ≤3.28 MB inbound, not ten builds. Replacement overwrites; hidden photos still occupy storage. | Database service can be shut off on exceeding storage or downloads, without paid overage. Download allowance resets next billing cycle. Storage does not shrink at reset: reduce stored bytes before relying on the service again. |
| [Database operational limits](https://firebase.google.com/docs/database/usage/limits) and [FAQ](https://firebase.google.com/docs/database/faq-and-troubleshooting): one default instance; **100 simultaneous realtime connections**; **10 MB/string** | One instance; about two live connections (owner tab and console). Short, non-streaming visitor REST reads do not count as realtime connections. Largest photo string ≤0.328 MB. | Extra realtime connections are refused until one closes; existing ones continue. Oversize strings are rejected; there is no automatic larger instance. |
| [Hosting storage and transfer](https://firebase.google.com/docs/hosting/usage-quotas-pricing) and [pricing table](https://firebase.google.com/pricing): **10 GB storage**; guide says **10 GB/month** transfer, table lists **360 MB/day** | Budget ten retained releases at ≤2 MB each: ≤20 MB. `530 × 0.5 MB = 265 MB/month`; 60 visits plus two owner sessions ≈31 MB on a peak day. Database photo bytes are counted above, not as Hosting traffic. | At the storage cap new releases cannot deploy until space is freed. The guide describes a short transfer grace period followed by site disablement until next month. **Do not assume how the daily figure is enforced.** Budget under both and confirm the operative cutoff/reset for this project before launch. |
| [Authentication limits](https://firebase.google.com/docs/auth/limits) and [Spark inclusions](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans): ordinary email/password Auth, no Identity Platform upgrade | One pre-provisioned account versus 100 new accounts/hour/IP; no visitor accounts. Normally zero reset emails, allow one on a recovery day versus 150/day on Spark. No paid sign-in method. | Requests over rate/mail quotas can be limited or refused; wait before retrying. No automatic paid recovery or SMS fallback. |

**Release gate:** The owner and learner must record the date, current official terms for the owner’s region, the actual project ID/subdomain, **Spark** in Firebase and **no linked billing account** in Google Cloud Billing. Confirm both Hosting transfer figures and their over-limit outcome against current project/provider information. Compare actual release bytes, a sample upload/visit and peak-day forecast with each meter. Check who can link billing or enable services; leave billing authority with the owner, with no paid products or trial credits. A usage alert is not a spending cap. **If business permission, capacity, cutoff behavior or protection against automatic charges cannot be confirmed, keep the bio unpublished.** Stay with a local rehearsal rather than accepting an upgrade prompt.

## Learning Classes

Classes 1–5 use local fixtures and emulators. Class 6 can be completed as a written lesson and local rehearsal even when launch is blocked. Its live steps are separate and pending. Leave the Instagram bio unchanged. Class 7 stays offline.

| Class and learning goal | Exercise | Learner-visible pass/fail check |
| --- | --- | --- |
| 1. Design a phone-sized issue | Lay out gallery, detail and owner row with fixture photos and placeholder branding. | At 320 px the full bag, status words and separate buttons are visible; no overlap or sideways scrolling. |
| 2. Give each bag an identity | Model two bags with the same name; implement links, publish, stock and visibility using an in-memory repository. | Rename one bag, mark it sold out, hide and restore it. Its original link returns that same photo, still sold out; the other bag is unchanged. |
| 3. Put permissions at the database | Connect to local Auth/database emulators and exercise the rules with a practice owner and two visitor contexts. | Owner can write a photo. Signed-out and wrong-UID clients cannot write or read a hidden bag/photo, even directly. |
| 4. Publish from a phone | Connect the owner form to photo preparation and the atomic create. Try a supported real photo, then an invalid file. | Photo + name + one **Publish** produces one complete card; the invalid file produces a helpful error and no public entry. One stock tap needs no Save. |
| 5. Share and revisit | Wire gallery/detail reads and the two sharing actions. Rehearse a denied clipboard, warm link, hide and restore. | Correct URL can be pasted or copied manually, profile opens without a sent message, and the old link alternates between neutral and restored with no stale details. |
| 6. Take a build from laptop to public URL | Follow the walkthrough below: preview the built files locally, then read through the permission, release and handoff checks. | Local: the practice bag opens directly from `dist/`. Live, only if authorized: the owner receives two phone-verified public links and can teach back the operating steps and quota limits. |
| 7. Developer only: read one MCP resource | In an isolated local lesson, a stdio fixture server advertises only `bag-sample://lesson/card`, backed by one read-only sample JSON file. Use `resources/list`, then `resources/read` on that exact URI. | Offline result: `{"name":"Practice crescent","stock":"Available"}`. Another URI is refused; no tools, write capability, arbitrary filesystem path, network, secrets or live Firebase/Instagram connection. Remove the lesson entirely: all visitor and owner checks still pass. |

Keep the MCP fixture, client and development dependencies outside the app entry points and Hosting output. The owner never installs or runs them.

### Class 6 walkthrough: from a local build to two public links

#### A. Rehearse locally, even if launch is blocked (8.5, 8.6, 8.10)

**You need:** the Classes 1–5 app with Node/npm dependencies installed, Firebase CLI, compatible Java and downloaded Auth/Realtime Database emulators. The lesson kit must supply `.env.rehearsal`, Vite `build` and `preview` scripts, loopback-only `firebase.local.json` and `lesson/seed/` (one synthetic listing). Open two terminals in the folder containing `package.json`. No cloud account or shop photo is needed. Stop at the first result that differs from the one shown.

1. **Choose local data.** In `.env.rehearsal`, check `VITE_DATA_TARGET=emulator`, project `demo-bag-showcase` and `VITE_CATALOGUE_ORIGIN=http://127.0.0.1:4173`. **Expect:** sign-in points to `127.0.0.1:9099`; owner writes and visitor reads point to `127.0.0.1:9000` in the seed’s database namespace. No live fallback.
2. **Load the practice data.** In terminal 1 run:
   ```bash
   firebase emulators:start --config firebase.local.json --project demo-bag-showcase --only auth,database --import=./lesson/seed
   ```
   **Expect:** both [emulators](https://firebase.google.com/docs/emulator-suite/connect_rtdb) report ready on those ports. Leave them running.
3. **Make a production build with practice settings.** In terminal 2 run `npm run build -- --mode rehearsal`. **Expect:** Vite finishes without errors. In the project folder, open `dist/`: look for `index.html` and compiled files in `assets/`.
4. **Open the built Gallery.** In terminal 2 run:
   ```bash
   npm run preview -- --mode rehearsal --host 127.0.0.1 --port 4173 --strictPort
   ```
   Open `http://127.0.0.1:4173`. **Expect:** the practice JPEG, **Practice crescent**, **Available**. Paste its copied Bag Link in a new tab and refresh; the same bag opens. Browser developer tools → Network shows data reads at `127.0.0.1:9000`. This [preview serves `dist/`](https://vite.dev/guide/static-deploy); `npm run dev` does not. Stop both terminals with Ctrl+C. Never deploy this rehearsal build.

Record **local pass** and read Part B without executing it. The written lesson and rehearsal need no public URL. Mark every unperformed live step **PENDING** and note the missing check or permission.

#### B. Future live practice only (7.7–7.9, 8.7–8.9)

**Plan approval authorizes no live action.** Before each action, record the owner’s separate, explicit permission for that action on its named target. Stop if permission is missing, a target or result differs, or a billing prompt appears. Do not change accounts, link billing, use real catalogue content or edit the bio in this lesson.

1. **Inspect only (permission: read the owner’s named targets).** First have the owner fill in this card. Replace the placeholders, including brackets, only after matching the values on screen:

   | Owner’s intended target | Where to match it |
   | --- | --- |
   | `<ACCOUNT>` and literal `<PROJECT_ID>` | Console avatar and `firebase login:list` active account; Project settings → General → Project ID and registered web app. Use the owner-controlled project, not a display name or default CLI alias. |
   | `<INSTANCE_ID>` and full `<DB_URL>` | Realtime Database → instance selector → Data. The first-launch instance must be empty. Under Rules, expect **locked mode**: `.read` and `.write` are `false` with no child grants. |
   | `<SITE_ID>` and canonical origin | Hosting → intended classic Hosting site → its `https://<SITE_ID>.web.app` domain. The site ID need not be the project ID. |
   | `<OWNER_UID>` and `<OTHER_UID>` | Authentication → Users → User UID for the catalogue owner and a different, already authorized practice user. Neither UID is the console account email. |

   Reserve an unused UUID `<PRACTICE_ID>` for synthetic data. **Proceed only if** the entire card matches and the **Release gate** above passes, including Spark and no linked billing. A missing identity, open or shared database, or unverified cost means **stop**; do not provision a substitute.

2. **Publish rules (permission: rules only on `<PROJECT_ID>/<INSTANCE_ID>`).** Open that project → Realtime Database → instance showing `<DB_URL>` → Rules. In the release copy of the reviewed `database.rules.json`, replace the owner UID placeholder with the verified `<OWNER_UID>` as sole writer. Paste those rules, select **Publish**, then reopen Rules. **Expect:** the active rules on that instance show that UID and only the specified public reads.

3. **Check access (permission: each practice write at `<DB_URL>` for `<PRACTICE_ID>`).** Run the lesson’s ordinary-client check, supplied outside `dist/`:
   ```bash
   npm run lesson:access -- --live --project "<PROJECT_ID>" --database "<DB_URL>" --id "<PRACTICE_ID>"
   ```
   Sign in privately when prompted. Before each write, match the displayed target and actual session UID or “signed out” to the row. An admin key, console edit or emulator result cannot prove live access.

   | Session | Action on this practice bag only | Expected server result and fresh read |
   | --- | --- | --- |
   | `<OWNER_UID>` | Publish the approved synthetic JPEG and name **Practice crescent**. | Accepted; **Available**. |
   | Signed out | Set stock to **Sold out**. | `PERMISSION_DENIED`; still **Available**. |
   | Signed in as `<OTHER_UID>` | Make the same stock edit. | `PERMISSION_DENIED`; still **Available**. |
   | `<OWNER_UID>` | Make the same stock edit. | Accepted; **Sold out**. |

   Stop on an unexpected allow, denial, failed sign-in or timeout. **All rows must pass on the confirmed database before any real content, including photos.** Passing does not grant permission to upload it.

4. **Check the final build (permission: read the practice bag on `<DB_URL>`).** In `.env.production` set `VITE_DATA_TARGET=live` (emulators off), the confirmed project’s public web-app settings and exact `<DB_URL>`. Set `VITE_CATALOGUE_ORIGIN=https://<SITE_ID>.web.app` from the card. No passwords or private keys belong here. Run:
   ```bash
   npm run build -- --mode production
   npm run preview -- --mode production --host 127.0.0.1 --port 4173 --strictPort
   ```
   **Expect:** a fresh `dist/`. Open the loopback preview. Network shows the bag read from `<DB_URL>`; the bag says **Sold out** and **Copy link** gives the public HTTPS origin plus `/bag/<PRACTICE_ID>`. [Vite fixes settings at build time](https://vite.dev/guide/env-and-mode). If a setting changes, rebuild and recheck. Stop preview with Ctrl+C; keep this checked folder unchanged.

5. **Deploy only the checked `dist/` (permission: release to `<PROJECT_ID>/<SITE_ID>`).** In `firebase.json`, check that `hosting` has `"target":"catalogue"`, `"public":"dist"` and `"rewrites":[{"source":"**","destination":"/index.html"}]`. Static Hosting serves the files; this [rewrite](https://firebase.google.com/docs/hosting/full-config) opens the app for direct `/bag/<id>` visits. If the local [target](https://firebase.google.com/docs/cli/targets) has no binding, run:
   ```bash
   firebase target:apply hosting catalogue "<SITE_ID>" --project "<PROJECT_ID>"
   ```
   In `.firebaserc`, check that `targets` → `<PROJECT_ID>` → `hosting` → `catalogue` lists **only `<SITE_ID>`**. Stop on another mapping or a hook that rebuilds `dist/`. Then run:
   ```bash
   firebase deploy --only hosting:catalogue --project "<PROJECT_ID>"
   ```
   **Expect:** release success for that site. Copy the actual **Hosting URL** from the output or Console → Hosting → that site’s domains. It must match the build’s canonical origin.

6. **Verify both links (permission: visit the named site and practice bag).** Paste the issued Hosting URL into a fresh, signed-out private browser on a phone. **Expect:** the Gallery without login. Open **Practice crescent**, tap **Copy link**, then paste that full Bag Link into a fresh signed-out phone session and refresh. **Expect:** the matching JPEG, name and **Sold out** on the same public domain. A 404, login prompt or Gallery in place of the detail fails the check.

7. **Hand off (permission: share the verified links with the owner).** Using Part A’s local rehearsal, have the owner teach back **Publish**, **Edit**, both stock changes, **Hide** and **Restore**. Have them point to Hosting and database **Usage** in the inspection record and explain the 70% or forecast-over-limit action below. Give them the exact phone-verified Gallery URL and Bag Link, private `/owner` bookmark and operating checklist. Keep the live practice bag published for handoff. Hiding it later or posting the bio link needs separate permission.

## Client Handoff and Acceptance Rehearsal

After Class 6 passes its live checks, give the owner the verified Gallery URL and Bag Link, private editor bookmark, project ID, verified Instagram handle, account recovery instructions, original photos and a private copy of source, rules and catalogue export. Client owns the project and recovery email; use MFA for the console account, not a developer’s shared credentials. Keep exports containing hidden items out of the site and public repository.

| Owner or learner check | Expected result |
| --- | --- |
| Open the issued Gallery URL signed out in Instagram’s phone browser. Paste the published practice Bag Link into a fresh signed-out browser. | The first address shows the Gallery; the second opens the matching JPEG, short name and stock. Both use the verified HTTPS domain. |
| Open `/owner` signed out, then as the practice owner in the emulator. For live acceptance use the database check in Class 6, step B3. | Only the owner can list hidden items, upload or save changes. The confirmed database rejects both signed-out and wrong-UID practice writes. |
| On the local fixture, pick a synthetic practice JPEG, enter a name and tap **Publish** once. Edit the name, type or photo and save. | One complete **Available** listing appears; its original link shows the edits without a deployment. |
| Tap **Copy link**, paste into Notes, try manual copy on denial, then tap **Open Instagram**. | Both copies match the displayed URL. The configured shop profile opens. Do not send a test DM. |
| On the local fixture, tap **Mark sold out**, **Mark available**, then **Mark sold out** again. **Hide**; check the warmed link, gallery, metadata and direct bag/photo reads without owner access. **Restore**. | Each stock tap works once. Hidden looks like unknown everywhere public; stored content remains in the editor. Restore brings back the same link, photo and **Sold out** status. |
| Review Firebase plan, Cloud Billing link status, Hosting Usage and Realtime Database Usage with the owner. | Spark and no billing link are documented, limits and cutoff are confirmed, meters fit the forecast, and the owner knows where to look each week and before a promotion. Otherwise launch stays blocked. |

**Before a limit:** At 70% of any allowance, or if forecast usage will cross it, pause promotion and new uploads, review the meters and size replacement photos more tightly. Hiding conserves no storage and cannot undo transfer. Keep a private export and originals; only remove obsolete data with the owner’s approval. If traffic cannot fit, plan for downtime, remove the bio link if appropriate, and wait for reset or seek a separately priced, owner-approved plan. Never enable billing as routine troubleshooting.
