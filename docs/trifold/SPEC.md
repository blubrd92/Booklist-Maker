# Tri-fold format: specification

The owner settled every point below while reviewing the mockup
(`docs/trifold/mockup.html`, open it in a browser). Build to this document.
Do not re-open a decision here; if something is genuinely missing, follow
`DECISIONS.md` ("When the spec is silent") and log it.

Measurements are CSS pixels at 96 px per inch, the unit the preview and the
PDF export already use (the export scales by `CONFIG.PDF_CANVAS_SCALE`,
6.25, to reach 600 DPI).

## 1. What stays true no matter what

1. **The bifold does not change.** `npm run check:bifold` must report
   19/19 identical at the end of every chunk. A difference means the chunk
   is wrong. Never run it with `--update` during this work.
2. **Hidden until launch.** `CONFIG.TRIFOLD_ENABLED` is `false` until the
   owner says otherwise (stage 8). While it is false, booklister.org shows no
   trace of the tri-fold: no control, no markup visible, no behavior change.
   On `*.pages.dev` previews and on localhost, `?trifold=1` makes the format
   available, mirroring how `?library=` works there. On previews the
   preview chip also has a remembered Tri-fold switch, and the `trifold`
   branch alias starts with it on (CLAUDE.md, Tri-fold section).
3. **Everything in CLAUDE.md still applies**: no Firebase on the public tool,
   the IIFE/module split, `npm run stamp` after any local CSS/JS edit, lint
   and tests before committing, the `.font-select` and `[hidden]` traps, the
   `serializeState` couplings. The traps that matter per chunk are listed in
   `PLAN.md`.
4. **Same IDs where both formats have the panel.** `#print-page-1`,
   `#print-page-2`, `#back-cover-panel`, `#front-cover-panel`,
   `#inside-left-panel`, `#inside-right-panel` keep their IDs (the PDF
   export, the tour, tools/og-image and tools/store-images use them). The
   tri-fold adds `#flap-panel` and `#inside-middle-panel`.

## 2. The sheet

Letter, landscape, printed double-sided exactly like the bifold: two pages,
1056 x 816 px (11 x 8.5 in).

| Page | Left | Middle | Right |
|---|---|---|---|
| `#print-page-1` (outside) | Fold-in flap, 348 px (3 5/8 in) | Back, 354 px (3 11/16 in) | Front cover, 354 px (3 11/16 in) |
| `#print-page-2` (inside) | Inside left, 354 px | Inside middle, 354 px | Inside right, 348 px |

The flap and inside right are the two faces of the same physical panel. It is
1/16 in narrower so it tucks in and the brochure closes flat. Widths sum to
1056.

- **Fold lines**: dashed guides at the two panel boundaries on each page,
  editor only, hidden in print mode exactly like `.page-divider`.
- **Panel padding**: 24 px left, right and top. Bottom is **27 px when a
  title block is the last thing in the panel**, 24 px when the QR block or
  logo is last, 24 px on the front cover. This must hold **in print mode
  too** (`.print-mode .panel` resets padding; see commit 5eba452 for the
  bug that caused on the bifold).
- Content widths: 306 px in a 354 px panel, 300 px in a 348 px panel.

## 3. Title blocks

Identical in behavior to the bifold's: same block structure, the same
fields and editing, the same drag handle, position box, star, delete and
Magic button, the same phone tap-to-edit sheet. Blocks are spread evenly
down each panel (`justify-content: space-between`), each at least as tall as
its cover box.

- **Cover box: 95 x 114 px** (0.99 x 1.19 in). That is the bifold box's own
  5:6 shape (110 x 132) at 86 %. Covers sit in it **exactly as on the
  bifold**: fitted whole, centered both ways, never cropped or stretched. Wide
  covers (common on children's books) and square ones (music, many
  audiobooks) keep their proportions. The owner rejected top-aligning covers
  and rejected wrapping text around the image instead of the box.
- **Type**: the tri-fold starts with its own, narrower type: title Oswald
  12 pt bold, author line Oswald 11 pt (not bold), description Source Sans 3
  11 pt. (The bifold: Georgia 13, Calibri bold 12, Calibri 11.) Provisional
  until the owner has seen it on paper (O22, O23, DECISIONS.md A46, A57),
  and still user-adjustable through the existing controls. The Title, Author
  and Description boxes show and change the format on screen; each format
  keeps its own (DECISIONS.md A45). A font, color, bold or italic changed on
  the bifold carries to the tri-fold until it is changed there; sizes never do.
- **Description length**: the Magic button writes two, one at most 295
  characters for the bifold and one at most 265 for the tri-fold, and each
  format shows its own while the text is still exactly as drafted
  (DECISIONS.md A47).
- **Text column**: the rest of the panel's content width after the cover box
  and the 10 px gap. (The bifold fixes it at 360 px; the tri-fold column
  follows the panel.)
- **Wrapping**: the description flows under the cover box once it runs past
  the box's bottom edge. Title and author always sit beside the box. The
  wrap follows the **box**, not the image inside it.
  - It is a setting, **per format**: tri-fold default **on**, bifold default
    **off**. Each format remembers its own value. Saved with the list.
  - The control lives in the Description box of the Text & Styling tab. It
    must not carry any class `captureStyleGroups()` reads (`.font-select`,
    `.font-size-input`, `.color-picker`, `.bold-toggle`, `.italic-toggle`,
    `.line-spacing`, `.align-toggle`).
  - Bifold with wrapping off must render exactly as today
    (`check:bifold`).
