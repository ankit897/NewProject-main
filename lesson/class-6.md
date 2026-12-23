# Class 6 · From a checked Vite build to two public links

**Learning goal:** Build the catalogue for release, check the built files locally, and learn the exact, permission-gated path to two public links: the Gallery URL and one Bag Link.

**Exercise:** Part A is a local rehearsal you can do today. Part B is the live path, written out so you can read it now and follow it later, one permitted step at a time.

**Pass/fail check:**

- **Local pass:** the seeded practice bag opens from `dist/` through `vite preview`, and its copied link reopens it directly.
- **Live pass (only if authorized):** the owner receives two phone-verified public links and can teach back the operating steps and quota limits.

> **Current launch status: BLOCKED.** No owner account, billing linkage, usage meter or production cache behaviour has been inspected. `lesson/budget.ts` shows the arithmetic fits the sample month, and its example still says **BLOCKED** because the launch evidence is missing (`npm run test:unit` checks this). Every Part B step below is **PENDING** until the owner gives separate, explicit permission for that named action on that confirmed target, and you record what you actually observed.

**What nobody runs for you:** no task, test, CI job or build hook logs in, changes an account, publishes rules, deploys or edits the Instagram bio. The commands in Part B are text for a person to type, after permission, on a confirmed target.

---

## Part A · Rehearse locally, even while launch is blocked

### You need

- The Classes 1–5 app in this folder, with `npm ci` already run (Node 22.12 or newer).
- The Firebase CLI. It is a dev dependency here, so use `npx firebase …`; no global install and no `firebase login` are needed for Part A.
- A compatible Java runtime for the Database emulator (JDK 21 or newer). Check with `java -version`.
- The Auth and Realtime Database emulators. The first emulator start downloads them; after that no network is needed.
- Two terminals, both opened in the folder that contains `package.json`.

The kit supplies everything else: `.env.rehearsal`, the `build` and `preview` scripts in `package.json`, the loopback-only `firebase.local.json`, the reviewed `database.rules.json`, and `lesson/seed/` with one synthetic listing and two practice identities. No cloud account, customer data or shop photo is involved.

**Stop at the first result that differs from the one shown.** Fix the cause, then start that step again.

### A1 · Check the practice settings

1. Open `.env.rehearsal`. You should see exactly:

   ```ini
   VITE_DATA_TARGET=emulator
   VITE_FIREBASE_PROJECT_ID=demo-bag-showcase
   VITE_CATALOGUE_ORIGIN=http://127.0.0.1:4173
   ```

   **Expect:** these three lines and nothing else. Sign-in will use `127.0.0.1:9099`; owner writes and visitor reads will use `127.0.0.1:9000` in the `demo-bag-showcase-default-rtdb` namespace. A rehearsal build refuses any live setting, any other origin and any other project, so it cannot fall back to a live service. **Stop** if a line differs.

### A2 · Load the practice data (terminal 1)

2. In terminal 1 run:

   ```bash
   npx firebase emulators:start --config firebase.local.json --project demo-bag-showcase --only auth,database --import=./lesson/seed
   ```

   **Expect:** `All emulators ready!`, with Authentication on `127.0.0.1:9099` and Database on `127.0.0.1:9000`. Leave this terminal open. **Stop** if a port is already in use or the rules fail to load.

### A3 · Make a production build with practice settings (terminal 2)

3. In terminal 2 run:

   ```bash
   npm run build -- --mode rehearsal
   ```

   **Expect:** Vite finishes without errors. In the project folder, `dist/index.html` is fresh (check its time) and `dist/assets/` holds the compiled `.js` and `.css` files. `dist/` contains no seed, no lesson tools and no photo files. **Stop** if the build reports *These build settings are refused*.

### A4 · Open the built Gallery

4. In terminal 2 run:

   ```bash
   npm run preview -- --mode rehearsal --host 127.0.0.1 --port 4173 --strictPort
   ```

   This serves the files in `dist/`. (`npm run dev` does not use `dist/`, so it cannot check the build.)

