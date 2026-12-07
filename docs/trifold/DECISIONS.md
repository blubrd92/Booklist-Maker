# Tri-fold decisions log

Three kinds of entry, newest last within each section:

- **Owner decisions** are final. They are also written into `SPEC.md`.
- **Defaults set during planning** were proposed and not objected to. The
  owner can overturn one at any checkpoint.
- **Agent decisions** are calls an agent made because the spec was silent.
  Each is reviewed at the next checkpoint.

## When the spec is silent

Do not stop to ask the owner. Choose, in this order:

1. Whatever matches how the **bifold already behaves**.
2. If the choice is a trade-off between two measurable things (a size
   against a gap, a count against legibility), **measure a range of values
   and choose from the curve**. Record the numbers, not just the pick.
3. Otherwise the option that is **simplest to undo**.

Then add an entry under "Agent decisions" with the chunk ID, what was
decided, why, and what would change it. The runner lists new entries on the
next checkpoint page.

Never decide by yourself to: change the bifold, change saved-file formats
beyond what `SPEC.md` describes, change Firestore rules, regenerate the
bifold baseline, change `privacy.html` or `terms.html`, or turn on
`CONFIG.TRIFOLD_ENABLED`. Those wait for the owner.

## Owner decisions

| ID | Decision | Date |
|---|---|---|
| O1 | Panel widths 348 / 354 / 354 px (flap and inside right 1/16 in narrower). | 2026-11-28 |
| O2 | Title blocks behave exactly like the bifold's: even spacing, drag, 27 px bottom buffer when a title is last. | 2026-11-28 |
| O3 | Type sizes stay at the bifold defaults (13 / 12 / 11 pt). | 2026-11-28 |
| O4 | Descriptions wrap under the cover box: on by default for the tri-fold; also offered on the bifold, off by default there. | 2026-11-28 |
| O5 | Covers sit in the box exactly as on the bifold: centered, fitted whole. No top alignment, no wrapping around the image. | 2026-11-28 |
| O6 | Cover box keeps the bifold's 5:6 shape, scaled to 86 %: 95 x 114 px. | 2026-11-28 |
| O7 | 4 titles per panel. | 2026-11-28 |
| O8 | Title order: inside spread first (inside left, middle, right, flap, back). | 2026-11-28 |
| O9 | The tri-fold has its own title limits: 18 / 19 / 20 (QR and logo / one / neither). Lists keep 20 slots underneath. | 2026-11-28 |
| O10 | QR block 144 px tall; QR code 120 px on the tri-fold. | 2026-11-28 |
| O11 | Logo box 144 px tall; each format has its own logo, routed by format. | 2026-11-28 |
| O12 | Front cover counts 15 and 18. | 2026-11-28 |
| O13 | All six cover layouts come to the tri-fold, adapted to its dimensions. | 2026-11-28 |
| O14 | Agents work with five owner checkpoints: after stage 2, after stage 4, stage 5 (print), after stage 7, launch. | 2026-11-28 |
| O15 | Work lands on the `trifold` branch, chunk by chunk, and is merged into `main` only when the owner approves a checkpoint. Replaces the first version (every chunk straight to `main` behind the switch): the switch hides new controls, not changes to code the bifold already uses, so unreviewed chunks would have reached booklister.org. | 2026-11-29 |
| O16 | Nothing merges into `main` until the last checkpoint (E, launch). Checkpoints A to D stay reviews on the `trifold` branch: approval lets the next stage start, and the whole tri-fold reaches `main` once, at launch. Replaces O15's merge at every checkpoint. | 2026-12-07 |

## Defaults set during planning

