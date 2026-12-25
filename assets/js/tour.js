/* ==========================================================================
   GUIDED TOUR - Folio narrates

   Folio walks users through Booklister in section-based mini-tours.
   A full tour chains all sections in sequence.
   ========================================================================== */
/* global BooklistApp */

(function() {
  'use strict';

  /* ----------------------------------------------------------------
     SECTION & STEP DEFINITIONS

     Each section has:
       title, description, icon (Font Awesome class), steps[]

     Each step has:
       target    - CSS selector for spotlight (null for general/no-target)
       text      - Folio's narration
       state     - Folio animation state
       prepare   - optional function to set up the view (open tabs, scroll, etc.)
       padding   - optional extra px around spotlight (default 8)
       condition - optional; step is skipped when it returns false

     The tour runs in the format the user is in, so a step that is not true
     of both formats says so:
       {covers}, {coverCounts}, {bifoldTitles}, {trifoldTitles} in any text
                    become the numbers in CONFIG.FORMATS (fillNumbers)
       trifoldText - replaces the text in a tri-fold, on phones too, so a
                    step with a phoneText uses the next one instead
       trifoldNote - added to the text (or phoneText) in a tri-fold; may be
                    a function, and '' adds nothing
     ---------------------------------------------------------------- */

  /**
   * Whether the AI drafter (the Magic button) is available here. False on
   * the public tool, and on any branded instance with disableAutodrafter.
   *
   * The "Your Booklist" section has a matched PAIR of steps gated on this,
   * in the same slot: the Magic button step when it's true, and a
   * write-it-yourself step on the description field when it's false. They
   * are mutually exclusive by construction, so the section is the same
   * length either way rather than coming up a step short on the public
   * tool. If you add a third state, keep the pair exhaustive.
   */
  function drafterEnabled() {
    // Same test as isDrafterAvailable() in app.js: gated instances only.
    return !!(window.LIBRARY_CONFIG && !window.LIBRARY_CONFIG.disableAutodrafter && window.LIBRARY_REQUIRES_AUTH === true);
  }

  // The format switch ships hidden; init() in app.js shows it where the
  // tri-fold is available. The step about it is the only one that asks.
  function formatsOffered() {
    const control = document.getElementById('format-control');
    return !!control && !control.hidden;
  }

  // The format on screen, which is the user's: enterTourMode keeps it and
  // the switch is off until the tour ends.
  function tourFormat() {
    const preview = document.getElementById('preview-area');
    return (preview && preview.dataset.format) || CONFIG.DEFAULT_FORMAT;
  }

  const SECTION_ORDER = [
    'getting-started',
    'search-add',
    'your-booklist',
    'front-cover',
    'customize-style',
    'export-finish'
  ];

  const SECTIONS = {
    'getting-started': {
      title: 'Getting Started',
      description: 'What this tool does and how to use it.',
      icon: 'fa-solid fa-rocket',
      steps: [
        {
          target: '#folio-scene',
          text: "Welcome to Booklister! I'm Folio. Let me show you around. Don't worry if you have a booklist loaded, it'll be saved and restored when the tour ends.\n\nTip: Use the left and right arrow keys to navigate.",
          phoneTarget: null,
          phoneText: "Welcome to Booklister! I'm Folio. Let me show you around. Don't worry if you have a booklist loaded, it'll be saved and restored when the tour ends.\n\nTap Next to keep going.",
          state: 'greeting',
          padding: 4,
          prepare: function() {
            openSidebarTab('tab-search');
            const mainContent = document.querySelector('.main-content');
            if (mainContent) mainContent.scrollTo({ top: 0, behavior: 'instant' });
          },
        },
        {
          target: '#preview-area',
          trifoldText: "This is your live preview. The first page is the outside of the sheet: the flap, the back cover, and the front cover. The second page is the inside, three panels with your book entries.",
          text: "This is your live preview. The first page shows the front cover and back page of your list. The second page shows the inner pages with your book entries.",
          state: 'evaluating',
          padding: 4,
        },
        {
          target: '.sidebar',
          text: "The sidebar is your workspace. The Search tab finds books, and the Text Styling, Front Cover, and Back Cover tabs customize everything.",
          phoneTarget: '#mobile-view-switch',
          phoneText: "On a phone, Booklister has two views, and this bar switches between them. Edit holds the Search, Text Styling, Front Cover, and Back Cover tabs. Preview shows the booklist itself.",
          state: 'evaluating',
          prepare: function() {
            const sidebar = document.querySelector('.sidebar');
            if (sidebar && sidebar.classList.contains('collapsed')) {
              document.getElementById('toggle-sidebar-btn')?.click();
            }
          },
          padding: 0,
        },
        {
          target: '.header-actions',
          text: "Up here you can Load a saved list, Save your work, and Generate PDF when everything looks right. Reset on the left gives you a clean slate, or clears just the titles and text so you can reuse this list's styles for the next one.",
          phoneText: "Up here, Generate PDF makes your printable booklist when everything looks right. The More menu beside it holds Save, Load, and Reset, which gives you a clean slate or clears just the titles and text so you can reuse this list's styles.",
          state: 'idle',
          padding: 6,
        },
        {
          // Not last: a conditional step must sit inside its section.
          target: '#format-control',
          text: "The Format switch sets how the sheet folds. A bifold folds once and holds up to {bifoldTitles} titles. A tri-fold folds twice, into narrower panels, and holds up to {trifoldTitles}. The tour stays in the format you picked, so the switch is off until it ends.",
          state: 'evaluating',
          condition: formatsOffered,
          prepare: function() {
            const mainContent = document.querySelector('.main-content');
            if (mainContent) mainContent.scrollTo({ top: 0, behavior: 'instant' });
          },
        },
        {
          target: '#list-name-input',
          text: "And right up here, give your booklist a name. It becomes the PDF filename when you export, so make it descriptive. You can change it anytime.",
          state: 'idle',
          prepare: function() {
            const mainContent = document.querySelector('.main-content');
            if (mainContent) mainContent.scrollTo({ top: 0, behavior: 'instant' });
            // Set the sample list name
            const nameInput = document.getElementById('list-name-input');
            if (nameInput) nameInput.value = 'The Disc and Beyond';
          },
        },
      ]
    },

    'search-add': {
      title: 'Search & Add Books',
      description: 'Find books and add them to your list.',
      icon: 'fa-solid fa-magnifying-glass',
      steps: [
        {
          target: '.tab-btn[aria-controls="tab-search"]',
          text: "The Search tab is where you find books to add to your list. Type a keyword, title, or author and hit Search. Open Library is the catalog behind the scenes.",
          state: 'evaluating',
          prepare: function() {
            openSidebarTab('tab-search');
          },
          padding: 4,
        },
        {
          target: '#search-form',
          text: "Start here. Type a keyword, title, or author into the search field and hit the Search button. Let me run a demo search for Discworld, a fantasy series by Terry Pratchett.",
          state: 'searching',
          prepare: function() {
            openSidebarTab('tab-search');
            // Auto-run a demo search after a short beat so the
            // results-focused steps that follow have books to show.
            // Re-checked at fire time: skip ONLY if the tour has fully
            // exited. A mere step advance must not cancel it — otherwise
            // a fast click-through past this step leaves the results
            // steps spotlighting an empty container.
            setTimeout(function() {
              if (!currentSectionId) return;
              runDemoSearch();
            }, 600);
          },
        },
        {
          target: '#results-container',
          text: "Results show up here from OpenLibrary. It has a huge catalog, but not everything. If a book doesn't come up, you can always add it manually and upload your own cover. Or use the Quick Add button to type in title, author, and call number.",
          state: 'evaluating',
          waitFor: hasSearchResults,
          loadingText: 'Looking up books on Open Library...',
          prepare: function() { openSidebarTab('tab-search'); },
          padding: 4,
        },
        {
          target: '#results-container',
          text: "Some results have arrow buttons to browse different cover editions. When there are multiple, you can pick the one that looks best for your display.",
          state: 'evaluating',
          waitFor: hasSearchResults,
          loadingText: 'Looking up books on Open Library...',
          prepare: function() {
            const results = document.getElementById('results-container');
            if (results) results.scrollTop = 0;
          },
        },
        {
          target: '#results-container',
          text: "Each result has an 'Add to List' button that drops the book into the next open slot. It shows up in your preview right away.",
          state: 'excited',
          waitFor: hasSearchResults,
          loadingText: 'Looking up books on Open Library...',
          prepare: function() {
            openSidebarTab('tab-search');
            const results = document.getElementById('results-container');
            if (results) results.scrollTop = 0;
          },
        },
        {
          target: '#quickAddBtn',
          text: "Quick Add is for titles that didn't turn up in search, or for pasting in a whole list at once. It opens a modal with two tabs: Single title for one entry, or Multiple titles for a spreadsheet paste.",
          state: 'evaluating',
          prepare: function() {
            openSidebarTab('tab-search');
          },
          padding: 4,
        },
      ]
    },

    'your-booklist': {
      title: 'Your Booklist',
      description: 'Manage, reorder, and customize your books.',
      icon: 'fa-solid fa-list-ol',
      steps: [
        {
          target: '#print-page-2',
          text: "Now let me load a sample Discworld booklist so you can see what a full list looks like. Don't worry, your own list is saved and will come back when the tour ends. Each entry shows the cover, title, author, and description. You can type directly into these fields to edit anything.",
          phoneText: "Now let me load a sample Discworld booklist so you can see what a full list looks like. Don't worry, your own list is saved and will come back when the tour ends. Each entry shows the cover, title, author, and description. Tap any title to edit, star, move, or delete it.",
          state: 'excited',
          prepare: function() {
            BooklistApp.applyState(tourSampleState(), { silent: true });
            scrollPreviewTo('print-page-2');
          },
          padding: 4,
        },
        {
          target: '#inside-left-panel .list-item:first-child .star-button',
          text: "The star icon marks a book for the front cover collage. Star at least {covers} books if you want to create one. This sample list already has {covers} starred.",
          phoneSheet: true,
          phoneTarget: '#book-edit-star-btn',
          phoneText: "Tapping a title opens this editor. Star for cover marks the title for the front cover collage. Star at least {covers} if you want to create one. This sample list already has {covers} starred.",
          state: 'evaluating',
          prepare: function() {
            scrollPreviewTo('print-page-2');
          },
        },
        {
          target: '#inside-left-panel .list-item:first-child .drag-handle',
          text: "Drag this handle to reorder books on your list. Or type a new number in the position field to jump a book to a specific spot.",
          phoneSheet: true,
          phoneTarget: '.book-edit-move',
          phoneText: "Up and Down move a title one spot at a time. The number between them shows where it sits on your list.",
          state: 'idle',
          prepare: function() {
            scrollPreviewTo('print-page-2');
          },
        },
        {
          target: '#inside-left-panel .list-item:first-child .magic-button',
          text: "The magic wand drafts a description for you. Shift+click the wand to paste your own summary for the drafter to condense. You can always edit a draft or write your own from scratch.",
          phoneSheet: true,
          phoneTarget: '#book-edit-draft-btn',
          phoneText: "Draft description writes a first draft of the blurb for you. You can always edit a draft or write your own from scratch.",
          state: 'evaluating',
          // Drafter-enabled half of the pair described at drafterEnabled().
          // The magic button isn't rendered without it, so this step would
          // spotlight nothing.
          condition: drafterEnabled,
          prepare: function() {
            scrollPreviewTo('print-page-2');
          },
        },
        {
          target: '#inside-left-panel .list-item:first-child .description-field',
          text: "The description is the blurb your patrons actually read. Click in and write your own, or paste one in from your catalog: the formatting gets stripped automatically, so pasted text always matches the rest of your list.",
          phoneSheet: true,
          phoneTarget: '#book-edit-description',
          phoneText: "The description is the blurb your patrons actually read. Write your own here, or paste one in from your catalog.",
          state: 'evaluating',
          // No-drafter half of the pair. Same slot, same subject (getting
          // description text in), minus the AI.
          condition: function() { return !drafterEnabled(); },
          prepare: function() {
            scrollPreviewTo('print-page-2');
          },
        },
        {
          target: '#inside-left-panel .list-item:first-child .cover-uploader',
          text: "Click the cover image to upload your own. Handy when the search didn't find the right edition or you want a custom look.",
          phoneText: "Tap a cover image to upload your own. Handy when the search didn't find the right edition or you want a custom look.",
          state: 'idle',
          prepare: function() {
            scrollPreviewTo('print-page-2');
          },
        },
        {
          target: '#inside-left-panel .list-item:first-child .delete-button',
          text: "The X button removes a book and frees up that slot. Don't worry, you can always search and add another.",
          phoneSheet: true,
          phoneTarget: '#book-edit-delete-btn',
          phoneText: "Delete removes a title and frees up its slot. It asks for a second tap first, and you can always search and add another.",
          state: 'worried',
          prepare: function() {
            scrollPreviewTo('print-page-2');
          },
        },
      ]
    },

    'front-cover': {
      title: 'Front Cover',
      description: 'Build your front cover with a collage of book covers.',
      icon: 'fa-solid fa-grip',
      needsSampleState: true,
      // Cumulative state this section leaves behind: styled cover header
      // with the gradient bar, Tilted layout (the last layout the steps
      // demonstrate), and a generated collage. Used by sub-tour seeding.
      seedState: function() {
        applyTourCoverStyling();
        selectTourLayout('tilted');
        BooklistApp.generateCoverCollage();
      },
      steps: [
        {
          target: '#front-cover-uploader',
          text: "This is your front cover. You can upload a custom image here, or create a collage from your starred books. For created covers, you can customize the title font, size, and background color, even add a gradient.",
          state: 'evaluating',
          prepare: function() {
            // Reset to "no cover yet" state so the narration matches
            // even when the user navigates backward into this step
            clearTourFrontCover();
            scrollPreviewTo('print-page-1');
          },
        },
        {
          target: '.tab-btn[aria-controls="tab-front-cover"]',
          text: "The Front Cover tab is where you build it. The title text box, style controls for fonts and colors, the layout picker, and the cover count all live here.",
          state: 'evaluating',
          prepare: function() {
            openSidebarTab('tab-front-cover');
          },
          padding: 4,
        },
        {
          target: '#generate-cover-button',
          text: "This button creates the collage. You'll find it in the Front Cover tab, right under the title text box. You need at least {covers} starred books with covers. Let me set up the cover title and styling first, then we'll look at layouts.",
          state: 'excited',
          prepare: function() {
            // Keep the "not yet generated" state so back-navigation is clean
            clearTourFrontCover();

            openSidebarTab('tab-front-cover');
            scrollToSubTarget('tab-front-cover', '#generate-cover-button');

            applyTourCoverStyling();
            selectTourLayout('classic');
          },
        },
        {
          target: '#front-cover-uploader',
          text: "This is Classic layout. It's clean and straightforward, great for showing off the covers without distraction.",
          trifoldNote: function() {
            return TOUR_TRIFOLD_BOOKS.some(needsStandIn) ? 'The plain covers at the end are stand-ins.' : '';
          },
          state: 'evaluating',
          prepare: function() {
            scrollPreviewTo('print-page-1');
            // Explicitly set layout to classic so navigating back from
            // the Tilted demo step shows classic again
            selectTourLayout('classic');
            BooklistApp.generateCoverCollage();
          },
        },
        {
          target: '#cover-title-style-group',
          text: "And the purple-to-blue gradient you just saw came from here. This is the Cover Header Style section: the background bar with its optional gradient, plus a style row for each line of your header. That's why 'Mind How You Go' renders bigger than the line below it. You type your header in the text box just above, one line per row.",
          // Shorter on phones: the full-width panel over this tall section
          // otherwise hides the Line 1 box it is describing.
          phoneText: "The purple-to-blue gradient came from here, the Cover Header Style section: the background bar and its gradient, plus a style row for each line of your header. That's why 'Mind How You Go' is bigger than the line below it.",
          state: 'excited',
          prepare: function() {
            openSidebarTab('tab-front-cover');
            scrollToSubTarget('tab-front-cover', '#cover-title-style-group');
          },
        },
        {
          target: '#collage-layout-selector',
          text: "This is where you switch between layouts. Pick one and recreate the cover to see the change. Let me switch to Tilted.",
          state: 'evaluating',
          prepare: function() {
            openSidebarTab('tab-front-cover');
            scrollToSubTarget('tab-front-cover', '#collage-layout-selector');
          },
        },
        {
          target: '#front-cover-uploader',
          text: "And here's Tilted. It gives the cover a more dynamic, eye-catching feel. There are other layouts to try too, like Staggered and Masonry. Experiment with them later to find your favorite!",
          state: 'excited',
          prepare: function() {
            scrollPreviewTo('print-page-1');
            // Switch to tilted layout and regenerate
            selectTourLayout('tilted');
            BooklistApp.generateCoverCollage();
          },
        },
        {
          target: '.collage-cover-count-group',
          text: "Pick {coverCounts} covers for the cover collage. The 16 and 20 modes open extra cover slots below where you can add supplementary images.",
          trifoldText: "Pick {coverCounts} covers for the cover collage. Every one comes from a starred title on your list, so the bigger cover needs more titles.",
          state: 'evaluating',
          prepare: function() {
            openSidebarTab('tab-front-cover');
            scrollToSubTarget('tab-front-cover', '.collage-cover-count-group');
          },
        },
      ]
    },

    'customize-style': {
      title: 'Customize & Style',
      description: 'List page text and back cover.',
      icon: 'fa-solid fa-palette',
      needsSampleState: true,
      // Cumulative state this section leaves behind: the sample branding
      // logo, a generated QR code, and the back-cover blurb. Used by
      // sub-tour seeding (e.g. Export & Finish replays it).
      seedState: function() {
        applyTourBranding();
        applyTourQrCode();
        applyTourQrText();
      },
      steps: [
        {
          target: '.tab-btn[aria-controls="tab-text-styling"]',
          text: "The Text Styling tab controls fonts, sizes, and colors for book titles, authors, and descriptions on the list page.",
          trifoldNote: 'A tri-fold starts with type settings of its own. Its descriptions also run on below the cover, unless you turn off "Wrap under the cover" in the Description box.',
          state: 'evaluating',
          prepare: function() {
            openSidebarTab('tab-text-styling');
          },
          padding: 4,
        },
        {
          target: '#back-cover-panel',
          trifoldText: "This is the back cover, the middle panel of page 1. Your last titles go here, and it's where the QR code, the branding logo, and a short blurb sit.",
          text: "This is the back cover. It shares page 1 with the front cover, and it's where the QR code, the branding logo, and a short blurb sit.",
          state: 'evaluating',
          prepare: function() {
            scrollPreviewTo('print-page-1', { alignEnd: true });
          },
          padding: 4,
        },
        {
          target: '.tab-btn[aria-controls="tab-back-cover"]',
          text: "And this is the Back Cover tab. It controls the QR code, branding visibility, and the QR text style.",
          state: 'evaluating',
          prepare: function() {
            openSidebarTab('tab-back-cover');
          },
          padding: 4,
        },
        {
          target: '#branding-uploader',
          text: "Add your library's logo or branding here. It appears on the back cover, giving the list a polished, official look. I'll add an example one for now.",
          trifoldNote: 'A tri-fold can have a logo of its own; until you add one, it shows the logo from your bifold.',
          state: 'idle',
          prepare: function() {
            openSidebarTab('tab-back-cover');
            scrollPreviewTo('print-page-1', { alignEnd: true });
            applyTourBranding();
          },
        },
        {
          target: '#qr-code-area',
          text: "Add a QR code to link patrons to an online booklist, a reading challenge, or any resource you want to highlight. You can enter the QR Code url in the Back Cover tab. Let me add one linking to Terry Pratchett's Wikipedia page. If preferred, you can also upload your own QR Code image in its place.",
          state: 'idle',
          prepare: function() {
            openSidebarTab('tab-back-cover');
            scrollPreviewTo('print-page-1', { alignEnd: true });
            applyTourQrCode();
            const qr = document.getElementById('qr-code-area');
            const mainContent = document.querySelector('.main-content');
            if (qr && mainContent) {
              scrollWithin(mainContent, qr, { center: true });
            }
          },
        },
        {
          target: '#qr-code-text',
          text: "This text area is your back cover blurb, next to the QR code. Write a short description, reading prompt, or friendly message for patrons.",
          state: 'idle',
          prepare: function() {
            applyTourQrText();
            const qrText = document.getElementById('qr-code-text');
            const mainContent = document.querySelector('.main-content');
            if (qrText && mainContent) scrollWithin(mainContent, qrText, { center: true });
          },
        },
      ]
    },

    'export-finish': {
      title: 'Export & Finish',
      description: 'Save your work and generate the final PDF.',
      icon: 'fa-solid fa-file-pdf',
      needsSampleState: true,
      steps: [
        {
          target: '#save-list-button',
          text: "Save your work anytime as a .booklist file. It captures everything: books, covers, settings, styling. You can pick it back up later. If you see a blinking white dot on this button, that means you have unsaved changes, so make sure to save often!",
          phoneText: "Save your work anytime as a .booklist file from this More menu. It captures everything: books, covers, settings, styling. You can pick it back up later, on this phone or on a computer.",
          state: 'idle',
          padding: 6,
        },
        {
          target: '#load-list-button',
          text: "Load a previously saved .booklist file to continue editing or create a new version from an existing list.",
          phoneText: "Load saved list, also in the More menu, opens a .booklist file to continue editing or create a new version from an existing list.",
          state: 'idle',
          padding: 6,
        },
        {
          target: '#export-pdf-button',
          trifoldNote: 'To fold it, turn the inside toward you, fold the right panel in, then the left panel over it.',
          text: "When everything looks right, hit Generate PDF. For best results, print at Default or Actual Size scaling, double-sided, and flip on short edge. Your booklist is going to look great!",
          phoneText: "When everything looks right, tap Generate PDF. Print at Default or Actual Size scaling, double-sided, flipped on the short edge. The PDF is full print resolution, so an older phone may not manage it; if so I'll say so, and a computer can finish the job from your saved list.",
          state: 'excited',
          padding: 6,
        },
        {
          // Spotlight the relocated Folio toggle in the header so the
          // closing line ("Click the cat button up in the header...")
          // points at the exact control. #folio-toggle always exists and
          // lives in the always-visible header, so the spotlight resolves
          // cleanly; a slightly larger padding gives the small round
          // button a comfortable halo.
          target: '#folio-toggle',
          text: "That's it! You're all set to make some great booklists. I'll be down here in the corner keeping an eye on things. Click the cat button up here in the header to hide or show me anytime.",
          phoneTarget: null,
          phoneText: "That's it! You're all set to make some great booklists. On a computer, I keep you company in the corner of the screen, so come find me there.",
          state: 'greeting',
          padding: 8,
          prepare: function() {
            const mainContent = document.querySelector('.main-content');
            if (mainContent) mainContent.scrollTop = 0;
            openSidebarTab('tab-search');
          },
        },
      ]
    }
  };


  /* ----------------------------------------------------------------
     SAMPLE BOOKLIST STATE (loaded during tour to show a complete list)
     Compact version: only the selected cover_id per book, no base64 images.
     Covers load from Open Library; collage is generated live.

     This is the bifold's list. A tri-fold's is made from it by
     tourSampleState(). tools/og-image/build.mjs reads this constant by
     name, as a template.
     ---------------------------------------------------------------- */
  const TOUR_SAMPLE_STATE = {
    schema: 'booklist-v1',
    meta: { listName: 'The Disc and Beyond' },
    books: [
      { key: '/works/OL453657W', isBlank: false, title: 'The Colour of Magic', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett -\u00a0Fiction Pratchett', description: 'When a naive tourist arrives in Ankh-Morpork seeking adventure, he hires Rincewind, a spectacularly inept wizard, as his guide. Together they stumble through a world of dragons, barbarians, and dark temples, where survival depends less on magic than on sheer dumb luck.', currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [14647238] },
      { key: '/works/OL453680W', isBlank: false, title: 'The Light Fantastic', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: "When a red star hurtles toward the Discworld, only one wizard can save it. Unfortunately, that wizard is Rincewind, a cowardly dropout with one of the Eight Great Spells stuck in his head. Alongside Twoflower and the Luggage, he stumbles through a world of chaos toward cosmic catastrophe.", currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [6531015] },
      { key: '/works/OL453670W', isBlank: false, title: 'Equal Rites', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: "When eight-year-old Esk discovers she possesses magical talent, she defies tradition by seeking training as a wizard instead of a witch. Accompanied by the formidable Granny Weatherwax, Esk journeys to Ankh-Morpork's Unseen University, where she must prove that magic knows no gender.", currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [6925774] },
      { key: '/works/OL453658W', isBlank: false, title: 'Mort', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett -\u00a0Fiction Pratchett', description: "When a young man becomes Death's apprentice, he discovers the job involves more than just reaping souls. While Mort tries to fix a catastrophic mistake, Death himself embarks on a quest to understand what it means to be human, with hilariously tragic consequences.", currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [14648805] },
      { key: '/works/OL453659W', isBlank: false, title: 'Sourcery', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett -\u00a0Fiction Pratchett', description: 'When a child sourcerer arrives at Unseen University wielding apocalyptic power, magic runs wild through Ankh-Morpork. Cowardly wizard Rincewind must join an unlikely band of heroes to stop the power-drunk wizards from tearing reality apart.', currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [15200528] },
      { key: '/works/OL453660W', isBlank: false, title: 'Wyrd Sisters', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: 'When a tyrant murders the king of Lancre and seizes the throne, three quarrelsome witches must outwit him to restore the rightful heir. With a troupe of actors, a sinister cat, and a fool caught in the middle, Granny Weatherwax and her coven discover that magic and mischief make powerful allies.', currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [14648051] },
      { key: '/works/OL453654W', isBlank: false, title: 'Reaper Man', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: "When Death is forcibly retired, he takes on human form as a farmhand named Bill Door, learning what it means to live. Meanwhile, back in Ankh-Morpork, his absence causes chaos as life-force accumulates, and a dead wizard named Windle Poons discovers he's far more useful undead than he ever was alive.", currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [12993919] },
      { key: '/works/OL453697W', isBlank: false, title: 'Small Gods', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: 'When the great god Om manifests as a powerless tortoise with only one true believer remaining, he must rely on Brutha, a humble novice with a perfect memory, to restore his faith. In a world where the Omnian church rules through fear, belief becomes the ultimate weapon.', currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [6405489] },
      { key: '/works/OL453707W', isBlank: false, title: 'Interesting Times', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett -\u00a0Fiction Pratchett', description: "When a book about a tourist's holiday becomes revolutionary propaganda, hapless wizard Rincewind finds himself hailed as a savior by rebels in the Agatean Empire. The only problem: he can't even spell wizard, and \"interesting times\" is the worst curse imaginable on Discworld.", currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [14778580] },
      { key: '/works/OL453777W', isBlank: false, title: 'Maskerade', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: "When Granny Weatherwax and Nanny Ogg arrive at the opera house, they discover a ghost with very specific demands and a taste for theatrical mayhem. As accidents multiply and mysteries deepen, the witches can't resist meddling in the chaos, uncovering secrets far darker than any phantom's revenge.", currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [14646574] },
      { key: '/works/OL453662W', isBlank: false, title: 'Hogfather', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: "When belief in the Hogfather, Discworld's gift-giving icon, dwindles dangerously low, Death himself must don the red suit and deliver presents on Hogswatchnight. But can a seven-foot skeleton truly capture the magic that children need to believe in?", currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [13271889] },
      { key: '/works/OL453852W', isBlank: false, title: 'Thud!', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: 'When a dwarf is found bludgeoned to death in a mine, all evidence points to a troll. Commander Vimes of the City Watch must solve this murder before ancient hatreds ignite a war that will tear Ankh-Morpork apart. With his fractured force and assassins closing in, time is running out.', currentCoverIndex: 0, customCoverData: null, includeInCollage: true, cover_ids: [8741453] },
      { key: '/works/OL453989W', isBlank: false, title: 'Wintersmith', author: 'Terry Pratchett', callNumber: '[Call #]', authorDisplay: 'By Terry Pratchett - Fiction Pratchett', description: 'When young witch Tiffany Aching catches the eye of the Spirit of Winter, he becomes obsessed with keeping her in his frozen world forever. Now Tiffany must use her wits and courage to outwit a lovesick immortal and bring spring back to the Discworld.', currentCoverIndex: 0, customCoverData: null, includeInCollage: false, cover_ids: [6398070] },
      { key: 'blank-tour-1', isBlank: true, title: '[Enter Title]', author: '[Enter Author]', callNumber: '[Call #]', authorDisplay: '[Enter Author] - [Call #]', description: '[Enter a brief description here...]', currentCoverIndex: 0, customCoverData: null, includeInCollage: false, cover_ids: [] },
      { key: 'blank-tour-2', isBlank: true, title: '[Enter Title]', author: '[Enter Author]', callNumber: '[Call #]', authorDisplay: '[Enter Author] - [Call #]', description: '[Enter a brief description here...]', currentCoverIndex: 0, customCoverData: null, includeInCollage: false, cover_ids: [] },
    ],
    extraCollageCovers: [],
    ui: {
      format: 'bifold',
      // Each format's wrap default (CONFIG.FORMATS.*.wrapDescriptionDefault).
      descriptionWrap: { bifold: false, trifold: true },
      stretchCovers: false, stretchBlockCovers: false,
      showQr: true, showBranding: true,
      // true mirrors index.html's default-checked "Style each line
      // separately" toggle (this state's contract is matching a fresh
      // page's defaults).
      coverAdvancedMode: true, coverTitle: '',
      coverTextModel: 'unified',
      coverLineTexts: ['', '', ''],
      collageLayout: 'classic', showShelves: false,
      titleBarPosition: 'classic', tiltDegree: -25, tiltOffsetDirection: 'vertical',
      collageCoverCount: 12,
      collageCoverCountTrifold: 15,
      qrCodeUrl: '',
      qrCodeText: '',
    },
    // Style values mirror the HTML defaults from index.html so the tour
    // looks the same regardless of what styles the user had loaded before
    // starting it. Without this, applyStyleGroups() early-exits on missing
    // styles and the tour silently inherits whatever was in the DOM. See
    // the `<input>` and `<select>` defaults in index.html for the source
    // of truth on each value.
    styles: {
      title: {
        font: "'Georgia', serif",
        sizePt: 14,
        color: '#000000',
        bold: false,
        italic: false,
        lineSpacing: null,
      },
      author: {
        font: "'Calibri', sans-serif",
        sizePt: 12,
        color: '#000000',
        bold: true,        // index.html: author bold-toggle has 'active'
        italic: false,
        lineSpacing: null,
      },
      desc: {
        font: "'Calibri', sans-serif",
        sizePt: 11,
        color: '#000000',
        bold: false,
        italic: false,
        lineSpacing: null,
      },
      qr: {
        font: "'Calibri', sans-serif",
        sizePt: 12,
        color: '#000000',
        bold: true,        // index.html: qr bold-toggle has 'active'
        italic: false,
        lineSpacing: 1.3,
      },
      coverTitle: {
        outerMarginPt: 10,
        padXPt: 0,
        padYPt: 10,
        sideMarginPt: 0,
        bgColor: '#000000',
        bgGradient: false,
        bgColor2: '#333333',
        simple: {
          font: "'Oswald', sans-serif",
          sizePt: 40,
          color: '#FFFFFF',
          bold: true,      // index.html: cover-bold-toggle has 'active'
          italic: false,
        },
        lines: [
          {
            font: "'Oswald', sans-serif",
            sizePt: 35,
            color: '#FFFFFF',
            bold: true,    // index.html: line-1-bold has 'active'
            italic: false,
            spacingPt: 0,
          },
          {
            font: "'Oswald', sans-serif",
            sizePt: 25,
            color: '#FFFFFF',
            bold: false,
            italic: false,
            spacingPt: 5,
          },
          {
            font: "'Oswald', sans-serif",
            sizePt: 20,
            color: '#FFFFFF',
            bold: false,
            italic: false,
            spacingPt: 5,
          },
        ],
        trifoldSizesPt: { simple: null, lines: [null, null, null] },
      },
      trifoldListStyles: { title: {}, author: {}, desc: {} },
    },
    images: { frontCover: null, frontCoverIsAutoGenerated: false, branding: null, brandingTrifold: null },
  };

  // The titles a tri-fold's sample list adds, filling its 18 places beside
  // the QR code and logo. Pictures: put the Open Library cover ID (the
  // number in covers.openlibrary.org/b/id/<number>-L.jpg) in cover_ids; a
  // title without one gets a plain drawn cover (drawStandInCover), and the
  // step's sentence about those goes once every title here has its own.
  const TOUR_TRIFOLD_BOOKS = [
    { title: 'Pyramids', cover_ids: [14646151], description: "Teppic has just qualified as an assassin when his father dies and he inherits the throne of Djelibeybi, a tiny desert kingdom bankrupted by its pyramids. The one he orders for his father is far too big, and it starts to bend time itself." },
    { title: 'Guards! Guards!', cover_ids: [13095550], description: "A secret society summons a dragon to put a puppet king on the throne of Ankh-Morpork, and the dragon has plans of its own. All that stands in its way is the Night Watch: a drunken captain, two unpromising men, and a very tall, very honest recruit named Carrot." },
    { title: 'Witches Abroad', cover_ids: [14645790], description: "Magrat Garlick inherits a wand and an errand: stop a servant girl in far-off Genua from marrying a prince. Granny Weatherwax and Nanny Ogg come along, on broomsticks, to face a fairy godmother who forces happy endings on people whether they want them or not." },
    { title: 'Feet of Clay', cover_ids: [14648799], description: "Two harmless old men are murdered, someone is slowly poisoning the city's ruler, and Ankh-Morpork's tireless clay golems are behaving strangely. Commander Vimes and the City Watch have to work out who is doing it, and how, before the city finds itself with a king." },
    { title: 'Going Postal', cover_ids: [14646992], description: "Con man Moist von Lipwig is hanged, wakes up alive, and is offered a job: bring Ankh-Morpork's ruined Post Office back to life. That means mountains of undelivered letters, a golem for a parole officer, and a ruthless rival who owns the message towers." },
  ];


  /* ----------------------------------------------------------------
     TOUR STATE
     ---------------------------------------------------------------- */
  let currentSectionId = null;
  let currentStepIndex = 0;
  let _lastStepDirection = 1; // 1 = forward, -1 = backward
  let isFullTour = false;
  let fullTourSectionIndex = 0;
  let preTourFolioHidden = false;
  let isHoverable = false;

  // DOM refs (created once)
  let modalOverlay = null;
  let spotlight = null;
  let panel = null;
  let blocker = null;


  /* ----------------------------------------------------------------
     HELPERS
     ---------------------------------------------------------------- */
  // True once the demo search has rendered result cards into the
  // sidebar. Used as a step `waitFor` so the results-focused Search &
  // Add steps don't spotlight an empty container while the OpenLibrary
  // request is still in flight.
  function hasSearchResults() {
    return !!document.querySelector('#results-container .book-card');
  }

  // Kick off the demo Discworld search. No-op if results are already
  // showing or a search is already running, so revisiting the first
  // Search & Add step doesn't fire a duplicate request.
  function runDemoSearch() {
    if (hasSearchResults()) return;
    const results = document.getElementById('results-container');
    if (results && /Searching/.test(results.textContent || '')) return;
    const input = document.getElementById('keywordInput');
    if (input) {
      input.value = 'Discworld';
      input.classList.add('tour-demo-filled');
    }
    const searchBtn = document.getElementById('fetchButton');
    if (searchBtn) searchBtn.click();
  }

  // ----------------------------------------------------------------
  // Sample-state builders. These set the cumulative *state* the tour
  // demonstrates (cover styling, layout, branding, QR) with no tour
  // navigation (no tab switches, no scrolling). step.prepare functions
  // call them to build state incrementally during the full tour, and
  // section.seedState calls them to reconstruct the same state when a
  // sub-tour starts at a later section. Keeping the state logic here —
  // not inlined in prepare — means editing a step's choreography can't
  // silently change what a sub-tour seeds, and the sample values live
  // in exactly one place.
  // ----------------------------------------------------------------
  const TOUR_QR_URL = 'https://en.wikipedia.org/wiki/Terry_Pratchett';
  const TOUR_QR_BLURB = "Welcome to the Discworld, a world on the back of a giant turtle, where Pratchett will make you laugh, make you think, and break your heart. Scan the code to learn more about the author, then find the books on the shelf.";
  // The tri-fold's blurb box is narrower and holds about 130 characters.
  const TOUR_QR_BLURB_TRIFOLD = "Welcome to the Discworld, a world on the back of a giant turtle. Scan the code to learn more about Terry Pratchett.";
  const TOUR_BRANDING_SRC = 'assets/img/tour-branding-folio.png';

  // Per-line cover header styling: title lines, the purple→blue
  // gradient bar, and stretch covers. Dispatches a change on the
  // gradient toggle so app.js reveals the second color picker +
  // direction row.
  function applyTourCoverStyling() {
    const titleInput = document.getElementById('cover-title-input');
    if (titleInput) {
      titleInput.value = 'Mind How You Go\nReading Terry Pratchett';
      // Tell app.js the same way typing would. Assigning .value does not
      // fire `input`, and that handler is what rebuilds the per-line
      // style groups from the textarea's contents. Without this the
      // panel keeps whatever init() left it with (Line 1 only, computed
      // when the textarea was empty), so a two-line header shows a
      // single style row and the step's narration describes controls
      // that aren't on screen.
      //
      // This used to ride on the advanced-toggle change dispatch below,
      // which worked only while that toggle shipped UNCHECKED. It ships
      // checked now (index.html), so that branch is normally dead and
      // the refresh has to come from here.
      titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const advToggle = document.getElementById('cover-advanced-toggle');
    if (advToggle && !advToggle.checked) {
      advToggle.checked = true;
      advToggle.dispatchEvent(new Event('change'));
    }
    const bgColor = document.getElementById('cover-title-bg-color');
    const gradToggle = document.getElementById('cover-title-gradient-toggle');
    const bgColor2 = document.getElementById('cover-title-bg-color2');
    if (bgColor) bgColor.value = '#6b46c1';
    if (bgColor2) bgColor2.value = '#63b3ed';
    if (gradToggle && !gradToggle.checked) {
      gradToggle.checked = true;
      gradToggle.dispatchEvent(new Event('change'));
    }
    const stretchToggle = document.getElementById('stretch-covers-toggle');
    if (stretchToggle) stretchToggle.checked = true;
  }

  const needsStandIn = book => !book.cover_ids.length;

  // A plain cover, title and author on a color, for a sample title whose
  // Open Library cover ID is not known. Deliberately not cover art.
  function drawStandInCover(title, author, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 400, 600);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 60px Georgia, serif';
    title.split(' ').forEach(function(word, i) { ctx.fillText(word, 200, 170 + i * 74, 350); });
    ctx.font = '30px Georgia, serif';
    ctx.fillText(author, 200, 540, 350);
    return canvas.toDataURL('image/jpeg', 0.92);
  }

  // The sample list for the format the tour runs in. The bifold's is
  // TOUR_SAMPLE_STATE as it stands. A tri-fold's has TOUR_TRIFOLD_BOOKS
  // after the same 13 titles, and the first ones starred up to its cover
  // count.
  function tourSampleState() {
    if (tourFormat() !== 'trifold') return TOUR_SAMPLE_STATE;
    const colors = ['#2c5282', '#9b2c2c', '#276749', '#6b46c1', '#975a16'];
    const author = TOUR_SAMPLE_STATE.books[0].author;
    const added = TOUR_TRIFOLD_BOOKS.map(function(book, i) {
      return Object.assign({
        key: 'tour-trifold-' + (i + 1), isBlank: false, author: author, callNumber: '[Call #]',
        authorDisplay: 'By ' + author + ' - Fiction Pratchett', currentCoverIndex: 0,
        customCoverData: needsStandIn(book) ? drawStandInCover(book.title, author, colors[i % colors.length]) : null,
      }, book);
    });
    const books = TOUR_SAMPLE_STATE.books.filter(function(book) { return !book.isBlank; }).concat(added);
    return Object.assign({}, TOUR_SAMPLE_STATE, {
      books: books.map(function(book, i) {
        return Object.assign({}, book, { includeInCollage: i < CONFIG.FORMATS.trifold.defaultCoverCount });
      }),
      ui: Object.assign({}, TOUR_SAMPLE_STATE.ui, { format: 'trifold' }),
    });
  }

  // Mark the given layout option selected in the layout picker.
  function selectTourLayout(layoutName) {
    const selector = document.getElementById('collage-layout-selector');
    if (!selector) return;
    selector.querySelectorAll('.layout-option').forEach(function(opt) {
      opt.classList.toggle('selected', opt.dataset.layout === layoutName);
    });
  }

  // Drop the sample library logo into the branding uploader.
  function applyTourBranding() {
    const uploader = document.getElementById('branding-uploader');
    if (!uploader) return;
    const img = uploader.querySelector('img');
    if (img) {
      img.src = TOUR_BRANDING_SRC;
      img.dataset.isPlaceholder = 'false';
    }
    uploader.classList.add('has-image');
  }

  // Set the sample QR URL and generate the code.
  function applyTourQrCode() {
    const qrInput = document.getElementById('qr-url-input');
    if (qrInput) qrInput.value = TOUR_QR_URL;
    const qrBtn = document.getElementById('generate-qr-button');
    if (qrBtn) qrBtn.click();
  }

  // Fill the back-cover blurb. Fires an input event so the QR
  // placeholder's .is-empty class clears (the placeholder is a CSS
  // ::before, so setting innerText alone leaves it rendering on top).
  function applyTourQrText() {
    const qrText = document.getElementById('qr-code-text');
    if (!qrText) return;
    qrText.innerText = tourFormat() === 'trifold' ? TOUR_QR_BLURB_TRIFOLD : TOUR_QR_BLURB;
    qrText.style.color = '';
    qrText.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // Reset every settings tab panel's scroll to the top so the next
  // time the user opens one it starts fresh.
  function resetSettingsTabScroll() {
    ['tab-text-styling', 'tab-front-cover', 'tab-back-cover'].forEach(function(id) {
      const panel = document.getElementById(id);
      if (panel) panel.scrollTop = 0;
    });
  }

  function openSidebarTab(tabId) {
    // Ensure sidebar is expanded
    const sidebar = document.querySelector('.sidebar');
    if (sidebar && sidebar.classList.contains('collapsed')) {
      sidebar.classList.remove('collapsed');
      const toggleBtn = document.getElementById('toggle-sidebar-btn');
      if (toggleBtn) toggleBtn.classList.add('active');
      // Update Folio position
      const fc = document.getElementById('folio-container');
      if (fc) fc.style.left = '';
    }

    // Directly toggle tab classes (more reliable than simulating clicks)
    const allTabs = document.querySelectorAll('.tab-content');
    const allBtns = document.querySelectorAll('.sidebar-tabs .tab-btn');

    allTabs.forEach(function(t) { t.classList.remove('active'); });
    allBtns.forEach(function(b) {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });

    const targetTab = document.getElementById(tabId);
    if (targetTab) targetTab.classList.add('active');

    allBtns.forEach(function(b) {
      if (b.getAttribute('aria-controls') === tabId) {
        b.classList.add('active');
        b.setAttribute('aria-selected', 'true');
      }
    });
  }

  // Direct offsetTop-based scroll (avoids scrollIntoView which cascades
  // up ancestor scroll containers and can cause layout shifts when
  // scrolling inside a nested scroll parent like .tab-content).
  // Uses getBoundingClientRect so it works regardless of the
  // offsetParent chain.
  function scrollWithin(scrollContainer, target, { center = false } = {}) {
    if (!scrollContainer || !target) return;
    const containerRect = scrollContainer.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    // Target's absolute offset within the scroll container
    const currentOffset = (targetRect.top - containerRect.top) + scrollContainer.scrollTop;
    let top;
    if (center) {
      top = currentOffset - (scrollContainer.clientHeight / 2) + (target.clientHeight / 2);
    } else {
      top = currentOffset - 10;
    }
    scrollContainer.scrollTop = Math.max(0, top);
  }

  // Scrolls a tab panel so the given sub-element is centered. Used by
  // tour steps that spotlight a control inside the Front Cover or Back
  // Cover tab — opening the tab alone is not enough if the panel was
  // scrolled to a previous position. Schedules the scroll on a 100ms
  // tick and skips if the user has already advanced past the step.
  function scrollToSubTarget(tabId, subTargetSelector) {
    if (!tabId || !subTargetSelector) return;
    const panel = document.getElementById(tabId);
    if (!panel) return;
    const sectionAtSchedule = currentSectionId;
    const stepAtSchedule = currentStepIndex;
    setTimeout(function() {
      if (currentSectionId !== sectionAtSchedule
          || currentStepIndex !== stepAtSchedule) {
        return;
      }
      const sub = panel.querySelector(subTargetSelector);
      if (sub) scrollWithin(panel, sub, { center: true });
    }, 100);
  }

  function scrollPreviewTo(elementId, { alignEnd = false } = {}) {
    const el = document.getElementById(elementId);
    const scrollContainer = document.querySelector('.main-content');
    if (!el || !scrollContainer) return;
    // Use getBoundingClientRect so the scroll accounts for CSS zoom
    // on the preview area (fit-to-width on small screens).
    const containerRect = scrollContainer.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (alignEnd) {
      // Scroll so the BOTTOM of the element is near the bottom of
      // the viewport — useful for targets near the foot of a page
      // (e.g. branding uploader at the bottom of print-page-1).
      const elBottom = (elRect.bottom - containerRect.top) + scrollContainer.scrollTop;
      scrollContainer.scrollTo({
        top: Math.max(0, elBottom - scrollContainer.clientHeight + 40),
        behavior: 'instant'
      });
    } else {
      // Scroll so the TOP of the element is near the top of the viewport.
      const elTop = (elRect.top - containerRect.top) + scrollContainer.scrollTop;
      scrollContainer.scrollTo({
        top: Math.max(0, elTop - 20),
        behavior: 'instant'
      });
    }
  }

  // Clear the front cover uploader back to the empty placeholder state
  // (used when navigating backward to "pre-collage" tour steps)
  function clearTourFrontCover() {
    const uploader = document.getElementById('front-cover-uploader');
    if (!uploader) return;
    const img = uploader.querySelector('img');
    if (img) {
      img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      img.dataset.isPlaceholder = 'true';
      img.dataset.isAutoGenerated = 'false';
    }
    uploader.classList.remove('has-image');
  }

  // Pre-warm cover images from the embedded sample list so
  // they're in the browser cache by the time step 9 loads the sample
  // booklist. Called at tour START (beginTour), giving 8 steps of
  // reading time for the images to arrive. When renderBooklist later
  // creates <img> elements with these URLs, the browser serves them
  // from cache instantly instead of showing white placeholders.
  function preloadTourCovers() {
    tourSampleState().books.forEach(function(book) {
      if (book.cover_ids && book.cover_ids.length > 0) {
        const idx = book.currentCoverIndex || 0;
        const coverId = book.cover_ids[idx];
        if (coverId) {
          const imgL = new Image();
          imgL.src = 'https://covers.openlibrary.org/b/id/' + coverId + '-L.jpg';
          const imgM = new Image();
          imgM.src = 'https://covers.openlibrary.org/b/id/' + coverId + '-M.jpg';
        }
      }
    });
  }

  // Universal backstop: ensure the spotlight target is scrolled into
  // view inside its scroll container (preview or sidebar) before
  // positioning the spotlight overlay.
  function ensureTargetVisible(target) {
    if (!target) return;

    // Preview area
    const mainContent = document.querySelector('.main-content');
    if (mainContent && mainContent.contains(target)) {
      const cRect = mainContent.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      if (tRect.top < cRect.top || tRect.bottom > cRect.bottom) {
        scrollWithin(mainContent, target);
      }
      return;
    }

    // Sidebar tab content
    const tabContent = target.closest('.tab-content');
    if (tabContent) {
      const cRect = tabContent.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      if (tRect.top < cRect.top || tRect.bottom > cRect.bottom) {
        scrollWithin(tabContent, target, { center: true });
      }
    }
  }

  /* ----------------------------------------------------------------
     Step counting is CONDITION-AWARE.

     showCurrentStep() skips a step whose condition() is false by
     advancing the index, but currentStepIndex still indexes the raw
     array. Counting the raw array therefore both overstates the total
     and leaves a visible hole in the numbering: with one step hidden,
     the public tool used to read "3 / 7" and then jump to "5 / 7".

     So every user-facing count runs through these helpers. Anything
     that walks or seeks steps keeps using raw indices.
     ---------------------------------------------------------------- */

  function isStepVisible(step) {
    return !step.condition || !!step.condition();
  }

  function visibleStepCount(section) {
    return section.steps.filter(isStepVisible).length;
  }

  /** 0-based position of a raw index among its section's visible steps. */
  function visibleStepOffset(section, rawIndex) {
    let n = 0;
    for (let i = 0; i < rawIndex && i < section.steps.length; i++) {
      if (isStepVisible(section.steps[i])) n++;
    }
    return n;
  }

  function totalSteps() {
    if (!currentSectionId) return 0;
    if (isFullTour) {
      let total = 0;
      SECTION_ORDER.forEach(function(id) { total += visibleStepCount(SECTIONS[id]); });
      return total;
    }
    return visibleStepCount(SECTIONS[currentSectionId]);
  }

  function globalStepIndex() {
    const section = SECTIONS[currentSectionId];
    if (!section) return 0;
    const within = visibleStepOffset(section, currentStepIndex);
    if (!isFullTour) return within;
    let idx = 0;
    for (let i = 0; i < fullTourSectionIndex; i++) {
      idx += visibleStepCount(SECTIONS[SECTION_ORDER[i]]);
    }
    return idx + within;
  }


  /* ----------------------------------------------------------------
     DOM CREATION (once, on first use)
     ---------------------------------------------------------------- */
  function ensureDOM() {
    if (modalOverlay) return;

    // --- Modal ---
    modalOverlay = document.createElement('div');
    modalOverlay.className = 'tour-modal-overlay';
    // Mousedown-tracked click-outside dismiss so a text selection
    // dragged out of any input doesn't accidentally close the modal.
    // Mirrors BooklistApp's attachOverlayClickClose helper but inlined
    // here to keep tour.js self-contained.
    {
      let mouseDownOnOverlay = false;
      modalOverlay.addEventListener('mousedown', function(e) {
        mouseDownOnOverlay = e.target === modalOverlay;
      });
      modalOverlay.addEventListener('click', function(e) {
        if (e.target === modalOverlay && mouseDownOnOverlay) closeModal();
        mouseDownOnOverlay = false;
      });
    }

    const modal = document.createElement('div');
    modal.className = 'tour-modal';

    // Header
    const header = document.createElement('div');
    header.className = 'tour-modal-header';
    header.innerHTML =
      '<div>' +
        '<h2><i class="fa-solid fa-cat" style="margin-right:8px;opacity:0.7"></i>Tour with Folio</h2>' +
        '<p>Let Folio walk you through the tool.</p>' +
      '</div>' +
      '<button class="tour-modal-close" aria-label="Close tour menu">&times;</button>';
    header.querySelector('.tour-modal-close').addEventListener('click', closeModal);
    modal.appendChild(header);

    // Full tour button
    const fullBtn = document.createElement('button');
    fullBtn.className = 'tour-full-btn';
    let fullStepCount = 0;
    SECTION_ORDER.forEach(function(id) { fullStepCount += visibleStepCount(SECTIONS[id]); });
    fullBtn.innerHTML =
      '<i class="fa-solid fa-play"></i>' +
      'Take the Full Tour' +
      '<span class="btn-meta">' + fullStepCount + ' steps</span>';
    fullBtn.addEventListener('click', function() {
      closeModal();
      startFullTour();
    });
    modal.appendChild(fullBtn);

    // Sections label
    const label = document.createElement('div');
    label.className = 'tour-sections-label';
    label.textContent = 'Or pick a section';
    modal.appendChild(label);

    // Section cards
    const list = document.createElement('div');
    list.className = 'tour-sections-list';
    SECTION_ORDER.forEach(function(id) {
      const section = SECTIONS[id];
      const card = document.createElement('div');
      card.className = 'tour-section-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.innerHTML =
        '<div class="tour-section-icon"><i class="' + section.icon + '"></i></div>' +
        '<div class="tour-section-info">' +
          '<h3>' + section.title + '</h3>' +
          '<p>' + section.description + '</p>' +
        '</div>' +
        '<span class="tour-section-steps">' + visibleStepCount(section) + ' steps</span>';
      card.addEventListener('click', function() {
        closeModal();
        startSection(id);
      });
      card.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          closeModal();
          startSection(id);
        }
      });
      list.appendChild(card);
    });
    modal.appendChild(list);

    modalOverlay.appendChild(modal);
    document.body.appendChild(modalOverlay);

    // --- Interaction Blocker ---
    blocker = document.createElement('div');
    blocker.className = 'tour-blocker';
    document.body.appendChild(blocker);

    // --- Spotlight ---
    spotlight = document.createElement('div');
    spotlight.className = 'tour-spotlight';
    document.body.appendChild(spotlight);

    // --- Narration Panel ---
    panel = document.createElement('div');
    panel.className = 'tour-panel';

    const panelBody = document.createElement('div');
    panelBody.className = 'tour-panel-body';
    panelBody.innerHTML =
      '<div class="tour-panel-avatar"><i class="fa-solid fa-cat"></i></div>' +
      '<div class="tour-panel-text">' +
        '<div class="tour-panel-section"></div>' +
        '<div class="tour-panel-message"></div>' +
      '</div>';
    panel.appendChild(panelBody);

    const panelNav = document.createElement('div');
    panelNav.className = 'tour-panel-nav';
    panelNav.innerHTML =
      '<button class="tour-nav-btn tour-prev-btn">Back</button>' +
      '<span class="tour-step-counter"></span>' +
      '<button class="tour-nav-btn primary tour-next-btn">Next</button>' +
      '<button class="tour-nav-exit">Exit</button>';
    panelNav.querySelector('.tour-prev-btn').addEventListener('click', prevStep);
    panelNav.querySelector('.tour-next-btn').addEventListener('click', nextStep);
    panelNav.querySelector('.tour-nav-exit').addEventListener('click', exitTour);
    panel.appendChild(panelNav);

    document.body.appendChild(panel);

    // Keyboard
    document.addEventListener('keydown', function(e) {
      // Escape closes the section-picker menu when it's open and the
      // tour itself isn't running yet.
      if (e.key === 'Escape' && !currentSectionId && modalOverlay && modalOverlay.classList.contains('visible')) {
        closeModal();
        return;
      }
      if (!currentSectionId) return;
      if (e.key === 'Escape') exitTour();
      if (e.key === 'ArrowRight' || e.key === 'Enter') nextStep();
      if (e.key === 'ArrowLeft') prevStep();
    });
  }


  /* ----------------------------------------------------------------
     MODAL
     ---------------------------------------------------------------- */
  function openModal() {
    ensureDOM();
    modalOverlay.classList.add('visible');
  }

  function closeModal() {
    if (modalOverlay) modalOverlay.classList.remove('visible');
  }


  /* ----------------------------------------------------------------
     TOUR CONTROL
     ---------------------------------------------------------------- */
  function startSection(sectionId) {
    ensureDOM();
    beginTour({ fullTour: false, sectionId: sectionId });
  }

  function startFullTour() {
    ensureDOM();
    beginTour({ fullTour: true, sectionId: SECTION_ORDER[0] });
  }

  async function beginTour({ fullTour, sectionId }) {
    // Mark body as tour-active (elevates Folio, suppresses speech bubble)
    document.body.classList.add('tour-active');

    // Save the user's full state and reset to blank (undo/autosave suppressed).
    // currentSectionId is intentionally NOT set yet: the keydown handler
    // bails on `!currentSectionId`, so leaving it null during this await
    // window prevents ArrowRight/Enter/Escape from firing nextStep/exitTour
    // against half-initialized state. In particular it avoids:
    //   - a concurrent IDB read in exitTourMode racing this IDB write
    //   - prepare hooks (which can call applyState) running before
    //     _tourActive is set in app.js, which would route their
    //     pushUndo/debouncedSave calls into the user's real state
    //     instead of being suppressed.
    const success = await BooklistApp.enterTourMode();
    if (!success) {
      document.body.classList.remove('tour-active');
      return;
    }

    // Now safe to expose tour state to the keyboard handlers.
    isFullTour = fullTour;
    fullTourSectionIndex = 0;
    currentSectionId = sectionId;
    currentStepIndex = 0;

    // Use 100% zoom when the screen is wide enough to show the full
    // page without horizontal overflow. On smaller screens, fit to
    // width so the tour's spotlight targets are visible without
    // horizontal scrolling.
    const contentArea = document.querySelector('.main-content');
    const pageWidth = 11 * 96 + 40; // 11in page + padding
    const hasRoom = contentArea && contentArea.clientWidth >= pageWidth;
    if (hasRoom && BooklistApp.resetZoom) {
      BooklistApp.resetZoom();
    } else if (BooklistApp.fitToWidth) {
      BooklistApp.fitToWidth();
    } else if (BooklistApp.resetZoom) {
      BooklistApp.resetZoom();
    }

    // Pre-warm cover images from the sample state so they're in the
    // browser cache by the time step 9 loads the sample booklist.
    // 8 steps of reading time before step 9 is plenty for the images
    // to arrive from Open Library.
    preloadTourCovers();

    // Reset UI to a known state
    const mainContent = document.querySelector('.main-content');
    if (mainContent) mainContent.scrollTo({ top: 0, behavior: 'instant' });

    // Open sidebar on Search tab
    openSidebarTab('tab-search');

    // Clear search field and results for a clean demo
    const searchInput = document.getElementById('keywordInput');
    if (searchInput) {
      searchInput.value = '';
      searchInput.classList.remove('tour-demo-filled');
    }
    const resultsContainer = document.getElementById('results-container');
    if (resultsContainer) resultsContainer.innerHTML = '';

    // Reset scroll position on each settings tab panel so the next
    // time the user opens one they start at the top.
    resetSettingsTabScroll();

    // Force QR code and branding on for the tour so all UI areas are visible
    const qrToggle = document.getElementById('toggle-qr-code');
    const brandingToggle = document.getElementById('toggle-branding');
    if (qrToggle) qrToggle.checked = true;
    if (brandingToggle) brandingToggle.checked = true;
    BooklistApp.updateBackCoverVisibility();

    // Ensure Folio is visible (class-only; don't touch localStorage
    // so the user's saved preference survives the tour)
    // Not on phones: the floating cat stays off there (folio.js initToggle)
    // and he narrates from the tour panel's avatar instead.
    const container = document.getElementById('folio-container');
    preTourFolioHidden = false;
    if (container && !isPhoneLayout()) {
      preTourFolioHidden = container.classList.contains('folio-hidden');
      if (preTourFolioHidden) {
        container.classList.remove('folio-hidden');
      }
    }

    // Sub-section tours: replay state from prior sections so the
    // tool looks the way it would if the user had taken the full
    // tour up to this point.
    //
    // needsSampleState flags the sections that build visible cumulative
    // state (Front Cover builds the collage; Customize & Style adds
    // branding/QR; Export & Finish inherits both). When a sub-tour
    // starts at one of these sections we (1) seed the sample books and
    // (2) call each earlier needsSampleState section's seedState() to
    // reconstruct the state the full tour would have produced by here.
    // seedState is a dedicated state-builder (no tour navigation), so
    // this is one call per section rather than replaying every step's
    // prepare. Seeding is best-effort: a single seedState throwing
    // doesn't stop the chain.
    //
    // Critical timing: applyState triggers renderBooklist which
    // materializes the .list-item DOM and kicks off cover image
    // fetches. generateCoverCollage (called by Front Cover's seedState)
    // reads from those .list-item images and uses naturalWidth>0 as its
    // "image is loaded" signal. Without a settle delay between
    // applyState and seeding, it runs before the images have started
    // loading, falls back to URL-based loading, and the resulting
    // collage either lags the user's reading window or never reaches
    // them. A short await lets the DOM and initial image fetches settle.
    //
    // Without this, Customize & Style sub-tours show no cover collage,
    // and Export & Finish sub-tours show neither the collage nor the
    // branding/QR that Customize & Style would have added.
    if (!fullTour) {
      const targetIdx = SECTION_ORDER.indexOf(sectionId);
      const chain = SECTION_ORDER.slice(0, targetIdx + 1);
      const needsSample = chain.some(id => SECTIONS[id] && SECTIONS[id].needsSampleState);
      if (needsSample) {
        BooklistApp.applyState(tourSampleState(), { silent: true });
        // Let renderBooklist settle and the .list-item cover images
        // begin loading. 300ms is enough for the DOM to materialize
        // and for warmed (or fast) image fetches to complete.
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      for (let i = 0; i < targetIdx; i++) {
        const sec = SECTIONS[SECTION_ORDER[i]];
        if (!sec || !sec.needsSampleState) continue;
        if (typeof sec.seedState === 'function') {
          try { sec.seedState(); } catch { /* best-effort seeding */ }
        }
      }

      // Safety net: if the seed generateCoverCollage call raced the
      // image fetches and didn't produce a cover, schedule one final
      // attempt after enough time for renderBooklist + image fetches to
      // fully complete. Only fires if the front cover is still a
      // placeholder (the successful path sets .has-image), so a
      // successful seed doesn't trigger a duplicate. Guarded on the
      // section AND step captured at schedule time so it doesn't render
      // a collage under the user after they've navigated within (or
      // out of) the section during the await/timer windows. The
      // _collageGenId guard inside generateCoverCollage handles any
      // straggler in-flight calls.
      if (needsSample && targetIdx > 0) {
        const sectionAtStart = sectionId;
        const stepAtStart = currentStepIndex;
        setTimeout(() => {
          if (currentSectionId !== sectionAtStart || currentStepIndex !== stepAtStart) return;
          const uploader = document.getElementById('front-cover-uploader');
          if (uploader && !uploader.classList.contains('has-image')) {
            BooklistApp.generateCoverCollage();
          }
        }, 1500);
      }
    }

    showCurrentStep();
  }

  // Renders an "I'm waiting on something" state in the tour panel
  // while a step's waitFor predicate is still false. Without this, the
  // panel and spotlight from the PREVIOUS step stay on screen while
  // the user presses Next and nothing visibly changes, which reads as
  // the tour having frozen. Counter advances immediately so the user
  // knows the press registered; Next is disabled because the new step
  // isn't ready to read yet.
  function showLoadingState(section, step) {
    if (!panel || !spotlight) return;
    const sectionLabel = panel.querySelector('.tour-panel-section');
    const message = panel.querySelector('.tour-panel-message');
    const counter = panel.querySelector('.tour-step-counter');
    const nextBtn = panel.querySelector('.tour-next-btn');
    const prevBtn = panel.querySelector('.tour-prev-btn');
    if (sectionLabel) sectionLabel.textContent = section.title;
    if (message) message.textContent = step.loadingText || 'Loading...';
    if (counter) counter.textContent = (globalStepIndex() + 1) + ' / ' + totalSteps();
    if (nextBtn) { nextBtn.disabled = true; nextBtn.textContent = 'Next'; }
    if (prevBtn) prevBtn.disabled = (globalStepIndex() === 0);
    spotlight.classList.remove('visible');
    spotlight.classList.add('no-target');
    panel.classList.add('visible', 'tour-panel-loading');
  }

  // On phones (max-width 768px) the header shows only Generate PDF and a
  // More button; Save, Load, the Folio toggle and friends move into the
  // More menu (initMobileChrome in app.js). A step aimed at one of those
  // hidden header controls spotlights the More button instead, and reads
  // its phoneText if it has one. Desktop resolves exactly as before.
  function isPhoneLayout() {
    return !!(window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
  }

  function resolveStepTarget(step) {
    // A step's phoneTarget replaces its target on phones; null means "no
    // spotlight, center the panel" (step 1, whose floating Folio phones
    // never show).
    if (isPhoneLayout() && step.phoneTarget !== undefined) {
      return step.phoneTarget ? document.querySelector(step.phoneTarget) : null;
    }
    const target = step.target ? document.querySelector(step.target) : null;
    if (target && isPhoneLayout() && target.closest('.header-actions')
        && !target.getClientRects().length) {
      return document.getElementById('mobile-more-button') || target;
    }
    return target;
  }

  function stepText(step) {
    let text = (step.phoneText && isPhoneLayout()) ? step.phoneText : step.text;
    if (tourFormat() === 'trifold') {
      const note = typeof step.trifoldNote === 'function' ? step.trifoldNote() : step.trifoldNote;
      text = (step.trifoldText || text) + (note ? ' ' + note : '');
    }
    return fillNumbers(text);
  }

  // "15 or 18", "12, 16, or 20"
  function orList(numbers) {
    const last = numbers[numbers.length - 1];
    return numbers.length > 2 ? numbers.slice(0, -1).join(', ') + ', or ' + last : numbers.join(' or ');
  }

  function fillNumbers(text) {
    const spec = CONFIG.FORMATS[tourFormat()];
    const numbers = {
      covers: spec.defaultCoverCount,
      coverCounts: orList(spec.coverCounts),
      bifoldTitles: CONFIG.FORMATS.bifold.maxBooks[0],
      trifoldTitles: CONFIG.FORMATS.trifold.maxBooks[0],
    };
    return text.replace(/\{(\w+)\}/g, function(all, name) { return numbers[name] || all; });
  }

  function showCurrentStep() {
    const section = SECTIONS[currentSectionId];
    const step = section.steps[currentStepIndex];

    // Skip steps whose condition returns false (e.g. the magic
    // button step when the AI drafter is disabled). Auto-skip in
    // whichever direction the user is moving. _lastStepDirection
    // is set by nextStep/prevStep; default forward.
    //
    // CONSTRAINT: a conditional step must not be FIRST or LAST in its
    // section. Skipping walks the index one place in the direction of
    // travel and gives up if that falls outside the section, so a
    // hidden step at either end would leave the panel showing stale
    // content instead of advancing the section or finishing the tour.
    // Every conditional step today sits mid-section. If you need one at
    // an edge, make this hand off to nextStep()/prevStep() first.
    if (step.condition && !step.condition()) {
      const dir = _lastStepDirection || 1;
      const nextIdx = currentStepIndex + dir;
      if (nextIdx >= 0 && nextIdx < section.steps.length) {
        currentStepIndex = nextIdx;
        showCurrentStep();
      }
      return;
    }

    // Phones: the Your Booklist steps marked phoneSheet show the tap-to-edit
    // sheet for the first sample title (it replaces the per-title controls
    // there); every other step closes it. Nothing is saved: the sheet only
    // writes on its Save button, and the tour suppresses undo anyway.
    if (isPhoneLayout()) {
      if (step.phoneSheet) BooklistApp.openBookEditSheetAt(0);
      else BooklistApp.closeBookEditSheet();
    }

    // Run prepare if defined
    if (step.prepare) step.prepare();

    // Some steps depend on async content (e.g. the demo search
    // results). Poll for step.waitFor before revealing so the
    // spotlight doesn't land on an empty container. Capped at 4s so a
    // slow or failed load can't hang the tour — past the cap the step
    // reveals anyway.
    if (step.waitFor && !step.waitFor()) {
      // Show a visible "waiting" state so the user knows the press
      // registered and the tour is loading, not frozen.
      showLoadingState(section, step);
      const sectionAtStart = currentSectionId;
      const stepAtStart = currentStepIndex;
      let waited = 0;
      (function pollWaitFor() {
        // Bail if the tour exited or the user navigated away while
        // this poll was pending — otherwise it would reveal a step
        // the user has already moved past.
        if (currentSectionId !== sectionAtStart || currentStepIndex !== stepAtStart) return;
        if (step.waitFor() || waited >= 4000) {
          revealCurrentStep(section, step);
          return;
        }
        waited += 100;
        setTimeout(pollWaitFor, 100);
      })();
      return;
    }
    revealCurrentStep(section, step);
  }

  function revealCurrentStep(section, step) {
    // Small delay for DOM to settle after prepare
    setTimeout(function() {
      // Bail out if the tour was exited (e.g. user held ArrowRight past
      // the last step) while this timeout was queued. Without this guard,
      // an orphaned callback would re-show the panel that exitTour just
      // hid, and the deferred counter update below would render "1 / 0"
      // because currentSectionId is now null (totalSteps returns 0).
      if (!currentSectionId) return;
      const target = resolveStepTarget(step);

      // Phones show the controls and the preview as separate full-height
      // views; bring up the one holding this step's target before it is
      // scrolled to and measured for the spotlight. No-op on desktop.
      if (target && BooklistApp.showMobileViewFor) {
        BooklistApp.showMobileViewFor(target);
        // The narrow preview can leave a target below the fold even when
        // a prepare hook ran; 'nearest' is a no-op when it's already in view.
        if (isPhoneLayout() && step.prepare) {
          target.scrollIntoView({ behavior: 'instant', block: 'nearest' });
        }
      }

      // Folio state
      if (window.folio) {
        window.folio.setState(step.state || 'idle');
      }

      // Hide spotlight/panel first so text doesn't change visibly mid-fade
      spotlight.classList.remove('visible');
      panel.classList.remove('visible');

      // Scroll target into view only if step didn't handle its own scrolling via prepare
      if (target && !step.prepare) {
        target.scrollIntoView({ behavior: 'instant', block: 'nearest' });
      }

      // Toggle interaction blocker
      if (step.interactive) {
        blocker.classList.add('interactive');
        blocker.classList.remove('hoverable');
        isHoverable = false;
      } else if (step.hoverable) {
        blocker.classList.add('hoverable');
        blocker.classList.remove('interactive');
        isHoverable = true;
      } else {
        blocker.classList.remove('interactive');
        blocker.classList.remove('hoverable');
        isHoverable = false;
      }

      // Wait for fade-out + scroll to settle, then update text and show
      setTimeout(function() {
        // Same exit-race guard as the outer timeout: skip if the tour
        // ended while this nested setTimeout was queued.
        if (!currentSectionId) return;
        // Update panel content now that it's fully hidden
        const sectionLabel = panel.querySelector('.tour-panel-section');
        const message = panel.querySelector('.tour-panel-message');
        const counter = panel.querySelector('.tour-step-counter');
        const prevBtn = panel.querySelector('.tour-prev-btn');
        const nextBtn = panel.querySelector('.tour-next-btn');

        sectionLabel.textContent = section.title;
        message.textContent = stepText(step);

        const gIdx = globalStepIndex();
        const total = totalSteps();
        counter.textContent = (gIdx + 1) + ' / ' + total;

        prevBtn.disabled = (gIdx === 0);
        nextBtn.disabled = false;
        nextBtn.textContent = (gIdx === total - 1) ? 'Finish' : 'Next';

        // Clear the waiting state set by showLoadingState (if this
        // reveal came after a waitFor poll).
        panel.classList.remove('tour-panel-loading');

        ensureTargetVisible(target);
        positionSpotlight(target, step.padding);
        positionPanel(target);
        spotlight.classList.add('visible');
        panel.classList.add('visible');
      }, 450);
    }, 150);
  }

  function nextStep() {
    if (!currentSectionId) return;
    _lastStepDirection = 1;
    const section = SECTIONS[currentSectionId];

    if (currentStepIndex < section.steps.length - 1) {
      currentStepIndex++;
      showCurrentStep();
    } else if (isFullTour && fullTourSectionIndex < SECTION_ORDER.length - 1) {
      // Advance to next section in full tour
      fullTourSectionIndex++;
      currentSectionId = SECTION_ORDER[fullTourSectionIndex];
      currentStepIndex = 0;
      showCurrentStep();
    } else {
      // Tour complete
      exitTour();
    }
  }

  function prevStep() {
    if (!currentSectionId) return;
    _lastStepDirection = -1;

    if (currentStepIndex > 0) {
      currentStepIndex--;
      showCurrentStep();
    } else if (isFullTour && fullTourSectionIndex > 0) {
      // Go back to previous section's last step
      fullTourSectionIndex--;
      currentSectionId = SECTION_ORDER[fullTourSectionIndex];
      currentStepIndex = SECTIONS[currentSectionId].steps.length - 1;
      showCurrentStep();
    }
  }

  async function exitTour() {
    currentSectionId = null;
    currentStepIndex = 0;
    isFullTour = false;
    fullTourSectionIndex = 0;
    isHoverable = false;

    // Remove tour-active state
    document.body.classList.remove('tour-active');

    // Hide spotlight and panel
    spotlight.classList.remove('visible');
    panel.classList.remove('visible');

    // A phone step may have left the edit sheet open over the sample list.
    if (BooklistApp.closeBookEditSheet) BooklistApp.closeBookEditSheet();

    // Restore the user's full pre-tour state (books, settings, undo history)
    await BooklistApp.exitTourMode();

    // Clean up demo search artifacts
    const input = document.getElementById('keywordInput');
    if (input) {
      input.value = '';
      input.classList.remove('tour-demo-filled');
    }
    const results = document.getElementById('results-container');
    if (results) results.innerHTML = '';

    // Reset the settings tab panels' scroll so the next time the user
    // opens one they start at the top.
    resetSettingsTabScroll();

    // Restore Folio visibility state (class-only; the user's saved
    // preference in localStorage was never touched during the tour)
    if (preTourFolioHidden) {
      const container = document.getElementById('folio-container');
      if (container) {
        container.classList.add('folio-hidden');
      }
    }

    // Return Folio to idle
    if (window.folio) window.folio.setState('idle');
  }


  /* ----------------------------------------------------------------
     POSITIONING
     ---------------------------------------------------------------- */
  function positionSpotlight(target, extraPad) {
    const pad = (extraPad !== undefined) ? extraPad : 8;

    if (!target) {
      spotlight.classList.add('no-target');
      spotlight.style.top = '50%';
      spotlight.style.left = '50%';
      spotlight.style.width = '0';
      spotlight.style.height = '0';
      return;
    }

    spotlight.classList.remove('no-target');
    const rect = target.getBoundingClientRect();
    spotlight.style.top = (rect.top - pad) + 'px';
    spotlight.style.left = (rect.left - pad) + 'px';
    spotlight.style.width = (rect.width + pad * 2) + 'px';
    spotlight.style.height = (rect.height + pad * 2) + 'px';
  }

  function positionPanel(target) {
    // Phones: the panel is full width (tour.css), so beside-the-target
    // placement has no room. Dock it to the top or bottom edge, whichever
    // half the target is NOT in, clear of the header (52px) and the
    // Edit/Preview bar (56px + safe area) so neither is covered.
    if (isPhoneLayout()) {
      const h = panel.offsetHeight || 180;
      const vh = window.innerHeight;
      const bar = document.getElementById('mobile-view-switch');
      const barH = bar ? bar.getBoundingClientRect().height : 56;
      const r = target ? target.getBoundingClientRect() : null;
      const targetInBottomHalf = r && (r.top + r.bottom) / 2 > vh / 2;
      panel.style.left = '';
      panel.style.top = (targetInBottomHalf
        ? 60
        : Math.max(60, vh - barH - h - 8)) + 'px';
      return;
    }

    // Determine best position for narration panel
    const panelWidth = 340;
    const panelHeight = panel.offsetHeight || 180;
    const margin = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (!target) {
      // Center the panel
      panel.style.top = Math.max(margin, (vh - panelHeight) / 2) + 'px';
      panel.style.left = Math.max(margin, (vw - panelWidth) / 2) + 'px';
      return;
    }

    const rect = target.getBoundingClientRect();
    let top, left;

    // Try below target
    if (rect.bottom + margin + panelHeight < vh) {
      top = rect.bottom + margin;
      left = Math.min(Math.max(margin, rect.left), vw - panelWidth - margin);
    }
    // Try above target
    else if (rect.top - margin - panelHeight > 0) {
      top = rect.top - margin - panelHeight;
      left = Math.min(Math.max(margin, rect.left), vw - panelWidth - margin);
    }
    // Try right of target
    else if (rect.right + margin + panelWidth < vw) {
      top = Math.min(Math.max(margin, rect.top), vh - panelHeight - margin);
      left = rect.right + margin;
    }
    // Try left of target
    else if (rect.left - margin - panelWidth > 0) {
      top = Math.min(Math.max(margin, rect.top), vh - panelHeight - margin);
      left = rect.left - margin - panelWidth;
    }
    // Fallback: bottom center
    else {
      top = vh - panelHeight - margin;
      left = Math.max(margin, (vw - panelWidth) / 2);
    }

    panel.style.top = top + 'px';
    panel.style.left = left + 'px';
  }


  /* ----------------------------------------------------------------
     INIT
     ---------------------------------------------------------------- */
  function init() {
    // Wire the header tour button
    const tourBtn = document.getElementById('tour-button');
    if (tourBtn) {
      tourBtn.addEventListener('click', openModal);
    }

    // Handle resize during tour
    window.addEventListener('resize', function() {
      if (!currentSectionId) return;
      const section = SECTIONS[currentSectionId];
      const step = section.steps[currentStepIndex];
      const target = resolveStepTarget(step);
      positionSpotlight(target, step.padding);
      positionPanel(target);
    });

    // Block clicks (but not hovers) during hoverable steps
    document.addEventListener('click', function(e) {
      if (!isHoverable) return;
      // Allow clicks on tour panel controls
      if (panel && panel.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Public API
  window.tour = { open: openModal };

})();
