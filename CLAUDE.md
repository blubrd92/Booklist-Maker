# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. Please read carefully.

## Project Overview

Booklister (repo name: Booklist-Maker) is a web-based application for creating, customizing, and exporting printable booklists. It targets libraries creating professional book displays with cover art, customizable typography, QR codes, and branding. Deployed at https://booklister.org.

**Naming note (intentional mismatch)**: The user-facing brand is "Booklister" (in the browser tab title, header logo, content pages, canonical URLs, and meta tags). Internal code identifiers (`BooklistApp` namespace, `book-utils.js`, repo name `Booklist-Maker`, npm package `booklist-maker`, CSS class names, comments) still use "Booklist Maker" or "booklist". These were intentionally left unchanged during the rebrand to avoid breaking references, and should stay as-is unless a full code-wide rename is the task. When writing user-facing strings (page copy, titles, notifications, meta tags) use "Booklister". When referencing code identifiers, keep "BooklistApp" etc.

**Terminology note (titles, not books)**: Booklister can be used for any catalogued title, not just books — DVDs, audiobooks, magazines, music, and so on. User-facing copy should prefer "title(s)" over "book(s)" wherever it reads naturally (e.g. the Quick Add tabs are "Single title" / "Multiple titles"; the extension says "Capture N titles"). This is a forward-looking convention for new and updated copy. It is **not** a mandate to rename the internal `book` data structure, the `myBooklist` array, `createBlankBook`, the `.booklist` file format, the `book-*` CSS classes, or any other code identifier — those are stable and stay. "Booklist" (the thing you make) and "Booklister" (the brand) also stay. The line: generic references to a catalogued item become "title" in user-facing strings; the product name, the file format, the brand, and all code identifiers do not.

**Tech Stack**: Vanilla HTML5/CSS3/JavaScript (ES6+), no build process. Dev tooling: ESLint + Vitest (via npm).

## Running the Application

No build process. Open `index.html` directly in a browser, or use a local server:
```bash
python -m http.server 8000
```

## Development Commands

```bash
npm run lint        # ESLint on assets/js/, extension/, tools/
npm run test        # Vitest (one-shot)
npm run test:watch  # Vitest (watch mode)
```

Lint and test should both pass before committing changes to JavaScript files.

Two on-demand utilities exist that the site never needs. Neither runs on
install, in CI, or at page load; the app works exactly the same having never
run either:

```bash
npm run package:extension  # per-browser extension zips (node builtins only)
npm run build:og           # rebuild assets/img/og-image.jpg (needs Chromium)
npm run build:store        # rebuild the extension's store images into dist/ (needs Chromium)
npm run sri                # re-stamp CDN integrity hashes (node builtins only)
npm run sri -- --check     # verify committed hashes still match the CDN
npm run stamp              # re-stamp ?v= cache-busting tokens (node builtins only)
npm run stamp -- --check   # verify committed tokens match the files
npm run check:bifold       # pixel-compare the bifold against tools/trifold-check/baseline/ (needs Chromium + cdnjs)
npm run check:trifold      # run every tri-fold chunk acceptance script
```

**Run `npm run stamp` after editing any local stylesheet or script.** The
`?v=` tokens are content hashes, and `tests/asset-version.test.js` fails until
they match. Unlike `sri`, it needs no network.

**Run `npm run sri` after bumping any CDN version in an HTML file.** The
`integrity` attribute pins the bytes, so a version bump without a re-stamp
leaves a hash that no longer matches and the browser will refuse to load the
resource. Both commands need network access to cdnjs.

## Formats: bifold and tri-fold

A list prints as a **bifold** (up to 15 titles) or a **tri-fold** (up to 20:
three panels a side, four titles a panel), switched in the preview toolbar
(`#format-control`), launched December 26, 2026. `CONFIG.TRIFOLD_ENABLED`
(`true`) decides whether the tri-fold is offered; were it `false`, production hosts show no trace of it and render
a tri-fold file as a bifold without losing anything in it. Launching is that
flag, the config test line that pins it, and `npm run stamp`; the steps, and why pulling it back means the flag
and never a revert, are in `docs/trifold/PLAN.md`, "Checkpoint E: launch".

**To try it while the flag is off** (`BookUtils.isTrifoldAvailable`): on
localhost and 127.0.0.1 add `?trifold=1`. On a `*.pages.dev` preview use the
Tri-fold switch in the preview chip's panel, remembered in this browser;
`?trifold=1` / `?trifold=0` override it for one load, and the `trifold`
branch's own alias starts on when nothing is remembered.

**What someone changing the code must know:**

- **`CONFIG.FORMATS` is the one source of every size, limit, count and option
  that differs between formats** (each field is explained there). Read it
  through `BookUtils` (`getPageLayout`, `getTitlePanels`, `getMaxBooks`,
  `getTitleBlockLayout`, `getBackPanelLayout`...) or
  `CONFIG.FORMATS[getFormat()]`. `applyPageLayout()` turns it into inline
  sizes and CSS variables; styles.css still holds the bifold's literal
  numbers, and tests tie the two together. A "the bifold does it differently"
  case is a field there, not an `if` on the format's name.
- **`getFormat()` is the format on screen.** `_savedFormat` is only what Save
  writes back (it can be `'trifold'` where that cannot show). Switch with
  `setFormat()`; `setFormatState()` alone records without re-rendering.
  "Reset everything" keeps it: `resetToBlank` leaves a draft holding only
  `startFormat`, which `restoreDraftLocalIfPresent` opens as a blank list.
- **Every list holds 20 slots; walk `getFormatBooks()`, not `myBooklist`,**
  for anything that stars, counts, transforms or gathers covers. Titles past
  the format's slots are hidden, never changed or dropped. Stars and extra
  covers are shared by both formats, so a list can hold more stars than its
  cover count: draw the first `count`.
- **Each format keeps its own** logo (`_brandingLogos`, written through
  `setBrandingLogo`), cover count (`_coverCounts`), wrap choice
  (`_descriptionWrap`), cover header sizes (`renderHeaderSizes`,
  `captureHeaderSizes`) and list text styles (`renderListStyles`,
  `captureListStyles`). The matching control shows the current format's
  value only, so never read the other format's from the page.