| ID | Default | Why |
|---|---|---|
| P1 | 15 is the default front cover count (of 15 and 18). | Closest to today's cover size; the owner did not name a default. |
| P2 | With no tri-fold logo, the bifold logo is fitted into the tri-fold box with a hint to upload one. | A list switched to tri-fold suddenly losing its logo would read as a bug. |
| P3 | Branded instances: an admin console checkbox "Has a tri-fold logo" writes `brandingImagePathTrifold`. | Explicit, and avoids requesting a file that may not exist on every load. |
| P4 | Each format remembers its own wrap setting. | Switching formats should not silently change the other format's look. |
| P5 | The tri-fold has no extra-covers grid. | Its 15 and 18 covers come from a list of up to 20. |
| P6 | Panel IDs: existing ones kept, `#flap-panel` and `#inside-middle-panel` added. | The PDF export, tour and image tools use the existing IDs. |

## Agent decisions

| ID | Chunk | Decision | Why | Reviewed |
|---|---|---|---|---|
| A1 | 1.1 | `FORMATS.*.collageCanvas` is stored in pixels (3000 x 4800, 1913 x 4800), not inches like `COLLAGE_WIDTH_IN`. | 3.1875 in x 600 DPI is 1912.5; `canvas.width = in * DPI` would truncate it to 1912, not the spec's 1913. Would change if the spec's canvas size changes. | 2026-12-07 (CP-A) |
| A2 | 1.1 | The table also carries values the spec states that only CSS or HTML uses today: panel padding (24 / 27), block gap (10), QR gap (14), text column (360 / null), and the upload hint sizes as `[works, ideal]` pairs. | One place for every format number; tests tie the bifold's to styles.css and index.html so they cannot drift. Would change if a later chunk needs a value that is not here: add it. | 2026-12-07 (CP-A) |
| A3 | 1.2 | The format switch sits in the preview toolbar beside List Name: a "Format: Bifold / Tri-fold" segmented control (`#format-control`, radios `name="booklist-format"`, the cover-count group's look under its own `.format-group` / `.format-option` classes, since tour.js targets `.collage-cover-count-group`). On narrow windows the hint drops to its own line; on phones it shows in the Preview view under List Name. | The format belongs to the whole list, like its name, and changes what the preview shows, so it sits over the preview rather than in one sidebar tab; not in the header, so no `MOBILE_MENU_CONTROLS` entry or tour retargeting is needed. Would change if the owner wants it in a tab or the header. | 2026-12-07 (CP-A) |
| A4 | 1.2 | Switching format is one undo step (`set-format`, coalesced like other radios within 1 s) and marks the list unsaved; the switch is disabled during the tour. Unknown `ui.format` values read as bifold. | Matches how the bifold treats other list-wide radios (cover count). Simplest to undo. | 2026-12-07 (CP-A) |
| A5 | 1.3 | Fold lines: the bifold keeps its one `.page-divider` (shown only when a fold falls at the page centre); every other fold is a `.fold-line` div that `applyPageLayout()` creates from the panel widths in `CONFIG.FORMATS`, styled like the divider and hidden in print mode the same way. Panel widths are set inline from the table in both formats. | Leaves the bifold's divider markup and rule untouched while every tri-fold position comes from the table; simplest to undo (one function, one CSS rule). Would change if a format needs a fold at its page centre styled differently from the bifold's. | 2026-12-07 (CP-A) |
| A6 | 2.1 | Titles a format hides (16-20 on the bifold) are left exactly as saved: never rendered, starred, unstarred, counted toward the cover or its limits, nor changed by the title and byline transforms. The one exception is "Clear content, keep styles" (`clearContentKeepStyles`), which blanks them with the rest of the list: it applies a state with `books: []`, which `applyState` pads to 20 blank slots (noted in 2.4; behavior unchanged, and undo brings them back). `applyState`'s star cap and the 12-count unstar pass count only the format's slots. | The plan requires hidden slots to be invisible to starring and the collage; leaving them untouched also means the switch itself never costs a title its star or its text. **Until 6.2, a reload in the tri-fold does**: the tri-fold shows all 20 slots, so the next `applyState` there (draft reload, undo/redo, Load) caps the stars at the cover count (12, or 15 in extended mode) in index order, titles 16-20 lose theirs, and switching back to the bifold does not restore them (2.1.mjs pins this). Would change if the owner wants the transforms to reach hidden titles, and must be decided in 6.2 when it sets the tri-fold's star caps. | 2026-12-07 (CP-A) |
| A7 | 2.1 | Search-adding a work that a hidden slot (16-20 on the bifold) already holds adds a second copy to a visible slot under its own key, `<key>#<uuid>`; the result's button then shows the checkmark and removes that copy. After a switch to the tri-fold the title shows twice until one is deleted. | Matches the bifold, where a result not on the visible list is always offered as "Add" and the hidden slot is invisible there; keys stay unique for drag reorder and the drafter; simplest to undo (one key rule, deleting the copy restores the list). Other options: refuse the add with a notice that the title is already in a hidden slot, or offer to move the hidden copy into the visible slot. Would change if the owner prefers either, or if 2.4's format switch surfaces duplicates as a problem. | 2026-12-07 (CP-A) |
| A8 | 2.3 | Title controls (drag handle, position box, star, delete) sit on the right only in a title panel that is the last panel of its page (`BookUtils.isControlsRightPanel`): the inside right in both formats. The flap, back, inside left and middle keep them on the left. | Matches the bifold, whose rule is the same one (its inside right is the last panel of page 2), so the bifold is unchanged. Measured: the controls are 38 px wide and sit 4 px off the block, 42 px in all, inside the 48 px of padding between two panels' content boxes, so a left-controls panel's controls clear the neighbor's content box by 6 px (2.3.mjs measures both such boundaries: middle vs inside left, back vs flap); neither side is better for the middle panels, and left keeps the bifold's default. Until 4.x narrows the tri-fold blocks to their 306 px content, the blocks overflow the content box (about 480 px wide), so today a middle or back title's left controls do sit over the inside left's or flap's overflowing blocks; 4.x must check both against the neighbouring blocks' real rects. Would change if the owner wants the middle panels' controls on the right, or if 4.x widens blocks into the padding. | 2026-12-07 (CP-A) |
| A9 | 2.4 | "At 390 px wide the preview fits" is read as: both print pages sit inside the 390 px screen at the phone's fit-to-width zoom, and nothing in the preview reaches past its edge except the front cover uploader. That uploader is still the bifold's 480 px box in the tri-fold's 354 px front panel, so the tri-fold Preview scrolls sideways by 41 px (scroll width 431 of 390) until 6.1 sizes it to 306 x 768; the bifold has no sideways scroll. 2.4.mjs pins both. | Sizing the uploader is 6.1's job (its spec numbers and its acceptance), and clipping the panels instead would also clip the title controls that hang off the inside right. Would change if the owner wants the overhang gone before 6.1; 6.1 must then turn 2.4.mjs's overhang check into "no sideways scroll". | 2026-12-07 (CP-A) |
| A10 | 3.1 | The back panel's "nothing overflows with every description at maximum" is proven today only with the QR block and logo both shown (two titles: 8.8 px to spare). With three or four titles it cannot hold until 4.x rebuilds the tri-fold title block, so 3.1.mjs pins those three cases as "does not fit yet" (short by 82.8 px with three titles plus the QR block or logo, 177.4 px with four), and 4.x turns them into hard checks. In those cases the panel squeezes the QR block and logo to ~130 px (the bifold's flex behavior, kept). | Today's tri-fold block is the bifold's (110 x 132 cover box, no wrapping) inside a 306 px panel, so a ~293-character description sits in a ~186 px column and the block is ~213 px tall; three of them plus a 144 px piece need 783 of 765 px. The spec's fit (about 15 px between blocks at maximum) is measured with 4.x's 95 x 114 box and wrapping. Sizing blocks is 4.1/4.2's job. Would change if the owner wants the back to fit before 4.x, or if 4.x's blocks still do not fit three plus a 144 px piece. | |
| A11 | 3.1 | On the tri-fold the empty QR blurb's hint (the 230-character `CONFIG.PLACEHOLDERS.qrText`, editor only, never printed) is drawn at 8 pt (`FORMATS.trifold.qr.placeholderFontPt`) instead of the blurb's 12 pt; the bifold keeps the blurb's size. | In the tri-fold's 160 x 132 px hint box the text measured (this environment's fallback face, line height 1.3): 13 pt 338 px, 12 pt 270, 11 pt 210, 10 pt 173, 9.5 pt 165, 9 pt 140, 8.5 pt 132, 8 pt 111, 7.5 pt 104. At the blurb's size it ran ~70 px above and below the block over the titles. 8.5 pt fits with nothing to spare, so 8 pt leaves 21 px for wider faces. Keeps the bifold's text, so nothing to translate or re-word. Would change if the owner prefers a shorter tri-fold hint at the blurb's size (a second placeholder string). | |
| A12 | 3.2 | A tri-fold with no logo of its own shows the bifold logo contained in its 306 x 144 box with an editor-only hint laid over the box's foot: "Showing the bifold logo. Click to upload a tri-fold one" plus the tri-fold size line, 0.7 rem on a 92 % white pill. Print mode (and so the PDF) hides it. The box stays the upload label, so a click anywhere on it uploads the tri-fold logo. With a 3000 x 900 bifold logo (fitted at 306 x 91.8, rows 26 to 118) the two-line hint covers its bottom ~12 px on screen only. One Show Branding toggle serves both formats. | The spec asks for a hint "never blank"; putting it inside the box keeps the back panel's measured layout (3.1) unchanged, and shrinking the fallback logo to clear the hint would make the editor disagree with the print. Would change if the owner prefers the hint on hover only, outside the box, or a single shorter line. | |
| A13 | 3.2 | The fallback has no delete button (CSS hides it; the handler also ignores a click), so the tri-fold box is blank only when the bifold has no logo either, or Show Branding is off. Where the tri-fold is unavailable, upload and delete act on the bifold logo (the format shown) and a tri-fold file's own logo is kept as saved. Use Default restores the current format's library logo; a tri-fold whose library has no `brandingImagePathTrifold` restores the bifold default, which it then shows as its fallback (3.3 confirms with branded configs). | Spec: delete acts on the current format's logo, and the tri-fold has none while falling back; deleting the bifold logo from the tri-fold would reach into the other format. Simplest to undo (one CSS rule, one guard). Would change if the owner wants a way to blank the tri-fold logo while the bifold keeps one. | |
| A14 | 3.3 | Where the library has a tri-fold logo (`body.has-library-branding-trifold`), Use Default also shows over the tri-fold's fallback, at the top of the box (6 px down) so it clears the fallback hint along the foot; print mode hides it as before. Without a library tri-fold logo the fallback shows no Use Default (A13 unchanged). | Deleting the tri-fold library logo leaves the fallback, not an empty box, and the bifold rule (Use Default only in an empty box) would then leave no way back to the library logo short of uploading the file by hand. Showing the button where the bifold shows it (the box holds no logo of its own) matches the bifold. Would change if the owner wants the button on hover only, or the fallback to read as empty. | |
| A15 | 3.3 | `applyLibraryConfig` fills the tri-fold's library logo only where the tri-fold has none, exactly as it does the bifold's, so whichever of the config and the draft restore lands last wins: a draft restored after the config keeps its own tri-fold logo (or none, showing the fallback until Use Default); a config arriving after the restore fills an empty tri-fold, so a tri-fold logo a user deleted comes back on reload, as the bifold's does today. The admin form's hint names the derived `logo-trifold.png` path, live as the ID is typed. | Matches the bifold. Making either format's deletion survive a late config would need a saved "deleted on purpose" marker, a saved-format change the spec does not describe. Would change with that marker. | |
