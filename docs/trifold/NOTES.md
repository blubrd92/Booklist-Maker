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