- **Saved fields**: `ui.format`, `ui.descriptionWrap`,
  `ui.collageCoverCountTrifold`, `styles.coverTitle.trifoldSizesPt`,
  `styles.trifoldListStyles`,
  `images.brandingTrifold`, `images.brandingTrifoldIsLibraryDefault` and
  `images.brandingTrifoldRemoved` (its logo was deleted: the box stays empty
  instead of showing the bifold's).
  Missing ones read as the bifold or the default, so old files open unchanged.
- **The Magic button asks for the length the format on screen needs**
  (`FORMATS[f].drafterTarget`, read at each request through
  `BookUtils.getDrafterConfig`): up to 295 characters on the bifold, 260 on
  the tri-fold. A switch never changes a description, drafted or not; the fit
  warning covers what is too long.
- **Panels a format does not use stay in the page, `hidden`**
  (`#flap-panel`, `#inside-middle-panel`). Sortable must refuse them
  (`onMove`), and nothing may give them an id rule with `display`.
- **The front cover follows the switch.** One the app made is redrawn in the
  new shape (`switchCoverFormat`), an uploaded one never is. Switching to the
  tri-fold first stars the next titles its cover needs (`starForSwitch`), only
  ones after the last star, so the bifold's cover comes back as it was. Anything new that
  puts something in the front cover box calls `dropFormatCoverRebuild()`
  first; to cancel a cover being drawn call `discardCollageInFlight()`.
- **Collage layouts on the narrow page have their own planners**
  (`BookUtils.planMasonry`, `planStaggered`, `planTilted`, and options for
  `planHoneycomb` and `planJigsaw`), turned on by fields in `FORMATS`. A
  `null` or empty field is the bifold's original drawing code, which must not
  change.
- **Descriptions wrap under the cover box** through one class,
  `.wraps-description` on `.list-item` (on by default for the tri-fold).
- **The fit warning** (`checkPanelFit`) outlines a panel whose text is too
  tall and names it in the toolbar. It measures what prints (unfilled prompts
  left out), runs only where the tri-fold is available, and must never size
  the toolbar row or reach the PDF.
- **While a PDF is being made**, whatever replaces the whole list is locked:
  `updateExportLocks()` for controls, `refuseDuringExport()` for actions.
- **The tour runs in the format the user is in.** A step that is not true of
  both says so with `trifoldText`, `trifoldNote` or a number like `{covers}`
  (see Tour System).

**Checks.** `npm run check:bifold` must stay 19/19 identical after any change
to shared rendering code (title blocks, panels, back cover, collage, print
mode, PDF export), tri-fold work or not; never pass `--update` without the
owner's approval. `npm run check:trifold` runs one acceptance script per
chunk; they need Chromium and can run three at a time. Chunk scripts get
config.js with the flag off, whatever the file says, so launching does not
break them (8.1 and one CP-B.2 case serve it on, on purpose); `CHECK_LAUNCHED=1` rehearses the launched site with any of them
(checks that say "without ?trifold=1" then fail, by design). See
`tools/trifold-check/README.md`.

**History and open ideas** live in `docs/trifold/`: `SPEC.md` (what, with the
owner's decisions), `DECISIONS.md` (every other choice, with its numbers),
`PLAN.md` (chunks and ledger), `NOTES.md` (traps, chunk by chunk). **Every
suggestion waiting for the owner is in one list: NOTES.md, "Suggested for the
owner".** `_config.yml` keeps `docs/` off the GitHub Pages build (Cloudflare
previews still carry it). `/trifold` (`.claude/skills/trifold/`) runs further
chunks with the agents in `.claude/agents/`; what comes next is PLAN.md,
"Round two".

## Architecture

### File Structure
```
index.html                      Main tool UI, single page (semantic HTML5, ARIA)
about.html                      Static "about" content page
for-libraries.html              Static branded-instance info content page
extension.html                  Booklister Helper content page (the footer's
                                "Helper" link): what the extension does, store
                                links (Chrome Web Store / Firefox Add-ons /
                                Edge Add-ons), install + usage guide
contact.html                    Static contact content page
privacy.html                    Privacy policy content page (CalOPPA-oriented)
terms.html                      Terms of service content page (covers public tool,
                                branded library instances, the Magic button AI
                                feature, and the standard set of boilerplate
                                clauses; California governing law)
404.html                        "Page not found" page, served automatically by
                                GitHub Pages and Cloudflare Pages for any
                                unknown URL. Every URL in it is root-relative
                                (see Static Content Pages). Not a footer-nav
                                page and not in sitemap.xml (noindex)
CNAME                           Custom domain (booklister.org)
sitemap.xml                     Static sitemap of the 7 user-facing pages,
                                referenced from robots.txt and submitted to
                                Google Search Console. Update when adding or
                                removing a content page.
robots.txt                      Allow-all crawl directive plus the Sitemap:
                                reference. Per-domain; only governs
                                booklister.org. The admin subdomain controls
                                indexing via its own meta noindex tag.
firestore.rules                 Firestore security rules (deployed manually via
                                Firebase console; this file is the source of truth)
.claude/
  settings.json                 Shared Claude Code config (committed): pre-approved
                                git permissions for web sessions + the SessionStart
                                hook registration
  hooks/session-start.sh        SessionStart hook: npm install on Claude Code web
                                sessions (guarded on CLAUDE_CODE_REMOTE) so lint
                                and tests work from the first message
  settings.local.json           Per-machine settings — gitignored, do not commit
assets/
  css/
    styles.css                  Main UI + content page styles, CSS variables
    folio.css                   Folio cat mascot animations and styling
    tour.css                    Guided tour modal and spotlight styling
    auth.css                    Login modal styles for gated library instances
    preview-helper.css          Cloudflare Pages preview mode-picker chip styles
  js/
    config.js                   CONFIG constants (loaded first as global)
    book-utils.js               BookUtils shared pure functions (loaded second)
    app.js                      Core application logic (IIFE, ~13,400 lines)
    folio.js                    Animated cat mascot companion
    tour.js                     Guided tour system
    preview-helper.js           IIFE. Cloudflare Pages preview-only mode-picker
                                chip. Self-gates on `*.pages.dev` hosts; on
                                every other host the IIFE returns immediately.
                                Renders a small fixed top-right chip that
                                shows the current mode (public or
                                ?library=<id>) and lets you switch with one
                                click. Fetches the public-branded library list
                                via Firestore REST (no SDK, no auth) — see
                                "Constraints worth protecting" for the
                                documented invariant exception. Gated
                                libraries can't be listed that way, so it
                                also remembers every ?library= this browser
                                previewed (localStorage
                                `booklister.previewLibraries`) and offers
                                them as "used in this browser". No hardcoded
                                fallback list: one went stale when San
                                Rafael became gated. While the sign-in modal
                                is up it sits above it (z-index 2600 vs the
                                modal's 2500) so it stays clickable. While
                                the tri-fold is unlaunched its panel also has
                                a Tri-fold on/off switch, remembered in
                                localStorage
                                `booklister.previewTrifold` ('1' / '0',
                                `CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY`); a flip
                                saves and reloads, the chip label adds
                                "· tri-fold" when on, and library switches
                                keep it. See "Formats: bifold and
                                tri-fold".
    analytics.js                IIFE. Injects the Cloudflare Web Analytics
                                beacon (cookieless page-view counting).
                                Self-gates to `booklister.org` /
                                `www.booklister.org` only, so it is a no-op
                                on branded library subdomains, `*.pages.dev`
                                previews, and localhost. Loaded from the
                                `<head>` of all 7 user-facing pages and
                                404.html (NOT
                                `admin/index.html`). Coupled to the
                                "Analytics" section of `privacy.html` — see
                                the cross-file dependency table.
    firebase-init.js            ES module. Host-gated Firebase App/Auth/Firestore
                                initialization for branded library subdomains.
                                No-op on the public tool.
    library-config.js           ES module. Reads libraries-public/<id> then
                                libraries/<id> from Firestore and dispatches
                                'library-config-ready' / 'library-config-needs-auth' /
                                'library-config-failed' events to drive the UI.
    auth.js                     ES module. Handles the login modal on gated
                                library instances, error-code mapping, password
                                reset, and the header sign-out button.
  img/
    branding-default.png        Legacy default branding image. Dead code today
                                (not referenced by the admin UI or tool on public
                                instances), kept on disk for backward compatibility
                                with pre-existing drafts that still reference it.
    og-image.jpg                1200x630 social share card referenced by the
                                og:image / twitter:image tags on all 7 pages.
                                Not used by the app itself. Regenerate with
                                `npm run build:og` (see tools/og-image/); do not
                                hand-edit the raster.
    folio-404.svg               The picture on 404.html: Folio as the zero in
                                404. A copy of his drawing in index.html with
                                its own CSS motion; `#still` after the address
                                stops it, which the page uses for reduced
                                motion. Redraw him in both.
    libraries/<id>/logo.png     Per-library branding images. Each branded library's
                                Firestore doc points at its path here.
admin/                          Separate admin console app served at
                                admin.booklister.org. Same repo, isolated codebase.
  index.html                    Admin console entry point
  admin.css                     Admin console styles (scoped, no bleed)
  admin.js                      Admin console ES module: Google + email sign-in,
                                libraries CRUD, memberships management, invite-by-
                                email flow, promote/demote buttons
extension/                      Browser extension (Manifest V3) — captures book
                                records from BiblioCommons library catalogs and
                                copies them as TSV for paste into Booklister's
                                Quick Add Spreadsheet tab. Standalone codebase;
                                shares nothing with the main tool except brand.
                                All extension code calls the `browser.*` API via
                                the vendored webextension-polyfill (Firefox has
                                it natively; the polyfill shims Chromium).
  manifest.json                 MV3 manifest, host_permissions scoped to
                                *.bibliocommons.com + gateway.bibliocommons.com
                                + *.syndetics.com + *.hoopladigital.com +
                                *.btol.com (the last three are cover providers). Two
                                content_scripts.matches: /v2/record/* (single
                                book) + /v2/list/* (lists). Declares an
                                always-on action.default_popup, the contextMenus
                                permission, a Firefox browser_specific_settings
                                block, and BOTH background.service_worker
                                (Chromium) and background.scripts (Firefox) —
                                see build-zips.mjs for why.
  content.js                    Runs on record + list pages. Handles five
                                message types from the popup/background:
                                'capture' (single record, honors accumulate
                                mode), 'capture-selected-bibs' (list capture for
                                the popup's checked subset), 'list-page-bibs'
                                and 'record-page-brief' (shallow metadata reads
                                the popup uses to render its Capture tab; no
                                fetches), and 'load-next-titles' (one press of
                                the page's own button for more of a long
                                list). Reads the SSR JSON state blob
                                (different shape per page type), fetches the
                                holdings API + cover bytes per book in parallel,
                                builds TSV row(s), writes to clipboard. If the
                                clipboard write fails (tab unfocused), stashes
                                the TSV and shows a persistent click-to-copy
                                recovery toast.
  background.js                 Service worker (Chromium) / background page
                                (Firefox). Three small jobs: the
                                fetch-image-as-data-url proxy (cover fetches
                                need host_permissions to bypass CORS), the
                                persistent toolbar badge with the accumulated
                                list count (refreshed on storage.onChanged), and
                                two right-click context menu items — "Clear
                                accumulated list" (on the toolbar action) and
                                "Capture for Booklister" (on the page, scoped
                                via documentUrlPatterns to bibliocommons record
                                + list URLs; just opens the popup).
  popup/popup.html|.js          Always-on popup (action.default_popup) with two
                                tabs. Capture tab is context-aware: on a
                                /v2/record/ page it shows a one-title preview +
                                capture button; on a /v2/list/ page it renders
                                checkbox rows with a Sort dropdown (list order /
                                title / author / call number — drives the
                                captured TSV order too, see the sort-control
                                section below) and All / None / First N presets
                                (First N slices the current sort order; one
                                group of numbers per format, 13-15 for a bifold
                                and 18-20 for a tri-fold), then
                                dispatches the selection, in display order, via
                                'capture-selected-bibs'; anywhere else it shows
                                guidance. Settings tab: preferred-branch
                                substring, accumulate-mode toggle, clear-list
                                button (auto-saved; this replaced the old
                                options page). Saved keys: preferredBranch +
                                accumulateMode in browser.storage.sync;
                                accumulatedRows in browser.storage.local
                                (covers can exceed sync's per-item 8 KB quota).
  popup/sort.js                 Pure sort comparators for the list-capture Sort
                                dropdown (no DOM, no browser.*; exposes
                                window.BooklisterHelperSort). Unit-tested in
                                tests/extension-sort.test.js.
  vendor/browser-polyfill.min.js  Vendored webextension-polyfill (MPL 2.0).
  icons/                        Toolbar + store icons (16/48/128 PNGs) and
                                icon.svg, the master they are rendered from.
  build-zips.mjs                Per-browser packager (node, `npm run
                                package:extension`): emits a Firefox zip (both
                                background keys) and a Chromium zip (strips
                                background.scripts — Edge's MV3 validator
                                rejects it; Firefox AMO requires it) to dist/.
  README.md                     Usage, settings, privacy posture, store links.
  STORE_LISTING.md              Store listing copy + per-version release notes
                                (every manifest version bump needs an entry).
tools/                          On-demand developer utilities. NOTHING here is
                                needed for the site to work, and nothing runs on
                                install, in CI, or at page load.
  sri/add-sri.mjs               Stamps Subresource Integrity hashes onto the
                                cdnjs <script>/<link> tags across every .html
                                at the repo root plus admin/index.html (9
                                today; it lists the root itself, so a new page
                                is picked up automatically) (`npm run sri`; `-- --check` verifies
                                without writing and exits 1 on drift). Node
                                builtins only. Fetches each pinned URL, hashes
                                it with SHA-384, and rewrites the tag; safe to
                                re-run (replaces a stale hash rather than
                                appending). RE-RUN IT AFTER ANY CDN VERSION
                                BUMP or the browser will refuse the resource.
                                DELIBERATELY SKIPS fonts.googleapis.com: that
                                CSS is generated per request (different
                                @font-face blocks per User-Agent), so no single
                                hash is correct and stamping it would break
                                fonts on whichever browsers didn't match. The
                                tag-rewriting half is exported as `applySri`
                                and unit-tested in tests/sri.test.js; only the
                                network fetch is untested, and it fails loudly.
  asset-version/stamp.mjs       Writes the `?v=<content hash>` cache-busting
                                token onto every local <link>/<script> across
                                all 9 HTML files in its `HTML_FILES` list
                                (`npm run stamp`; `-- --check` verifies without
                                writing). Node builtins only. Stamps both
                                page-relative paths and root-relative ones
                                (`/assets/...`, resolved from the repo root),
                                the latter for 404.html.
                                Never stamps firebase-init.js (see the
                                cross-file dependency table). The pure rewrite
                                (`applyAssetVersions`) and the committed-state
                                check live in tests/asset-version.test.js.
  og-image/build.mjs            Rebuilds assets/img/og-image.jpg
                                (`npm run build:og`). Unlike
                                extension/build-zips.mjs this is NOT
                                dependency-free: it drives a real browser, so it
                                needs playwright-core + a Chromium binary, both
                                deliberately kept OUT of package.json so a clean
                                checkout and the SessionStart `npm install`
                                never pay for a tool used once a year. It exits
                                with install instructions if they're absent.
                                Drives the actual app rather than mocking it up:
                                applies a state through BooklistApp.applyState,
                                calls generateCoverCollage, then screenshots
                                #front-cover-panel and #inside-left-panel with
                                print-mode applied, so the page images on the
                                card carry the real margins and no editor
                                chrome. Cover art is abstract and the titles are
                                invented, on purpose — no fabricated jacket art
                                for real books.
  og-image/card.html            The card's design, as an editable template with
                                __FONT_FACES__ / __COVER_SRC__ / __INSIDE_SRC__
                                tokens. Edit this, not the JPEG. Respect the
                                24px type floor documented in its header
                                comment: platforms render the card at ~360-550px
                                wide (a 0.3-0.45x shrink), so smaller type is
                                illegible where it's actually seen. Also respect
                                the centre-safe rule: Teams and other chat
                                clients crop to a square, keeping only x 285-915,
                                so the front cover sheet is deliberately placed
                                at the LEFT of the pair to land inside that
                                window, with the inside page trailing right where
                                cropping is free. Text loses that contest and is
                                allowed to be cut. Header comments are stripped
                                before substitution because they mention the
                                token names — without that, the first match is in
                                the comment and the real img src never gets
                                filled.
  store-images/build.mjs        Rebuilds the Booklister Helper store listing
                                images into dist/store-images/ (`npm run
                                build:store`): the 440x280 small promo tile
                                (Chrome required, Edge optional), the
                                1400x560 marquee / large tile (Chrome, Edge),
                                and five 1280x800 screenshots (all three
                                stores; Firefox has no promo tile slots).
                                screenshot-0-overview is the marquee's design
                                recomposed at 1.6:1 so Firefox gets it too;
                                both come from one hero() template, so change
                                the marquee there, not twice.
                                Same dependency stance as og-image
                                (playwright-core + Chromium, kept out of
                                package.json). Drives the REAL popup
                                (extension/popup/ unmodified, with the
                                webextension polyfill swapped for a stub
                                that answers browser.* with sample data) and
                                the REAL app after a real Quick Add paste of
                                content.js's TSV. Writes 24-bit RGB PNGs
                                (no alpha) via its own small node:zlib
                                encoder, since canvases only emit RGBA.
                                Optional `@fortawesome/fontawesome-free@6.4.0`
                                (--no-save) serves the app's icons where
                                cdnjs is blocked. Not committed: the images
                                are uploaded to the stores by hand.
  store-images/templates.mjs    The images' design: sample titles (invented),
                                abstract cover art, captions, an unbranded
                                "Your Library" catalog mock, and each image's
                                layout. Edit this, not build.mjs, to change
                                what the images say. **The images never name
                                BiblioCommons** (owner's decision; the URL
                                bars read catalog.yourlibrary.org); the store
                                description text does, so libraries on other
                                catalog systems know before installing.
tests/
  setup.js                      Loads config.js + book-utils.js into jsdom via eval
  book-utils.test.js            Unit tests for all BookUtils functions
  config.test.js                Unit tests for CONFIG constants
  create-blank-book.test.js     Unit tests for the createBlankBook factory
  asset-version.test.js         The ?v= stamper, plus the safety net: fails when
                                any committed token no longer matches its file
  sri.test.js                   The CDN integrity stamper's tag rewriting
  extension-sort.test.js        The extension popup's sort comparators
  extension-covers.test.js      Which sites the extension fetches covers from, and
                                what it takes for a cover
  extension-popup.test.js       The popup's First buttons match CONFIG.FORMATS
  trifold-check.test.js         check:bifold's --only guard (no browser)
eslint.config.js                Four blocks: ES2022 sourceType "script" for the
                                IIFE files, ES2022 sourceType "module" for the
                                Firebase/admin module files, sourceType "script"
                                with the `browser` global for the extension/
                                files (vendor/ ignored), and a Node module block
                                for extension/build-zips.mjs
vitest.config.js                jsdom environment
```

### Script Load Order (in index.html)

Two phases. The first is the legacy IIFE stack that handles the tool itself. The second is a small set of ES modules that add Firebase + branded library support without touching the tool's internals.

**Phase 1 — Inline head scripts (synchronous, run before first paint):**
1. Admin subdomain redirect. If `window.location.hostname === 'admin.booklister.org'`, redirects to `/admin/` before anything else loads. The main tool never starts initializing on the admin subdomain.
2. Branded-host detection. Sets `.awaiting-library-config` on `<html>` synchronously so the tool stays hidden until `applyLibraryConfig()` removes the class, preventing a flash of the unbranded UI on gated subdomains. Mirrors `firebase-init.js`'s PUBLIC_HOSTS list. Cloudflare Pages preview hosts (`*.pages.dev`) are also accepted as public so non-production deploys render the public tool, not the library login modal — keep the two checks in sync if you change either. The `?library=<id>` override is accepted on `*.pages.dev` previews in addition to localhost, so branded-instance flows (login, drafter, branding) can be tested from a preview URL like `your-branch.<project>.pages.dev/?library=sanrafael`. Without the param, previews render the public tool with no Firebase requests, identical to production.

**Phase 2 — Blocking regular scripts (execute in order, synchronously):**
1. CDN libraries: Sortable and QRCode (`defer`: they run only from `init()`, and deferred scripts still execute in order before DOMContentLoaded), Font Awesome, Google Fonts (non-blocking: `#google-fonts-css` loads `media="print"` and flips to `all` on load). **jsPDF and html2canvas are not loaded with the page**: their tags sit inert in `<template id="pdf-library-scripts">` and `ensurePdfLibraries()` in app.js copies them into `<head>` on first export (hovering or focusing Generate PDF starts it early). `npm run sri` maintains their hashes in place. Because `init()` waits for them, index.html ships the empty title boxes itself (`.slot-outline`, not `.list-item`; the first `renderBooklist()` removes them), so the QR block and logo do not jump when the real ones arrive; a change to the blank block's look or to the bifold's slots changes them too (a config test ties the count and words). If any CDN script is missing, the app degrades rather than dying: `initializeSortable` warns and skips drag setup (before, a blocked Sortable aborted `init()` ahead of the draft restore and silently disabled autosave), and `exportPdf` says the PDF tools could not load
2. `config.js` → exposes `CONFIG` globally
3. `book-utils.js` → exposes `BookUtils` globally (depends on CONFIG)
4. `app.js` → exposes `BooklistApp` IIFE. Attaches `DOMContentLoaded` listener that calls `init()`. Also attaches `window.addEventListener('library-config-ready', ...)` synchronously at IIFE top level so the listener is in place before any ES module can dispatch.
5. `folio.js` → exposes `window.folio` API
6. `tour.js` → exposes `window.tour` (`window.tour.open()` opens the section picker modal)
7. `preview-helper.js` → IIFE, no public API. On `*.pages.dev` hosts only, injects the preview mode-picker chip. On every other host the IIFE returns at line 1 — zero DOM, zero network.

`analytics.js` is also in this layer but is loaded from the `<head>` rather than in the phase-2 sequence above, since it has no dependency on `CONFIG` or anything else. Like `preview-helper.js` it has no public API and self-gates on hostname; on any host other than `booklister.org` / `www.booklister.org` it returns at line 1 with zero DOM and zero network.

**Phase 3 — Deferred module scripts (execute after HTML parsing completes, in order):**
1. `assets/js/firebase-init.js` → checks hostname. On the public tool it exports nulls and returns without touching the Firebase SDK. On branded hosts it dynamically imports Firebase App/Auth/Firestore from gstatic.com and exposes `window.firebaseAuth` / `window.firebaseDb`.
2. `assets/js/auth.js` → listed before library-config.js so its `'library-config-needs-auth'` / `'library-config-ready'` / `'library-config-failed'` listeners attach synchronously before any dispatch can fire. Handles the login modal and sign-out button.
3. `assets/js/library-config.js` → reads `libraries-public/<id>` then (if needed) `libraries/<id>` from Firestore and dispatches the events that drive `auth.js` and `app.js`.

The public tool never loads Firebase SDK code into the network tab. Only branded subdomains (and localhost with `?library=<id>`) fetch gstatic.

### Module Pattern

Two layers coexist:

**Tool layer** (config.js, book-utils.js, app.js, folio.js, tour.js, preview-helper.js, analytics.js): IIFEs exposing globals. No ES6 imports. No build step. This is the original architecture and should be preserved; adding new JS files to this layer adds load-order dependencies in `index.html`.

```javascript
const BooklistApp = (function() {
  'use strict';
  // Private state: myBooklist[], extraCollageCovers[], DOM element refs
  // Private functions for all business logic
  // Public API:
  return { init, showNotification, getAiDescription, updateBackCoverVisibility,
           resetZoom, enterTourMode, exitTourMode, applyState, generateCoverCollage };
})();
```

`openTab(evt, tabName)` is a separate global function. The tab buttons no longer carry `onclick` attributes (the CSP forbids inline handlers); app.js wires them by `aria-controls` right after the function.

**Firebase/admin layer** (firebase-init.js, auth.js, library-config.js, admin/admin.js): ES modules with `import`/`export` and dynamic `import()` for CDN-hosted Firebase SDK. These files intentionally use ES modules because the Firebase modular v9+ SDK is import-only and because the admin console is a separate app. They communicate with the IIFE tool layer exclusively via `window.*` globals (`window.LIBRARY_CONFIG`, `window.LIBRARY_REQUIRES_AUTH`, `window.firebaseAuth`) and custom events dispatched on `window`.

`eslint.config.js` has two blocks, one per layer:
- `sourceType: "script"` for all files under `assets/js/` (the IIFE layer)
- `sourceType: "module"` override for `assets/js/firebase-init.js`, `assets/js/library-config.js`, `assets/js/auth.js`, and `admin/admin.js`

Do NOT merge the two layers. Don't import from `assets/js/app.js` in a module file, and don't use `import` syntax inside the IIFE files. They're deliberately separated.

### Key Configuration (config.js)
All constants live in the `CONFIG` object:
- **Layout**: `TOTAL_SLOTS` (15, the bifold's slots), `LIST_SLOTS` (20, the slots every list holds underneath), cover dimensions. `SLOTS_PER_INSIDE_PANEL` (5) is no longer read by app code, only by a test that ties it to the bifold's `FORMATS` entry: titles per panel come from `CONFIG.FORMATS[format].titlesPerPanel` (bifold 5, tri-fold 4)
- **Title limits**: `CONFIG.FORMATS[format].maxBooks`, indexed by how many of the QR block and logo are shown (bifold 15 / 14 / 13, tri-fold 20 / 19 / 18), read through `BookUtils.getMaxBooks`. The older `MAX_BOOKS_FULL` (15) is only app.js's value before the first layout pass; `MAX_BOOKS_ONE_ELEMENT` (14) and `MAX_BOOKS_BOTH_ELEMENTS` (13) are read only by tests, which tie them to the bifold's entry
- **Collage**: `MIN_COVERS_FOR_COLLAGE` (12), `MAX_COVERS_FOR_COLLAGE` (20), grid config
- **PDF export**: 600 DPI, 6.25x canvas scale (600/96), 11"x8.5" output
- **QR code**: `QR_SIZE_PX` (900) — renders at 600 DPI equivalent, CSS constrains display to 144px
- **APIs**: Open Library search + covers endpoints
- **Fonts**: Array of 45 font objects `{ value, label }` (single source of truth for all dropdowns)
- **Byline words**: `BYLINE_PREFIXES` (By, Por, Par, Di, Ni, Von) — the words the Author box's byline picker writes AND the words `getAiDescription`'s author parse strips. Each entry's `label` names the language for the picker (`Di (Italian)`) and is **display only**; `value` is the bare word both of those paths use. Entries carry an optional `opener: true` permitting a mid-line match; **a word that doubles as a surname particle must not carry it**. Each entry also carries a `language` (an English language name: `Por` is `Spanish`), the language the description drafter writes in for a title whose byline opens with that word; `DRAFTER_DEFAULT_LANGUAGE` (English) covers lines with no known word. One list on purpose; see Key Functional Area 6 and 9
- **Timing**: `AUTOSAVE_DEBOUNCE_MS` (400), `NOTIFICATION_DURATION_MS` (3000)
- **Placeholders**: Cover URLs, text defaults, colors

### Shared Utilities (book-utils.js)
Pure functions that eliminate duplicated logic. All are tested:
- `BookUtils.hasValidCover(book)` - Checks for non-placeholder cover (custom or Open Library)
- `BookUtils.getStarredBooks(booklist)` - Filters `!isBlank && includeInCollage`
- `BookUtils.getStarredBooksWithCovers(booklist)` - Starred books with valid covers
- `BookUtils.isAtCoverLimit(booklist, extras, max)` - Whether cover count >= limit
- `BookUtils.countTotalCovers(booklist, extras, modeOrCount)` - Total valid covers. Accepts either a legacy boolean (true=20, false=12) or a numeric count (bifold 12/16/20, tri-fold 15/18). Extras count only at 16 and 20 (`BookUtils.countUsesExtraCovers`)
- `BookUtils.getRequiredCovers(modeOrCount)` - Returns the count any format offers (`CONFIG.FORMATS[f].coverCounts`: 12, 16, 20; 15, 18). Accepts a boolean (legacy) or a number. Anything else falls back to 12
- `BookUtils.getCoverUrl(coverId, size)` - Builds Open Library cover URL
- `BookUtils.getBookCoverUrl(book, size)` - Best cover URL: custom > Open Library > placeholder
- `BookUtils.hasEnoughCoversForCollage(booklist, extras, modeOrCount)` - Collage readiness check; accepts the same legacy-or-numeric input as the helpers above
- `BookUtils.flipAuthorName(name)` - Flips "Last, First" → "First Last" only when the name has exactly one comma. Multi-comma strings stay as-is to avoid mangling multi-author or suffix cases. Used by the Quick Add submit handler.
- `BookUtils.toTitleCase(str)` - Converts a string to English-style Title Case. Capitalizes first/last words plus all major words; lowercases articles, conjunctions, and short prepositions when not first/last. Preserves all-uppercase tokens of length 2+ as acronyms. Capitalizes the first letter of each hyphen-separated segment so a compound like `Word-Word` stays `Word-Word` instead of collapsing to `Word-word` (BiblioCommons enters hyphenated titles this way). Also capitalizes the first word of a subtitle (the word immediately after a token ending in `:`, `?`, or `!`) per Chicago/AP style — without this, a minor word at the start of a subtitle (`A Novel`, `Of Two Cities`, `With Love`) would get lowercased by the minor-word rule. Used by the Quick Add submit handler when the Title Case toggle is on.
- `BookUtils.toSentenceCase(str)` - Lowercases the words, then capitalizes the first *letter* (not the first character, so `¿quien...?` and `«la ciudad...»` capitalize the real first word). For Spanish and other languages that capitalize only the first word and proper nouns in titles. **Acronyms survive**, using the same all-uppercase-token test as `toTitleCase`, so `SPQR: a history of ancient Rome` keeps SPQR and a single-word `SPQR` is left alone. The exception is a title `isCaselessTitle` calls SHOUTING (no lowercase anywhere): there every word looks like an acronym, so protecting them would return the title untouched, which is the one thing this function exists to prevent. Those are flattened whole, and a shouting title carrying a genuine acronym loses it. **A word after a token ending in `:`, `?` or `!` IS capitalized.** This deliberately does NOT follow RAE, which wants a Spanish subtitle naming a partial aspect to take a colon plus lowercase: that same rule lowercases every English subtitle too, and English subtitles are the common case here, so the Spanish nicety is left as a one-keystroke manual fix. `?` and `!` end a sentence outright, so the capital is right in both languages. The capital lands on the first *letter*, and a sentence-start token with no letters in it (a standalone `«` or `"`) hands it to the next word rather than swallowing it. Still no proper-noun detection, so interior proper nouns are flattened and need hand-fixing. Used by the Title Capitalization transform in the Text & Styling tab, NOT by Quick Add.
- `BookUtils.transformTextSelection(text, start, end, fn)` - Applies a case transform to the highlighted range of a multi-line string and returns `{text, start, end}` (the new text plus the range to re-highlight). A collapsed range means the whole text, and the returned caret stays collapsed so the next press still means "everything". Works line by line, so Title Case treats each cover line as its own title. For a partial line it runs `fn` on the WHOLE line and keeps only the highlighted characters, so a mid-line `of` stays lowercase under Title Case and a mid-line word is not capitalized by Sentence case; when `fn` changes length (`ß` to `SS`) it transforms the fragment alone instead. A highlighted fragment with no lowercase is lowercased first, because both case functions protect all-caps words as acronyms and would otherwise never undo an UPPERCASE press on part of a line. Used by the cover header's Change capitalization buttons.
- `BookUtils.isCaselessTitle(str)` - Whether a title carries no usable case information at all: no lowercase letter anywhere, but at least one uppercase one. `toTitleCase` inspects one word at a time and preserves any all-uppercase word, which is right for `the USA today` and useless for `EL AMOR EN LOS TIEMPOS DEL CÓLERA`, where every word passes that test and the title returns untouched. This looks at the string as a whole so a caller can flatten the case first. **A one-word all-caps title counts as caseless**, which reverses an earlier two-word floor: that floor protected `SPQR` / `NW` / `IQ` and trapped everything else, because after an UPPERCASE press no button could turn `BELOVED` back. Stuck is worse than wrong-and-fixable, single-word titles far outnumber acronym-only ones on a display list, and `SPQR` is only ever touched when the user presses a button and asks. The acronym protection that matters is untouched: any title containing lowercase is never caseless, so `SPQR: a history of ancient Rome` keeps SPQR. Strings with no cased letters (numerals, CJK) return false. Used by the Title Capitalization transform's Title Case path and by `toSentenceCase`.
- `BookUtils.getBylinePrefixWords(prefixes)` / `BookUtils.stripBylinePrefix(text, prefixes)` / `BookUtils.setBylinePrefix(line, newPrefix, prefixes)` - The byline word machinery behind the Author style box's "Change byline word" buttons. All three read `CONFIG.BYLINE_PREFIXES` unless handed an explicit list (tests only). `stripBylinePrefix` splits a known leading word off an author line and returns `{prefix, rest}`, with `prefix: null` when the line does not open with a word the app knows; the gap after the word is `\s` rather than a literal space because real author lines carry U+00A0 from catalog pastes and can hold line breaks, and the whitespace requirement is what keeps `Byron Smith` from reading as `By` plus `ron`. `getBylineOpenerWords` returns the `opener: true` subset. `setBylinePrefix` rewrites the word: a known word at the very start is replaced, otherwise an OPENER word used as the tail of a hand-written opener (`Edited by`, `Escrito por`) is replaced. Two limits keep that second pass from eating real names: it searches only the first `BYLINE_OPENER_MAX_WORDS` (3) words, so a mid-line `, edited by` cannot cut the author out, and it consults only flagged words, so a surname particle in the list (`Di` and `Von` both ship unflagged) is never read as an opener in `Leonardo di Caprio` or `Ludwig von Beethoven`. A word at position zero is always safe to replace whatever its flag, since a particle cannot start the line. **With no known word near the front the new one is prepended rather than bailing**, which matters because a book typed by hand into the grid keeps `book.author` as the placeholder (the byline field's input handler writes back `authorDisplay` only), so there is no reliable name to anchor on and bailing would mean the buttons did nothing at all on a hand-typed list. The cost is that a genuinely unfamiliar opener gets a word stacked in front of it, visible on the line and undone with one keystroke. Returns `null` when the line is empty or nothing would change. An earlier draft anchored on `book.author` to locate where the name began; it was removed after browser testing showed it was dead for hand-typed books and added nothing the opener scan does not already cover.
- `BookUtils.parseQuickAddTsv(rawText, options)` - Parses tab-separated rows pasted from a spreadsheet (Google Sheets, Excel, Numbers) — or from the Booklister Helper browser extension — into `{ rows, headerSkipped, truncated, truncatedAt }`. Each row is `{ title, author, callNumber, coverUrl }`. Auto-detects an optional header row (case-insensitive token match on `title|book title|name` / `author|authors|by` / `call number|callnumber|call no|call#` / `cover|cover url|image|image url`). Normalizes U+00A0 to regular space (Numbers sometimes inserts NBSP in cells). Filters whitespace-only lines but preserves leading-empty cells (so `\tJoe Smith\tFIC` becomes `{ title: '', author: 'Joe Smith', callNumber: 'FIC', coverUrl: '' }`). The optional 4th `coverUrl` column accepts `http:` / `https:` URLs and `data:image/*` URLs (the format the Booklister Helper extension emits — base64-encoded image bytes so saved booklists stay self-contained); other schemes (`data:text/html`, `javascript:`, `file:`, malformed strings) become empty string for safety. Plain spreadsheet pastes with 3 columns are unaffected (every row gets `coverUrl: ''`). Honors an `options.maxRows` cap and reports `truncated`. Returns `null` for non-string / empty / whitespace-only input.
- `BookUtils.removeQuickAddRows(rawText, rowIndices, headerSkipped)` - Rebuilds a Quick Add paste with the given parsed-row indices removed. Used by the Spreadsheet tab's partial-success path to trim the just-added rows out of the textarea, leaving overflow/skipped/truncated rows in place for fixing and resubmitting. `rowIndices` are indices into `parseQuickAddTsv(rawText).rows` (data-relative; the header line, when present, is preserved). Line filtering is guaranteed to align with the parser's because `String.prototype.trim` already treats NBSP as whitespace — see the comment on the function before changing either side's line-splitting.
- `BookUtils.seededRandom(seed)` / `pickRhythmTitle(placed, count, cx, cy, preferred, dir, near)` / `planHoneycomb(opts)` (`opts.scale` is Honeycomb's Cover Size) / `assignHoneycombTitles(cells, count, dx)` / `planJigsaw(aspects, width, availHeight)` / `layoutJigsaw(plan, aspects, width, rowTops)` / `cutJigsawSeams(strips, rand, u)` - The Honeycomb and Jigsaw collage geometry, in canvas pixels with no DOM or canvas access. See Key Functional Area 4 for the two rules they enforce (every title whole once; Staggered-rhythm repeats that never touch). `cutJigsawSeams` defines each shared edge once and hands both pieces the same boundary object, which is why seams always meet; its tab-direction rules (up between cover rows, out of the bar on both edges) are pinned by tests.
- `BookUtils.isDraftStateEffectivelyEmpty(state)` - Whether a parsed draft (the shape produced by `serializeState`) is "effectively empty" — equivalent to a fresh page load with no user content. Used by `restoreDraftLocalIfPresent` to suppress the "Draft restored from this browser." toast when there's nothing meaningful to advertise. Returns true if every content surface is empty: all books are blank placeholders with no user-typed description or author text (or no books), `extraCollageCovers` is empty, no `images.frontCover` / `images.branding` / `images.brandingTrifold` / `images.customQr`, no `ui.qrCodeText` / `qrCodeUrl` / `coverTitle` / `coverLineTexts` content, and `meta.listName` is empty or the default-fallback string `'booklist'` (case-insensitive). The `images.branding` check is skipped when `images.brandingIsLibraryDefault` is true (and `images.brandingTrifold`'s when `images.brandingTrifoldIsLibraryDefault` is) — on branded instances `applyLibraryConfig` auto-applies the library logo on every load, so the logo is not user content and must not, by itself, trip the toast. A user-uploaded branding image (flag false/absent) still counts. Intentionally does NOT check style customizations, layout / collage settings, or visibility toggles — those are treated as "settings, not content." **This function is coupled to `serializeState`'s schema**: when adding a new "content" field to the saved state, extend this function so the toast keeps firing for drafts that contain only the new field. See the cross-file dependency table.

### Data Structures

**Book object** (entries in `myBooklist` array):
```javascript
{
  key: string,                    // Open Library key or generated ID
  title: string,
  author: string,
  description: string,
  cover_ids: number[],            // Open Library cover IDs
  currentCoverIndex: number,      // Which cover_id is selected
  customCoverData: string|null,   // Base64 data URL for uploaded covers
  includeInCollage: boolean,      // "Starred" for front cover collage
  isBlank: boolean                // Empty placeholder slot
}
```

**Extra collage cover** (entries in `extraCollageCovers` array, extended mode only):
```javascript
{
  id: string,           // 'extra-{uuid}'
  coverData: string     // Base64 data URL
}
```

### State Management
- `myBooklist` array: all book objects, always `CONFIG.LIST_SLOTS` (20) slots; the bifold renders and counts only its first 15 (`getFormatBooks()`, of which 13-15 show depending on UI toggles) and keeps titles 16-20 hidden, never dropped
- `extraCollageCovers` array: additional covers for extended mode (up to 8)
- `MAX_BOOKS`: the current title limit, set by `updateMaxBooks()` from the format's `CONFIG.FORMATS` entry and the QR code and branding toggles
- **IndexedDB autosave**: debounced via `saveDraftLocal()`, restored by `restoreDraftLocalIfPresent()`. The `'draft'` key holds the serialized state as JSON with every data-URL image replaced by a `'__draftimg:<session>-<n>'` key (`_packDraft`), and each image lives once under that key, so an autosave writes a few KB instead of the whole list (a 12-cover list went from ~17.5 MB per save to ~7 KB). `_writeDraft` checks, in the same transaction that writes the draft, that every image it points at exists and writes any that don't, so a Load (which wipes the store), a second tab or the cleanup can never leave a committed draft pointing at nothing. `_unpackDraft` resolves keys on restore and still reads the older all-inline drafts. `_cleanImageStore()` (startup, and 10s after a save) deletes image entries the stored draft no longer points at, reading the draft inside its own transaction. **A rollback to a version before this would show ref strings instead of images for a draft saved by this one**; the list text survives. **Undo images are memory only** (`_getImageRef`): undo history never survives a reload, so the IndexedDB copy it used to write was never read. `_scheduleUndoImagePrune()` drops images no undo/redo snapshot (or the pending text-field snapshot) refers to. A lightweight `'has-draft'` flag in localStorage enables sync checks. Autosave is suppressed by guard flags during undo/redo restore (`_isRestoring`), the tour (`_tourActive`), reset (`_resetting`), and the startup window between `init()` and the async draft restore completing (`_initialRestorePending` — without it, the blank init render's debounced save could land before the IndexedDB draft read on a slow start and overwrite the saved draft).
- **Load-file safety**: the `.booklist` Load handler snapshots the current state, applies the file, and only THEN calls `clearUndoHistory()` (which wipes the whole IndexedDB image store, draft included). A file that throws mid-`applyState` is rolled back to the snapshot. Loading is also blocked mid-tour, since the store wipe would destroy the `'tour-backup'` key. While a PDF is being generated, Load, undo, redo and the format switch are blocked too (`updateExportLocks`), since the two pages are captured one after the other.
- **File export/import**: `.booklist` JSON files via `serializeState()` / `applyState()`
- **Dirty tracking**: `isDirtyLocal` (crash guard), `hasUnsavedFile` (download guard with unsaved indicator on save button)
- `beforeunload` warning when there are unsaved local changes
- **Tour backup**: IndexedDB `'tour-backup'` key holds pre-tour state during guided tour; recovered on startup if page was refreshed mid-tour

### Image Compression
Uploaded images are compressed on capture to reduce `.booklist` file size:
- **Book covers**: downscaled to max 1600px, JPEG 0.92 (`compressImage()`)
- **Front cover uploads**: max 4800px, JPEG 0.92
- **Branding uploads**: max 3000px, JPEG 0.92
- **Extra cover uploads**: max 1600px, JPEG 0.92
- **Auto-generated collage**: rendered at 3000x4800 (600 DPI; 1913x4800 in the tri-fold, `CONFIG.FORMATS` `collageCanvas`), stored as JPEG 0.92 (was PNG)
- All thresholds are at or above the maximum rendered size at 600 DPI — no loss in print quality

### External Dependencies (CDN)
- **Sortable.js** - Drag-and-drop reordering (books + extra covers)
- **jsPDF + html2canvas** - PDF generation (6.25x canvas scale for 600 DPI print quality)
- **QRCode.js** - QR code generation
- **Font Awesome 6.4.0** - Icons. Loaded non-blocking like Google Fonts (`media="print"` + `data-async-css`, switched on by app.js), so on a first visit icons appear a moment after the page
- **Google Fonts** - 45 typography options (41 webfonts + 4 system fonts). **No longer preloaded**: a hidden block that forced all ~108 faces to download on every first visit was removed. DOM text loads its own fonts as it renders; canvas text does not, so `generateCoverCollage` (and the dark Looks gallery) call `loadCanvasFonts(styles)` first, which waits for the stylesheet (`fontStylesheetReady`) and `document.fonts.load`s just the title bar's faces, with a time limit so an offline page still draws. Anything new that draws text on a canvas needs the same call
- **Firebase SDK v10.14.1** (`gstatic.com/firebasejs`) - App, Auth, Firestore. Loaded via `import()` inside ES module files, ONLY on branded library subdomains and on the admin console. Never loaded on the public tool at booklister.org.

### External APIs
- **Open Library API** - Book search and cover images (no auth required). Default search backend for the public tool and any branded library that doesn't specify its own catalog integration.
- **Google Apps Script** - AI-powered book descriptions (URL hardcoded in `app.js`). Called by the Magic button on each book.
- **Firebase (Google Cloud)** - Authentication (email/password on gated library instances, Google sign-in on the admin console) + Firestore (library configs, memberships, admin allowlist). Branded instances only; public tool is Firebase-free.

## Key Functional Areas

1. **Search**: `getBooks()` queries Open Library; supports keyword, title, author, ISBN, subject, publisher filters
2. **Quick Add**: A two-tab modal alternative to Open Library search. Opens via the "Quick Add" button below the Search button. Both tabs share the schema and field set used by search-add (title, author, callNumber, authorDisplay), so books from any path are indistinguishable once in the list. Both tabs run author through `BookUtils.flipAuthorName` ("Last, First" → "First Last" on single-comma names) and titles through `BookUtils.toTitleCase` when the per-tab Title Case toggle is on (independent toggles per tab, both default-on, both reset on each modal open). Both tabs go through `pushUndo('add-book')` so undo/redo works the same as search-add.
   - **Single book** tab: 3 inputs (Title required, Author required, Call Number optional). Wired through `<form id="quick-add-form">` so Enter in any input submits via `submitQuickAdd()`. The footer's submit button is disabled until both required fields have content.
   - **Spreadsheet** tab: a textarea where the user pastes tab-separated rows from any spreadsheet app. Parsed by `BookUtils.parseQuickAddTsv`. `submitQuickAddMulti()` validates, applies title case + name flip per row, and fills as many blank slots as fit. Plain Enter inserts a newline (TSV pastes are inherently multi-line); Cmd/Ctrl+Enter submits. The Spreadsheet pane lives **outside** `<form id="quick-add-form">` so its keystrokes don't accidentally trigger the Single submit handler. Single `pushUndo('add-book')` per batch, single Folio celebrate, single render and save. Auto-star uses a running counter so the first 12 added in a batch (on the tri-fold its cover count, 15 or 18) get starred (matches search-add's per-call behavior across N consecutive adds). **Nothing is drafted unless "Draft descriptions for these titles" is ticked** (`#quick-add-draft`): off at every opening, because it spends the person's daily drafts, shown only where titles can be drafted without a press on each (`canDraftUnasked()`: the drafter is there and the library does not require source text), and unrelated to the Search tab's auto-draft setting. A line under it says how many drafts Add will use. Ticked, the added titles become a **drafting run** (Key Functional Area 9). Partial success (overflow rows or skipped invalid rows) keeps the modal open with an info notification and **auto-trims the added rows out of the textarea** via `BookUtils.removeQuickAddRows` — what remains is exactly the rows that still need attention (overflow, fixable skipped rows, anything past the truncation cap), so the user can adjust and resubmit without re-pasting and can't accidentally re-add what already went in. **Those rows survive closing the window** (`_quickAddLeftover`, also set when no slot was free at all), because switching to the tri-fold or freeing a slot means closing it: reopening shows them selected, so a new paste replaces them, with "5 rows from last time are still here." They are dropped by a full success, a Load and "Clear content"; text typed but never submitted is still cleared. Full success closes the modal with a success notification. Soft cap of `CONFIG.QUICK_ADD_MAX_PASTE_ROWS` (500) on the parser; truncation is reported in the notification. Native `<textarea>` strips formatting on paste, so no extra paste handler. v2 ideas: optional CSV mode with explicit user opt-in.
3. **Book Management**: Add/delete/edit entries, drag-and-drop reorder, star books for collage, cover carousel for alternate editions
   - **Drag reorder shows where a title will land.** Sortable's `onChange` calls `renumberListItems()`, which rewrites every block's `.item-number` from its current spot, so mid-drag the numbers already show the final order and the placeholder (`.sortable-ghost`, whose controls stay opaque with its number in the primary color) shows its landing position. Where a drop lands depends on the drag path, not just the release point, which is why a preview was needed at all. List order is not DOM order (the back cover precedes the inside pages), so anything walking blocks in order uses `getListItemsInOrder()`. Every title panel (one Sortable per panel in `ALL_TITLE_PANEL_IDS`, the bifold's three plus the tri-fold's flap and middle) sets `draggable: '.list-item'` so the back cover's QR code and logo blocks are not drop positions; without it the placeholder could sit between them. A drop that leaves the order unchanged pushes no undo step and does not rebuild the cover (the extra covers grid likewise). Arrow keys on a drag handle move the title, keep focus on its handle after the re-render, and announce "Moved to position N of M" through the visually hidden `#reorder-status` region. Typing into a title's position box works the same way (`commitPosition` in `createListItemControls`): Enter commits and follows the title to its new box (an out-of-range number keeps focus and announces the allowed range); a commit by Tab or by clicking elsewhere waits a tick and refocuses the title only if the re-render left focus nowhere, so a click into another field keeps it. M is `MAX_BOOKS`, the visible slot count, not `myBooklist.length`, which always holds `CONFIG.LIST_SLOTS` (20), of which the bifold renders its first 15 and hides the surplus back-cover slots.
   - **Beside the titles, only the pointer's height counts.** The handle sits about 23px outside its block, and Sortable 1.15.0 reads a pointer more than 10px left of a list as "insert first" and more than 10px right as "insert last" (`_ghostIsFirst` / `_ghostIsLast`), so a straight pull up landed at the top of the page and a straight pull down did nothing. `keepDragInTitleColumn()` wraps each title panel's private `_onDragOver` and clamps `clientX` into the column; re-check it when the pinned Sortable version changes. While dragging, a disabled star takes no pointer events, because a disabled button swallows the `mouseup` and the drag never ended.
   - **Title drags use Sortable's pointer mode (`forceFallback: true`), not the browser's native drag**, because native drag blocks the mouse wheel for the whole drag and a title could not reach a page scrolled out of view. The copy that follows the pointer (`.sortable-fallback`) is put on `<body>` (`fallbackOnBody`) because inside the CSS-zoomed preview Sortable placed it off by the zoom factor; `onStart` copies the preview's zoom into `--drag-zoom`, which styles.css applies to the copy's children, and the copy's controls are hidden since they would show the old number. `onChange` also flips the placeholder's `controls-right` class to match the page it is over. A page briefly holding six blocks during a drag is the accepted trade for now; a fix was built and removed, and the owner may revisit it (see Forward-Looking Notes, "Drag: five titles per page mid-drag"). `onStart` adds `body.is-dragging-title` (removed in `onEnd`), which also pins the cursor to `grabbing` (it flipped to a text bar and a hand over the fields it crossed) and turns off text selection everywhere: in pointer mode the browser otherwise starts selecting the text the pointer sweeps over partway through a drag, and every block along the way lit up blue (Sortable only guards this on Safari). The extra covers grid still uses native drag.
   - **Cover boxes only answer file drags.** `setupDragDropUpload` checks `dataTransfer.types` for `Files` before highlighting or stopping an event; it used to claim every drag, which lit a title's cover box as if a drop would replace its image and froze the reorder placeholder over it.
   - **Testing drags headlessly**: pointer mode is the default now, so Playwright mouse drags exercise the real path. Had it not been: Playwright's emulated native drag delivers the last drag-over only at release (mid-drag state reads stale), and `nativeDraggable` is fixed at construction, so `option('forceFallback', true)` alone would not switch an existing Sortable.
4. **Cover Collage**: `generateCoverCollage()` renders starred books in 6 user-facing layouts (`data-layout` values in `index.html`'s layout picker, all six in one row of the 340px sidebar in **alphabetical order**): **Classic**, **Honeycomb**, **Jigsaw**, **Masonry**, **Staggered**, **Tilted**. A tile is ~46px wide and "Honeycomb" needs ~57px at a readable size, so the per-tile `.layout-option-label` spans are **visually hidden but kept for screen readers**, and one readable caption under the row (`#collage-layout-name`, `aria-hidden`) names the selected layout, or the hovered tile (muted, `.is-preview`). `initLayoutNameCaption()` keeps it current with a `MutationObserver` on the tiles' classes, because the selection is set from several places (click, `applyState`, reset, and `selectTourLayout` in tour.js) and none of them has to know about the caption. Keep a new layout's tile in alphabetical order and re-measure the row before adding a seventh. The Jigsaw tile icon is **stylized, not to scale**: a to-scale version with the layout's real pieces read as noise at 30px, so it shows a few large pieces with one round tab per seam and the same plain title band as the other tiles. Title bar with 5 position options. **Internally there are 7 draw functions**, because the Classic layout has two visual variants gated on the "Show shelves" toggle: `drawLayoutClassic` (no shelves) and `drawLayoutBookshelf` (Classic geometry with horizontal shelves drawn behind the books). Plus `drawLayoutMasonry`, `drawLayoutStaggered`, `drawLayoutTilted`, `drawLayoutHoneycomb` and `drawLayoutJigsaw`. The dispatch in `generateCoverCollage()` switches on `selectedLayout`, with the `classic` case branching on `showShelvesToggle` to pick between Classic and Bookshelf. So "Bookshelf" is not a separate user-facing layout — it is the Classic layout with shelves on.
   - **Honeycomb and Jigsaw share two rules, and both are tested in `tests/book-utils.test.js`**: (1) every title appears whole at least once, placed before any repeat is dealt (Honeycomb bends this above 100% Cover Size, below); (2) repeats follow Staggered's rhythm (each row reads through the list in order, starting further along than the row above) via `BookUtils.pickRhythmTitle`, which steps along the list past any title that would sit next to itself. All geometry and title dealing lives in `BookUtils` (`planHoneycomb`, `assignHoneycombTitles`, `planJigsaw`, `layoutJigsaw`, `cutJigsawSeams`, `seededRandom`); the app.js draw functions only draw. Both ignore the Stretch toggle (disabled with a hint, as for Masonry). Stroke widths and shadow blurs were tuned on a 750px proof and scale by `canvas.width / 750`; `shadowBlur` is in device pixels and does not follow the transform, so it needs that factor explicitly.
   - **Honeycomb**: pointy-top hexagons running off every edge, cell size chosen as the largest at which every title gets a whole cell clear of the bar (accepting up to 15% smaller cells so a region tall enough for a cell isn't left without covers, unless that leaves a comb of spares). Each cell frames the whole cover, as large as fits without a corner crossing an edge, on a backdrop chosen by **Behind each cover** (`#honeycomb-backdrop` in `#honeycomb-settings`, saved as `ui.honeycombBackdrop`): `soft` (default) is a **softened, lightly darkened wash of that same cover** (`softenedCover`: shrunk to 18px so the upscale blurs it, then a 0.15 darken; a plain `drawImage`, so no canvas `filter` support is needed). It started at 10px and 0.28, and the owner asked for less blur and more of the cover's color; much past ~24px the cover's own title shows through as a ghost in the neighbouring cells. `sharp` is the same cover cropped to fill the cell and darkened slightly, and `color` is a fill: **Match the title bar** (`#honeycomb-color-match`, checked by default) follows the title bar's background, gradient included, and unchecking it reveals the cells' own color, gradient toggle, end color and direction (`#honeycomb-color-custom`), pre-filled from the bar's current background so nothing jumps. A gradient runs within each cell (per-cell keeps tile stamping possible), in the title bar's four directions via `linearGradientForBox`. Saved as `ui.honeycombFill` `{match, color, gradient, color2, direction}`; `color` was once `bar` (title bar color only) and `applyState` still maps `bar` to it. Softened is the default because a sharp copy puts the same picture behind itself at two sizes; the owner wanted the other two available anyway. Neither select carries `.font-select` (see the CSS-classes-that-trigger-JS section), the two color inputs are added to `setupColorPopovers()` by id for the same swatch palette as the title bar's, and the show/hide wrappers are plain divs because a `.control-row`'s `display: flex` would beat `[hidden]`. **Cover Size (%)** (`#honeycomb-cover-size`, saved as `ui.honeycombCoverSizePct`) is Tilted's control exactly: 50 to 110 in steps of 5, clamped on blur, the same pre-edit snapshot pattern (both went from a 100 cap to 110 at the owner's request). **It scales the hexagons, not the cover inside them**: it is passed to `planHoneycomb` as `scale`, which finds the usual largest cell size, multiplies it by the setting and re-lays the comb at that size (preferring a phase with cells on both sides of the bar), so a smaller setting means more, smaller cells and more repeats, while the cover still fills its cell. Shrinking only adds whole cells, so both rules keep holding; tests pin that at 50% and 75%. **Above 100% the whole-title rule bends, knowingly**: 100% is already the largest size at which every title fits whole, so at 110% between 2 and 10 titles (by count and bar position) have no whole cell. `planHoneycomb` then gives every cell a `vis` (the share of the hexagon on the page and clear of the bar's zone), picks the phase whose worst-shown title shows most, and `assignHoneycombTitles` hands the titles without a whole cell to the most visible cut cells, returning `lead` (each title's first placement) beside `whole`. Every title still appears, the worst at 87% to 96% visible in the measured cases; a test pins at least 80% at 12/16/20 titles and every bar position. The alternative, capping the growth at whatever keeps every title whole, would have made 105 and 110 look the same as 100 on most lists. The first version shrank the cover inside a fixed cell, which the owner did not want. The white gaps between cells keep their width at every size. **Each title's cell is drawn once and stamped** wherever that title repeats (`drawHoneycombCell` onto a per-title scratch canvas, copied at whole-pixel positions so it is never resampled): drawing all ~60 cells in place, each with a hexagon clip, backdrop, darken and shadowed cover, rasterized several times slower than any other layout, and every edit regenerates the cover. The title bar floats at Tilted's heights on a white strip and honors the outer margin. **Every lattice cell is kept, including ones mostly under the bar**: `planHoneycomb` used to drop a cell whose middle band fell inside the bar's zone, but that zone is taller than the strip actually drawn (outer margin versus 0.6 of it), so a dropped cell's points showed as white notches along the bar at some positions and Cover Sizes. The strip hides what it covers, and a coverage test (every point outside the zone within r of a cell centre, at every bar position and at 110/100/75/50%) pins it.
   - **Jigsaw**: rows fill the page top to bottom and run off both sides like Staggered; whole pieces sit centered in each row in list order. Covers within 5% of their mean aspect share one piece width in a true grid; otherwise rows are cut free-form, each piece at its cover's own aspect, so nothing is cropped except by the page edge. Seams are straight; the variety is in the tabs (off-center position, size, head, neck, lean), all from `seededRandom(ui.jigsawSeed ...)`, so a saved list keeps its puzzle and **Recut** (`#jigsaw-recut-button` in `#jigsaw-settings`, one `pushUndo('recut-jigsaw')`) bumps the seed. **Jigsaw-Shaped Lines** (`#jigsaw-lines-toggle`, on by default, `ui.jigsawLines`) makes the same seams straight when off, by skipping `cutJigsawSeams`: the same covers, places and white line, no tabs, no Recut. (For a day in January 2027 off meant no line at all; the owner wanted one between the covers.) **Tabs between cover rows always point up**, so blanks land at the bottom of a cover near the author and never bite a title; a random-direction option was built in the proofs and deliberately not shipped. **The title bar grows its tabs out of both edges** into the rows beside it, and no tab cuts into it, so it needs no padding beyond its own; it is drawn through `drawTitleBarAt` with `bgSideMarginPx` zeroed, and the outer-margin input is disabled for Jigsaw. The downward tabs land on the top of the covers below the bar, where titles sit. That is **the owner's choice**, made over a straight bottom edge after seeing both: the tabs are outlines, so nothing is hidden, but an outline can cross a cover title there. (Before this the bar was the all-blanks piece, tabbed into from both sides, and carried extra padding so the tabs cleared its text.) **Every cover is drawn whole in its own rectangle, and the tabs are only seams stroked over the covers**, so a tab shows whatever book it sits over and nothing is hidden. The seam is one white stroke (`4 * S`) with a soft shadow (`shadowBlur 3 * S`), which keeps it visible between two light covers; thinner seams were hard to see in the on-screen preview, and a dark line down the middle of the white read as two thin parallel lines on a real list. An earlier version filled each tab from the cover it sprouted from (stretching that cover's edge pixels outward) and it covered real details on the neighboring books on an actual list; don't bring that back.
   - **Rebuilds stay off the critical path.** `generateCoverCollage` waits for `afterNextPaint()` before drawing and encodes through `encodeCanvasJpeg()` (async `toBlob` read back as a data URL, falling back to `toDataURL`), so a dropdown, tile or color change repaints within ~150ms instead of freezing ~0.5-0.75s while the 3000x4800 canvas was drawn and JPEG-encoded in one task. The result is still a data URL on purpose: saved drafts and `.booklist` files carry the front cover inline. The generation id is re-checked after the encode, so a newer rebuild still wins. Separately, `isPlaceholderUrl` in book-utils.js returns early for `data:` URLs: it used to lowercase a full copy of every embedded cover on every call.
5. **PDF Export**: `exportPdf()` pipeline: html2canvas captures at 6.25x scale, jsPDF outputs 11"x8.5" at 600 DPI. Awaits `loadListFonts()` (the list's web fonts, for a press before their stylesheet is in; no wait for a list in the computer's own fonts), `waitForFonts()` and `waitForImagesDecoded()` before capture to guard against empty branding/cover captures from in-flight image loads. **Blank-capture guard**: each page goes through `capturedPageDataUrl(canvas)`, which throws a `PdfCaptureError` when the canvas has no 2D context, reads fully transparent at five sample points (every real page is drawn on html2canvas's opaque white `backgroundColor`), or encodes to an empty data URL. That is how a device that can't allocate a 600 DPI page canvas (iOS 17 and earlier) fails, silently, and before the guard it saved a blank PDF. Now nothing is saved and the user is told to Save the list and export on a computer. Resolution stays 600 DPI everywhere by the owner's decision; there is no lower-DPI fallback. **What prints follows the content, not the last render**: a title block is left out when its `data-is-blank` is `"true"`, which means "nothing to print" (`BookUtils.isEmptySlot`: no title, author line or description beyond the prompts, and no cover), not `book.isBlank`, which stays true while only an author or description is typed. `syncEmptySlotFlag` keeps the mark current from `createListItem`, the three text fields and a cover upload; anything new that writes a slot without a re-render must call it. Prompts nobody filled in (`[Enter a brief description here...]`, a trailing ` - [Call #]`) are taken out by `removeUnfilledPrompts` through html2canvas's `onclone`, so they leave its copy of the page and the editor never changes (`BookUtils.stripUnfilledPrompts` decides what is kept). `print-mode` alone therefore still shows prompts; the tri-fold's fit check leaves them out the same way. jsPDF and html2canvas are fetched on first export by `ensurePdfLibraries()` (see Script Load Order).
6. **Styling**: Per-element font/size/weight/color/line-spacing controls for title, author, description. Cover header text always lives in the single textarea (`#cover-title-input`); the "Style each line separately" toggle (`#cover-advanced-toggle`, id kept for code compat) only swaps the style panel between shared styling and per-line styling, and ships **checked by default** (index.html is the source of truth; `init()` reads the checkbox and the tour's blank reset mirrors it). In per-line mode, the 3 `.line-style-group` blocks map onto the textarea's non-empty lines (trimmed, blanks dropped, via `BookUtils.splitCoverLines`): the first 3 lines get individual styles, lines 4+ inherit Line 3's style (a hint appears in the panel), groups for missing lines are hidden (group 1 always shows), and `updateCoverLineStyleGroups()` keeps group labels quoting each line's text. Serialization: `ui.coverTextModel: 'unified'` marks new-format states; `ui.coverLineTexts` is still written as a DERIVED compat field (first 3 non-empty lines) and is only READ for legacy states (`coverAdvancedMode` true + no `coverTextModel` marker → `applyState` joins the legacy line texts into the textarea). The legacy migration also re-pairs per-line styles with their text via `BookUtils.compactLegacyCoverLineStyles`: the old UI let text sit in line input 2/3 with earlier inputs blank, and joining drops the blanks, so the saved `styles.coverTitle.lines` entries are reordered to follow their text (applied through a shallow-patched copy — `applyState` must never mutate its `loaded` argument, which undo/redo snapshots reuse). Known accepted tradeoffs: (a) a legacy advanced-mode state's never-rendered simple-mode `coverTitle` text is superseded by the migrated line texts; (b) covers with 4+ lines degrade to 3 lines if a `.booklist` file is round-tripped through an OLD deployed version (its schema caps at 3).
   - **Title Capitalization transform** (`#title-case-group`, a `<details>` disclosure nested INSIDE the `[data-style-group="title"]` box in the Text & Styling tab, below the bold/italic/color row, closed by default; summary reads "Change capitalization" and borrows the `.advanced-settings` disclosure look, blue with a rotating triangle, so it reads as something you click rather than a fourth setting label alongside TITLE / AUTHOR / DESCRIPTION). **It was the first non-style control inside a `[data-style-group]` box** (the Author box's byline picker and the Description box's tri-fold wrap checkbox, `#description-wrap-toggle`, followed; the wrap checkbox is also excluded from the style boxes' `select, input` undo sweep, see docs/trifold/NOTES.md 4.1), which matters because `captureStyleGroups()` walks those containers with `querySelector` and takes the FIRST match for `.font-select`, `.font-size-input`, `.color-picker`, `.bold-toggle`, `.italic-toggle`, `.line-spacing` and `.align-toggle`; nothing added inside this disclosure may carry those classes, and there is a GOTCHA comment at that function saying so. Earlier iterations had it as a standalone card above the Title box, which read as a fourth setting and put permanent furniture in front of the controls people actually open the panel for. Three buttons, Title Case / Sentence case / UPPERCASE, that rewrite the titles ALREADY in `myBooklist` via `applyTitleCaseTransform(mode)`. This is the after-the-fact fix for a paste that arrived in the wrong convention; Quick Add's own per-tab Title Case checkboxes are untouched and still govern what happens on add. One `pushUndo` entry per press (grouped per mode so Title Case then Sentence case are two steps), skips blank slots and untouched placeholder titles, no-ops with a deliberately non-committal "No titles changed." notification (it must not claim the titles are already in the requested case, because an all-caps title passes through `toTitleCase` untouched), and reports the count it actually changed. Titles only: authors are out of scope because "bell hooks" and "de la Cruz" are correct as catalogued. The cover header has its own twin of these buttons (next bullet). Buttons are disabled when there's nothing to convert, and `updateTitleCaseButtonsState()` also toggles an `is-empty` class on `#title-case-group` that mutes the summary to `var(--text-light)` (overriding its own hover rules), since the disabled buttons are invisible while the disclosure is closed and a fresh empty list would otherwise look identical to one that's ready to convert. The disclosure still opens in that state: the hint inside is worth reading before there are titles. Both are refreshed from `renderBooklist()` and from the inline title field's `oninput`. Deliberately plain buttons rather than a `<select>` plus Apply, partly because a short fixed set doesn't need a picker and partly because a new `.font-select` in that panel would be auto-populated with font names by `populateFontSelects()`. UPPERCASE has no `BookUtils` wrapper (`String.prototype.toUpperCase` is the whole behavior). **The three buttons compose in any order**, which takes a deliberate step: an all-caps title reads to `toTitleCase` as a run of acronyms and would pass through untouched, so the Title Case entry in `TITLE_CASE_TRANSFORMS` routes it through `BookUtils.toSentenceCase` first when `BookUtils.isCaselessTitle` says there is no case information to protect. That composition lives in `app.js`, NOT inside `BookUtils.toTitleCase`: Quick Add's add-time behavior and that function's test suite are deliberately unchanged. An acronym survives inside a mixed-case title (`SPQR: a history of ancient Rome`), but a title that is nothing but capitals is flattened whether it is one word or many, so `BELOVED` converts back and a bare `SPQR` becomes `Spqr`. Prompted by these buttons, the shared focus-ring rule now uses `:focus-visible` rather than `:focus` for every button in the app (see the CSS pitfalls section), so a mouse click no longer leaves any button ringed as though a mode were selected. The no-op notification says "No titles changed." rather than naming a case, so it cannot make a claim the transform has not verified.

   - **Cover header capitalization** (`#cover-case-group`, a `<details>` disclosure in the Front Cover tab's **Cover Header Text** box, between the textarea and Create Cover; NOT in the Cover Header Style box, so the Line style boxes stay pure settings and none of the style-group sweeps reach it). Same three buttons, same `TITLE_CASE_TRANSFORMS` entries, same CSS block as the Title box disclosure, except it has no divider line: an override removes it, so the text box, the disclosure and Create Cover read as one block (the button makes the cover from that text). The line was first moved below the disclosure, then dropped by the owner's choice. The cover header was originally left out as "typed by hand"; it was added because the buttons invite trying looks on a cover, which is a different job from repairing a paste. **Acts on the highlighted part of the textarea** via `BookUtils.transformTextSelection`, or every line when nothing is highlighted, which gives per-line and per-word control with one disclosure instead of one per Line box. `applyCoverCaseTransform(mode)` in app.js: one `pushUndo('convert-cover-case-<mode>')` per press, re-selects the changed range so the next press hits the same words, and does the textarea input handler's work itself (line-group labels, save, debounced regen) since a programmatic write fires no `input`. It also **resets the textarea's pre-edit snapshot** after the write; without that, a snapshot captured on focus before the press is committed by the next keystroke and undoing the typing would also undo the press. The buttons `preventDefault` on `mousedown` so a mouse press never takes focus (or the visible highlight) off the textarea. A textarea keeps its selection after blur but stops drawing it, so `_coverCaseSelectionLive` only honors the selection while focus is in the textarea or has moved from it into the disclosure (the keyboard Tab path); a forgotten highlight elsewhere means "every line". No success notification (the change is visible right there); "No text changed." on a no-op. Buttons disabled and summary muted (`is-empty`) while the header is empty, refreshed from the textarea's input handler and from `toggleCoverMode`, which every programmatic write (applyState, looks, undo/redo, reset, init) passes through.

   - **Byline word transform** (`#byline-prefix-group`, a `<details>` disclosure nested INSIDE the `[data-style-group="author"]` box, summary "Change byline word", closed by default). Same pattern, same CSS block and same `captureStyleGroups()` caveat as the Title Capitalization disclosure above: nothing inside either may carry `.font-select`, `.font-size-input`, `.color-picker`, `.bold-toggle`, `.italic-toggle`, `.line-spacing` or `.align-toggle`. Rewrites the leading word on the author lines already in `myBooklist` via `applyBylinePrefixTransform(prefix)`. **A `<select>` plus an Apply button, not a row of buttons like the Title box**, and the difference is deliberate: capitalization is a closed set of three that will never grow, while this set gains an entry per language the library runs displays in, and six buttons in this panel measure 38px each. Options are **generated by `initBylinePrefixSelect()`** from `CONFIG.BYLINE_PREFIXES` (By, Por, Par, Di, Ni, Von) plus a trailing `No byline word` option carrying the empty value, so adding a language is one `CONFIG` entry and nothing in `index.html` changes. **Option text is the entry's `label`, which names the language** (`Von (German)`), because `Di` and `Ni` are opaque to anyone who did not write the list; the bare `value` is what gets written to the line and what the notification reports. A config test pins that every label leads with its own value. The longest label measures 160px against 179px of usable width in the select, so re-measure before adding one longer than `Por (Spanish, Portuguese)`. `Por` serves Portuguese as well as Spanish. Languages whose byline is a suffix (Chinese's trailing 著) or more than one word (Vietnamese `Tác giả`) cannot be expressed at all, which is a limit of the prefix model rather than an oversight. Apply is wired to the button's click, never the select's `change`: a keyboard user scrolling a focused select passes through every option, and applying per option would run a transform and push an undo entry for each. **The select deliberately omits `.font-select`** even though it wants that look. See the CSS-classes-that-trigger-JS section: that class has two class-driven consumers, and a select inside a `[data-style-group]` box hits both. One `pushUndo('set-byline-prefix-<word>')` per press, skips blank slots and untouched placeholder lines, reports the count it changed plus how many it left alone, and no-ops with "No author lines changed."
     **Deliberately one-shot and nothing is serialized**: books added after a press keep the default "By". That is the right trade for a workflow that pastes a whole list from the extension at once and formats it afterwards, and a render-time setting would mean moving the byline off `authorDisplay`, the hand-editable string the whole feature exists to rewrite.
     **`CONFIG.BYLINE_PREFIXES` is shared with the AI drafter's author parse** in `getAiDescription`, which used to hardcode `/^By\s/i` and now calls `BookUtils.stripBylinePrefix`. That coupling is the point: a word the buttons can write but the parse cannot read means the drafter silently searches for "Por Gabriel Garcia Marquez" as the author name. Adding a word to the list teaches both sides at once, which is why this is a fixed list rather than a free-text field.
     `currentAuthorLine(book)` derives the line the way `renderBooklist` does, because search-added books carry `authorDisplay: null` and have their line built at render time; without it the transform would silently skip every search-added book. Button state is refreshed from `renderBooklist()`, from the inline title field's `oninput` (typing a title un-blanks the slot) AND from the **author field's `oninput`** (typing over the placeholder is what makes a line transformable) and mutes the summary via the same `is-empty` class as the title disclosure.

7. **Looks (cover style presets)** — **currently dark behind `CONFIG.LOOKS_ENABLED: false`**: `#looks-group` ships `hidden` in index.html and `initLooks()` returns without revealing or wiring anything, so the strip and gallery are invisible and unreachable while all code, catalog data, and tests remain live (flip the flag to relaunch; the tour never references Looks, so no tour changes are needed either way). Curated cover-styling bundles in `CONFIG.LOOKS` (schema documented at the constant). Surfaced two ways in the Front Cover tab, placed AFTER the Cover Header Text group (writing the header is the natural first step; looks restyle it): a 3-chip featured strip (`#looks-strip`, order rotates by month via `BookUtils.pickFeaturedLooks` — seasonal looks first, then year-round, then off-season filler) and a gallery modal (`#looks-modal`, opened by `#browse-looks-button`). Applying with an effectively-empty cover text field injects the look's `sampleText` into the textarea as an editable starting point (inside the same undo snapshot), so applying on a fresh tool always produces visible feedback. A look is a **stamp, not a theme**: `applyLook()` patches only the cover slice (styles.coverTitle's colors/gradient/simple/lines plus ui's coverAdvancedMode/collageLayout/showShelves/titleBarPosition, and tilt fields only for tilted looks — margins/padding and book-block text styles are untouched) onto `serializeState()` output and reapplies it through `applyState`, then regenerates the cover if one exists. One `pushUndo('apply-look')` entry; nothing tracks which look is active; no new serialized state. Gallery cards are **real miniature covers**: `renderLookCoverCanvas` runs the actual layout draw functions (`drawLayoutClassic`/`Bookshelf`/`Masonry`/`Staggered`/`Tilted`) at full 3000x4800 on a per-build scratch canvas with 12 cached sample-cover Images (`getLookSampleCoverImages` — real `Image` elements, because the layout functions read `naturalWidth`), then downscales to a portrait thumbnail. Cards fill progressively (one per rAF, cancelled via `_looksBuildSeq` on close/reopen) so the modal opens instantly. Preview text is the user's own cover text when present (rung 2 of the preview ladder) or the look's `sampleText` otherwise (rung 1); `buildLookTitleStyles` is the preview twin of `getCoverTitleStyles` (production-default bar margins) and their output shapes must stay in sync. Disabled during the tour (`_tourActive` guard in applyLook).
8. **QR/Branding**: QR code generation from URL (900px for 600 DPI), custom branding image upload, both toggleable. Front cover and branding uploaders have delete buttons (`.cover-delete-btn`, `.branding-delete-btn`) hidden in print mode. **On the public tool the branding uploader ships blank** (no default image, no "Use Default" button). On branded instances, `applyLibraryConfig()` populates the branding from the library's config, and the "Use Default" button becomes a fallback that reloads the library's logo. **Custom QR upload (optional override):** the QR canvas is wrapped in a `<label class="custom-uploader qr-code-uploader">` so users can drop in their own image (compressed at `CONFIG.QR_SIZE_PX = 900` to match the auto-generated QR's pixel density). When set, a sibling `<img id="qr-code-custom-img">` overlays the auto-generated QR and the URL input + Update button are disabled (and greyed via `body.has-custom-qr`) — the URL value is preserved, so clicking the `.qr-delete-btn` restores the auto-generated QR immediately without retyping. State serializes as `images.customQr` and goes through the same `_extractImages` / `_resolveImageRef` IndexedDB pipeline as `frontCover` / `branding`. **QR blurb placeholder** (`#qr-code-text`) is the only contenteditable in the codebase that uses a CSS `::before` pseudo-element instead of `setupPlaceholderField`'s soft-text approach. The visual placeholder text comes from `CONFIG.PLACEHOLDERS.qrText` written into a CSS custom property (`--qr-placeholder-text`) at init, and is shown via `#qr-code-text.is-empty:not(:focus)::before` toggled by the `updateQrEmptyState()` helper based on `innerText.trim() === ''`. The `:not(:focus)` gate hides the placeholder while the field is focused — matches the clear-on-focus behavior of the other placeholder fields in the app for UX consistency. The `::before` is `position: absolute; inset: 4px;` so it overlays the editable area instead of stacking as a flex sibling, and `updateQrEmptyState()` also scrubs any stray `<br>` Chrome/Safari leaves behind on delete-all (with caret restored to position 0 when the field is focused) so the editable area doesn't bloat with empty lines. `_currentQrText` (module-level mirror) remains the source of truth for serialization since `innerText` returns `''` on `display:none` elements when "Show QR Code" is off. Print-mode CSS (`.print-mode #qr-code-text.is-empty:not(:focus)::before { content: none; }`) suppresses the pseudo-element so an unedited QR blurb does not leak into the PDF. The book title / author / description fields still use the original `setupPlaceholderField` soft-text approach because their placeholder strings are short, obvious sentinels (e.g. `[Enter Title]`) that don't read like real content even if the swap-on-focus state machine briefly desyncs.
9. **AI Descriptions (the Magic button)**: "Magic button" on each book calls Google Apps Script with title+author, receives generated description. **Per the policy declared in `terms.html`, this feature is gated to specific branded library instances and is enabled by explicit per-library decision by the developer; it is not available on the free public tool and is not enabled by default on a branded instance.** The gating is wired in code through one helper, `isDrafterAvailable()` in app.js (mirrored by `drafterEnabled()` in tour.js): `LIBRARY_CONFIG` exists, `disableAutodrafter` isn't set, **and the instance is gated** (`LIBRARY_REQUIRES_AUTH === true`). Public branded instances never show the drafter (see the library doc schema for `disableAutodrafter` and `requireSourceText`). **Since November 2026 the Apps Script enforces this too**: every request carries the signed-in user's Firebase ID token as `idToken` in the JSON body (Apps Script can't read headers; `getDrafterIdToken()`), and the script reads that user's `memberships/<uid>` and `libraries/<libraryId>` over Firestore REST *with the same token*, so Firestore verifies it and applies the rules as that user. No membership, a public library, `disableAutodrafter`, or a limit reached all come back as `{ error, errorCode }` (`signin` / `not-allowed` / `limit` / `busy`), never as `description`; `getAiDescription` shows the message and restores the description from before "Drafting..." (`_descriptionBeforeDraft`, staged by `stageDraftingPlaceholder`). **Every other failed draft does the same** (a timeout, a network error, the script's "couldn't draft" answer) through `restoreDescriptionAfterFailedDraft`: a title that had real text keeps it, and only a title with nothing worth keeping gets `[Description unavailable]`; if someone typed over "Drafting..." meanwhile, their text is left alone. The staged text is dropped only once an answer actually carries a description, because an answer without one is thrown as a failure afterwards. `CONFIG.DRAFTER_TIMEOUT_MS` is 150s: one run took 110s, and a request cut off by the tool still counts against the day's limit in the script. **A drafting run** (Quick Add's checkbox; `_draftRun`, `startDraftRun`, `pumpDraftRun`, `stopDraftRun`) sends each title through `getAiDescription`, `CONFIG.DRAFT_RUN_AT_ONCE` (3) at a time in list order, with one line and a Stop button (`#draft-run`, fixed over the foot of the preview) and one message at the end. Stop or a refusal ends the asking: waiting titles get their prompt back, and what is on its way still lands. The run holds keys, not title objects, and looks each up when needed, so nothing that changes the list has to tell it. Generate PDF and the tour wait for it (`refuseDuringDraftRun`). **An answer goes in only where the title still says `DRAFTING_PLACEHOLDER`** (typed text and an undone press win), and `applyState` never leaves that text without a request behind it: `settleDraftingText()` puts in the answer that came meanwhile (`_draftOutcomes`) or the prompt. Daily limits: library `drafterDailyLimit` and `drafterDailyLimitPerPerson`, membership `drafterDailyLimit` override, script defaults 500 / 100, plus a global hourly cap; counts live in the script's Script Properties and are deleted the next day. The test console now fails closed: it requires `TEST_CONSOLE_KEY` to be set and the request to carry it. Booklister's Ctrl+Alt+D window stores the key and **opens the console with a hidden form POST** (`console=1` plus `key`, handled at the top of the script's `doPost`), so the key never appears in the address bar, browser history or the link's hover preview; `?key=` on a plain GET still works when typed by hand. An owner-Google-sign-in variant was built and dropped by the owner's choice: it needs a second "Only myself" deployment that must be updated in step with the public one, and the owner judged that drift risk worse than one remembered key. The drafter's request parameters live in `CONFIG.DRAFTER_DEFAULTS` (word targets, draft count, retries); an easter-egg modal on Ctrl+Alt+D (Ctrl+Option+D on a Mac; branded instances only) can override individual values for the current session. The shortcut matches the physical D key (`ev.code === 'KeyD'`) as well as the letter, because Alt changes the character on many layouts: Windows treats Ctrl+Alt as AltGr and US-International's AltGr+D types "ð", and Mac's Option+D types "∂", so a letter-only check silently failed there. Cmd+Option+D still matches, but macOS usually takes it to toggle the Dock. The word target is the shown format's (`BookUtils.getDrafterConfig`; the window's own numbers win in both formats). **There is no temperature**: the Apps Script runs every step on Claude Haiku 5.5, which rejects non-default sampling values, so the knob was removed from both sides. **Output language comes from the byline word**: `getAiDescription` sends `language`, computed by `BookUtils.getBylineLanguage(currentAuthorLine(book))` at request time, so a title whose line reads "Por ..." is drafted in Spanish and anything without a known word in English. It is read in `getAiDescription` rather than the click handler so the wand, Shift+click, the phone sheet and auto-draft on add all agree (auto-draft runs at add time, before anyone changes the byline, so those drafts are English). **A non-English byline beats pasted text**: in the Apps Script a language other than English always wins, so a Spanish list whose only summary is English publisher copy still gets Spanish; with "By" or no word, pasted source text is answered in its own language. `Por` can only send Spanish, so Portuguese lists get Spanish even from Portuguese text. **Effort is owned by the Apps Script, not the tool**: the script sets it per pipeline step (higher for the gatekeeper and fact-check, lower for writing), so `DRAFTER_DEFAULTS` deliberately carries no effort value; the modal's Effort select sends `EFFORT` only when someone picks a level, and that level then applies to every step for the session. The Apps Script source is not in this repo, by the owner's decision; its current state, the October 2026 tuning, and the routes left open are recorded under Forward-Looking Notes, "Description drafter (Apps Script)". If the knobs sent change, the matching sentence in `privacy.html` (the Magic button bullet) and `terms.html` ("What gets sent") changes too. Note the Apps Script URL itself is hardcoded in `app.js` and is callable by anyone who reads the source — the client-side gating controls UI exposure, not endpoint access.
10. **Branded library auth (gated instances only)**: Login modal, email/password sign-in with visibility toggle, password reset via email. See the Firebase Integration section below for the full flow. The modal also carries the app's only **sign-in-wrap notice** (`.auth-legal-note`, under the Sign in button): "By signing in, you agree to the Terms and Privacy policy." Gated sign-in is the one place in Booklister with an affirmative account action to attach assent to — the public tool deliberately has **no** consent gate or interstitial, since it has no accounts, no payments, and nothing leaves the browser; a footer Terms link on every page is the whole mechanism there, and that's intentional (don't "fix" it by adding a modal). The notice's links are absolute `https://booklister.org/...` URLs (it renders on library subdomains) and open in a new tab so reading them doesn't discard a half-typed sign-in. The admin console carries the same notice at the foot of its sign-in card (`.admin-legal-note`, covering both the Google and email paths) as a deliberately separate implementation, since `admin/` and `assets/` share no code.

## Phone Layout (max-width 768px)

About a tenth of visits are phones. The tool stays desktop-first, but at `isMobileLayout()` widths (the same `max-width: 768px` media query the CSS uses) the chrome is rearranged so the controls and the printed sheet each get the whole screen. **Desktop and the 769-1100px range are pixel-identical to before**; every rule lives in the 768px block, and the phone-only elements are `display: none` by default (`.mobile-more-button, .mobile-more-menu, .mobile-view-switch`).

- **Edit / Preview views.** `#mobile-view-switch`, a bottom bar in the footer's place, flips `body[data-mobile-view]` between `edit` and `preview` via `setMobileView()` in app.js. The sidebar becomes an absolutely positioned overlay that COVERS the preview in Edit view and is `visibility: hidden` in Preview view. **Neither view is ever `display: none`, and that is load-bearing**: `computeFitToWidthZoom` reads `.main-content`'s width, `exportPdf` html2canvas-captures the print pages (a `display: none` or `visibility: hidden` preview captures blank), and the tour's `prepare` hooks scroll inside the sidebar. `applyMobileViewInert()` marks the covered view `inert` (phones only; a `matchMedia` change listener clears it on resize to desktop). Every modal is a body-level sibling of both views, so neither inert nor the visibility toggle reaches them; keep new modals out of `.sidebar` and `.main-content` for the same reason. The zoom/undo bar is hidden in Edit view.
- **Starting view**: Edit (search is where a list begins), switched to Preview after the startup draft restore if the list has titles, unless the user already tapped a view (`_mobileViewChosenByUser`).
- **Title count badge** on the Preview button (`updateMobileViewCount()`, called from `renderBooklist`), so an add made from the Edit view visibly lands somewhere.
- **Header in one row**: logo, Generate PDF, and `#mobile-more-button`. Every other header control is hidden by `.header-actions > :not(#export-pdf-button):not(#mobile-more-button)` and reached through `#mobile-more-menu`, whose items are **proxies that `click()` the real, hidden buttons** (`MOBILE_MENU_CONTROLS` in app.js), so no handler is duplicated. The menu is rebuilt on every open, so labels like Show/Hide Folio track state and branded-only controls (sign-out, the admin link) appear only when present and not `[hidden]`. A new header button needs an entry there to be reachable on phones. The tool page's `.site-footer` is hidden on phones and its links are cloned into the same menu.
- **Content pages on phones** hide the footer too and carry its links in a header menu, `<details class="content-menu">`, whose summary and panel reuse `.mobile-more-button` / `.mobile-more-menu` / `.mobile-more-item` so both headers look alike. No script: the six content pages load none besides analytics, so it opens and closes natively and does not close on a tap elsewhere. **The links are a hand-kept second copy of `.site-footer-nav`** on each page (same order, same `aria-current`). `.content-menu:not([open]) > .mobile-more-menu { display: none }` is load-bearing: the shared menu rule positions the panel `fixed`, and a fixed child escapes `<details>`' own hiding in Chromium, so without it the menu shows while closed.
- **Folio**: never shown on phones; see the Folio section.
- **Tour on phones**: the same six sections and order, adapted where the phone genuinely differs. Three optional step fields, all read only when `isPhoneLayout()` in tour.js is true: `phoneText` (replaces `text`: "tap", no arrow-key tip, the More menu, the Edit/Preview bar), `phoneTarget` (replaces `target`; `null` means a centered panel with no spotlight, used for step 1 and the closing step, whose floating Folio phones never show) and `phoneSheet: true` (the step opens the tap-to-edit sheet on the first sample title via `BooklistApp.openBookEditSheetAt(0)`; every other phone step closes it, as does `exitTour`). The Your Booklist star / reorder / draft-or-description / delete steps use `phoneSheet` and spotlight the sheet's own buttons, since the per-title controls they describe on desktop are hidden on phones. `revealCurrentStep` calls `BooklistApp.showMobileViewFor(target)` so each step shows the view holding its target, and `resolveStepTarget()` also retargets a step aimed at a hidden header control to the More button. **Panel placement**: tour.css makes the panel full width at 768px and `positionPanel()` docks it to the top or bottom edge, whichever half the target is not in, clear of the header and the Edit/Preview bar. Near-full-screen targets (the whole preview, the cover style section) are necessarily partly under the panel. Desktop is untouched: a full desktop run never opens the sheet and keeps the 340px panel.
- **A tap on a title always opens the sheet, because the fields cannot take focus on phones.** `createListItemDetails` creates the title / author / description fields with `contentEditable` false at phone width, and `syncEntryEditability()` flips every field when the width crosses 768px (the same `matchMedia` change listener as the inert handling). An earlier version left them editable and cancelled `pointerdown` instead. Chromium honors that and iOS Safari does not: WebKit focused the field from the touch, and once the keyboard had come up every later tap edited in place, so the sheet opened once and never again. **Headless tests cannot catch this**, so do not bring back a cancel-the-event approach on the strength of a passing Playwright run. Discoverability: the toolbar hint swaps to phone wording (`#toolbar-hint-phone`, set from `updateMobileViewCount`: "Tap a title to edit, star, move, or delete it." once there are titles), entries get a tap highlight, and `pulseFirstEntryOnce()` rings the first title twice the first time Preview opens with titles (localStorage `booklister.editHintSeen`; skipped under reduced motion and in the tour). An iPhone in landscape is wider than 768px and gets the desktop layout, inline editing included.
- **Tap-to-edit sheet is the phone's only per-title control surface.** `openBookEditSheet` / `#book-edit-modal` (a tap on a title's text opens it; it predates this layout) carries, above the text fields, **Star for cover**, **Up / Down** with the position ("3 of 13"), **Draft description** (same gate as the desktop Magic button: `LIBRARY_CONFIG && !disableAutodrafter`) and **Delete**. The desktop controls beside each title (`.list-item-controls`) are `display: none` on phones, since at phone zoom they rendered a few pixels across. Every sheet button calls the function the desktop control calls, so undo groups, autosave, Folio reactions and cover regeneration match: Star goes through **`toggleBookStar(bookItem)`**, extracted from the star button's former inline closure and now shared by both (with `getStarLimitState(bookItem)` recomputing the collage limit on every call); Up / Down call `handleBookReorder(i, i ± 1)`, the same path the drag handle's arrow keys use; Draft commits typed edits through `saveBookEditSheet` first, then calls `handleMagicButtonClick(book, { shiftKey: false })`; Delete calls `handleDeleteBook` after closing WITHOUT saving (it swaps a new blank object into the slot, so a later Save would write to an orphan) and asks for a second tap first ("Tap again to delete", reverts after 4s), because on a phone it is a large button a thumb can hit in passing and undo sits in the collapsed zoom bar. Star and Move keep the sheet open and refresh it via `updateBookEditActions()`. The sheet focuses its first ENABLED action on open, not the title field, so the keyboard doesn't cover the buttons before the user chooses to type. `.book-edit-action[hidden]` restates `display: none` because the base `.btn` rule's `inline-flex` otherwise beats Draft's `hidden` attribute (the "Known CSS Pitfalls" trap, hit in testing).

## Collage Cover Count (12 / 16 / 20)

Supports three collage cover counts: 12 (standard), 16 (4×4), and 20 (extended). Selected via a radio group in the Front Cover settings section. These are the bifold's; the tri-fold offers 15 and 18 and has no extras grid. Each format keeps its own count, and its allowed values live in `CONFIG.FORMATS[f].coverCounts`.

### Cover Flow
- Covers 1-12: From starred books in the main booklist
- Covers 13-15: Auto-filled from starred books with covers (non-removable in extras grid; only visible in 16/20-count modes when the booklist has 13+ starred entries)
- Covers 16-20: Added via search modal or upload in the extras grid (removable, reorderable). 16-count mode shows 4 extras slots, 20-count shows 8

### Key Functions
- `getCollageCoverCount()` - The shown format's count, from `_coverCounts` (the radios only mirror it)
- `setCollageCoverCount(count, isRestoring)` - Applies a new count to the shown format: auto-stars titles up to a count above the default, unstars past the default, and triggers auto-regeneration (on the tri-fold an uploaded cover is left alone: `keepsUploadOnCountChange`). User-added extras are never trimmed
- `updateCoverCountControls()` - Shows the format's radio buttons (rebuilt when the format changes), hint, extras section and empty-box text, without firing change events
- `getMaxExtraCovers()` - Derived: returns `count - 12` (so 0 / 4 / 8), always 0 on the tri-fold
- `renderExtraCoversGrid()` - Renders `getMaxExtraCovers()` slots (from-list + added + empty). With 13+ starred titles it can have room for fewer added covers than `extraCollageCovers` holds, so never rebuild that array from the grid's elements alone: a drag goes through `BookUtils.reorderDrawnCovers(covers, drawnIds)`, which keeps the covers the grid does not show after the ones it does
- `searchExtraCovers()` / `openExtraCoverSearchModal()` - Modal search for additional covers
- `addExtraCover(coverData, preferredSlot)` / `removeExtraCover(index)` - Manage extra covers
- `loadImageAsDataUrl(url)` - Converts remote URLs to base64 so they persist in the IndexedDB draft

### Dynamic Grid Sizing
- Classic / Bookshelf: 12=3×4, 16=4×4, 20=4×5 (`CONFIG.FORMATS[f].classicGrids`; tri-fold 15=3×5, 18=3×6)
- Staggered (tri-fold: `BookUtils.planStaggered` picks the rows per list, usually 5 or 6): 12=4 rows, 16=5 rows, 20=5 rows (16 takes 5 so the rows read denser; `imageOffsetPerRow` uses floor, not ceil, so the five 16-count rows get distinct offsets)
- Masonry (tri-fold: `BookUtils.planMasonry` picks 3 or 4 columns per list): 12=5 cols, 16=6 cols, 20=6 cols
- Honeycomb / Jigsaw: no fixed grid per count. The cell size (Honeycomb) and row count (Jigsaw) are searched per list so every title gets one whole cell or piece; see Key Functional Area 4
- Tilted: 16-count has its own `getImageForCell` branches: vertical offset uses a 12-count-style column-group pattern (4-title groups, period-3 row offset), horizontal centre uses a doubled 6-row pattern adapted from 20-count, and horizontal non-centre shares the sequential pattern with 20-count plus a period-3 column offset. The final `% totalImages` wrap is a defensive safety net, not something any branch relies on. These patterns are the bifold's; the tri-fold's Tilted is dealt by one rule for any count, `BookUtils.planTilted` (`CONFIG.FORMATS[f].tiltedCoverShare`)
- **Every cover must load or nothing is drawn.** The grids size themselves from how many images arrived, so a partial set used to leave a hole (or drop a 12 to a smaller grid). `generateCoverCollage` now refuses when any cover fails, names the titles in the notification, and leaves the existing front cover in place
- Layout drawing functions still iterate `images[imageIndex++]` (Classic, Bookshelf) or use `step % imageCount` cycling (Masonry, Staggered) — the loops are count-agnostic; only the grid dimension ternaries change per count
- With no header, Classic and Bookshelf close up on the tri-fold (`classicNoHeaderAspect`); the bifold leaves the title bar's margins empty

### State Persistence
- `serializeState()` writes `ui.jigsawSeed` (the Jigsaw cut; `applyState` defaults a missing value to 1, so older saves get the default cut) and `ui.jigsawLines` (false means straight lines; missing means jigsaw-shaped)
- `serializeState()` writes `ui.honeycombBackdrop` (`'soft' | 'sharp' | 'color'`; `applyState` maps the older `'bar'` to `'color'` and falls back to `'soft'` for a missing or unknown value), `ui.honeycombFill` (`{match, color, gradient, color2, direction}`; missing means match the title bar) and `ui.honeycombCoverSizePct` (50 to 110; missing means 100). Tilted's `ui.tiltCoverSizePct` shares the 50 to 110 range
- `serializeState()` writes `ui.collageCoverCount: 12 | 16 | 20` (the bifold's) and `ui.collageCoverCountTrifold: 15 | 18`, both always, whatever format shows
- `applyState()` reads them through `BookUtils.readCoverCounts`: `ui.collageCoverCount` first, then the legacy boolean `ui.extendedCollageMode` (true → 20, false → 12); a missing or unknown value takes the format's default. Old `.booklist` files round-trip cleanly
- Stars are shared by both formats. A state carrying `ui.collageCoverCountTrifold` keeps every star it has, even past the count (the cover takes the first ones); older states are still cut to 12, or 15 at 16/20 (`BookUtils.getRestoredStarLimit`)

### UI Components
- `input[name="collage-cover-count"]` - radio group (3 on the bifold, 2 on the tri-fold) in the Front Cover settings section. CSS class `collage-cover-count-group` for the segmented-control styling
- `#extra-covers-section` - Section that holds the dynamic extras grid; shown only at the bifold's 16 and 20 (`BookUtils.countUsesExtraCovers`)
- `#extra-covers-max` - Span inside the extras hint that displays the current max (4 in 16-mode, 8 in 20-mode)
- `#extra-covers-used` - Span at the end of that hint, empty unless stars given on the tri-fold have taken added covers' places ("..., with 5 of your 8 added covers. Unstar titles to use the rest.")
- `#extra-covers-label` - Span in the extras header that shows "Additional Covers (Covers 13-N)" with N from the current mode
- Extra Cover Search Modal - Search form with results grid and "Add to Collage" buttons

## Folio (Cat Mascot)

Animated SVG cat companion with state-based animations and contextual quips.

- **Hidden by default, on purpose**: first-time visitors do NOT see Folio. The toggle reads `localStorage.getItem('folio-hidden') === 'false'`, so an absent key means hidden — he's opt-in via the show/hide toggle, and only visitors who explicitly turned him on get him on later loads. Don't "fix" this to default-shown; see the INTENTIONAL comment in `folio.js`'s `initToggle()`.
- **Never shown on phones** (the 768px phone layout): `initToggle()` keeps `.folio-hidden` there whatever `folio-hidden` says in localStorage, app.js skips its page-load greeting at that width, the tour skips its force-show, and the More menu has no Folio item. At phone width he covered the corner of whichever view was open, caught taps there, and his nowrap bubble started ~74px off the left edge. Keeping the hidden CLASS (not a CSS `display: none`) preserves "hidden = actually off" below. The stored preference is untouched, so the same browser at desktop width still honors it after a reload. The tour still narrates as Folio from its panel's avatar.
- **No first-paint flash**: the container ships WITH `.folio-hidden` in `index.html`, and `initToggle()` REMOVES it for opted-in visitors (it used to add it for everyone else, which flashed the cat between first paint and DOMContentLoaded). Keep that polarity if you touch either side. The tour's force-show/restore in `tour.js` operates on the same class and is unaffected.
- **Greeting rules**: the greeting plays in exactly two places — on page load when Folio is already toggled on (app.js gates its `page-load` / `draft-restored` celebrate on the same localStorage convention), and at the moment the user toggles him on (`initToggle`'s click handler fires the `'toggled-on'` greeting quip). No invisible greetings.
- **States**: idle, greeting, searching, excited, evaluating, sleeping, worried
- **Tail is procedural, not a CSS-rotated path**: folio.js rebuilds `#tail`'s outline and its three stripe paths every frame from a 13-point spine (`TAIL_REST`, fitted to the original drawing's centerline), each joint a damped spring chasing its parent. The CSS `#tail` state animations and reactions (idle sway, sleep droop to -70deg, startle, tail-swish) are **unchanged and still own the pose**: they rotate the whole group, and the springs feel that rotation, so the tip lags and overshoots. On top of that, a base-to-tip travelling wave sized per state (`TAIL_MOODS`), random tip flicks while idle/evaluating/sleeping, and short reaction moods via `tailReact()` (flatten → lashing, satisfied → contented curl, startle → the cartoon startle below). **Each mood is a pose, not just a speed** (`TAIL_MOODS`: `lean`, `bend`, `curl`, `sweep`, `quiver`, `puff`, `bristle`, `twitch`, `stiff`), because a cat says most of what it means with where the tail is: happy moods (excited, greeting, petted) stand tall and straight with a hooked tip and a small base quiver; worried drops low to his side; searching is lower and still with a twitching tip; the annoyed lash is a wide, low thrash, clearly bigger than anything happy. An earlier set varied only the sway around one upright pose, so excited and greeting wagged side to side like a dog, which in a cat reads as irritation, and looked much like the lash. The CSS `excitedTail` / `greetTail` keyframes are deliberately just a 1.5deg bob for the same reason; don't restore a sideways wag there. **The startle** (`TAIL_MOODS.startle`, held for `TAIL_STARTLE_MS`) shoots the tail straight up, rigid and bristled (about 1.65x the width, less than the first 1.9x because the fur locks add their own silhouette) and trembling, then relaxes back. **The bristle is curved fur locks, not teeth** (`bristledTailPath`): a first version drew a uniform zigzag that read as a serrated knife edge with a smooth cap stuck on top. Each lock is two quadratics, a full convex back on the side nearer the base and a short concave return, with its point swept toward the tail's tip, so the fur reads as lying the way raised fur lies. The left side, the rounded cap and the right side are each resampled by their own arc length (10 / 4 / 10 locks), so locks neither bunch on the inside of a bend nor stretch on the outside, and the counts are fixed so none pops in or out as the tail moves. Heights carry a fixed per-lock irregularity (a hash of the index, so no flicker), a slight ruffle, and fade to nothing over the first 2.5 segments where the tail meets the body. Lock height goes with `bristle` SQUARED: on the linear fade the settling fur spent most of a second as low wide bumps that looked lumpy, not calm. At zero height the locks lie flat along the outline, which is why the switch back to the smooth path (`TAIL_BRISTLE_MIN`) is invisible. It blends in with `TAIL_SNAP_TAU` instead of the usual `TAIL_BLEND_TAU`, and `stiff: 8` makes the springs stiff and critically damped for its duration: at normal stiffness the follow-through whipped the tip sideways and took half a second to settle, so it rose rather than snapped. There is no CSS `#tail` rule for `react-startle` any more, so it plays from any pose; waking from the sleep droop, the base `#tail` transition snaps the group up. Startle plays on waking, on a search that loses the connection, on a collage that fails to draw, and on a failed PDF export (`pdf-failed`), each followed by the worried state. `TAIL_MAX_LAG` caps how far a joint trails its target; without it a sharp swish kinked the outline and could fold the hook over itself. The rAF loop runs only while he is visible, the tab is foregrounded and reduced motion is off (a MutationObserver on the container's class restarts it, which covers the tour's direct class removal); otherwise the procedural rest pose is drawn once. The static paths in index.html are the no-JS fallback. To see the motion in a headless run, sample the path's `d` plus the group's computed transform over time and overlay them (onion skin); single screenshots hide whether it is fluid.
- **The drawing is a placeholder, not the goal.** The owner's vision: **a simple but elegant cartoon cat that moves like a cat and is a good work buddy.** The current drawing (the original, plus upright rounded-tip ears borrowed from a later redesign) is kept because nothing better has been found yet, not because it meets that bar. In September 2026 six redesigns were tried and rolled back: a detailed redraw (irises, whiskers, gradient fur) that read as unsettling; a shrunken head on a pear body, triangular; a round body wider than the head, bottom-heavy; a slim body narrower than the head; a from-scratch three-quarter cartoon cat; and a head-on version of it with thinner body and various leg slopes. The ears were the one part kept. Afterwards the original body was narrowed to 86% of its width about x=250 (body, stripes, bib and back paws, so the back paws sit closer to the front paws), and the tail moved 16px right to stay rooted inside the narrower side: the static tail paths, `TAIL_REST` in folio.js (base now (153,416)) and the `#tail` transform-origin in folio.css (146px 420px) move together, or the tail's root shows outside the body. **Lessons, so the next attempt does not repeat them.** (1) The brief holds a real tension: cuteness wants a big round head and a short body, elegance wants long lines (back, neck, tail). Every rejected version was an unnamed compromise between the two; name the trade-off with the owner before drawing. (2) Nudging SVG coordinates and screenshotting refines details on a silhouette nobody chose. Choose the silhouette first: several very different flat, faceless shapes on one page at real on-screen size, the owner picks one, and only then does detail go on. (3) Motion was the one thing that landed without reservation (the procedural tail). Moving like a cat is timing and weight, not drawing, and the current rig can do more of it: ear swivels toward events, weight shifts before moves, slow blinks with the head, settling into a loaf, grooming after a pet. Being a work buddy is behavioral too: settling near the user and keeping company rather than performing. (4) If the look matters enough, an illustrator may get there faster than coordinate edits. Ask before starting another redesign. **Every animation targets only the named groups** (`#head-group`, `.ear-left-anim` / `.ear-right-anim`, `#eyes`, `#nose`, `#mouth`, `#glasses`, `#body`, `#front-legs`, `#tail`) and their transform origins, so if the owner does ask for shape changes, shapes inside them can change freely as long as those ids and origins stay put. (A regex over `d="..."` attributes once also matched `id="tail"` and renamed the group to `t a i l`, silently killing every tail animation; match `\bd="` when rewriting paths, or replace whole blocks.)
- **Only the cat takes the pointer**: `#folio-scene` and the SVG are `pointer-events: none`, and just the cat's groups (`#tail`, `#body`, `#back-feet`, `#front-legs`, `#head-group`) opt back in with `visiblePainted`. The scene is a 760x459 rectangle the cat fills well under half of, and a scene-wide hit area made the empty air above the shelves an invisible Folio button over the controls behind it (the branding uploader, among others). Clicks bubble to `#folio` as before. Petting is tracked on `document` instead, gated on the pointer having been over the cat within `PET_OFF_CAT_MS` (450ms): a real rub swings past his outline at each end, which is where the stroke-counting reversal happens, and an SVG-only listener lost those reversals and reset on every overshoot. Shelf and books are pass-through scenery. A new part of the cat drawn outside those five groups needs adding to that rule or it will not be clickable.
- **Speech bubble**: anchored by its bottom edge (multi-line quips grow upward), wraps at `min(250px, 70vw)` with `text-wrap: balance`, and scales from its pointer. Words fade in one at a time (`renderBubbleText`, 55ms stagger capped at 900ms; the whole sentence is in the DOM at once so `role="status"` announces it once), and the hold clock starts after the last word lands. A line replacing a visible one squashes in place (`.swap`) instead of collapsing and re-popping. The 250ms cleanup after the shrink animation is tracked as `bubbleHideTimer` and cancelled by `showBubbleNow` / `silenceBubble`; untracked, a line shown during a shrink was wiped a fraction of a second after it appeared. `*stage directions*` render muted via `.speech-action`. While a spoken line arrives, `#folio-scene.talking` flaps `#mouth-open` (an ellipse inside `#mouth`); the class lives on the scene, not the SVG, because `setState` rewrites the SVG's class list. No talking for pure stage directions, while sleeping, or during the tour (tour.css hides the bubble there, so the mouth would move with no words). **Sizing and placement live in `fitBubble()`**, run on every line and again on the sidebar's slide, a resize and a webfont load: (1) two-line bubbles are shrink-wrapped to the widest line, measured from the word spans (`text-wrap: balance` evens the lines but the box kept its full width, leaving 40-80px of empty space), and the fit repeats on `document.fonts` `loadingdone` because the greeting can arrive before Caveat does; (2) the bubble is shifted sideways just enough to stay on screen and clear of the sidebar (with the sidebar collapsed the scene sits at x=0 and a centred bubble ran up to 53px off the left edge), via `--bub-dx`, while `--bub-tail` moves the pointer and the pop's origin back over his head. **Every bubble transform, including the reduced-motion ones, must include `var(--bub-dx)`**, or the shift is lost mid-animation. The bubble sits at `bottom: 95%` of the scene, a share rather than a fixed offset, because the scene scales and a fixed 10px sat on his ear tips at small sizes. A swap whose width changes by more than 40% pops in fresh instead of squashing. The edge is a two-layer `filter: drop-shadow`, not `box-shadow`, so the pointer is outlined too (the white bubble sits over white panels). When a line finishes and nothing follows, the cleanup also empties the text, so screen readers can't find a stale line in the invisible bubble.
- **Micro-reactions**: nod, perk, wince, watch (eye tracking), yawn, startle, satisfied, squish (tactile press-down on clicks 1-3 of the escalation ladder; re-triggering force-restarts it via a style flush — the sanctioned exception to the same-frame no-restart rule — so EVERY click visibly presses him down; nod remains the reaction for app-event triggers like star toggles), flatten (exhausted 2s sag on the click-spam tier — re-triggering deliberately does NOT restart it, so sustained spam reads as him staying slumped; each spam click instead pops a 💢 grump mark, the pestered-tier counterpart to the petting hearts, so every click still visibly lands), plus three idle fidgets (stretch, ear-flick, tail-swish). Every reaction survives `setState`: it rewrites the SVG's class list, so it re-adds `react-<activeReaction>`; before that, `celebrate()`'s state change 300ms in cut every nod and perk short. **A tail-only reaction (`TAIL_ONLY_REACTIONS`, today just `tail-swish`) played over a running body reaction layers on top instead of replacing it**, on its own `layerTimer`: replacing it stripped the body reaction's class in one frame, so a rub during the flatten slump (the rebuff's swish) snapped his head and body from slumped to sitting. **Every other handoff is blended** (`capturePose` / `blendFromPose` in folio.js): before a swap, each animated part's transform is recorded, and the new reaction's opening move (its 0% keyframe to its first pose, e.g. squish's press at 18%) is replaced by a Web Animations move from the recorded pose to that same first pose over the same time, after which the CSS animation carries on. So squish glides into flatten, and the rub and fourth-click handoffs no longer jump. **The one exception is a squish restarting a squish, which keeps its snap on purpose**: blended, rapid clicks held him pressed, and the owner wants every rapid click to pop him up and press him down again, like a fidget toy. Don't blend it. An additive offset was tried first and stacked clicks to 51 units, deeper than either reaction goes; don't bring it back. Off under reduced motion, while hidden, and where `animate` / `getAnimations` are missing (the old snap).
- **Idle fidgets**: every 14-32s of idle, a randomized scheduler plays one fidget from a shuffle bag so the idle loop doesn't read as a loop. Gated on: visible, idle state, unguarded, no reaction in flight, not eye-tracking a drag, tab foregrounded, and no `prefers-reduced-motion`.
- **TODO, revisit: a paw-licking groom fidget.** Built and rolled back in September 2026 (six commits on `claude/brave-ptolemy-tdtooj`, reverted as one block; `git log` for "Folio groom" has the full code). The owner wants to come back to it. What it did: he shifts his weight, lifts his right front paw to his mouth, shuts his eyes and licks it in two bursts of three while a tongue flicks out of an open mouth, then sets the paw down. What was learned, so the next attempt starts ahead: (1) Rotating the whole resting leg about its top reads as a gate arm, and swapping paw drawings mid-swing pops. (2) The version that got furthest drew the arm in JS every frame inside the tail's rAF loop: a shoulder-elbow-wrist spine stroked twice (dark at width+8, orange at width, round joins), which gives a clean round elbow at any bend with no seams; the raised elbow folded in under the shoulder so the upper arm hid inside the forearm (an elbow out at his side read as a U-shaped pipe); the paw was one outline morphing from the standing mitten into a raised bean wider than the wrist (a paw narrower than the arm reads as a fingernail); the wrist target was read from `#head-group`'s live transform so the tongue met the paw during head bobs. (3) A stroke cannot taper, so the drawn leg stayed on screen at rest and handed over once the paw moved. (4) Still unsolved when it was paused: early in the lift the forearm folds toward the viewer and the paw sits in a little cup of arm, and the whole thing never quite read as a cat rather than a well-rigged puppet. That last point is the one to start from, per lesson (3) of the drawing note above: timing and weight before geometry.
- **Quip system**: Triggered quips for specific events (e.g., 'book-added', 'pdf-exported') + ambient shuffle-bag pool (prevents repeats). Bubble precedence follows a **physical-vs-standard grammar** (the `bubblePhysical` flag in folio.js). PHYSICAL lines — purr/pet-interrupt/mollified from petting, poke-interrupt/annoyed/pestered from clicking — interrupt STANDARD lines (ambient/context/triggered/greeting) instantly via `interruptBubble()`. Physical lines never stomp each other mid-read: a new tier line waits in the one-shot follow-up slot (`queueTierLine`) and shows after the current hold completes (each click's draw overwrites the slot, so escalation upgrades the waiting line). A deferred standard quip that comes due while a physical line is fresh is dropped, not shown, and so is one that comes due after he was hidden (the tour's exit re-hides him). **Pacing**: a line can't be replaced until it has had `bubbleMinVisibleMs`, which scales with length (1.5s floor, 3s cap; a flat 1.5s cut 56-character lines off unread), and a line in its 250ms shrink still counts as up, so it can't wipe a queued follow-up. **Repeats**: `setState` passes a `state:event` key, and the same event firing again while its line is fully up is skipped (three Quick Add batches used to chain three lines about the same act). A lone click's quip waits `SINGLE_CLICK_QUIP_DELAY_MS` (260ms) so the first click of a double-click doesn't flash a line into the live region before the annoyed line; the squish stays instant. The wake sequence says "I'm awake!" only into silence: if whatever woke him has already spoken, the lines would otherwise play in reverse. A lone click on a fresh (<2.2s) standard line breaks him off mid-sentence with a poke-acknowledgment line (`clickInterruptQuips`); on a stale one it just shows the next quip. Clicks and pets both END any active guard window — the guard blocks cascading app hooks, not the user's hand.
- **Context awareness**: `app.js` `init()` registers a provider via `window.folio.setContextProvider(fn)` returning live facts (`bookCount`, `maxBooks` — the *dynamic* max, 13-15 on the bifold and 18-20 on the tri-fold, depending on QR/branding toggles — `starredCovers`, `requiredCovers`, `listName`). folio.js pulls through this single function and never touches app internals (same one-way-window spirit as the Firebase layer's `window.*` globals). Context quips fire on the single-click path (~60% when a rule matches, else ambient pool); rules live in `contextQuips` in folio.js. Within `INTERACTION_QUIET_MS` (6s) of a pet or annoyed-tier click, a lone click stays squish-only — no context/ambient quip — so shelf musings can't stomp a purr mid-read or land as a non-sequitur right after a spam burst (lone clicks don't extend the window, keeping the solicit-a-comment affordance). The **collage-ready milestone** (star that crosses the required-covers threshold) is detected in app.js's star-toggle handler (before/after `hasEnoughCoversForCollage` check) and fires a `collage-ready` celebrate instead of the plain nod. The `collage-generated` line plays **only on a Create Cover press** (`generateCoverCollage({ announce: true })`); every other caller is an automatic rebuild, and praising those repeated one line six times in twenty seconds. Other events are worded to the app state: `covers-needed` (not enough stars) vs `cover-images-needed` (stars without images), `collage-failed` (a drawing error, formerly voiced as a network problem), a one-row paste fires `book-added` rather than the "stack" lines, and `celebrateIfSlotsFull()` in app.js gives search-add and both Quick Add paths the same `slots-full` beat. "Clear content, keep styles" gets a perk plus the idle `content-cleared` pool. The sleeping dream lines rotate on the `inactivity` event (the old ambient pool was unreachable, since clicking a sleeping cat wakes him).
- **Memory**: light localStorage persistence, keys `folio-visits`, `folio-last-visit`, `folio-first-book-seen` (same naming convention as `folio-hidden`). Visit count + gap drive returning-visitor and time-of-day greeting overrides on `page-load` / `draft-restored`; first-ever `book-added` gets a one-time milestone line (only when the list truly has one title — a veteran toggling Folio on mid-list burns the flag silently). Memory only ticks while Folio is visible: an invisible cat doesn't collect memories.
- **Petting**: rub the pointer back and forth over the cat (3 completed strokes ≥15px within 2s, 8s cooldown) → satisfied slow-blink + floating hearts + purr quip. Stroke extent accumulates per direction so slow gentle rubs register. Pointer events + `touch-action: pan-y` on the SVG make finger-rubs work on touch without breaking vertical page scroll. Suppressed while drag-watching or mid-wake; a rub during a guard window instead ENDS the guard early — the guard blocks cascading app hooks, not the user's hand (pet-during-entrance-greeting was the classic dead spot before this). Sustained rubbing between purr quips stays alive via `continuePet()`: a throttled heart per completed stroke plus the satisfied squint refreshed, with a fresh quip only after the 8s cooldown. A rub that lands while he's mid-sentence interrupts the bubble **immediately** via `interruptBubble()` (bypassing the MIN_VISIBLE_MS pacing queue — a deliberate physical act outranks queued async quips; clicks share this treatment per the quip-system grammar above) and swaps in a line from the interrupted-thought pool ("—oh. Oh, that's the spot."). He never resumes the interrupted line; that's intentional — losing the train of thought is the joke, and several lines lampshade it. Don't add resume logic. **Anger overcomes petting — forgiveness is earned in two stages**: while the pestered grudge is hot (`PESTERED_MEMORY_MS`, 6s, re-armed by every spam click), the FIRST rub is rebuffed — his angry line stands un-interrupted, he answers with a dismissive tail-swish + grump mark (no hearts, no squint), and a rebuff line ("A rub doesn't undo all that clicking." / "I'm still mad. ...keep going, though.") answers the hand once his current line has had its minimum time (`showRebuffLine`), taking the place of any grievance still in the follow-up slot. **The sulk clock starts when the rebuff is on screen, and a started rebuff keeps the grudge alive until forgiveness** (`angerIsHot`): timed from the rub, the rebuff waited out a full hold while the sulk and the 6s grudge expired, so it arrived after forgiveness or never. Rubbing on through the sulk (`REBUFF_HOLD_MS`, 2.5s; attempts mid-sulk get cold-shoulder grump marks) earns the grudging-forgiveness pool ("...fine. You're forgiven."), which clears the grudge, may cut off an angry line mid-read (the emotional turn justifies the one stomp), and drops any queued grumpy follow-up. Outside a grudge, pet joy is instant (squint + hearts) but the purr LINE follows the bubble grammar: it queues behind his own fresh physical line (e.g. a mild annoyed line), breaks off standard lines with the interrupted-thought pool, and purrs plainly into silence.
- **Guard system**: `folio.guard(duration)` suppresses setState/react to prevent cascade during state restoration
- **Hidden = actually off**: while `.folio-hidden` is set, bubbles are suppressed in JS (no ghost `aria-live` announcements), the inactivity/sleep clock doesn't run, fidgets skip, and CSS pauses all SVG animations + flips `visibility: hidden` after the fade (drops the scene from the a11y tree and stops paint work). Toggling him off also calls `silenceBubble()` + `clearReaction()`, dropping the live line, its text, every queued line (pacing defer + follow-up slot) and any in-flight reaction — so summoning him back never resurrects a sentence or a half-played squish from the previous session.
- **Accessibility**: the speech bubble is `role="status"` / `aria-live="polite"`; bubble hold time scales with text length (3.2s floor, 6.5s cap). `prefers-reduced-motion` freezes every SVG animation and the hearts via the CSS block appended at the end of folio.css. **Its selector repeats the cat's id (`#folio-container #folio#folio *`, specificity (3,0,0))** because the reaction rules are `!important` at (2,1,0); the earlier two-id version lost to all of them, so squish, flatten and the slow blink kept playing under reduced motion. Check a reaction, not the idle state, when testing it (`getComputedStyle(part).animationName` with a `react-` class on). The drag eye-tracking (`watch`) is skipped in JS under reduced motion, since it moves the head with an `!important` transform the animation freeze can't reach; the bubble still appears/disappears, just without the pop/shrink motion.
- **API**: `window.folio.setState()`, `.react()`, `.celebrate()`, `.showBubble()`, `.clickFolio()`, `.guard()`, `.setContextProvider()`

## Tour System

Guided tour with 6 sections: Getting Started, Search & Add Books, Your Booklist, Front Cover, Customize & Style, Export & Finish. (Step counts drift as steps are added, so don't cache a total here.)

**Conditional steps come in matched pairs.** A step may carry a `condition()`; `showCurrentStep()` skips it when that returns false. The "Your Booklist" section uses this for a mutually exclusive pair occupying one slot, both gated on the `drafterEnabled()` helper at the top of `tour.js`: the **Magic button** step when the AI drafter is available, and a **write-the-description-yourself** step (spotlighting `.description-field`, mentioning that pasted text is stripped to plain text) when it isn't. The pair keeps the section the same length everywhere instead of the public tool coming up a step short. If you add another conditional step, prefer a pair over a bare skip, and keep the alternatives exhaustive.

**The tour runs in the format on screen** (`enterTourMode` keeps it; the switch is off until the tour ends). Step texts must be true of both formats: `{covers}`, `{coverCounts}`, `{bifoldTitles}` and `{trifoldTitles}` are filled from `CONFIG.FORMATS` (`fillNumbers`), `trifoldText` replaces the text in a tri-fold (on phones too, so not on a step with a `phoneText`), and `trifoldNote` adds a sentence there. The step about the Format switch shows only where the switch does; it is a bare skip, not a pair, because without the switch there is nothing to say.

**Step counting is condition-aware.** `currentStepIndex` indexes the raw `steps` array, but every user-facing count goes through `isStepVisible` / `visibleStepCount` / `visibleStepOffset`. Counting the raw array both overstates the total and leaves a hole in the numbering (the public tool used to read "3 / 7" and jump straight to "5 / 7"). These helpers feed the panel's step counter, the section-picker card counts, and the full-tour total. Anything that *walks or seeks* steps still uses raw indices.

**A conditional step must not be first or last in its section.** The skip logic moves one index in the direction of travel and gives up if that leaves the section, so a hidden step at either edge would strand the panel on stale content instead of advancing the section or finishing the tour. All conditional steps today sit mid-section; putting one at an edge means teaching the skip path to hand off to `nextStep()` / `prevStep()` first.

- Section picker modal at start, or launch specific section
- Spotlight overlay highlighting target elements
- Folio narrates each step with contextual animation states
- `prepare()` hooks auto-open tabs, scroll, and click buttons for demos
- Demo search auto-runs a Discworld search
- **Tour state isolation**: `BooklistApp.enterTourMode()` (async) saves the user's full state (books, settings, undo history) to IndexedDB under the `'tour-backup'` key, then resets to blank. `exitTourMode()` (async) restores everything. Crash recovery via `recoverTourBackupIfPresent()` on startup.
- **Progressive sample list**: The tour loads a sample Terry Pratchett booklist (`TOUR_SAMPLE_STATE` embedded in tour.js, ~12 KB, no base64 images; in a tri-fold `tourSampleState()` adds the 5 titles of `TOUR_TRIFOLD_BOOKS`, for 18 with 15 starred, and draws a plain stand-in cover for any without an Open Library cover ID) and builds it up section by section — books at section 3, collage at section 4, QR/styling at section 5.
- **Undo/autosave suppressed**: `_tourActive` flag makes `pushUndo()` and `debouncedSave()` no-ops during the tour so tour actions don't pollute user state.
- **API**: `window.tour.open()` (opens section picker modal)

## Firebase Integration (branded library instances)

The public tool at `booklister.org` has no accounts, no sign-in, no Firebase code. This is a hard invariant: the tool works exactly as it did before Firebase was added, and nothing from the Firebase layer touches the public user's experience.

On branded library subdomains (`sonoma.booklister.org`, etc.) and on localhost with a `?library=<id>` override, the Firebase layer activates. **Unknown hostnames fail closed**: any host that isn't in `PUBLIC_HOSTS` and isn't a `*.pages.dev` preview (a LAN IP, a fork's mirror domain) is treated as a branded instance — Firebase loads and the tool sits behind the login flow with a library ID derived from the first hostname label, rather than silently serving the public tool. This is intentional; to test the public tool, use localhost or a preview deploy. The flow:

1. Inline head script adds `.awaiting-library-config` to `<html>` synchronously, hiding the body via `visibility: hidden`. This prevents a flash of the unbranded tool before the library config loads.
2. `firebase-init.js` runs as a deferred module. If the hostname is in `PUBLIC_HOSTS`, returns immediately with null exports. Otherwise dynamically imports Firebase App/Auth/Firestore from `gstatic.com`, initializes them, and sets `window.firebaseAuth` / `window.firebaseDb`.
3. `auth.js` attaches listeners for `'library-config-needs-auth'`, `'library-config-ready'`, and `'library-config-failed'` synchronously at the top of its module. Also wires the sign-out button in the header.
4. `library-config.js` derives the `libraryId` from the hostname subdomain (or `?library=` param), tries `libraries-public/<id>` first. If that doc exists it's a public branded instance: dispatches `'library-config-ready'` with the config and the tool unlocks. If that doc doesn't exist (the read succeeds with `exists() === false`) — or the read throws `permission-denied` — it's treated as a gated instance: sets `LIBRARY_REQUIRES_AUTH = true`, subscribes to `onAuthStateChanged`, and either dispatches `'library-config-needs-auth'` (no persisted session) or reads `libraries/<id>` immediately (session exists). Any OTHER throw from the `libraries-public` read (`unavailable`, network failure) dispatches `'library-config-failed'` instead — a public branded instance hitting a transport blip must show an error, not a login modal no credentials can satisfy.
5. `auth.js` responds to `'library-config-needs-auth'` by revealing the `#auth-modal`. On successful sign-in, `library-config.js`'s `onAuthStateChanged` handler reads `libraries/<id>` and dispatches `'library-config-ready'`.
6. `app.js`'s `applyLibraryConfig()` hook (registered at IIFE top level) picks up `'library-config-ready'` and applies the config: document title, header credit, branding image. Removes the `.awaiting-library-config` class to reveal the tool.

If any step fails (permission denied, missing doc, network error), `library-config.js` dispatches `'library-config-failed'`. `auth.js` catches it, re-opens the modal with a contextual error message (mapping `permission-denied` → "Signed in, but this account is not authorized for this library"), and the tool stays hidden so the user can't interact with an unconfigured state.

**Login modal is non-dismissable in library-admin mode**: on `admin.booklister.org`, a signed-in library admin sees their restricted view as a modal that can't be closed via Escape or click-outside. The only way out is the sign-out button in the header, which is rendered at `z-index: 1100` (above the modal overlay at 1000) specifically so it's always reachable.

## Admin Console (`admin.booklister.org`)

A separate app at `/admin/` in the same repo, served at `admin.booklister.org` via a GitHub Pages custom domain + DNS CNAME. Not accessible from the main tool; not linked from the public site. Super-admin workflow.

**Access model:**
- **Super-admin**: user with a doc at `admins/<uid>`. Signs in with Google. Full CRUD on libraries and memberships, can see all libraries.
- **Library admin**: user whose `memberships/<uid>` doc has `role: "admin"`. Signs in with email + password (their existing library credentials). Restricted view showing ONLY their library's staff list.
- **Everyone else**: Access-denied screen.

**Initial super-admin bootstrap is manual**: go to Firebase console, create an `admins` collection, add a doc with the super-admin's Firebase Auth UID as the doc ID. This is the ONLY manual Firestore write in the whole system; everything else happens through the admin UI.

**Key admin features:**
- Libraries CRUD: list (with "no library admins" warning badge on gated libraries that currently have zero library admins), create, edit (library ID is immutable after creation; type is changed via the dedicated Convert button, not the disabled radios), delete. **Delete cascades**: the library doc AND every memberships doc with that libraryId are removed in writeBatch chunks (the delete modal shows the membership count). Without the cascade, orphaned memberships kept rule-level power under the dead ID and recreating the same library ID instantly restored all old staff access. Firebase Auth accounts are not deleted (client SDK limitation), but without a membership they have no access.
- Convert library type (super-admin only): a "Convert to public/gated" button in the library edit modal moves the doc between `libraries-public` and `libraries` atomically via a Firestore `writeBatch`. Memberships are kept intact (dormant on public, active on gated) so a public→gated→public round trip doesn't lose the staff list. Library admins don't see the convert button, and the Firestore rules already restrict writes to both collections to super-admins regardless.
- Memberships management per library: list staff with email + UID + role badge, invite new staff by email (creates Firebase Auth user via a secondary Firebase app instance so the admin's session isn't disrupted, then sends a password reset email as the invite), remove staff, promote to library admin, demote to staff
- Move staff to another library (super-admin only): "Move" button on each staff row updates `memberships/<uid>` in place — sets `libraryId` to the chosen target library and forces `role: 'staff'`. Sidesteps the email-already-in-use trap that would block a remove + re-invite workflow (removing a membership doesn't delete the Firebase Auth account, so the email is still held). Demoting on move is intentional: super-admin can re-promote in the new library if needed.
- Staff rows run on **two lines**: the email (full row width, breaking inside an address only when it truly cannot fit) with its role badges on top, then the UID and the action buttons (`.admin-membership-bottom`). With up to four super-admin buttons (Promote/Demote, Limit, Move, Remove) on one line, a long email was squeezed into a sliver and broken mid-word. The UID gives way to the buttons with an ellipsis (full UID in its `title`); a legacy row without an email keeps its UID on top as the name.
- Sign-in error (`#admin-signin-error`): its one line is held open while empty (`visibility`, not `display`), as plain red text instead of the boxed `.admin-error`, so a failed sign-in no longer grows the card ~60px and pushes the page past the window. Its rule is scoped through ids because `.admin-section p` outranked the class: that is also why the old box sat flush against the button, carried a 16px gap underneath and showed body-black text.
- Long staff list UX: the staff list shows counts in the heading (`Staff with access (2 admins, 47 staff)`), a `Library admins` / `Staff` group separator between the two role groups, and a client-side filter input that appears once the list grows past `MEMBERSHIPS_FILTER_THRESHOLD` (6 rows). Filter matches against email + UID, case-insensitive, and a "Showing X of Y" status updates as you type. Group separators auto-hide when their group has no visible rows after filtering. The "Send invite" form is `position: sticky; bottom: 0` inside the modal scroll area so the primary action is always one click away even at the bottom of a long list. Add/remove/move/promote actions preserve `scrollTop` and the active filter value across the re-render so the user keeps their place. `closeLibraryModal()` clears the list + filter so reopening the modal for a different library starts fresh.
- Type-to-confirm on destructive actions (applies to both super-admins and library admins): both the **Delete library** and **Remove staff** flows require the user to retype an identifier before the danger button enables. Delete library asks for the library ID; Remove staff asks for the email (or UID for legacy memberships missing the email field). Match is case-insensitive (the point is to catch wrong-row clicks, not police capitalization). Defense in depth: `handleDeleteConfirm` and `handleRemoveStaffConfirm` re-check the typed value before issuing the Firestore write. The Remove staff modal also shows a "left with no library admins" warning (toggled in `openRemoveStaffModal` via the `admin-remove-staff-last-admin` element) when the row being removed is the library's only admin, matching the soft last-admin guard on Demote and Move. Less destructive actions are reversible transformations, not deletions, so they use lighter gates instead of type-to-confirm: **Demote** and **Move** each fire a native `confirm()` (Demote on click in `demoteToStaff`; Move on the modal's confirm button in `handleMoveStaffConfirm`, after a target is picked), and the message escalates with a "left with no library admins" warning when the action would drop the library to zero admins. **Convert** keeps its own modal with an inline warning. (Zero-admin libraries are allowed, not blocked — that state only raises the soft "no library admins" badge in the libraries table, so the last-admin warning baked into the Demote, Move, and Remove staff confirms is the main guard against orphaning a library by accident.)
- Library-admin restricted mode: when a library admin signs in, `body.admin-mode-library` is set and CSS hides the library config form, the close button, the footer save/cancel buttons, and the libraries table. Only the memberships section remains.

**Invite flow (how new staff accounts are created)**: `handleAddMembership` in `admin/admin.js` does three things in sequence:
1. `createAuthUserViaSecondaryApp(email, randomPassword)` — initializes a secondary Firebase App instance, creates the user there, signs out of the secondary instance, and deletes the secondary app. The primary admin's session is untouched.
2. `setDoc(memberships/<new-uid>, { libraryId, role: 'staff', email })` — the email is cached here as a display label because the client SDK can't look up other users' emails by UID.
3. `sendPasswordResetEmail(auth, email)` — the invite email. The new user clicks the link, sets their own password, and can sign in at the library's URL. The admin never knows or communicates any password.

Partial failures are handled individually: if step 1 succeeds but step 2 fails, the orphan UID is reported to the admin so they can clean it up via the Firebase Auth console. If step 3 fails, the user + membership are in place and the admin tells the user to click "Forgot password?" on the library sign-in modal.

**What the admin console cannot do (session-1 constraint limits)**:
- Cannot delete Firebase Auth users (client SDK limitation; requires Admin SDK which requires Cloud Functions)
- Cannot change another user's email or password directly
- Cannot look up a user's UID by email
- Cannot embed Firebase Storage, Cloud Functions, or any Firebase service beyond Auth and Firestore

These limitations are documented in the privacy policy as "manual processes" where relevant.

## Firestore Data Model

Four collections, all at the root level. Schema is intentionally narrow.

### `admins/{uid}`
Marker doc per super-admin. Document ID is the user's Firebase Auth UID. The doc can be empty (no fields required). Existence of the doc grants full read/write to all collections via the `isAdmin()` helper in `firestore.rules`. Created manually in the Firebase console during initial bootstrap; no client writes allowed by the rules.

### `libraries-public/{libraryId}`
Public branded library configs (like `sanrafael`). Readable by anyone without auth. Writable only by super-admins. Loaded by `library-config.js` as the first try on any branded instance; if found, the instance is "public branded" and no login is required.

Document shape (current; intentionally minimal):
```
{
  displayName: "San Rafael Public Library",
  brandingImagePath: "assets/img/libraries/sanrafael/logo.png",
  autoDraftDescriptionsDefault: true,  // optional; defaults to true if missing
  disableAutodrafter: false,           // optional; defaults to false if missing
  requireSourceText: false,            // optional; defaults to false if missing
  drafterDailyLimit: 500,              // optional, gated only; drafts/day for the library
  drafterDailyLimitPerPerson: 100      // optional, gated only; default drafts/day per person
}
```

**A tri-fold logo is not a field.** `findTrifoldLogo` in `library-config.js` asks the site whether `logo-trifold.png` sits beside `logo.png` (a HEAD request, 3 seconds at most) and puts its path on the config as `brandingImagePathTrifold`, which `app.js` reads. Committing the file (1900 x 900 px) is all it takes; without it the tri-fold shows the bifold logo, fitted.

**`drafterDailyLimit` / `drafterDailyLimitPerPerson`** are read and enforced by the description drafter's Apps Script. The tool only shows the per-person one (Quick Add's line on what a drafting run uses; `CONFIG.DRAFTER_DAILY_LIMIT` without it). Missing means the script's defaults. Set from the admin library form (shown only for gated libraries with the drafter on); because that form saves with `setDoc` (whole-doc replace), a limit not in the form would be erased on the next save, which is why both live there.

**`autoDraftDescriptionsDefault`** controls the starting state of the Search-tab "Auto-draft descriptions on add" toggle for this library's staff. When `true` (or missing, for backward compatibility with libraries that predate the setting), the tool auto-drafts a description each time a book is added from search. When `false`, book-add leaves the blank description placeholder and staff write their own. Individual staff can still flip the toggle in their own browser (preference is stored in localStorage under `booklister.autoDraftDescriptions`); this field is just the per-library default they see on first use, before they've touched the toggle themselves. The wand button on individual books is unaffected by this setting.

**`disableAutodrafter`** turns the AI drafter off entirely for this library: the Magic button isn't rendered on books, the auto-draft-on-add toggle is hidden, and `shouldAutoFetchDescription()` always returns false. This is the per-library gating mechanism behind the ToS language that the Magic button is enabled "by explicit per-library decision."

**`requireSourceText`** keeps the Magic button but changes its behavior: every click opens the paste-a-source-text modal (the drafter condenses the pasted summary) instead of searching on title + author, and auto-draft-on-add is disabled. For libraries that want AI-assisted phrasing but not AI-sourced facts. (Without this flag, Shift+click / Cmd+click on the Magic button opens the same modal as a power-user shortcut.)

### `libraries/{libraryId}`
Gated branded library configs (like `sonoma`). Readable only by members of that library (via the memberships check) OR by super-admins. Writable only by super-admins. Loaded by `library-config.js` after successful sign-in.

Same shape as `libraries-public` docs. The existence of a doc in `libraries` but not `libraries-public` is what makes a library "gated."

### `memberships/{uid}`
One doc per staff member, document ID is the user's Firebase Auth UID. Links a user to a single library and optionally a role.

Document shape:
```
{
  libraryId: "sonoma",      // required, string
  role: "staff" | "admin",  // optional, defaults to "staff"
  email: "alice@sonoma.org", // optional, cached display label
  drafterDailyLimit: 20       // optional, super-admin only; per-person drafts/day
}
```

Read rules: own doc, super-admin, or library admin of the same libraryId. Write rules: super-admin unconditionally; library admin can create/update/delete STAFF rows in their own library (cannot promote to admin, cannot change libraryId, cannot demote another admin).

**Field whitelist** is enforced by `validMembershipFields()` in `firestore.rules`: only `libraryId`, `role`, `email` and `drafterDailyLimit` are allowed. `drafterDailyLimit` must be an int 0 to 100000 (the admin console checks the same range, `DRAFTER_LIMIT_MAX`, for both the per-person and library limits, so an out-of-range number gets a clear message instead of a permissions error), and the library-admin create/update branches refuse to set or change it, so only a super-admin can (the admin console's per-row **Limit** button, `setDrafterLimit`, which clears it with `deleteField()`). Random extra fields are rejected. `email` must be a string of at most 320 characters (it's displayed as the staff row's label in the admin console and matched by the type-to-confirm Remove flow, so it can't be allowed to hold arbitrary types or megabyte strings).

**Single-library-per-user constraint**: each user has exactly one memberships doc (keyed by UID). To grant access to two libraries, you currently need two separate Firebase Auth accounts. This is a deliberate starting constraint (see "Forward-Looking Notes" below).

## Browser Extension (`extension/`)

Manifest V3 browser extension ("Booklister Helper") that captures book records from BiblioCommons library catalog pages and copies them as TSV rows to the clipboard, ready for paste into Booklister's Quick Add → Spreadsheet tab. Lives at `extension/`; ships separately from the main tool. Published on the Chrome Web Store, Firefox Add-ons, and Microsoft Edge Add-ons (links on `extension.html`); load-unpacked for development.

**Hard scope**: BiblioCommons-powered catalogs only (`*.bibliocommons.com`). The extension makes no attempt to be a generic catalog-scraper. Other catalog systems (Aspen Discovery, Vega, Polaris LEAP, Encore, Sierra, etc.) are out of scope — adding them would be a separate extension or a separate adapter file.

**Cross-browser layer**: all extension code calls the promise-based `browser.*` API namespace via the vendored [webextension-polyfill](https://github.com/mozilla/webextension-polyfill) at `extension/vendor/browser-polyfill.min.js` (MPL 2.0). Firefox has `browser.*` natively; the polyfill shims Chromium. Do not write `chrome.*` calls or pass trailing callbacks to `browser.*` APIs — the polyfill enforces promise signatures and throws on extra callback arguments (this silently broke context-menu setup once; see `ensureContextMenu` in background.js). The canonical manifest declares BOTH `background.service_worker` (Chromium) and `background.scripts` (Firefox); `build-zips.mjs` (`npm run package:extension`) emits a per-browser zip pair to `dist/` — Firefox keeps both keys (AMO requires the pairing), Chromium drops `scripts` (Edge's MV3 validator rejects it).

**Three capture modes** (single, list-page, accumulate). The toolbar icon always opens the popup (`action.default_popup`); the popup's **Capture tab is context-aware**, re-reading the active tab's URL each time it opens. On a `/v2/record/` page it shows a one-title preview (via the `'record-page-brief'` message) and a "Capture this title" button → one TSV row to clipboard. On a `/v2/list/` URL it shows the list's books (the first 20, and 20 more per press of **Load next 20**) with a checkbox + cover thumbnail + title / author / call number; the user picks which books to capture (typically 13-15 for a bifold or 18-20 for a tri-fold, from a 20-50+ title curated list) and clicks **Capture N titles** — the per-book holdings + cover fetches run in parallel via `Promise.all` for the chosen subset. Anywhere else it shows guidance. Accumulate mode is an opt-in setting (off by default) that changes single-record behavior: each capture appends a row to `browser.storage.local.accumulatedRows` and copies the entire accumulated TSV to the clipboard, so users can browse 13 books one at a time and paste them all at once. The toolbar badge shows the running count when accumulate is on. List-page capture operates independently of accumulate — it always copies the selected books to the clipboard fresh, never touches `accumulatedRows`. A right-click context menu item ("Clear accumulated list", `contexts: ['action']`) and a button on the popup's Settings tab reset the running list.

**File layout**:

- `manifest.json` — MV3, `host_permissions` scoped to `*.bibliocommons.com` + `gateway.bibliocommons.com` + `*.syndetics.com` + `*.hoopladigital.com` + `*.btol.com` (the last three are cover-image providers). Two `content_scripts.matches` entries: `*://*.bibliocommons.com/v2/record/*` (single book records) and `*://*.bibliocommons.com/v2/list/*` (curated list pages); both load the polyfill before `content.js`. Permissions: `storage` + `contextMenus` only. Declares `action.default_popup` (always-on), a `browser_specific_settings.gecko` block (Firefox id, min version 140, `data_collection_permissions: none`), and the dual background keys described above.
- `content.js` — runs on both page types. Wires a `browser.runtime.onMessage` listener that dispatches five message types: `'capture'` (record-page capture → `handleSingleCapture`, with accumulate-mode appending if enabled), `'record-page-brief'` (popup asks for the record's title/author/cover to render its preview; synchronous, no fetches), `'list-page-bibs'` (popup asks for the page's bib list to render selection UI; synchronous shallow briefs, no fetches), and `'capture-selected-bibs'` (popup → after user selection; runs `handleListCapture(bibIdFilter)` fire-and-forget since the popup window is already closed), and `'load-next-titles'` (the popup's **Load next 20**; answers with the same list as `'list-page-bibs'` once the page has more, see "Lists longer than 20 titles" below). All capture paths share the `captureOneBibToTsvRow(libraryDomain, brief, preferredBranch)` helper which fires holdings + cover fetches in parallel for one book. Brief extraction is split into two normalizers (`extractRecordBrief` for `state.entities.catalogBibs[<bibId>]`, `extractListBibs` for `state.list.bibsByMetadataId` + `state.list.items`) since the two SSR shapes are different — list-page bibs have direct `imageUrl` / `callNumber` / `authors[]` fields rather than the record page's nested `brief.coverImage` / `fields[].items[]` / `creators[].fullName` structure. Titles past a list's first 20 come from the page's cards instead (`readCard`; see "Lists longer than 20 titles" below). Also owns the clipboard-recovery path: if the clipboard write fails (usually because the tab lost focus mid-capture), the TSV is stashed in `browser.storage.local` and a persistent click-to-copy toast retries the write under a real user gesture.
- `background.js` — service worker (Chromium) / background page (Firefox). Three jobs: hosts the `'fetch-image-as-data-url'` proxy used for cover fetches (CORS bypass via host_permissions); maintains the persistent toolbar badge by subscribing to `browser.storage.onChanged` and recomputing badge text from `accumulateMode` (sync) + `accumulatedRows.length` (local); registers the two context menu items — "Clear accumulated list" (`contexts: ['action']`) and "Capture for Booklister" (page context, scoped via `documentUrlPatterns`, just calls `browser.action.openPopup()`).
- `popup/popup.html` + `popup.js` — the always-on popup, two tabs. **Capture tab**: context-aware per the modes above; list mode renders one row per book (checkbox + cover thumbnail loaded directly from the cover provider URL via `<img src>` — no SW proxy needed since `<img>` doesn't require CORS for display), with two rows of controls above it: Sort and the selected count, then All / None and the First buttons in two labeled groups, one per format (Bifold 13/14/15, Tri-fold 18/19/20, one "First" heading both: that format's `maxBooks` in `CONFIG.FORMATS`, held in step by `tests/extension-popup.test.js` since the extension shares no code with the tool). The popup's `max-height` is 593px against the browsers' 600px cap, so another row means giving up list height. The titles the page arrived with (up to 20) start out selected, and the capture button disabled at 0 selected. On click, sends `'capture-selected-bibs'` with the selected `bibId`s and immediately calls `window.close()` — the actual capture pipeline runs in the content script (5-10s for 13 books) and the user sees progress via the in-page toast on the BiblioCommons tab. **Settings tab** (replaced the old options page): preferred-branch text input, accumulate-mode checkbox, clear-list button; auto-saved on change. Saved keys: `preferredBranch` and `accumulateMode` in `browser.storage.sync`; `accumulatedRows` (string[] of TSV row strings) in `browser.storage.local` because each row can carry an embedded cover (~30-80 KB) and sync's per-item quota is 8 KB.
- `build-zips.mjs`, `README.md`, `STORE_LISTING.md` — packaging + store metadata; see the cross-file dependency table for the version-bump coupling.

**Why the holdings fetch lives in the content script, not the service worker**: BiblioCommons' gateway API (`https://gateway.bibliocommons.com/v2/libraries/<lib>/bibs/<bibId>/availability`) responds with `access-control-allow-origin: https://<lib>.bibliocommons.com`. A `fetch` from the service worker carries the `chrome-extension://<id>` origin and gets CORS-rejected. The content script inherits the page's origin, so its fetch is accepted. This is the architectural reason `content.js` does the heavy lifting and `background.js` stays thin.

**Call-number selection logic** (in `content.js`'s `pickItem`):

1. If user set a `preferredBranch`, filter items whose `branchName` CONTAINS it or whose `branchCode` EQUALS it (both case-insensitive; codes are short, so substring-matching them would over-match).
2. Otherwise filter to items where the API marks `local: true` (BiblioCommons' own "this is your branch" signal, derived from logged-in account / IP).
3. If either filter yields nothing, fall through to all items.
4. Within the candidate list, prefer `availability.statusType === 'AVAILABLE'` over unavailable, then take the first.
5. If the holdings API call fails entirely, fall back to the SSR state's `CALLCLASS / CALLNO_LOCAL[0]`.

**TSV output format**: `title<TAB>author<TAB>callNumber<TAB>coverDataUrl\n`. Title combines `brief.title` + `: ` + `brief.subTitle` when subtitle is present (so the post-colon word triggers Booklister's subtitle-capitalization rule). Author goes through `cleanAuthor()` which strips trailing lifetime-date suffixes (`"Styron, William, 1925-2006"` → `"Styron, William"`) so Booklister's `flipAuthorName` does the right thing on add. The 4th column is a `data:image/jpeg;base64,...` URL — the extension's service worker fetches the cover URL (`brief.coverImage.large`, served from Syndetics or Hoopla), reads the bytes via `arrayBuffer()`, and base64-encodes them with a per-byte `String.fromCharCode` loop + `btoa` (a loop, not a spread — spreading a large byte array would risk a stack overflow). Embedding the bytes (rather than passing a hotlinked URL) means PDF export at 600 DPI never depends on the cover provider returning CORS headers, and saved `.booklist` files stay self-contained even if the cover URL expires or changes. Cost is ~30-80 KB of base64 per cover, comparable to what Booklister stores via its own `compressImage` helper. Empty 4th column when the bib has no `coverImage` block or the fetch fails (graceful fallback to placeholder cover). Embedded tabs / newlines in any field are collapsed to spaces.

**Why the cover fetch lives in `background.js`, not `content.js`**: cover providers like Syndetics don't return CORS headers for `fetch` requests, so a content-script fetch from the BiblioCommons page origin would be CORS-blocked. The service worker's `fetch` is granted privileged access by the extension's `host_permissions` (`*://*.syndetics.com/*`, `*://*.hoopladigital.com/*`, `*://*.btol.com/*`) — it can read response bodies regardless of CORS. Content script asks via `browser.runtime.sendMessage({type: 'fetch-image-as-data-url', url})` and gets back `{ok: true, dataUrl}` or an error reason. Service workers in MV3 don't have `FileReader`, so the blob → base64 conversion uses the manual loop described above.

**Adding a cover provider** takes the host in `host_permissions` AND in `COVER_HOST_SUFFIXES` (background.js), and in the README's two lists; if its addresses carry a size, `largeCover()` in content.js too. **A new host costs every existing user something**: Chrome turns the extension off until they accept the new permission, so put it in a release that is going out anyway. Content Cafe (`contentcafe2.btol.com`, once Baker & Taylor's) went into 1.2.0 that way; the press said it closed in December 2025, but the owner still sees its covers and says a new company runs it. Its image addresses carry the library's own service login, so never commit or quote a real one. An image under 10 px across is a provider's "no cover" and is left out.

**Privacy posture**: zero analytics, no remote-loaded code, no data sent anywhere outside the user's browser. The only network call is the same Availability-by-location request the BiblioCommons page itself makes when the user clicks that button. Documented in `extension/README.md`.

**Dependency on BiblioCommons internals**: the extension reads a private Redux state shape and a private gateway API. Both are stable across the consortiums I tested (MARINet + Sonoma County, both running `nerf07 9.35.x`) but BiblioCommons can change them on a release. Maintenance pattern: when something breaks, fetch a new bib page + a new availability response, diff against the test fixtures (`tests/fixtures/bibliocommons-long-list.html` for list pages), update selectors / paths.

**What it does NOT do (and the reasons)**:

- No capture from search results pages (`/search?...`). Search results don't carry per-title call numbers in the page state, so capture quality would be much worse than the record / list flows.
- No automatic open of "Availability by location" overlay. We bypass that entirely by calling the API directly.
- No write back to Booklister. The TSV-to-clipboard handoff means the main tool stays Firebase-free and unmodified by the extension. Eventually a postMessage path could be added, but it's not worth the cross-cutting complexity for v1.
- No support for browsers other than Chromium-based + Firefox. Safari needs Xcode-based packaging; deferred until there's demonstrated demand.

**Sort control on the list-capture popup (shipped in 1.1.0)**

The popup's Capture tab list view has a `Sort:` dropdown (`#sort-select`) above the selection toolbar: *List order* (default; the curator's page order) · *Title* · *Author (last name)* · *Call number*. Ascending only; descending and publication-year were explicit non-goals. Resets to List order on every popup open (not persisted). The comparators live in `extension/popup/sort.js` (pure, no DOM, no `browser.*`; exposes `window.BooklisterHelperSort`; loaded before popup.js) so they're unit-testable — `tests/extension-sort.test.js` covers them.

- **Sort drives the captured TSV order, not just the display.** popup.js keeps `pageOrderBooks` (curator order) separate from `books` (display order), sends the selected bib IDs in display order, and `handleListCapture` in content.js emits rows in `bibIdFilter`'s order when a filter is present. The popup is the single source of order truth; the no-filter path (context-menu "Capture for Booklister") stays page-order. The **First** presets slice the current sort order; selection survives re-sorts because `selected` is a bib-ID `Set`.
- **Title:** case-insensitive on "Title: Subtitle", ignoring a leading article (The/A/An). **Author:** text before the first comma (mirrors `flipAuthorName`'s heuristic); `NO_AUTHOR_PLACEHOLDER` rows sort last (the placeholder string is duplicated in sort.js — keep it in sync with content.js). **Call number:** sorts the LISTED call number (the brief's `fallbackCallNumber`), not the holdings-resolved one — accepted approximation so sorting never fires holdings lookups. Letter-led before number-led; within number-led, the leading integer compares numerically (92 < 808.83) and the remainder as a plain string, which is correct for Dewey decimals (.83 < .9). Empty call numbers last.

**Lists longer than 20 titles (1.2.0)**

A list page's embedded state only ever holds the first 20 items (`state.list.items`; `list.pagination` is `{count, limit: 20, pages, page}`). There are no page addresses: the page ends in `<button data-key="load-more">Show next 20 items</button>`, which adds cards (`li.item`) and leaves the state untouched. The request behind it is not visible in the page, and BiblioCommons refuses automated visitors on list pages, so **the content script presses that button and reads the cards; do not replace it with a guessed address**.

- **Reading**: `readListPage()` returns the embedded titles, then every card whose `data-key` (the item ID) the state doesn't know. A list of 20 or fewer therefore comes from the state alone, as before. `readCard()` gives the same brief as `extractListBibs`; the fixture test holds the two together field by field for the 20 titles that have both. A ranked list (`state.list.list.isRanked`) prints "42. " before each title; the listed call number is what follows the last " — " of the publisher line; the cover address is turned to its large size (the state shows the three sizes differ only in `SC.GIF` / `MC.GIF` / `LC.JPG`). Covers can appear a moment after their card, so capture reads the cards again. Web links on a list are cards too: counted in the progress, never offered.
- **Loading**: only when the user presses the popup's **Load next 20** (the owner's decision, O24: not all at once, and nothing by itself). Each press sends `'load-next-titles'` with `shown`, the item count the popup knows; if the page already holds more (an answer that came too late), `loadNext()` returns those without pressing. Otherwise it presses the page's button once, waits for the cards (15 s, then `failed`, "Try again"), gives covers 1 s, and answers with the list and its `state`: `more`, `done`, or `stuck` ("Reload page.": the last press brought nothing and took the button away). When the button is gone and items are still missing (`loaded < total`), it waits 3 s for it to come back before calling the list `done` (until then, `listState()` says `more` for 18 s after a press, for a popup opened meanwhile) ("Showing 99 of 100": the site counts an item it shows no card for). `lastPress` records every press, the user's own included, so nothing is pressed again while the page is still answering, and answers are counted by cards with a title link, so empty placeholder cards don't pass for one. The button is found by `data-key`, never by its words, which are translated. Closing the popup mid-load costs nothing: the titles stay on the page for the next opening.
- **Popup**: "Showing 20 of 100" and the button have a line of their own under the list (`#load-strip`), pinned above the Capture button rather than at the end of the scroll, where nobody would see that there is more. It is gone once the list is complete. A long list starts with the page's first 20 checked and arrivals always come in unchecked; All and First N act once, on the titles loaded when pressed. While loading, the button is `aria-disabled`, not `disabled`, so it keeps the keyboard's focus. Rows are kept and only new ones inserted, so scroll position and focus hold.
- Tests: `tests/extension-list.test.js` (reading, and the presses under fake timers) and `tools/trifold-check/chunks/11.1.mjs` (the real popup against the real content script).

## Static Content Pages

Six plain HTML pages live at the repo root alongside `index.html`:

- **`about.html`** — first-person page explaining the tool, why it was built, and the Folio mascot
- **`for-libraries.html`** — branded-instance info page: what a branded instance looks like, catalog integrations, expectations, and winding-down process
- **`extension.html`** — the Booklister Helper page (the footer's "Helper" link): what the extension does, live store links (Chrome Web Store / Firefox Add-ons / Edge Add-ons), and the usage guide
- **`contact.html`** — minimal contact page with mailto link and response-time expectations
- **`privacy.html`** — privacy policy with CalOPPA-compliant disclosures: effective date, Do Not Track section, third-party collection disclosure, review/correct/delete process. Voice matches the other content pages. No em dashes (preference). If the policy text ever changes, update both "Effective" and "Last updated" dates at the top of the page.
  - **Material changes get a visible notice**: a `<p class="content-update-note">` below the h1, which the page promises to keep "for at least one month after the update". None is up now (the November 17, 2026 one was removed at the tri-fold's launch); the `.content-article .content-update-note` rule in `styles.css` stays for the next one.
- **`terms.html`** — terms of service. Covers four scopes: the free public tool, branded library instances (accounts, data ownership, suspension, 60-day discontinuation notice), the Magic button AI feature (custom-instance-only, at developer's discretion, disable-at-any-time for cost or any other reason), and standard boilerplate (no warranties, limitation of liability, indemnification, California governing law). Same voice as `privacy.html`. Bump the "Effective" and "Last updated" dates at the top whenever the text changes. **If a feature change makes any clause inaccurate (e.g. cloud booklist storage gets added, AI provider changes, governing law moves), update both `terms.html` and the matching section of `privacy.html` in the same commit.**

- **`404.html`** — the "page not found" page ("This page isn't on the shelf"), with Folio sitting in for the zero (`assets/img/folio-404.svg`; the page has no script of its own, so all his motion is inside that file) and its own `.not-found` rules in `styles.css`. GitHub Pages serves a root `404.html` for any missing path, and Cloudflare Pages does the same once one exists (without it, Pages treated the project as a single-page app and answered unknown paths with `index.html` and a 200). It is served **at the bad URL itself**, `/foo/bar/baz` included, so **every URL on it is root-relative** (`/assets/css/styles.css?v=...`, `/about.html`, `/`); a page-relative path there would point into a directory that does not exist. Keep it that way when copying markup in from another page. Its logo and "Head back to the tool" link go to `/`, which on a branded subdomain is that library's tool, so its copy does not assume booklister.org. It carries `<meta name="robots" content="noindex">` and deliberately no canonical, Open Graph or Twitter tags (it has no address of its own, and a shared bad link should not unfurl as if it led somewhere). It is **not** one of the footer-nav pages: no page links to it, its own footer and `.content-menu` mark no page `aria-current`, and it is not in `sitemap.xml`. Its footer and content-menu links are root-relative copies of the same list, so they still need updating when a content page is added. It loads `analytics.js` like the other public pages: a 404 view is a page view on booklister.org, which is the scope `privacy.html`'s Analytics section describes (the policy names the host, not a list of pages), and it shows which broken links people arrive from.

**Analytics**: All six content pages, plus `index.html` and `404.html`, load `assets/js/analytics.js` from the `<head>` (cookieless Cloudflare Web Analytics, self-gated to the public production host). A new content page should carry the same line. `admin/index.html` deliberately does not.

**No Font Awesome stylesheet on content pages**: the six content pages do NOT load the Font Awesome CSS. They used to, purely to render the one book-open glyph in the header logo, which meant every visit pulled ~100KB of render-blocking CSS plus a webfont for a single decorative icon (it showed up as the worst LCP on the *smallest* page). The logo mark is now that **same Font Awesome 6.4.0 book-open path, inlined** as `<svg class="logo-icon">`, styled by `.app-header .logo .logo-icon` in `styles.css`. `index.html` and `admin/index.html` still load the Font Awesome stylesheet and still use `<i class="fa-solid ...">`, because they genuinely use many icons.

**Attribution**: Font Awesome Free icons are CC BY 4.0. When loaded as the CDN stylesheet (index.html, admin/index.html) the licence notice ships inside `all.min.css`, so nothing extra is needed there. Inlining a path takes the icon out of that file, so **the attribution comment Font Awesome ships inside its own SVG is kept in the markup immediately before the `<svg>`** on each content page. Keep that comment when copying the logo to a new page, and keep it if the icon is ever swapped for another Font Awesome one. If the path is ever replaced with original artwork, the comment goes with it.

**Sizing note**: the icon's viewBox is `0 0 576 512`, so the CSS pins `height: 1.2rem; width: auto` rather than setting both. That reproduces how Font Awesome sizes the glyph (height = 1em, width follows the aspect ratio) and renders 22x19 px, matching the `<i>` it replaced. A square viewBox icon would need different rules.

**Shared structure**: All six reuse the same `.app-header` (with logo as an anchor link back to `index.html`), CSS variables, and `.site-footer` nav. They opt into a flex-column body layout via `<body class="content-page">`. Header and footer are natural flex items (NOT position: sticky or position: fixed anymore — earlier revisions used sticky/fixed to work around scroll issues; the current architecture uses internal scrolling on `.content-main` instead, which cleanly confines the scrollbar to the area between the header and footer).

**Content page scroll model**: The body inherits `height: 100vh; overflow: hidden` from the base body rule. `.content-main` has `flex: 1; min-height: 0; overflow-y: auto` which makes it the scroll container. The `min-height: 0` is the flexbox incantation required to let a flex child shrink below its content's natural height so overflow kicks in. Without it, the scrollbar never appears. If you ever touch `.content-main` layout, preserve `min-height: 0`.

**Site-wide footer nav**: A 32px dark slate footer at the bottom of every page (including `index.html`) contains the shared nav: Home · About · For Libraries · Helper · Privacy · Terms · Contact. The tool page's `app-container` height is `calc(100vh - 52px - 32px)` to make room for this footer. Folio and the zoom controls are positioned `bottom: 32px` to sit above it. On phones (768px and below) the footer is hidden on every page; content pages move its links into the header's `.content-menu` (see Phone Layout). The footer is hidden in `print-mode` so it doesn't leak into PDF exports (which html2canvas captures from `#print-page-1`/`#print-page-2` directly anyway).

**Content page CSS**: A dedicated block in `styles.css` labeled `CONTENT PAGES` defines `.content-main`, `.content-article` typography (EB Garamond `h1`, Inter body), `.content-effective-date` (the italic muted subtitle below h1 on privacy.html), and the anchor variant `.app-header a.logo`. All other styles are reused from the tool.

**Typography accent**: Content page `<h1>` uses EB Garamond serif to match the existing header-credit font, giving content pages a slightly literary feel while the tool body stays Inter.

**Meta tags**: Each content page (except `404.html`, see above) and `index.html` include `<link rel="canonical">`, Open Graph, and Twitter card tags. Canonical URLs all point at `https://booklister.org/...`.

All 7 pages share ONE social share image, `assets/img/og-image.jpg` (1200x630), declared via `og:image` + the `og:image:type` / `:width` / `:height` / `:alt` companions and `twitter:image`. Because a share image is present, `twitter:card` is `summary_large_image` on every page, not `summary` — if you ever remove the image, flip that back or the unfurl reserves space for a picture that never arrives. Titles and descriptions stay per-page; only the image is shared. The image is absolute-URL referenced (crawlers do not resolve relative paths reliably), so a new page needs the full `https://booklister.org/assets/img/og-image.jpg`, not `assets/img/og-image.jpg`.

## Code Patterns

- **IIFE encapsulation** for all modules (no ES6 imports in browser code)
- **Event-driven** with `addEventListener` throughout. **No inline event handler attributes** (`onclick=`, `onload=`) in index.html: its Content-Security-Policy blocks them
- **Network time limits**: every `fetch` to Open Library and the Apps Script goes through `fetchWithTimeout` (`CONFIG.OPEN_LIBRARY_TIMEOUT_MS` / `CONFIG.DRAFTER_TIMEOUT_MS`), whose limit covers reading the body too (it reads the body inside the timer and returns a fresh `Response`, so a server that answers and then stalls still times out), and collage cover loads time out at `CONFIG.IMAGE_LOAD_TIMEOUT_MS`. Images read from a draft or `.booklist` file pass through `BookUtils.sanitizeImageSrc` (http(s), `data:image`, relative paths; every other scheme dropped)
- **Debounced functions** for performance: `debouncedSave` (400ms), `debouncedCoverRegen` (350ms)
- **Direct DOM manipulation** (no virtual DOM or framework)
- **Canvas-based rendering** for precise PDF/collage output
- **Custom font dropdowns** with live preview styling and native-select-style type-ahead (typing while the list is open jumps the highlight to the matching font; buffer resets after `CONFIG.FONT_TYPEAHEAD_RESET_MS`)
- **Content-editable fields** with paste sanitization (`handlePastePlainText`)
- **Two-tier save system**: IndexedDB autosave for crash recovery + `.booklist` download for explicit saves

## Testing

Tests use **Vitest** with **jsdom** environment. The test setup (`tests/setup.js`) loads `config.js` and `book-utils.js` into the global scope via indirect `eval` to match the browser's global loading pattern.

Ten test files cover the pure / DOM-light surfaces of the codebase:

- `tests/book-utils.test.js` — every function in `BookUtils` (cover validation, starred-book filtering, cover counting, URL builders, `flipAuthorName`, `toTitleCase`, `parseQuickAddTsv`, etc.)
- `tests/config.test.js` — invariants on the `CONFIG` object (constants exist, layout math adds up, font list is well-formed, etc.)
- `tests/create-blank-book.test.js` — the `createBlankBook` factory's shape and defaults
- `tests/asset-version.test.js` — the `?v=` and CSP-hash stamper, and that every committed token still matches its file
- `tests/sri.test.js` — `applySri`, the CDN integrity stamper's tag rewriting
- `tests/extension-sort.test.js` — the extension popup's sort comparators
- `tests/extension-list.test.js` — the real content script on a trimmed saved list page: reading titles from the embedded data and from cards, and loading a long list
- `tests/extension-covers.test.js` — the background script's cover fetch: allowed sites, image types, empty images
- `tests/extension-popup.test.js` — the popup's First buttons against `CONFIG.FORMATS`, and that `STORE_LISTING.md` has notes for the manifest's version
- `tests/trifold-check.test.js` — `check:bifold -- --only=<name>` fails when no capture has that name

Roughly 900 test cases total across the ten files. Exact counts drift as utilities are added; check `npm run test` output rather than relying on a number cached here.

`app.js` is not tested directly due to its heavy DOM dependency and IIFE encapsulation. The strategy is to push as much logic as possible out of `app.js` and into `book-utils.js` (or `config.js` for constants) where it can be tested in isolation.

To add new utility functions, put them in `book-utils.js` and add corresponding tests in `tests/book-utils.test.js`. To add a new constant, put it in `config.js` and add a check to `tests/config.test.js`.

## Rules for Modifying This Codebase

This project uses IIFEs with globals — there are no ES6 imports to signal cross-file dependencies. Read this section carefully before making changes.

### Always Check Before Writing

- **Before adding a utility function**, check `book-utils.js` — it may already exist. `BookUtils` has functions for cover validation, starred book filtering, cover counting, URL building, and collage readiness checks.
- **Before adding or using a constant**, check `config.js` — it may already be in `CONFIG`. Layout dimensions, cover limits, timing values, API URLs, placeholder URLs, and font lists all live there.
- **Before adding inline logic in `app.js`**, consider whether it belongs in `book-utils.js` as a shared, testable function instead.
- **Before writing a new function**, search `app.js` for existing functions that do the same thing. At ~13,400 lines, it's easy to miss what's already there.

### Never Hardcode These Values

The following values have constants in `CONFIG` — always use the constant, never the raw number or string:

| Value | Use Instead | Why |
|-------|-------------|-----|
| `12` (min covers for collage) | `CONFIG.MIN_COVERS_FOR_COLLAGE` | The collage-count comparisons in the layout functions now use the constant. Don't reintroduce raw `12`s for this meaning. (Raw `16`s remain by design — there's no constant for the middle count — and grid-math literals like "4 per row" are not cover counts.) |
| `20` (max covers for collage) | `CONFIG.MAX_COVERS_FOR_COLLAGE` | Same issue — use the constant. |
| `15` (total book slots) | `CONFIG.TOTAL_SLOTS` | |
| `5` (titles per inside panel) | `CONFIG.FORMATS[format].titlesPerPanel`, or `BookUtils.getTitlePanels(format)` | The tri-fold's is 4. |
| `'placehold.co'` string checks | Check if `BookUtils.hasValidCover()` or a similar function covers your case | Placeholder detection is scattered — prefer using BookUtils. |
| `'https://openlibrary.org/...'` | `CONFIG.OPEN_LIBRARY_SEARCH_URL` / `CONFIG.OPEN_LIBRARY_COVERS_URL` | |
| Transparent 1x1 GIF data URL | `CONFIG.TRANSPARENT_GIF` | |
| Placeholder text like `'[Enter Title]'` | `CONFIG.PLACEHOLDERS.title`, `.author`, etc. | |

### Known Tech Debt (Do Not Make Worse)

These patterns exist in the codebase but should not be replicated:

1. **Hardcoded collage counts in layout functions** — cleaned up: the `coverCount`/`totalImages`/`imageCount` comparisons in the Classic/Bookshelf/Staggered/Masonry/Tilted layout functions use `CONFIG.MIN_COVERS_FOR_COLLAGE` / `CONFIG.MAX_COVERS_FOR_COLLAGE`. Raw `16` literals remain (no constant exists for the middle count), and grid-geometry numbers (rows/columns per group) are intentionally literal. Don't add new raw `12`/`20` cover-count comparisons.
2. **Inline `placehold.co` checks** — The pattern `.includes('placehold.co')` appears in both `book-utils.js` and `app.js`. Prefer using `BookUtils.hasValidCover(book)` when checking book objects.
3. **Folio state timeout pattern** — mostly cleaned up: `folio.celebrate(opts)` consolidated the old copy-pasted `setTimeout` triples in app.js (reaction → state+quip → return to idle, with a rolling return timer so back-to-back celebrations don't stomp each other), and the wake sequence in folio.js was extracted into `wakeUp()`. (The tail used to be moved in the DOM between in front of and behind the books; it now always paints behind them, set by its position in index.html.) When adding a new Folio trigger in app.js, call `celebrate()` — don't hand-roll new setTimeout chains.
4. **`MAX_EXTRA_COVERS` no longer exists.** It used to be a local `const = 8` in app.js. The replacement is the `getMaxExtraCovers()` helper, which returns the count minus `CONFIG.MIN_COVERS_FOR_COLLAGE` (so 0 / 4 / 8 depending on the active mode, 0 on the tri-fold). If you need this value elsewhere, call the helper.
5. **Font list duplication** — `admin/admin.js` used to carry its own copy of the FONTS array but no longer does (per-library font defaults were removed from the schema). If font choices come back per-library, don't re-duplicate; figure out a way to share `config.js`'s FONTS array with the admin module.
6. **Legacy `branding-default.png`** — still on disk at `assets/img/branding-default.png` but no longer referenced by any current code path. Kept for backward compatibility with pre-existing IndexedDB drafts or saved `.booklist` files that point at it. Can be deleted once you're confident nobody has a stale draft.

### Known CSS Pitfalls (Specificity + `[hidden]`)

There's a trap that has bitten this codebase three times and will keep biting if you don't know it.

**The trap**: the `hidden` HTML attribute implicitly applies `display: none` via the user agent stylesheet, but user agent styles have the lowest possible specificity. Any CSS rule that sets `display` to a value other than `none` on the same element will override the `[hidden]` attribute. In practice this means an element can have `hidden = true` set in the DOM but still be visible on the page because a normal CSS rule is winning.

This happens most easily with id-level selectors, because ids beat class+attribute combinations in specificity.

**Examples that were bugs in this codebase:**
- `#admin-signin { display: flex }` overrode `.admin-section[hidden] { display: none }` because `1,0,0` beats `0,2,0`. The sign-in section stayed visible after successful sign-in.
- `.admin-header-user { display: flex }` overrode the `[hidden]` attribute because class rules win over user-agent styles. The signed-in email + sign-out button stayed visible after sign-out.

**How to avoid it when writing new rules:**
- Prefer scoping display rules with `:not([hidden])`: `#admin-signin:not([hidden]) { display: flex }`. The selector only matches when the element isn't hidden, so when `hidden` is set, the rule doesn't apply and `[hidden]`'s implicit `display: none` takes effect.
- OR explicitly pair every id-level display rule with a matching `[hidden]` override: `#admin-signin[hidden] { display: none }`. Equivalent to the above, slightly more verbose.
- OR use a class rule with explicit `[hidden]` support like the existing `.admin-section { ... }` plus `.admin-section[hidden] { display: none }` pattern, where the `[hidden]` variant has higher specificity than the base class rule.

**If you're debugging an element that won't hide**: check `getComputedStyle(el).display` and work backwards. If it's not `none` despite `el.hidden === true`, there's a rule elsewhere winning on specificity.

**The same trap, without `[hidden]`: bare class rules lose to existing element-scoped rules.** `admin.css` has `.admin-section p { margin: 0 0 16px; color: var(--admin-text) }` at `(0,1,1)`. A new `.admin-legal-note { margin: 24px 0 0; color: var(--admin-text-light) }` is only `(0,1,0)`, so **both** declarations were silently reverted — the note rendered in body-text black, flush against the button above it, with no error anywhere. The fix was scoping to `#admin-signin .admin-legal-note`. Before adding a class rule for a new `<p>`, `<ul>`, `<a>`, or `<h*>` inside `.admin-section`, `.content-article`, or `.modal-content`, check whether that container already styles the bare element — those descendant rules outrank a plain class. Verify with `getComputedStyle`, not by eye: a wrong-but-plausible color or margin looks like a design choice, not a bug.

### Focus rings: `:focus-visible` on buttons, `:focus` on text fields

The shared ring rule in `styles.css` (`.tab-btn`, `.btn`, `.btn-header`,
`.btn-header-primary`, `.add-to-list-button`) uses **`:focus-visible`**, not
`:focus`. A button is an action; a ring that persists after a mouse click reads
as a selected mode rather than as "your keyboard is here". Keyboard focus still
rings, which is the case the indicator exists for. Text inputs and
contenteditables deliberately keep plain `:focus` in their own rules, because
clicking into a field genuinely should show focus.

A **companion `:active` rule** draws the same ring on the four button selectors
while the button is held down, so a mouse click still gets acknowledged. It lasts
exactly as long as the press and is gone on release. The pairing is the point:
`:focus-visible` refuses to let the ring outlive the click, `:active` gives the
click its feedback back. If the press turns out to read as too brief, the upgrade
is a class added on click plus a short fade-out animation, which is more code and
was not needed at the time.

**The browser-support question is already settled, and it is worth knowing why.**
A selector list containing a single selector the engine cannot parse invalidates
the *entire* rule. `.tab-btn:focus-visible` has been in that list since before the
switch, so any engine without `:focus-visible` was already dropping the whole
block and showing no ring on any of these buttons. Moving the rest to
`:focus-visible` therefore cannot cost support the rule did not already require.
The same logic applies to any future rule here: do not mix a `:focus-visible`
selector into a group you need working on an engine that lacks it.

The icon-button rules (`.delete-button:focus`, `.magic-button:focus`,
`.star-button:focus`, `.carousel-button:focus`, `.drag-handle:focus`) still use
plain `:focus` and were left alone. The same argument applies to them; they were
simply out of scope when the buttons were changed.

### CSS classes that trigger JS behavior, not just styling

A second class of recurring trap: some CSS class names in this codebase look like pure styling hooks but are also queried by JS that mutates the matching elements. Reusing the class for visual consistency on a new control silently opts that control into the JS behavior too.

**The repeat offender**: `.font-select`, and it has **two** class-driven consumers, not one.

1. `populateFontSelects()` queries every element with this class and **overwrites its options** with the FONTS list. The bug presents as a dropdown that should show (e.g.) "Top to bottom / Left to right" but shows "Arial / Calibri / Cambria" instead. Fix: add the id to the `:not(...)` allowlist in that selector.
2. The `createCustomFontDropdown()` sweep inside `initializeCustomFontDropdowns()` queries `.export-controls .form-group[data-style-group]:not([data-style-group="qr"]) .font-select` and **replaces each match with the custom dropdown widget**, which hides the native select at 1px wide. An allowlist entry in `populateFontSelects()` does nothing about this one. The bug presents as a select that computes to `width: 1px` with its `flex-grow` apparently ignored.

**For a non-font select inside a `[data-style-group]` box, do not use the class at all.** Both traps disappear, and nothing is lost: the generic `input[type="text"], input[type="number"], select, textarea` rule in `styles.css` already supplies the border, padding, radius and font size, while `.font-select` itself only adds `flex-grow: 2`. `#byline-prefix-select` is the worked example; it was built with the class, hit trap 2 in browser testing, and dropped it.

**Examples that were bugs in this codebase:**
- `#title-bar-position` (cover collage title bar) — used `.font-select` for styling, had to be added to the `:not()` allowlist.
- `#tilt-offset-direction` (tilted layout offset) — same trap, same fix.
- `#cover-title-gradient-direction` (gradient direction added in 2026) — same trap, same fix.
- `#byline-prefix-select` (byline word picker) — hit BOTH consumers, because unlike the three above it sits inside a `[data-style-group]` box. Fixed by dropping the class rather than by allowlisting.

**How to avoid it:**
- Before reusing `.font-select` on a new control, check `populateFontSelects()` in `app.js` (search for the function name). If your select isn't a font picker, **add its `id` to the `:not(...)` allowlist in the selector** alongside the existing exclusions. The allowlist is the project's documented escape hatch.
- The function carries an inline GOTCHA comment that lists the existing exclusions. Add yours and update the comment.
- Same principle applies to any future class that JS auto-processes by selector. If you find yourself writing a function like `document.querySelectorAll('.foo').forEach(...)` that mutates content, leave a comment at the function explaining what the class triggers, so the next person doesn't reach for it as "just styling."

**If you're debugging a select whose options aren't what the HTML says**: check whether something in `app.js` is querying the class at startup and rewriting `.innerHTML`. The font-select case is the one that's bitten the codebase repeatedly, but the pattern can recur with any class-driven population.

### Adding a font: grep CSS for the name first

There's a third pitfall in the same family: CSS `font-family` cascades that name a font hopefully (as the first entry, before the real fallbacks) sit dormant for as long as that font isn't loaded — and then activate the moment something else in the codebase loads the font. This bit the project once with Inter:

- Multiple stylesheets had `font-family: 'Inter', -apple-system, "Segoe UI", ...` for body/UI text. Inter wasn't loaded from Google Fonts and isn't preinstalled on Mac/Windows/Linux, so every browser fell through to the OS UI font. That OS font was the actual rendered look of every UI label in the tool.
- When Inter was added to `CONFIG.FONTS` and to the Google Fonts URL in `index.html`, the browser started actually loading it. The moment it loaded, every `'Inter', ...` cascade resolved to the real webfont and UI labels (checkboxes, buttons, dropdowns) silently changed font.

**How to avoid it when adding a new font**:
1. Before adding a new font name to `CONFIG.FONTS` and the Google Fonts URL, grep ALL stylesheets for the font name: `grep -rn "'<FontName>'\|\"<FontName>\"" assets/css/ admin/`. The IDE quote variants matter — single and double quotes are both legal in CSS font-family.
2. If matches come back, inspect each one. If the font name appears as the first entry in a `font-family` cascade where every later entry is a generic / system font, that's a "hopeful" reference that will activate when you load the font. Decide consciously: do you want the new font there, or do you want to remove the name from the cascade so the surface keeps falling through to the OS font like before?
3. The five surfaces with this exposure today: `assets/css/styles.css` (body), `assets/css/auth.css` (login modal), `assets/css/preview-helper.css` (preview chip, two rules), `admin/admin.css` (admin body). All have been cleaned of the leftover `'Inter'` entry, but the same trap applies to any future font name that lands in a `font-family` chain.

This is the same shape of trap as the `[hidden]` specificity bug and the `.font-select` auto-population bug: dormant code in one file activates because of a change in another file.

### Soft placeholders on contenteditable fight the browser's native undo

A fourth recurring trap, distinct from the CSS-cascade family above: any pattern that mutates a contenteditable's content on focus/blur to display a placeholder will eventually fight the browser's native contenteditable undo stack. The browser maintains its own undo stack on every contenteditable, separate from this app's `pushUndo` system, and that stack records the focus-time placeholder-clear as a normal DOM mutation. Press `Ctrl+Z` enough times mid-edit and the browser will eventually unwind the focus clear, dropping the placeholder string back into the field while the user is still focused — and because the focus handler doesn't re-fire (focus already happened), the inline `style.color` set by the JS state machine doesn't get re-applied, so the placeholder ends up visible in the user's normal text color and the cursor stays positioned in or around it. The user perceives this as "the placeholder is editable" and can type into it. The pattern is otherwise invisible in normal use, which is why it took a while to track down. Two related symptoms in the same family of bugs:

- The visual `style.color` toggle and the placeholder string sentinel can drift out of sync any time native undo touches the field, because color is not part of the contenteditable's text-content history.
- Sentinel detection by string equality on `innerText.trim()` is fragile: a paste that doesn't EXACTLY match `CONFIG.PLACEHOLDERS.foo` (smart quotes, normalized whitespace, line breaks, autocorrect) will fail the match and the field will stay in a half-state.

`#qr-code-text` migrated off the soft-text approach to a CSS `::before` pseudo-element gated on a `.is-empty` class (see the QR/Branding bullet under "Key Functional Areas" and the `updateQrEmptyState()` helper in app.js). The placeholder is no longer DOM content of the contenteditable, so the browser's native undo can't restore it mid-edit, and `style.color` is no longer in the loop. The book title / author / description fields kept the soft-text approach (`setupPlaceholderField`) because their placeholder strings are short and obviously synthetic — even if the state machine briefly desyncs, no user is going to type into `[Enter Title]` thinking it's a real prompt. The QR blurb placeholder is two sentences of instructional prose that reads like real content, which is what made the desync a real UX bug there specifically.

**How to avoid it for new contenteditable fields**:

- If the placeholder is short and obviously synthetic (`[Something]` style), `setupPlaceholderField` is fine — the failure mode exists but won't confuse users.
- If the placeholder is a sentence or longer, or anything a user could plausibly mistake for editable content, copy the QR pattern: empty the contenteditable in HTML, render the placeholder via `::before` content, toggle a class on input based on `innerText.trim() === ''`, and add `.print-mode #foo.is-empty::before { content: none; }` so the placeholder doesn't leak into PDF exports.
- Either way, if your contenteditable lives inside a flex container, position the `::before` absolutely (`position: absolute; inset: 4px;` or whatever matches the padding) so it overlays the editable area instead of stacking as a sibling flex item — otherwise the cursor parks below the placeholder after delete-all and you end up adding empty `<br>`s on Enter.

### Firebase + Admin console rules

1. **Do NOT initialize Firebase on the public tool.** `firebase-init.js` has a hostname check at the top. Adding Firebase code elsewhere (in app.js, book-utils.js, etc.) would load Firebase SDK on booklister.org, violating the session-1 public-tool invariant. If you need Firebase state in the main tool, go through `window.LIBRARY_CONFIG` or the custom events, not direct SDK access.
2. **Do NOT break the IIFE/module layer separation.** app.js is IIFE; firebase-init.js, library-config.js, auth.js, and admin/admin.js are ES modules. Don't `import` from the IIFE files and don't add IIFE syntax to the module files.
3. **Do NOT widen Firestore rules without thinking through the access model.** The rules enforce a specific access story: super-admin has global access, library admins have scoped access to their library's memberships, staff can only read their own membership and their library's config. Widening any of these has security implications.
4. **The admin console is a separate app.** Code in `admin/` should not depend on anything in `assets/js/` (and vice versa). The two apps share the same Firestore project but nothing else. The admin console's sign-in flow is completely separate from the main tool's branded-library sign-in flow.
5. **Single-library-per-user is enforced by the data model** (memberships doc keyed by UID with a single libraryId field), not just by the rules. If you ever need multi-library support for a user, the schema changes from `libraryId: string` to `libraryIds: string[]` and the rule checks change from equality to `in`. Non-trivial but contained.

### Cross-File Dependencies

When editing one file, check these related files:

| If you change... | Also check... |
|-------------------|---------------|
| `config.js` constants | `book-utils.js` (uses CONFIG directly), `app.js` (uses CONFIG everywhere) |
| `book-utils.js` functions | `app.js` (calls BookUtils), `tests/book-utils.test.js` (must update tests) |
| Book object shape (fields) | `book-utils.js`, `app.js` serialization (`serializeState`/`applyState`), `app.js` `createBlankBook()` |
| Collage cover count logic | `book-utils.js` counting functions, `app.js` layout drawing functions, `app.js` extended collage mode functions |
| Font list | `config.js` FONTS array only — all dropdowns read from this single source. Removing/renaming a font also breaks any `CONFIG.LOOKS` entry that references it (tests/config.test.js enforces the link) |
| `CONFIG.LOOKS` catalog | `tests/config.test.js` (structure suite: fonts must exist in FONTS, layouts/positions/colors validated; its `LAYOUTS` list deliberately omits `honeycomb` and `jigsaw`, and `renderLookCoverCanvas` has no case for them, so a look using either needs both extended first), `app.js` applyLook/buildLookTitleStyles (consume the schema), `BookUtils.pickFeaturedLooks` (reads `months`). A look's `coverTitle.simple`/`lines` shapes mirror `serializeState()`'s `styles.coverTitle` — if that schema changes, looks change with it |
| `CONFIG.BYLINE_PREFIXES` | `book-utils.js` (`getBylinePrefixWords`/`getBylineOpenerWords`/`stripBylinePrefix`/`setBylinePrefix`/`getBylineLanguage` all read it), the drafter's output language (each entry's `language` is sent with every Magic button request, so a new word needs one, and `privacy.html` / `terms.html` describe the field), `app.js` `initBylinePrefixSelect()` (one option per entry) and `getAiDescription`'s author parse (strips the same words), `tests/config.test.js` (shape, no-duplicates, and the surname-particle guard on `opener`). Adding a word ships a new option and teaches the drafter parse in the same commit, which is the whole reason it is one list. **Decide `opener` deliberately**: on means the word may be matched mid-line as the tail of `Edited by` / `Escrito por`, and a surname particle with it on deletes the author's first name |
| The cover header's sizes (`#cover-font-size`, `#line-N-size`) | The boxes show the shown format's sizes. `styles.coverTitle.simple` / `.lines` always hold the bifold's; the tri-fold's typed ones are in `styles.coverTitle.trifoldSizesPt` (null: in proportion to the bifold's, `BookUtils.getHeaderSizes`). In `app.js` go through `captureHeaderSizes()` / `renderHeaderSizes()`. Starting sizes are `CONFIG.FORMATS[f].headerSizesPt`, and the bifold's must match index.html (config test) |
| The list text's type (the Title, Author and Description boxes of the Text & Styling tab) | The boxes show the shown format's. `styles.title` / `.author` / `.desc` always hold the bifold's; `styles.trifoldListStyles` holds only what was set on the tri-fold. The rest follows `BookUtils.getListStyles`: a font, color, bold or italic changed from the bifold's start carries over (`CONFIG.LIST_STYLES_CARRIED`), everything else is `CONFIG.FORMATS.trifold.listStyles` (its own web fonts since chunk 9.3; what to edit for another pick: docs/trifold/NOTES.md, 9.3). In `app.js` go through `captureListStyles()` / `renderListStyles()`. The bifold's `listStyles` must match index.html (config test). The QR text box is one setting for both formats |
| `getCoverTitleStyles()` output shape in `app.js` | `buildLookTitleStyles()` in `app.js` — the looks-preview twin that must produce the same field names for `drawTitleBarAt` |
| `CONFIG.FORMATS` (any size, limit, count or per-format option) | `extension/popup/popup.html` if `maxBooks` changes (the First buttons carry a copy; `tests/extension-popup.test.js` fails, and a new extension release has to follow), `styles.css` and `index.html` where they still hold the bifold's literal numbers (config tests tie them), `BookUtils`' format helpers, the tour's sample lists (`TOUR_SAMPLE_STATE`, `TOUR_TRIFOLD_BOOKS`: titles and stars; its step texts read the numbers), `tools/trifold-check/chunks/` (they assert the numbers), and the counts named on `about.html`, `extension.html` and in both READMEs. Changing a bifold entry needs the owner's word and a new baseline |
| `#format-control`, `#flap-panel`, `#inside-middle-panel`, `#fit-warning`, `#description-wrap-toggle`, or `TRIFOLD_ENABLED: true/false` as written in `config.js` | `tools/trifold-check/lib.mjs` and its chunk scripts (`configWithFlag` rewrites that exact text), `tour.js` (a step spotlights `#format-control`, and `formatsOffered` reads it), `preview-helper.js` |
| CSS class names or IDs | `app.js` (DOM queries), `tour.js` (spotlight targets), `styles.css` |
| Folio states or reactions | `folio.js` (definitions), `app.js` (triggers), `tour.js` (tour narration) |
| BooklistApp public API | `tour.js` (calls `enterTourMode`, `exitTourMode`, `applyState`, `generateCoverCollage`, `updateBackCoverVisibility`, `resetZoom`, `fitToWidth`, `showMobileViewFor`) |
| Header buttons in `index.html` (`.header-actions`) | `MOBILE_MENU_CONTROLS` in `app.js`: phones hide every header control except Generate PDF and More, so a new header button needs a menu entry to be reachable there. A tour step targeting a header control resolves to the More button on phones (`resolveStepTarget` in `tour.js`); give it a `phoneText`. See "Phone Layout" |
| Tour sample state (`TOUR_SAMPLE_STATE`, the bifold's; `tourSampleState()` makes the tri-fold's from it) | `tour.js` (embedded constant), must match `serializeState()` schema in `app.js`. `tools/og-image/build.mjs` also parses this literal out of `tour.js` by name to use as its state template, so renaming the constant breaks the share-image build |
| `#front-cover-panel` / `#inside-left-panel` / `#preview-area` IDs, or the `print-mode` class | `tools/og-image/build.mjs` screenshots those panels and toggles that class. It fails loudly rather than silently, but it does need updating |
| Quick Add IDs (`#quickAddBtn`, `#quick-add-tab-multi`, `#quick-add-multi-text`, `#quick-add-submit-btn`), `#list-name-input`, `#cover-title-input`, `#print-page-1` / `#print-page-2`, or the popup's `.first-n-btn` / `.tab[data-tab]` | `tools/store-images/build.mjs` drives those to stage the store screenshots. Like og-image it fails loudly. After a visible popup or app change, re-run `npm run build:store` and re-upload whichever images changed |
| `serializeState()` schema in `app.js` (saved state shape) | `applyState()` in `app.js` (must read every new field), `BookUtils.isDraftStateEffectivelyEmpty` in `book-utils.js` if the new field is user "content" (otherwise the draft-restored toast will silently suppress for drafts that contain only the new field), `tests/book-utils.test.js` (extend the `emptyState` helper + add a "returns false when X is set" case), `TOUR_SAMPLE_STATE` in `tour.js` |
| Firestore rules (`firestore.rules`) | `admin/admin.js` (writes it depends on), `library-config.js` (reads it depends on), `app.js` (the auth state driver in the library-config-ready handler). After editing rules, **manually deploy them** via the Firebase console (there's no CLI in this project) and run the Rules Playground on the "reference" cases before clicking Publish. |
| Library doc schema (`libraries/<id>` or `libraries-public/<id>`) | `admin/admin.js` (form + openLibraryModal + handleLibraryFormSubmit), `app.js` `applyLibraryConfig()`, `library-config.js` (if the schema has new fields the loader should handle). |
| Memberships doc schema | `admin/admin.js` (handleAddMembership, loadMemberships), `firestore.rules` `validMembershipFields()`, any new fields need to be added to the key whitelist. |
| Admin console auth state | `admin/admin.js` `resolveUserRole()` is the single source of truth for "super-admin | library-admin | none". If you add new roles, start there. |
| `assets/js/analytics.js` (what the beacon loads, or its host gate) | `privacy.html` — the "Analytics", "Cookies and tracking", and "Do Not Track" sections plus the CCPA paragraph describe this file's exact behavior to users, and both dates at the top need bumping. Also `privacy.html`'s branded-instance paragraph, which asserts the beacon doesn't run there. See "Constraints worth protecting" #6. |
| Adding a new user-facing HTML page at the repo root | `sitemap.xml`, the `.site-footer-nav` block AND the phone `.content-menu` link list on **every** other page (copy the whole `.content-menu` block into the new page's header), and the `<script src="assets/js/analytics.js">` line in the new page's `<head>` (the 7 current pages and `404.html` carry it; `admin/index.html` deliberately does not). `404.html` is not a footer-nav page, but its own root-relative footer and `.content-menu` lists need the new link too. Copy the header's inline `<svg class="logo-icon">` from an existing content page rather than adding the Font Awesome stylesheet back. If the page does end up with a cdnjs tag, run `npm run sri` so it gets an integrity hash like every other page's |
| Any local CSS or JS file an HTML page loads (`assets/css/*.css`, `assets/js/*.js`, `admin/admin.css`, `admin/admin.js`) | Run `npm run stamp` in the same commit. Every local `<link>` / `<script>` on all 9 pages carries a `?v=` token that is a hash of that file's contents (`tools/asset-version/stamp.mjs`), so browsers fetch a fresh copy after a deploy instead of pairing new markup with a stale cached asset; that is how a new disclosure's hint once rendered at plain paragraph size until a hard refresh. `tests/asset-version.test.js` recomputes every token and **fails when one no longer matches its file**, so a forgotten stamp shows up in `npm run test` (there is no CI, so only if the tests are run). A new local tag on any page is caught the same way. **`firebase-init.js` stays unversioned** (the tool's `UNVERSIONED` list): `auth.js` and `library-config.js` import it as `'./firebase-init.js'`, and a tag URL that differed would make the browser load it as a second module and initialize Firebase twice. A new page goes in the tool's `HTML_FILES` list |
| An inline `<script>` in `index.html`, or a new script source | `index.html` carries a `<meta http-equiv="Content-Security-Policy">` that restricts **only `script-src`**: `'self'`, cdnjs, the Cloudflare beacon, `www.gstatic.com` and `apis.google.com` (Firebase, branded instances; Firebase Auth itself loads `apis.google.com/js/api.js` on Safari and mobile), plus one `'sha256-...'` per inline script. **`npm run stamp` rewrites those hashes**, and `tests/asset-version.test.js` fails until it is run, because a stale hash makes the browser silently skip the script (on index.html that is the admin redirect and the branded-host check). A script from a new host needs adding to the policy by hand. Inline event handler attributes are blocked outright; wire handlers in JS. Images, fonts, styles and connections are deliberately left unrestricted. The content pages and `admin/` carry no CSP |
| A CDN version in any HTML file (Sortable, jsPDF, html2canvas, QRCode, Font Awesome) | Run `npm run sri` in the same commit. The `integrity` hash pins the exact bytes, so a bumped version with a stale hash means the browser blocks the resource and the tool breaks. `npm run sri -- --check` tells you whether the committed hashes are current |
| `extension/manifest.json` `version` | `extension/STORE_LISTING.md` "Release notes" section. Every version bump needs a matching new entry there; the stores ask for "what's new" text on each upload and STORE_LISTING.md is where that copy lives. Bumping without updating leaves you scrambling at submission time. |
| `extension/manifest.json` `background` block | `extension/build-zips.mjs` (the per-browser packager that strips `background.scripts` from the Chromium variant). If the background shape changes, eyeball that the strip still does the right thing. The script reads the canonical manifest and emits two zips to `dist/` via `npm run package:extension`: Firefox keeps both background keys, Chromium drops `scripts`. Edge's MV3 validator rejects `background.scripts`; Firefox AMO requires it; Chrome accepts either form. |

### Adding New Code

- **New constants** go in `config.js` inside the `CONFIG` object.
- **New pure/shared logic** goes in `book-utils.js` inside the `BookUtils` object, with tests in `tests/book-utils.test.js`.
- **New DOM/UI logic for the main tool** goes in `app.js` inside the main IIFE.
- **New Firebase-layer logic** goes in one of the ES module files (`firebase-init.js`, `library-config.js`, `auth.js`) depending on scope. Do not import Firebase SDK into `app.js` directly.
- **New admin console logic** goes in `admin/admin.js`. Don't couple admin code to main-tool code; the two apps share Firestore but nothing else.
- **Do not create new JS files in `assets/js/` without good reason** — the IIFE globals pattern means every new file adds a load-order dependency in `index.html`. The Firebase/admin ES module files are the intentional exception and should stay isolated to their own purpose.
- **Run `npm run lint` and `npm run test`** before committing. Both must pass.

## Forward-Looking Notes

These are features that aren't built yet but the current architecture is meant to accommodate. Capturing them here so future-you (or Claude) knows how the groundwork was intended to grow.

### Looks relaunch (built, currently dark)

Unlike everything else in this section, Looks is FULLY BUILT and shipped dark by deliberate product decision — the owner wants to revisit the feature before surfacing it, not rebuild it. Everything is live and tested behind `CONFIG.LOOKS_ENABLED: false`: the 9-look catalog, the seasonal chip strip, the gallery with real miniature-cover previews, sample-text injection, and the apply/undo machinery (see Key Functional Area 7). Relaunching is flipping the flag to `true` — nothing else is required, and the tour needs no changes either way (it never references Looks).

Ideas noted for the relaunch pass:
- Strip chips are flat gradient swatches while gallery cards are real cover renders; mini cover renders in the chips would unify the two surfaces.
- Revisit the starting catalog with real display-calendar experience (which seasonal looks earn their slot, what's missing).
- Per-library looks on branded instances (a "brand look" in the library's Firestore config) fit the existing data shape when wanted.

If the feature is instead abandoned someday, remove: `CONFIG.LOOKS*` (config.js + tests), the Looks section in app.js, `BookUtils.pickFeaturedLooks` (+ tests), `#looks-group`/`#looks-modal` markup, and the LOOKS CSS block — the serialized state schema is untouched by Looks, so removal can't affect saved files.

### Drag: five titles per page mid-drag (built, removed, may revisit)

While a title is dragged, the placeholder joins whatever page it is over, so that page briefly holds six blocks squeezed into five slots until the drop redistributes the list. In November 2026 a fix was built, tested and removed the same day at the owner's request, because it felt odd in use. The owner may come back to it.

**What was built** (commit `327d5a2`, reverted in `95cbb59`; `git show 327d5a2` has the code): `rebalancePanelsDuringDrag()`, called from Sortable's `onChange`, shifted blocks across page breaks without changing their order, so each inside page kept five and the mid-drag preview matched the drop exactly. Because that could move the placeholder itself onto the neighbouring page, an `onMove` guard refused any move that left the title at the same list position; without it Sortable hopped the placeholder back under the pointer and the blocks flickered on every pointer move. Tested clean: seven drags in every direction, five per page throughout, badges matching landings, no flicker while hovering.

**Why it felt odd**: near a page break the placeholder was no longer under the pointer. Hovering the top of the right page with a title that would land at 5 showed the placeholder at the bottom of the left page. Truthful, but it broke the expectation that the thing you are dragging sits where your hand is.

**Directions for a second try**, untried: keep the placeholder under the pointer and instead let the sixth block overflow the page visibly (faded, outside the sheet) rather than squeezing the five; or squeeze nothing and show the page break as a marker line with the overflow title's number; or rebalance only on drop but animate the shift so the jump is seen rather than surprising. Ask the owner which feel they want before building.

### Cloud booklist storage

The architecture is prepared for per-user cloud-saved booklists with library-wide sharing and folder organization. Concretely:
- Firebase Auth + the memberships collection already provide the identity fabric (user → library).
- The existing `serializeState()` / `applyState()` functions already produce a JSON-serializable state the same shape you'd save to Firestore.
- The existing `_extractImages()` / `_restoreImages()` pattern in `app.js` already separates image bytes from the state JSON, which is the split you'd need between Firestore (metadata) and Firebase Storage (image files).
- Firestore rules already enforce library-scoped access.

**What would need to change when the feature is built:**
- **Lift the "no Firebase Storage" session-1 constraint**. Image bytes won't fit in a Firestore document (1 MB limit per doc). Storage is the natural fit. The constraint was a starting-point decision, not a permanent architectural choice.
- Add a `libraries/<libraryId>/booklists/<booklistId>` subcollection for booklist metadata (name, folder string, ownerUid, createdAt, updatedAt, serialized state without image bytes, array of image refs).
- Extend `firestore.rules` with rules for the new subcollection: read by any library member, write by the owner or library admins.
- Build UI in the main tool: browse-library-booklists modal, save-to-cloud dialog, folder picker, progress indicators for Storage uploads. Additive, not replacing the existing file Load/Save workflow.

**Product decisions still pending:**
- Concurrent editing (last-write-wins vs soft lock vs CRDT)
- Ownership on staff removal (delete / transfer / leave orphaned)
- Per-library storage quotas
- Cross-library sharing (currently rules are strictly within-library)

### Shareable booklist links (explored August 2026, deferred)

Idea: give a booklist a URL so it can be shared instead of emailed. Explored in
depth and **deliberately not built** — the code is small, the permanent cost isn't.
Recorded so the analysis doesn't have to be re-derived.

**Measured sizes.** Rendered at the app's real dimensions and JPEG quality with
textured synthetic cover art, so conservative by maybe 20-40%:

| Artifact | Size |
|---|---|
| One PDF page @ 600 DPI (6600x5100, q0.92) | ~2.1 MB → a 2-page PDF is ~2-5 MB |
| Auto-generated collage cover, as base64 in JSON | ~1.8 MB |
| One print-res book cover (1600px), as base64 | ~176 KB |
| Full serialized state WITH 15 embedded covers | ~4.4 MB |
| Same state with images stripped | **~12 KB** |

The decisive number is Firestore's 1 MB per-document limit. The PDF doesn't fit, a
state-with-images doesn't fit, the collage cover alone doesn't fit. Only the
image-stripped state fits, and it fits with ~80x headroom. So any sharing feature is
either "store bytes somewhere that isn't Firestore" or "store the recipe and
re-render at view time."

**Three findings worth keeping if this is revisited:**

1. `#print-page-1` / `#print-page-2` live inside `index.html`'s preview markup and
   `exportPdf` screenshots those exact nodes. A share viewer must therefore be
   `index.html` in a mode (alongside the existing `?library=` param), NOT a separate
   page — a separate page would have to duplicate the entire preview DOM.
2. `preview-helper.js` already reads Firestore over plain REST (no SDK, no auth), and
   that exception is documented under "Constraints worth protecting" #1. A public
   viewer could read a share doc the same way without loading the Firebase SDK on the
   public domain.
3. `exportPdf` is not in the `BooklistApp` public API (`applyState` is). Exposing it,
   or swapping `pdf.save()` for `pdf.output('blob')`, is the only change the export
   path itself needs.

**Two variants, and the cheap one is not the obvious one:**

- *Share the PDF.* Store the blob at authoring time — the librarian's browser is
  already the renderer, so no rendering server is needed. Perfect fidelity, works on
  any device. Needs blob storage: Firebase Storage (lifts the session-1 constraint),
  or Cloudflare R2 (already on Cloudflare for Pages previews + Web Analytics; zero
  egress fees, but a new operational surface).
- *Share a mobile page.* 12 KB Firestore doc, viewer re-renders. Cheaper, no blob
  storage, no constraint lifted, and the better fit for the QR-code-on-a-printed-
  booklist case, which is the one use case with no existing workaround.

Generating the PDF in the **viewer's** browser was considered and rejected:
`PDF_CANVAS_SCALE` 6.25 means 6600x5100 = 33.7M pixels per page, and iOS Safari
capped canvas area at 16.7M, failing blank rather than erroring. **That cap is out
of date for current iPhones** (researched September 2026): WebKit's `maxCanvasArea`
in `Source/WebCore/html/CanvasBase.cpp` is now `8192 * 8192` = 67.1M px on
`PLATFORM(IOS_FAMILY)` (reportedly since iOS 18.0) and `16384 * 16384` elsewhere,
and the separate total-canvas-memory cap was deleted outright (commit 265628@main,
WebKit bug 195325). iOS 17 and earlier still hit 16.7M, and a low-memory phone can
still reload the tab under two ~135 MB page canvases. Android was not checked.
`exportPdf` now refuses to save a blank capture (see Key Functional Area 5), so a
device that fails says so instead of producing an empty PDF. Rendering in a
*viewer's* browser still means every visitor's device, including old ones.
Separately, a text-only share doc cannot rehydrate covers with no re-fetchable
source: extension-captured covers (base64 by design, so lists stay self-contained)
and any uploaded book cover, front cover, or custom QR image. Open Library
`cover_id`s and the branded-instance logo re-fetch fine.

**Why deferred.** `privacy.html` promises in eight separate places that booklist
content never leaves the browser, including the flat "no server that stores your
booklists." Hosting shares contradicts that sentence and converts Booklister from a
tool into a service: retention policy, orphan cleanup, a "my link broke" support
surface, a bill that scales with other people's use, user-generated content on the
domain, and a policy rewrite. Against that cost, a librarian wanting a colleague's
review already has the PDF in their Downloads folder, and email handles 2-5 MB
fine. LibraryAware, which did build this (`libraryaware.com/<orgId>/Files/Display/
<GUID>`, server-rendered to stored PDF + image renditions), tells users in its own
documentation to repoint share links at the catalog instead — their hosted view is a
coworker-review surface, not a patron destination.

**What would change the decision**: a library asking unprompted, describing a
workflow email doesn't cover. If that happens, find out which of the two variants
they mean before building — they point at different work.

### Description drafter (Apps Script): tuned October 2026, paused on purpose

The Magic button's Apps Script was moved to Claude Haiku 5.5 and tuned over about two weeks in October 2026, then deliberately paused. **The script's source is not in this repo, by the owner's decision**; the deployed Apps Script project is the only copy, and the test console it serves (the web app URL with no parameters) runs on the **same deployment** as the Magic button, so every "New version" deploy is live for library staff the moment it is made. This section records where it stands, what was learned, and the routes left open, so a return to it does not start from zero.

**Where it stands.** Every step runs on `claude-haiku-5-5` with effort set per step: gatekeeper high, three parallel writers medium, contradiction and grounding checks high, judge high, length revisions low (medium in the newest script, see "When a trim fails"), style checker medium but **off**. Search is Tavily (advanced depth, 19 curated book-review and publisher domains, open-web fallback only when the curated search returns nothing, six-hour cache of results and of the gatekeeper's PASS). The writer is told 42-45 words (`DRAFTER_DEFAULTS` here sends the same numbers); the script accepts 230-295 characters, and the 295 ceiling is the printed booklist's limit and must not move. A 45-second time budget stops optional polish (length retries, the style check) but never a fact-check, and cannot interrupt a call already in flight. Measured on test runs: about 11 seconds with the search cached, 16-25 seconds with a fresh one; about half a cent of model time per title plus about 1.6 cents per fresh search.

**Changes that fixed real faults, and should stay:**
- Revision prompts contradicted themselves ("your blurb is 45 words, under the minimum, expand to about 45 words, at most 47") while the system prompt repeated the 47-word hard limit. The model crammed longer words into the same count, spent about 3,500 output tokens, mostly thinking, on it, and broke Spanish grammar doing so. Revisions now convert the character band into words using the blurb's own characters per word, and are told to keep every sentence grammatical.
- The character floor (265) sat above what the writer's word target produces at 5.4-5.7 characters per word, so nearly every run paid for an expand revision. Lowering the floor to 230 removed that; the loop that had been two-thirds of each run's time now rarely runs.
- The writer's length rule ended "if you're near the limit and want to add another detail, STOP and write fewer specifics," which in practice deleted the stakes. It now says to use the room, spending it on the hook and then the stakes.
- Nothing in the pipeline asked whether a blurb would make anyone want the book. The writer now has a priority order (hook, then stakes that are this book's own, then flavor), the three drafts get different suggested openings they may drop on a thin source, and the judge asks which draft would most make a patron at a display pick the book up, counting book-specific detail for a blurb and sentences that could describe any book against it.

**Why it was paused.** The last rounds were turning one weak blurb into one new rule, and the writer obeyed each rule's letter while finding a new way around it (told not to list three themes or call the book a novel, it wrote "it asks what passion and loss will cost"). Blurbs on well-known English titles were good by then, usually needing at most one sentence of human edit, and that edit costs a librarian seconds while an automated fix costs complexity on every run. **The plan on return: collect real before-and-after edits from staff use over a few weeks, and change the drafter only for a fix that recurs across many real titles.** Do not resume by tuning against single test runs.

**Known weaknesses, in priority order:**
1. **Search quality** (the real weak link now). Results routinely carry noise: Goodreads edition listings, publisher-site template code, shopping carts, blurbs for the author's other books. Usually harmless, but on *Como agua para chocolate* (a Spanish title, which the English-language curated sites match only through edition pages) the noise was the whole source, the gatekeeper passed it because "a comedy of loves and missed connections" technically counts as a premise, and the result was a pleasant blurb with no characters and no plot. A less famous English title can hit the same wall; how often is unmeasured. Note also that the grounding check asks "is this detail in the source?", not "is it about this book?", so a detail borrowed from another title's blurb in the same results would pass it.
2. **Endings.** The last sentence is often the weakest, and most weak ones step back from the story to sum up the book: its themes or its qualities ("it asks what passion and loss will cost," "this short novel asks," "soon brings passion, loneliness, and loss," "every dribble and dunk carries a lesson about family"). Strong lines are about a person in a situation.
3. **Voice.** Blurbs describe books well but rarely sound like them.
4. **One unexplained 110-second stall**, seen once, never diagnosed. The Apps Script Executions page keeps each run's log (the script logs every step through `Logger.log`); read it if a stall recurs.

**Routes, if and when evidence calls for them** (roughly cheapest and best-evidenced first):
- *Search fallback on a gatekeeper NO.* When the gatekeeper rejects the curated results, run the open-web search and ask again; fail only if both are empty. About one extra search and a few seconds, only on titles that would otherwise fail or come out hollow. Pairs naturally with the next item.
- *Stricter gatekeeper.* Require the source to say who the story is about or what happens (for nonfiction, what it covers); mood and genre adjectives do not count. Raises the failure rate unless paired with the fallback. Open product question, undecided: for a famous title with a hollow source, is a pleasant contentless blurb or the "Couldn't draft" message (which tells staff to Shift+click and paste a summary) the better outcome?
- *Source cleaning.* Strip edition listings, template code and other-title blurbs before the writers see the source. Lowers input cost and closes the borrowed-detail gap in the grounding check. More code to maintain; worth it if real lists show noise causing errors, not just bulk.
- *Endings, lightest first:* one writer sentence ("write about the story, never make the book the subject of a sentence; tone words may describe story elements"); then the same as a judge criterion; then a seventh style-checker rule with the checker switched on by default (about 2 seconds and a twentieth of a cent when a blurb passes, about 10 seconds when it triggers a rewrite). Switching the checker on as it stands was tried on *Mrs. Caliban* and did not help: its rules match patterns, and the bad ending dodged them.
- *Separate grammar check on revisions.* Drafted and held in reserve: a small call alongside the fact-checks, failing back to the already-checked blurb. Only if broken sentences still appear in trims now that the revision prompts carry grammar rules.
- *Language-aware word targets.* English blurbs at 45 words use about 250 of the 295 characters; Spanish ones use more because the words are longer. A per-language target would let English fill the space. Needs a few Spanish runs' characters-per-word measured first.
- *Let staff choose between the drafts* (idea, December 26, 2026; not planned). The script already writes three drafts and checks them all, and in testing the judge often passed over a livelier one. Booklister could offer the others that passed, at no extra drafting cost. **The owner likes the idea and is hesitant**: it changes the interface, and it changes what the Magic button is, since today one press simply gives you a description. So if it is ever built, the press must stay exactly that, with the other versions behind something small that staff can ignore. To settle first: the script would have to send the other drafts (today it returns one), some would be over the length limit because only the chosen one is trimmed, and undo and saved files need an answer for the drafts not picked. Build it only if staff say they miss it; pressing the button again already gives a fresh draft.
- *Simplifications, if the code ever feels heavy:* retire the legacy `?title=&author=` plain-text mode of the script's `doGet` (the console replaced it); retire the style checker if it stays off; drop the writer angles if real lists show the three drafts converging anyway (they cost nothing, but on titles with one famous hook, such as *The Wee Free Men* or *Mrs. Caliban*, all three drafts opened the same way).

**Three improvements tried and turned down** (December 26, 2026). All three came from reading the script, not from staff edits, and the original won every comparison. Each title was drafted from the same cached search, one draft per setting, so this is a small test, but it pointed one way:

| Title | Setting tried | Against the original |
|---|---|---|
| *Mrs. Caliban* | all three | Worse: Dorothy named late, as if a second person; all three drafts ended on the same detail |
| *Mrs. Caliban* | fact check on pages only | Closer, but lost the humor and opened on the publisher's own wording |
| *Como agua para chocolate* (Spanish) | all three | Worse: two Spanish mistakes, Tita named late |
| *At Work: The Art of California Labor* | fact check on pages only | Worse: reworded publisher copy, barely mentioned the art, 303 characters |

- *Five blurbs from San Rafael's printed lists as the writer's examples* (in place of the one invented blurb), with a rule to end on something concrete. Never tried without the other two.
- *Page names on the search results*, so a passage about another book can be told apart. They came through properly; never tried alone.
- *Fact checks against the web pages only*, with the search service's AI summary shown to the writer as unverified. The gap it closes is real (a detail only the summary has counts as sourced, and one summary listed King Kong among authors), but no original draft repeated such a mistake. It also rejected "photographs" for *At Work*, which the library's own printed blurb uses, because the excerpts never say it.

The owner has a script with all three switched off, each with its own checkbox in the test console, plus the shorter tri-fold length (the console's Tri-fold box asks for it, with its own copy of 40 and 42: `TRIFOLD_WORDS` in the script, to change together with `FORMATS.trifold.drafterTarget`). **It is deployed** (owner, December 27, 2026). **What no version fixed**: the drafts summarize the plot and pass over the book's best hook even when the source has it (the love story in *Mrs. Caliban*, the twelve months and twelve recipes in *Como agua para chocolate*). *Como agua para chocolate* did come out with its characters and plot this time, in both versions. Start any new attempt from real staff edits, as above.

**A hook opening tried and turned down** (December 26, 2026). The prompts define the hook as the book's premise, and the three suggested openings (person, situation, world or threat) all lead to plot. So the second draft was asked to open with the most unusual thing about the book: its premise, how it is built, or how it was made. One run each: on *Nomadland* it opened with the reporter's van, on *Mrs. Caliban* it was the first draft ever to mention the romance (though not as its opening), on *Como agua para chocolate* it retold the plot. **The judge picked another draft all three times**, so no final description gained a hook. It stays in the script as a console checkbox, off for staff. The *Nomadland* draft also got a fact wrong and passed both checks: "lived in a camper van for three years", when the author's own bio says months, over a three-year project. The AI summary runs the two together, and so does one reader review, so this is the likeliest case yet of the gap described above. Tuning the judge next would be the one-rule-per-blurb circle again; wait for staff edits.

**Shorter descriptions on the tri-fold** (December 2026, chunk CP-G.2; `docs/trifold/DECISIONS.md` O25). On the tri-fold the tool sends 40 to 42 words instead of 42 to 45, and nothing else differs. A script with the matching change takes any `TARGET_WORDS_MAX` below its own default as a request for the shorter length and accepts 205 to 260 characters instead of 230 to 295; a request at the default does exactly what it did. Without it, the script answers the lower target in its usual range, so a tri-fold description can pass 260. The deployed script has it (owner, December 27, 2026). (An earlier version that wrote two descriptions per press was handed over the same day; this one replaces it.)

**When a trim fails** (December 26, 2026). On a real tri-fold run of *Nomadland* the judge picked a 269-character draft (limit 260), the first trim came back at 277 and the second was rejected as far too long, so 269 went out, though a 257-character draft had passed every check. The judge weighs appeal first and length only as a tie-break. The newest script handed to the owner has a safety net for this, on both formats: after failed trims it takes another first draft that passed both fact checks (and the style check, if on) and is the right length; with none, the old result stands. The same script runs trims at **medium** effort, not low: over three more tri-fold runs of *Nomadland* (235, 259 and 254 characters) the one trim needed was right the first time (269 to 254, about 4 seconds and a twentieth of a cent more). One trim is thin evidence, but Haiku 5.5's own guide says low effort is likelier to write reasoning into the reply.

**Coupling to remember:** the word target lives in two places (`CONFIG.DRAFTER_DEFAULTS` here and the script's fallback), so a change to either needs both, and `FORMATS.trifold.drafterTarget` has to stay below it or the script will not take it as the shorter length. Anything that changes what the tool sends to the script also changes the Magic button sentences in `privacy.html` and `terms.html`.

### ILS / library catalog integration

Per-library catalog integration to replace or supplement Open Library search, getting title + author + cover + call number + description from a library's own ILS. Splits into two cases by ILS capability:

**Easy case: ILS with an open search API + CORS.** The tool calls the library's endpoint directly from the browser. Supported by extending `libraries/<id>` with a `catalog` object:
```
libraries/sonoma {
  displayName, brandingImagePath,
  catalog: {
    type: "bibliocommons" | "aspen" | "custom",
    searchEndpoint: "https://catalog.sonoma.org/api/v1/search"
  }
}
```
`getBooks()` in `app.js` checks `LIBRARY_CONFIG.catalog` and dispatches to the right adapter. Each adapter is ~50 lines that knows one ILS's response format. Book renderers already accommodate optional fields like `callNumber` if present.

**Hard case: ILS with authentication, no CORS, or legacy protocols (SIP2, Z39.50).** The browser can't talk to these directly. Needs a proxy layer. Options, in order of preference for this project:

1. **Google Apps Script** (already used for the Magic description feature). Free, same operational pattern you already run. Store per-library ILS credentials in `PropertiesService.getScriptProperties()` keyed by libraryId, never in Firestore. Cold-start latency of 1-3 seconds on first hit after idle is the main downside. Recommended for starting out.
2. **Cloud Functions**. Lifts the session-1 "no Cloud Functions" constraint. Faster cold starts, better tooling, but adds a billing surface. Reserve for when Apps Script's quotas or latency become a real problem.
3. **A separate tiny service** on Cloudflare Workers / Deno Deploy / Fly.io. Keeps the Firebase-specific constraints intact but adds a new operational surface.

**Credentials security**: ILS API keys should NEVER live in Firestore, because library staff can read `libraries/<id>`. Keys live in whichever proxy you pick (Apps Script PropertiesService, Cloud Function environment variables, etc.), not on the client.

**Manual enrichment fallback**: for libraries whose ILS can't be integrated for any of the reasons above, keep the Open Library-based search and let library staff hand-edit call numbers and descriptions on each book entry. Lower automation, zero infrastructure requirement.

### Multi-library users

Currently each user can belong to exactly one library (memberships doc keyed by UID with a single `libraryId` field). If a staff member works at two branches that each have a Booklister instance, they need two separate accounts.

To support multi-library users later: change the memberships schema from `libraryId: string` to `libraryIds: string[]`, update `firestore.rules` to use `request.auth.uid in` checks against the array instead of equality, update the admin UI to let super-admins add/remove libraryIds from a user's memberships. Non-trivial migration but contained to the memberships collection + a few rules + a few admin UI lines.

### Per-library admin delegation beyond staff roster

Currently library admins can only manage their library's memberships. They cannot edit the library's display name, branding path, or any other config — those are super-admin-only. If libraries ever ask to self-manage branding changes (e.g., "we got a new logo, let us update it ourselves"), this expands. Implementation path: extend the library-admin UI to include (some of) the library config fields, update Firestore rules to allow library-admin writes to specific fields (rules can do partial-field update validation, it's verbose but possible), build a "changes go into effect on next load" model so the admin can preview before committing.

Not urgent at the current scale.

### Constraints worth protecting going forward

These are the architectural invariants that have earned their keep. Breaking any of them should be a deliberate decision, not a side effect of another change.

1. **The public tool at `booklister.org` stays unauthenticated and Firebase-free.** No Firebase SDK ever loaded, no accounts, no sign-in, no network traffic to gstatic or firebasestore on the public domain. Everything about the public tool's *work product* stays in the browser: no booklist content, no typed text, no uploaded image, and no exported file ever leaves the user's machine. (This is not the same as "the public site makes no requests about the visit" — see constraint 6 below. The work-product guarantee is the one that must never bend.) Cloudflare Pages preview hosts (`*.pages.dev`) fall under the same rule with **one documented exception**: `preview-helper.js` makes a single Firestore REST call (no SDK, no auth, just a `fetch` to `firestore.googleapis.com/v1/projects/.../documents/libraries-public`) to populate the preview mode-picker chip's library dropdown with a live list. This violation was deliberate, made because the alternative (a hardcoded library list maintained by hand in the chip's source) goes stale every time a public-branded library is added or renamed, and the freshness was judged worth one cheap REST call **on previews only**. The call is gated by the chip's `endsWith('.pages.dev')` self-check at the top of the IIFE, so production booklister.org still makes zero Firebase requests. If a future change needs to extend this — e.g., reading another public collection from previews — document it here and keep the production-host check at the top of the gating module.
2. **The tool state is serializable through `serializeState()` / `applyState()`.** Any new storage backend (IndexedDB, file, cloud, whatever) goes through this same pair of functions. Don't couple new features to IndexedDB directly.
3. **IIFE layer and ES module layer stay separated.** Main tool is IIFE + globals. Firebase layer and admin console are ES modules. No cross-imports. Communication via `window.*` globals and custom events.
4. **Firestore rules are the security boundary.** The admin UI enforces the same access model client-side for UX purposes (buttons are hidden when you can't perform the action), but the rules are what actually protect data. Never weaken rules based on "the UI prevents this anyway."
5. **Manual deployment of Firestore rules.** `firestore.rules` is the source of truth in the repo; to deploy it, copy the contents into Firebase Console → Firestore → Rules → Publish. There is no CLI. This is intentional (session-1 constraint: no build step, no tooling). After any rules change, verify via the Rules Playground on the reference cases before clicking Publish.
6. **Analytics run on the public production host only, and the privacy policy is the spec.** `analytics.js` injects the Cloudflare Web Analytics beacon (cookieless: no cookies, no localStorage, no fingerprint, no visitor ID, no retained IP) and self-gates to `booklister.org` / `www.booklister.org`. It must never run on a branded library subdomain: `privacy.html` promises libraries that their instances carry no usage analytics and no telemetry, and that gate is the only thing making the promise true. It also stays off `*.pages.dev` and localhost so dev traffic doesn't pollute production numbers, and off `admin/` entirely. **The "Analytics" section of `privacy.html` is a user-facing description of exactly what this file loads** — if you change the beacon, add a second analytics provider, widen the host gate, or start collecting anything event-shaped, that section, the "Cookies and tracking" section, the "Do Not Track" section, and the CCPA paragraph all have to change in the same commit, along with both dates at the top of the page. Adding analytics to a branded instance is not a code change, it is a policy change: talk to the library first. Do NOT treat the beacon as free to sprinkle onto new pages — every page carrying it is a page whose visits are counted, and the privacy policy enumerates the scope.