5. Open `http://127.0.0.1:4173`. **Expect:** the practice JPEG, **Practice crescent** and **Available**.

6. Open **Practice crescent**, tap **Copy link**, paste the link into a new tab and refresh. **Expect:** `http://127.0.0.1:4173/bag/a1c7e0d2-5b3f-4e6a-8c9d-0f1e2d3c4b5a` shows the same bag. In the browser's developer tools → **Network**, the data reads go to `127.0.0.1:9000` with `ns=demo-bag-showcase-default-rtdb`.

7. Stop both terminals with **Ctrl+C**. **Never deploy this rehearsal build.** Rebuild with `npm run build` (or the Part B4 settings) before anything else uses `dist/`.

**Record:** write **local pass** only if you observed steps 1–6 yourself. `npm run test:rehearsal` repeats steps 2–6 automatically in `dist-rehearsal/`; its result supports, but does not replace, your own observation.

| Part A step | Observed result | Status |
| --- | --- | --- |
| A1 settings | | |
| A2 emulators ready | | |
| A3 fresh `dist/` | | |
| A4 Gallery, Bag Link, Network | | |

Then read Part B **without executing it** unless every gate and permission below is in place.

---

## Part B · Future live practice only

**Plan approval authorizes no live action.** Before each step, record the owner's separate, explicit permission for that action on its named target. Stop if permission is missing, a target or result differs, or a billing prompt appears. Do not change accounts, link billing, use real catalogue content or edit the bio in this lesson. Use only the synthetic JPEG and the name **Practice crescent**.

### Permission and result card

Copy this card into your notes. Fill a row only after the owner gives permission for that row and you have observed the result. Unperformed rows stay **PENDING** with the missing check or permission.

| # | Named action | Exact target | Owner permission (who, when) | Expected result | Observed result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Inspect the owner's named targets (read only) | `<ACCOUNT>`, `<PROJECT_ID>`, `<INSTANCE_ID>`, `<SITE_ID>` | | Card below matches; release gate passes | | PENDING: no owner permission to inspect; release gate evidence missing |
| B2 | Publish rules only | `<PROJECT_ID>/<INSTANCE_ID>` | | Rules show `<OWNER_UID>` and only the designed public reads | | PENDING: B1 not done |
| B3.1 | Owner publishes the practice bag | `<DB_URL>`, `<PRACTICE_ID>` | | Accepted; **Available** | | PENDING: B2 not done |
| B3.2 | Signed-out stock write | `<DB_URL>`, `<PRACTICE_ID>` | | `PERMISSION_DENIED`; **Available** | | PENDING: B2 not done |
| B3.3 | Other UID stock write | `<DB_URL>`, `<PRACTICE_ID>` | | `PERMISSION_DENIED`; **Available** | | PENDING: B2 not done |
| B3.4 | Owner stock write | `<DB_URL>`, `<PRACTICE_ID>` | | Accepted; **Sold out** | | PENDING: B2 not done |
| B4 | Read the practice bag from a final build | `<DB_URL>` | | Preview reads `<DB_URL>`; **Sold out**; HTTPS Bag Link | | PENDING: B3 not done |
| B5a | Bind the Hosting target | `<PROJECT_ID>/<SITE_ID>` | | `.firebaserc` maps `catalogue` to only `<SITE_ID>` | | PENDING: B4 not done |
| B5b | Release Hosting only | `<PROJECT_ID>/<SITE_ID>` | | Success; issued Hosting URL equals the build origin | | PENDING: no release occurred |
| B6 | Visit both public links, signed out, on two phones | `https://<SITE_ID>.web.app` | | Gallery; then the matching bag, **Sold out** | | PENDING: no issued Hosting URL |
| B7 | Hand the verified links to the owner | the named owner | | Owner teaches back; receives both links | | PENDING: links not verified |