- **Measured fit** (4 per panel, wrapping on, mixed cover shapes, the type
  above; least gap between two blocks): 76 px with descriptions of 157
  characters, 65 at 190 and 49 at 223; 22 px at 285 characters with the author
  lines the app writes (`By Name - CALL`), and 11 px with every description
  at the Magic button's ~293-character ceiling. Nothing overflows, so none
  of these show the fit warning (`chunks/4.2.mjs`). With the
  bifold's type the last two were 4 px and 0, 4.4 px short in the inside left.
  Real titles and author lines are longer: DECISIONS.md A57 has the lengths
  they allow, and A18 the owner's open question, how full is too full.

## 4. How many titles, and where

- **4 title blocks per title panel.**
- **Order, "inside spread first"**: inside left 1-4, inside middle 5-8,
  inside right 9-12, flap 13-16, then the back.
- **Back panel**: works like the bifold's back cover. The QR block and the
  logo each take one title's place, so the back holds 4 - (number shown)
  titles.
- **Limits**: tri-fold **18** with QR code and logo, **19** with one, **20**
  with neither. The bifold keeps 13 / 14 / 15.
- **Underneath, every list holds 20 title slots** in both formats. The bifold
  shows its first 15 and hides the rest, the way it already hides unused
  back-cover slots. **Switching formats never deletes a title**: switch an
  18-title tri-fold to bifold and titles 16-18 are hidden, switch back and
  they return. Files saved before this hold 15 and open padded to 20.

## 5. Back panel

Top to bottom: the back's titles, then the QR block, then the logo, all
spread evenly like everything else on the panel (as on the bifold's back
cover; the QR and logo are not a footer pinned to the bottom).

- **QR block**: 144 px tall (the bifold's height), full content width. The
  **QR code itself is 120 px** (1.25 in) on the tri-fold (144 px on the
  bifold); the blurb text uses the rest of the width (~172 px). The QR is
  still generated at `CONFIG.QR_SIZE_PX` (900), so it stays sharp.
- **Logo box**: 144 px tall, full content width (306 x 144 px).

## 6. Two logos

Each format has its own logo, and the tool shows the one for the format on
screen.

- Bifold logo: today's, made in the 3000 x 900 shape (upload hint unchanged).
- Tri-fold logo: shaped for 306 x 144 px; upload hint "950 x 450 px works,
  1900 x 900 px ideal" (use the bifold hint's wording and characters).
- Upload, replace, delete and Use Default act on the current format's logo.
- **No tri-fold logo yet**: the bifold logo is shown fitted (contained) in the
  tri-fold box, with a hint suggesting a tri-fold upload. Never blank.
- Saved state: `images.brandingTrifold` plus
  `images.brandingTrifoldIsLibraryDefault`, through the same IndexedDB
  image-ref pipeline as `images.branding`. Files without them open with their
  one logo as the bifold's. `BookUtils.isDraftStateEffectivelyEmpty` treats
  the tri-fold logo exactly as it treats the bifold one (library default is
  not user content), with tests.
- **Branded instances**: a library's tri-fold logo lives at
  `assets/img/libraries/<id>/logo-trifold.png`. The admin console's library
  form gets a checkbox "Has a tri-fold logo"; when checked, save writes
  `brandingImagePathTrifold` (derived from the ID the way
  `brandingPathFromId` derives the current path); unchecked, the field is
  absent. The form saves with `setDoc` (whole-document replace), so the field
  must be in the form or it is erased on the next save.
  `applyLibraryConfig` loads both. No Firestore rules change is needed
  (library documents have no field whitelist).

## 7. Front cover

The whole Create Cover tool comes to the tri-fold: all six layouts and every
setting, adapted to the narrow cover rather than squeezed onto it.

- **Collage canvas**: 3.1875 x 8 in, **1913 x 4800 px** (the front panel's
  306 x 768 px content area at 600 DPI). The bifold keeps 3000 x 4800. Both
  places that size a collage canvas (`createCollageCanvas` and the Looks
  preview scratch canvas) follow the format.
- **Custom cover upload**: box 306 x 768 px; hint "950 x 2400 px works,
  1900 x 4800 px ideal".
- **Cover counts**: **15 (default) and 18**, drawn from the list's starred
  titles. Classic grids: 15 = 3 across x 5 rows, 18 = 3 x 6 (about 0.89 in
  and 0.74 in wide in Classic's sizing math). The tri-fold has no extra-covers
  grid: its counts come from the list. Fewer covers than the count is refused
  exactly as the bifold refuses it.
- **Cover header**: the title bar already wraps lines to the canvas width,
  so today's defaults (40 pt simple; 35 / 25 / 20 per line) would wrap into a
  tall bar on the narrow cover. The tri-fold gets its own starting sizes,
  chosen by measurement (stage 6) and logged in `DECISIONS.md`.
- **Layouts**: Classic (and its Shelves option), Honeycomb, Jigsaw, Masonry,
  Staggered, Tilted, each with its existing settings. Each gets geometry for
  the tri-fold's counts. None changes on the bifold.

## 8. The format control

- `ui.format`: `'bifold'` (default; also what a missing value means) or
  `'trifold'`. It is a setting, not content: it does not count in
  `isDraftStateEffectivelyEmpty`.
- One clear control to switch formats, visible only when the tri-fold is
  available (section 1, item 2). Placement is the implementer's call within
  existing UI conventions, logged in `DECISIONS.md` and reviewed at the
  stage 2 checkpoint. If it lands in the header, it needs a
  `MOBILE_MENU_CONTROLS` entry.
- The tour runs in the format the user is in and gives everything back
  afterwards (O19; until chunk 10.2 it always ran in the bifold).

## 9. Out of scope

The Looks feature (dark), the privacy and terms pages (no data handling changes), a text-only panel on
the flap (possible later; panels come from one table). Draft length and the browser extension were out
of scope until round two (O19, PLAN.md stages 9 to 11).
