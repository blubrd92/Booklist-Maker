# Tri-fold build notes

What the next chunk needs to know: surprises, traps found in the code,
invariants a chunk established. Newest last. Keep each note to a few lines
and name the chunk. What anyone changing the code needs was folded into
CLAUDE.md ("Formats: bifold and tri-fold") in chunk 8.1; this file keeps the
detail. Everything offered to the owner is in one list at the end, "Suggested
for the owner".

## From planning

- `BooklistApp` is a top-level `const` in app.js: a global name, but not a
  property of `window`. In `page.evaluate`, test `typeof BooklistApp`, not
  `window.BooklistApp`.
- Fields in sidebar tabs that aren't open (the cover header, the QR URL) are
  hidden, so Playwright's `fill` refuses them. Use `setFieldValue` from
  `tools/trifold-check/lib.mjs`.
- Hovering a title reveals its controls, so screenshots depend on where the
  pointer is. `captureScreen` parks it at (0, 0) first.
- `.print-mode .panel { padding: 24px }` outranks `.book-panel`; the bifold's
  27 px descender buffer needed its own print-mode rule (commit 5eba452).
  The tri-fold's padding rules need the same care.
- The cloud environment reaches cdnjs (for jsPDF and html2canvas) but not
  Google Fonts or Firebase. Text renders in fallback faces, which is what
  the bifold baseline was drawn with; branded sign-in can't run here.

## 1.1

- `CONFIG.FORMATS.bifold|trifold` drives the pages, title placement and
  limits, title blocks and back panel, almost always through `BookUtils`
  (`getPageLayout`, `getTitlePanels`, `getMaxBooks`, `getTitleBlockLayout`,
  `getBackPanelLayout`...). Not read by the app: `titleLastPaddingBottomPx`,
  which styles.css holds. The old constants
  (`TOTAL_SLOTS` 15, `MAX_BOOKS_*`, `COVER_THUMB_*`...; `COLLAGE_*_IN` went
  in 6.1) are still there for the code and tests that use them. Panel ids in the table
  have no `#`. `maxBooks[n]` is the limit with n back elements.
- Size a collage canvas from `collageCanvas.widthPx`, not inches x DPI (1912.5
  trap; decision A1).
- tests/config.test.js checks the bifold entry against literal px values in
  styles.css (`.panel`, `.book-panel`, `.cover-uploader`, `.list-item`,
  `.list-item-details`, `.qr-code-container`, `.qr-code-uploader`,
  `#qr-code-canvas`, `.custom-uploader`, `#front-cover-uploader`) and the
  upload hints in index.html. Moving one into a CSS variable fails that
  test: repoint it, don't drop it.
- `BookUtils.isTrifoldAvailable({ enabled, hostname, search, remembered })`
  takes `CONFIG.TRIFOLD_ENABLED`, `window.location.hostname` / `.search` and,
  on `*.pages.dev` only, the preview chip's stored choice (localStorage
  `CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY`, `'1'` / `'0'` / null).

## 1.2

- `#preview-area[data-format]` is the format marker (`bifold` / `trifold`),
  always set. In app.js read the format with `getFormat()`; never read
  `_savedFormat` for rendering (it can be 'trifold' where the tri-fold is
  unavailable, which must render as bifold). `setFormatState(v)` records +
  marks without rendering; `setFormat(v)` is the switch path and calls
  `renderBooklist()`: extend it when switching needs more re-rendering.
- `applyState` calls `setFormatState` before its render; `enterTourMode`
  records the format on screen before its blank reset (bifold always, until
  10.2) and `exitTourMode`'s `applyState`
  restores. `BookUtils.resolveFormat(value, available)` -> `{saved, shown}`.
- Acceptance helpers added to lib.mjs: `saveBooklist(page)` (parsed Save
  download) and `loadBooklist(page, state)` (through the Load input).
- Any styles.css edit restamps 8 pages, privacy.html, terms.html and
  404.html included (only their `?v=` token changes; no policy text).

## 1.3

- `#flap-panel` and `#inside-middle-panel` are in index.html with `hidden`
  and `.book-panel` (so the 24/27 padding, print mode included, comes from
  the existing rules). `.page > .panel[hidden] { display: none }` beats
  `.book-panel`'s flex; don't add an id rule with `display` on them.
- `applyPageLayout(format)` (app.js, called from `setFormatState`) sets every
  panel's inline width from `BookUtils.getPageLayout` (bifold panels now
  carry `width: 528px` inline, identical to the 50% rule), hides the other
  format's panels, shows the centre `.page-divider` only where a fold is at
  the page centre, and creates `.fold-line` divs for the other folds.
- Nothing sizes the contents yet: tri-fold titles (480 px blocks), the QR
  block, the logo box and the front cover uploader (480 px) overflow their
  354 px panels. Titles are still placed by the bifold's 5-per-panel logic.
- New lib.mjs helpers: `measurePageLayout(page, { printMode })` (panels,
  padding, content widths and fold lines in sheet px, zoom-independent) and
  `countPdfPages(bytes)`. eslint now ignores `tools/trifold-check/out/`
  (a leftover gitignored probe there failed lint).

## 2.1

- `myBooklist` always holds `CONFIG.LIST_SLOTS` (20): `BookUtils.padBooklist`
  in `initializeBooklist` and `applyState`. A format's slots are its
  `maxBooks[0]` (`BookUtils.getFormatSlotCount`); in app.js
  `getFormatBooks()` is that slice. `renderBooklist` renders only it, and
  starring, cover counts, the collage, the extras grid, the title/byline
  transforms, the phone count badge and Folio's context walk it. Anything
  new that stars, counts or gathers covers must use it too.
- Indices are shared: `getFormatBooks()[i] === myBooklist[i]`, so the
  `index < MAX_BOOKS` blank-slot searches and reorder splices stay on
  `myBooklist`; slots past the format are never touched by them.
- Titles a format hides keep their star as saved (A6): `applyState`'s
  star cap and the 12-count unstar loop count only the format's slots. So
  switching a bifold list to the tri-fold can leave more stars than its
  cover count (12 shown + 5 hidden = 17 in the 2.1 script). (6.2: a reload
  there keeps them all; the cap is only for files from before 6.2.)
- In 2.1 the tri-fold renders all 20 blocks with the bifold's placement
  (slots 11-20 in the back panel, 3-5 of them shown) and `MAX_BOOKS` is still
  the bifold's 13-15. 2.2 replaces both.