### B1 · Inspect the targets (permission: read the owner's named targets)

First ask the owner for permission to **look at** their accounts; this step changes nothing. Have the owner say what they intend each value to be, then match it on screen. Replace each placeholder, brackets included, only after you have seen the value.

| Owner's intended target | Where to match it |
| --- | --- |
| `<ACCOUNT>` | The Firebase console avatar, and `npx firebase login:list` (shows the active CLI account; it does not log in). Use the owner-controlled account. |
| `<PROJECT_ID>` and the registered web app | Project settings → **General** → **Project ID** (the literal ID, not the display name or a default CLI alias) and **Your apps** → the web app. |
| `<INSTANCE_ID>` and the full `<DB_URL>` | **Realtime Database** → instance selector → **Data**: the URL at the top. The first-launch database must be **empty**. **Rules** must be **locked mode**: `".read": false`, `".write": false`, with no child grants. |
| `<SITE_ID>` and the canonical origin | **Hosting** → the intended **classic Hosting** site → its `https://<SITE_ID>.web.app` domain. The site ID can differ from the project ID. |
| `<OWNER_UID>` and `<OTHER_UID>` | **Authentication** → **Users** → the **User UID** of the catalogue owner, and of a different, already authorized practice user. These are UIDs, not email addresses. |
| `<PRACTICE_ID>` | Reserve one unused lowercase UUID for the synthetic bag (for example from `node -e "console.log(crypto.randomUUID())"`). |

**Proceed only if** the whole card matches **and** the zero-cost release gate in `design.md` (*Free business launch: evidence and decision*) passes: the dated official sources, the owner's region, commercial use at $0 setup and $0 recurring, **Spark** on this project, **no linked Cloud Billing account**, capacity for every meter in `lesson/budget.ts` (both Hosting transfer figures), and the cutoff and reset at each limit. `launchDecision()` in `lesson/budget.ts` must say **EVIDENCE COMPLETE** with the values you recorded.

**Stop** on missing evidence or permission, any mismatch, an open or shared database, or a billing or upgrade prompt. Never switch accounts, create a substitute project or user, or clear a database to make it match. Leave the remaining rows **PENDING** and use Part A.

Each later step needs its **own** new permission for that action on its named target.

### B2 · Publish the rules only (permission: rules only on `<PROJECT_ID>/<INSTANCE_ID>`)

1. Make a release copy of the reviewed rules: copy `database.rules.json` to a private file outside `dist/`, for example `release-rules/database.rules.json`.
2. In that copy, replace **every** `practice-owner-uid` with the verified `<OWNER_UID>`. Change nothing else. Do not publish the demo rules, and do not grant access to every signed-in user.
3. Open that project → **Realtime Database** → the instance showing `<DB_URL>` → **Rules**. Paste the release copy and select **Publish**.
4. Reopen **Rules** on the same instance.

**Expect:** the active rules show `<OWNER_UID>` as the only writer and only the designed public reads: `/published` listable; a named `/bags/{id}` or `/photos/{id}` only while its marker is `true`. **Stop** on any difference. This step does not yet prove who can write, and no real bag or photo belongs in the database.

### B3 · Check access on the confirmed database (permission: each practice write at `<DB_URL>` for `<PRACTICE_ID>`)

The helper `lesson/access-check.mjs` is an ordinary Firebase client that lives outside `dist/`. With no arguments it rehearses on the local emulators: start them as in A2, then run `npm run lesson:access` and you will see every line marked `[rehearsal]`. A rehearsal is never a live pass.

For the live check, a person at an interactive terminal types:

```bash
npm run lesson:access -- --live --project "<PROJECT_ID>" --database "<DB_URL>" --id "<PRACTICE_ID>"
```

