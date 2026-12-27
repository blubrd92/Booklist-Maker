# Tri-fold build plan

Run with `/trifold` (see `.claude/skills/trifold/SKILL.md`). The runner reads
the ledger, hands the next chunk to the implementer, verifier and reviewer
agents (`.claude/agents/`), commits it to the `trifold` branch, and continues.
Checkpoints C and D publish a review page without stopping the build; E stops
it (O17). `main` (booklister.org) receives the work once, when the
owner approves the last checkpoint, E (decision O16, replacing O15).

**Sources of truth**: `SPEC.md` (what to build), `DECISIONS.md` (who decided
what, and the rule for gaps), this file (in what order, and how to prove
it). `mockup.html` is the visual reference.

## Ledger

The runner keeps this table current: status is `todo`, `done`,
`blocked: <why>`, and checkpoint rows read `waiting` or `approved <date>`.
A note that says `needs:` names what a row waits for; the runner passes over
it until that is there. Round two (stages 9 to 11) does not hold the launch:
the owner can say "launch" at any point, whatever is done by then.
One short note per row, for the next session. A chunk's commit is found with
`git log --grep "Tri-fold <id>:"`.

| Chunk | Title | Status | Note |
|---|---|---|---|
| 1.1 | Flag and format table | done | CONFIG.FORMATS (bifold + trifold), TRIFOLD_ENABLED off, BookUtils.isTrifoldAvailable; nothing reads them yet. A1, A2. |
| 1.2 | Format setting and control | done | ui.format saved (missing = bifold, unavailable trifold shows bifold but saves back); Format switch in the preview toolbar, hidden unless available, locked in the tour. A3, A4. |
| 1.3 | The three-panel sheet | done | Flap and middle panels (hidden in bifold), widths and fold lines from CONFIG.FORMATS via applyPageLayout; bifold divider kept. Content still overflows the narrow panels until 2.x/4.x/6.x. A5. |
| 2.1 | Twenty slots underneath | done | Lists hold CONFIG.LIST_SLOTS (20); formats show their own slots via getFormatBooks(); hidden titles kept as saved. Search-add copy keys and result buttons re-synced on switch. Extra owner-approved fix round after 3 checks. A6, A7. For 2.4/CP-A: A6 should also say "Clear content, keep styles" blanks hidden titles 16-20. |
| 2.2 | Titles into the panels | done | Placement, back-title count and MAX_BOOKS come from CONFIG.FORMATS (getTitlePanels, getMaxBooks, getBackTitleSlots); tri-fold 4 per panel, limits 18/19/20. Drag on flap/middle is 2.3. |
| 2.3 | Reordering across panels | done | Sortable on every title panel, guarded by onMove so hidden panels never take a drop (bifold corner-drag bug found and fixed); controls on the right only on a page's last panel. Extra owner-approved fix round after 3 checks. A8. Recheck placeholder side after 4.x. |
| 2.4 | Switching formats, phone check | done | No app change needed; proof script for switch round trip, reload, phone fit and sheet "N of M". A6 gains the Clear-content exception; A9 accepts the 41 px phone overhang until 6.1. |
| CP-A | **Checkpoint A**: titles in place | approved 2026-12-07 | Owner: continue on `trifold`, no merge until launch (O16). Review page: https://claude.ai/artifact/78guvsfKBZcJjLGwkmo2YM |
| 3.1 | Back panel parity | done | Back panel sized from CONFIG.FORMATS (QR block 306x144, code 120, logo 306x144, padding 24/27). A10: max-description fit with 3-4 back titles deferred to 4.x (QR/logo squeezed to ~130 px meanwhile); A11: 8 pt QR hint on the tri-fold. |
| 3.2 | Two logos in the tool | done | Each format keeps its own logo (images.brandingTrifold + flag, through draft, undo, Load and tour); tri-fold without one shows the bifold logo fitted with an editor-only hint. One fix round. A12, A13. |
| 3.3 | Two logos on branded instances | done | Library doc gains optional brandingImagePathTrifold (admin checkbox; no rules change); applyLibraryConfig fills each format's empty logo. A14, A15. A real branded sign-in was NOT run: config stubbed, admin run against fake Firebase modules. |
| 4.1 | Title block rebuilt for wrapping | done | "Wrap under the cover" checkbox, saved per format (ui.descriptionWrap), shown only where the tri-fold is available; cover box floats, heading wrapper keeps wrap-off identical. Three-title back cases now fit; four-title waits for 4.2. One fix round (A10 wording). A16, A17. |
| 4.2 | Tri-fold block sizing | done (Accept partly unmet, owner-deferred) | Cover box 95x114 and block sizes from CONFIG.FORMATS; four-title back fits; A8 controls recheck done. The 10 px gap is NOT met with real "By Name - CALL" bylines at long descriptions (A18); owner chose to keep sizes, rely on 4.3's warning, and decide at Checkpoint C. Extra owner-approved fix round after 3 checks. A18. |
| 4.3 | Fit warning | done | Too-full panels get a red outline (never in the PDF) and a names-first toolbar line ("Too full to print: inside left, ..."); full sentence in title and a screen-reader status; wraps in the hint's box below ~900 px so the sheet never moves; only where the tri-fold is available. Extra owner-approved fix round after 3 checks. A19. |
| 4.4 | Wrapped text in the PDF | done | No app change: html2canvas already draws wrapped blocks. 4.4.mjs proves it per line (ink edges, offsets vs the live bifold export, below/beside-box medians, ink mass), with planted faults; limits read from the bifold each run. One fix round. A20. |
| CP-B | **Checkpoint B**: the new title blocks | approved 2026-12-24 | Owner: "keep working till things are done" (O17: checkpoints C and D publish and carry on; E still waits). Review page: https://claude.ai/artifact/XD4LbNBjYv2ve1KgQ9yZJg |
| CP-B.1 | Fixes from the December review | done | All 11 items; first check passed. Export locks format, undo, redo and Load; notice when titles hide; fit warning reworded, scoped to what prints, and repeated at export; Text & Styling matches main again. A4, A6, A15, A19 amended, A23 new. Leftovers in CP-B.3. |
| CP-B.2 | Close the test gaps the review found | done | chunks/CP-B.2.mjs plus a unit test; every planted fault that mattered is now caught. The chunk runner now picks up CP-*.mjs scripts, and `check:bifold --only` fails when it captures nothing. No app change. |
| CP-B.3 | Leftovers from CP-B.1's checks | done | Reset and the tour wait for an export too; phone menu shows disabled items; branded drafts and files agree on whose logo shows; the fit check ignores prompts that don't print (found while checking main's fixes); 2.3's corner check no longer flakes (the check was at fault). First check passed. A4, A15, A19 amended, A24 new. |
| CP-B.4 | Straight drags follow the pointer (from main) | done | Fixed on main and merged; the tri-fold's five panels use it too. chunks/CP-B.4.mjs pulls every title over every other in its panel, both formats. |
| 5.1 | Print kit | done | tools/trifold-check/print-kit.mjs builds three PDFs, their .booklist files and a one-page checklist from measured numbers; refuses a wrong cover or an ungenerated QR code. Two fix rounds, then the runner corrected the checklist's font note (Georgia prints here as the narrower Liberation Serif). check.mjs no longer wipes out/print-kit/. A21, A22. |
| CP-C | **Checkpoint C**: owner prints, folds, scans | approved 2026-12-27 | Page: https://claude.ai/artifact/RrqTDTitxtMZtUQZqdiKWC (PDFs sent in chat December 24, 2026). Settles A18. The build carries on (O17). |
| 6.1 | Collage canvas per format | done | Tri-fold covers draw at 1913 x 4800 in a 306 x 768 box. A format switch redraws an app-made cover (one undo restores both), never an uploaded one; the newest action wins and a PDF waits. Two fix rounds. A25, A26; closes A9. Layouts still use the bifold counts until 6.2. |
| 6.2 | Tri-fold cover counts | done | 15 (default) and 18, saved beside the bifold's count (ui.collageCoverCountTrifold). Stars and added covers are shared and no longer trimmed by undo, reload or Load; the switch and the grid say when stars crowd out added covers; an uploaded front cover survives a count change on the tri-fold. Classic's 3 x 5 and 3 x 6 grids came along. Two fix rounds; the runner read the last one. A27, A28; closes A6's star note. For the owner at D: should a switch star titles up to 15? |
| 6.3 | Tri-fold cover header sizes | done | Lines 22 / 17 / 14 pt, shared 20 pt. The tri-fold follows the bifold's sizes in proportion until one is typed there (styles.coverTitle.trifoldSizesPt); the bifold comes back byte for byte. Passed first time; the runner fixed a typed 0 staying in the box. A29. For the owner at D: 24 / 18 / 14 is the bolder set. |
| 6.4 | Honeycomb and Jigsaw | done | Jigsaw cut titles off on square and some mixed lists: the tri-fold may cut up to 10 rows, and repeats never touch. Honeycomb: 4 pt lines, worst title at least 83% at 110. A header taller than the page no longer hangs Jigsaw (both formats; on main too until that fix goes there). A30. |
| 7.1 | Classic and Bookshelf | done | 18 stays 3 x 6 with narrower sides; unstretched covers stand on their shelves. A31. For the owner at D: rows of 3-4-4-4-3. |
| 7.2 | Masonry | done | Fewest columns that show every title whole: four for books, sometimes three. A32. |
| 7.3 | Staggered | done | Fewest rows that show every title whole; all 18 appear at every bar position. A33. |
| 7.4 | Tilted | done | One dealing rule for any count; no title missing in 462 settings per count, covers 0.70 / 0.63 in wide. A34. |
| CP-D | **Checkpoint D**: covers | approved 2026-12-25 | Page: https://claude.ai/artifact/PGA1DnQ8yUSPBiCHohejzT. Owner: keep the 22 pt header and the even 3 x 6 grid; star the next titles on a switch (CP-D.1). |
| CP-D.1 | Star the next titles on a switch | done | The switch to the tri-fold stars titles after the last starred one until its cover has 15 (or 18); not with added covers or an uploaded front cover. A40. |
| 8.1 | Tour, phone, help text, CLAUDE.md | done | Four tour sentences where the switch shows; a Classic cover with no header closes up; CLAUDE.md section "Formats: bifold and tri-fold". Launch rehearsal passed, one fix round. A35 to A37. |
| CP-E | **Checkpoint E**: launch (owner turns the flag on) | waiting | Page: https://claude.ai/artifact/HtQXUPHES8c3tuhhpn1ppz. Nothing merges into `main` until the owner says launch. |
| CP-E.1 | Two messages the owner asked for | done | A too-long paste says a tri-fold holds up to 20; a tri-fold's PDF message says how to fold it. A38. |
| CP-E.2 | Quick Add keeps the rows that didn't fit | done | Closing the window no longer drops them, in both formats. A39. |
| CP-E.3 | The page holds still | done | A paste no longer slides the sheet, and the empty title boxes are there from the first paint. Both formats. A41. |
| 9.1 | Type study, on paper | done | Four sheets; recommends sheet 3 (Oswald 13 / Oswald 11 / Source Sans 3 11). Drafts of at most 265 characters fit 90% of real-title lists, 295 only 10%. A44. |
| CP-F | **Checkpoint F**: owner prints the type study and picks | approved 2026-12-27 | Page: https://claude.ai/artifact/TkEJ1pqXy72kikMsXQzyqK (PDFs sent in chat December 25, 2026). Also settles A18 and CP-C. 9.3 and 9.4 go ahead with sheet 3 meanwhile (O22). **Owner printed 3C, folded it and it came out well, then picked 11 / 10 (O27, CP-F.2).** |
| CP-F.1 | Tri-fold titles at 12 pt, bold | done | Owner: "change trifold title font size to 12", then, shown both, "yes bold for title". The rest of sheet 3 stays, provisional until the print pick (O22, O23). Sheet 3C (sent in chat) shows it. A57. |
| CP-F.2 | Tri-fold titles at 11 pt, author lines at 10 | done | Owner's pick after the print. O27, A72. |
| 9.2 | Each format keeps its own list text styles | done | Fonts, colors, bold and italic changed on the bifold carry until set on the tri-fold; sizes never do. Saved in styles.trifoldListStyles; defaults in CONFIG.FORMATS.trifold.listStyles. A45. |
| 9.3 | The chosen type, as the tri-fold's defaults | done | Oswald 13 (titles 12 bold since CP-F.1) / Oswald 11 / Source Sans 3 11, provisional (O22); NOTES 9.3 says what to edit for another pick. A PDF now waits for the list's web fonts. A46. |
| 9.4 | Drafts in two lengths | done | (Replaced by CP-G.2: one description per press, and new script files.) Tool side on `trifold`; works with the old script too. The owner deploys the script (files sent in chat December 25, 2026; not in the repo). Short drafts at most 265 characters. A47. |
| 10.1 | Quick Add can draft every title it adds | done | A box in Multiple titles, off every time; 3 at a time, with progress and Stop at the foot of the preview. Not yet run against the real script (NOTES 10.1 says what to watch). A48, A49, A54, A55. |
| 10.2 | The tour in either format | done | One Format step; the tri-fold's sample list has 18 titles, 15 starred. The five new titles' cover IDs were looked up on Open Library (English editions; the pictures themselves not seen from here). A56. |
| 11.1 | Extension: lists longer than 20 titles | done | The popup presses the page's own "Show next" button and offers every title; the first 20 start checked. (It loaded by itself until CP-G.1.) In 1.2.0. The owner tries it on a real long list before the upload. A50 to A53. |
| 11.2 | Extension: buttons for the tri-fold's counts | done | First 13/14/15 and 18/19/20, grouped by format; version 1.2.0. The owner uploads it at the launch, not before. A42, A43. |
| CP-G | **Checkpoint G**: round two, for the owner to try | approved 2026-12-27 | Page: https://claude.ai/artifact/BFXTetp8zBp1X4qJBQnZBK (extension packages and the drafter script sent in chat December 25, 2026). The owner tried it all and deployed the drafter script; only the launch is left. |
| CP-G.1 | Extension: load the next 20 when asked | done | The popup opens with the first 20 and "Load next 20" brings one batch per press, unchecked. Owner: "I don't want to give the user that many all at once." O24, A60 to A62. |
| CP-G.2 | One draft per press, sized for the format on screen | done | Up to 295 characters on the bifold, 260 on the tri-fold (O26); a switch changes no description. The owner deploys the script (final files sent in chat December 26, 2026, replacing the earlier ones; not in the repo). O25, A63 to A66. |
| CP-G.3 | Reset everything keeps the format | done | Owner asked. A blank tri-fold instead of a jump back to the bifold. A69. |
| CP-G.4 | A better-looking Quick Add | done | Owner asked; nothing it does changed. A71. |
| CP-G.5 | Fold ticks on the tri-fold's inside | done | Owner asked. A73. |

## Rules for every chunk

- **Done means**, all four, in this order:
  1. `npm run lint` and `npm run test` pass.
  2. `npm run stamp` has been run if any local CSS/JS changed, and
     `npm run stamp -- --check` passes.
  3. `npm run check:bifold` reports 19/19 identical.
  4. `npm run check:trifold` passes: the chunk's own acceptance script plus
     every earlier chunk's, so nothing built before breaks.
- **Acceptance scripts**: a chunk that changes behavior adds
  `tools/trifold-check/chunks/<id>.mjs` (for example `chunks/2.3.mjs`). It
  imports from `../lib.mjs`, opens the app with `?trifold=1`, prints one line
  per check (`ok   <what>` / `FAIL <what>: <why>`) and exits 1 on any FAIL.
  Checks assert numbers from `SPEC.md`, not just "renders".
- **Read narrowly.** `app.js` is ~12,000 lines. Read only the functions this
  plan names (grep for `function <name>`), then follow calls outward as
  needed. Use an Explore agent for broad searches. Do not read whole files.
- **Notes**: anything the next chunk must know (a surprise, a trap, an
  invariant) goes in `docs/trifold/NOTES.md`, not CLAUDE.md. CLAUDE.md is
  updated once, in 8.1. Exception: if a chunk changes a rule CLAUDE.md
  states (a schema, a cross-file dependency), fix that sentence in place so
  CLAUDE.md is never wrong.
- **Decisions** the spec doesn't cover follow `DECISIONS.md`.
- **Trade-offs**: when a value balances two measurable things, measure a
  range and choose from the curve; record the numbers.
- **Branded instances** cannot be exercised end to end from the cloud
  environment (Firebase hosts are not allowed). Drive them by setting
  `window.LIBRARY_CONFIG` and dispatching `library-config-ready` in the
  acceptance script, which is the event `applyLibraryConfig` listens for.

## Stage 1: format switch and the three-panel sheet

No owner checkpoint: automated checks decide.

### 1.1 Flag and format table
- **Goal**: everything format-specific lives in one table; nothing visible
  changes.
- **Read**: `config.js`; `tests/config.test.js`; `SPEC.md` sections 1, 2,
  4-7.
- **Do**: add `CONFIG.TRIFOLD_ENABLED: false` and `CONFIG.FORMATS` with a
  `bifold` and a `trifold` entry holding every number from the spec: pages
  and their panels (id, width, role), titles per panel, title order, limits
  by number of back elements, cover box, QR code size, collage canvas
  size, cover counts and default. Bifold values must equal what the code
  uses today. Add `BookUtils.isTrifoldAvailable({ enabled, hostname,
  search })` (pure: enabled, or localhost / 127.0.0.1 / `*.pages.dev` with
  `trifold=1`). Tests for the table's invariants (each page's widths sum to
  1056; limits are per - elements; bifold numbers match today's constants)
  and for the helper.
- **Traps**: don't remove or rename existing constants yet; other code uses
  them.
- **Accept**: unit tests; `check:bifold`. No script needed (nothing visible).

### 1.2 Format setting and control
- **Goal**: a list can be bifold or tri-fold; the choice is saved.
- **Read**: `serializeState`, `applyState`, `init`; `TOUR_SAMPLE_STATE` in
  tour.js; `enterTourMode` / `exitTourMode`; `MOBILE_MENU_CONTROLS` if the
  control goes in the header.
- **Do**: `ui.format` per spec section 8. The control appears only when
  `isTrifoldAvailable`. Switching sets a format marker on `#preview-area`
  (and whatever else rendering keys off) and re-renders. When the tri-fold
  is not available, a saved `'trifold'` renders as bifold and is saved back
  unchanged. Tour forces bifold and restores. Log the control's placement in
  `DECISIONS.md`.
- **Traps**: `serializeState` schema couplings (CLAUDE.md cross-file table):
  `applyState`, `TOUR_SAMPLE_STATE`, `isDraftStateEffectivelyEmpty` (format
  is a setting, so it does not count as content). A new `<select>` must not
  use `.font-select`.
- **Accept** (`chunks/1.2.mjs`): control absent without `?trifold=1`,
  present with it; switching flips the marker; a saved `.booklist` (capture
  the Save download) carries `ui.format` and reloads into the same format;
  an older file without it opens as bifold.

### 1.3 The three-panel sheet
- **Goal**: tri-fold pages render as three panels at printer widths.
- **Read**: `index.html` preview markup (`#print-page-1/2`); the `.page`,
  `.panel`, `.page-divider` and `.print-mode` rules in styles.css; `exportPdf`.
- **Do**: add `#flap-panel` and `#inside-middle-panel` (hidden in bifold),
  widths and fold lines from `CONFIG.FORMATS`, padding per spec section 2
  **including print mode**.
- **Traps**: `[hidden]` vs `display` specificity (CLAUDE.md "Known CSS
  Pitfalls"); `.print-mode .panel` resets padding; the bifold's
  `.page-divider` must stay as is.
- **Accept** (`chunks/1.3.mjs`): panel widths 348/354/354 and 354/354/348 on
  screen and in print mode; fold lines visible in the editor, hidden in
  print mode; a tri-fold PDF exports two pages.

## Stage 2: titles into the panels

### 2.1 Twenty slots underneath
- **Goal**: every list holds 20 slots; the bifold still shows and uses 15.
- **Read**: every `CONFIG.TOTAL_SLOTS` use (grep; about 5 in app.js, plus
  tests); `applyState`'s slice/pad; `createBlankBook`; the star caps
  (`starCap`, `maxStars`); `renderExtraCoversGrid`'s "from list" covers
  13-15; Quick Add's fill-blank-slots logic; search-add.
- **Do**: the array holds 20 (suggested: a new `CONFIG.LIST_SLOTS: 20`,
  keeping `TOTAL_SLOTS` where it means the bifold's 15). The bifold renders
  and counts only its first 15.
- **Traps**: anything that walks `myBooklist` (starring, collage covers,
  Quick Add's blank-slot search, Folio's context, the extras grid) must
  only see the format's visible slots, or a hidden title 16 would land on
  a bifold cover. Old files pad to 20; nothing may slice a 20-slot list to
  15 and lose titles.
- **Accept** (`chunks/2.1.mjs`): an old 15-slot state opens with 20 slots and
  15 visible; a 20-row Quick Add paste on the bifold adds 13 and leaves the
  rest in the textarea as today; starring and the collage ignore hidden
  slots.

### 2.2 Titles into the panels
- **Goal**: tri-fold titles fill inside left, middle, right, flap, back, 4
  per panel; limits 18 / 19 / 20.
- **Read**: `renderBooklist`, `createListItem`, `getListItemsInOrder`,
  `updateBackCoverVisibility`, `handleLayoutChange`, `renumberListItems`.
- **Do**: drive placement, back-slot count and `MAX_BOOKS` from
  `CONFIG.FORMATS`. Back panel order: titles, QR block, logo.
- **Traps**: list order is not DOM order (the back cover precedes the inside
  pages); `getListItemsInOrder` is the one place that knows the order.
- **Accept** (`chunks/2.2.mjs`): 18 titles land 1-4 / 5-8 / 9-12 / 13-16 /
  17-18 with QR and logo; 19 and 20 with one or neither; position numbers
  match.

### 2.3 Reordering across panels
- **Goal**: drag, arrow keys, the position box and the phone sheet's Up /
  Down work across all five tri-fold title panels.
- **Read**: `initializeSortable`, `handleBookReorder`, `commitPosition`,
  `createListItemControls`, `updateBookEditActions`; CLAUDE.md "Drag reorder
  shows where a title will land" and "Testing drags headlessly".
- **Do**: Sortable on every title panel of the current format
  (`draggable: '.list-item'`), the controls-on-the-right rule for
  right-hand panels, live renumbering mid-drag.
- **Accept** (`chunks/2.3.mjs`): pointer drags across every panel boundary in
  both directions land where the live numbers said; arrow-key moves and
  position-box commits; undo restores; a no-op drop pushes no undo step.

### 2.4 Switching formats, phone check
- **Goal**: switching never loses a title; the tri-fold works in the phone
  layout.
- **Read**: the format switch from 1.2; `setMobileView`,
  `computeFitToWidthZoom`, `openBookEditSheet`; Folio's context provider in
  `init`.
- **Accept** (`chunks/2.4.mjs`): 18-title tri-fold to bifold shows 13 (or 15
  with QR and logo off), back to tri-fold shows all 18, in the same order;
  autosave survives a reload in between; at 390 px wide the preview fits and
  the tap-to-edit sheet moves titles with the right "N of M".

### Checkpoint A: titles in place
The runner publishes the review page (see the skill) with tri-fold
screenshots of both pages, a full and a nearly empty list, the format
control, and every agent decision since the start. Wait for approval.

## Stage 3: back panel and two logos

### 3.1 Back panel parity
- **Do**: tri-fold back per spec section 5: titles, QR block (144 px tall,
  120 px code) and logo box (144 px tall) spread evenly; bottom padding 24
  when QR/logo is last, 27 when a title is.
- **Accept** (`chunks/3.1.mjs`): measured block heights and code size; equal
  gaps between all pieces; padding in both modes for all four QR/logo
  combinations; nothing overflows with every description at maximum.

### 3.2 Two logos in the tool
- **Read**: `serializeState` (`brandingIsLibraryDefault`), `applyState`,
  `_extractImages`, `_resolveImageRef`, the branding uploader wiring and its
  Use Default button, `BookUtils.isDraftStateEffectivelyEmpty` and its tests.
- **Do**: spec section 6 for the public tool.
- **Traps**: the draft-empty helper is coupled to the saved schema (CLAUDE.md
  says so explicitly); the IndexedDB image store must resolve both logos
  after a reload; Load-file rollback must keep both.
- **Accept** (`chunks/3.2.mjs`, plus unit tests): upload in each format shows
  only there; switching swaps logos with no upload; the fallback shows the
  bifold logo fitted, with the hint; save, reload and Load round-trip both;
  delete removes only the current format's.

### 3.3 Two logos on branded instances
- **Read**: `applyLibraryConfig`; `admin/admin.js` `brandingPathFromId`,
  `openLibraryModal`, `handleLibraryFormSubmit`; CLAUDE.md "Library doc
  schema" row of the cross-file table.
- **Do**: spec section 6, branded part. Add a generated
  `assets/img/libraries/test/logo-trifold.png` (1900 x 900) for testing.
- **Traps**: admin save is a whole-document `setDoc`; the admin console
  shares no code with `assets/`; library-default flags for both logos.
- **Accept** (`chunks/3.3.mjs`): with `window.LIBRARY_CONFIG` set and
  `library-config-ready` dispatched, each format shows its logo; with no
  `brandingImagePathTrifold`, the fallback; Use Default restores the right
  one. Admin form: a unit-level or DOM check that the checkbox round-trips
  the field. Note in the ledger that a real branded sign-in was not run.

## Stage 4: title blocks and wrapping

### 4.1 Title block rebuilt for wrapping
- **Goal**: the description can flow under the cover box; with wrapping off
  every pixel is as today.
- **Read**: `createListItem`, `createListItemDetails`, the `.list-item`,
  `.cover-uploader` and `.list-item-details` rules; `setupPlaceholderField`;
  `handlePastePlainText`; `captureStyleGroups` (its GOTCHA comment);
  CLAUDE.md on contenteditable placeholders and native undo.
- **Do**: per spec section 3. The wrap setting per format in saved state,
  defaults tri-fold on, bifold off; the control in the Description box.
- **Traps**: the cover box is also the click and drop target for uploads
  (`setupDragDropUpload` only answers file drags); drag handles and
  controls are absolutely positioned against the block; the phone sheet
  edits the same fields.
- **Accept** (`chunks/4.1.mjs`): with wrap on, text below the box's bottom
  edge spans the full column; with it off, `check:bifold` is identical;
  typing, pasting, undo, drag and cover upload still work in a wrapped block.

### 4.2 Tri-fold block sizing
- **Do**: cover box 95 x 114 in the tri-fold, cover centered and fitted
  whole; block min-height 114; text column fills the panel.
- **Accept** (`chunks/4.2.mjs`): box size; a square, a wide and a book cover
  each fitted and centered; gap between blocks at least 10 px with every
  description at ~293 characters (spec measured ~15 px).

### 4.3 Fit warning
- **Do**: when a panel's contents are taller than its space, a visible,
  non-blocking warning in the editor naming the panel (both formats;
  hidden in print mode and the PDF).
- **Accept** (`chunks/4.3.mjs`): an overfull fixture warns, the standard ones
  don't; the warning never reaches the PDF.

### 4.4 Wrapped text in the PDF
- **Do**: confirm html2canvas reproduces wrapped blocks; fix if not.
- **Accept** (`chunks/4.4.mjs`): the PDF page images of a wrapped tri-fold
  match print-mode screenshots in text placement (compare downscaled images;
  only antialiasing-level differences allowed).

### Checkpoint B: the new title blocks
Review page with both formats, wrap on and off, the mixed cover shapes, the
fit warning, and agent decisions since checkpoint A.

### CP-B.1 Fixes from the December review
The owner asked for a thorough review of stages 1 to 4 (December 24, 2026).
These findings were reproduced, most of them twice. All are in this branch
unless noted.
- **Do**:
  1. *Export lock.* Changing format, undo, redo or Load while a PDF is being
     generated captures page 1 before and page 2 after, and still reports
     success. While `isExportingPdf`: disable the format radios (a guard
     inside `setFormat` alone leaves the radio out of step) and ignore undo,
     redo and Load. Restore in `finally`, also after a failed export; never
     re-enable the switch during the tour. (Undo and Load do this on main too;
     the switch makes it easy to hit.) Typing stays allowed.
  2. *Say when titles hide.* Switching to a format that hides titles shows one
     notice, from the switch only (not undo, Load or restore): "The bifold has
     room for 13 titles. The other 5 are hidden, not deleted. Switch back to
     Tri-fold to see them." (live numbers; correct for one title). Where filled
     titles are hidden and the tri-fold is available, both Quick Add "no empty
     slots" messages and any search-add twin say so too: "No empty title
     slots. 5 of your titles are hidden in this format. Switch to Tri-fold to
     see them, or remove a title first."
  3. *Fit warning wording.* It prints, tightly, so "Too full to print" is not
     true, and shortening a title rarely helped. Short: "Text too tight:
     inside left, inside middle". Full: "The text is very tight in the inside
     left panel, and lines may touch when printed. Shorten a description or
     author line there until this message clears." (several panels: "... in
     the inside left and inside middle panels ... in each until ..."). A19's
     width limits must still hold.
  4. *Fit warning at export.* It scrolls out of view with the toolbar, so when
     it is showing, the export's success message adds "Check the inside left
     panel before you print. Its text is very tight."
  5. *Fit check scope.* Skip blank title blocks, which the PDF leaves out
     (false warnings at 13 pt and up). Flag the back panel when the QR
     blurb's own text crosses the title above or the logo below; do not feed
     its height into the sum, which misses it, and keep the block 144 px
     (O10).
  6. *Fit check and scrolling.* `checkPanelFit` writes the scroll position
     back every time and stops a scroll in progress at zooms other than 100%.
     Write it only when it moved more than 1 px.
  7. *Older files on branded instances.* Loading a file saved before the
     tri-fold hides the library's tri-fold logo. A file with no
     `images.brandingTrifold` key at all whose bifold logo is the library
     default gets the library's tri-fold logo; a key that is present and null
     still means deleted. Amends A15.
  8. *No trace before launch.* The hidden `#description-wrap-row` is the
     Description box's last child, so the row above keeps a 6 px margin on
     booklister.org. Make the box exactly main's height when it is hidden.
  9. *Focus ring* on the format switch is clipped; draw it inside:
     `outline: 2px solid #fff; outline-offset: -4px`. Leave the cover count
     buttons alone.
  10. *Long words on phones* run past the tri-fold's column: `overflow-wrap:
      break-word` on `.title-field` and `.author-field`.
  11. *Preview chip.* Work out the tri-fold state once at load, so the switch
      never disagrees with the page (two tabs, or Stay on the leave warning).
      Keep keyboard focus when the library list arrives and rebuilds the
      panel. At 390 px the longer label must not cover more of Generate PDF
      than main's does.
- **Accept** (`chunks/CP-B.1.mjs`): each item fails on the code before the fix
  and passes after; item 8 compares the Text & Styling panel without
  `?trifold=1` against heights measured on main. Earlier chunk scripts that
  pin old strings are updated, not loosened.

### CP-B.2 Close the test gaps the review found
70 faults were planted one at a time; 15 that a user or the owner would notice
passed every check. The app is right in each case; the checks are missing. No
app code changes here.
- **Do** (new checks, each proven by planting its fault once and reverting):
  1. A full bifold (13, 14, 15) refuses another title from search-add and
     Quick Add's Single tab, and puts nothing in a hidden slot.
  2. The tri-fold takes titles 16 to 20 from a spreadsheet paste and from
     search-add, and refuses the next one.
  3. On a branded instance, a logo the user uploaded survives the library
     config arriving, in both formats.
  4. The preview chip's Tri-fold switch on a routed `*.pages.dev` host: on, off,
     kept across a library switch, `?trifold=` dropped from the address, and
     hidden once `TRIFOLD_ENABLED` is true.
  5. The wrap choice alone is autosaved; hidden titles keep their stars on a
     bifold load with 12 shown titles starred; the extra covers grid is
     rebuilt on a switch; a logo still uploading during a switch lands in the
     format it started in; a `javascript:` tri-fold logo is dropped.
  6. `check:bifold -- --only=<name>` exits 1 when it captured nothing.
  7. Correct the false statements the review listed: CLAUDE.md on where title
     limits come from (`CONFIG.FORMATS`), on `SLOTS_PER_INSIDE_PANEL`, app.js's
     length and the test files; SPEC.md section 3's "about 15 px" (true at 285
     characters with one-line author lines, 0 px at 293 with call numbers, see
     A18); NOTES.md 1.1 (what reads `FORMATS`, `isTrifoldAvailable`'s fourth
     field) and its page count for a stylesheet edit (8 with 404.html);
     lib.mjs's header, which names an export that does not exist.
- **Accept**: `chunks/CP-B.2.mjs`, plus unit tests where a check needs no
  browser.

### CP-B.3 Leftovers from CP-B.1's checks
- **Do**:
  1. Reset (both choices) and starting the tour are refused while a PDF is
     being generated, like Load: page 1 was the old list and page 2 the blank
     one. Leaving a tour that outlasts an export needs no lock.
  2. On phones, More > "Load saved list" (and any other proxy of a disabled
     control) shows as disabled during an export instead of doing nothing.
  3. The "no empty title slots" message says turning off the QR and logo
     toggles shows the hidden titles even when they sit past slot 15, which
     the bifold never shows. Say it only when it is true.
  4. Branded instances: a draft saved before the tri-fold that holds the
     user's own logo, restored before the library config arrives, gets the
     library's tri-fold logo. Loading the same state as a file shows the
     user's. Make the draft agree with Load (A15).
  5. Pin a null `brandingTrifold` through draft reload and undo, and add a
     DECISIONS row for the phone word wrap (`overflow-wrap`), which also
     reaches the bifold.
  6. main's December 24 fixes, merged here: `data-is-blank` now means "nothing
     to print" (`BookUtils.isEmptySlot`), and `exportPdf` takes unfilled
     prompts out of html2canvas's copy. Check that both hold on the tri-fold
     (all five panels, wrap on and off), that the fit check measures what
     prints, and that nothing still says a typed title is missing. Describe
     both in CLAUDE.md (PDF Export; Collage extras for `reorderDrawnCovers`).
  7. `chunks/2.3.mjs`'s "dropped at the corner" check fails now and then on
     the bifold (seen on the code before CP-B.1 too). Find out whether the
     drop or the check is at fault and make it reliable without loosening
     what it proves.
- **Accept**: added to `chunks/CP-B.1.mjs` or a small `CP-B.3.mjs`; 2.3.mjs
  passes ten times in a row, three at a time.

## Stage 5: first real print

### 5.1 Print kit
- **Do**: produce PDFs (an 18-title tri-fold with QR and logo; a tri-fold
  with mixed cover shapes and the longest descriptions; the same list as a
  bifold, for comparison) and a one-page checklist: print double-sided the
  way the bifold is printed, fold flap-in first, then check that the folds
  meet the panel edges, the flap closes flat, the QR code scans on two or
  three phones including an older one, type and logo read well.

### Checkpoint C: owner prints, folds, scans
The only step no agent can do. Findings go back as new chunks (for example
a narrower flap, which is one number in `CONFIG.FORMATS`).

## Stage 6: front cover, canvas and first layouts

### 6.1 Collage canvas per format
- **From the December review**: nothing yet says what a finished cover does on
  a format switch. The two canvases differ in shape and an auto-generated
  cover keeps art for titles the new format hides. Decide and log it (rebuild
  an auto-generated cover; never touch an uploaded one).
- **Also**: the bifold's upload hint is written in app.js in three places as
  well as in index.html (search "4800" and "upload"), and the Looks scratch
  canvas is sized in `openLooksModal`, not in `renderLookCoverCanvas`.
- **Read**: `createCollageCanvas`, `renderLookCoverCanvas` (scratch canvas),
  `generateCoverCollage`, the front cover uploader, `compressImage` callers.
- **Do**: spec section 7 canvas and upload sizes.
- **Accept** (`chunks/6.1.mjs`): tri-fold cover image 1913 x 4800; uploader
  box 306 x 768; bifold covers unchanged.

### 6.2 Tri-fold cover counts
- **From the December review**: `applyState` caps restored stars at 15
  whatever the format, so on the tri-fold any undo, redo or reload removes
  stars from *visible* titles (worse than A6 says). The restore cap must be
  the shown format's own limit. Accept also needs: star 18, undo something
  else, still 18; the same after reload and Load.
- **Also**: four places accept only 12, 16 or 20 and turn 15 and 18 into 12:
  `BookUtils.getRequiredCovers`, `getCollageCoverCount`,
  `setCollageCoverCount` and `applyState`. A tri-fold list opened where the
  tri-fold is unavailable must save its count back unchanged, as `ui.format`
  does.
- **Read**: `getCollageCoverCount`, `setCollageCoverCount`,
  `renderExtraCoversGrid`, the BookUtils counting functions and their tests.
- **Do**: 15 (default) and 18; no extras grid in tri-fold; auto-starring and
  refusal messages as on the bifold.
- **Accept** (`chunks/6.2.mjs`): the count control shows 15/18 in tri-fold and
  12/16/20 in bifold; too few starred covers is refused with the bifold's
  message.

### 6.3 Tri-fold cover header sizes
- **Read**: `drawTitleBarAt`, `getCoverTitleStyles`.
- **Do**: measure the title bar at 1913 px for the default header and for
  long ones, across a range of sizes; pick starting sizes from the curve;
  log the numbers in `DECISIONS.md`.

### 6.4 Honeycomb and Jigsaw
- **Read**: `planHoneycomb`, `assignHoneycombTitles`, `planJigsaw`,
  `layoutJigsaw`, `cutJigsawSeams` and their tests; `drawLayoutHoneycomb`,
  `drawLayoutJigsaw`.
- **Do**: both layouts at the tri-fold canvas, 15 and 18 covers; the other
  four layouts stay available: they draw already, stage 7 tunes them right
  after, and nothing reaches booklister.org before E (runner, December 25).
- **Accept**: new unit tests at 1913 x 4800 for both rules (every title whole
  at least once; repeats never touch) at every bar position and Cover Size up
  to 100. At 105 and 110 the whole-title rule bends on purpose (measured here:
  up to 10 of 18 titles not whole), so use the existing test's floor there:
  every title at least 80% visible;
  `chunks/6.4.mjs` draws both and checks the image size; bifold covers
  unchanged.

## Stage 7: the other four layouts

6.4 and stage 7 are built side by side: 6.4 and 7.1 in the main checkout, 7.2
and 7.3 in a second, 7.4 in a third. Decision rows are reserved so they do not
clash: A30 (6.4), A31 (7.1), A32 (7.2), A33 (7.3), A34 (7.4).

One chunk per layout (7.1 Classic with its Shelves option, 7.2 Masonry, 7.3
Staggered, 7.4 Tilted, which is last because its patterns are hand-tuned per
count). Each: geometry for 15 and 18 on the tri-fold canvas, every title bar
position, the layout's own settings; the layout becomes available in
tri-fold; `check:bifold` identical. Acceptance scripts draw every count and
bar position and save the images to `tools/trifold-check/out/` for the
checkpoint.

### Checkpoint D: covers
Review page with every layout at 15 and 18 covers and the cover header
sizes from 6.3.

## Stage 8: finish

### 8.1 Tour, phone, help text, CLAUDE.md
- **Also**: Classic with no header leaves a hole where the title bar would be
  (0.48 in at Top and Bottom, 0.6 in between rows elsewhere, two to three
  times the bifold's). Close it on the tri-fold; the bifold stays as it is.
  Extend 7.1.mjs to every bar position without a header.
- Tour runs in bifold (verified); phone layout pass over a tri-fold;
  any help text or hints that name page counts or panel names; one concise
  CLAUDE.md section on the tri-fold (pointing here for history) and updates
  to the cross-file dependency table; fold `NOTES.md` into it.

### Checkpoint E: launch
The owner turns on `CONFIG.TRIFOLD_ENABLED`. Not an agent's call. The
review page must also say:
- **To pull the tri-fold after launch, set the flag back to false, change the
  config test line back to `toBe(false)` and run `npm run stamp`. Never revert
  the code**: today's version cuts a 20-title list to 15 on its first edit and
  drops its tri-fold logo (tested both ways). What people with tri-fold lists
  then see: the bifold, with titles 16 to 20 hidden and no notice saying so
  (Save keeps them), and a tri-fold cover the app made showing and printing
  narrow in the bifold's box until they press Create Cover. The sentences below
  would name a tri-fold nobody can make, so change them back too.
- **San Rafael's tri-fold logo is in the repo** (`assets/img/libraries/sanrafael/
  logo-trifold.png`, made from its bifold logo December 27, 2026, both with
  sanrafael.gov/library). It shows only once "Has a tri-fold logo" is checked for
  San Rafael in the admin console, after the launch.
- Add tri-fold logos to real libraries only after the new admin console is
  live, and refresh open admin tabs: today's console erases the field when a
  library is saved.

**The steps** (rehearsed in 8.1 with the flag on: tests, both checks, tour,
phone, preview chip):
1. In `assets/js/config.js` set `TRIFOLD_ENABLED: true` (and drop the comment
   above it that says not to).
2. `npm run stamp`. The flag is inside a file whose address carries its
   content hash; without this, browsers keep the old copy and the tests fail.
3. In `tests/config.test.js` change the line under "Launching the tri-fold
   changes the next line" to `toBe(true)`. No other test or check needs
   editing.
4. `npm run lint && npm run test && npm run check:bifold && npm run
   check:trifold`, all passing.
5. Merge `origin/main` into `trifold` first. Resolve any index.html conflict
   by taking either side and running `npm run stamp`, then rerun step 4.
6. Merge `trifold` into `main` and push. Every host launches at once,
   branded libraries included.
7. Upload Booklister Helper 1.2.0 to the three stores the same day
   (`npm run package:extension`, `npm run build:store`, notes in
   `extension/STORE_LISTING.md`). `extension.html` describes its new buttons
   from the moment of the merge, and the stores' reviews take a while.
8. The sentences below are already in the pages, and so is the wording on
   privacy.html, terms.html and for-libraries.html about Quick Add's drafting
   box and "Load next 20" (owner approved December 26, 2026). **Before the
   merge, set "Effective" and "Last updated" on privacy.html and terms.html to
   the launch date.** No notice on the page: nothing new is collected.

**Sentences that stop being true at launch.** The owner said to update
them (December 25, 2026), so they are already changed on `trifold` and go live
with the merge:

| Where | Before | On `trifold` |
|---|---|---|
| index.html, `<meta name="description">` (search results) | "...builds cover collages, exports a bifold PDF." | "...builds cover collages, exports a print-ready bifold or tri-fold PDF." |
| about.html, first paragraph | "You pick titles, arrange them on a two-page bifold, generate a cover collage..." | "You pick titles, arrange them on a bifold or a tri-fold, generate a cover collage..." |
| about.html, How it works | "The output is an 11"x8.5" landscape bifold at 600 DPI. Print it double-sided, fold it in half, and you have a finished booklist." | "The output is an 11"x8.5" landscape sheet at 600 DPI. Print it double-sided, fold it in half (or in thirds for a tri-fold), and you have a finished booklist." |
| about.html, How it works | "Booklister does one thing: two-page bifold booklists for library displays." | "Booklister does one thing: folded booklists for library displays, as a bifold with up to 15 titles or a tri-fold with up to 20." |
| about.html, About Folio | "Booklister makes folios, so naming the mascot after the format felt right." | "Booklister started out making folios, so naming the mascot after the format felt right." |
| extension.html, Multiple titles | "...since most published lists run longer than the 13-15 slots on a Booklister booklist." | "...since most published lists run longer than a Booklister booklist, which holds 13 to 15 titles as a bifold and 18 to 20 as a tri-fold." |
| extension.html, Multiple titles (11.2) | "...First N controls (the First N selector picks 13, 14, or 15)..." | "...or the numbers beside Bifold and Tri-fold, which pick that many titles from the top of the list: 13, 14, or 15 for a bifold and 18, 19, or 20 for a tri-fold, as many as each one holds." |
| for-libraries.html, What a branded instance includes | "You would need to provide a logo image for your library with a min resolution of 3000 x 900 px so that it prints at high quality." | Add after it: "If you plan to make tri-folds, a second version at 1900 x 900 px fits their narrower panel better." |
| extension/README.md, line 25 | "...but a Booklister booklist has 13-15 slots." | "...but a Booklister booklist holds 13 to 15 titles as a bifold and 18 to 20 as a tri-fold." |
| README.md, Cover collage | "auto-generated front cover from 12, 16, or 20 starred books, in four layouts (Classic, Masonry, Staggered, Tilted) with a customizable title bar" | "auto-generated front cover from your starred titles (12, 16, or 20 covers on a bifold, 15 or 18 on a tri-fold), in six layouts (Classic, Honeycomb, Jigsaw, Masonry, Staggered, Tilted) with a customizable title bar" |
| README.md, PDF export | "...folded into a bifold brochure (back cover + front cover on one side, two inside panels on the other)" | "...folded into a bifold or tri-fold brochure" |

Still true as they are: the "Why I built it" paragraph (it says what the owner
wanted then), the social share image (it shows a bifold), contact, privacy
and terms.

# Round two (owner decision O19, December 25, 2026)

What the owner asked for once the tri-fold worked: type and description
length tuned for its narrow panels, a tour that runs in either format, bulk
drafting in Quick Add, and two extension updates. Built on `trifold` like
the rest, one row at a time, with the rules above.

**In parallel**: 11.1 and 11.2 touch only `extension/`, its page and its
tests, so they can run in a worktree beside any other row. Everything else
edits `app.js`; run those one after another.

**From the owner**, both received on December 25: the current Apps Script
source (9.4) and a saved BiblioCommons list with more than 20 titles (11.1).

**Left out on purpose**: the call number on its own line (O20); a character
counter for people who write their own descriptions (offered, not wanted
yet); a "Shorten" button, because it would send the drafter text it is not
sent today (O21).

## Stage 9: type and length for the narrow panel

The list text is still the bifold's (title Georgia 13 pt, author Calibri bold
12, description Calibri 11) in a column of about 201 px instead of 360. The
app's own "By Name - CALL" line usually takes two lines there, which is the
main cause of crowding (A18). O3 kept the bifold's sizes until the owner had
paper in hand; O19 reopens it.

### 9.1 Type study, on paper
- Measure, do not guess: for each candidate, characters per line, how many
  of a realistic set of bylines fit on one line, and the longest description
  that leaves the 10 px floor between four titles (the A18 cases). Candidates
  come from `CONFIG.FONTS`: today's faces, and narrower or more economical
  ones at the same size before any smaller size. **Shorten text or narrow the
  face before shrinking type**: people read these standing at a display. No
  candidate's description is under 10 pt.
- Check that the font is really used in the PDF (this environment renders
  Georgia as Liberation Serif and Calibri as Carlito; Google fonts do load).
  Say on the page which faces will look different on the owner's machine.
- Output: at most four sheets, same list, one candidate each, today's first,
  each named on the sheet's margin-safe area, plus a page that shows them side
  by side with their numbers and the description length each allows. Reuse
  `print-kit.mjs`.
- No app change.
- **Accept**: the numbers come from a script in `chunks/9.1.mjs`; every sheet
  shows zero overfull panels at its own description length.

### Checkpoint F: the owner prints and picks
Page with the PDFs, the numbers and a recommendation. It asks for one pick,
answers A18 (how full is too full) and doubles as Checkpoint C's print test:
folds, front to back alignment, QR codes. The build carries on with rows that
do not need it.

### 9.2 Each format keeps its own list text styles
- The Title, Author and Description boxes (font, size, bold, italic, color,
  line spacing, alignment) show and change the format on screen, like the
  cover header sizes (A29). Until someone changes one on the tri-fold, it
  follows the format's default from `CONFIG.FORMATS`.
- Decide and log: whether a style changed on the bifold carries to the
  tri-fold. Default: font family, color, bold and italic carry until changed
  there; sizes and line spacing never do.
- Old files and drafts open exactly as they did: styles saved without
  tri-fold ones are the bifold's, and the tri-fold takes its defaults.
- Touches `captureStyleGroups`, `applyStyles`, `serializeState`/`applyState`,
  undo, the tour's blank reset, `TOUR_SAMPLE_STATE`. Read CLAUDE.md on
  `.font-select` and `[data-style-group]` first.
- Ships with today's values, so nothing looks different yet.
- **Accept**: round trips through switch, save, load, undo, reload and tour;
  bifold 19/19.

### 9.3 The chosen type, as the tri-fold's defaults
- The owner's pick goes into `CONFIG.FORMATS.trifold`. A tri-fold list made
  before this (previews only) keeps what it saved.
- Re-measure A18's cases and the QR blurb; update SPEC.md section 3, the fit
  notes and the print kit's numbers.

### 9.4 Drafts in two lengths

(Replaced by CP-G.2, O25: one description per press, sized for the format on
screen, and a switch changes none. Below is what was asked for first.)

- **One request, two descriptions.** The drafter writes the bifold's (42 to
  45 words, at most 295 characters) and a short one for the tri-fold (target
  from 9.1's pick) from the same research, the short one cut from the
  finished long one and put through the same fact checks. No second search,
  no second count against the daily limits.
- The tool keeps both with the title and shows the format's. **A switch swaps
  them only where the description on screen is still exactly the drafted
  text.** Edited, pasted and older descriptions never change; the fit warning
  covers those. Nothing is ever redrafted by a switch. Undo of the switch
  brings the other back.
- New book field: every reader in CLAUDE.md's dependency table (book shape,
  serialization), `createBlankBook`, and `sanitize` on load.
- **The Apps Script is not in the repo and must not be** (owner's decision;
  see CLAUDE.md, "Description drafter"). The owner pastes the source into the
  session. Give back complete replacement functions with where each goes, and
  a way to try them. Every "New version" deploy is live for library staff at
  once, so the tool must work with the old script (no short text: behave as
  today) and the old tool with the new script.
- What is sent stays what the terms page lists: the short target is one more
  word target among the tuning knobs. If anything else would be sent, stop
  and ask (O21).
- Read "Description drafter" in CLAUDE.md before touching a prompt: the
  drafter is paused on purpose, so change nothing about how the long one is
  written.
- **Accept**: with a stubbed endpoint: both lengths stored, swapped both ways,
  edits safe, old-script answers fine, a file saved and loaded keeps both.
  Live runs are the owner's, from a short list of titles on the page.

## Stage 10: the tool

### 10.1 Quick Add can draft every title it adds
- A checkbox in Quick Add's Multiple titles tab: "Draft descriptions for
  these titles". **Off every time the window opens.** Separate from the
  Search tab's auto-draft setting, which it neither reads nor changes. Shown
  only where the drafter is (`isDrafterAvailable()`), and not where a library
  requires source text.
- Says what it costs before Add is pressed: how many drafts it will use. A
  person has 100 a day by default (libraries can change it).
- Drafts a few at a time (start at 3; measure against the script's limits
  with the owner), in list order, each title showing "Drafting description..."
  as now. Progress in one line ("Drafting 4 of 18") with a **Stop** button.
- Stops the rest at once on `limit`, `signin`, `not-allowed` or `busy`, says
  how many were done, and restores the others' prompts. One failed title does
  not stop the rest.
- Text typed meanwhile is left alone; deleted, moved and undone titles are
  handled by key. A PDF, Load, Reset or the tour during a run: decide, log.
- Each request is exactly what the Magic button sends today.
- **Accept**: 18 titles against a stubbed slow endpoint; Stop, limit reached
  half way, deletion and undo during a run; nothing shown on the public tool.

### 10.2 The tour in either format
- The tour runs in the format the user is in, and gives everything back as
  now. Today it always runs in the bifold (`enterTourMode`).
- `TOUR_SAMPLE_STATE` has 13 titles; a tri-fold needs 15 starred ones with
  covers and looks right with 18. Add Terry Pratchett titles the same way
  (facts and cover IDs checked, no embedded images).
- Every step reads right in both formats and on a phone: counts (12 and 15;
  12 / 16 / 20 and 15 / 18), the extra covers section the tri-fold does not
  have, panels, the wrap checkbox, how to fold. The `formatNote` sentences go
  where the step itself now says it.
- No Format step unless the switch shows. Switching during the tour stays
  locked.
- **Accept**: a full run in both formats at 1440 and 390 px, every spotlight
  on screen and every number right; leaving half way restores the list; the
  bifold's run is unchanged apart from the notes.

## Stage 11: Booklister Helper (the browser extension)

Released by the owner to three stores, so each version needs
`STORE_LISTING.md` notes and `npm run package:extension`. Since
December 25, 2026 the environment allows marinet.bibliocommons.com and
gateway.bibliocommons.com, but **BiblioCommons answers list pages
(`/v2/list/display/...`) with its own 403**, while `/v2/lists` and
`/explore/featured_lists/staff_picks` load. That is the site refusing an
automated visitor: do not work around it. robots.txt also asks for 120
seconds between requests and disallows `/v2/availability/`.

### 11.1 Lists longer than 20 titles
- Asked for by a librarian who could not select past the first 20. The popup
  shows only what the page's own data holds (`extractListBibs` reads
  `state.list.items`), so later titles are never offered.
- How a long list loads the rest, from page 1 of a 100-title list the owner
  saved after pressing its button twice: there are no page addresses. The page
  ends in "Show next 20 items" (`button[data-key="load-more"]`), which adds 20
  cards; the embedded JSON keeps the first 20 (`list.pagination` is `{count,
  limit, pages, page}`). The request behind the button is not in the file, so
  it is **pressed, not imitated**. Page 2 turned out not to be needed.
- (Now only when asked, 20 at a time: O24, CP-G.1.)
  The popup offers every title, in list order, loading the rest itself, with
  progress and what to do if a load fails. Sort, All, None and the First N
  buttons work on the whole list. Keep the gateway calls gentle
  (`mapWithConcurrency`). No new permissions.
- **Accept**: unit tests on the saved page, trimmed; a list of 20 or fewer
  behaves as today.

### 11.2 Buttons for the tri-fold's counts
- First 13 / 14 / 15 gain **18 / 19 / 20**, grouped and labeled by format.
  (15 and 18 are the tri-fold's *cover* counts; its lists hold 18 with QR code
  and logo, 19 with one, 20 with neither.) Measure the popup's row first.
- `extension.html`, the store text and `npm run build:store` images follow.
- Not released before the launch. If the launch is close when 11.1 is done,
  make both one version.

### Checkpoint G: round two
Page: what changed, what to try on the preview, what is left for the owner
(deploy the script, upload the extension). If the launch has happened by then,
approval merges to `main` under the launch's rules.