- Search-add: a result whose key a hidden slot already holds is offered as
  "Add" and the new copy gets `<key>#<uuid>`, keeping keys unique (Sortable's
  `onEnd` and the drafter find titles by key) (A7). Result buttons keep the
  plain work key in `data-book-key`; every "is this result in the list"
  check (card render, add/remove, `handleDeleteBook`'s button reset) goes
  through `BookUtils.keyMatchesWork` / `workKeyOf`, never `===`.
- A format change re-marks every search result button
  (`syncResultButtonsToFormat`, from `setFormat` and from `applyState` when
  the state's format differs, which covers undo/redo, Load and the tour's
  exit). The checkmark stays while another copy is still in the format's
  slots (the tri-fold can show a copy and its once-hidden twin).
- `setFormat` now also re-renders the extras grid and its count.
- lib.mjs: `makeSolidCovers(page, colors)` and `bookEntry(i, opts)` build
  hand-made `.booklist` fixtures (load them with `loadBooklist`).
- (added in 2.4) "Clear content, keep styles" (`clearContentKeepStyles`)
  is the one path that does touch hidden titles 16-20: it applies a state
  with `books: []`, which pads to 20 blank slots, so it blanks them along
  with the shown ones (A6). Left as is; undo restores them.
- The 1.3 verifier's "tri-fold reloads as bifold" probe reloaded inside the
  400 ms autosave debounce; past it (with `?trifold=1`) the draft reopens as
  a tri-fold, as 1.2.mjs already checks.

## 2.2

- Placement, back-slot count and `MAX_BOOKS` all come from `CONFIG.FORMATS`
  through `BookUtils.getTitlePanels(f)` (`{id, start, slots, back}` in title
  order), `getMaxBooks(f, n)` and `getBackTitleSlots(f, n)` (n = shown QR
  block + logo, `countBackElements`). In app.js: `getTitlePanelElements()`
  (the format's title panels as elements, list order), `updateMaxBooks()`
  (called from `handleLayoutChange` and `setFormatState`, so a switch,
  applyState and the tour's reset all set the limit).
- `getListItemsInOrder()` now walks the format's title order, so Sortable's
  `onEnd`, the arrow-key focus and `renumberListItems` already follow the
  tri-fold. Sortable is still created only on the bifold's three panels;
  the flap and middle get it in 2.3, as does the controls-right rule
  (today only `#inside-right-panel`, in both formats).
- `renderBooklist` empties every format's title panels
  (`ALL_TITLE_PANEL_IDS`), so a switch leaves no blocks behind.
- Like the bifold, a QR / logo toggle changes `MAX_BOOKS` without a
  re-render, so the position box's `max` keeps the old limit until the
  next render (pre-existing; 2.2.mjs reads it right after a Load).

## 2.3

- Sortable is created on every panel in `ALL_TITLE_PANEL_IDS` (the
  bifold's three plus the flap and middle), once, at init. A panel the
  format hides is `display: none` but still a Sortable, and Sortable's
  empty-list detection ignores visibility: its 0 x 0 box at the window's
  top-left corner took a title dragged there (reviewer, 2.3). Sortable's
  `onMove` now refuses any panel outside `getTitlePanelElements()`, and
  `onEnd` re-renders without an undo step if the item still ends up
  outside them. Any new Sortable on a panel that can hide needs the same. The controls side
  is `controlsGoRight(panel)` (app.js) over `BookUtils.isControlsRightPanel`
  (last panel of its page: the inside right in both formats, A8), used by
  `createListItemControls` and Sortable's `onChange`.
- A cross-panel drop that keeps the order (title 16 dropped at the top of
  the back) shows 16 mid-drag, pushes no undo step and re-renders it back
  at the foot of the flap, as the bifold does with 10 and its back.
- lib.mjs: `TITLE_PANEL_IDS`, `readTitlePanels(page)` (shown blocks per
  panel: title, number, controls side) and `dragTitle(page, from, to)`
  (real pointer drag by the handle; returns the placeholder's panel and
  live number and every live number just before the drop). Use a
  1600 x 2000 viewport so both pages are on screen and no drag scrolls.
  `dragTitle` also takes `via: [{ x, y }]` waypoints and a `{ x, y }`
  drop point; it parks the pointer at (0, 0) only after the drop.
- Tri-fold blocks still overflow their 306 px content (480 px of cover
  and text) until 4.x; `dragTitle` aims at the cover side of the target
  block (dx 0.15), which is inside its own panel. (Since 4.2 the blocks
  fit their content box; either side works.)
- A title dragged past blank slots lands where dropped and the blanks stay
  behind it (7-title tri-fold, T1 to the inside right lands at 9, blanks
  7-8), the same as the bifold (3 titles, T1 to the inside right lands at
  5, blanks 3-4). Neither format compacts a list on a drag.

## 2.4

- No app change was needed: `setFormat` re-renders from the 20 slots, so a
  switch never loses a title, and the phone sheet, its "N of M" (`MAX_BOOKS`)
  and Up / Down (`handleBookReorder`) already follow the tri-fold. 2.4.mjs
  proves the round trip (the saved books are identical after tri-fold ->
  bifold -> reload -> tri-fold) and the phone flow at 390 px.
- Counts that include titles hidden behind the QR block and logo are the
  bifold's own behavior and were kept: after an 18-title tri-fold switches
  to the bifold (limit 13), Folio's context reads `bookCount` 15 and the
  phone's Preview badge says 15 while 13 show (a 15-title bifold turning
  the QR code on does the same).
- lib.mjs: `openApp(..., { initScript })` (runs before page scripts, on
  reloads too), `FOLIO_CONTEXT_PROBE` + `readFolioContext(page)` (Folio's
  live context; folio.js has no getter), and `measurePreviewFit(page,
  { skip })` (pages' edges and anything past `.main-content`'s right edge).

## 3.1

- The back's QR block, code and logo box are sized inline by
  `applyBackPanelLayout(format)` (end of `applyPageLayout`) from
  `BookUtils.getBackPanelLayout(f)` (`{qrBlock, qrCodePx, qrGapPx,
  qrPlaceholderFontPt, logoBox}`), in both formats; the bifold gets its
  CSS values, so styles.css still holds them for the config tests. Display
  stays with `updateBackCoverVisibility` (inline on the same elements).
- The back's padding (24, or 27 via `#back-cover-panel.all-books` when
  QR and logo are off) and its even spread needed no change: the tri-fold
  back is the same element and rules. Its id keeps the 27 in print mode.
- The empty QR blurb's hint takes `--qr-placeholder-font-size` (8 pt on
  the tri-fold, unset on the bifold; A11).
- lib.mjs: `measureBackPanel(page, { printMode })` (pieces in sheet px,
  gaps, space above / below, QR code box and image, blurb overflow, and
  each title's `contentBottom`: where its text column ends, which passes
  the block's bottom when the panel squeezes it).

## 3.2

- Both logos live in `_brandingLogos` (`{bifold, trifold}`, app.js); the
  one uploader shows `BookUtils.pickBrandingLogo(logos, getFormat())`
  through `renderBrandingLogo()` (called from `setFormatState`, so every
  switch, applyState and the tour's reset re-render it). The uploader
  stays the truth for the format on screen (the tour writes its img
  directly): read through `captureShownBranding()` first, which skips the
  tri-fold's fallback (`_brandingShowsFallback`, `.is-fallback`). Write a
  logo with `setBrandingLogo(format, src)`, never the img.
- Saved as `images.brandingTrifold` + `brandingTrifoldIsLibraryDefault`;
  `_mapStateImageFields`, `_extractImages` and `_restoreImages` carry it.
- `libraryBrandingPath(format)` reads `brandingImagePath` /
  `brandingImagePathTrifold`; serializeState's flags and Use Default use
  it already. For 3.3: `applyLibraryConfig` still applies only the bifold
  path (to `_brandingLogos.bifold` when empty); add the tri-fold one there.
- Each format's empty-box size hint (`.logo-size-hint` spans) is written
  by `applyBackPanelLayout` from `logoUploadHint` via
  `BookUtils.formatUploadHint`. lib.mjs: `readLogo(page, { printMode })`,
  and `uploadGenerated` is exported (takes a `color`).

## 3.3

- `applyLibraryConfig` fills `_brandingLogos.trifold` from
  `brandingImagePathTrifold` where empty and adds
  `body.has-library-branding-trifold` (Use Default over the fallback, A14).
  Fill-if-empty, like the bifold, so draft restore vs. config order decides
  (A15). The admin form writes the field only when "Has a tri-fold logo"
  is checked (`trifoldBrandingPathFromId` in admin.js).
- lib.mjs: `dispatchLibraryConfig(page, config, id)` (3.2 uses it too),
  `openAdminConsole(browser, origin, { docs })` (the real admin.js signed
  in as a super-admin over stubbed gstatic Firebase modules served by
  `context.route`; Firestore is an in-page map) and `readSetDocCalls(page)`.
- `assets/img/libraries/test/logo-trifold.png` (1900 x 900) is the test
  library's tri-fold logo. A real branded sign-in was not run.
- A fresh `openApp(..., '?trifold=1')` opens in the bifold; switch first.

## 4.1

- Wrapping is the class `.wraps-description` on `.list-item`, set by
  `createListItem` and toggled live by `applyDescriptionWrap()` (called
  from `setFormatState`) from `isDescriptionWrapOn()` =
  `BookUtils.wrapsDescription(_descriptionWrap, getFormat(), available)`:
  never where the tri-fold is unavailable. Saved as `ui.descriptionWrap`
  `{ bifold, trifold }` (`BookUtils.readDescriptionWrap` fills defaults
  from `wrapDescriptionDefault`). CSS floats the cover box; nothing in the
  flex layout changed, so wrap-off is today's block exactly.
- Title and author now sit in `.list-item-heading` (`display: contents`
  unless wrapping, then a BFC so both stay beside the box). Their parent
  is no longer `.list-item-details`.
- `updateBackCoverVisibility` sets shown back titles' inline display to
  `''`, not `'flex'` (an inline flex beat the wrap's `flow-root`).
- The style-group input sweep (`select, input` in each
  `[data-style-group]`) skips `#description-wrap-toggle`, which takes its
  undo step from `bindPreChangeCapture`; a new non-style input in a style
  box needs the same exclusion or it gets two undo steps.
- lib.mjs: `measureTitleBlocks(page, { printMode })` (every shown block in
  title order: block, cover box, title/author boxes, description text
  lines, controls, in sheet px).
- With the bifold's 110 x 132 box, wrapping fits 3 maximum-description
  titles plus a QR block or logo on the tri-fold back (~11 px spare), so
  3.1.mjs's PENDING_4X now covers only the 4-title case (52.4 px short).
  (4.2: the 95 x 114 box fits it, 15 px spare; PENDING_4X is gone.)

## 4.2

- The title block's size comes from `CONFIG.FORMATS` through
  `BookUtils.getTitleBlockLayout(f)` (`{coverBox, minHeightPx, gapPx,
  textColumnPx}`) and `applyTitleBlockLayout(format)` (end of
  `applyPageLayout`), which sets `--title-cover-w/-h`,
  `--title-block-min-h`, `--title-block-gap` and `--title-text-column` on
  `<body>` for both formats. styles.css reads them in rules after the
  wrap block, with the bifold's values as fallbacks; the original
  `.list-item`, `.cover-uploader` and `.list-item-details` rules keep
  their literal px (tests/config.test.js reads them). On `<body>` so the
  drag copy (`body > .list-item.sortable-fallback`) matches. The
  tri-fold column is `0px` + flex-grow = the rest of the panel.
- Tri-fold blocks now sit inside their 306 / 300 px content box, so
  nothing overflows into the next panel; `dragTitle` can aim at a
  block's text side (`at: { dx: 0.8 }`).
- lib.mjs: `measureTitleBlocks` also returns `descBox`, `boxInner`,
  `img` (with natural size), `textBottom` (lowest field bottom) and
  `panelContent`; `dragTitle` returns `copy` (the drag copy's cover box);
  `SPEC_LONGEST_DESCRIPTION` is the mockup's 285-character text.
- Fit (A18): with `SAMPLE_DESCRIPTIONS[3]` (293 chars) and lib.mjs's
  unflipped `By Last, First - CALL` lines (case c2, a test fixture: the
  app writes such lines only for multi-comma or hand-typed authors), the
  inside left is 22 px short and its text runs 5.8 px into the next
  block. The cause is the c2 author lines: with the app's `By Name - CALL`
  lines (case c) the same panel, with the same two two-line titles, is
  only 4.4 px short. Use that fixture (4.2.mjs `fitState` with
  `LONG_DESCRIPTION` and no byline) as 4.3's overfull case; 4.2.mjs pins
  it, screen and print, as: inside left over 10 px short, author lines
  taller there than (c)'s, same two-line title count as (c). A warning
  that changes the layout must update those checks.
- (9.3) The numbers above are for the type until then; the new one gives
  every case room (A46), and c2 lives in 4.3.mjs.
- Owner's answer on the fit (A18): keep the current sizes, rely on
  4.3's fit warning, decide at Checkpoint C with paper in hand. So 4.3's
  warning is the only guard against overfull panels until then.

## 4.3

- The fit warning (A19) lives in app.js's "Fit warning" section:
  `initFitWarning` (init; returns where the tri-fold is unavailable, so
  nothing runs on booklister.org), `observePanelFit` (re-observes the
  title panels, their children and their `.editable-field`s; called from
  `renderBooklist`), `scheduleFitCheck` (`FIT_CHECK_DELAY_MS`, then a
  frame) and `checkPanelFit`. It skips print mode and mid-drag; the
  export's `finally` and Sortable's `onEnd` reschedule it.
- The check toggles `.fit-measuring` (no flex-shrink) and sets the
  preview's zoom to 1 for one synchronous measurement, restoring zoom
  and `.main-content`'s scroll. Anything reading layout in a
  ResizeObserver or MutationObserver on the preview may see neither,
  since nothing paints in between; keep it that way.
- Panels carry `.is-overfull` and `data-fit-over-px` (sheet px over) while
  too full. `CONFIG.FORMATS` panels gained `name` (`BookUtils.getPanelName`);
  `BookUtils.getPanelFit` / `formatFitWarning` are the pure halves.
- lib.mjs: the fit fixtures moved out of 4.2.mjs (`LONG_DESCRIPTION`,
  `plainByline`, `appByline`, `COVER_SHAPES`, `shapedCovers`,
  `listState`, `fitState`, `panelFit`), plus `readFitWarning(page)`.
  4.3.mjs's reference adds the back's QR block and logo at their
  `getBackPanelLayout` heights to 4.2's `panelFit` (which counts titles
  only); the script allows 0.5 px between the two, and they matched to
  0.1 px in every case run.
- 4.4: the PDF must stay free of the outline; 4.3.mjs pins that the PDF
  page images are identical with and without it.
- The warning and the hint share `.toolbar-status` (a one-cell grid;
  `display: contents` without the format switch). The warning must
  never size that cell (`contain: size`) or the sheet jumps while
  typing; 4.3.mjs pins `#print-page-1`'s top across appear / clear.
  `readFitWarning` counts a `visibility: hidden` hint as not shown.
  Don't let `.toolbar-status` grow (it moves the switch and hint;
  `toolbarBoxes` in lib.mjs pins the pre-4.3 layout).
- Where the hint wraps (769-899 px windows), the warning wraps into the
  same box: `container: fit-warning / size` plus `@container` rules
  (`line-clamp` 2, 3). Rules inside them need the base rule's
  specificity (`.toolbar-fit-warning #fit-warning-text`). Phones reset
  `container-type`, since their row grows. `readFitWarning`'s `uncut`
  measures the ellipsis and counts a name under it as cut.
- `#fit-status` needs its own `position: absolute`: `[aria-live] {
  position: relative }` beats `.sr-only` by order, and an in-flow 1 px
  box with -1 px margins lifted the whole page 1 px (`#reorder-status`
  still does that, at HEAD and in the bifold baseline; left alone).

## 4.4

- No app change: html2canvas draws wrapped blocks where the browser lays
  them out (A20). It draws every text line 0.3 to 1.6 px lower than the
  browser does (median ~0.9 px), in the bifold too; that is the floor
  4.4.mjs measures against, live, from a bifold export.
- lib.mjs: `capturePdf(page, { shrink, smoothing, beforeCapture })`:
  `beforeCapture(id)` runs in Node just before html2canvas captures each
  page (print mode, zoom 1, the export's hiding applied), for screenshots
  and measurements of exactly what the PDF draws; `smoothing: 'high'`
  for an averaged shrink (leave it unset for check.mjs, whose baseline
  was drawn without it). `shrink` is now read per call (it used to stick
  at the first call's value). New: `measureTextLines(page)` (every line
  of every shown title block, sheet px per page), `inkLines(page, png,
  lines)` (where each line's ink sits in an image) and
  `compareShrunk(page, a, b, { width })`.
- (4.4, round 2) Every 4.4.mjs limit is read from the live bifold
  export, the downscaled one included (reference largest + 12). lib.mjs:
  `inkLines` also returns `mass` (a line's total darkness, steady under
  sub-pixel shifts, unlike `ink`); `editPng(page, png, ops)` plants
  faults (shift or fill a rectangle, sheet px) to prove a check bites.
- The export ignores the editor's zoom (4.4.mjs pins identical PDF
  images from zoom 0.5 and the fit zoom); a later chunk that changes the
  front cover or the back can reuse 4.4.mjs's `exportAndRead` pattern.

## 5.1

- The print kit is `tools/trifold-check/print-kit.mjs` (`buildPrintKit({
  outDir })`; the CLI writes `out/print-kit/`, which is gitignored): three
  PDFs from the real Generate PDF, each with its `.booklist` and PNG
  previews (2x sheet), `checklist.pdf` / `.md` and `kit.json` (what was
  measured just before each export). 5.1.mjs builds its own copy in
  `out/5.1-kit/`. Rebuild the kit after any change the owner should
  re-print (A21); the CLI exits 1 on page errors or a wrong front cover
  (`kitProblems`). Every number in the checklist comes from the measured
  facts, so a changed CONFIG.FORMATS value needs only a rebuild.
- check.mjs now clears only the top-level PNGs in `out/`, so
  `check:bifold` no longer deletes `out/print-kit/` or chunk folders.
- (6.1) The kit's stand-in front cover is gone: every cover is Create
  Cover. The kit the owner has (Checkpoint C) still carries it (A22).
- `debouncedCoverRegen` regenerates whenever the front cover box holds an
  image when its 350 ms timer fires, whoever put it there. A cover
  uploaded within 350 ms of a cover header edit is replaced by a collage.
  Settle before uploading in scripts. A Load whose file has no front
  cover clears the box and rebuilds only if the file's
  `frontCoverIsAutoGenerated` is true (checked in 5.1's fix round: no
  Load bug there).
- A QR code is proven generated by `#qr-code-uploader.has-generated-qr`
  plus `#qr-code-canvas`'s `title` (QRCode.js sets it to the encoded
  text). Its size on the sheet proves nothing: the placeholder image has
  the same box. print-kit.mjs's `readQrState` reads both.
- lib.mjs: `uploadDataUrl(page, input, dataUrl)`, `inkByRegion(page, png,
  regions)` (share of dark pixels per region) and `pdfMediaBoxes(bytes)`.

## CP-B.1

- `updateExportLocks()` (start and end of `exportPdf`) disables the format
  switch, Undo, Redo and Load; `undo`, `redo`, `_undoNow`, `_redoNow` and
  the Load handler check `isExportingPdf` too. Anything new that replaces
  the whole state needs the same check. Never enable the format radios
  directly: call `updateFormatControlLock()`, which knows about the tour
  and the export.
- The fit check: the QR blurb's box never changes size, so no observer
  sees its text change. Three extra triggers cover it: `input` on the
  preview, `document.fonts` `loadingdone`, and the end of `applyStyles`.
  `data-fit-blurb-px` (blurb past its limit) sits beside
  `data-fit-over-px`; a panel can carry either or both.
  `getBlurbFit` works from heights and the even gap rather than from the
  page, because on screen blank titles still take room the PDF gives back.
- `CONFIG.FORMATS.*.label` ('Bifold', 'Tri-fold') is the format's name in
  messages; a test ties it to the switch.
- `#description-wrap-row` must stay the Description box's last child: the
  6 px above it is its own margin, so the hidden row leaves the box main's
  height (`.control-row:nth-last-child(2)` in styles.css).
- run-chunks.mjs runs a checkpoint's fix scripts (`CP-B.1.mjs`) after that
  checkpoint's last stage.

## CP-B.2

- chunks/CP-B.2.mjs covers the faults the December review planted that no
  check caught. Its `previewContext()` serves this checkout as a
  `*.pages.dev` host through `context.route` (Firestore's library list
  stubbed), the way to test anything gated on that hostname; it serves
  config.js with the flag set to `launched`. Move it to lib.mjs if a second script
  needs it.
- (6.2) Its extra covers check now expects none on the tri-fold.

## CP-B.3

- `updateExportLocks()` also disables Reset and the tour button.
  `refuseDuringExport(advice)` is the check-and-say-so for anything that
  replaces the whole list (Load, both resets, `enterTourMode`); use it for
  the next one. The phone More menu's proxies follow their control's
  `disabled` (`data-control`, `syncMobileMenuLocks`).
- The fit check measures what prints: while it measures, a field with an
  unfilled prompt is out of the layout (`.fit-not-printed`) and a copy with
  the text that prints stands in, so the caret and the browser's undo are
  untouched. CP-B.3.mjs compares it with html2canvas's own copy of the page
  (its `onclone` wrap), the only place the printed layout exists: print mode
  alone still shows the prompts.
- A library's tri-fold logo is not filled in beside a bifold logo of the
  user's own (`applyLibraryConfig`; A15).
- `dragTitle` straight to a far point crosses whatever lies on the line, and
  Sortable samples the pointer every 50 ms, so what it brushes is a matter of
  timing. Give it a `via` round the other blocks when the check is about the
  destination (2.3.mjs's corner check).

## 6.1

- `sizeCollageCanvas(canvas)` sizes both collage canvases (the cover and the
  Looks scratch) from `collageCanvas`; `applyFrontCoverLayout(format)` (end
  of `applyPageLayout`) sizes the box and its size line. The empty box's
  text comes from `frontCoverPlaceholderHtml(lastLine)`; 6.2 changes only
  the last lines ("Star 12 titles..."; done).
- The switch's redraw (A25) is app.js's "Front cover per format" section.
  `_formatCoverRebuild` is the promise the export waits for. Anything new
  that puts something else in the front cover box must call
  `dropFormatCoverRebuild()` first, or the redraw lands on top of it.
  The promise holds until nothing is being drawn or queued, so it also
  covers a redraw that a setting changed meanwhile started over.
  `matchCoverToFormat()` (end of `applyState`) redraws an app-made cover
  whose pixel size is another format's.
- To cancel a collage being drawn, call `discardCollageInFlight()`, never
  `_collageGenId++` alone: the promise left behind makes the next switch
  think a cover is being drawn (it once drew over an upload after a tour).
- 6.1.mjs runs its sections side by side (`section()` queues them, `AT_ONCE`
  at a time), about a minute instead of three and a half.
- `rebuildCoverForFormat` and the "too few covers" notice use
  `getCollageCoverCount()`, which follows the format by itself since 6.2.
- lib.mjs: `readFrontCover(page, { printMode })` and
  `waitForCoverSize(page, w, h)`. 6.1.mjs's `holdableCovers` init script
  holds a cover back at its last step, to act in the middle of a redraw.

## 6.2

- Each format's count is in `_coverCounts` (app.js), saved as
  `ui.collageCoverCount` (bifold) and `ui.collageCoverCountTrifold`. Read it
  with `getCollageCoverCount()`; the radios only mirror it and are rebuilt by
  `updateCoverCountControls()` (from `setFormatState`) when the format
  changes, so never keep a reference to one.
- Ask `BookUtils.countUsesExtraCovers(count)`, never `count > 12`: 15 and 18
  are over 12 and take no extra covers. It relies on no count belonging to
  two formats (a config test pins that).
- Stars are shared by both formats and a restore no longer trims them
  (A27), so a list can hold more stars than its count: anything drawing a
  cover takes the first `count`, as `generateCoverCollage` does.
- `hasCoversToSpare()` (app.js) is true when stars from the other format
  leave more covers than the count draws. Anything new that takes a cover
  off the list or the grid, or changes one, must redraw the cover then, as
  `blankOutTitle` (which empties a title's slot) and `removeExtraCoverById` do.
- An app-made cover on a bifold list is not redrawn on a switch to the
  tri-fold when the list is short of 15 even after the switch stars the next
  titles (A40), and the notice says so. Fixtures that must stay short need
  fewer than 15 covers in all, or added covers.
- Classic's grids are `CONFIG.FORMATS[f].classicGrids`: 3 x 5 and 3 x 6 are in,
  because the old code left holes at 15 and 18. (Gutters and shelves: 7.1.)
- For 7.3: Staggered at 18 covers, title bar at Classic, shows only 16 of
  the 18 titles. Every other layout shows all 15 and all 18 there.
- lib.mjs: `coverHues(n)` and `readTitlesOnCover(page, hues)` (which titles
  are on the generated cover; moved out of 6.1.mjs).

## 6.3

- The header's size boxes show the format on screen (A29). Never read the
  bifold's sizes from them, or write one directly: go through
  `captureHeaderSizes()`, `getBifoldHeaderSizeValues()` and
  `renderHeaderSizes(format, bifoldValues)` (app.js). For drawing,
  `getCoverTitleStyles()` already gives the shown format's. The arithmetic is
  `BookUtils.getHeaderSizes` / `pickOwnHeaderSizes`; the starting sizes are
  `CONFIG.FORMATS[f].headerSizesPt`.
- `styles.coverTitle.simple` and `.lines` in a saved state are the bifold's
  sizes, whichever format shows. A fixture that wants a size on the tri-fold
  sets `styles.coverTitle.trifoldSizesPt` (`{ simple, lines }`, null = follow).
- For 6.4 and 7.x: at the starting sizes the bar takes 6 to 18 % of the page
  styled per line (the default) and up to 25 % with one shared style in a
  wide font (the bifold's sizes gave up to 34 and 66 %). A user can still
  type anything.
- As on the bifold, text in the bar may run to its very edges: BG Pad X
  starts at 0, so a line wraps only when it is wider than the page.
- lib.mjs: `HEADER_BAR_PROBE` (openApp initScript) + `readHeaderBar(page)`:
  the drawn bar's lines, sizes, share of the page and side margin.

## 6.4

- The tri-fold's own Honeycomb and Jigsaw numbers are `honeycomb` and
  `jigsaw` in `CONFIG.FORMATS` (A30); the bifold's entries are the original
  values and must stay (its covers are byte-identical). Honeycomb's
  `linePt` is only the white line drawn; how close whole cells come to the
  page's sides is still 6 pt in `drawLayoutHoneycomb`, because loosening it
  moves the comb and brings back titles under 80 % visible at 110 %.
- lib.mjs, for the other layouts too: `jacketCovers(page, aspects)`
  (readable invented jackets), `collageState(base, covers)`,
  `COVER_DRAW_PROBE` (initScript: where each title's picture landed) +
  `drawCover(page, { layout, header, bar, ... })` (about 0.4 s a cover, no
  waiting out the debounce) and `coverSheet(page, tiles, file)`. The probe
  needs `collageState`'s titles (T1, T2...).
- A header typed as tall as the page (200 pt for 20) hung Jigsaw for good on
  mixed cover shapes, in both formats, on main too. `layoutJigsaw` now lays
  no rows 2 px high or lower, and the cover is only the header. Lists of one
  cover shape never hung with a taller header: they keep their old drawing,
  two or three thin lines across it. Any new layout loop that runs "until
  the page is full" needs the same care; 6.4.mjs draws all six that way.

## 7.1

- `BookUtils.getClassicGrid(count)` also returns `sideShare` (A31): the
  space at each side as a share of the space between covers, 1 except at 18.
  Shelves run past both page edges on the tri-fold at every header height
  tried.
- `7.1-18-alternatives.png` was drawn once by a throwaway script; the
  numbers to redraw it are in A31.

## 7.2 and 7.3

- Masonry and Staggered go through `drawPlannedCollage` (app.js) when
  `CONFIG.FORMATS[f].masonry` / `.staggered` is set; null (the bifold) is the
  old code, untouched. The geometry is `BookUtils.planMasonry` and
  `planStaggered`, both built on `spreadStrips` (where each column's or row's
  run of whole titles starts) and `fillStrips` (the repeats), so a change to
  either helper moves both layouts.
- `planMasonry` returns `regions` (above and below the bar); its covers run
  past them and must be drawn clipped, or one pokes out behind a thin bar.
  Its `columns` option forces a count, for comparing.
- The bar moves up to 4% from its place in Masonry (A32), so a check on
  where the bar sits needs that much room.
- 6.2's note about 16 of 18 titles in Staggered is settled by A33.
- lib.mjs: `DRAWN_COVER_PROBE` (openApp initScript) + `readDrawnCover` /
  `coverFaults` (every cover drawn, which titles are nowhere whole or sit
  beside themselves), `starredState`, `drawPlannedCover`, `runSections`,
  `COVER_HEADERS`, `BAR_PLACES`, `MIXED_ASPECTS`, `makeLegibleCovers` and
  `contactSheet`. The probe reads plain 5-argument `drawImage` calls through
  rectangular clips, so not Honeycomb's stamps or Tilted's rotation.

## 7.4

- `drawLayoutTilted` hands over to `drawTiltedPlan` when the format has a
  `tiltedCoverShare` (A34); everything after that line is the bifold's. All
  geometry is in `BookUtils.planTilted`, which also plans other counts (the
  Looks preview's 12 samples).
- It tries every starting title of every line, so it costs up to about 100 ms a
  cover, against about half a second of drawing. `CONFIG.TILTED_SEARCH_LIMIT`
  ends the search by counted work, never by the clock, so a list always gets
  the same cover. Title bars up to 60 % of the page came out unchanged;
  lowering it below about 250,000 changes covers under ordinary headers.
- lib.mjs: `TILTED_DRAW_PROBE` (openApp initScript) + `readDrawnCovers(page,
  covers)` + `coverShowing(drawn, count)`: where each cover was really drawn,
  how much of each title shows, copies side by side. For layouts that draw
  covers whole with the bar on top.
- 7.4.mjs pins the bifold's Tilted draws for 12, 16 and 20 covers, taken at
  e05ed16. A deliberate change to `getImageForCell` needs new values.
- `check:bifold` deletes every PNG directly in `out/`, so 7.4.mjs saves its
  sheet in `out/review/`.

## 8.1

- `serveRepo(port, { launched })` rewrites `TRIFOLD_ENABLED` as it serves
  config.js: off by default, on with `launched: true`, as committed with
  `null` (check.mjs). `CHECK_LAUNCHED=1 node .../chunks/<id>.mjs` rehearses a
  launch; only checks that say "without ?trifold=1" / "without the tri-fold"
  may fail then (1.2, 3.2, 4.1, 4.3, 6.1, 6.2, 6.3, CP-B.1). check:bifold was
  19/19 with it on.
- (The full tour is walked in 10.2.mjs since 10.2; 8.1 keeps the reload in the
  middle and the tour where the tri-fold is not offered.)
- A click made with `el.click()` pushes no undo step on controls that use
  `bindPreChangeCapture` (they listen for the press). Use a control that calls
  `pushUndo` itself, or a real mouse click.

## 9.1

- `tools/trifold-check/type-study.mjs` measures any title / author /
  description type (`measureCandidates`: length allowed, one-line author
  lines, characters per line, gaps) and prints sheets (`buildSheets`); the
  invented words are in `type-study-text.mjs` (`fitDescription(marked, max)`
  gives a whole blurb at any length). For 9.3, add the pick to `SHEETS` or
  `OTHERS` to re-measure it. No app change.
- It draws Georgia as **Gelasio** (Google's font with Georgia's exact letter
  widths, loaded under Georgia's name in the test page only), so titles wrap
  as with real Georgia. Every other script still gets Liberation Serif,
  which is narrower: 22 of the study's 60 titles take two lines, not 19.
- Google Fonts does load here now, unlike "From planning" says. A web font
  arrives late: load it (`document.fonts.load`) before measuring.
- For 9.4: worth doing with any sheet. Share of 18-title lists that keep
  10 px in all four full panels, every description at the length: sheet 3
  (the type to build with, O22) 100% at 265 and 72% at 295 characters with
  the invented titles, 90% and 10% with 20 real ones; sheet 2 100 / 85 and
  86 / 5. So a short draft of at most 265 characters is what fits.
- The script writes `results-numbers.md`; `results.md` (the owner's page
  text) is by hand from it and goes stale on a re-run.
- 9.1.mjs wants the tri-fold's starting type to be one of the sheets (the
  first is the bifold's, "today's" when it was made). run-chunks.mjs now
  runs `CP-F` scripts after stage 9 and `CP-G` after stage 11.

## CP-F.1

- The tri-fold's titles are 12 pt bold. The study has the type as `SHEET_3C`
  (`SHEET_3B` is 12 pt regular), kept out of `SHEETS`: the four stay as the
  owner printed them, and a full re-run rewrites `out/review/9.1/`
  (`--sheet=3C` writes only its own sheet, to `out/review/CP-F.1/`). 9.1.mjs
  measures all six and builds all but 3B.
- 9.1's shares of lists that fit, above, are for 13 pt titles. Now: 100% at
  265 and 90% at 295 characters, 89% and 23% with real titles (A57).
- Bold on the bifold's title no longer shows on the tri-fold, which starts
  bold; a check that bold carries needs another box (9.2.mjs uses Description).
- `previews/` images (twice actual size) draw small type heavier than the PDF
  does: judge type from the PDF's own pixels (`capturePdf(page, { shrink: 1 })`).
- The Checkpoint G pictures 01 and 08 were made again; **the print kit's files
  still show 13 pt titles**.

## 9.2

- **For 9.3**: change `CONFIG.FORMATS.trifold.listStyles` and nothing else in
  the app; 9.2.mjs rehearses it with other type (9.3: Lato, Roboto, Georgia).
  Lists where nothing was set on the tri-fold take the new type, since a
  followed value is not saved. 9.2.mjs and the print kit
  read the type from the app.
- In a saved state `styles.title` / `author` / `desc` are the bifold's
  whichever format shows. A fixture that wants a size on the tri-fold sets
  `styles.trifoldListStyles.title = { sizePt: 14 }` (missing = follows).
- In app.js go through `captureListStyles()`, `getBifoldListStyles()` and
  `renderListStyles(format, bifoldStyles)`, then `applyStyles()`, which
  records nothing because a font's hover preview runs through it.
  `readListStyleBoxes(page)` in lib.mjs reads the boxes.
- **The type study's `.booklist` files made before this open with the wrong
  sizes** (sheet 3's author line at 12, not 11): they hold the type where the
  bifold's now lives. The PDFs are right. Re-run `type-study.mjs` before
  handing the files out; it now writes them the new way.

## 9.3

- **To change the pick of type** (Checkpoint F): (1) `CONFIG.FORMATS.trifold
  .listStyles`, then `npm run stamp`; (2) `LEAST_GAP` in 4.2.mjs (run it, it
  prints the new gaps), `PICK` in 9.3.mjs, and `OWN_TYPE_EXTRA` in 4.3.mjs if
  its list no longer comes out a little too full; (3) if the pick is not one of the study's
  sheets, a sheet of its own like `SHEET_3C` (CP-F.1) and its numbers in
  9.1.mjs, and `type` in 10.2.mjs; (4) the figures in SPEC.md section 3 and a
  row like A57. The print kit and every other script read
  the type from the app, except 9.3.mjs, which waits for "Source Sans 3" by
  name in one place and expects the stand-in font to overfill a panel; for
  a pick with Calibri descriptions (sheet 2) give its lists sheet 3's type.
- Checks that need a panel too full (4.3, CP-B.1, CP-B.3) set their lists in
  the old type with `withEarlierType(state)` (lib.mjs): A18's worst list no
  longer overfills one. Case (c2) is now only in 4.3.mjs.
- `loadListFonts()` in app.js: `document.fonts.ready` waits for nothing until
  the Google stylesheet is in, so anything that measures or draws the list
  once, instead of settling, needs it first. lib.mjs's `settle` waits the same way.
- Source Sans 3's and Oswald's glyph boxes are taller than the 1.1 line, so
  a `Range` rect reaches into the next line. `measureTextLines` now returns
  the line's own box, and `measureBackPanel` the fields' bottoms.
- **The print kit and the type study's files made before this are out of
  date**: re-run `print-kit.mjs` before handing the kit out.

## 9.4

- `book.drafts` holds both lengths; go through `BookUtils.readDrafts` and
  `getDescriptionForFormat`. Anything new that fills a description from an
  answer of the drafter sets both, as `getAiDescription` does. **For 10.1**:
  draft through that function and this comes with it.
- A state's descriptions are in the length of its own `ui.format`.
  `applyState` converts only where that is not the format shown, and marks
  what it converted (`draftSwapped`, in memory only); `serializeState`
  converts back those titles and no others.
- **The script's half is with the owner**, outside the repo, and may not be
  deployed: without it the tri-fold shows the long description, as before.
  It starts nothing unless 15 of the 45 seconds are left, tries once, and
  otherwise sends the long one alone. It cannot stop a call already going: if
  the cut stalls past the tool's 150 seconds, the finished long draft is lost
  too, and still counted.
- 9.4.mjs plays a gated library: `LIBRARY_REQUIRES_AUTH`, a stub
  `firebaseAuth`, and the script's address answered by a route. An undo step
  for the format switch needs a real click, not `radio.click()`.
- **If Checkpoint F changes the 265**: `SHORT_DRAFT` in the script, the words
  in `CONFIG.DRAFTER_SHORT_TARGET`, and 9.4.mjs.

## 10.1

- A drafting run holds keys only. Anything that replaces or removes titles
  outside `applyState` and `blankOutTitle` should call `pumpDraftRun()`, or
  its line shows an old count until the next answer.
- **10.2**: `enterTourMode` refuses during a run (it blanks the list, which
  would end the run), so a tour never meets one.
- `getAiDescription` finds the title by key when the answer comes. Before, an
  undo of anything during a draft left "Drafting..." there for good (also in
  the bifold), as did a reload, a file saved meanwhile and a failed auto-draft
  on add; `settleDraftingText` and the one placeholder string cover them all.
- 10.1.mjs holds every request until it is answered (`gated`), so what is in
  flight is exact; copy that for anything about timing.
- **With the real script, the owner should watch**: that three at once are
  not refused as busy (the script serializes its counting, with a 10-second
  wait), how long 18 titles take, and the hourly cap, which every library
  shares: 300 is about 16 runs of 18 an hour. Raise `GLOBAL_HOURLY_CAP` in the
  Script Properties before `CONFIG.DRAFT_RUN_AT_ONCE`.

## 10.2

- **The five added titles' cover IDs come from Open Library's records**
  (English editions, matched by title and author). The pictures were not
  seen: covers.openlibrary.org sends them on to archive.org, which is
  blocked here. A title with an empty `cover_ids` gets a drawn stand-in
  cover and one sentence about it; that path has no check now that none is
  empty.
- `takeTour`, `loadFullList`, `savedList`, `listDifferences` and
  `stubTourLookups` are in lib.mjs. `takeTour` follows the panel's text, so two
  steps in a row must not say the same thing.
- A step added to the tour changes 36 in 10.2.mjs.
- 1.2, 3.2, 6.1, 6.2, 6.3 and 9.2 asserted a tour in the bifold; they now
  assert the tri-fold's own blank start.
- Compared with 10.1 where the tri-fold is not offered, all 35 bifold steps are
  the same at 1440 and 390 px: text, spotlight, panel and the preview's markup.

## 11.2

- **The extension is at 1.2.0 in the repo and 1.1.0 in the stores.** It goes
  up with the launch or after it, never before: its notes say Booklister
  makes tri-folds. `extension.html` already describes the new buttons, so
  uploading at the launch keeps the two together. 11.1 is in
  the same version.
- `openHelperPopup(browser, origin, { bibs, font })` in lib.mjs drives the
  real popup on a stubbed list page; what it sends is in `window.__sent`.
- The popup is 593 px tall and browsers cap it at 600, so anything new has to
  share a row or take height from the list. The Sort row is taken by CP-G.1's
  "Load next 20" and its count; All / None / count has about 190 px free.
- `npm run build:store` serves on port 8732, like `check:bifold`: do not run
  both at once.

## 11.1

- `openHelperOnList(browser, { titles, claims, delay })` in lib.mjs runs the
  real content script on a stub list page with the real popup beside it; `openHelperPopup` (11.2) has a popup alone with canned titles.
- **Not seen on the live site**, because it refuses list pages from here: how
  the page looks while a load is running or has failed, a card for a web link,
  and what address a card's cover has (the saved copy had local file names).
  Ask the owner to try the unpacked extension on the 100-title list before the
  upload (CP-G.1 changed what to expect):
  1. The popup opens with 20 titles, all checked, and "Showing 20 of 100".
     Nothing more loads, however long it stays open.
  2. Press **Load next 20**. After a few seconds it says "Showing 40 of 100";
     the new titles are further down, unchecked, with covers.
  3. Press it until the button is gone. "Showing 99 of 100" at the end is
     normal: the site counts an item it shows no card for.
  4. Close the popup and open it again: every loaded title is still there.
  "Reload page." should appear only after a press that brought nothing.
- **For the owner to decide before the upload: one sentence in privacy.html**
  (not edited here). Its Helper section says the extension copies a title to
  the clipboard and "That is the entire extent of what it does." It now also
  presses a button on the page when asked, which makes the page ask the
  library's catalog for more. Proposed instead of that sentence: "On a list
  longer than 20 titles, when you press Load next 20 it also presses the
  page's own button for showing more, so your catalog loads the next titles
  just as if you had pressed it yourself. That is the entire extent of what it
  does." The dates at
  the top of the page change with it.
- `tests/fixtures/bibliocommons-long-list.html` is that page trimmed to what
  the reader needs; its comment says which parts are ours. Never commit the
  saved page itself: it names a staff account.

## For Checkpoint B

- (from 4.2) **Lead the Checkpoint B page with this as a FAILED
  acceptance**, not a decision to review: PLAN 4.2's "at least 10 px
  between blocks with every description at ~293 characters" is NOT met
  with the author lines the app writes (`By Name - CALL`, two lines in the
  201 px column). It holds only with the mockup's one-line `By Name`.
  Numbers, from 4.2.mjs's `OWNER DECISION PENDING` lines (least gap per
  panel, inside left / middle / inside right / flap / back):
  285 chars + `By Name` 16.1 / 22.4 / 22.4 / 28.8 / 28.8;
  285 chars + `By Name - CALL` 3.9 / 10.2 / 10.2 / 5.3 / 22.9;
  293 chars + `By Name - CALL` 0 / 0 / 0 / 5.3 / 6.8, inside left 4.4 px short.
  Options: move one owner value (call number placement, description
  size, box, titles per panel) or accept sub-10 px gaps; see A18.
  Georgia renders narrower here than in real browsers. **Already
  answered, so show it as open until C, not as a question for B**: the
  owner keeps the current sizes for now, relies on 4.3's fit warning,
  and settles this at Checkpoint C (the print test) with paper in hand.
- (from 4.3) Show the fit warning (A19) on the page: (c) outlines and
  names the inside left (4.4 px over), inside middle and inside right
  (1.5 px each); (b) shows nothing although its flap gap is 5.3 px,
  because the warning fires on "does not fit", not on "under 10 px".
  The toolbar line is names first ("Text too tight: inside left,
  ..." since CP-B.1), the full sentence on hover; the toolbar layout is as before 4.3
  (a growing wrapper had moved the switch 14 px and the hint 28 px at
  1600; removed). Below a 900 px window the line wraps into the hint's
  two lines, so every name shows down to 769 (A19).

## Suggested for the owner

The one list of ideas and leftovers waiting for the owner; nothing here is
done, and nobody should do one unasked. What launching needs is not here: it
is in PLAN.md, "Checkpoint E: launch".

### Drafting every title Quick Add adds

- (10.1) **terms.html (lines 121 and 133), privacy.html (line 88) and
  for-libraries.html (line 83) describe a draft as a click on the wand**
  (terms also names the auto-draft on add). A ticked box in Quick Add sends
  the same things for up to 20 titles; a phrase in each would say so
  ("or tick the box in Quick Add that drafts every title you add").
- (10.1) "Paste from clipboard" adds at once, so whoever presses it first
  never sees the drafting checkbox below it, nor the exact count. Moving the
  two checkboxes above that button would fix it. Not done: it moves the
  public tool's Title Case box too.

### Drafts in two lengths

- (9.4) **A switch can put a shortened AI description on the page that nobody
  has read**, and says nothing about it, while terms.html asks staff to read
  every description the Magic button writes. One sentence in the switch's own
  message would cover it ("4 descriptions now show their short version. Read
  them before you print."). Not built.

### Bifold behavior the chunks found and left alone

- (2.1) After a title is deleted from the list, its search result's button
  goes back to "Add to List" but keeps `aria-label="Remove "<title>" from
  booklist"`, so a screen reader announces the wrong action. The fix is one
  line in `handleDeleteBook` (app.js): set the label to `Add "<title>" to
  booklist` next to the text reset, with the title read from the card's
  `.book-title`. Not done because it changes the bifold.
- (2.4) The phone's Preview badge and Folio's title count include titles
  the QR block and logo hide (bifold: 15 titles with both on shows 13 but
  badges 15). A switch from an 18-title tri-fold now lands there routinely.
  Counting only the first `MAX_BOOKS` would fix both; not done because it
  changes the bifold.

- (6.1) **A cover uploaded while the app is redrawing its own is replaced
  when that redraw lands** (on main too, reproduced): an upload within about
  100 ms of a star or a setting change, or up to 450 ms after typing in the
  cover header. A redraw a format switch started no longer does this; every
  other one does, in both formats. The fix is one line in the upload
  handler; not done because it changes the bifold.
- (6.1) **A cover request that never answers leaves Generate PDF waiting
  with no file for 90 seconds or more** (on main too, reproduced), with
  only "Generating PDF, please wait..." on screen. A shorter limit, or a
  message naming the cover, would fix it; not done because it changes the
  bifold's export.

- (6.2) **Picking another cover count throws away an uploaded front cover on
  the bifold** (on main too): 12 to 16 or 20 empties the box, 16 or 20 to 12
  draws a collage over it when 12 titles are starred, neither with a word;
  undo brings it back. The tri-fold keeps the upload (A28). The same for the
  bifold is one value: `keepsUploadOnCountChange` in `CONFIG.FORMATS.bifold`.
- (6.2) **20 covers picked down to 16 hides added covers past the fourth**
  (on main too): they are kept, but the grid says "4 of 4 extra cover slots
  filled" with no mention of the others, and a new cover for a starred title
  does not redraw the front cover. Dropping the
  `extraCollageCovers.length <= getMaxExtraCovers()` test in
  `hasCrowdedExtras` and rewording the line would cover this case too.
  The same goes for losing a cover: while a bifold at 16 still holds 5 or
  more uploads from a 20-cover cover, a removed upload or a deleted title
  stays on the front cover until something redraws it.

- (6.4) **Jigsaw on the bifold cuts titles off when every cover is wide**
  (on main too): 4:3 covers under a short header leave 2 of 16 and 6 of 20
  without a whole piece. Raising `jigsaw.maxRows` in
  `CONFIG.FORMATS.bifold` from 7 to 10 fixes it and changes no other list.
- (7.1) **With shelves on and Stretch off, square and wide covers hang above
  the shelf on the bifold** (on main too). The tri-fold stands them on it
  (A31); the same for the bifold is `coversStandOnShelf` in
  `CONFIG.FORMATS.bifold`.
- (8.1) **On the bifold, a Classic cover with no header keeps the hole where
  the title bar would be** (on main too): 0.14 in at Top and
  Bottom and 0.28 in between rows at 12 and 20 covers, 0.6 to 0.75 in at 16.
  The tri-fold closes it (A35); the same for the bifold is `classicNoHeaderAspect` in
  `CONFIG.FORMATS.bifold`, though its rows then sit further apart.
- (8.1) **The keyboard focus ring on the cover count buttons is cut off** (on
  main too): the group hides everything outside itself, so tabbing to them
  shows no ring. The format switch draws its ring inside the button instead;
  one shared rule in styles.css would do both.

- (8.1) **The upload boxes (covers, logo, front cover, QR code) cannot be
  reached with the keyboard** (on main too): they are labels with a button's
  role but no tab stop, around a hidden file input.

- (9.3) **The copy that follows the pointer while a title is dragged is set in
  the interface font, not the list's** (on main too, both formats): the list's
  type is set on the preview, and the copy sits outside it.

- (9.3) **A font request that never answers leaves Generate PDF waiting with
  no file** and "Generating PDF, please wait..." on screen for 90 seconds or
  more (on main too, both formats). A request that fails does not.

### From the December review
- A slot with only an author or a description counts as free, so the next
  Quick Add overwrites it.
- "Alexie, Sherman; art by Ellen Forney" flips wrongly.
- Escape does not cancel a drag; deleting a title by keyboard drops focus; a
  search result keeps its checkmark after its add is undone.

### New ideas from the tri-fold
- (9.3) **The QR text could follow the tri-fold's type** (Source Sans 3 instead
  of Calibri bold). Today it is one setting for both formats.
- (8.1) **On phones the format switch is only in the Preview view**, while a
  new visitor starts in Edit, so they may not find it before adding titles.
- (8.1) **The switch makes the toolbar taller at some window widths**, so the
  sheet starts lower: 30 px at 1280, 22 at 900 and 1024, 60 at 769 and 800.
- (8.1) "Text too tight: flap" assumes people know which panel the flap is.
- (8.1) **The phone preview clips the top of descriptions and the bottom of
  author lines** (on the bifold and on main too). The PDF is clean.