The helper refuses to run without `--live` and all three values, in CI, or without a terminal. It asks you to type the project ID and database URL again, the public web API key, and `<OWNER_UID>` and `<OTHER_UID>` from the card. You sign in privately when prompted; passwords are not echoed or printed. It stops if a session's UID differs from the card. Before **each** write it shows the project, URL, practice ID, the session's actual UID (or *signed out*) and the proposed change, and asks you to type `yes` only if the owner gave separate permission for that write.

| Row | Session | Action on this practice bag only | Expected server result and fresh read |
| --- | --- | --- | --- |
| 1 | `<OWNER_UID>` | Publish the synthetic JPEG as **Practice crescent** | Accepted; **Available** |
| 2 | Signed out | Set stock to **Sold out** | `PERMISSION_DENIED`; still **Available** |
| 3 | `<OTHER_UID>` | The same stock write | `PERMISSION_DENIED`; still **Available** |
| 4 | `<OWNER_UID>` | The same stock write | Accepted; **Sold out** |

**Stop** on a failed sign-in, a timeout, or any unexpected allow, denial or value. Record each observed result in its own row of the card.

**All four rows must pass on the confirmed database before any real catalogue content, including photos.** Emulator tests, the page's buttons and console or admin access cannot pass this gate. Even a live pass does not authorize real uploads; this lesson uses synthetic data throughout.

### B4 · Check the final build (permission: read the practice bag on `<DB_URL>`)

1. Open `.env.production`. Uncomment every line and fill it from the matched card:

   ```ini
   VITE_DATA_TARGET=live
   VITE_FIREBASE_API_KEY=<WEB_API_KEY>
   VITE_FIREBASE_AUTH_DOMAIN=<PROJECT_ID>.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=<PROJECT_ID>
   VITE_FIREBASE_APP_ID=<WEB_APP_ID>
   VITE_FIREBASE_DATABASE_URL=<DB_URL>
   VITE_OWNER_UID=<OWNER_UID>
   VITE_CATALOGUE_ORIGIN=https://<SITE_ID>.web.app
   ```

   These are public web-app settings. No passwords, tokens or private keys belong here. The emulators stay off for this target.

2. Run:

   ```bash
   npm run build -- --mode production
   ```

   **Expect:** a **fresh** `dist/index.html` and compiled `dist/assets/`, without the seed, lesson tools, secrets or bag data. A missing, placeholder or mixed value stops the build with *These build settings are refused* before any page exists. **Stop** if that happens; correct the value from the card.

3. Run:

   ```bash
   npm run preview -- --mode production --host 127.0.0.1 --port 4173 --strictPort
   ```

4. Open the loopback preview. **Expect:** Network shows the read from `<DB_URL>`; the practice JPEG, **Practice crescent** and **Sold out**; **Copy link** gives exactly `https://<SITE_ID>.web.app/bag/<PRACTICE_ID>`. A loopback link or a read at `127.0.0.1:9000` **fails** this step.

5. Stop the preview with **Ctrl+C**. Vite fixes settings at build time: if any setting changes, rebuild and repeat steps 2–4. Keep this checked `dist/` unchanged for Hosting. The preview is not proof of a public URL.

### B5 · Bind the site and release Hosting only

**B5a · Bind (permission: project/site binding for `<PROJECT_ID>/<SITE_ID>`).** The kit's `firebase.json` already has classic `hosting` with `"target": "catalogue"`, `"public": "dist"`, the privacy headers (`Cache-Control: no-store` on HTML routes, a long cache only on `/assets/**`) and `"rewrites": [{"source": "**", "destination": "/index.html"}]`, so a direct Bag Link reaches the app. It has no `predeploy` hook, and the kit has no `.firebaserc`, so no real site is bound.

1. Inspect `.firebaserc` → `targets` → `<PROJECT_ID>` → `hosting` → `catalogue`.
2. **Only if it is unbound**, run:

   ```bash
   npx firebase target:apply hosting catalogue "<SITE_ID>" --project "<PROJECT_ID>"
   ```

