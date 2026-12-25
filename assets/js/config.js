/**
 * Booklister - Configuration
 * All application constants in one place.
 */
(function() {
  'use strict';

  const CONFIG = {
    // Layout
    // The bifold's title slots (CONFIG.FORMATS.bifold.maxBooks[0]).
    TOTAL_SLOTS: 15,
    // Slots every list holds underneath, in every format: the largest
    // format's title limit (the tri-fold's 20). A format shows and counts
    // only its first FORMATS[f].maxBooks[0] (BookUtils.getFormatBooks),
    // so a bifold hides titles 16-20 rather than dropping them, and a
    // file saved before the tri-fold (15 slots) is padded to this.
    LIST_SLOTS: 20,
    SLOTS_PER_INSIDE_PANEL: 5,
    BACK_COVER_START_INDEX: 10,

    // Dynamic max books based on UI toggles
    MAX_BOOKS_FULL: 15,
    MAX_BOOKS_ONE_ELEMENT: 14,
    MAX_BOOKS_BOTH_ELEMENTS: 13,

    // Cover dimensions (pixels at screen resolution)
    COVER_THUMB_WIDTH: 110,
    COVER_THUMB_HEIGHT: 132,
    FRONT_COVER_WIDTH: 480,
    FRONT_COVER_HEIGHT: 768,

    // Collage generation
    MIN_COVERS_FOR_COLLAGE: 12,
    MAX_COVERS_FOR_COLLAGE: 20,
    // The most work BookUtils.planTilted spends looking for the best Tilted
    // cover, in covers placed plus lines compared (it finishes the placement
    // it is on). A title bar of up to 30% of the page needs 250,000 or less
    // at every setting measured; without a limit one filling the page took
    // up to 1.2 million. Too low a limit changes covers people already have.
    TILTED_SEARCH_LIMIT: 300000,

    // Tri-fold format (docs/trifold/). Off on booklister.org until the
    // owner launches it; BookUtils.isTrifoldAvailable also accepts
    // ?trifold=1 on localhost and *.pages.dev previews, plus the preview
    // chip's toggle on *.pages.dev. Do not turn this on as part of
    // building the format.
    TRIFOLD_ENABLED: false,
    // localStorage key for the preview chip's Tri-fold toggle ('1' / '0').
    // Read and written on *.pages.dev only (app.js, preview-helper.js).
    PREVIEW_TRIFOLD_STORAGE_KEY: 'booklister.previewTrifold',
    // Smallest header size worked out from the bifold's, in points (the
    // size boxes' own min). One the user types is kept as typed.
    HEADER_SIZE_MIN_PT: 8,
    // The list text styles that carry from the bifold to a format that
    // has none of its own (BookUtils.getListStyles). Sizes do not.
    LIST_STYLES_CARRIED: ['font', 'color', 'bold', 'italic'],
    // The format a list has when nothing says otherwise (ui.format).
    DEFAULT_FORMAT: 'bifold',

    // Everything format-specific, one entry per format, in CSS pixels at
    // 96 px/in (the unit of the preview and the PDF export). The numbers
    // come from docs/trifold/SPEC.md. The bifold entry must equal what
    // the code uses today; tests/config.test.js ties it to the older
    // constants above and below (TOTAL_SLOTS, MAX_BOOKS_*,
    // COVER_THUMB_*, FRONT_COVER_*, BRANDING_*), which stay
    // until the code reading them moves to this table.
    //
    // - label: what the format switch calls the format, for messages.
    // - pages: the two printed pages, left to right, each panel with its
    //   element id (no '#'), width, role: 'titles' (title blocks
    //   only), 'back' (titles, then the QR block and the logo), 'front'
    //   (the cover), and name: what the fit warning calls the panel
    //   (user-facing, lower case). Each page's widths sum to the 1056 px
    //   sheet.
    // - panelPaddingPx: left, right and top padding of every panel, and
    //   the bottom padding unless a title block is last in the panel, in
    //   which case it is titleLastPaddingBottomPx (the descender buffer).
    // - titlesPerPanel / titleOrder: list order fills the panels in
    //   titleOrder, titlesPerPanel each; the back panel gives one title's
    //   place to each back element shown (QR block, logo).
    // - maxBooks: title limit indexed by how many back elements are
    //   shown (0, 1 or 2). maxBooks[0] is also the format's slot count:
    //   the leading slots of the list it shows and counts
    //   (BookUtils.getFormatSlotCount); the rest of LIST_SLOTS is hidden.
    // - coverBox / blockGapPx / textColumnPx: a title block's cover box,
    //   the gap after it, and the text column (null: the rest of the
    //   panel's content width).
    // - qr: the QR block's height and gap, and the on-page size of the
    //   code itself (always generated at QR_SIZE_PX).
    // - logoBox / frontCoverBox: on-page boxes; *UploadHint is the
    //   [works, ideal] pixel size the uploader's hint text names.
    // - collageCanvas: the generated cover in canvas pixels. Stored in
    //   pixels, not inches, because the tri-fold's 3.1875 in is 1912.5 px
    //   at 600 DPI and a canvas would truncate that to 1912.
    // - coverCounts / defaultCoverCount / extraCoversGrid: the collage
    //   cover counts offered, the default, and whether covers past the
    //   default count can come from the extra covers grid (without it,
    //   every cover comes from the list). No count belongs to two formats
    //   (BookUtils.countUsesExtraCovers).
    // - starsOnSwitch: whether switching to this format stars the next
    //   titles its cover needs (BookUtils.pickSwitchStars, DECISIONS.md
    //   A40).
    // - keepsUploadOnCountChange: whether picking another count leaves an
    //   uploaded front cover in its box (DECISIONS.md A28). The bifold
    //   empties or replaces it, as it always has.
    // - classicGrids: Classic's [columns, rows] for each cover count.
    // - classicSideShare: the space at each side of a Classic row, as a
    //   share of the space between its covers, by cover count (missing =
    //   1, all equal). The tri-fold's six rows of 18 leave more width over
    //   than they can use (DECISIONS.md A31).
    // - classicNoHeaderAspect: with no header, Classic's rows close up over
    //   the title bar's place and covers may grow as tall as this width /
    //   height (2:3, a book's own shape) to fill the page (DECISIONS.md
    //   A35). null = the bifold, which leaves the bar's margins empty, as
    //   it always has.
    // - coversStandOnShelf: with shelves on and Stretch off, whether a
    //   square or wide cover stands on its shelf (A31). The bifold centers
    //   it above the shelf, as it always has.
    // - honeycomb: the white line between cells, and how many heights the
    //   comb is tried at above 100% Cover Size (BookUtils.planHoneycomb).
    // - jigsaw: BookUtils.planJigsaw's options. For both, the tri-fold's
    //   are what its narrow page needs (measured, DECISIONS.md A30) and
    //   the bifold's are the original values.
    // - masonry / staggered: null = the bifold's fixed columns and rows.
    //   Otherwise BookUtils.planMasonry / planStaggered choose per list:
    //   the fewest columns or rows, from this many up, at which every
    //   title shows whole. maxCost: above it (gaps nearly lined up, or
    //   slivers at the page edge; 0 is ideal) one more is tried; higher
    //   means larger covers and more slivers. maxBarMove: how far Masonry
    //   may move the title bar from Classic, Center and Lower, as a share
    //   of the page (DECISIONS.md A32, A33).
    // - headerSizesPt: the front cover header's starting sizes: shared
    //   styling, then lines 1 to 3 of per-line styling. Every other
    //   format's follow the bifold's in the proportion these two entries
    //   set until one is typed there (BookUtils.getHeaderSizes). The
    //   tri-fold's were measured at its 1913 px (DECISIONS.md A29).
    // - listStyles: the starting type of each title's text, keyed by the
    //   Text & Styling tab's boxes (title, author, desc). The bifold's
    //   must match index.html (config test). Another format shows its own
    //   until something is changed there, except that a font, color, bold
    //   or italic changed on the bifold carries over
    //   (LIST_STYLES_CARRIED, BookUtils.getListStyles; DECISIONS.md A45).
    //   The tri-fold's come from the type study (A44, A46; titles 12 bold: A57), until the
    //   owner has picked on paper (O22).
    // - tiltedCoverShare: Tilted at 100% Cover Size draws covers whose
    //   whole set, one of each title with its gutters, takes this share of
    //   the page beside the title bar (BookUtils.planTilted; measured in
    //   DECISIONS.md A34). null = the bifold's own patterns in app.js,
    //   hand-tuned for 12, 16 and 20 covers.
    // - foldHint: how to fold it, added to the "PDF download started"
    //   message. '' = the bifold, which needs no telling. It names the
    //   front cover, not left or right, because those swap when the sheet
    //   is turned over (DECISIONS.md A38).
    // - wrapDescriptionDefault: whether descriptions flow under the cover
    //   box by default (each format remembers its own setting).
    // - draftLength: which of a drafted description's two lengths the
    //   format shows (BookUtils.getDescriptionForFormat).
    FORMATS: {
      bifold: {
        label: 'Bifold',
        pages: [
          { id: 'print-page-1', panels: [
            { id: 'back-cover-panel', widthPx: 528, role: 'back', name: 'back cover' },
            { id: 'front-cover-panel', widthPx: 528, role: 'front', name: 'front cover' },
          ] },
          { id: 'print-page-2', panels: [
            { id: 'inside-left-panel', widthPx: 528, role: 'titles', name: 'inside left' },
            { id: 'inside-right-panel', widthPx: 528, role: 'titles', name: 'inside right' },
          ] },
        ],
        panelPaddingPx: 24,
        titleLastPaddingBottomPx: 27,
        titlesPerPanel: 5,
        titleOrder: ['inside-left-panel', 'inside-right-panel', 'back-cover-panel'],
        maxBooks: [15, 14, 13],
        coverBox: { widthPx: 110, heightPx: 132 },
        blockGapPx: 10,
        textColumnPx: 360,
        // placeholderFontPt: the empty blurb's hint text size, null = the
        // blurb's own size.
        qr: { blockHeightPx: 144, codePx: 144, gapPx: 14, placeholderFontPt: null },
        logoBox: { widthPx: 480, heightPx: 144 },
        logoUploadHint: [[1500, 450], [3000, 900]],
        frontCoverBox: { widthPx: 480, heightPx: 768 },
        frontCoverUploadHint: [[1500, 2400], [3000, 4800]],
        collageCanvas: { widthPx: 3000, heightPx: 4800 },
        coverCounts: [12, 16, 20],
        defaultCoverCount: 12,
        extraCoversGrid: true,
        starsOnSwitch: false,
        keepsUploadOnCountChange: false,
        classicGrids: { 12: [3, 4], 16: [4, 4], 20: [4, 5] },
        classicSideShare: {},
        classicNoHeaderAspect: null,
        coversStandOnShelf: false,
        honeycomb: { linePt: 6, phases: 4 },
        jigsaw: { maxRows: 7, apart: false },
        masonry: null,
        staggered: null,
        headerSizesPt: { simple: 40, lines: [35, 25, 20] },
        listStyles: {
          title: { font: "'Georgia', serif", sizePt: 13, color: '#000000', bold: false, italic: false },
          author: { font: "'Calibri', sans-serif", sizePt: 12, color: '#000000', bold: true, italic: false },
          desc: { font: "'Calibri', sans-serif", sizePt: 11, color: '#000000', bold: false, italic: false },
        },
        tiltedCoverShare: null,
        foldHint: '',
        wrapDescriptionDefault: false,
        draftLength: 'long',
      },
      trifold: {
        label: 'Tri-fold',
        // The flap and the inside right are the two faces of one panel,
        // 1/16 in narrower so it tucks in and the brochure closes flat.
        pages: [
          { id: 'print-page-1', panels: [
            { id: 'flap-panel', widthPx: 348, role: 'titles', name: 'flap' },
            { id: 'back-cover-panel', widthPx: 354, role: 'back', name: 'back' },
            { id: 'front-cover-panel', widthPx: 354, role: 'front', name: 'front cover' },
          ] },
          { id: 'print-page-2', panels: [
            { id: 'inside-left-panel', widthPx: 354, role: 'titles', name: 'inside left' },
            { id: 'inside-middle-panel', widthPx: 354, role: 'titles', name: 'inside middle' },
            { id: 'inside-right-panel', widthPx: 348, role: 'titles', name: 'inside right' },
          ] },
        ],
        panelPaddingPx: 24,
        titleLastPaddingBottomPx: 27,
        titlesPerPanel: 4,
        // Inside spread first, then the flap, then the back.
        titleOrder: ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'],
        maxBooks: [20, 19, 18],
        // The bifold box's 5:6 shape at 86 %.
        coverBox: { widthPx: 95, heightPx: 114 },
        blockGapPx: 10,
        textColumnPx: null,
        // The empty blurb's 230-character hint fits the ~160 x 132 px box
        // only at 8.5 pt or less (measured; decision A11), so 8 pt.
        qr: { blockHeightPx: 144, codePx: 120, gapPx: 14, placeholderFontPt: 8 },
        logoBox: { widthPx: 306, heightPx: 144 },
        logoUploadHint: [[950, 450], [1900, 900]],
        frontCoverBox: { widthPx: 306, heightPx: 768 },
        frontCoverUploadHint: [[950, 2400], [1900, 4800]],
        collageCanvas: { widthPx: 1913, heightPx: 4800 },
        coverCounts: [15, 18],
        defaultCoverCount: 15,
        extraCoversGrid: false,
        starsOnSwitch: true,
        keepsUploadOnCountChange: true,
        classicGrids: { 15: [3, 5], 18: [3, 6] },
        classicSideShare: { 18: 0.6 },
        classicNoHeaderAspect: 2 / 3,
        coversStandOnShelf: true,
        honeycomb: { linePt: 4, phases: 24 },
        jigsaw: { maxRows: 10, apart: true },
        masonry: { minColumns: 3, maxCost: 0.6, maxBarMove: 0.04 },
        staggered: { minRows: 4, maxCost: 0.6 },
        headerSizesPt: { simple: 20, lines: [22, 17, 14] },
        listStyles: {
          title: { font: "'Oswald', sans-serif", sizePt: 12, color: '#000000', bold: true, italic: false },
          author: { font: "'Oswald', sans-serif", sizePt: 11, color: '#000000', bold: false, italic: false },
          desc: { font: "'Source Sans 3', sans-serif", sizePt: 11, color: '#000000', bold: false, italic: false },
        },
        tiltedCoverShare: 0.6,
        foldHint: 'Fold the front cover in last, so it ends on top.',
        wrapDescriptionDefault: true,
        draftLength: 'short',
      },
    },

    // QR Code
    QR_SIZE_PX: 900,
    QR_ERROR_CORRECTION: 'H',

    // PDF Export
    PDF_DPI: 600,
    PDF_CANVAS_SCALE: 600 / 96, // True 600 DPI (6.25x scale at 96 DPI base)
    PDF_WIDTH_IN: 11,
    PDF_HEIGHT_IN: 8.5,

    // Branding area
    BRANDING_WIDTH: 480,
    BRANDING_HEIGHT: 144,

    // Zoom panel — the widest viewport that still gets the reflowed
    // horizontal bar. Above this the panel keeps its vertical block and
    // starts expanded; at or below it the panel starts collapsed into
    // its toggle so a half-screen window isn't covered on load. MIRRORS
    // the `max-width: 1100px` ceiling on the NARROW-DESKTOP ZOOM PANEL
    // media query in styles.css — change both or the starting state and
    // the layout disagree.
    ZOOM_PANEL_REFLOW_MAX_PX: 1100,

    // Timing
    NOTIFICATION_DURATION_MS: 3000,
    NOTIFICATION_DURATION_SUCCESS_MS: 1500,
    // Messages of three or four sentences: titles hidden by a format
    // switch, and an export with very tight panels.
    NOTIFICATION_DURATION_LONG_MS: 9000,
    // Max notifications held while the tool is hidden (auth modal /
    // awaiting library config) before the oldest are dropped.
    MAX_DEFERRED_NOTIFICATIONS: 10,
    AUTOSAVE_DEBOUNCE_MS: 400,
    // Network time limits. Without one a stalled request leaves search
    // saying "Searching..." or a title's Magic button disabled forever
    // (Safari has no default fetch timeout). The drafter normally answers
    // in 11-25s and its own budget stops polish at 45s, but one run has
    // taken 110s, and a run cut off here still counts against the day's
    // limit, so 150s only ends a genuine stall.
    OPEN_LIBRARY_TIMEOUT_MS: 30000,
    DRAFTER_TIMEOUT_MS: 150000,
    // One cover image (collage build). Data URLs load instantly; this only
    // bites on a remote cover whose host stops answering.
    IMAGE_LOAD_TIMEOUT_MS: 30000,
    PDF_RENDER_DELAY_MS: 300,
    // Fit warning (docs/trifold/PLAN.md 4.3): a title panel warns when
    // its contents need more than this many px beyond its content
    // height. Absorbs subpixel layout rounding, nothing more.
    FIT_WARNING_TOLERANCE_PX: 0.5,
    // ...re-measured this long after the last change (typing, a style or
    // a toggle). A check costs ~9 ms at zoom 1 and ~28 ms at other zooms
    // (it re-lays the preview at the PDF's zoom 1; measured on a 20-title
    // tri-fold), so it waits out a burst of keystrokes instead of running
    // per keystroke.
    FIT_CHECK_DELAY_MS: 150,
    // Font dropdown type-ahead: pause longer than this and the typed
    // buffer resets, so the next keystroke starts a fresh match.
    FONT_TYPEAHEAD_RESET_MS: 800,

    // Quick Add — soft cap on rows the Spreadsheet tab will accept in a
    // single paste. Anything beyond this is sliced off and the user is
    // told via the success notification. Guards against accidental
    // whole-file pastes; a typical booklist holds 12–15 books anyway.
    QUICK_ADD_MAX_PASTE_ROWS: 500,

    // The byline words the app knows how to WRITE onto an author line and
    // to READ back off one. Single source of truth for three consumers:
    // the byline picker in the Author style box, the transform that
    // rewrites the lines, and the AI drafter's author parse in app.js.
    // Keeping one list is the point: a word the picker can write but the
    // parse can't recognize means the drafter silently searches for
    // "Por Gabriel Garcia Marquez". Adding a language is one entry here.
    //
    // Values must be SINGLE words with no whitespace (enforced in
    // tests/config.test.js). stripBylinePrefix matches a word followed by
    // whitespace at position zero, so a compound like "Escrito por" could
    // be written but never read back, which would reintroduce the exact
    // drafter bug this list exists to prevent.
    //
    // `opener: true` additionally permits the word to be matched INSIDE
    // the first few words of a line, as the tail of a hand-written opener
    // ("Edited by", "Escrito por"). Default it off. A word that doubles as
    // a surname particle MUST NOT carry it: with `opener` on Von, the line
    // "Ludwig von Beethoven" scans as opener "Ludwig von" plus author
    // "Beethoven", and applying a word silently deletes the first name.
    // Getting this wrong loses data; leaving it off only means a compound
    // opener in that language is prepended to rather than replaced, which
    // is visible on the line and one keystroke to undo.
    //
    // Por serves Portuguese as well as Spanish. Languages whose byline is
    // a suffix (Chinese uses a trailing 著) or more than one word
    // (Vietnamese "Tác giả") cannot be expressed here at all; that is a
    // limit of the prefix model, not an oversight.
    // `value` is the word written onto the author line and read back off
    // it. `label` is DISPLAY ONLY, shown in the picker: it names the
    // language so Di and Ni and Von are not opaque to someone who did not
    // build this list. Never write `label` onto a line, and never match
    // against it; stripBylinePrefix and the drafter parse both work from
    // `value`. The word leads and the language follows, because the word
    // is what is being chosen. Por is labelled for both languages it
    // serves. Measured at 160px for the longest against 179px of usable
    // width in the select, so nothing truncates; check that again before
    // adding a label longer than "Por (Spanish, Portuguese)".
    // `language` is the language the description drafter writes in when
    // a title's author line opens with this word (see
    // BookUtils.getBylineLanguage); a line with no known word gets
    // DRAFTER_DEFAULT_LANGUAGE. It is sent to the Apps Script as plain
    // English text, so write the language's English name. A language
    // other than English wins even over pasted source text (the Apps
    // Script's rule); with "By" or no word, pasted text is answered in
    // its own language. Por can only carry one, so it says Spanish, and a
    // Portuguese list gets Spanish descriptions, pasted Portuguese text
    // included.
    BYLINE_PREFIXES: [
      { value: 'By', label: 'By (English)', opener: true, language: 'English' },
      { value: 'Por', label: 'Por (Spanish, Portuguese)', opener: true, language: 'Spanish' },
      { value: 'Par', label: 'Par (French)', language: 'French' },
      { value: 'Di', label: 'Di (Italian)', language: 'Italian' },
      { value: 'Ni', label: 'Ni (Tagalog)', language: 'Tagalog' },
      { value: 'Von', label: 'Von (German)', language: 'German' },
    ],

    // Search
    SEARCH_RESULTS_PER_PAGE: 20,

    // API
    OPEN_LIBRARY_SEARCH_URL: 'https://openlibrary.org/search.json',
    OPEN_LIBRARY_COVERS_URL: 'https://covers.openlibrary.org/b/id/',
    OPEN_LIBRARY_EDITIONS_LIMIT: 100,

    // Placeholders
    PLACEHOLDER_COVER_URL: 'https://placehold.co/110x132/EAEAEA/333333?text=Upload%20Cover',
    PLACEHOLDER_NO_COVER_URL: 'https://placehold.co/110x132/EAEAEA/333333?text=No%20Cover',
    PLACEHOLDER_QR_URL: 'https://placehold.co/900x900/EAEAEA/333333?text=QR+Code',
    PLACEHOLDER_COLLAGE_COVER_URL: 'https://placehold.co/300x450/EAEAEA/333333?text=No%20Cover',

    // Text placeholders
    PLACEHOLDERS: {
      title: '[Enter Title]',
      author: '[Enter Author]',
      callNumber: '[Call #]',
      description: '[Enter a brief description here...]',
      authorWithCall: '[Enter Author] - [Call #]',
      qrText: "Enter your blurb here. To link to an online list (like Bibliocommons), open the Back Cover tab and paste the URL in the 'QR Code URL' field, then click Update. You can also click the QR code square to upload your own image. Remember to test the code with your phone!",
    },

    // Transparent 1x1 GIF (used to clear image elements while keeping placeholder text visible)
    TRANSPARENT_GIF: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',

    // QR uploader empty-state placeholder. Static PNG matching the
    // pre-custom-QR-feature placehold.co rendering pixel-for-pixel,
    // shipped locally so we don't depend on placehold.co at runtime.
    QR_PLACEHOLDER_IMG: 'assets/img/qr-placeholder.png',

    // Colors
    PLACEHOLDER_COLOR: '#757575',

    // Available fonts (single source of truth for all font dropdowns)
    FONTS: [
      { value: "'Abril Fatface', serif", label: 'Abril Fatface' },
      { value: "'Alfa Slab One', system-ui", label: 'Alfa Slab One' },
      { value: "'Amatic SC', cursive", label: 'Amatic SC' },
      { value: "'Anton', sans-serif", label: 'Anton' },
      { value: "'Arvo', serif", label: 'Arvo' },
      { value: "'Bangers', system-ui", label: 'Bangers' },
      { value: "'Bebas Neue', sans-serif", label: 'Bebas Neue' },
      { value: "'Bitter', serif", label: 'Bitter' },
      { value: "'Bungee', system-ui", label: 'Bungee' },
      { value: "'Calibri', sans-serif", label: 'Calibri' },
      { value: "'Caveat', cursive", label: 'Caveat' },
      { value: "'Cinzel', serif", label: 'Cinzel' },
      { value: "'Cormorant Garamond', serif", label: 'Cormorant Garamond' },
      { value: "'Courier Prime', monospace", label: 'Courier Prime' },
      { value: "'Creepster', system-ui", label: 'Creepster' },
      { value: "'Crimson Text', serif", label: 'Crimson Text' },
      { value: "'Dancing Script', cursive", label: 'Dancing Script' },
      { value: "'EB Garamond', serif", label: 'EB Garamond' },
      { value: "'Fredoka', sans-serif", label: 'Fredoka' },
      { value: "'Georgia', serif", label: 'Georgia' },
      { value: "'Helvetica', sans-serif", label: 'Helvetica' },
      { value: "'Inter', sans-serif", label: 'Inter' },
      { value: "'Josefin Sans', sans-serif", label: 'Josefin Sans' },
      { value: "'Lato', sans-serif", label: 'Lato' },
      { value: "'Libre Baskerville', serif", label: 'Libre Baskerville' },
      { value: "'Lobster', cursive", label: 'Lobster' },
      { value: "'Lora', serif", label: 'Lora' },
      { value: "'Luckiest Guy', system-ui", label: 'Luckiest Guy' },
      { value: "'Merriweather', serif", label: 'Merriweather' },
      { value: "'Montserrat', sans-serif", label: 'Montserrat' },
      { value: "'Nunito', sans-serif", label: 'Nunito' },
      { value: "'Open Sans', sans-serif", label: 'Open Sans' },
      { value: "'Oswald', sans-serif", label: 'Oswald' },
      { value: "'Pacifico', cursive", label: 'Pacifico' },
      { value: "'Permanent Marker', cursive", label: 'Permanent Marker' },
      { value: "'Playfair Display', serif", label: 'Playfair Display' },
      { value: "'Poppins', sans-serif", label: 'Poppins' },
      { value: "'Quicksand', sans-serif", label: 'Quicksand' },
      { value: "'Raleway', sans-serif", label: 'Raleway' },
      { value: "'Roboto', sans-serif", label: 'Roboto' },
      { value: "'Roboto Slab', serif", label: 'Roboto Slab' },
      { value: "'Source Sans 3', sans-serif", label: 'Source Sans 3' },
      { value: "'Special Elite', monospace", label: 'Special Elite' },
      { value: "'Staatliches', system-ui", label: 'Staatliches' },
      { value: "'Times New Roman', serif", label: 'Times New Roman' },
    ],

    // Looks: curated cover-style presets ("stamps", not themes — applying
    // one sets values and walks away; nothing tracks which look is active).
    // Each look patches ONLY cover styling: styles.coverTitle fields plus
    // the layout-related ui fields listed in its `ui` block. Book-block
    // text styles, books, images, and the user's cover text are never
    // touched by a look.
    //
    // Field notes:
    // - months: 1-12 values during which the look is FEATURED in the
    //   Front Cover tab's 3-chip strip. [] = year-round filler. The full
    //   gallery always shows every look; months only affect strip order.
    // - sampleText: shown on gallery preview covers when the user has
    //   no cover text of their own (rung 1 of the preview ladder).
    // - chip: [start, end] gradient for the strip chip's swatch.
    // - coverTitle.simple / .lines: same field shapes serializeState
    //   writes to styles.coverTitle — fonts MUST be `value` strings that
    //   exist in CONFIG.FONTS (enforced by tests/config.test.js). Both
    //   are always defined so toggling "Style each line separately"
    //   after applying lands on sensible values either way;
    //   ui.coverAdvancedMode decides which one renders. `lines` holds 2
    //   entries (headline + subline); applyLook pads to the serialized
    //   3-line schema by repeating the last entry, so lines 3+ inherit
    //   the subline style. bgColor2/bgGradientDirection may be omitted
    //   when bgGradient is false (consumers default them).
    // - ui.tilt* fields: only present on tilted looks; non-tilted looks
    //   leave the user's tilt preferences alone.
    // Feature flag: false hides the Looks strip and gallery entirely
    // (initLooks hides #looks-group and wires nothing) WITHOUT removing
    // the code, catalog, or tests. Flip to true to surface the feature.
    LOOKS_ENABLED: false,
    LOOKS_STRIP_COUNT: 3,
    LOOKS: [
      {
        id: 'classic-literary',
        name: 'Classic Literary',
        description: 'Classic layout · shelves · cream on slate',
        months: [],
        sampleText: 'Staff Picks\nOur Favorite Reads',
        chip: ['#1a202c', '#f6e9d4'],
        ui: { coverAdvancedMode: true, collageLayout: 'classic', showShelves: true, titleBarPosition: 'classic' },
        coverTitle: {
          bgColor: '#1a202c', bgGradient: false,
          simple: { font: "'Playfair Display', serif", sizePt: 36, color: '#f6e9d4', bold: true, italic: false },
          lines: [
            { font: "'Playfair Display', serif", sizePt: 40, color: '#f6e9d4', bold: true, italic: false, spacingPt: 0 },
            { font: "'EB Garamond', serif", sizePt: 22, color: '#e2d5bb', bold: false, italic: true, spacingPt: 6 },
          ],
        },
      },
      {
        id: 'summer-reading',
        name: 'Summer Reading',
        description: 'Staggered layout · gradient bar, bottom',
        months: [5, 6, 7, 8],
        sampleText: 'Summer Reading\nPoolside Page-Turners',
        chip: ['#ed8936', '#ed64a6'],
        ui: { coverAdvancedMode: true, collageLayout: 'staggered', showShelves: false, titleBarPosition: 'bottom' },
        coverTitle: {
          bgColor: '#ed8936', bgGradient: true, bgColor2: '#ed64a6', bgGradientDirection: 'to-right',
          simple: { font: "'Pacifico', cursive", sizePt: 36, color: '#FFFFFF', bold: false, italic: false },
          lines: [
            { font: "'Pacifico', cursive", sizePt: 40, color: '#FFFFFF', bold: false, italic: false, spacingPt: 0 },
            { font: "'Quicksand', sans-serif", sizePt: 20, color: '#fff7ed', bold: true, italic: false, spacingPt: 6 },
          ],
        },
      },
      {
        id: 'spooky-season',
        name: 'Spooky Season',
        description: 'Tilted layout · orange on black',
        months: [10],
        sampleText: 'Spine Chillers\nHaunting Reads',
        chip: ['#0d0d0f', '#dd6b20'],
        ui: {
          coverAdvancedMode: true, collageLayout: 'tilted', showShelves: false, titleBarPosition: 'top',
          tiltDegree: -25, tiltOffsetDirection: 'vertical', tiltCoverSizePct: 100,
        },
        coverTitle: {
          bgColor: '#0d0d0f', bgGradient: false,
          simple: { font: "'Creepster', system-ui", sizePt: 40, color: '#ff8c00', bold: false, italic: false },
          lines: [
            { font: "'Creepster', system-ui", sizePt: 44, color: '#ff8c00', bold: false, italic: false, spacingPt: 0 },
            { font: "'Special Elite', monospace", sizePt: 18, color: '#a0aec0', bold: false, italic: false, spacingPt: 8 },
          ],
        },
      },
      {
        id: 'kids-corner',
        name: 'Kids Corner',
        description: 'Masonry layout · primary brights',
        months: [],
        sampleText: 'Kids Corner\nRead With Me',
        chip: ['#4299e1', '#ecc94b'],
        ui: { coverAdvancedMode: true, collageLayout: 'masonry', showShelves: false, titleBarPosition: 'classic' },
        coverTitle: {
          bgColor: '#4299e1', bgGradient: false,
          simple: { font: "'Luckiest Guy', system-ui", sizePt: 36, color: '#FFFFFF', bold: false, italic: false },
          lines: [
            { font: "'Luckiest Guy', system-ui", sizePt: 40, color: '#FFFFFF', bold: false, italic: false, spacingPt: 0 },
            { font: "'Fredoka', sans-serif", sizePt: 20, color: '#ebf8ff', bold: true, italic: false, spacingPt: 6 },
          ],
        },
      },
      {
        id: 'modern-minimal',
        name: 'Modern Minimal',
        description: 'Masonry layout · white bar, tracked caps',
        months: [],
        sampleText: 'New & Notable\nThis Month’s Titles',
        chip: ['#f0f1f3', '#1a202c'],
        ui: { coverAdvancedMode: false, collageLayout: 'masonry', showShelves: false, titleBarPosition: 'classic' },
        coverTitle: {
          bgColor: '#FFFFFF', bgGradient: false,
          simple: { font: "'Bebas Neue', sans-serif", sizePt: 38, color: '#1a202c', bold: false, italic: false },
          lines: [
            { font: "'Bebas Neue', sans-serif", sizePt: 38, color: '#1a202c', bold: false, italic: false, spacingPt: 0 },
            { font: "'Inter', sans-serif", sizePt: 16, color: '#718096', bold: false, italic: false, spacingPt: 6 },
          ],
        },
      },
      {
        id: 'elegant-script',
        name: 'Elegant Script',
        description: 'Classic layout · rosewood bar, bottom',
        months: [],
        sampleText: 'Evening Reads\nStories to Savor',
        chip: ['#7a4f52', '#f7e8d3'],
        ui: { coverAdvancedMode: true, collageLayout: 'classic', showShelves: false, titleBarPosition: 'bottom' },
        coverTitle: {
          bgColor: '#7a4f52', bgGradient: false,
          simple: { font: "'Dancing Script', cursive", sizePt: 40, color: '#f7e8d3', bold: false, italic: false },
          lines: [
            { font: "'Dancing Script', cursive", sizePt: 44, color: '#f7e8d3', bold: false, italic: false, spacingPt: 0 },
            { font: "'Cormorant Garamond', serif", sizePt: 20, color: '#ead9c2', bold: false, italic: true, spacingPt: 4 },
          ],
        },
      },
      {
        id: 'winter-holidays',
        name: 'Winter Holidays',
        description: 'Classic layout · shelves · gold on pine',
        months: [12, 1],
        sampleText: 'Winter Warmers\nCozy Season Reads',
        chip: ['#1a4731', '#f6e9c9'],
        ui: { coverAdvancedMode: true, collageLayout: 'classic', showShelves: true, titleBarPosition: 'classic' },
        coverTitle: {
          bgColor: '#1a4731', bgGradient: false,
          simple: { font: "'Cinzel', serif", sizePt: 34, color: '#f6e9c9', bold: true, italic: false },
          lines: [
            { font: "'Cinzel', serif", sizePt: 38, color: '#f6e9c9', bold: true, italic: false, spacingPt: 0 },
            { font: "'EB Garamond', serif", sizePt: 20, color: '#d9c9a3', bold: false, italic: true, spacingPt: 6 },
          ],
        },
      },
      {
        id: 'comic-pop',
        name: 'Comic Pop',
        description: 'Tilted layout · black on comic yellow',
        months: [],
        sampleText: 'Graphic Novels\nPow! Bam! Read!',
        chip: ['#ffd60a', '#1a202c'],
        ui: {
          coverAdvancedMode: true, collageLayout: 'tilted', showShelves: false, titleBarPosition: 'top',
          tiltDegree: -15, tiltOffsetDirection: 'vertical', tiltCoverSizePct: 100,
        },
        coverTitle: {
          bgColor: '#ffd60a', bgGradient: false,
          simple: { font: "'Bangers', system-ui", sizePt: 38, color: '#1a202c', bold: false, italic: false },
          lines: [
            { font: "'Bangers', system-ui", sizePt: 42, color: '#1a202c', bold: false, italic: false, spacingPt: 0 },
            { font: "'Anton', sans-serif", sizePt: 18, color: '#1a202c', bold: false, italic: false, spacingPt: 6 },
          ],
        },
      },
      {
        id: 'scholarly',
        name: 'Scholarly',
        description: 'Classic layout · navy on paper, top',
        months: [],
        sampleText: 'History & Ideas\nNonfiction Highlights',
        chip: ['#f7f5f0', '#1a365d'],
        ui: { coverAdvancedMode: false, collageLayout: 'classic', showShelves: false, titleBarPosition: 'top' },
        coverTitle: {
          bgColor: '#f7f5f0', bgGradient: false,
          simple: { font: "'Libre Baskerville', serif", sizePt: 30, color: '#1a365d', bold: false, italic: false },
          lines: [
            { font: "'Libre Baskerville', serif", sizePt: 32, color: '#1a365d', bold: false, italic: false, spacingPt: 0 },
            { font: "'Crimson Text', serif", sizePt: 18, color: '#4a5568', bold: false, italic: true, spacingPt: 5 },
          ],
        },
      },
    ],

    // AI drafter configuration sent to the Apps Script with every
    // request. Values here override the script's defaults for
    // production calls (the script's CONFIG only applies to direct
    // GET diagnostic requests that bypass the tool). The easter egg
    // modal (Ctrl+Alt+D / Cmd+Option+D) can override individual values for a
    // single session. Whatever is sent only takes effect if the
    // Apps Script's OVERRIDE_ALLOWLIST includes the field.
    //
    // No TEMPERATURE: the drafter runs on Claude Haiku 5.5, which
    // rejects any non-default sampling value. The script ignores it if
    // an old cached copy of this file still sends one.
    //
    // Effort: owned by the Apps Script, deliberately NOT here. The
    // script sets it per pipeline step (high for the gatekeeper and
    // fact-check, medium for writing), and sending a value from here on
    // every request would flatten that mix. The modal's Effort select
    // sends EFFORT only when someone picks a level, and it applies to
    // every step for that session.
    //
    // Length: deliberately split across tool and script.
    //   TARGET_WORDS_{MIN,MAX} (here) — what the writer is told to
    //     aim for. LLMs follow word targets reliably; they can't
    //     count chars. Owned by the tool so it's tunable via the
    //     modal and shippable via a client push. The max is 45, down
    //     from 47: at 47 words a Spanish blurb (longer words) could run
    //     past the script's print ceiling and draw a trim revision.
    //   MIN_CHARS / MAX_CHARS / LENGTH_TOLERANCE (Apps Script only)
    //     — the server-side acceptance contract. Owned by the Apps
    //     Script so the precision band can be tuned there without
    //     needing a matching client change. Not sent from here.
    // The language the drafter writes in when a title's author line opens
    // with no known byline word. See BYLINE_PREFIXES' `language`.
    DRAFTER_DEFAULT_LANGUAGE: 'English',

    DRAFTER_DEFAULTS: {
      TARGET_WORDS_MIN: 42,
      TARGET_WORDS_MAX: 45,
      DRAFT_COUNT: 3,
      MAX_RETRIES: 2,
    },

    // Quick Add's "Draft descriptions for these titles": how many titles are
    // drafted at once. The script's hourly cap covers every library together
    // (300 by default), so a higher number spends it faster.
    DRAFT_RUN_AT_ONCE: 3,

    // The script's own default for how many drafts a person has a day, for
    // the sentence that says what a run uses. A library's
    // drafterDailyLimitPerPerson is shown in its place; the script decides.
    DRAFTER_DAILY_LIMIT: 100,

    // The word target of the short description the script also writes for
    // the tri-fold (BookUtils.readDrafts keeps the pair). Sent beside
    // DRAFTER_DEFAULTS only where the tri-fold is available; without it the
    // script writes one description, and a script that does not know it
    // ignores it. Four words under the long one's: at the 5.4 to 5.7
    // characters a word measured in English, 205 to 240 characters. The
    // character limit itself (265, decision A44) is the script's.
    DRAFTER_SHORT_TARGET: {
      SHORT_TARGET_WORDS_MIN: 38,
      SHORT_TARGET_WORDS_MAX: 42,
    },
  };

  // Expose globally
  globalThis.CONFIG = CONFIG;
})();
