# Tri-fold build notes

What the next chunk needs to know: surprises, traps found in the code,
invariants a chunk established. Newest last. Keep each note to a few lines
and name the chunk. Folded into CLAUDE.md in chunk 8.1.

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

- `CONFIG.FORMATS.bifold|trifold` and `CONFIG.DEFAULT_FORMAT` exist; nothing
  in app.js reads them yet, and the old constants (`TOTAL_SLOTS` 15,
  `MAX_BOOKS_*`, `COVER_THUMB_*`, `COLLAGE_*_IN`...) are untouched. Panel ids
  in the table have no `#`. `maxBooks[n]` is the limit with n back elements.
- Size a collage canvas from `collageCanvas.widthPx`, not inches x DPI (1912.5
  trap; decision A1).
- tests/config.test.js checks the bifold entry against literal px values in
  styles.css (`.panel`, `.book-panel`, `.cover-uploader`, `.list-item`,
  `.list-item-details`, `.qr-code-container`, `.qr-code-uploader`,
  `#qr-code-canvas`, `.custom-uploader`, `#front-cover-uploader`) and the
  upload hints in index.html. Moving one into a CSS variable fails that
  test: repoint it, don't drop it.
- `BookUtils.isTrifoldAvailable({ enabled, hostname, search })` takes
  `CONFIG.TRIFOLD_ENABLED` and `window.location.hostname` / `.search`.

## 1.2

- `#preview-area[data-format]` is the format marker (`bifold` / `trifold`),
  always set. In app.js read the format with `getFormat()`; never read
  `_savedFormat` for rendering (it can be 'trifold' where the tri-fold is
  unavailable, which must render as bifold). `setFormatState(v)` records +
  marks without rendering; `setFormat(v)` is the switch path and calls
  `renderBooklist()`: extend it when switching needs more re-rendering.
- `applyState` calls `setFormatState` before its render; `enterTourMode`
  forces bifold before its blank reset and `exitTourMode`'s `applyState`
  restores. `BookUtils.resolveFormat(value, available)` -> `{saved, shown}`.
- Acceptance helpers added to lib.mjs: `saveBooklist(page)` (parsed Save
  download) and `loadBooklist(page, state)` (through the Load input).
- Any styles.css edit restamps all 7 pages, privacy.html and terms.html
  included (only their `?v=` token changes; no policy text).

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