3. Reopen `.firebaserc`. **Expect:** `catalogue` lists **only** `<SITE_ID>`. **Stop** on any other mapping, or a hook that rebuilds or changes `dist/`. Do not use a default project alias, guess the site ID or overwrite a mismatch.

**B5b · Release (permission: release to `<PROJECT_ID>/<SITE_ID>`).** Only after the release gate, all four B3 rows, the B4 preview and the B5a binding pass, run:

```bash
npx firebase deploy --only hosting:catalogue --project "<PROJECT_ID>"
```

This publishes exactly the checked `dist/`. Do not rebuild first, and do not release rules, Functions or another site with it.

**Expect:** release success for the named classic Hosting site. Copy the actual **Hosting URL** from the CLI output, or from Console → **Hosting** → that site's domains. Compare it with the build's `VITE_CATALOGUE_ORIGIN`; **stop** if they differ. A predicted `web.app` address is not a receipt. If no release happened, the URL field stays **PENDING**.

Hosting headers do not control the database's own caching. Observe the database response headers in the B6 Network panel and record them; mark them **PENDING** if unobserved.

### B6 · Visit both public links signed out (permission: visit the named site and practice bag)

1. Paste the **issued Hosting URL** into a fresh, signed-out private browser on a phone. **Expect:** the Gallery, without a login. You do not need to edit the bio to visit it.
2. Open **Practice crescent** and tap **Copy link**.
3. On a **second phone**, paste that full Bag Link into a fresh signed-out browser session and refresh. **Expect:** the same verified HTTPS domain, `/bag/<PRACTICE_ID>`, the matching synthetic JPEG, **Practice crescent** and **Sold out**.

A 404, a login prompt, the wrong bag, or the Gallery instead of the detail **fails** this step. Record both exact URLs and what appeared, only after you observed each. A localhost address, a placeholder or a test report cannot pass.

### B7 · Owner teach-back and link handoff (permission: hand the verified links to the named owner)

1. **Teach-back on Part A's emulators** (no live access needed): with the emulators running as in A2 and `npm run dev:emulator`, the **owner** opens `http://127.0.0.1:5173/owner`, signs in as the practice owner (`owner@practice.invalid` / `practice-owner-only`), then:
   - picks a synthetic photo, enters a name and taps **Publish** once → one complete **Available** bag;
   - **Edit** → changes the name → **Save** → same link, new name;
   - **Mark sold out**, then **Mark available**, then **Mark sold out** → each tap saves once;
   - **Hide** → the old link shows **This bag isn’t available.**; **Restore** → the original Bag Link returns the edited bag with **Sold out**.
2. The owner points to **Hosting → Usage** and **Realtime Database → Usage** in the inspection record, explains checking them weekly and before each promotion, and says what to do at **70 %** of any allowance or a forecast overrun: pause promotion and new uploads, and review photo sizes. Hiding a bag does not free storage or undo transfer.
3. Hand the owner the **exact phone-verified Gallery URL and published practice Bag Link**, the private `/owner` bookmark and the operating checklist below. Leave the live practice bag **published** so the owner can open it. A later live Hide or bio edit needs separate permission and is not a lesson task.

The local teach-back can be rehearsed now. The live handoff stays **PENDING** until the two verified links are actually delivered.

### Owner operating checklist

- **Publish:** `/owner` → **Add bag** → photo → short name → **Publish** once. No price in the name or the photo.
- **Edit:** **Edit** → change name, type or photo → **Save**. The Bag Link never changes.
- **Stock:** one tap on **Mark sold out** / **Mark available**. No separate save.
- **Hide / Restore:** **Hide** takes the bag and photo out of public reads; **Restore** brings back the same link with its saved photo and stock. Hiding cannot recall screenshots or links people already have.
- **Usage:** check Hosting and Realtime Database **Usage** weekly and before promotions. At 70 % of any allowance, pause promotion and new uploads and review photo sizes. Never enable billing as routine troubleshooting.
- **Prices:** visitors ask by DM. The site never shows prices or takes orders.
