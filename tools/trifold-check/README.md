# tools/trifold-check

The safety net for the tri-fold build (`docs/trifold/`). The tri-fold
changes code the bifold depends on: the title blocks, the panels, the back
cover, the collage canvas. The bifold has to come out of every chunk exactly
as it went in, and this proves it.

```bash
npm run check:bifold                       # compare against baseline/; exits 1 on any difference
npm run check:bifold -- --only=pdf         # just the captures whose name contains "pdf"
npm run check:bifold -- --update           # rewrite baseline/ (see "Regenerating" first)
```

It builds two realistic bifold lists in the real app (Quick Add paste with
covers of mixed shapes, descriptions up to Magic-button length ending in
descenders, cover header, QR code, a generated logo), then captures 19 images
and compares them pixel for pixel:

| Capture | What it is |
|---|---|
| `*-screen-p1/p2` | Both print pages as the editor shows them |
| `*-print-p1/p2` | Both pages with print-mode on, the state the PDF is captured from |
| `*-pdf-p1/p2` | The 600 DPI page images the real Generate PDF button produces, shrunk 4x |
| `full13-cover-*` | The front cover in each collage look: Classic, Bookshelf, Honeycomb, Jigsaw, Masonry, Staggered, Tilted |

`full13` has the QR code and logo on (13 titles); `allbooks15` has both off
(15 titles, the last one at the bottom of the back cover, which is where the
27 px descender buffer matters).

A difference writes the new image and a diff (changed pixels in red) to
`out/`, which is gitignored. Output is one line per capture, so an agent can
read the verdict without spending tokens on logs.

It was checked both ways when it was built: two consecutive runs were 19/19
identical, and a planted 3 px change to the print-mode padding failed exactly
the four inside-page print and PDF captures and nothing else.

## lib.mjs

The helpers are exported for reuse. A chunk that needs its own browser check
(a tri-fold acceptance test, a measurement) should import them rather than
write another throwaway Playwright script:

```js
import { serveRepo, launchBrowser, openApp, buildFixture, captureScreen,
  capturePrintMode, capturePdf, createCover, frontCoverPng, comparePng,
  setFieldValue, settle } from './lib.mjs';
```

## Requirements

No project dependency. It uses `playwright-core` if installed, otherwise the
globally installed `playwright` that the Claude Code cloud image ships, and
the Chromium at `/opt/pw-browsers/chromium` (or `PLAYWRIGHT_CHROMIUM`). It
loads the real jsPDF and html2canvas from cdnjs, so the environment must
allow `cdnjs.cloudflare.com` (the Booklist-Maker cloud environment does).

## Regenerating the baseline

Only when the bifold is *meant* to change, and only with the owner's
approval recorded in `docs/trifold/DECISIONS.md`. The tri-fold plan never
intends a bifold change, so a failing check during a chunk means the chunk
is wrong, not the baseline.

Baselines depend on the machine that drew them: the Chromium version (in
`baseline/manifest.json`; the check warns when it differs) and the fonts the
page can reach. Google Fonts is not reachable from the cloud environment, so
text renders in fallback faces; an environment that can reach it will draw
different pixels. If the environment changes, regenerate from a known-good
commit, not from work in progress:

```bash
git worktree add /tmp/bifold-base <known-good-commit>
cd /tmp/bifold-base && node tools/trifold-check/check.mjs --update
cp tools/trifold-check/baseline/* <repo>/tools/trifold-check/baseline/
```
