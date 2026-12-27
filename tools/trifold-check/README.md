# tools/trifold-check

The safety net for the tri-fold build (`docs/trifold/`). The tri-fold
changes code the bifold depends on: the title blocks, the panels, the back
cover, the collage canvas. The bifold has to come out of every chunk exactly
as it went in, and this proves it.

```bash
npm run check:bifold                       # compare against baseline/; exits 1 on any difference
npm run check:bifold -- --only=pdf         # just the captures whose name contains "pdf"; exits 1 if none does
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
`out/`, which is gitignored. Each run deletes the previous run's images in
`out/` but not its folders, so `out/print-kit/` survives. Output is one line
per capture, so an agent can read the verdict without spending tokens on logs.

`--only` can mislead in one case: a `print` capture on its own
(`--only=allbooks15-print`) reports about 10,560 px of the front cover
differing by up to 24 levels on an unchanged app, because the full run takes
the `screen` captures first. Before believing a `print` difference, run the
whole list (`--only=allbooks15`).

It was checked both ways when it was built: two consecutive runs were 19/19
identical, and a planted 3 px change to the print-mode padding failed exactly
the four inside-page print and PDF captures and nothing else.

## Before and after launch

`check:bifold` runs the site with `CONFIG.TRIFOLD_ENABLED` as committed. The
chunk scripts always get it off, whatever config.js says, because they check
both what `?trifold=1` turns on and that nothing shows without it; launching
therefore breaks none of them. `CHECK_LAUNCHED=1` in front of either serves it
on, to rehearse the launched site (checks that say "without ?trifold=1" then
fail, by design). `chunks/8.1.mjs` always tests the launched site.

## print-kit.mjs

The Checkpoint C print kit (chunk 5.1): three PDFs made with the real
Generate PDF button, a one-page checklist, each list's `.booklist` and PNG
previews, written to `out/print-kit/` (gitignored).

```bash
node tools/trifold-check/print-kit.mjs              # out/print-kit/
node tools/trifold-check/print-kit.mjs --out=<dir>  # somewhere else
```

The front covers are the app's own Create Cover. The kit published at
Checkpoint C had a drawn stand-in on its tri-fold lists
(docs/trifold/DECISIONS.md A22). `chunks/5.1.mjs` builds its own copy and
checks it.

## type-study.mjs

The Checkpoint F type study (chunk 9.1): measures how long a description each
candidate type allows in the tri-fold's narrow column, and prints four of them
with the real Generate PDF button, to `out/review/9.1/` (gitignored).

```bash
node tools/trifold-check/type-study.mjs            # numbers, PDFs, side-by-side images
node tools/trifold-check/type-study.mjs --numbers  # just the numbers
node tools/trifold-check/type-study.mjs --sheet=3D # the tri-fold's type today: sheet 3 with 11 pt bold titles, 10 pt authors (3C: 12 bold, 3B: 12), to out/review/CP-F.1/
```

It writes `results-numbers.md`. `results.md`, the recommendation for the
owner, is written by hand from those numbers, so after a re-run check it
against them. It needs Google Fonts. `chunks/9.1.mjs` builds its own copy
and checks it.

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
