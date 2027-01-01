/**
 * Booklister Application
 * Refactored for maintainability, accessibility, and clarity
 *
 * Dependencies (loaded via <script> tags before this file):
 *   - config.js    -> globalThis.CONFIG
 *   - book-utils.js -> globalThis.BookUtils
 */

// =============================================================================
// MAIN APPLICATION MODULE
// =============================================================================
const BooklistApp = (function() {
  'use strict';
  
  // ---------------------------------------------------------------------------
  // Private State
  // ---------------------------------------------------------------------------
  let myBooklist = [];
  let extraCollageCovers = []; // Additional covers for the bifold's collage (beyond book blocks)
  let MAX_BOOKS = CONFIG.MAX_BOOKS_FULL;
  // Every panel some format puts titles in (renderBooklist empties them all).
  const ALL_TITLE_PANEL_IDS = Array.from(new Set(
    Object.keys(CONFIG.FORMATS).flatMap(f => BookUtils.getTitlePanels(f).map(p => p.id))));
  let isDirtyLocal = false;   // True while edits haven't reached localStorage yet (crash guard)
  let hasUnsavedFile = false;  // True while edits haven't been downloaded as a .booklist file
  let isExportingPdf = false; // Guard against concurrent PDF exports

  // Undo/Redo state
  const UNDO_MAX = 50;
  const UNDO_COALESCE_MS = 1000;
  let _undoStack = [];       // Array of snapshot objects (with image refs)
  let _redoStack = [];       // Array of snapshot objects (with image refs)
  let _lastUndoGroup = null;
  let _lastUndoTime = 0;
  let _isRestoring = false;  // Guard flag to prevent side effects during undo/redo restore
  let _undoRedoBusy = false; // Guard flag: set only while undo/redo is awaiting a collage render flush, to drop overlapping undo/redo presses during that brief window (see undo()/flushCollageRegen)
  let _tourActive = false;   // Guard flag: suppresses pushUndo and autosave during guided tour
  let _resetting = false;    // Guard flag: suppresses autosave once a reset-to-blank is in progress
  let _initialRestorePending = true; // Guard flag: suppresses autosave between init() and the async draft restore completing. init() renders a blank booklist, whose render schedules a debounced save; if the IndexedDB draft read takes longer than AUTOSAVE_DEBOUNCE_MS (cold start, open blocked by another tab), that blank save would commit first and overwrite the user's saved draft. Cleared in the restore chain's finally.
  let _initialStyleGroups = null; // Snapshot of the HTML default style-group values, captured early in init() before any draft-restore can mutate the controls. enterTourMode restores from this so the tour starts at a consistent visual baseline.

  // Tracks book keys with in-flight AI description requests so the
  // magic button can be disabled per-book while a fetch is running.
  const _pendingDescriptions = new Set();

  // The deployed Apps Script endpoint for the description drafter.
  // POSTs go here from getAiDescription; a GET with no parameters serves
  // the drafter's HTML test console (linked from the settings modal).
  const DRAFTER_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwZesofNh2i5fKGOHbN6UxfhG3kpq5MewyaPz6Q9sURFdIbo19EYxq0mKhtUhqQXJb2/exec";

  // Easter egg: runtime overrides for the Apps Script drafter config.
  // Ctrl+Alt+D opens a modal to tweak word targets, draft count, etc.
  // Stored in-memory only — resets on page refresh so test settings
  // can't accidentally persist. Sent as `configOverrides` in the
  // request payload; the script merges them with its CONFIG for that
  // request only.
  let _drafterOverrides = null;

  // The drafter test console can be gated by a TEST_CONSOLE_KEY Script
  // Property on the Apps Script side. The key is intentionally NOT in
  // this (public) source; it lives per-browser in localStorage, entered
  // once via the settings modal's Console key field.
  const DRAFTER_CONSOLE_KEY_STORAGE = 'booklister.drafterConsoleKey';

  let _collageGenId = 0;     // Generation counter to discard stale async collage results
  let _jigsawSeed = 1;        // Jigsaw's cut: Recut bumps it, and it is saved so a list keeps its puzzle
  // Format (docs/trifold/). _savedFormat is what ui.format holds and is
  // written back as read; the page renders getFormat(), which is the
  // bifold wherever the tri-fold is not available (so a tri-fold list
  // opened on booklister.org before launch shows as a bifold and keeps
  // its format when saved).
  // On *.pages.dev previews the chip's Tri-fold toggle is remembered in
  // localStorage (preview-helper.js). No other host reads it.
  const _trifoldRemembered = (function() {
    if (!window.location.hostname.endsWith('.pages.dev')) return null;
    try {
      return localStorage.getItem(CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY);
    } catch {
      return null;
    }
  })();
  const _trifoldAvailable = BookUtils.isTrifoldAvailable({
    enabled: CONFIG.TRIFOLD_ENABLED,
    hostname: window.location.hostname,
    search: window.location.search,
    remembered: _trifoldRemembered,
  });
  let _savedFormat = CONFIG.DEFAULT_FORMAT;
  // Each format's "wrap descriptions under the cover box" setting
  // (SPEC.md section 3; saved as ui.descriptionWrap). Read whether the
  // page wraps through isDescriptionWrapOn(), never from here directly:
  // it is off wherever the tri-fold is unavailable.
  let _descriptionWrap = BookUtils.readDescriptionWrap(null);
  // Each format's front cover count (bifold 12 / 16 / 20, tri-fold 15 /
  // 18), saved as ui.collageCoverCount and ui.collageCoverCountTrifold and
  // written back as read even where the tri-fold does not show. The count
  // buttons only mirror it: read getCollageCoverCount().
  let _coverCounts = BookUtils.readCoverCounts(null);
  // The cover header's four sizes (shared, lines 1 to 3; A29). The size
  // boxes show the format on screen and are the truth for it. While that
  // is the tri-fold, the bifold's are kept here as their boxes held them.
  // The tri-fold's own are null where they follow the bifold's.
  // Go through captureHeaderSizes() / renderHeaderSizes().
  let _bifoldHeaderSizes = null;
  let _trifoldHeaderSizes = BookUtils.readOwnHeaderSizes(null);
  // The Title, Author and Description boxes' type, the same way (A45):
  // the boxes show the format on screen, the bifold's are kept here while
  // that is the tri-fold (null otherwise), and the tri-fold's own hold
  // only what was set there. Go through captureListStyles() /
  // renderListStyles().
  let _bifoldListStyles = null;
  let _trifoldListStyles = BookUtils.readOwnListStyles(null);
  // Each format's own logo (SPEC.md section 6): a data URL or path, null
  // where it has none. The back panel's one uploader shows the current
  // format's (renderBrandingLogo); a tri-fold with none shows the bifold's
  // as a fallback, flagged by _brandingShowsFallback. The uploader stays
  // the truth for the format on screen (the tour writes it directly), so
  // read through captureShownBranding() before using these.
  // trifoldRemoved: the tri-fold's logo was deleted, so its box stays empty
  // instead of showing the bifold's.
  const _brandingLogos = { bifold: null, trifold: null, trifoldRemoved: false };
  let _brandingShowsFallback = false;
  // Settles when the front cover is in the shown format's shape again; null
  // when no rebuild for that is under way ("Front cover per format" section).
  let _formatCoverRebuild = null;
  // matchCoverToFormat was asked for during an export, which skips it.
  let _coverMatchSkipped = false;
  let _collageRegenPromise = null; // Resolves when the in-flight generateCoverCollage() settles (null when idle). Lets undo/redo await a render that's still catching up to the latest setting — see flushCollageRegen.
  // Pre-edit snapshot used by style inputs (color pickers, font selects, size
  // inputs, etc.) where the DOM value is mutated by the browser BEFORE the
  // change/input event fires. pushUndo captures the current DOM via
  // serializeState, which would grab the post-change state and make Ctrl+Z
  // useless. We capture on focus (pre-edit) and commit on the first change
  // event of that focus session. See capturePreEditSnapshot / commitPreEditSnapshot.
  let _pendingPreEditSnapshot = null;

  // Tracks whether the gradient toggle has ever been enabled in this
  // page session. The first enable resets the direction dropdown to
  // 'to-bottom'; subsequent off→on flips preserve the user's choice.
  // Also set true when applyState restores a state with gradient on.
  let _gradientEnabledThisSession = false;

  // DOM-independent source of truth for the QR blurb text. The
  // qrCodeTextArea is a contenteditable div inside #qr-code-area, which
  // is toggled display:none when the user turns "Show QR Code" off. The
  // browser's .innerText accessor returns '' for any element whose
  // computed style is display:none, so reading innerText during
  // serialization while the area is hidden would silently overwrite a
  // real blurb with empty. Mirror the text into this module variable
  // on every input event (and during applyState when loading), then
  // have serializeState read from here instead of the DOM. The visual
  // placeholder is a CSS ::before pseudo-element on #qr-code-text.is-empty
  // and is NOT part of the contenteditable's content, so this mirror
  // only ever holds the user's real text or empty string.
  let _currentQrText = '';

  // ---------------------------------------------------------------------------
  // IndexedDB Image Cache (deduplicates base64 images across undo snapshots)
  // ---------------------------------------------------------------------------
  const _imageRefPrefix = '__idbimg:';
  let _imageIdCounter = 0;
  const _imageDataToId = new Map(); // dataURL → refId (dedup lookup)
  const _imageCache = new Map();    // refId → dataURL (in-memory fast cache)
  let _idb = null;                  // IndexedDB database handle

  let _idbOpenPromise = null;       // In-flight open, shared by concurrent callers

  function _openImageDB() {
    if (_idb) return Promise.resolve(_idb);
    // Share one in-flight open between concurrent first callers —
    // startup fires several (tour recovery, draft read, image stores)
    // before the first one resolves, and each used to issue its own
    // indexedDB.open. Reset on failure so a later call can retry.
    if (_idbOpenPromise) return _idbOpenPromise;
    _idbOpenPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('booklist-undo-images', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('images');
      };
      req.onsuccess = () => { _idb = req.result; resolve(_idb); };
      req.onerror = () => { _idbOpenPromise = null; reject(req.error); };
    });
    return _idbOpenPromise;
  }

  function _getImageIDB(refId) {
    return _openImageDB().then(db => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('images', 'readonly');
        const req = tx.objectStore('images').get(refId);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  }

  function _clearImageDB() {
    // Resolves once the clear transaction has committed, so callers that
    // reload the page (resetToBlank) can await it.
    return _openImageDB().then(db => new Promise(resolve => {
      const tx = db.transaction('images', 'readwrite');
      tx.objectStore('images').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    })).catch(() => {});
  }

  /** Store a value in IDB and wait for the transaction to complete */
  function _putImageIDB(key, value) {
    return _openImageDB().then(db => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('images', 'readwrite');
        tx.objectStore('images').put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    });
  }

  /** Delete a key from IDB (fire-and-forget) */
  function _deleteImageIDB(key) {
    // Resolves only once the delete transaction has committed, so callers
    // that reload the page (resetToBlank) can await it and not race the
    // draft back into existence.
    return _openImageDB().then(db => new Promise(resolve => {
      const tx = db.transaction('images', 'readwrite');
      tx.objectStore('images').delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    })).catch(() => {});
  }

  /** Get or create a reference ID for a data URL, storing it in cache + IDB */
  function _getImageRef(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return dataUrl;
    // Only deduplicate base64 data URLs (not regular URLs like placehold.co)
    if (!dataUrl.startsWith('data:')) return dataUrl;

    let refId = _imageDataToId.get(dataUrl);
    if (!refId) {
      refId = _imageRefPrefix + (++_imageIdCounter);
      _imageDataToId.set(dataUrl, refId);
      _imageCache.set(refId, dataUrl);
      // Memory only. Undo history never survives a reload (startup
      // restores the draft, not the stacks), so the IndexedDB copy this
      // used to write was never read back: it only cost a multi-MB write
      // per new image and grew the store for the whole session.
      // _resolveImageRef still falls back to IndexedDB for refs written
      // by older versions.
    }
    return refId;
  }

  // Refs in the undo/redo stacks look like "__idbimg:12" inside each
  // snapshot's JSON. Matches the quotes so "__idbimg:1" can't match "__idbimg:12".
  const _undoRefPattern = /"(__idbimg:[^"]+)"/g;
  let _undoPruneTimer = null;

  /**
   * Drop images no remaining undo/redo snapshot refers to. Without this,
   * every image the session ever produced (each regenerated 3000x4800
   * cover is ~2 MB as a data URL) stayed in memory until a Load or Reset,
   * even after the 50-step cap had pushed its snapshot off the stack.
   * Debounced so it never runs inside the edit that triggered it, and
   * skipped during the tour, whose saved backup holds copies of the stacks.
   */
  function _scheduleUndoImagePrune() {
    clearTimeout(_undoPruneTimer);
    _undoPruneTimer = setTimeout(() => {
      if (_tourActive || _imageCache.size === 0) return;
      // Mid undo/redo a popped snapshot is in neither stack; try later.
      if (_isRestoring || _undoRedoBusy) { _scheduleUndoImagePrune(); return; }
      const live = new Set();
      // The text fields' pre-edit snapshot is held aside until the edit
      // commits, so its images count as in use too.
      for (const snap of _undoStack.concat(_redoStack, [_pendingPreEditSnapshot])) {
        if (typeof snap !== 'string') continue;
        for (const m of snap.matchAll(_undoRefPattern)) live.add(m[1]);
      }
      for (const [refId, dataUrl] of _imageCache) {
        if (!live.has(refId)) {
          _imageCache.delete(refId);
          if (_imageDataToId.get(dataUrl) === refId) _imageDataToId.delete(dataUrl);
        }
      }
    }, 1500);
  }

  // ---------------------------------------------------------------------------
  // Draft images: stored once each, so autosave writes only the small part
  // ---------------------------------------------------------------------------
  // The draft used to be the whole serialized state with every image
  // inline: on a list with covers, ~11 MB stringified and written to
  // IndexedDB on every autosave (each pause in typing). Now each data-URL
  // image lives under its own '__draftimg:' key and the 'draft' entry
  // holds a few KB of JSON pointing at them. Plain-URL images (https,
  // relative paths) stay inline; they are short.
  //
  // Correctness does not depend on this tab's memory of what is stored:
  // every save checks, inside the same transaction that writes the
  // draft, that each image it points to exists, and writes any that do
  // not. So a Load (which wipes the store), another tab, or the startup
  // cleanup can never leave a committed draft pointing at a missing image.
  const _draftImgPrefix = '__draftimg:';
  // Unique per page load, so two tabs never mint the same key for
  // different images.
  const _draftImgSession = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let _draftImgCounter = 0;
  let _draftCleanTimer = null;
  // dataURL -> key, for the images the latest draft points at. Rebuilt on
  // every pack so it never holds more than the current list's images: it
  // used to keep every image ever saved, so each automatic cover rebuild
  // (~2 MB as a data URL) stayed in memory for the rest of the session.
  // An image that comes back later (undo) just gets a new key and one
  // more write.
  let _draftImgKeyByData = new Map();

  /** Call fn(value) on every image field a serialized state can hold; fn's result replaces it. */
  function _mapStateImageFields(state, fn) {
    if (Array.isArray(state.books)) {
      state.books = state.books.map(b => (b && b.customCoverData) ? { ...b, customCoverData: fn(b.customCoverData) } : b);
    }
    if (Array.isArray(state.extraCollageCovers)) {
      state.extraCollageCovers = state.extraCollageCovers.map(ec => (ec && ec.coverData) ? { ...ec, coverData: fn(ec.coverData) } : ec);
    }
    if (state.images) {
      state.images = { ...state.images };
      for (const field of ['frontCover', 'branding', 'brandingTrifold', 'customQr']) {
        if (state.images[field]) state.images[field] = fn(state.images[field]);
      }
    }
    return state;
  }

  /** Swap inline data-URL images for draft keys. Returns the JSON plus the key -> data pairs it points at. */
  function _packDraft(state) {
    const images = new Map();
    const keyByData = new Map();
    _mapStateImageFields(state, value => {
      if (typeof value !== 'string' || !value.startsWith('data:')) return value;
      let key = keyByData.get(value) || _draftImgKeyByData.get(value);
      if (!key) key = _draftImgPrefix + _draftImgSession + '-' + (++_draftImgCounter);
      keyByData.set(value, key);
      images.set(key, value);
      return key;
    });
    _draftImgKeyByData = keyByData;
    return { json: JSON.stringify(state), images };
  }

  /** Write the draft and any images it points at that the store lacks, atomically. */
  function _writeDraft(json, images) {
    return _openImageDB().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('images', 'readwrite');
      const store = tx.objectStore('images');
      for (const [key, dataUrl] of images) {
        const req = store.count(key);
        req.onsuccess = () => { if (req.result === 0) store.put(dataUrl, key); };
      }
      store.put(json, 'draft');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  /** Resolve a parsed draft's image keys back to data URLs (in place). A missing image becomes null. */
  async function _unpackDraft(parsed) {
    const keys = new Set();
    _mapStateImageFields(parsed, value => {
      if (typeof value === 'string' && value.startsWith(_draftImgPrefix)) keys.add(value);
      return value;
    });
    if (keys.size === 0) return parsed;
    const found = new Map();
    await Promise.all(Array.from(keys, key => _getImageIDB(key).then(data => {
      if (typeof data === 'string') {
        found.set(key, data);
        // Adopt the stored key so the next save points at it instead of
        // writing the same image again under a new one.
        _draftImgKeyByData.set(data, key);
      }
    }).catch(() => {})));
    return _mapStateImageFields(parsed, value =>
      (typeof value === 'string' && value.startsWith(_draftImgPrefix)) ? (found.get(value) || null) : value);
  }

  /**
   * Startup housekeeping, in one transaction so it cannot interleave with
   * another tab's save: delete '__draftimg:' entries the stored draft does
   * not point at, and every '__idbimg:' entry (undo images from older
   * versions; undo history never outlives a page load). Best-effort.
   */
  function _cleanImageStore() {
    return _openImageDB().then(db => new Promise(resolve => {
      const tx = db.transaction('images', 'readwrite');
      const store = tx.objectStore('images');
      const draftReq = store.get('draft');
      draftReq.onsuccess = () => {
        const live = new Set();
        if (typeof draftReq.result === 'string') {
          for (const m of draftReq.result.matchAll(/"(__draftimg:[^"]+)"/g)) live.add(m[1]);
        }
        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          for (const key of keysReq.result) {
            if (typeof key !== 'string') continue;
            if ((key.startsWith(_draftImgPrefix) && !live.has(key)) || key.startsWith(_imageRefPrefix)) {
              store.delete(key);
            }
          }
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    })).catch(() => {});
  }

  /** Resolve a reference ID back to a data URL (sync from cache, async from IDB fallback) */
  function _resolveImageRef(value) {
    if (!value || typeof value !== 'string' || !value.startsWith(_imageRefPrefix)) {
      return Promise.resolve(value);
    }
    const cached = _imageCache.get(value);
    if (cached) return Promise.resolve(cached);
    return _getImageIDB(value).then(data => {
      if (data) _imageCache.set(value, data);
      return data || null;
    });
  }

  /** Replace all base64 data URLs in a state object with image refs */
  function _extractImages(state) {
    // Books — customCoverData
    if (state.books) {
      state.books = state.books.map(b => ({
        ...b,
        customCoverData: b.customCoverData ? _getImageRef(b.customCoverData) : null
      }));
    }
    // Extra collage covers
    if (state.extraCollageCovers) {
      state.extraCollageCovers = state.extraCollageCovers.map(ec => ({
        ...ec,
        coverData: ec.coverData ? _getImageRef(ec.coverData) : null
      }));
    }
    // Front cover and branding images
    if (state.images) {
      if (state.images.frontCover) {
        state.images.frontCover = _getImageRef(state.images.frontCover);
      }
      if (state.images.branding) {
        state.images.branding = _getImageRef(state.images.branding);
      }
      if (state.images.brandingTrifold) {
        state.images.brandingTrifold = _getImageRef(state.images.brandingTrifold);
      }
      if (state.images.customQr) {
        state.images.customQr = _getImageRef(state.images.customQr);
      }
    }
    return state;
  }

  /** Resolve all image refs in a state object back to data URLs */
  function _restoreImages(state) {
    const promises = [];

    if (state.books) {
      state.books.forEach((b, i) => {
        if (b.customCoverData && typeof b.customCoverData === 'string' && b.customCoverData.startsWith(_imageRefPrefix)) {
          promises.push(_resolveImageRef(b.customCoverData).then(url => { state.books[i].customCoverData = url; }));
        }
      });
    }
    if (state.extraCollageCovers) {
      state.extraCollageCovers.forEach((ec, i) => {
        if (ec.coverData && typeof ec.coverData === 'string' && ec.coverData.startsWith(_imageRefPrefix)) {
          promises.push(_resolveImageRef(ec.coverData).then(url => { state.extraCollageCovers[i].coverData = url; }));
        }
      });
    }
    if (state.images) {
      if (state.images.frontCover && typeof state.images.frontCover === 'string' && state.images.frontCover.startsWith(_imageRefPrefix)) {
        promises.push(_resolveImageRef(state.images.frontCover).then(url => { state.images.frontCover = url; }));
      }
      if (state.images.branding && typeof state.images.branding === 'string' && state.images.branding.startsWith(_imageRefPrefix)) {
        promises.push(_resolveImageRef(state.images.branding).then(url => { state.images.branding = url; }));
      }
      if (state.images.brandingTrifold && typeof state.images.brandingTrifold === 'string' && state.images.brandingTrifold.startsWith(_imageRefPrefix)) {
        promises.push(_resolveImageRef(state.images.brandingTrifold).then(url => { state.images.brandingTrifold = url; }));
      }
      if (state.images.customQr && typeof state.images.customQr === 'string' && state.images.customQr.startsWith(_imageRefPrefix)) {
        promises.push(_resolveImageRef(state.images.customQr).then(url => { state.images.customQr = url; }));
      }
    }

    return Promise.all(promises).then(() => state);
  }

  // Zoom state
  const ZOOM_MIN = 0.25;
  const ZOOM_MAX = 3.0;
  const ZOOM_STEP = 0.25;
  // Breathing room (px) left above and below a page when "Fit to Height"
  // sizes and scrolls it. Shared by the zoom calc and the scroll anchor
  // so the page lands symmetrically within the viewport.
  const FIT_HEIGHT_GAP_PX = 8;
  let currentZoom = 1.0;

  /**
   * fetch() with a time limit. On timeout it rejects with an Error whose
   * name is 'TimeoutError', so callers can say "took too long" instead of
   * "could not connect". AbortSignal.timeout is missing on older Safari,
   * hence the manual controller.
   *
   * The limit covers the whole body, not just the headers: the body is
   * read inside the timer and handed back as a fresh Response, so a
   * server that answers and then stalls mid-body still times out.
   * Callers use it like any Response (.ok, .status, .json()).
   */
  function fetchWithTimeout(url, options = {}, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    return fetch(url, { ...options, signal: controller.signal })
      .then(res => res.text().then(body => new Response(
        // These statuses may not carry a body in a constructed Response.
        [204, 205, 304].includes(res.status) ? null : body,
        { status: res.status, statusText: res.statusText, headers: res.headers })))
      .catch(err => {
        if (err && err.name === 'AbortError') {
          const timeout = new Error('The request took too long. Please try again.');
          timeout.name = 'TimeoutError';
          throw timeout;
        }
        throw err;
      })
      .finally(() => clearTimeout(timer));
  }

  // Bumped on every search; a response that arrives after a newer search
  // started is dropped, so a slow earlier query can't overwrite the
  // results of a later one.
  let _searchSeq = 0;

  // Search pagination state
  const searchPagination = {
    lastQuery: '',      // The full query string from the last search
    currentOffset: 0,   // Current offset into results
    totalResults: 0,    // numFound from Open Library
  };

  /** Toggles the visual "unsaved" indicator on the Save button */
  function updateSaveIndicator() {
    const btn = document.getElementById('save-list-button');
    if (!btn) return;
    btn.classList.toggle('has-unsaved', hasUnsavedFile);
    btn.title = hasUnsavedFile ? 'Save Recent Changes' : 'Save Current List';
  }
  
  // ---------------------------------------------------------------------------
  // Debounced Autosave (defined early so it can be used by renderBooklist)
  // ---------------------------------------------------------------------------
  const debouncedSave = (() => {
    let t;
    function trigger() {
      if (_isRestoring || _tourActive || _resetting || _initialRestorePending) return; // Don't autosave during undo/redo restore, tour, reset, or before the startup draft restore lands
      isDirtyLocal = true;    // Edits not yet in localStorage
      hasUnsavedFile = true;  // Edits not yet in a .booklist file
      updateSaveIndicator();
      clearTimeout(t);
      t = setTimeout(() => {
        if (_isRestoring || _tourActive || _resetting || _initialRestorePending) return; // Re-check at execution time
        saveDraftLocal();
      }, CONFIG.AUTOSAVE_DEBOUNCE_MS);
    }
    trigger.cancel = () => { clearTimeout(t); };
    return trigger;
  })();

  // Debounced cover regeneration to prevent lag on rapid changes
  // Factory for the collage-regen debouncers. Beyond the usual debounce it
  // exposes pending()/flush() so undo/redo can tell whether the on-screen
  // collage is still catching up to the latest setting, and force it to
  // finish before reverting (see flushCollageRegen / undo). `t` is held at
  // null when idle so pending() is a simple null check.
  function makeCollageRegenDebounce(delayMs) {
    let t = null;
    function run() {
      t = null;
      if (_isRestoring || _tourActive) return; // Re-check at execution time
      if (elements.frontCoverUploader?.classList.contains('has-image')) {
        generateCoverCollage();
      }
    }
    function trigger() {
      if (_isRestoring || _tourActive) return;
      clearTimeout(t);
      t = setTimeout(run, delayMs);
    }
    trigger.cancel = () => { clearTimeout(t); t = null; };
    trigger.pending = () => t !== null;
    // Run a queued regen now instead of waiting out the timer. Returns
    // true if there was one pending. generateCoverCollage sets
    // _collageRegenPromise, which the caller can then await.
    trigger.flush = () => {
      if (t === null) return false;
      clearTimeout(t);
      run();
      return true;
    };
    return trigger;
  }
  // 350ms: the commit-path regen (a setting was changed and saved).
  const debouncedCoverRegen = makeCollageRegenDebounce(350);
  // 140ms: the hover/keyboard PREVIEW regen for cover fonts. Shorter so a
  // settled-on font previews quickly, but long enough that scanning down the
  // font list doesn't fire a full collage render per option (the old
  // behavior — one generateCoverCollage() per mouseenter — was the source of
  // the sluggish font hover).
  const debouncedPreviewRegen = makeCollageRegenDebounce(140);
  
  // ---------------------------------------------------------------------------
  // DOM Element References (cached on init)
  // ---------------------------------------------------------------------------
  let elements = {};
  
  function cacheElements() {
    elements = {
      // Search form
      keywordInput: document.getElementById('keywordInput'),
      titleInput: document.getElementById('titleInput'),
      authorInput: document.getElementById('authorInput'),
      subjectInput: document.getElementById('subjectInput'),
      isbnInput: document.getElementById('isbnInput'),
      publisherInput: document.getElementById('publisherInput'),
      personInput: document.getElementById('personInput'),
      fetchButton: document.getElementById('fetchButton'),
      searchForm: document.getElementById('search-form'),
      resultsContainer: document.getElementById('results-container'),
      
      // Panels
      backCoverPanel: document.getElementById('back-cover-panel'),
      insideLeftPanel: document.getElementById('inside-left-panel'),
      insideRightPanel: document.getElementById('inside-right-panel'),
      frontCoverPanel: document.getElementById('front-cover-panel'),
      previewArea: document.getElementById('preview-area'),

      // Format switch (tri-fold only; hidden unless available)
      formatControl: document.getElementById('format-control'),
      formatRadios: document.querySelectorAll('input[name="booklist-format"]'),
      descriptionWrapToggle: document.getElementById('description-wrap-toggle'),
      descriptionWrapRow: document.getElementById('description-wrap-row'),
      // Fit warning (tri-fold only; hidden unless available)
      fitWarning: document.getElementById('fit-warning'),
      fitWarningText: document.getElementById('fit-warning-text'),
      fitWarningFull: document.getElementById('fit-warning-full'),
      fitStatus: document.getElementById('fit-status'),
      
      // Cover and branding
      frontCoverUploader: document.getElementById('front-cover-uploader'),
      brandingUploader: document.getElementById('branding-uploader'),
      generateCoverButton: document.getElementById('generate-cover-button'),
      
      // Cover style-mode toggle ("Style each line separately"; id kept
      // as cover-advanced-toggle for code compatibility)
      coverAdvancedToggle: document.getElementById('cover-advanced-toggle'),
      coverSimpleStyle: document.getElementById('cover-simple-style'),
      coverAdvancedStyle: document.getElementById('cover-advanced-style'),
      coverLinesOverflowHint: document.getElementById('cover-lines-overflow-hint'),
      
      // Collage layout selector (in Settings)
      collageLayoutSelector: document.getElementById('collage-layout-selector'),
      collageLayoutName: document.getElementById('collage-layout-name'),
      titleBarPosition: document.getElementById('title-bar-position'),
      tiltedSettings: document.getElementById('tilted-settings'),
      honeycombSettings: document.getElementById('honeycomb-settings'),
      honeycombBackdrop: document.getElementById('honeycomb-backdrop'),
      honeycombColorSettings: document.getElementById('honeycomb-color-settings'),
      honeycombColorMatch: document.getElementById('honeycomb-color-match'),
      honeycombColorCustom: document.getElementById('honeycomb-color-custom'),
      honeycombColor: document.getElementById('honeycomb-color'),
      honeycombGradientToggle: document.getElementById('honeycomb-gradient-toggle'),
      honeycombGradientSettings: document.getElementById('honeycomb-gradient-settings'),
      honeycombColor2: document.getElementById('honeycomb-color2'),
      honeycombGradientDirection: document.getElementById('honeycomb-gradient-direction'),
      honeycombCoverSize: document.getElementById('honeycomb-cover-size'),
      jigsawSettings: document.getElementById('jigsaw-settings'),
      jigsawLinesToggle: document.getElementById('jigsaw-lines-toggle'),
      jigsawRecutButton: document.getElementById('jigsaw-recut-button'),
      tiltDegree: document.getElementById('tilt-degree'),
      tiltOffsetDirection: document.getElementById('tilt-offset-direction'),
      tiltCoverSize: document.getElementById('tilt-cover-size'),
      classicSettings: document.getElementById('classic-settings'),
      showShelvesToggle: document.getElementById('show-shelves-toggle'),
      
      // Auto-draft description toggle (branded instances only)
      autoDescriptionToggle: document.getElementById('auto-description-toggle'),
      autoDescriptionToggleRow: document.getElementById('auto-description-toggle-row'),

      // Collage cover count (12 / 16 / 20)
      collageCoverCountRadios: document.querySelectorAll('input[name="collage-cover-count"]'),
      extraCoversSection: document.getElementById('extra-covers-section'),
      extraCoversGrid: document.getElementById('extra-covers-grid'),
      extraCoversCount: document.getElementById('extra-covers-count'),
      extraCoversMax: document.getElementById('extra-covers-max'),
      extraCoversUsed: document.getElementById('extra-covers-used'),
      extraCoversLabel: document.getElementById('extra-covers-label'),
      extraCoverSearchModal: document.getElementById('extra-cover-search-modal'),
      collageCoverHint: document.getElementById('collage-cover-hint'),
      
      // Cover header text (single source for both style modes)
      coverTitleInput: document.getElementById('cover-title-input'),
      coverFontSelect: document.getElementById('cover-font-select'),
      coverFontSize: document.getElementById('cover-font-size'),
      coverBoldToggle: document.getElementById('cover-bold-toggle'),
      coverItalicToggle: document.getElementById('cover-italic-toggle'),
      coverTextColor: document.getElementById('cover-text-color'),

      // Per-line style controls for the textarea's non-empty lines
      // (spacing only for lines 2 and 3; lines 4+ inherit line 3's style)
      coverLines: [
        {
          font: document.getElementById('line-1-font'),
          size: document.getElementById('line-1-size'),
          bold: document.getElementById('line-1-bold'),
          italic: document.getElementById('line-1-italic'),
          color: document.getElementById('line-1-color'),
          spacing: null, // Line 1 has no spacing above it
        },
        {
          font: document.getElementById('line-2-font'),
          size: document.getElementById('line-2-size'),
          bold: document.getElementById('line-2-bold'),
          italic: document.getElementById('line-2-italic'),
          color: document.getElementById('line-2-color'),
          spacing: document.getElementById('line-2-spacing'),
        },
        {
          font: document.getElementById('line-3-font'),
          size: document.getElementById('line-3-size'),
          bold: document.getElementById('line-3-bold'),
          italic: document.getElementById('line-3-italic'),
          color: document.getElementById('line-3-color'),
          spacing: document.getElementById('line-3-spacing'),
        },
      ],
      
      // QR Code
      qrCodeArea: document.getElementById('qr-code-area'),
      qrUrlInput: document.getElementById('qr-url-input'),
      generateQrButton: document.getElementById('generate-qr-button'),
      qrCodeCanvas: document.getElementById('qr-code-canvas'),
      qrCodeUploader: document.getElementById('qr-code-uploader'),
      qrCodeCustomImg: document.getElementById('qr-code-custom-img'),
      qrCodeTextArea: document.getElementById('qr-code-text'),
      
      // Toggles
      stretchCoversToggle: document.getElementById('stretch-covers-toggle'),
      stretchBlockCoversToggle: document.getElementById('stretch-block-covers-toggle'),
      titleCaseGroup: document.getElementById('title-case-group'),
      bylinePrefixGroup: document.getElementById('byline-prefix-group'),
      bylinePrefixSelect: document.getElementById('byline-prefix-select'),
      applyBylinePrefixBtn: document.getElementById('apply-byline-prefix-btn'),
      applyTitleCaseBtn: document.getElementById('apply-title-case-btn'),
      applySentenceCaseBtn: document.getElementById('apply-sentence-case-btn'),
      applyUpperCaseBtn: document.getElementById('apply-upper-case-btn'),
      coverCaseGroup: document.getElementById('cover-case-group'),
      applyCoverTitleCaseBtn: document.getElementById('apply-cover-title-case-btn'),
      applyCoverSentenceCaseBtn: document.getElementById('apply-cover-sentence-case-btn'),
      applyCoverUpperCaseBtn: document.getElementById('apply-cover-upper-case-btn'),
      toggleQrCode: document.getElementById('toggle-qr-code'),
      toggleBranding: document.getElementById('toggle-branding'),
      
      // Buttons
      exportPdfButton: document.getElementById('export-pdf-button'),
      loadListButton: document.getElementById('load-list-button'),
      saveListButton: document.getElementById('save-list-button'),
      resetBlankButton: document.getElementById('reset-blank-button'),
      loadListInput: document.getElementById('load-list-input'),
      
      // List name
      listNameInput: document.getElementById('list-name-input'),
      
      // Notification
      notificationArea: document.getElementById('notification-area'),
    };
  }
  
  // ---------------------------------------------------------------------------
  // Populate Font Dropdowns from CONFIG.FONTS (single source of truth)
  // ---------------------------------------------------------------------------
  function populateFontSelects() {
    // GOTCHA: this overwrites every matched select's options with the
    // FONTS list. The .font-select class is also reused on selects that
    // just want the same visual styling but already have their own
    // options (title bar position, tilt offset direction, gradient
    // direction). Those MUST be added to the :not() allowlist below or
    // their options get replaced with font names.
    //
    // This is NOT the only class-driven consumer of .font-select. The
    // createCustomFontDropdown() sweep in initializeCustomFontDropdowns()
    // grabs every .font-select inside a [data-style-group] box and
    // replaces it with the custom widget, hiding the native select at 1px
    // wide. An allowlist entry here does nothing about that one. For a
    // non-font select inside a style-group box, the right move is to omit
    // .font-select entirely: the generic `select` rule in styles.css
    // already supplies the look, and the class only adds flex-grow.
    // #byline-prefix-select is the worked example.
    const selects = document.querySelectorAll(
      '.font-select:not(#title-bar-position):not(#tilt-offset-direction):not(#cover-title-gradient-direction)'
    );
    selects.forEach(select => {
      const defaultValue = select.dataset.default || '';
      select.innerHTML = '';
      CONFIG.FONTS.forEach(font => {
        const option = document.createElement('option');
        option.value = font.value;
        option.textContent = font.label;
        if (font.value === defaultValue) option.selected = true;
        select.appendChild(option);
      });
    });
  }
  
  // ---------------------------------------------------------------------------
  // Utility: Paste Handler (strips formatting, inserts plain text)
  // ---------------------------------------------------------------------------
  function handlePastePlainText(e) {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    const selection = window.getSelection();
    if (selection.rangeCount) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(text));
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
      // Manually fire input event so oninput handlers sync the data model.
      // range.insertNode() is a programmatic DOM change that does not trigger
      // the browser's input event, so without this the book data (title,
      // authorDisplay, description) stays stale after a paste.
      e.target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  /**
   * Wire a modal-overlay element's click-outside-to-close behavior so
   * it doesn't fire when the user is dragging a text selection that
   * happens to release outside the modal content. The browser counts a
   * mousedown-inside + mouseup-outside as a click ON the outside
   * target, so a naive `if (e.target === overlay) close()` dismisses
   * the modal when the user is actually trying to select text inside
   * an input or textarea.
   *
   * Tracks mousedown's target separately and only closes when both
   * mousedown AND click landed on the overlay itself.
   */
  function attachOverlayClickClose(overlayEl, onClose) {
    if (!overlayEl) return;
    let mouseDownOnOverlay = false;
    overlayEl.addEventListener('mousedown', (e) => {
      mouseDownOnOverlay = e.target === overlayEl;
    });
    overlayEl.addEventListener('click', (e) => {
      if (e.target === overlayEl && mouseDownOnOverlay) onClose();
      mouseDownOnOverlay = false;
    });
  }

  /**
   * Wire Escape-to-close for a modal overlay shown via inline
   * style.display. Companion to attachOverlayClickClose — the two
   * halves of the modal-dismiss pattern live here so a fix to either
   * reaches every modal instead of one hand-rolled copy.
   */
  function attachEscapeClose(overlayEl, onClose) {
    if (!overlayEl) return;
    document.addEventListener('keydown', (e) => {
      if (overlayEl.style.display === 'none') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    });
  }

  /**
   * Strips any HTML/inline styles from a contenteditable element,
   * preserving line breaks. Call this on 'input' events as a safety net.
   */
  function sanitizeContentEditable(element) {
    // Check for problematic formatting elements (not just line breaks)
    const hasFormatting = element.querySelector('span, font, b, i, u, strong, em, [style]') !== null;
    
    if (!hasFormatting) {
      return; // Only line breaks and plain text, nothing to sanitize
    }
    
    // Save cursor position relative to text length
    const selection = window.getSelection();
    let cursorOffset = 0;
    if (selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const preCaretRange = range.cloneRange();
      preCaretRange.selectNodeContents(element);
      preCaretRange.setEnd(range.endContainer, range.endOffset);
      cursorOffset = preCaretRange.toString().length;
    }
    
    // Strip formatting but preserve line breaks
    // Replace formatting elements with their text content, keep <br> and <div> structure
    element.querySelectorAll('span, font, b, i, u, strong, em, [style]').forEach(el => {
      el.replaceWith(...el.childNodes);
    });
    
    // Remove any remaining style attributes
    element.querySelectorAll('[style]').forEach(el => {
      el.removeAttribute('style');
    });
    
    // Restore cursor position
    try {
      const textLength = element.textContent.length;
      const newRange = document.createRange();
      const safeOffset = Math.min(cursorOffset, textLength);
      
      // Find the text node at the cursor position
      let currentOffset = 0;
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null, false);
      let node = walker.nextNode();
      
      while (node) {
        const nodeLength = node.textContent.length;
        if (currentOffset + nodeLength >= safeOffset) {
          newRange.setStart(node, safeOffset - currentOffset);
          newRange.setEnd(node, safeOffset - currentOffset);
          break;
        }
        currentOffset += nodeLength;
        node = walker.nextNode();
      }
      
      if (node) {
        selection.removeAllRanges();
        selection.addRange(newRange);
      }
    } catch {
      // If cursor restoration fails, just leave it
    }
  }
  
  // ---------------------------------------------------------------------------
  // Utility: Placeholder Field Management (DRY)
  // ---------------------------------------------------------------------------
  function setupPlaceholderField(element, placeholderText, options = {}) {
    const placeholderColor = options.placeholderColor || CONFIG.PLACEHOLDER_COLOR;
    const originalColor = options.originalColor || getComputedStyle(element).color;
    const useInnerText = options.useInnerText !== false; // default true for contenteditable
    
    const getText = () => useInnerText ? element.innerText : element.value;
    const setText = (val) => {
      if (useInnerText) {
        element.innerText = val;
      } else {
        element.value = val;
      }
    };
    
    // Initial state
    if (getText().trim() === placeholderText || getText().trim() === '') {
      setText(placeholderText);
      element.style.color = placeholderColor;
    }
    
    element.addEventListener('focus', () => {
      if (_isRestoring) return;
      if (getText().trim() === placeholderText) {
        setText('');
        element.style.color = originalColor;
      }
    });

    element.addEventListener('blur', () => {
      if (_isRestoring) return;
      if (getText().trim() === '') {
        setText(placeholderText);
        element.style.color = placeholderColor;
      }
    });

    // Backstop against the browser's native contenteditable undo stack.
    // The soft placeholder is cleared on focus; the browser records that
    // clear as an editable change, and a native undo can later unwind it —
    // dropping the placeholder string back into the field as real content,
    // in the user's text color, with the caret left sitting inside it.
    // That is the "cursor pushed into the placeholder" / "old text merged
    // into the placeholder" bug. The app's snapshot-based undo (driven by
    // the global Ctrl+Z keydown handler) is the intended undo for these
    // fields, so block native history operations here entirely. This is
    // the input-level belt to the keydown handler's preventDefault
    // suspenders: some browsers/timings still fire historyUndo/historyRedo
    // at the input level even when the keydown default was prevented (held
    // Ctrl+Z auto-repeat, Cmd+Z on macOS, the Edit menu, trackpad
    // gestures), and that is the path that resurrects the placeholder.
    // Only history input types are blocked, so normal typing/paste are
    // unaffected. Contenteditable only — <input>/<textarea> placeholder
    // fields keep their native per-character undo.
    if (useInnerText) {
      element.addEventListener('beforeinput', (e) => {
        if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
          e.preventDefault();
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Utility: Image Compression
  // ---------------------------------------------------------------------------

  /**
   * Downscale an image data URL if it exceeds maxDimension on either axis,
   * and convert to JPEG.  Returns a Promise<string> with the compressed data URL.
   * Non-data-URL strings (e.g. placeholder URLs) pass through unchanged.
   */
  function compressImage(dataUrl, { maxDimension = 1600, quality = 0.92 } = {}) {
    return new Promise(resolve => {
      if (!dataUrl || !dataUrl.startsWith('data:')) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        // Calculate new dimensions (only shrink, never enlarge)
        let nw = w, nh = h;
        if (w > maxDimension || h > maxDimension) {
          const ratio = Math.min(maxDimension / w, maxDimension / h);
          nw = Math.round(w * ratio);
          nh = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = nw;
        canvas.height = nh;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, nw, nh);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // ---------------------------------------------------------------------------
  // Utility: Loading State Management
  // ---------------------------------------------------------------------------
  function setLoading(element, isLoading, loadingText = null) {
    if (!element) return;
    
    if (isLoading) {
      element.classList.add('is-loading');
      element.disabled = true;
      if (loadingText && element.dataset.originalText === undefined) {
        element.dataset.originalText = element.textContent;
        element.textContent = loadingText;
      }
    } else {
      element.classList.remove('is-loading');
      element.disabled = false;
      if (element.dataset.originalText !== undefined) {
        element.textContent = element.dataset.originalText;
        delete element.dataset.originalText;
      }
    }
  }
  
  // Nudge a scrollable tab panel to recompute its scroll height after
  // its contents change height (e.g. a control group is shown/hidden).
  // Toggling overflow across two animation frames forces the reflow.
  // Used by the Front Cover panel where dependent controls expand.
  function forceTabScrollRecalc(tabId) {
    const panel = document.getElementById(tabId);
    if (!panel) return;
    requestAnimationFrame(() => {
      panel.style.overflow = 'hidden';
      requestAnimationFrame(() => {
        panel.style.overflow = '';
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Notification System
  // ---------------------------------------------------------------------------
  let notificationTimeout = null;
  // Notifications that fired while the gated-library auth modal was
  // covering the screen. Held here until the modal hides (an
  // 'auth-modal-hidden' event from auth.js), then drained so the user
  // actually sees them. Without this, the post-sign-out page reload
  // restores the local draft and fires "Draft restored from this
  // browser." right as the login modal re-opens — the toast would
  // render behind the modal and disappear before the user gets back
  // to the tool.
  const _deferredNotifications = [];

  function showNotification(message, type = 'error', autoHide = true, duration = null) {
    if (!elements.notificationArea) return;

    // Hold the notification if the tool isn't visible to the user yet.
    // Two signals, both synchronous:
    //   1. The `.awaiting-library-config` class on <html>, set by the
    //      inline head script at page load on branded instances and
    //      only removed by applyLibraryConfig when the config has been
    //      applied. This covers the gap between init-time toasts (e.g.
    //      draft-restore on the post-sign-out reload) and the auth
    //      modal opening — which is asynchronous behind Firebase SDK
    //      load + Firestore lookup, so an init-time toast otherwise
    //      fires well before the modal has had a chance to show.
    //   2. The auth modal being explicitly visible, in case
    //      .awaiting-library-config has been cleared but the modal is
    //      back up for some other reason (e.g. a library-config-failed
    //      retry).
    // On the public tool .awaiting-library-config is never set and the
    // auth modal stays hidden, so this gate never trips.
    const awaitingConfig = document.documentElement.classList.contains('awaiting-library-config');
    const authModal = document.getElementById('auth-modal');
    const modalVisible = authModal && !authModal.hidden;
    if (awaitingConfig || modalVisible) {
      _deferredNotifications.push({ message, type, autoHide, duration });
      // Cap the queue so a stuck-hidden tool (e.g. a library-config-failed
      // retry loop that keeps the auth modal up) can't grow it unbounded.
      // Drop the oldest; the most recent notifications are the relevant ones.
      if (_deferredNotifications.length > CONFIG.MAX_DEFERRED_NOTIFICATIONS) {
        _deferredNotifications.splice(0, _deferredNotifications.length - CONFIG.MAX_DEFERRED_NOTIFICATIONS);
      }
      return;
    }

    // Clear any existing timeout
    if (notificationTimeout) {
      clearTimeout(notificationTimeout);
      notificationTimeout = null;
    }

    elements.notificationArea.textContent = message;
    elements.notificationArea.className = type;
    elements.notificationArea.classList.add('show');

    if (autoHide) {
      // Success notifications auto-hide faster since they're just confirmations;
      // errors get the full duration so users have time to read them. Callers
      // can pass an explicit `duration` to override either default.
      const defaultDuration = type === 'success'
        ? CONFIG.NOTIFICATION_DURATION_SUCCESS_MS
        : CONFIG.NOTIFICATION_DURATION_MS;
      const useDuration = (typeof duration === 'number' && duration > 0)
        ? duration
        : defaultDuration;
      notificationTimeout = setTimeout(() => {
        hideNotification();
      }, useDuration);
    }
  }
  
  function hideNotification() {
    if (elements.notificationArea) {
      elements.notificationArea.classList.remove('show');
    }
  }
  
  // ---------------------------------------------------------------------------
  // Description Fetching
  // ---------------------------------------------------------------------------

  // Auto-draft toggle. Controls whether adding a book from search
  // auto-drafts a description. Only relevant on branded instances —
  // the public tool never drafts on add. Per-user preference persists
  // in localStorage; if the user has no preference set, falls back to
  // the per-library default from LIBRARY_CONFIG.autoDraftDescriptionsDefault
  // (settable by the super-admin in the admin console). If that's also
  // absent, falls back to on — matches the historical behavior for
  // libraries that predate this setting.
  const AUTO_DESCRIPTION_STORAGE_KEY = 'booklister.autoDraftDescriptions';

  function getLibraryAutoDescriptionDefault() {
    const cfg = window.LIBRARY_CONFIG;
    if (cfg && typeof cfg.autoDraftDescriptionsDefault === 'boolean') {
      return cfg.autoDraftDescriptionsDefault;
    }
    return true;
  }

  function getAutoDescriptionPreference() {
    try {
      const v = localStorage.getItem(AUTO_DESCRIPTION_STORAGE_KEY);
      if (v !== null) return v === 'true';
    } catch {
      // private browsing — fall through to library default
    }
    return getLibraryAutoDescriptionDefault();
  }

  function setAutoDescriptionPreference(enabled) {
    try {
      localStorage.setItem(AUTO_DESCRIPTION_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // private browsing — preference is session-only
    }
  }

  // Returns true only when (a) we're on a branded instance with a
  // library config and (b) the user hasn't turned auto-drafting off.
  // The public tool always returns false here and never calls the
  // description backend automatically.
  function shouldAutoFetchDescription() {
    return canDraftUnasked() && getAutoDescriptionPreference();
  }

  /**
   * Whether titles can be drafted without a press on each: auto-draft on
   * add and Quick Add's drafting run. Not where the library wants every
   * draft made from a pasted summary.
   */
  function canDraftUnasked() {
    return isDrafterAvailable() && !window.LIBRARY_CONFIG.requireSourceText;
  }

  /**
   * The one test for whether the description drafter exists here: the
   * Magic button, auto-draft on add, the phone sheet's Draft button and
   * the Ctrl+Alt+D window all ask this. It needs a GATED branded instance
   * (LIBRARY_REQUIRES_AUTH, set by library-config.js before
   * 'library-config-ready'), because the Apps Script refuses anyone who is
   * not a signed-in member of a gated library. On a public branded
   * instance the button would only ever fail, so it is not shown at all.
   */
  function isDrafterAvailable() {
    return !!(window.LIBRARY_CONFIG
      && !window.LIBRARY_CONFIG.disableAutodrafter
      && window.LIBRARY_REQUIRES_AUTH === true);
  }

  /** The signed-in user's Firebase ID token for the drafter, or null. */
  function getDrafterIdToken() {
    const user = window.firebaseAuth && window.firebaseAuth.currentUser;
    if (!user) return Promise.resolve(null);
    return user.getIdToken().catch(() => null);
  }

  // A title's description from just before "Drafting..." replaced it, so a
  // refusal (signed out, over the daily limit) can put it back instead of
  // leaving the title stuck on "Drafting..." or wiping the user's text.
  // Absent for auto-draft on add, where the previous text was the blank
  // placeholder.
  const _descriptionBeforeDraft = new Map();
  const DRAFTING_PLACEHOLDER = "Drafting title description... May take a few minutes.";
  function stageDraftingPlaceholder(bookItem) {
    // Whatever stands there now, never an older entry: a title typed over
    // while it waited in a run still has the prompt noted from then.
    if (bookItem.description !== DRAFTING_PLACEHOLDER) {
      _descriptionBeforeDraft.set(bookItem.key, bookItem.description);
    }
    bookItem.description = DRAFTING_PLACEHOLDER;
    // Asked for by hand now, so not by the run as well.
    if (_draftRun) _draftRun.waiting = _draftRun.waiting.filter(key => key !== bookItem.key);
  }

  // The text each title's last draft left it with, by key. A title can be
  // out of the list when its answer comes (deleted, or its add undone), and
  // an undo step taken meanwhile holds "Drafting..."; when either comes
  // back, it gets the text from here.
  const _draftOutcomes = new Map();

  /** Whether a request for this title is on its way, or it waits its turn in a run. */
  function isBeingDrafted(bookKey) {
    return _pendingDescriptions.has(bookKey) || (!!_draftRun && _draftRun.waiting.includes(bookKey) && saysDrafting(bookKey));
  }

  /** Whether a title is in the list and nobody has typed over its "Drafting...". */
  function saysDrafting(bookKey) {
    return findTitle(bookKey)?.description === DRAFTING_PLACEHOLDER;
  }

  /**
   * Replace a title's "Drafting..." with how the draft came out. Any other
   * text stays: someone typed it meanwhile, or undid the press.
   * @returns {boolean} whether the text went in
   */
  function putDraftOutcome(bookItem, text) {
    if (!bookItem || bookItem.description !== DRAFTING_PLACEHOLDER) return false;
    bookItem.description = text;
    return true;
  }

  /**
   * After a draft that produced nothing, put back the description the
   * title had before "Drafting...", or `fallback` when there was none
   * worth keeping (auto-draft on add, an empty slot, an earlier failure).
   */
  function restoreDescriptionAfterFailedDraft(bookKey, fallback) {
    const before = _descriptionBeforeDraft.get(bookKey);
    _descriptionBeforeDraft.delete(bookKey);
    const worthKeeping = typeof before === 'string' && before.trim() !== ''
      && before !== CONFIG.PLACEHOLDERS.description
      && before !== '[Description unavailable]'
      && before !== DRAFTING_PLACEHOLDER;
    const text = worthKeeping ? before : fallback;
    _draftOutcomes.set(bookKey, text);
    return putDraftOutcome(findTitle(bookKey), text);
  }

  /**
   * A state just applied (undo, redo, a file, the browser's draft) can hold
   * "Drafting..." for a title nothing is being drafted for any more: give it
   * the answer that came, or the empty prompt.
   */
  function settleDraftingText() {
    myBooklist.forEach(book => {
      if (isBeingDrafted(book.key)) return;
      putDraftOutcome(book, _draftOutcomes.get(book.key) || CONFIG.PLACEHOLDERS.description);
    });
  }

  function findTitle(bookKey) {
    return myBooklist.find(b => b.key === bookKey);
  }

  // ---------------------------------------------------------------------------
  // Drafting run: Quick Add's "Draft descriptions for these titles"
  // (docs/trifold/PLAN.md 10.1). One at a time; titles added with the box
  // ticked while one is going join it. Titles are held by key and looked up
  // when needed, so deleting, moving, undoing or loading another list needs
  // no word to the run: a title that is gone, or typed over, just stops
  // counting. Each title goes through getAiDescription like a press of its
  // Magic button.
  //   waiting   keys not asked for yet, in list order
  //   flying    keys asked for, by this run
  //   done / failed / left   keys, by how they came out (left: put back as
  //             they were); only those still in the list are counted
  //   stopped   Stop, or a refusal (then `refusal` is the drafter's sentence):
  //             nothing more is asked for, and what is on its way still lands
  // ---------------------------------------------------------------------------
  let _draftRun = null;

  /** Put titles in the run, showing "Drafting..." on each. Call before rendering them, then pumpDraftRun(). */
  function startDraftRun(books) {
    if (!books.length) return;
    if (!_draftRun) {
      _draftRun = { waiting: [], flying: new Set(), done: [], failed: [], left: [], stopped: false, refusal: '', saidHalf: false };
    }
    Object.assign(_draftRun, { stopped: false, refusal: '' });
    books.forEach(book => {
      stageDraftingPlaceholder(book);
      _draftRun.waiting.push(book.key);
    });
  }

  /** Ask for the next titles, show where the run is, and end it when nothing is left. */
  function pumpDraftRun() {
    if (!_draftRun) return;
    const run = _draftRun;
    while (run.waiting.length && _pendingDescriptions.size < CONFIG.DRAFT_RUN_AT_ONCE) {
      const key = run.waiting.shift();
      if (!saysDrafting(key)) continue;
      const book = findTitle(key);
      const author = readDraftAuthor(book);
      if (!author) { // its title or author was emptied while it waited
        restoreDescriptionAfterFailedDraft(key, CONFIG.PLACEHOLDERS.description);
        run.failed.push(key);
        showDraftOutcome(key);
        continue;
      }
      book.author = author;
      run.flying.add(key);
      getAiDescription(key, false, null, true);
    }

    const [done, failed, left] = [run.done, run.failed, run.left].map(keys => keys.filter(findTitle).length);
    const waiting = run.waiting.filter(saysDrafting).length;
    const flying = [...run.flying].filter(saysDrafting).length;
    if (!waiting && !flying) {
      _draftRun = null;
      showDraftRun('');
      const message = BookUtils.formatDraftRunResult({ done, failed, left, refusal: run.refusal });
      if (!message) return;
      showNotification(message, run.refusal || failed ? 'error' : left ? 'info' : 'success',
        true, CONFIG.NOTIFICATION_DURATION_LONG_MS);
      if (window.folio && done) window.folio.react('nod');
      return;
    }
    const settled = done + failed;
    const total = settled + waiting + flying;
    const text = BookUtils.formatDraftProgress({ settled, total, flying, stopped: run.stopped });
    showDraftRun(text, run.stopped);
    // Read out once on the way, not at every title.
    if (!run.saidHalf && total > 5 && settled >= total / 2) {
      run.saidHalf = true;
      sayDraftRun(text);
    }
  }

  /** Ask for no more: titles still waiting get their description back now. */
  function stopDraftRun(refusal = '') {
    const run = _draftRun;
    if (!run) return;
    const alreadyStopped = run.stopped;
    run.stopped = true;
    run.refusal = run.refusal || refusal;
    run.waiting.splice(0).forEach(key => {
      if (!restoreDescriptionAfterFailedDraft(key, CONFIG.PLACEHOLDERS.description)) return;
      run.left.push(key);
      showDraftOutcome(key);
    });
    debouncedSave();
    pumpDraftRun();
    if (_draftRun && !alreadyStopped) sayDraftRun('Stopped. ' + document.getElementById('draft-run-text').textContent + '.');
  }

  /**
   * A request has ended, whoever asked for it: count it if it was the run's,
   * and let the next one go.
   * @param {string} result - 'done', 'failed' or 'left'
   * @param {boolean} wentIn - false when the title is gone or was typed over
   * @param {string} [refusal] - the drafter's sentence, if it declined
   */
  function noteDraftEnd(bookKey, result, wentIn, refusal) {
    refreshDraftButton(bookKey);
    if (_draftRun && _draftRun.flying.delete(bookKey)) {
      if (wentIn) _draftRun[result].push(bookKey);
      if (refusal) {
        stopDraftRun(refusal);
        return;
      }
    }
    pumpDraftRun();
  }

  function showDraftOutcome(bookKey) {
    updateDescriptionInPlace(bookKey);
    refreshDraftButton(bookKey);
  }

  /** The line with Stop; '' puts it away. */
  function showDraftRun(text, stopped = false) {
    const box = document.getElementById('draft-run');
    const stop = document.getElementById('draft-run-stop');
    if (!box || !stop) return;
    const hadFocus = box.contains(document.activeElement);
    document.getElementById('draft-run-text').textContent = text;
    box.hidden = !text;
    stop.hidden = stopped;
    if (!hadFocus) return;
    // Hiding what is focused drops the keyboard's place in the page.
    if (text) {
      if (stopped) box.focus({ preventScroll: true });
    } else {
      const opener = document.getElementById('quickAddBtn');
      opener?.focus({ preventScroll: true });
      // Not focusable in another tab, or in a phone's Preview view (inert).
      if (document.activeElement !== opener) document.querySelector('.main-content')?.focus({ preventScroll: true });
    }
  }

  function sayDraftRun(text) {
    const region = document.getElementById('draft-run-status');
    if (region) region.textContent = text;
  }

  /** For what a run would spoil, or lose: true, with a notice, while one is going. */
  function refuseDuringDraftRun(whatToDo) {
    if (!_draftRun) return false;
    showNotification('Descriptions are still being drafted. ' + whatToDo
      + (_draftRun.stopped ? ' when the last ones are in.' : ' when they finish, or press Stop.'), 'info');
    return true;
  }

  /**
   * @param {boolean} [forRun] - asked by a drafting run, which speaks for
   *   all its titles at the end: no notification or Folio for this one
   */
  function getAiDescription(bookKey, isTest = false, sourceText = null, forRun = false) {
    const bookItem = myBooklist.find(b => b.key === bookKey);
    if (!bookItem && !isTest) {
      console.error("Description fetch failed: Could not find book with key:", bookKey);
      return;
    }

    const googleAppScriptUrl = DRAFTER_SCRIPT_URL;

    if (googleAppScriptUrl === "PASTE_YOUR_GOOGLE_APPS_SCRIPT_URL_HERE" || !googleAppScriptUrl) {
      const errorMsg = "Google Apps Script URL is not configured.";
      console.error(errorMsg);
      if (isTest) {
        showNotification(errorMsg, "error");
      } else if (bookItem) {
        bookItem.description = '[Description unavailable]';
        showNotification(`Could not draft description: ${errorMsg}`, 'error');
        updateDescriptionInPlace(bookKey);
        debouncedSave();
      }
      return;
    }

    // language: what to write in, read from the byline word on the
    // title's author line as it stands now ("Por ..." gives Spanish; no
    // known word gives English). Read here rather than in the click
    // handler so every path agrees: the wand, Shift+click, the phone
    // sheet's Draft button and auto-draft on add. In the Apps Script a
    // language other than English always wins; with English, pasted
    // source text is answered in its own language instead.
    const payload = isTest
      ? { title: "Test Title", author: "Test Author", language: CONFIG.DRAFTER_DEFAULT_LANGUAGE }
      : {
          title: bookItem.title,
          author: bookItem.author,
          language: BookUtils.getBylineLanguage(currentAuthorLine(bookItem)),
        };

    // When the user shift-clicked the magic button and pasted a
    // summary, include it so the Apps Script can skip the Tavily
    // search and use the pasted text as the source material.
    if (sourceText) {
      payload.sourceText = sourceText;
    }
    // Send DRAFTER_DEFAULTS (plus any easter-egg modal overrides) to
    // the Apps Script. The tool owns the knobs it defines here; the
    // script owns anything not sent (notably the char acceptance band
    // MIN_CHARS / MAX_CHARS / LENGTH_TOLERANCE, which lives only in
    // the Apps Script so it can be tuned there without a client push).
    // The word target is the shown format's, so the description comes back
    // in the length it needs. A later switch does not change it.
    const effectiveConfig = Object.assign(BookUtils.getDrafterConfig(getFormat()), _drafterOverrides || {});
    payload.configOverrides = effectiveConfig;
    
    _pendingDescriptions.add(bookKey);
    _draftOutcomes.delete(bookKey);

    // The Apps Script drafts only for a signed-in member of a gated
    // library, proven by this Firebase ID token. It travels in the body,
    // not a header: Apps Script web apps can't read request headers, and
    // a custom header would also force a CORS preflight it can't answer.
    getDrafterIdToken()
    .then(idToken => {
      if (!idToken) {
        const signedOut = new Error('Please sign in again to use the Magic button. If you are signed in, reload the page.');
        signedOut.drafterRefusal = 'signin';
        throw signedOut;
      }
      payload.idToken = idToken;
      return fetchWithTimeout(googleAppScriptUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
        mode: 'cors'
      }, CONFIG.DRAFTER_TIMEOUT_MS);
    })
    .then(response => {
      if (!response.ok) {
        throw new Error(`Network error: ${response.status} ${response.statusText}`);
      }
      return response.json();
    })
    .then(data => {
      // A refusal (signed out, not allowed, over a daily limit, busy) is
      // not a failed draft: say so and leave the title's text as it was.
      if (data && data.errorCode) {
        const refused = new Error(data.error || 'The description service declined this request.');
        refused.drafterRefusal = data.errorCode;
        throw refused;
      }
      _pendingDescriptions.delete(bookKey);
      if (data.description) {
        // Only now is the text from before "Drafting..." no longer needed;
        // an answer without a description is a failure, and the catch
        // below still needs it to put the old text back.
        _descriptionBeforeDraft.delete(bookKey);
        if (isTest) {
          const successMsg = `Test Success: ${data.description}`;
          console.log(successMsg);
          showNotification(successMsg, "success");
        } else {
          // Looked up again: an undo rebuilds every title.
          _draftOutcomes.set(bookKey, data.description);
          const wentIn = putDraftOutcome(findTitle(bookKey), data.description);
          if (wentIn) {
            updateDescriptionInPlace(bookKey);
            debouncedSave();
          }
          // Folio: description received, back to idle
          if (window.folio && !forRun) window.folio.setState('idle');
          noteDraftEnd(bookKey, 'done', wentIn);
        }
      } else {
        throw new Error(data.error || 'Unknown error from description service.');
      }
    })
    .catch(error => {
      _pendingDescriptions.delete(bookKey);
      if (error && error.drafterRefusal) {
        const wentIn = !!bookItem && restoreDescriptionAfterFailedDraft(bookKey, CONFIG.PLACEHOLDERS.description);
        if (wentIn) {
          updateDescriptionInPlace(bookKey);
          debouncedSave();
        }
        if (!forRun) {
          showNotification(error.message, 'error');
          if (window.folio) window.folio.setState('idle');
        }
        noteDraftEnd(bookKey, 'left', wentIn, error.message);
        return;
      }
      console.error('Full error object from getAiDescription:', error);
      const errorMessage = error.message || "An unknown error occurred.";
      
      if (isTest) {
        _descriptionBeforeDraft.delete(bookKey);
        const failMsg = `Test Failed: ${errorMessage}`;
        console.error(failMsg);
        showNotification(failMsg, "error");
      } else if (bookItem) {
        // A typed description survives a failed draft; only a title with
        // nothing worth keeping gets the "unavailable" marker.
        const wentIn = restoreDescriptionAfterFailedDraft(bookKey, '[Description unavailable]');
        if (wentIn) {
          updateDescriptionInPlace(bookKey);
          debouncedSave();
        }
        if (!forRun) {
          showNotification(`Could not draft description for "${bookItem.title}": ${errorMessage}`, 'error');
          // Folio: worried about fetch failure
          if (window.folio) window.folio.celebrate({
            reaction: 'wince', state: 'worried', event: 'fetch-failed',
            reactionDelay: 500, returnAfter: 5500,
          });
        }
        noteDraftEnd(bookKey, 'failed', wentIn);
      }
    });
  }
  
  // ---------------------------------------------------------------------------
  // Book Data Management
  // ---------------------------------------------------------------------------
  function initializeBooklist() {
    myBooklist = BookUtils.padBooklist([]);
    handleLayoutChange();
    renderBooklist();
  }
  
  // ---------------------------------------------------------------------------
  // Open Library API
  // ---------------------------------------------------------------------------
  async function fetchAllCoverIdsForWork(workKey) {
    const workId = workKey.split('/').pop();
    const editionsUrl = `https://openlibrary.org/works/${workId}/editions.json?limit=${CONFIG.OPEN_LIBRARY_EDITIONS_LIMIT}`;
    
    try {
      const response = await fetchWithTimeout(editionsUrl, { mode: 'cors' }, CONFIG.OPEN_LIBRARY_TIMEOUT_MS);
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      const data = await response.json();
      const coverIds = new Set();
      
      data.entries.forEach(edition => {
        if (edition.covers) {
          edition.covers.forEach(coverId => {
            if (coverId > 0) coverIds.add(coverId);
          });
        }
      });
      
      return Array.from(coverIds);
    } catch (error) {
      console.error("Error fetching edition covers:", error);
      return [];
    }
  }
  
  function getBooks(offset) {
    const resultsContainer = elements.resultsContainer;
    const perPage = CONFIG.SEARCH_RESULTS_PER_PAGE;
    const isNewSearch = typeof offset === 'undefined';
    const currentOffset = isNewSearch ? 0 : offset;

    resultsContainer.innerHTML = '<p>Searching...</p>';
    setLoading(elements.fetchButton, true, 'Searching...');

    let queryString;
    if (isNewSearch) {
      const queryParams = [];
      if (elements.keywordInput.value) queryParams.push(`q=${encodeURIComponent(elements.keywordInput.value)}`);
      if (elements.titleInput.value) queryParams.push(`title=${encodeURIComponent(elements.titleInput.value)}`);
      if (elements.authorInput.value) queryParams.push(`author=${encodeURIComponent(elements.authorInput.value)}`);
      if (elements.subjectInput.value) queryParams.push(`subject=${encodeURIComponent(elements.subjectInput.value)}`);
      if (elements.isbnInput.value) queryParams.push(`isbn=${encodeURIComponent(elements.isbnInput.value)}`);
      if (elements.publisherInput.value) queryParams.push(`publisher=${encodeURIComponent(elements.publisherInput.value)}`);
      if (elements.personInput.value) queryParams.push(`person=${encodeURIComponent(elements.personInput.value)}`);

      if (queryParams.length === 0) {
        resultsContainer.innerHTML = '<p class="error-message">Please enter at least one search term.</p>';
        setLoading(elements.fetchButton, false);
        return;
      }

      queryString = queryParams.join('&');
      searchPagination.lastQuery = queryString;
    } else {
      queryString = searchPagination.lastQuery;
    }

    const apiUrl = `${CONFIG.OPEN_LIBRARY_SEARCH_URL}?${queryString}&limit=${perPage}&offset=${currentOffset}`;

    // Folio: searching
    if (window.folio) window.folio.setState('searching', 'search-started');

    const seq = ++_searchSeq;
    const isStale = () => seq !== _searchSeq;

    fetchWithTimeout(apiUrl, {}, CONFIG.OPEN_LIBRARY_TIMEOUT_MS)
      .then(response => {
        if (!response.ok) {
          throw new Error(`Network response was not ok: ${response.statusText}`);
        }
        return response.json();
      })
      .then(data => {
        if (isStale()) return;
        resultsContainer.innerHTML = '';
        const books = Array.isArray(data?.docs) ? data.docs : [];
        const totalResults = data.numFound || 0;

        // Update pagination state
        searchPagination.currentOffset = currentOffset;
        searchPagination.totalResults = totalResults;

        if (books.length === 0) {
          resultsContainer.innerHTML = '<p>No results found.</p>';
          // Folio: worried about empty results
          if (window.folio) window.folio.celebrate({
            state: 'worried', event: 'search-empty', returnAfter: 5000,
          });
          return;
        }

        // Folio: results found, back to idle
        if (window.folio) window.folio.setState('idle');

        books.forEach(book => {
          const bookCard = createSearchResultCard(book);
          resultsContainer.appendChild(bookCard);
        });

        // Add pagination controls
        const paginationEl = renderSearchPagination(currentOffset, totalResults, perPage);
        resultsContainer.appendChild(paginationEl);
      })
      .catch(error => {
        if (isStale()) return;
        console.error('There was a problem:', error);
        resultsContainer.innerHTML = error?.name === 'TimeoutError'
          ? '<p class="error-message">The search server took too long to answer. Please try again in a moment.</p>'
          : '<p class="error-message">Sorry, could not connect to the search server. Please check your network connection and try again.</p>';
        // Folio: the connection dropping out from under him is a jolt:
        // tail straight up and bristled, then worried.
        if (window.folio) window.folio.celebrate({
          reaction: 'startle', state: 'worried', event: 'network-error',
          reactionDelay: 500, returnAfter: 5500,
        });
      })
      .finally(() => {
        if (!isStale()) setLoading(elements.fetchButton, false);
      });
  }
  
  function renderSearchPagination(offset, totalResults, perPage) {
    const container = document.createElement('div');
    container.className = 'search-pagination';

    const currentPage = Math.floor(offset / perPage) + 1;
    const totalPages = Math.ceil(totalResults / perPage);

    const firstButton = document.createElement('button');
    firstButton.className = 'pagination-button';
    firstButton.innerHTML = '<i class="fa-solid fa-angles-left"></i>';
    firstButton.disabled = currentPage <= 1;
    firstButton.setAttribute('aria-label', 'First page');
    firstButton.addEventListener('click', () => {
      getBooks(0);
      elements.resultsContainer.scrollTop = 0;
    });

    const prevButton = document.createElement('button');
    prevButton.className = 'pagination-button';
    prevButton.innerHTML = '<i class="fa-solid fa-angle-left"></i>';
    prevButton.disabled = currentPage <= 1;
    prevButton.setAttribute('aria-label', 'Previous page');
    prevButton.addEventListener('click', () => {
      getBooks(offset - perPage);
      elements.resultsContainer.scrollTop = 0;
    });

    const pageInfo = document.createElement('span');
    pageInfo.className = 'pagination-info';
    pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
    pageInfo.setAttribute('aria-live', 'polite');

    const nextButton = document.createElement('button');
    nextButton.className = 'pagination-button';
    nextButton.innerHTML = '<i class="fa-solid fa-angle-right"></i>';
    nextButton.disabled = currentPage >= totalPages;
    nextButton.setAttribute('aria-label', 'Next page');
    nextButton.addEventListener('click', () => {
      getBooks(offset + perPage);
      elements.resultsContainer.scrollTop = 0;
    });

    const lastButton = document.createElement('button');
    lastButton.className = 'pagination-button';
    lastButton.innerHTML = '<i class="fa-solid fa-angles-right"></i>';
    lastButton.disabled = currentPage >= totalPages;
    lastButton.setAttribute('aria-label', 'Last page');
    lastButton.addEventListener('click', () => {
      getBooks((totalPages - 1) * perPage);
      elements.resultsContainer.scrollTop = 0;
    });

    container.appendChild(firstButton);
    container.appendChild(prevButton);
    container.appendChild(pageInfo);
    container.appendChild(nextButton);
    container.appendChild(lastButton);

    return container;
  }

  function createSearchResultCard(book) {
    const initialCoverId = book.cover_i || 'placehold';
    
    const bookElement = document.createElement('div');
    bookElement.className = 'book-card';
    bookElement.dataset.key = book.key;
    
    // Cover carousel
    const coverCarousel = document.createElement('div');
    coverCarousel.className = 'cover-carousel';
    
    const coverElement = document.createElement('img');
    coverElement.src = BookUtils.getCoverUrl(initialCoverId, 'L');
    coverElement.alt = `Cover for ${book.title}`;
    coverElement.onerror = function() {
      this.onerror = null;
      this.src = BookUtils.getCoverUrl(initialCoverId, 'M');
    };
    coverCarousel.appendChild(coverElement);

    // Title
    const titleElement = document.createElement('p');
    titleElement.className = 'book-title';
    titleElement.textContent = book.title;
    
    // Author
    const authorElement = document.createElement('p');
    authorElement.className = 'book-author';
    const authorName = book.author_name ? book.author_name[0] : 'Unknown Author';
    authorElement.textContent = authorName;
    authorElement.title = authorName; // Tooltip for full name on hover
    
    // Actions group
    const actionsGroup = document.createElement('div');
    actionsGroup.className = 'card-actions-group';
    
    // Carousel controls
    const { carouselControls, state: carouselState } = createCarouselControls(
      coverElement, 
      initialCoverId, 
      book.key
    );
    
    // Add button
    const addButton = document.createElement('button');
    addButton.className = 'add-to-list-button';
    addButton.dataset.bookKey = book.key;
    addButton.setAttribute('aria-label', `Add "${book.title}" to booklist`);
    
    const isAlreadyAdded = getFormatBooks().some(item => BookUtils.keyMatchesWork(item.key, book.key));
    if (isAlreadyAdded) {
      addButton.innerHTML = '&#10003;';
      addButton.classList.add('added');
      addButton.setAttribute('aria-label', `Remove "${book.title}" from booklist`);
    } else {
      addButton.textContent = 'Add to List';
    }
    
    addButton.addEventListener('click', () => {
      handleAddToList(book, addButton, carouselState);
    });
    
    // Assemble
    bookElement.appendChild(coverCarousel);
    bookElement.appendChild(titleElement);
    bookElement.appendChild(authorElement);
    actionsGroup.appendChild(carouselControls);
    actionsGroup.appendChild(addButton);
    bookElement.appendChild(actionsGroup);
    
    return bookElement;
  }
  
  /**
   * Creates carousel controls for browsing book cover editions.
   * Unified version — used by both main search cards and extra cover modal cards.
   * @param {HTMLElement} coverElement - The <img> to update
   * @param {string} initialCoverId - First cover ID (or 'placehold')
   * @param {string} bookKey - Open Library work key for fetching editions
   * @param {Object} [options] - Optional overrides
   * @param {boolean} [options.ariaLive=true] - Add aria-live to counter
   * @param {boolean} [options.stopPropagation=false] - Stop click event propagation
   */
  function createCarouselControls(coverElement, initialCoverId, bookKey, options) {
    const opts = options || {};
    const ariaLive = opts.ariaLive !== false;
    const stopPropagation = opts.stopPropagation || false;

    const carouselControls = document.createElement('div');
    carouselControls.className = 'carousel-controls';

    const coverCounter = document.createElement('span');
    coverCounter.className = 'cover-counter';
    coverCounter.textContent = '1 of 1';
    if (ariaLive) {
      coverCounter.setAttribute('aria-live', 'polite');
    }

    const buttonsContainer = document.createElement('div');
    buttonsContainer.className = 'carousel-buttons-container';

    const prevButton = document.createElement('button');
    prevButton.className = 'carousel-button';
    prevButton.textContent = '◀';
    prevButton.setAttribute('aria-label', 'Previous cover');
    prevButton.disabled = true;

    const nextButton = document.createElement('button');
    nextButton.className = 'carousel-button';
    nextButton.textContent = '▶';
    nextButton.setAttribute('aria-label', 'Next cover');
    nextButton.disabled = true;

    buttonsContainer.appendChild(prevButton);
    buttonsContainer.appendChild(nextButton);
    carouselControls.appendChild(coverCounter);
    carouselControls.appendChild(buttonsContainer);

    // Carousel state
    const state = {
      allCoverIds: [initialCoverId],
      currentCoverIndex: 0,
      coversLoaded: false
    };

    const updateCarousel = () => {
      const currentId = state.allCoverIds[state.currentCoverIndex];
      coverElement.src = BookUtils.getCoverUrl(currentId, 'L');
      coverElement.onerror = function() {
        this.onerror = null;
        this.src = BookUtils.getCoverUrl(currentId, 'M');
      };
      coverCounter.textContent = `${state.currentCoverIndex + 1} of ${state.allCoverIds.length}`;
      prevButton.disabled = state.currentCoverIndex === 0;
      nextButton.disabled = state.currentCoverIndex === state.allCoverIds.length - 1;
    };

    const loadAllCovers = async () => {
      if (state.coversLoaded || !bookKey) return;

      const fetchedCovers = await fetchAllCoverIdsForWork(bookKey);

      const finalCovers = [];
      if (initialCoverId !== 'placehold') {
        finalCovers.push(initialCoverId);
      }
      fetchedCovers.forEach(id => finalCovers.push(id));

      state.allCoverIds = [...new Set(finalCovers)];
      if (state.allCoverIds.length === 0) {
        state.allCoverIds.push('placehold');
      }

      state.coversLoaded = true;
      updateCarousel();
    };

    prevButton.addEventListener('click', async (e) => {
      if (stopPropagation) e.stopPropagation();
      if (!state.coversLoaded) await loadAllCovers();
      if (state.currentCoverIndex > 0) {
        state.currentCoverIndex--;
        updateCarousel();
      }
    });

    nextButton.addEventListener('click', async (e) => {
      if (stopPropagation) e.stopPropagation();
      if (!state.coversLoaded) await loadAllCovers();
      if (state.currentCoverIndex < state.allCoverIds.length - 1) {
        state.currentCoverIndex++;
        updateCarousel();
      }
    });

    // Pre-load covers
    if (bookKey) {
      loadAllCovers();
    }

    return { carouselControls, state };
  }
  
  function handleAddToList(book, addButton, carouselState) {
    // Only the format's slots count: a title the format hides (16-20 on
    // the bifold) does not make this result read as already added.
    // A copy saved under `<key>#<uuid>` (hidden twin, below) counts too.
    const isAdded = getFormatBooks().some(item => BookUtils.keyMatchesWork(item.key, book.key));
    const firstBlankIndex = myBooklist.findIndex((item, index) => item.isBlank && index < MAX_BOOKS);
    
    if (!isAdded) {
      if (firstBlankIndex !== -1) {
        // Only auto-star if under 12 starred books
        const currentStarredCount = BookUtils.getStarredBooks(getFormatBooks()).length;
        // Keys stay unique across the whole list (drag reorder and the
        // description drafter find a title by key): if a hidden slot
        // already holds this work, the new copy gets its own key.
        const hiddenTwin = myBooklist.some(item => item.key === book.key);
        
        const newBook = {
          key: hiddenTwin ? `${book.key}#${crypto.randomUUID()}` : book.key,
          isBlank: false,
          title: book.title,
          author: book.author_name ? book.author_name.join(', ') : 'Unknown Author',
          callNumber: CONFIG.PLACEHOLDERS.callNumber,
          authorDisplay: null, // Will be constructed on first render
          // When auto-drafting is enabled (branded instance with the
          // toggle on) we stage a "Drafting..." placeholder because the
          // auto-fetcher below is about to replace it. Otherwise — public
          // tool, or branded instance with the toggle off — the description
          // stays at the standard blank placeholder and the user writes
          // their own (or reaches for the wand button on demand).
          description: shouldAutoFetchDescription()
            ? DRAFTING_PLACEHOLDER
            : CONFIG.PLACEHOLDERS.description,
          cover_ids: carouselState.allCoverIds,
          currentCoverIndex: carouselState.currentCoverIndex,
          includeInCollage: currentStarredCount < getAutoStarLimit()
        };
        pushUndo('add-book');
        myBooklist[firstBlankIndex] = newBook;
        addButton.innerHTML = '&#10003;';
        addButton.classList.add('added');
        addButton.setAttribute('aria-label', `Remove "${book.title}" from booklist`);

        // Folio: excited about the new book
        if (window.folio) window.folio.celebrate({
          reaction: 'nod', state: 'excited', event: 'book-added',
        });

        renderBooklist();
        debouncedSave();
        // Auto-draft a description on book-add when (a) we're on a
        // branded library instance AND (b) the Search-tab toggle is
        // on. The public tool never hits this path; branded users who
        // prefer to write their own descriptions flip the toggle off.
        // The magic wand button on each book remains available either
        // way — it's an explicit per-book opt-in.
        if (shouldAutoFetchDescription()) {
          getAiDescription(newBook.key);
        }
        
        celebrateIfSlotsFull();
        
        // Auto-generate if this book has a cover, is starred, and completes the required count
        const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
        if (frontCoverImg?.dataset.isAutoGenerated === 'true' && newBook.includeInCollage && carouselState.allCoverIds.length > 0) {
          if (newCoverFillsCollage()) generateCoverCollage();
        }
      } else {
        showNotification(noEmptySlotsMessage(`All ${MAX_BOOKS} title slots are full. Please delete one before adding another.`));
      }
    } else {
      const indexToRemove = getFormatBooks().findIndex(item => BookUtils.keyMatchesWork(item.key, book.key));
      if (indexToRemove !== -1) {
        pushUndo('remove-book');
        blankOutTitle(indexToRemove);
      }
      // The tri-fold can show two copies of a work (one added while its
      // twin sat hidden on the bifold); the button stays a checkmark
      // until the last one goes.
      const stillAdded = getFormatBooks().some(item => BookUtils.keyMatchesWork(item.key, book.key));
      if (!stillAdded) {
        addButton.textContent = 'Add to List';
        addButton.classList.remove('added');
        addButton.setAttribute('aria-label', `Add "${book.title}" to booklist`);
      }
    }
  }
  
  // ---------------------------------------------------------------------------
  // Layout Management
  // ---------------------------------------------------------------------------
  
  /**
   * Shows or hides layout-specific settings based on currently selected layout
   * Also handles masonry-specific stretch toggle behavior
   */
  function updateTiltedSettingsVisibility() {
    const selectedLayout = elements.collageLayoutSelector?.querySelector('.layout-option.selected')?.dataset.layout || 'classic';
    
    // Show/hide layout-specific settings panels
    if (elements.tiltedSettings) {
      elements.tiltedSettings.style.display = selectedLayout === 'tilted' ? 'block' : 'none';
    }
    if (elements.classicSettings) {
      elements.classicSettings.style.display = selectedLayout === 'classic' ? 'block' : 'none';
    }
    if (elements.honeycombSettings) {
      elements.honeycombSettings.style.display = selectedLayout === 'honeycomb' ? 'block' : 'none';
    }
    if (elements.jigsawSettings) {
      elements.jigsawSettings.style.display = selectedLayout === 'jigsaw' ? 'block' : 'none';
    }
    const recutSettings = document.getElementById('jigsaw-recut-settings');
    if (recutSettings) recutSettings.hidden = elements.jigsawLinesToggle?.checked === false;
    
    // Layouts that always keep each cover's proportions: disable the stretch
    // toggle and say why. (The hint element keeps its masonry-era id.)
    const stretchToggle = elements.stretchCoversToggle;
    const masonryHint = document.getElementById('masonry-stretch-hint');
    const naturalProportionHints = {
      masonry: 'Masonry uses actual cover proportions',
      honeycomb: 'Honeycomb shows every cover whole, in its own proportions',
      jigsaw: 'Jigsaw uses actual cover proportions',
    };
    
    if (naturalProportionHints[selectedLayout]) {
      if (stretchToggle) {
        stretchToggle.disabled = true;
        stretchToggle.parentElement?.classList.add('disabled');
      }
      if (masonryHint) {
        masonryHint.textContent = naturalProportionHints[selectedLayout];
        masonryHint.style.display = 'block';
      }
    } else {
      // Re-enable stretch toggle for other layouts
      if (stretchToggle) {
        stretchToggle.disabled = false;
        stretchToggle.parentElement?.classList.remove('disabled');
      }
      if (masonryHint) {
        masonryHint.style.display = 'none';
      }
    }
    
    // Disable outer margin for layouts that set their own title bar margins
    const outerMarginInput = document.getElementById('cover-title-outer-margin');
    const outerMarginLabel = outerMarginInput?.previousElementSibling;
    // Jigsaw's bar padding is set by its tabs, so the margin has nothing to do there.
    const layoutsWithFixedMargin = ['masonry', 'tilted', 'staggered', 'jigsaw'];
    
    if (outerMarginInput) {
      if (layoutsWithFixedMargin.includes(selectedLayout)) {
        outerMarginInput.disabled = true;
        outerMarginInput.style.opacity = '0.5';
        if (outerMarginLabel) outerMarginLabel.style.opacity = '0.5';
      } else {
        outerMarginInput.disabled = false;
        outerMarginInput.style.opacity = '1';
        if (outerMarginLabel) outerMarginLabel.style.opacity = '1';
      }
    }
    
    // Force scroll recalculation for the Front Cover tab panel
    forceTabScrollRecalc('tab-front-cover');
  }
  
  function handleLayoutChange() {
    updateMaxBooks();
    updateBackCoverVisibility();
    debouncedSave();
  }

  /** The back-panel elements (QR block, logo) the toggles show: 0, 1 or 2. */
  function getBackElementCount() {
    return BookUtils.countBackElements(
      !!elements.toggleQrCode?.checked, !!elements.toggleBranding?.checked);
  }

  /**
   * The title limit from the format and the QR / logo toggles
   * (CONFIG.FORMATS[f].maxBooks: bifold 15 / 14 / 13, tri-fold 20 / 19 / 18).
   */
  function updateMaxBooks() {
    MAX_BOOKS = BookUtils.getMaxBooks(getFormat(), getBackElementCount());
  }

  /**
   * What an add says when the format has no empty slot: `fallback`, or,
   * where the tri-fold is available and filled titles are hidden, that
   * they are and how to see them (BookUtils.formatNoEmptySlots).
   */
  function noEmptySlotsMessage(fallback) {
    if (!_trifoldAvailable) return fallback;
    const hidden = BookUtils.countHiddenTitles(myBooklist, MAX_BOOKS);
    const other = getFormat() === 'trifold' ? null : 'trifold';
    const seen = other
      ? hidden - BookUtils.countHiddenTitles(myBooklist, BookUtils.getMaxBooks(other, getBackElementCount()))
      : 0;
    return BookUtils.formatNoEmptySlots({ hidden, seen, other }) || fallback;
  }

  /**
   * Whether title blocks in this panel carry their controls on the right:
   * the format's last panel on a page (the inside right in both formats),
   * so the controls hang off the sheet's edge (BookUtils.isControlsRightPanel).
   */
  function controlsGoRight(panel) {
    return !!panel && BookUtils.isControlsRightPanel(getFormat(), panel.id);
  }

  /** The current format's title panels in list order, as elements. */
  function getTitlePanelElements() {
    return BookUtils.getTitlePanels(getFormat())
      .map(p => document.getElementById(p.id))
      .filter(Boolean);
  }

  function updateBackCoverVisibility() {
    const showQr = elements.toggleQrCode.checked;
    const showBranding = elements.toggleBranding.checked;
    
    elements.qrCodeArea.style.display = showQr ? 'flex' : 'none';
    elements.brandingUploader.style.display = showBranding ? 'flex' : 'none';
    
    // Each shown QR block or logo takes one title's place on the back
    // (bifold 5 / 4 / 3 titles, tri-fold 4 / 3 / 2).
    const backTitleSlots = BookUtils.getBackTitleSlots(getFormat(), getBackElementCount());
    const backCoverBooks = elements.backCoverPanel.querySelectorAll('.list-item');
    backCoverBooks.forEach((item, index) => {
      if (index < backTitleSlots) {
        // '' rather than 'flex': the block's own rules decide (flex, or
        // flow-root when its description wraps under the cover box).
        item.style.display = '';
      } else {
        item.style.display = 'none';
      }
    });

    // When both QR and branding are off, all slots are books;
    // add padding so descenders on the last entry aren't clipped
    elements.backCoverPanel.classList.toggle('all-books', !showQr && !showBranding);
  }
  
  // ---------------------------------------------------------------------------
  // Booklist Rendering
  // ---------------------------------------------------------------------------
  function renderBooklist() {
    // Preserve scroll position — removing and re-inserting list items in the
    // back-cover panel (which keeps QR/branding elements) can trigger the
    // browser's scroll-anchoring and snap .main-content to a new offset.
    const scrollContainer = document.querySelector('.main-content');
    const prevScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;

    // Empty every format's title panels (a switch leaves the other
    // format's blocks behind otherwise). The back keeps its QR and logo.
    ALL_TITLE_PANEL_IDS.forEach(id => {
      const panel = document.getElementById(id);
      if (!panel) return;
      if (panel === elements.backCoverPanel) {
        panel.querySelectorAll('.list-item, .slot-outline').forEach(item => item.remove());
      } else {
        panel.innerHTML = '';
      }
    });
    
    // Placement comes from CONFIG.FORMATS (BookUtils.getTitlePanels):
    // the bifold's 5 per panel, the tri-fold's 4, in each format's
    // title order. Only the format's slots get a block; the rest of the
    // list (16-20 on the bifold) stays in myBooklist, unrendered and
    // untouched.
    const titlePanels = BookUtils.getTitlePanels(getFormat());
    getFormatBooks().forEach((bookItem, index) => {
      const place = titlePanels.find(p => index >= p.start && index < p.start + p.slots)
        || titlePanels[titlePanels.length - 1];
      const targetPanel = document.getElementById(place.id);
      if (!targetPanel) return;
      // Back titles sit above the QR block and logo.
      const insertBeforeElement = place.back ? elements.qrCodeArea : null;
      
      const listItem = createListItem(bookItem, index, targetPanel);
      
      if (insertBeforeElement) {
        targetPanel.insertBefore(listItem, insertBeforeElement);
      } else {
        targetPanel.appendChild(listItem);
      }
    });
    
    applyStyles();
    applyBlockCoverStyle();
    updateBackCoverVisibility();
    updateTitleCaseButtonsState();
    updateBylineButtonsState();
    updateMobileViewCount();
    // The fit warning watches the new blocks (no-op where the tri-fold
    // is unavailable).
    observePanelFit();

    // Restore scroll position after DOM rebuild
    if (scrollContainer) scrollContainer.scrollTop = prevScrollTop;

    // Trigger autosave after each render
    debouncedSave();
  }
  
  // exportPdf leaves out the blocks marked data-is-blank, so the mark has to
  // follow what the slot holds now, not what it held at the last render:
  // a title typed into an empty slot used to be missing from the PDF.
  function syncEmptySlotFlag(listItem, bookItem) {
    if (!listItem) return;
    const empty = String(BookUtils.isEmptySlot(bookItem));
    if (listItem.dataset.isBlank === empty) return;
    listItem.dataset.isBlank = empty;
    scheduleFitCheck(); // empty blocks do not print, so they do not count
  }

  function createListItem(bookItem, index, targetPanel) {
    const listItem = document.createElement('div');
    listItem.className = 'list-item';
    listItem.dataset.id = bookItem.key;
    syncEmptySlotFlag(listItem, bookItem);
    listItem.setAttribute('role', 'listitem');
    // The description flows under the cover box (styles.css,
    // .list-item.wraps-description); applyDescriptionWrap toggles it live.
    if (isDescriptionWrapOn()) listItem.classList.add('wraps-description');
    
    // Controls
    const controlsDiv = createListItemControls(bookItem, index, targetPanel);
    
    // Cover uploader
    const coverUploader = createCoverUploader(bookItem);
    
    // Details
    const detailsDiv = createListItemDetails(bookItem);
    
    listItem.appendChild(controlsDiv);
    listItem.appendChild(coverUploader);
    listItem.appendChild(detailsDiv);
    
    return listItem;
  }
  
  /**
   * Whether a title is starred for the cover collage and whether the collage
   * is already full. Recomputed on every call: the star button in the
   * preview and the phone edit sheet both read it, and a stale answer would
   * let one of them star past the limit.
   */
  function getStarLimitState(bookItem) {
    const starredCount = BookUtils.getStarredBooks(getFormatBooks()).length;
    const currentCoverCount = getCollageCoverCount();
    const isExtended = BookUtils.countUsesExtraCovers(currentCoverCount);
    const maxCovers = currentCoverCount;
    const totalCollageCovers = starredCount + (isExtended ? extraCollageCovers.length : 0);
    return {
      isStarred: !!bookItem.includeInCollage,
      atLimit: totalCollageCovers >= maxCovers,
      maxCovers,
    };
  }

  /**
   * Star or unstar a title for the cover collage. Shared by the preview's
   * star button and the phone edit sheet so both take one path: the limit
   * check, one undo step, the extras grid refresh, Folio's collage-ready
   * milestone and the auto-generated cover's regeneration.
   * @returns {boolean} whether anything changed
   */
  function toggleBookStar(bookItem) {
    const { isStarred, atLimit } = getStarLimitState(bookItem);
    if (!isStarred && atLimit) return false; // Can't add more if at limit

    // Folio milestone: detect the star that crosses the collage
    // threshold (checked before/after the toggle below).
    const hadEnoughCovers = BookUtils.hasEnoughCoversForCollage(
      getFormatBooks(), extraCollageCovers, getCollageCoverCount()
    );

    pushUndo('toggle-star');
    bookItem.includeInCollage = !bookItem.includeInCollage;
    debouncedSave();
    renderBooklist(); // Re-render to update all star states
    // Refresh the extra covers grid so "from list" slots (13-15) stay in
    // sync with the starred state. Without this, unstarring book 13 in
    // the preview leaves its cover lingering in the extras grid until
    // some other render is triggered. Guarded so 12-count mode stays
    // a no-op (the extras grid is hidden anyway).
    if (BookUtils.countUsesExtraCovers(getCollageCoverCount())) {
      renderExtraCoversGrid();
    }
    updateExtraCoversCount(); // Update the extra covers section count

    // Folio: celebrate the star that unlocks the collage; plain nod
    // for every other toggle.
    const hasEnoughCovers = BookUtils.hasEnoughCoversForCollage(
      getFormatBooks(), extraCollageCovers, getCollageCoverCount()
    );
    if (window.folio) {
      if (!hadEnoughCovers && hasEnoughCovers) {
        window.folio.celebrate({
          reaction: 'perk', state: 'excited', event: 'collage-ready',
        });
      } else {
        window.folio.react('nod');
      }
    }

    // Auto-regenerate if there's already an auto-generated image and we have enough covers
    const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
    if (frontCoverImg?.dataset.isAutoGenerated === 'true') {
      if (BookUtils.hasEnoughCoversForCollage(getFormatBooks(), extraCollageCovers, getCollageCoverCount())) {
        generateCoverCollage();
      }
    }
    return true;
  }

  function createListItemControls(bookItem, index, targetPanel) {
    const controlsDiv = document.createElement('div');
    controlsDiv.className = 'list-item-controls';
    
    if (controlsGoRight(targetPanel)) {
      controlsDiv.classList.add('controls-right');
    }
    
    // Drag handle
    const dragHandle = document.createElement('div');
    dragHandle.className = 'drag-handle';
    dragHandle.innerHTML = '&#9776;';
    dragHandle.setAttribute('role', 'button');
    dragHandle.setAttribute('aria-label', `Reorder title ${index + 1}. Use arrow keys to move.`);
    dragHandle.setAttribute('tabindex', '0');
    dragHandle.title = 'Drag to reorder (or use arrow keys)';
    dragHandle.addEventListener('keydown', (e) => {
      let to;
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') to = index - 1;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') to = index + 1;
      else return;
      e.preventDefault();
      if (to < 0 || to >= MAX_BOOKS) {
        announceReorder(to < 0 ? 'Already at the top.' : 'Already at the bottom.');
        return;
      }
      handleBookReorder(index, to);
      // renderBooklist rebuilt every block, so focus fell back to the
      // page and the next arrow press went nowhere. Follow the title.
      const movedHandle = getListItemsInOrder()[to]?.querySelector('.drag-handle');
      if (movedHandle) movedHandle.focus();
      announceReorder(`Moved to position ${to + 1} of ${MAX_BOOKS}.`);
    });
    
    // Star toggle (include in collage)
    const starButton = document.createElement('button');
    starButton.className = 'star-button';
    
    const { isStarred, atLimit, maxCovers } = getStarLimitState(bookItem);

    if (isStarred) {
      starButton.classList.add('active');
    } else if (atLimit) {
      starButton.classList.add('disabled');
      starButton.disabled = true;
    }

    starButton.innerHTML = '<i class="fa-solid fa-star"></i>';
    starButton.title = isStarred ? 'Remove from collage' : (atLimit ? `${maxCovers} covers already selected` : 'Include in collage');
    starButton.setAttribute('aria-label', 'Toggle inclusion in cover collage');
    starButton.setAttribute('aria-pressed', isStarred ? 'true' : 'false');
    starButton.onclick = () => toggleBookStar(bookItem);
    
    // Magic button (fetch description). Only rendered when the AI
    // drafter is available (branded instance with autodrafter enabled).
    // On the public tool or instances with the drafter disabled, the
    // button simply doesn't appear — no notification, no hint that
    // the feature exists.
    let magicButton = null;
    const drafterAvailable = isDrafterAvailable();
    if (drafterAvailable) {
      magicButton = document.createElement('button');
      magicButton.className = 'magic-button';
      magicButton.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i>';
      magicButton.title = MAGIC_BUTTON_TITLE;
      magicButton.setAttribute('aria-label', 'Draft description for this title');
      if (isBeingDrafted(bookItem.key)) {
        magicButton.disabled = true;
        magicButton.classList.add('disabled');
        magicButton.title = 'Drafting in progress\u2026';
      }
      magicButton.onclick = (e) => handleMagicButtonClick(bookItem, e);
    }
    
    // Item number (editable input for reordering)
    const itemNumber = document.createElement('input');
    itemNumber.type = 'number';
    itemNumber.className = 'item-number';
    itemNumber.value = index + 1;
    itemNumber.min = 1;
    itemNumber.max = MAX_BOOKS;
    itemNumber.title = `Book #${index + 1} - Edit to move`;
    itemNumber.setAttribute('aria-label', `Position ${index + 1}, edit to reorder`);
    
    // Commit a typed position. Enter commits and keeps the keyboard with
    // the title; a commit by Tab or a click elsewhere lets focus go where
    // it was headed and only steps in if the re-render left it nowhere.
    let committed = false;
    const commitPosition = (fromEnter) => {
      if (committed) return;
      const newPos = parseInt(itemNumber.value, 10);
      const oldPos = index + 1;

      if (isNaN(newPos) || newPos === oldPos) {
        itemNumber.value = oldPos;
        return;
      }
      if (newPos < 1 || newPos > MAX_BOOKS) {
        itemNumber.value = oldPos;
        if (fromEnter) {
          itemNumber.select();
          announceReorder(`Choose a position from 1 to ${MAX_BOOKS}.`);
        }
        return;
      }

      committed = true;
      handleBookReorder(index, newPos - 1);
      announceReorder(`Moved to position ${newPos} of ${MAX_BOOKS}.`);
      const focusMovedNumber = () => {
        const movedNumber = getListItemsInOrder()[newPos - 1]?.querySelector('.item-number');
        if (movedNumber) movedNumber.focus();
      };
      if (fromEnter) {
        focusMovedNumber();
      } else {
        // A click or Tab lands its focus after this change event, so wait
        // for it before deciding whether focus was lost.
        setTimeout(() => {
          const active = document.activeElement;
          if (!active || active === document.body || !active.isConnected) focusMovedNumber();
        }, 0);
      }
    };
    itemNumber.addEventListener('change', () => commitPosition(false));
    
    // Select all text on focus for easy editing
    itemNumber.addEventListener('focus', () => {
      itemNumber.select();
    });
    
    // Prevent invalid characters
    itemNumber.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitPosition(true);
      }
    });
    
    // Delete button
    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-button';
    deleteButton.innerHTML = '&times;';
    deleteButton.title = 'Remove from list';
    deleteButton.setAttribute('aria-label', `Remove title ${index + 1} from list`);
    deleteButton.onclick = () => handleDeleteBook(bookItem, index);
    
    controlsDiv.appendChild(dragHandle);
    if (magicButton) controlsDiv.appendChild(magicButton);
    controlsDiv.appendChild(starButton);
    controlsDiv.appendChild(itemNumber);
    controlsDiv.appendChild(deleteButton);
    
    return controlsDiv;
  }
  
  const MAGIC_BUTTON_TITLE = 'Draft description. Shift+click to paste your own summary for the drafter to condense.';

  /**
   * A title's draft has ended: free the button a render during it drew
   * disabled, and bring an open phone sheet up to date.
   */
  function refreshDraftButton(bookKey) {
    const button = document.querySelector('.list-item[data-id="' + CSS.escape(bookKey) + '"] .magic-button');
    if (button && !isBeingDrafted(bookKey)) {
      button.disabled = false;
      button.classList.remove('disabled');
      button.title = MAGIC_BUTTON_TITLE;
    }
    if (!_bookBeingEdited || _bookBeingEdited.key !== bookKey) return;
    const field = document.getElementById('book-edit-description');
    if (field && field.value === _bookEditOriginals.description) {
      field.value = _bookEditOriginals.description = _bookEditPrefill(_bookBeingEdited).description;
    }
    updateBookEditActions();
  }

  /**
   * Updates a book's description field in the DOM without re-rendering the
   * entire booklist.  This avoids the white flash caused by tearing down and
   * recreating every cover image element.
   * @param {string} bookKey - The key of the book whose description changed.
   * @returns {boolean} true if the in-place update succeeded.
   */
  function updateDescriptionInPlace(bookKey) {
    const bookItem = myBooklist.find(b => b.key === bookKey);
    if (!bookItem) return false;

    const listItem = document.querySelector('.list-item[data-id="' + CSS.escape(bookKey) + '"]');
    if (!listItem) return false;

    const descField = listItem.querySelector('.description-field');
    if (!descField) return false;

    descField.innerText = bookItem.description;

    const isLoadingOrError = bookItem.description.includes('Drafting') ||
                             bookItem.description.includes('Description unavailable') ||
                             bookItem.description.startsWith('error:');

    if (isLoadingOrError) {
      descField.style.color = CONFIG.PLACEHOLDER_COLOR;
    } else if (bookItem.description === CONFIG.PLACEHOLDERS.description) {
      // The prompt again: as setupPlaceholderField shows it, which is
      // cleared while the field has the caret.
      const editing = document.activeElement === descField;
      if (editing) descField.innerText = '';
      descField.style.color = editing ? '' : CONFIG.PLACEHOLDER_COLOR;
    } else {
      // Clear inline color override so CSS variable from applyStyles() takes effect
      descField.style.color = '';
    }

    return true;
  }

  function handleMagicButtonClick(bookItem, e) {
    // The magic button is only rendered when the drafter is available
    // (branded instance + autodrafter enabled), so these guards are
    // defensive — they shouldn't fire in normal use.
    if (!isDrafterAvailable()) {
      return;
    }
    if (isBeingDrafted(bookItem.key)) {
      showNotification('A description is already being drafted for this title.', 'info');
      return;
    }
    pushUndo('ai-description');
    const currentAuthor = readDraftAuthor(bookItem);
    if (!currentAuthor) {
      showNotification('Please enter a Title and Author first.', 'error');
      return;
    }

    // Update bookItem.author with parsed value for getAiDescription
    bookItem.author = currentAuthor;

    // Shift+click (or Cmd+click on Mac): open a modal to paste a
    // summary for the drafter to condense, instead of searching.
    // When requireSourceText is set, every click opens the modal.
    if ((e && e.shiftKey) ||
        (window.LIBRARY_CONFIG && window.LIBRARY_CONFIG.requireSourceText)) {
      showSourceTextModal(bookItem);
      return;
    }

    stageDraftingPlaceholder(bookItem);
    updateDescriptionInPlace(bookItem.key);
    debouncedSave();
    // Folio: evaluating while fetching description. No auto-return —
    // getAiDescription's success/failure handlers explicitly transition
    // back to idle (or to worried on error).
    if (window.folio) window.folio.celebrate({
      reaction: 'perk', state: 'evaluating', event: 'description-fetching',
      reactionDelay: 0, returnAfter: 0,
    });
    getAiDescription(bookItem.key);
  }

  /**
   * The author the drafter is sent for a title, read from its author line
   * as it stands; '' when the title or the author is missing.
   */
  function readDraftAuthor(bookItem) {
    const currentTitle = (bookItem.title || '').replace(/\u00a0/g, " ").trim();

    // Parse author from authorDisplay (lazy parsing for AI description)
    const displayText = (bookItem.authorDisplay || '').replace(/\u00a0/g, " ");

    // Drop the leading byline word. Shares CONFIG.BYLINE_PREFIXES with
    // the byline buttons in the Author style box, so a line those buttons
    // rewrote to "Por Gabriel Garcia Marquez" is still parsed down to the
    // name. Hardcoding /^By\s/ here meant the drafter searched for the
    // Spanish word as part of the author.
    const text = BookUtils.stripBylinePrefix(displayText).rest;

    // Extract author (everything before the last ' - ')
    const lastDashIndex = text.lastIndexOf(' - ');
    let currentAuthor;
    if (lastDashIndex !== -1) {
      currentAuthor = text.substring(0, lastDashIndex).replace(/\n/g, ' ').trim();
    } else {
      currentAuthor = text.replace(/\n/g, ' ').trim();
    }

    // Fallback to stored author field if authorDisplay not set
    if (!currentAuthor && bookItem.author) {
      currentAuthor = bookItem.author.replace(/\u00a0/g, " ").trim();
    }

    // A line that is nothing but the byline word leaves no author behind.
    if (BookUtils.getBylinePrefixWords().indexOf(currentAuthor.toLowerCase()) !== -1) {
      currentAuthor = '';
    }

    if (!currentTitle || currentTitle === CONFIG.PLACEHOLDERS.title ||
        !currentAuthor || currentAuthor === CONFIG.PLACEHOLDERS.author) {
      return '';
    }
    return currentAuthor;
  }

  function showSourceTextModal(bookItem) {
    // Remove any existing modal
    const existing = document.getElementById('source-text-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'source-text-modal';
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';

    const content = document.createElement('div');
    content.className = 'modal-content';
    content.style.maxWidth = '480px';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const h3 = document.createElement('h3');
    h3.textContent = 'Paste a summary to condense';
    header.appendChild(h3);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'modal-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.addEventListener('click', () => overlay.remove());
    header.appendChild(closeBtn);
    content.appendChild(header);

    const body = document.createElement('div');
    body.className = 'modal-body';
    body.style.padding = '16px';

    const hint = document.createElement('p');
    hint.style.cssText = 'font-size: 0.8rem; color: var(--text-light); margin: 0 0 10px 0;';
    hint.textContent = 'Paste a book summary or description you found online. The drafter will condense it to fit the booklist format.';
    body.appendChild(hint);

    const textarea = document.createElement('textarea');
    textarea.style.cssText = 'width: 100%; min-height: 120px; padding: 8px; font-size: 0.85rem; border: 1px solid var(--border-color); border-radius: var(--radius-sm); resize: vertical; font-family: inherit; box-sizing: border-box;';
    textarea.placeholder = 'Paste summary here\u2026';
    body.appendChild(textarea);

    const actions = document.createElement('div');
    actions.style.cssText = 'display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-sm';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.style.cssText = 'padding: 6px 16px; background: var(--border-light); border: 1px solid var(--border-color); border-radius: var(--radius-sm); cursor: pointer;';
    cancelBtn.addEventListener('click', () => overlay.remove());
    actions.appendChild(cancelBtn);

    function submitDraft() {
      const sourceText = textarea.value.trim();
      if (!sourceText) {
        showNotification('Please paste a summary first.', 'error');
        return;
      }
      overlay.remove();
      stageDraftingPlaceholder(bookItem);
      updateDescriptionInPlace(bookItem.key);
      debouncedSave();
      if (window.folio) window.folio.celebrate({
        reaction: 'perk', state: 'evaluating', event: 'description-fetching',
        reactionDelay: 0, returnAfter: 0,
      });
      getAiDescription(bookItem.key, false, sourceText);
    }

    const draftBtn = document.createElement('button');
    draftBtn.type = 'button';
    draftBtn.className = 'btn btn-sm btn-primary';
    draftBtn.textContent = 'Draft';
    draftBtn.style.cssText = 'padding: 6px 16px;';
    draftBtn.addEventListener('click', submitDraft);
    actions.appendChild(draftBtn);

    // Enter submits, Shift+Enter inserts a newline (default textarea
    // behavior). Matches the convention people expect from chat-style
    // composers and keeps the modal usable without reaching for the
    // mouse.
    textarea.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.metaKey && !ev.ctrlKey) {
        ev.preventDefault();
        submitDraft();
      }
    });
    body.appendChild(actions);
    content.appendChild(body);
    overlay.appendChild(content);

    // Close on click outside content (mousedown-tracked so a text
    // selection that drags out of the textarea doesn't dismiss).
    attachOverlayClickClose(overlay, () => overlay.remove());
    // Close on Escape
    overlay.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') overlay.remove();
    });

    document.body.appendChild(overlay);
    textarea.focus();
  }
  
  // Easter egg: Ctrl+Alt+D opens a drafter settings modal.
  // Defaults are BookUtils.getDrafterConfig's for the shown format (the
  // word target is shorter on the tri-fold). Overrides win in either
  // format; they are sent as configOverrides in the request payload and reset on
  // page refresh (in-memory only). Effort is the exception: it has no
  // tool-side default, because the Apps Script owns a per-step mix.
  // Its select defaults to "Script default" (nothing sent), and a
  // chosen level is sent as EFFORT and applies to every step.

  const DRAFTER_EFFORT_LEVELS = ['low', 'medium', 'high'];

  function showDrafterSettingsModal() {
    const existing = document.getElementById('drafter-settings-modal');
    if (existing) existing.remove();

    const current = _drafterOverrides || {};
    const defaults = BookUtils.getDrafterConfig(getFormat());

    const fields = [
      { key: 'TARGET_WORDS_MIN', label: 'Min Words', type: 'number', step: 1, min: 20, max: 80 },
      { key: 'TARGET_WORDS_MAX', label: 'Max Words', type: 'number', step: 1, min: 20, max: 80 },
      { key: 'DRAFT_COUNT', label: 'Draft Count (2+ enables judge)', type: 'number', step: 1, min: 1, max: 5 },
      { key: 'MAX_RETRIES', label: 'Max Length Retries', type: 'number', step: 1, min: 0, max: 5 },
    ];

    const overlay = document.createElement('div');
    overlay.id = 'drafter-settings-modal';
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';

    const content = document.createElement('div');
    content.className = 'modal-content';
    content.style.maxWidth = '380px';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const h3 = document.createElement('h3');
    h3.textContent = 'Drafter Settings';
    h3.style.fontSize = '0.95rem';
    header.appendChild(h3);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'modal-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', () => overlay.remove());
    header.appendChild(closeBtn);
    content.appendChild(header);

    const body = document.createElement('div');
    body.style.padding = '14px';

    if (_drafterOverrides) {
      const badge = document.createElement('div');
      badge.style.cssText = 'background: #FFF3CD; color: #856404; padding: 6px 10px; border-radius: 4px; font-size: 0.75rem; margin-bottom: 12px; font-weight: 500;';
      badge.textContent = 'Custom overrides are active for this session.';
      body.appendChild(badge);
    }

    const inputs = {};
    fields.forEach(f => {
      const row = document.createElement('div');
      row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;';
      const label = document.createElement('label');
      label.textContent = f.label;
      label.style.cssText = 'font-size: 0.8rem; font-weight: 500; color: var(--text-color);';
      row.appendChild(label);
      const input = document.createElement('input');
      input.type = f.type;
      input.step = f.step;
      if (f.min !== undefined) input.min = f.min;
      if (f.max !== undefined) input.max = f.max;
      input.value = (current[f.key] !== undefined) ? current[f.key] : defaults[f.key];
      input.style.cssText = 'width: 70px; text-align: center; padding: 4px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); font-size: 0.85rem;';
      row.appendChild(input);
      body.appendChild(row);
      inputs[f.key] = input;
    });

    const effortRow = document.createElement('div');
    effortRow.style.cssText = 'display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;';
    const effortLabel = document.createElement('label');
    effortLabel.textContent = 'Effort (all steps)';
    effortLabel.htmlFor = 'drafter-effort-select';
    effortLabel.style.cssText = 'font-size: 0.8rem; font-weight: 500; color: var(--text-color);';
    effortRow.appendChild(effortLabel);
    const effortSelect = document.createElement('select');
    effortSelect.id = 'drafter-effort-select';
    effortSelect.style.cssText = 'width: 140px; padding: 4px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); font-size: 0.85rem;';
    [['', 'Script default'], ...DRAFTER_EFFORT_LEVELS.map(l => [l, l.charAt(0).toUpperCase() + l.slice(1)])]
      .forEach(([value, text]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        effortSelect.appendChild(option);
      });
    effortSelect.value = current.EFFORT || '';
    effortRow.appendChild(effortSelect);
    body.appendChild(effortRow);

    // Test console: link to the Apps Script's HTML console (GET with no
    // params). The console can be gated by a TEST_CONSOLE_KEY Script
    // Property; the matching key is entered once here and kept in
    // localStorage (never in source — this repo is public).
    const consoleSection = document.createElement('div');
    consoleSection.style.cssText = 'border-top: 1px solid var(--border-color); margin-top: 12px; padding-top: 10px;';

    const consoleRow = document.createElement('div');
    consoleRow.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px;';
    const consoleKeyLabel = document.createElement('label');
    consoleKeyLabel.textContent = 'Console key';
    consoleKeyLabel.style.cssText = 'font-size: 0.8rem; font-weight: 500; color: var(--text-color);';
    consoleRow.appendChild(consoleKeyLabel);

    const consoleKeyInput = document.createElement('input');
    consoleKeyInput.type = 'password';
    consoleKeyInput.autocomplete = 'off';
    consoleKeyInput.placeholder = 'optional';
    consoleKeyInput.value = localStorage.getItem(DRAFTER_CONSOLE_KEY_STORAGE) || '';
    consoleKeyInput.style.cssText = 'width: 140px; padding: 4px 6px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); font-size: 0.85rem;';
    consoleRow.appendChild(consoleKeyInput);
    consoleSection.appendChild(consoleRow);

    const consoleLink = document.createElement('a');
    consoleLink.target = '_blank';
    consoleLink.rel = 'noopener';
    consoleLink.textContent = 'Open test console ↗';
    consoleLink.style.cssText = 'font-size: 0.8rem; font-weight: 500;';
    // The console opens through a hidden form POST, so the key travels in
    // the request body: it never appears in the address bar, the browser
    // history or the link's hover preview. The script's doPost spots the
    // `console` field and serves the console page. (Typing ?key= by hand
    // into the address still works, via doGet.)
    const updateConsoleLink = () => {
      consoleLink.href = DRAFTER_SCRIPT_URL;
    };
    consoleLink.addEventListener('click', (evt) => {
      evt.preventDefault();
      const key = consoleKeyInput.value.trim();
      if (!key) {
        consoleKeyInput.placeholder = 'paste the key first';
        consoleKeyInput.focus();
        return;
      }
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = DRAFTER_SCRIPT_URL;
      form.target = '_blank';
      form.rel = 'noopener';
      form.style.display = 'none';
      [['console', '1'], ['key', key]].forEach(([name, value]) => {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        form.appendChild(input);
      });
      document.body.appendChild(form);
      form.submit();
      form.remove();
    });
    consoleKeyInput.addEventListener('input', () => {
      const key = consoleKeyInput.value.trim();
      if (key) {
        localStorage.setItem(DRAFTER_CONSOLE_KEY_STORAGE, key);
      } else {
        localStorage.removeItem(DRAFTER_CONSOLE_KEY_STORAGE);
      }
      updateConsoleLink();
    });
    updateConsoleLink();
    consoleSection.appendChild(consoleLink);
    body.appendChild(consoleSection);

    const actions = document.createElement('div');
    actions.style.cssText = 'display: flex; justify-content: space-between; margin-top: 14px;';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = 'Reset to Defaults';
    resetBtn.style.cssText = 'padding: 6px 12px; font-size: 0.8rem; background: none; border: 1px solid var(--border-color); border-radius: var(--radius-sm); cursor: pointer; color: var(--text-light);';
    resetBtn.addEventListener('click', () => {
      _drafterOverrides = null;
      overlay.remove();
      showNotification('Drafter settings reset to defaults.', 'success');
    });
    actions.appendChild(resetBtn);

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-sm btn-primary';
    applyBtn.textContent = 'Apply';
    applyBtn.style.padding = '6px 16px';
    applyBtn.addEventListener('click', () => {
      const overrides = {};
      let hasOverride = false;
      fields.forEach(f => {
        const val = parseFloat(inputs[f.key].value);
        if (isFinite(val) && val !== defaults[f.key]) {
          overrides[f.key] = val;
          hasOverride = true;
        }
      });
      // Min and max go together: one alone would be paired with the other
      // format's after a switch ("44 to 42").
      const words = ['TARGET_WORDS_MIN', 'TARGET_WORDS_MAX'];
      if (words.some(key => key in overrides)) {
        words.forEach(key => { overrides[key] = overrides[key] ?? defaults[key]; });
      }
      if (DRAFTER_EFFORT_LEVELS.includes(effortSelect.value)) {
        overrides.EFFORT = effortSelect.value;
        hasOverride = true;
      }
      _drafterOverrides = hasOverride ? overrides : null;
      overlay.remove();
      showNotification(
        hasOverride
          ? 'Drafter overrides applied for this session.'
          : 'No changes from defaults. Overrides cleared.',
        'success'
      );
    });
    actions.appendChild(applyBtn);
    body.appendChild(actions);
    content.appendChild(body);
    overlay.appendChild(content);

    attachOverlayClickClose(overlay, () => overlay.remove());
    overlay.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') overlay.remove(); });

    document.body.appendChild(overlay);
  }

  /**
   * Empty a title's slot. An app-made cover with more covers than it draws
   * is redrawn, since another takes the title's place. The caller pushes
   * the undo step.
   */
  function blankOutTitle(index) {
    const replaced = hasCoversToSpare() && BookUtils.getStarredBooksWithCovers([myBooklist[index]]).length > 0;
    myBooklist[index] = BookUtils.createBlankBook();
    renderBooklist();
    if (replaced) {
      renderExtraCoversGrid();
      if (hasAutoGeneratedCover()) generateCoverCollage();
    }
    debouncedSave();
    pumpDraftRun(); // one title fewer, if it was in the run
  }

  function handleDeleteBook(bookItem, index) {
    pushUndo('delete-book');
    const originalKey = myBooklist[index].key;
    blankOutTitle(index);
    
    // Folio: wince at the deletion
    if (window.folio) window.folio.react('wince');
    
    // The result button carries the plain work key; the deleted entry may
    // be a `<key>#<uuid>` copy. It stays a checkmark while another copy
    // of the work is still in the format's slots.
    const workKey = BookUtils.workKeyOf(originalKey);
    const stillAdded = getFormatBooks().some(item => BookUtils.keyMatchesWork(item.key, workKey));
    // (The aria-label is left as it was, as before the tri-fold; see
    // NOTES.md "Suggested for the owner".)
    document.querySelectorAll('#results-container button[data-book-key]').forEach(searchButton => {
      if (stillAdded || searchButton.dataset.bookKey !== workKey) return;
      searchButton.textContent = 'Add to List';
      searchButton.classList.remove('added');
    });
  }
  
  /**
   * Title blocks in list order. The back cover comes before the inside
   * pages in the DOM, so document order is not list order. (Sortable's
   * drag copy lives on <body>, fallbackOnBody, so no panel holds it.)
   */
  function getListItemsInOrder() {
    const pick = panel => Array.from(panel.querySelectorAll(':scope > .list-item'));
    return getTitlePanelElements().flatMap(pick);
  }

  /**
   * Rewrite each block's position number from where it sits right now.
   * Called while a title is being dragged, so every number, including the
   * one on the placeholder, shows where things will land before the drop.
   */
  function renumberListItems() {
    getListItemsInOrder().forEach((item, i) => {
      const num = item.querySelector('.item-number');
      if (num) num.value = i + 1;
    });
  }

  let _reorderStatusTimer = null;
  /** Speak a reorder result through the polite #reorder-status region. */
  function announceReorder(message) {
    const region = document.getElementById('reorder-status');
    if (!region) return;
    // Clear first so the same sentence twice in a row is still read.
    region.textContent = '';
    clearTimeout(_reorderStatusTimer);
    _reorderStatusTimer = setTimeout(() => { region.textContent = message; }, 50);
  }

  /**
   * Reorder a book from one position to another
   * @param {number} fromIndex - Current index (0-based)
   * @param {number} toIndex - Target index (0-based)
   */
  function handleBookReorder(fromIndex, toIndex) {
    if (fromIndex === toIndex) return;
    if (fromIndex < 0 || fromIndex >= MAX_BOOKS) return;
    if (toIndex < 0 || toIndex >= MAX_BOOKS) return;

    pushUndo('reorder');
    // Remove the book from its current position
    const [movedBook] = myBooklist.splice(fromIndex, 1);
    
    // Insert it at the new position
    myBooklist.splice(toIndex, 0, movedBook);
    
    // Re-render and save
    renderBooklist();
    debouncedSave();
    
    // Auto-regenerate if there's an auto-generated cover
    const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
    if (frontCoverImg?.dataset.isAutoGenerated === 'true') {
      generateCoverCollage();
    }
  }
  
  function createCoverUploader(bookItem) {
    const coverUploader = document.createElement('label');
    coverUploader.className = 'cover-uploader';
    coverUploader.setAttribute('role', 'button');
    coverUploader.setAttribute('aria-label', 'Upload or change cover');
    
    const coverImg = document.createElement('img');
    coverImg.crossOrigin = 'Anonymous';
    
    const selectedCoverId = bookItem.cover_ids && bookItem.cover_ids.length > bookItem.currentCoverIndex
      ? bookItem.cover_ids[bookItem.currentCoverIndex]
      : null;
    
    if (selectedCoverId && selectedCoverId !== 'placehold') {
      coverImg.src = `${CONFIG.OPEN_LIBRARY_COVERS_URL}${selectedCoverId}-L.jpg`;
      coverImg.onerror = function() {
        this.onerror = null;
        this.src = `${CONFIG.OPEN_LIBRARY_COVERS_URL}${selectedCoverId}-M.jpg`;
      };
    } else {
      coverImg.src = bookItem.customCoverData || CONFIG.PLACEHOLDER_COVER_URL;
    }
    
    coverImg.alt = `Cover for ${bookItem.title}`;
    
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.setAttribute('aria-label', 'Choose cover image file');
    
    // Shared handler for processing an image file (used by both file input and drag-drop)
    const processImageFile = (file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        compressImage(event.target.result, { maxDimension: 1600 }).then(compressed => {
          const book = myBooklist.find(b => b.key === bookItem.key);
          if (!book) return; // Book was deleted while image was compressing
          pushUndo('upload-cover');
          book.customCoverData = compressed;
          book.cover_ids = [];
          book.currentCoverIndex = 0;

          // Uploading a cover to a manual entry commits the slot as a real
          // book and auto-stars it if there's room in the collage. Mirrors
          // the search-add flow, where books added from search auto-star up
          // to the collage minimum. Respects the active cover count so
          // users who've already filled their collage won't see new stars
          // exceed the limit.
          const wasBlank = book.isBlank;
          const wasStarred = book.includeInCollage;
          if (book.isBlank) {
            book.isBlank = false;
          }
          if (!book.includeInCollage) {
            const starredCount = BookUtils.getStarredBooks(getFormatBooks()).length;
            const uploadCoverCount = getCollageCoverCount();
            const isExtendedUpload = BookUtils.countUsesExtraCovers(uploadCoverCount);
            const totalCollageCovers = starredCount + (isExtendedUpload ? extraCollageCovers.length : 0);
            if (totalCollageCovers < uploadCoverCount) {
              book.includeInCollage = true;
            }
          }
          const stateChanged = wasBlank !== book.isBlank || wasStarred !== book.includeInCollage;

          coverImg.src = compressed;
          syncEmptySlotFlag(coverUploader.closest('.list-item'), book);
          debouncedSave();

          // If we un-blanked or starred, re-render so the star button and
          // any other state-dependent UI update. Cheap compared to the
          // upload path; only fires when something actually changed.
          if (stateChanged) {
            renderBooklist();
          }
          if (hasCrowdedExtras()) renderExtraCoversGrid(); // it may take an added cover's place

          // Folio: acknowledge cover upload
          if (window.folio) window.folio.celebrate({
            reaction: 'nod', state: 'excited', event: 'cover-uploaded',
          });

          // Auto-generate if this book is starred and completes the required count
          const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
          if (frontCoverImg?.dataset.isAutoGenerated === 'true' && book.includeInCollage) {
            if (newCoverFillsCollage()) generateCoverCollage();
          }
        });
      };
      reader.onerror = () => showNotification('Failed to read image file.', 'error');
      reader.readAsDataURL(file);
    };
    
    fileInput.onchange = (e) => {
      const file = e.target.files[0];
      if (file) {
        processImageFile(file);
      }
      // Clear input so same file can be re-selected
      e.target.value = '';
    };
    
    coverUploader.appendChild(coverImg);
    coverUploader.appendChild(fileInput);
    
    // Add drag-and-drop support
    setupDragDropUpload(coverUploader, processImageFile);
    
    return coverUploader;
  }
  
  function createListItemDetails(bookItem) {
    const detailsDiv = document.createElement('div');
    detailsDiv.className = 'list-item-details';
    
    // Title field
    const titleField = document.createElement('div');
    titleField.className = 'editable-field title-field';
    titleField.contentEditable = String(!isMobileLayout());
    titleField.innerText = bookItem.title;
    titleField.setAttribute('role', 'textbox');
    titleField.setAttribute('aria-label', 'Book title');
    titleField.addEventListener('paste', handlePastePlainText);
    // Pre-edit snapshot pattern (see coverTitleInput / QR text for the
    // rationale). Plain pushUndo on contenteditable input captures the
    // POST-mutation DOM, making Ctrl+Z a no-op on the first coalesced
    // edit and producing the "text doubles on undo/redo" quirk the
    // user reported. Capture on focus, commit on first input of the
    // focus session, clear on blur.
    titleField.onfocus = capturePreEditSnapshot;
    titleField.onblur = clearPreEditSnapshot;
    titleField.oninput = (e) => {
      sanitizeContentEditable(e.target);
      commitPreEditSnapshot('edit-text');
      bookItem.title = e.target.innerText;
      if (bookItem.isBlank && bookItem.title !== CONFIG.PLACEHOLDERS.title) {
        bookItem.isBlank = false;
      }
      syncEmptySlotFlag(e.target.closest('.list-item'), bookItem);
      // Typing the first title into a blank slot un-blanks it, which
      // makes BOTH transforms reachable. Refresh without waiting for the
      // next full render.
      updateTitleCaseButtonsState();
      updateBylineButtonsState();
      debouncedSave();
    };
    
    // Author field
    const authorField = document.createElement('div');
    authorField.className = 'editable-field author-field';
    authorField.contentEditable = String(!isMobileLayout());
    // Use authorDisplay if set, otherwise construct from author/callNumber
    if (bookItem.authorDisplay !== null && bookItem.authorDisplay !== undefined) {
      authorField.innerText = bookItem.authorDisplay;
    } else {
      authorField.innerText = bookItem.author.startsWith('[Enter')
        ? `${bookItem.author} - ${bookItem.callNumber}`
        : `By ${bookItem.author} - ${bookItem.callNumber}`;
    }
    authorField.setAttribute('role', 'textbox');
    authorField.setAttribute('aria-label', 'Author and call number');
    authorField.addEventListener('paste', handlePastePlainText);
    authorField.onfocus = capturePreEditSnapshot;
    authorField.onblur = clearPreEditSnapshot;
    authorField.oninput = (e) => {
      sanitizeContentEditable(e.target);
      commitPreEditSnapshot('edit-text');
      // Store the raw display text exactly as typed
      bookItem.authorDisplay = e.target.innerText;
      syncEmptySlotFlag(e.target.closest('.list-item'), bookItem);
      // Typing over the placeholder is what makes this line transformable
      // (hasTransformableByline skips the untouched sentinel), so the
      // buttons have to be refreshed here and not only on a full render.
      updateBylineButtonsState();
      debouncedSave();
    };
    
    // Description field
    const descriptionField = document.createElement('div');
    descriptionField.className = 'editable-field description-field';
    descriptionField.contentEditable = String(!isMobileLayout());
    descriptionField.innerText = bookItem.description;
    descriptionField.setAttribute('role', 'textbox');
    descriptionField.setAttribute('aria-label', 'Book description');
    descriptionField.addEventListener('paste', handlePastePlainText);
    descriptionField.onfocus = capturePreEditSnapshot;
    descriptionField.onblur = clearPreEditSnapshot;
    descriptionField.oninput = (e) => {
      sanitizeContentEditable(e.target);
      commitPreEditSnapshot('edit-text');
      bookItem.description = e.target.innerText;
      syncEmptySlotFlag(e.target.closest('.list-item'), bookItem);
      debouncedSave();
      if (_draftRun) { // typed over while it waited: its own again, and one fewer
        refreshDraftButton(bookItem.key);
        pumpDraftRun();
      }
    };
    
    // Title and author share a wrapper so that, when the description
    // wraps under the cover box, both always stay beside the box (the
    // wrapper is a block formatting context then). Otherwise it is
    // display: contents and the block lays out exactly as before.
    const headingDiv = document.createElement('div');
    headingDiv.className = 'list-item-heading';
    headingDiv.appendChild(titleField);
    headingDiv.appendChild(authorField);
    detailsDiv.appendChild(headingDiv);
    detailsDiv.appendChild(descriptionField);

    // Phone-sized layouts: the preview is auto-fit far below 100% zoom,
    // making the in-place fields impractical to tap and edit, so route
    // taps to the book edit sheet instead. The fields above are created
    // NOT editable at phone width (syncEntryEditability flips them when
    // the width crosses 768px). An earlier version left them editable and
    // cancelled pointerdown to stop the focus, which Chromium honors and
    // iOS Safari does not: WebKit focused the field from the touch itself,
    // and once the keyboard was up every later tap edited in place and the
    // sheet never came back. With nothing focusable there, a tap can only
    // reach this click. Desktop and the guided tour keep direct editing.
    detailsDiv.addEventListener('click', function(e) {
      if (_tourActive || !isMobileLayout()) return;
      e.preventDefault();
      openBookEditSheet(bookItem);
    });
    
    // Setup placeholders
    const titleOriginalColor = getComputedStyle(titleField).color;
    const authorOriginalColor = getComputedStyle(authorField).color;
    
    setupPlaceholderField(titleField, CONFIG.PLACEHOLDERS.title, { originalColor: titleOriginalColor });
    setupPlaceholderField(authorField, CONFIG.PLACEHOLDERS.authorWithCall, { originalColor: authorOriginalColor });
    
    // Description placeholder (special handling for loading states)
    const isLoadingOrError = bookItem.description.includes('Drafting') ||
                            bookItem.description.includes('Description unavailable') ||
                            bookItem.description.startsWith('error:');
    
    // Always wired: "Drafting..." can turn back into the prompt in place.
    setupPlaceholderField(descriptionField, CONFIG.PLACEHOLDERS.description, {
      originalColor: getComputedStyle(descriptionField).color
    });
    if (isLoadingOrError) descriptionField.style.color = CONFIG.PLACEHOLDER_COLOR;
    
    return detailsDiv;
  }
  
  // ---------------------------------------------------------------------------
  // Color Palette Popover
  // ---------------------------------------------------------------------------

  const _palettePopovers = [];
  let _activePopover = null;

  // Library-friendly curated presets. Hand-picked for booklist design:
  // covers the full spectrum from neutral to vivid, warm to cool.
  const PRESET_COLORS = [
    '#ffffff',   // White
    '#1a202c',   // Rich Black
    '#c53030',   // Crimson Red
    '#c05621',   // Burnt Orange
    '#d69e2e',   // Warm Amber
    '#2f855a',   // Forest Green
    '#2b6cb0',   // Marine Blue
    '#63b3ed',   // Sky Blue
    '#6b46c1',   // Royal Purple
    '#d53f8c',   // Vibrant Pink
  ];

  // A control counts as "in use" unless it's hidden for a reason other
  // than living in an inactive settings tab. The settings controls are
  // split across separate tab panels (Text Styling / Front Cover / Back
  // Cover); only the active one is rendered (the rest are display:none),
  // but the colors/fonts inside the inactive tabs are still part of the
  // booklist. So we look past a hidden .tab-content panel while still
  // excluding a control hidden by its own feature toggle (e.g. the
  // second gradient color when the gradient is off, or the advanced-mode
  // cover line fonts when advanced mode is off). Walking ancestors is
  // necessary because offsetParent/getComputedStyle on the control
  // itself can't tell those two cases apart. Shared by the color
  // palette's "used colors" and the font dropdown's "used fonts".
  function _controlInUse(el) {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      if (node.classList && node.classList.contains('tab-content')) continue;
      if (window.getComputedStyle(node).display === 'none') return false;
    }
    return true;
  }

  function _colorInputInUse(input) {
    return _controlInUse(input);
  }

  function getUsedColors() {
    const freq = {};
    document.querySelectorAll('input[type="color"]').forEach(input => {
      if (!_colorInputInUse(input)) return;
      const c = (input.value || '').toLowerCase();
      if (c) freq[c] = (freq[c] || 0) + 1;
    });
    const unique = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
    // Filter out colors that are already in presets — they'd be
    // redundant in the "used" section.
    return unique.filter(c => !PRESET_COLORS.includes(c)).slice(0, 5);
  }

  function closeActivePopover() {
    if (_activePopover) {
      _activePopover.classList.remove('open');
      _activePopover = null;
    }
  }

  function buildPopoverContent(popover, colorInput) {
    popover.innerHTML = '';
    const currentColor = colorInput.value.toLowerCase();

    // "Used in this booklist" section
    const usedColors = getUsedColors();
    if (usedColors.length > 0) {
      const label1 = document.createElement('div');
      label1.className = 'color-palette-section-label';
      label1.textContent = 'Used in this booklist';
      popover.appendChild(label1);

      const row1 = document.createElement('div');
      row1.className = 'color-palette-row';
      usedColors.forEach(color => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-palette-swatch';
        if (color === currentColor) btn.classList.add('active');
        btn.style.backgroundColor = color;
        btn.title = color.toUpperCase();
        btn.setAttribute('aria-label', 'Apply ' + color);
        btn.addEventListener('click', () => applySwatch(color, colorInput));
        row1.appendChild(btn);
      });
      popover.appendChild(row1);
    }

    // "Presets" section
    const label2 = document.createElement('div');
    label2.className = 'color-palette-section-label';
    label2.textContent = 'Presets';
    popover.appendChild(label2);

    const row2 = document.createElement('div');
    row2.className = 'color-palette-row';
    PRESET_COLORS.forEach(color => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-palette-swatch';
      if (color === currentColor) btn.classList.add('active');
      btn.style.backgroundColor = color;
      btn.title = color.toUpperCase();
      btn.setAttribute('aria-label', 'Apply ' + color);
      btn.addEventListener('click', () => applySwatch(color, colorInput));
      row2.appendChild(btn);
    });
    popover.appendChild(row2);

    // "Custom..." button
    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = 'color-palette-custom-btn';
    customBtn.textContent = 'Custom\u2026';
    customBtn.addEventListener('click', () => {
      closeActivePopover();
      colorInput.click();
    });
    popover.appendChild(customBtn);
  }

  function applySwatch(color, colorInput) {
    clearPreEditSnapshot();
    capturePreEditSnapshot();
    colorInput.value = color;
    colorInput.dispatchEvent(new Event('input', { bubbles: true }));
    colorInput.dispatchEvent(new Event('change', { bubbles: true }));
    closeActivePopover();
  }

  function setupColorPopovers() {
    const selectors = [
      '.export-controls .form-group[data-style-group] .color-picker',
      '#cover-title-style-group .color-picker',
      '#cover-title-bg-color',
      '#cover-title-bg-color2',
      '#honeycomb-color',
      '#honeycomb-color2',
    ];
    const skipIds = new Set();
    const seen = new Set();

    selectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(picker => {
        if (seen.has(picker) || skipIds.has(picker.id)) return;
        seen.add(picker);

        // Wrap the color input + trigger in a relative container.
        // If the input was initially hidden (e.g. gradient-end color
        // when gradient is off), transfer the hidden state to the
        // wrap so the trigger button doesn't show as a stray icon.
        const wasHidden = picker.style.display === 'none';
        const wrap = document.createElement('span');
        wrap.className = 'color-palette-wrap';
        if (wasHidden) {
          wrap.style.display = 'none';
          picker.style.display = '';
        }
        picker.parentNode.insertBefore(wrap, picker);
        wrap.appendChild(picker);

        // Trigger button (small palette icon)
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'color-palette-trigger';
        trigger.innerHTML = '<i class="fa-solid fa-palette" style="font-size:0.6rem"></i>';
        trigger.title = 'Color palette';
        trigger.setAttribute('aria-label', 'Open color palette');
        wrap.appendChild(trigger);

        // Popover panel
        const popover = document.createElement('div');
        popover.className = 'color-palette-popover';
        wrap.appendChild(popover);

        trigger.addEventListener('click', (e) => {
          e.stopPropagation();
          if (_activePopover === popover) {
            closeActivePopover();
            return;
          }
          closeActivePopover();
          buildPopoverContent(popover, picker);
          popover.classList.remove('flip-up');
          popover.classList.add('open');
          // Flip above trigger if the popover overflows the scroll container
          const scrollParent = popover.closest('.tab-content') || popover.closest('.content-main');
          if (scrollParent) {
            const spRect = scrollParent.getBoundingClientRect();
            const popRect = popover.getBoundingClientRect();
            if (popRect.bottom > spRect.bottom) {
              popover.classList.add('flip-up');
            }
          }
          _activePopover = popover;
        });

        _palettePopovers.push({ picker, popover, trigger });
      });
    });

    // Close popover on click outside
    document.addEventListener('click', (e) => {
      if (_activePopover && !e.target.closest('.color-palette-wrap')) {
        closeActivePopover();
      }
    });
    // Close on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && _activePopover) {
        closeActivePopover();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Style Application
  // ---------------------------------------------------------------------------
  function applyStyles() {
    // An emptied size box on the tri-fold prints at the size it goes back
    // to. Nothing is recorded here: a font's hover preview comes through.
    const following = _bifoldListStyles ? BookUtils.getListStyles('trifold', _bifoldListStyles, {}) : {};
    document.querySelectorAll('.export-controls .form-group[data-style-group]').forEach(group => {
      const styleGroup = group.dataset.styleGroup;
      const font = group.querySelector('.font-select').value;
      const sizeText = group.querySelector('.font-size-input').value;
      const size = (following[styleGroup] && !(parseFloat(sizeText) > 0) ? following[styleGroup].sizePt : sizeText) + 'pt';
      const color = group.querySelector('.color-picker').value;
      const isBold = group.querySelector('.bold-toggle').classList.contains('active');
      const isItalic = group.querySelector('.italic-toggle').classList.contains('active');
      
      elements.previewArea.style.setProperty(`--${styleGroup}-font`, font);
      elements.previewArea.style.setProperty(`--${styleGroup}-font-size`, size);
      elements.previewArea.style.setProperty(`--${styleGroup}-color`, color);
      elements.previewArea.style.setProperty(`--${styleGroup}-font-weight`, isBold ? 'bold' : 'normal');
      elements.previewArea.style.setProperty(`--${styleGroup}-font-style`, isItalic ? 'italic' : 'normal');
      
      // Apply line spacing if present (used by QR text)
      const lineSpacingInput = group.querySelector('.line-spacing');
      if (lineSpacingInput) {
        elements.previewArea.style.setProperty(`--${styleGroup}-line-height`, lineSpacingInput.value);
      }

      // Apply text alignment if present (used by QR text)
      const activeAlign = group.querySelector('.align-toggle.active');
      if (activeAlign) {
        elements.previewArea.style.setProperty(`--${styleGroup}-text-align`, activeAlign.dataset.align || 'center');
      }
    });
    // The QR blurb's box keeps its size whatever its text does, so no
    // observer sees its type change.
    scheduleFitCheck();
  }
  
  function applyBlockCoverStyle() {
    const shouldStretch = elements.stretchBlockCoversToggle.checked;
    document.querySelectorAll('#preview-area .cover-uploader').forEach(uploader => {
      uploader.classList.toggle('stretch', shouldStretch);
    });
  }
  
  // ---------------------------------------------------------------------------
  // Cover Collage Generation (Extracted Functions)
  // ---------------------------------------------------------------------------
  
  /** Size a canvas for the shown format's front cover (CONFIG.FORMATS collageCanvas). */
  function sizeCollageCanvas(canvas) {
    const size = CONFIG.FORMATS[getFormat()].collageCanvas;
    canvas.width = size.widthPx;
    canvas.height = size.heightPx;
  }

  /**
   * Creates a canvas configured for high-DPI cover generation
   */
  function createCollageCanvas() {
    const canvas = document.createElement('canvas');
    sizeCollageCanvas(canvas);
    
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    return { canvas, ctx };
  }
  
  /** The header's four size boxes: shared styling, then lines 1 to 3. */
  function headerSizeInputs() {
    return [elements.coverFontSize, ...elements.coverLines.map(line => line.size)];
  }

  /**
   * Read the size boxes into the format they belong to. On the tri-fold
   * only sizes typed there are its own (BookUtils.pickOwnHeaderSizes).
   * `_bifoldHeaderSizes` is null while the boxes show the bifold's.
   */
  function captureHeaderSizes() {
    if (!_bifoldHeaderSizes) return;
    _trifoldHeaderSizes = BookUtils.pickOwnHeaderSizes('trifold', _bifoldHeaderSizes.map(parseFloat),
      _trifoldHeaderSizes, headerSizeInputs().map(input => parseFloat(input?.value)));
  }

  /** The bifold's four sizes as its boxes hold them, whichever format shows. */
  function getBifoldHeaderSizeValues() {
    return _bifoldHeaderSizes || headerSizeInputs().map(input => input?.value ?? '');
  }

  /** Show the format's header sizes in the boxes, given the bifold's as its boxes hold them. */
  function renderHeaderSizes(format, bifoldValues) {
    const trifold = format === 'trifold';
    const shown = trifold
      ? BookUtils.getHeaderSizes(format, bifoldValues.map(parseFloat), _trifoldHeaderSizes)
      : bifoldValues;
    headerSizeInputs().forEach((input, i) => { if (input) input.value = shown[i]; });
    _bifoldHeaderSizes = trifold ? bifoldValues : null;
    const hint = document.getElementById('cover-header-size-hint');
    if (hint) hint.hidden = !trifold;
  }

  /** The Title, Author and Description boxes, as [key, box] pairs. */
  function listStyleBoxes() {
    return Object.keys(CONFIG.FORMATS.bifold.listStyles)
      .map(key => [key, document.querySelector(`.export-controls .form-group[data-style-group="${key}"]`)]);
  }

  /** What those boxes hold now, whichever format shows. */
  function readListStyleBoxes() {
    return Object.fromEntries(listStyleBoxes().map(([key, box]) => [key, readTypeControls(box)]));
  }

  /** The type controls every [data-style-group] box has. */
  function readTypeControls(box) {
    return {
      font: box.querySelector('.font-select')?.value ?? '',
      sizePt: parseFloat(box.querySelector('.font-size-input')?.value ?? '12'),
      color: box.querySelector('.color-picker')?.value ?? '#000000',
      bold: !!box.querySelector('.bold-toggle')?.classList.contains('active'),
      italic: !!box.querySelector('.italic-toggle')?.classList.contains('active'),
    };
  }

  /**
   * Record what was set on the tri-fold while its boxes show
   * (BookUtils.pickOwnListStyles). On the bifold the boxes are the record.
   */
  function captureListStyles() {
    if (!_bifoldListStyles) return;
    _trifoldListStyles = BookUtils.pickOwnListStyles('trifold', _bifoldListStyles, _trifoldListStyles, readListStyleBoxes());
  }

  /** The bifold's list text styles, whichever format shows. */
  function getBifoldListStyles() {
    return _bifoldListStyles || readListStyleBoxes();
  }

  /** Show the format's list text styles in the boxes, given the bifold's. applyStyles() puts them on the page. */
  function renderListStyles(format, bifoldStyles) {
    const shown = BookUtils.getListStyles(format, bifoldStyles, _trifoldListStyles);
    listStyleBoxes().forEach(([key, box]) => {
      const style = shown[key];
      box.querySelector('.font-select').value = style.font;
      // NaN is an emptied box.
      box.querySelector('.font-size-input').value = Number.isNaN(style.sizePt) ? '' : style.sizePt;
      box.querySelector('.color-picker').value = style.color;
      [['.bold-toggle', style.bold], ['.italic-toggle', style.italic]].forEach(([selector, on]) => {
        const button = box.querySelector(selector);
        button.classList.toggle('active', on);
        button.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    _bifoldListStyles = format === 'trifold' ? bifoldStyles : null;
    const hint = document.getElementById('list-styles-format-hint');
    if (hint) hint.hidden = format !== 'trifold';
    refreshAllCustomFontDropdowns();
  }

  /**
   * Extracts style settings from the cover title style group
   */
  function getCoverTitleStyles() {
    const pxPerPt = CONFIG.PDF_DPI / 72;
    // An emptied box on the tri-fold draws at the size it goes back to.
    captureHeaderSizes();
    const trifoldSizes = _bifoldHeaderSizes
      ? BookUtils.getHeaderSizes('trifold', _bifoldHeaderSizes.map(parseFloat), _trifoldHeaderSizes)
      : null;
    const isAdvancedMode = elements.coverAdvancedToggle?.checked || false;
    const bgColor = document.getElementById('cover-title-bg-color')?.value || '#000000';
    const bgGradient = document.getElementById('cover-title-gradient-toggle')?.checked || false;
    const bgColor2 = document.getElementById('cover-title-bg-color2')?.value || '#333333';
    const bgGradientDirection = document.getElementById('cover-title-gradient-direction')?.value || 'to-bottom';

    // Shared layout settings
    const layoutSettings = {
      bgColor,
      bgGradient,
      bgColor2,
      bgGradientDirection,
      outerMarginPx: parseFloat(document.getElementById('cover-title-outer-margin')?.value || '10') * pxPerPt,
      padXPx: parseFloat(document.getElementById('cover-title-pad-x')?.value || '0') * pxPerPt,
      padYPx: parseFloat(document.getElementById('cover-title-pad-y')?.value || '10') * pxPerPt,
      bgSideMarginPx: parseFloat(document.getElementById('cover-title-side-margin')?.value || '0') * pxPerPt,
    };
    
    if (!isAdvancedMode) {
      // Simple mode: single text with shared styling
      const text = (elements.coverTitleInput?.value || '').trim();
      const font = elements.coverFontSelect?.value || "'Oswald', sans-serif";
      const sizePt = parseInt(trifoldSizes ? trifoldSizes[0] : elements.coverFontSize?.value || '40', 10);
      const isBold = elements.coverBoldToggle?.classList.contains('active') || false;
      const isItalic = elements.coverItalicToggle?.classList.contains('active') || false;
      const color = elements.coverTextColor?.value || '#FFFFFF';

      const fontStyle = BookUtils.buildCanvasFontStyle(isBold, isItalic);

      // Return in old format for compatibility with simple mode
      return {
        ...layoutSettings,
        isAdvancedMode: false,
        font,
        fontStyle,
        fontSizePx: sizePt * pxPerPt,
        color,
        text,
      };
    } else {
      // Per-line styling: the textarea's non-empty lines drive the
      // output. The first 3 lines use their own style group; lines 4+
      // reuse Line 3's controls (including its spacing value).
      const lineTexts = BookUtils.splitCoverLines(elements.coverTitleInput?.value || '');
      const lines = lineTexts.map((text, index) => {
        const group = Math.min(index, elements.coverLines.length - 1);
        const controls = elements.coverLines[group];
        const font = controls.font?.value || "'Oswald', sans-serif";
        const sizePt = parseInt(trifoldSizes ? trifoldSizes[group + 1] : controls.size?.value || '24', 10);
        const isBold = controls.bold?.classList.contains('active') || false;
        const isItalic = controls.italic?.classList.contains('active') || false;
        const color = controls.color?.value || '#FFFFFF';

        // Per-line spacing: line 1 has none; every later line reads its
        // control group's spacing input.
        const spacingPt = (index > 0 && controls.spacing)
          ? parseFloat(controls.spacing.value || '10')
          : 0;

        const fontStyle = BookUtils.buildCanvasFontStyle(isBold, isItalic);

        return {
          text,
          font,
          fontStyle,
          sizePx: sizePt * pxPerPt,
          sizePt,
          color,
          spacingPx: spacingPt * pxPerPt,
        };
      });

      return {
        ...layoutSettings,
        isAdvancedMode: true,
        lines,
      };
    }
  }
  
  /**
   * Text wrapping utilities for canvas
   */
  function createTextWrapper(ctx) {
    function breakLongWord(word, maxWidth) {
      const parts = [];
      let buf = '';
      for (const ch of word) {
        const test = buf + ch;
        if (ctx.measureText(test).width <= maxWidth) {
          buf = test;
        } else {
          if (buf) parts.push(buf);
          buf = ch;
        }
      }
      if (buf) parts.push(buf);
      return parts;
    }
    
    function wrapParagraph(text, maxWidth) {
      const words = text.split(/\s+/);
      const lines = [];
      let current = words[0] || '';
      
      for (let i = 1; i < words.length; i++) {
        const test = current + ' ' + words[i];
        if (ctx.measureText(test).width <= maxWidth) {
          current = test;
        } else {
          if (ctx.measureText(words[i]).width > maxWidth) {
            const parts = breakLongWord(words[i], maxWidth);
            if (current) lines.push(current);
            current = parts.shift() || '';
            lines.push(...parts.slice(0, -1));
            if (parts.length) {
              current = (current ? current + ' ' : '') + parts[parts.length - 1];
            }
          } else {
            lines.push(current);
            current = words[i];
          }
        }
      }
      if (current) lines.push(current);
      return lines;
    }
    
    function wrapTextMultiline(text, maxWidth) {
      const paragraphs = text.split(/\r?\n/);
      const lines = [];
      for (const p of paragraphs) {
        if (p.trim() === '') {
          lines.push('');
          continue;
        }
        lines.push(...wrapParagraph(p, maxWidth));
      }
      return lines;
    }
    
    return { wrapTextMultiline };
  }
  
  /**
   * Draws a single cover image, handling stretch vs. contain modes
   */
  function drawCoverImage(ctx, img, x, y, w, h, shouldStretch) {
    if (shouldStretch) {
      ctx.drawImage(img, x, y, w, h);
      return;
    }
    
    const imgAR = img.width / img.height;
    const slotAR = w / h;
    
    if (imgAR > slotAR) {
      const dw = w;
      const dh = dw / imgAR;
      ctx.drawImage(img, x, y + (h - dh) / 2, dw, dh);
    } else {
      const dh = h;
      const dw = dh * imgAR;
      ctx.drawImage(img, x + (w - dw) / 2, y, dw, dh);
    }
  }
  
  /**
   * Waits for fonts with a timeout fallback (prevents indefinite blocking
   * if a font fails to load).
   */
  // Resolves once the browser has had a chance to paint. The collage is
  // drawn and encoded in one go, and every control that changes it (a
  // layout tile, a dropdown, a color) used to sit visibly stuck for half a
  // second before it could repaint. rAF alone never fires in a background
  // tab, so a timer backs it up.
  function afterNextPaint() {
    return new Promise((resolve) => {
      let done = false;
      const go = () => { if (!done) { done = true; setTimeout(resolve, 0); } };
      requestAnimationFrame(go);
      setTimeout(go, 100);
    });
  }

  // Encodes a canvas as a JPEG data URL. toBlob encodes asynchronously, so
  // the page stays responsive through the most expensive step of making a
  // 3000x4800 collage (toDataURL blocked for up to ~0.5s); the result is
  // still a data URL because saved states and .booklist files carry the
  // front cover inline. Falls back to toDataURL wherever toBlob fails.
  function encodeCanvasJpeg(canvas, quality) {
    const sync = () => canvas.toDataURL('image/jpeg', quality);
    return new Promise((resolve) => {
      if (typeof canvas.toBlob !== 'function') { resolve(sync()); return; }
      canvas.toBlob((blob) => {
        if (!blob) { resolve(sync()); return; }
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve(sync());
        reader.readAsDataURL(blob);
      }, 'image/jpeg', quality);
    });
  }

  function waitForFonts(timeoutMs = 5000) {
    return Promise.race([
      document.fonts.ready,
      new Promise(resolve => setTimeout(resolve, timeoutMs))
    ]);
  }

  /**
   * Resolve once the Google Fonts stylesheet has loaded (or failed, or
   * the wait ran out). index.html loads it without blocking first paint
   * (media="print", flipped to "all" on load), and until it arrives its
   * @font-face rules don't exist, so document.fonts.load() would have
   * nothing to load. A stylesheet holds up the page's load event until it
   * has loaded or failed, so one not switched on after that has failed and
   * is not waited for.
   */
  function fontStylesheetReady(timeoutMs = 4000) {
    const link = document.getElementById('google-fonts-css');
    if (!link || link.media !== 'print' || document.readyState === 'complete') return Promise.resolve();
    return new Promise(resolve => {
      const done = () => resolve();
      link.addEventListener('load', done, { once: true });
      link.addEventListener('error', done, { once: true });
      setTimeout(done, timeoutMs);
    });
  }

  /**
   * Load exactly the faces a title bar is about to draw with. Canvas text
   * does not trigger webfont loading by itself: a face nobody has used
   * yet draws in the fallback font. This used to be covered by a hidden
   * block in index.html that forced every one of the ~108 faces to
   * download on every first visit; now only the cover's own faces load,
   * when they are needed. Best-effort with a time limit, so an offline
   * page still draws (in the fallback font) instead of hanging.
   */
  function loadCanvasFonts(styles, timeoutMs = 4000) {
    if (!styles || !document.fonts?.load) return Promise.resolve();
    const specs = new Map();
    const add = (fontStyle, font, text) => {
      if (!font) return;
      const key = `${fontStyle || ''} 16px ${font}`;
      specs.set(key, (specs.get(key) || '') + (text || ''));
    };
    if (styles.isAdvancedMode && Array.isArray(styles.lines)) {
      styles.lines.forEach(l => add(l.fontStyle, l.font, l.text));
    } else {
      add(styles.fontStyle, styles.font, styles.text);
    }
    if (specs.size === 0) return Promise.resolve();
    const loads = fontStylesheetReady().then(() => Promise.all(
      Array.from(specs, ([spec, text]) =>
        document.fonts.load(spec, text || 'BESbswy').catch(() => {}))
    ));
    return Promise.race([loads, new Promise(resolve => setTimeout(resolve, timeoutMs))]);
  }

  /**
   * Load the web fonts the list is set in, for an export pressed before
   * they arrived. The page loads them by itself as it shows the list, but
   * not before their stylesheet is in, and until then document.fonts.ready
   * has nothing to wait for. Fonts of the computer need no wait.
   */
  function loadListFonts() {
    const sheet = document.getElementById('google-fonts-css')?.href || '';
    const isWebFont = font => sheet.includes(`family=${font.split(',')[0].replace(/'/g, '').trim().replace(/ /g, '+')}`);
    const text = elements.previewArea.textContent;
    const lines = Array.from(document.querySelectorAll('.export-controls .form-group[data-style-group]'), readTypeControls)
      .filter(({ font }) => font && isWebFont(font))
      .map(({ font, bold, italic }) => ({ font, text, fontStyle: `${italic ? 'italic' : 'normal'} ${bold ? 'bold' : 'normal'}` }));
    return loadCanvasFonts({ isAdvancedMode: true, lines });
  }

  /**
   * Wait for all <img> elements matching the selector to finish loading
   * and be ready for html2canvas to paint. Without this, an img whose
   * src was just set but whose bytes are still in-flight over the
   * network (or still decoding) appears in the html2canvas output as
   * an empty box, because html2canvas takes a synchronous snapshot and
   * a not-yet-decoded img has naturalWidth === 0.
   *
   * Three cases per image:
   *   1. Already loaded and valid -> resolve immediately.
   *   2. Already loaded but broken (complete but naturalWidth is 0,
   *      e.g. 404) -> resolve immediately, waiting longer won't help.
   *   3. Still loading -> prefer img.decode() where supported, which
   *      returns a Promise resolving when the image is decoded and
   *      ready to paint. Fall back to onload/onerror listeners on
   *      older browsers.
   *
   * A decode failure resolves silently rather than rejecting, so a
   * single broken image can't block the whole PDF export. A per-call
   * timeout race prevents a stuck image (e.g. a remote URL on a bad
   * connection) from hanging the export indefinitely.
   */
  function waitForImagesDecoded(selector, timeoutMs = 5000) {
    const imgs = Array.from(document.querySelectorAll(selector));
    const perImagePromises = imgs.map(img => {
      if (img.complete) {
        // Already loaded (whether valid or broken). Don't block on it.
        return Promise.resolve();
      }
      if (typeof img.decode === 'function') {
        return img.decode().catch(() => { /* decode failure is non-fatal */ });
      }
      return new Promise(resolve => {
        const cleanup = () => {
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onError);
        };
        const onLoad = () => { cleanup(); resolve(); };
        const onError = () => { cleanup(); resolve(); };
        img.addEventListener('load', onLoad);
        img.addEventListener('error', onError);
      });
    });
    const allSettled = Promise.all(perImagePromises);
    const timeout = new Promise(resolve => setTimeout(resolve, timeoutMs));
    return Promise.race([allSettled, timeout]);
  }

  /**
   * Loads an image from a URL
   */
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'Anonymous';
      // A remote cover that never answers would otherwise hold the whole
      // collage build open with no message; time out and let the usual
      // "these covers failed" path name it.
      const timer = setTimeout(() => {
        img.onload = img.onerror = null;
        img.src = '';
        reject(new Error('Image load timed out: ' + String(src).slice(0, 80)));
      }, CONFIG.IMAGE_LOAD_TIMEOUT_MS);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = (e) => { clearTimeout(timer); reject(e); };
      img.src = src;
    });
  }

  /**
   * Loads an image, trying the primary URL first and falling back to a secondary URL on failure.
   */
  function loadImageWithFallback(primarySrc, fallbackSrc) {
    return loadImage(primarySrc).catch(() => loadImage(fallbackSrc));
  }
  
  /**
   * Main collage generation function. Pass { announce: true } only for a
   * deliberate Create Cover press: every other caller is an automatic
   * rebuild (a text edit, a layout change, a star), and Folio praising
   * each of those repeated the same line several times a minute.
   */
  function generateCoverCollage(opts) {
    const announce = !!(opts && opts.announce);
    const thisGenId = ++_collageGenId;
    const button = elements.generateCoverButton;
    // User-facing label says "Creating..."; the function name
    // generateCoverCollage stays for code compatibility.
    setLoading(button, true, 'Creating...');
    
    const shouldStretchCovers = elements.stretchCoversToggle.checked;
    const selectedLayout = elements.collageLayoutSelector?.querySelector('.layout-option.selected')?.dataset.layout || 'classic';
    const titleBarPosition = elements.titleBarPosition?.value || 'classic';
    
    // Tilted layout specific settings
    const tiltDegree = parseFloat(elements.tiltDegree?.value ?? '-25');
    const tiltOffsetDirection = elements.tiltOffsetDirection?.value || 'vertical';
    // Cover Size slider is a percentage (50–110). Convert to the
    // 0.5–1.1 multiplier used by drawLayoutTilted. Default 100% =
    // 1.0 = no shrink; above 100 the covers grow.
    const tiltCoverSizePct = parseFloat(elements.tiltCoverSize?.value ?? '100');
    const tiltCoverSize = Math.max(0.5, Math.min(1.1, (isFinite(tiltCoverSizePct) ? tiltCoverSizePct : 100) / 100));
    
    // Read the active cover count (bifold 12 / 16 / 20, tri-fold 15 / 18)
    const collageCoverCount = getCollageCoverCount();
    const isExtended = BookUtils.countUsesExtraCovers(collageCoverCount);
    const maxCovers = collageCoverCount;

    // Gather books with covers that are marked for inclusion (only the
    // slots the format shows: a hidden title never reaches the cover)
    const booksWithCovers = BookUtils.getStarredBooksWithCovers(getFormatBooks());

    // Get cover sources from book block DOM elements (already loaded at large size)
    const bookBlockCovers = booksWithCovers.map(book => {
      const listItem = document.querySelector('.list-item[data-id="' + CSS.escape(book.key) + '"]');
      const img = listItem?.querySelector('.cover-uploader img');
      if (img && img.naturalWidth > 0) {
        return { domImg: img, label: book.title };
      }
      // Fallback: load from URL if DOM image not available
      return { large: BookUtils.getBookCoverUrl(book, 'L'), medium: BookUtils.getBookCoverUrl(book, 'M'), label: book.title };
    });

    // Get URLs from extra collage covers (only the bifold's 16 and 20 use them)
    const extraCoverUrls = isExtended
      ? extraCollageCovers
          .filter(ec => ec.coverData && !ec.coverData.includes('placehold.co'))
          .map(ec => ec.coverData)
      : [];

    // Combine all covers (up to max for current mode)
    const allCovers = [
      ...bookBlockCovers,
      ...extraCoverUrls.map(url => ({ large: url, medium: url, label: null }))
    ].slice(0, maxCovers);

    // Require exactly the active cover count
    const requiredCovers = collageCoverCount;

    if (allCovers.length < requiredCovers) {
      const starredCount = BookUtils.getStarredBooks(getFormatBooks()).length;
      const totalWithCovers = booksWithCovers.length + extraCoverUrls.length;
      const totalSelected = starredCount + (isExtended ? extraCollageCovers.length : 0);
      
      const missingStars = totalSelected < requiredCovers;
      if (missingStars) {
        showNotification(`Need ${requiredCovers} covers. Currently ${totalSelected} selected.`);
      } else {
        showNotification(`Need ${requiredCovers} covers with images. ${totalWithCovers} have covers.`);
      }
      // Folio: worried about missing covers (stars, or images for them)
      if (window.folio) window.folio.celebrate({
        state: 'worried',
        event: missingStars ? 'covers-needed' : 'cover-images-needed',
        returnAfter: 5000,
      });
      setLoading(button, false);
      return Promise.resolve();
    }
    
    // Use all gathered covers
    const coversToDraw = allCovers;
    
    const styles = getCoverTitleStyles();
    
    // Layout options object for all layouts
    const layoutOptions = {
      titleBarPosition,
      tiltDegree,
      tiltOffsetDirection,
      tiltCoverSize,
      jigsawSeed: _jigsawSeed,
      jigsawLines: elements.jigsawLinesToggle?.checked !== false,
      honeycombBackdrop: elements.honeycombBackdrop?.value || 'soft',
      honeycombFill: readHoneycombFill(styles),
      honeycombCoverSize: readHoneycombCoverSizePct() / 100,
      coverCount: coversToDraw.length
    };
    
    // Wait for fonts, then load images and draw. The chain is captured and
    // returned so callers (flushCollageRegen, undo/redo) can await the
    // render completing; _collageRegenPromise mirrors it as the live handle.
    // The canvas is made at once but inside the chain, so a device that
    // can't provide one gets the message below and its button back.
    let canvas = null;
    let ctx = null;
    const regenChain = new Promise(resolve => {
      ({ canvas, ctx } = createCollageCanvas());
      resolve();
    }).then(() => waitForFonts()).then(() => loadCanvasFonts(styles)).then(afterNextPaint).then(() => {
      return Promise.allSettled(coversToDraw.map(c => {
        if (c.domImg) return Promise.resolve(c.domImg);
        return loadImageWithFallback(c.large, c.medium);
      }));
    }).then(results => {
      // Discard stale result if a newer generation was started (e.g. undo/redo cancelled this one)
      if (thisGenId !== _collageGenId) return;

      // Every cover must load. The layouts size their grids from
      // images.length, so drawing with one missing left a hole in the
      // grid (or, at 12, fell back to a smaller one). Refuse instead and
      // keep whatever front cover is already there.
      const failed = coversToDraw.filter((c, i) => results[i].status !== 'fulfilled');
      if (failed.length > 0) {
        const names = failed.map(c => c.label ? `"${c.label}"` : 'an added cover');
        const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? `, and ${names.length - 3} more` : '');
        let what;
        if (failed.length > 1) what = `${failed.length} covers: ${shown}`;
        else if (failed[0].label) what = `the cover for ${shown}`;
        else what = 'one of the added covers';
        showNotification(`Couldn't load ${what}. Try again, or swap in a different cover.`, 'error');
        return;
      }
      const images = results.map(r => r.value);
      // Draw based on selected layout
      switch (selectedLayout) {
        case 'masonry':
          drawLayoutMasonry(ctx, canvas, images, styles, layoutOptions);
          break;
        case 'staggered':
          drawLayoutStaggered(ctx, canvas, images, styles, shouldStretchCovers, layoutOptions);
          break;
        case 'tilted':
          drawLayoutTilted(ctx, canvas, images, styles, shouldStretchCovers, layoutOptions);
          break;
        case 'honeycomb':
          drawLayoutHoneycomb(ctx, canvas, images, styles, layoutOptions);
          break;
        case 'jigsaw':
          drawLayoutJigsaw(ctx, canvas, images, styles, layoutOptions);
          break;
        case 'classic':
        default:
          // Check if shelves toggle is enabled for classic layout
          if (elements.showShelvesToggle?.checked) {
            drawLayoutBookshelf(ctx, canvas, images, styles, shouldStretchCovers, layoutOptions);
          } else {
            drawLayoutClassic(ctx, canvas, images, styles, shouldStretchCovers, layoutOptions);
          }
          break;
      }
      
      // Apply to front cover
      return encodeCanvasJpeg(canvas, 0.92).then(dataUrl => {
        if (thisGenId !== _collageGenId) return;
        const frontCoverImg = elements.frontCoverUploader.querySelector('img');
        frontCoverImg.src = dataUrl;
        frontCoverImg.dataset.isPlaceholder = "false";
        frontCoverImg.dataset.isAutoGenerated = "true";
        elements.frontCoverUploader.classList.add('has-image');
        debouncedSave();

        // Folio: excited about the collage, when someone asked for it
        if (announce && window.folio) window.folio.celebrate({
          state: 'excited', event: 'collage-generated',
        });
      });

    }).catch(err => {
      console.error('Cover generation failed:', err);
      showNotification('Could not create cover. Please try again.');
      // Folio: startled, then worried, by a collage that failed to draw
      // (a drawing error, not the network)
      if (window.folio) window.folio.celebrate({
        reaction: 'startle', state: 'worried', event: 'collage-failed',
        reactionDelay: 500, returnAfter: 5500,
      });
    }).finally(() => {
      setLoading(button, false);
      // Free the 3000x4800 canvas's ~58 MB backing store now rather than
      // whenever the garbage collector gets to it; back-to-back rebuilds
      // otherwise stack these up, which is what hits iOS canvas limits.
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      // Release the in-flight handle once this render settles, unless a
      // newer generation has already replaced it (then that one owns the
      // handle). Lets flushCollageRegen/undo tell when the collage caught up.
      if (_collageRegenPromise === regenChain) _collageRegenPromise = null;
    });
    _collageRegenPromise = regenChain;
    return regenChain;
  }

  /**
   * Draw title bar at a specific Y position
   */
  function drawTitleBarAt(ctx, styles, canvasWidth, yPosition) {
    const { wrapTextMultiline } = createTextWrapper(ctx);
    const availableTextWidth = Math.max(0, canvasWidth - 2 * styles.bgSideMarginPx - 2 * styles.padXPx);
    
    const processedLines = [];
    const defaultGapPx = 8 * (CONFIG.PDF_DPI / 72);
    
    if (!styles.isAdvancedMode) {
      if (!styles.text || styles.text.length === 0) {
        return { bgY: yPosition, bgH: 0 };
      }
      
      ctx.font = `${styles.fontStyle} ${styles.fontSizePx}px ${styles.font}, sans-serif`;
      const wrappedLines = wrapTextMultiline(styles.text, availableTextWidth);
      
      wrappedLines.forEach(wrappedText => {
        const m = ctx.measureText(wrappedText);
        const ascent = (m.actualBoundingBoxAscent !== undefined) ? m.actualBoundingBoxAscent : styles.fontSizePx * 0.8;
        const descent = (m.actualBoundingBoxDescent !== undefined) ? m.actualBoundingBoxDescent : styles.fontSizePx * 0.2;
        processedLines.push({
          text: wrappedText,
          font: styles.font,
          fontStyle: styles.fontStyle,
          sizePx: styles.fontSizePx,
          color: styles.color,
          ascent,
          descent,
          height: ascent + descent,
          spacingPx: defaultGapPx,
        });
      });
    } else {
      if (!styles.lines || styles.lines.length === 0) {
        return { bgY: yPosition, bgH: 0 };
      }
      
      styles.lines.forEach((lineData) => {
        ctx.font = `${lineData.fontStyle} ${lineData.sizePx}px ${lineData.font}, sans-serif`;
        const wrappedLines = wrapTextMultiline(lineData.text, availableTextWidth);
        
        wrappedLines.forEach((wrappedText, wrapIndex) => {
          const m = ctx.measureText(wrappedText);
          const ascent = (m.actualBoundingBoxAscent !== undefined) ? m.actualBoundingBoxAscent : lineData.sizePx * 0.8;
          const descent = (m.actualBoundingBoxDescent !== undefined) ? m.actualBoundingBoxDescent : lineData.sizePx * 0.2;
          processedLines.push({
            text: wrappedText,
            font: lineData.font,
            fontStyle: lineData.fontStyle,
            sizePx: lineData.sizePx,
            color: lineData.color,
            ascent,
            descent,
            height: ascent + descent,
            // Only apply spacing before the first wrapped segment of each line
            spacingPx: wrapIndex === 0 ? lineData.spacingPx : 0,
          });
        });
      });
    }
    
    if (processedLines.length === 0) {
      return { bgY: yPosition, bgH: 0 };
    }
    
    // Calculate total height with per-line spacing
    let textBlockHeight = 0;
    processedLines.forEach((line, i) => {
      if (i > 0) {
        textBlockHeight += line.spacingPx;
      }
      textBlockHeight += line.height;
    });
    
    const bgH = textBlockHeight + 2 * styles.padYPx;
    const bgX = styles.bgSideMarginPx;
    const bgY = yPosition;
    const bgW = canvasWidth - 2 * styles.bgSideMarginPx;
    
    if (styles.bgGradient) {
      const direction = styles.bgGradientDirection || 'to-bottom';
      let x0 = bgX, y0 = bgY, x1 = bgX, y1 = bgY + bgH;
      if (direction === 'to-top') {
        x0 = bgX; y0 = bgY + bgH; x1 = bgX; y1 = bgY;
      } else if (direction === 'to-right') {
        x0 = bgX; y0 = bgY; x1 = bgX + bgW; y1 = bgY;
      } else if (direction === 'to-left') {
        x0 = bgX + bgW; y0 = bgY; x1 = bgX; y1 = bgY;
      }
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, styles.bgColor);
      grad.addColorStop(1, styles.bgColor2);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = styles.bgColor;
    }
    ctx.fillRect(bgX, bgY, bgW, bgH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    const centerX = bgX + bgW / 2;
    let y = bgY + styles.padYPx;
    
    processedLines.forEach((line, i) => {
      if (i > 0) {
        y += line.spacingPx;
      }
      ctx.font = `${line.fontStyle} ${line.sizePx}px ${line.font}, sans-serif`;
      ctx.fillStyle = line.color;
      const baselineY = y + line.ascent;
      ctx.fillText(line.text.trim(), centerX, baselineY);
      y += line.height;
    });
    
    return { bgY, bgH };
  }
  
  /**
   * Layout: Classic Grid
   * Grid of covers with title bar at configurable position
   * Positions: top, classic, center, lower, bottom
   * Rows are flush with top and bottom edges
   * 12 covers = 3×4 (3 cols, 4 rows), 20 covers = 4×5 (4 cols, 5 rows)
   */
  function drawLayoutClassic(ctx, canvas, images, styles, shouldStretch, options = {}) {
    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    let position = options.titleBarPosition || 'classic';

    // `margin` is the gap around the title bar. Mutable so the 16-count
    // rescue below can grow it to absorb leftover vertical space.
    let margin = styles.outerMarginPx;
    const bookAspect = 0.75; // width / height
    
    // 12 covers = 3×4, 16 covers = 4×4, 20 covers = 4×5 (tri-fold: 15 = 3×5, 18 = 3×6)
    const { cols: numCols, rows: numRows, sideShare } = BookUtils.getClassicGrid(images.length);

    // Determine row distribution based on position
    let rowsAbove, rowsBelow;
    switch (position) {
      case 'top': rowsAbove = 0; rowsBelow = numRows; break;
      case 'classic': rowsAbove = 1; rowsBelow = numRows - 1; break;
      case 'center': 
        rowsAbove = Math.floor(numRows / 2); 
        rowsBelow = numRows - rowsAbove; 
        break;
      case 'lower': rowsAbove = numRows - 1; rowsBelow = 1; break;
      case 'bottom': rowsAbove = numRows; rowsBelow = 0; break;
      default: rowsAbove = 1; rowsBelow = numRows - 1;
    }
    
    // First, draw title bar to get actual height
    const { bgH } = drawTitleBarAt(ctx, styles, canvasWidth, 0);
    // Clear it - we'll redraw at correct position
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasWidth, bgH + 1);

    // No header: one run of rows down the whole page, with no room left for
    // a bar (it is drawn at the bottom, with nothing in it).
    const { classicNoHeaderAspect } = CONFIG.FORMATS[getFormat()];
    const closeUp = !bgH && !!classicNoHeaderAspect;
    if (closeUp) { position = 'bottom'; rowsAbove = numRows; rowsBelow = 0; }
    
    // Calculate actual number of vGutters used
    const numVGutters = (position === 'top' || position === 'bottom') ? (numRows - 1) : 
                        (rowsAbove > 0 ? rowsAbove - 1 : 0) + (rowsBelow > 0 ? rowsBelow - 1 : 0);
    
    // Calculate available space
    const marginCount = closeUp ? 0 : (position === 'top' || position === 'bottom') ? 1 : 2;
    const totalVerticalSpace = canvasHeight - bgH - marginCount * margin;
    
    // Gutter ratios
    const vGutterRatio = 0.08;
    const hGutterRatio = 0.12;
    
    // Calculate slot dimensions that fit BOTH horizontally and vertically
    // Vertical constraint: totalVerticalSpace = numRows * slotHeight + numVGutters * vGutter
    // where vGutter = slotHeight * vGutterRatio
    // totalVerticalSpace = numRows * slotHeight + numVGutters * slotHeight * vGutterRatio
    // totalVerticalSpace = slotHeight * (numRows + numVGutters * vGutterRatio)
    const slotHeightFromVertical = totalVerticalSpace / (numRows + numVGutters * vGutterRatio);
    const slotWidthFromVertical = slotHeightFromVertical * bookAspect;
    
    // Horizontal constraint: canvasWidth = numCols * slotWidth + (numCols + 1) * hGutter
    // where hGutter = slotWidth * hGutterRatio
    // canvasWidth = numCols * slotWidth + (numCols + 1) * slotWidth * hGutterRatio
    // canvasWidth = slotWidth * (numCols + (numCols + 1) * hGutterRatio)
    const slotWidthFromHorizontal = canvasWidth / (numCols + (numCols + 1) * hGutterRatio);
    const slotHeightFromHorizontal = slotWidthFromHorizontal / bookAspect;
    
    // Use the smaller of the two to ensure fit
    let slotWidth, slotHeight;
    if (slotWidthFromVertical <= slotWidthFromHorizontal) {
      slotWidth = slotWidthFromVertical;
      slotHeight = slotHeightFromVertical;
    } else {
      slotWidth = slotWidthFromHorizontal;
      slotHeight = slotHeightFromHorizontal;
    }

    // Horizontally-constrained rescue: if the slot hit its canvas-width
    // cap before it hit the vertical cap (16-count Classic is the only
    // count where this happens), let it grow toward the vertical ideal
    // by tightening horizontal gutters. This absorbs some of the
    // vertical leftover into slot size instead of dumping it all into
    // vGutter, which was making the rows look floaty at short title
    // bars. Stops growing when hGutter hits a minimum so covers never
    // touch. For 12 and 20 counts slotWidthFromVertical is already
    // <= slotWidthFromHorizontal so this branch is a no-op.
    if (slotWidthFromHorizontal < slotWidthFromVertical) {
      const minHGutter = 4 * (CONFIG.PDF_DPI / 72); // ~33 px at 600 DPI
      const maxSlotWidth = (canvasWidth - (numCols + 1) * minHGutter) / numCols;
      const grownSlotWidth = Math.min(slotWidthFromVertical, maxSlotWidth);
      if (grownSlotWidth > slotWidth) {
        slotWidth = grownSlotWidth;
        slotHeight = slotWidth / bookAspect;
      }
    }

    // Rows as wide as the page allows leave height over, with no bar to take
    // it: covers grow taller first, then the rows move apart.
    if (closeUp) slotHeight = Math.min(slotHeightFromVertical, slotWidth / classicNoHeaderAspect);

    // Calculate actual gutters
    let vGutter = slotHeight * vGutterRatio;
    const hGutter = (canvasWidth - numCols * slotWidth) / (numCols - 1 + 2 * sideShare);
    const sideGutter = hGutter * sideShare;

    // Balanced leftover redistribution (targets the 16-count case).
    // After the horizontal rescue above, there may still be vertical
    // space unaccounted for between the rows, the title bar, and its
    // margins. Split that leftover between inter-row vGutters and
    // title-bar margins.
    //
    // The split skews toward vGutters (60/40 instead of 50/50) so
    // 16-count Classic rows feel less tightly packed — per user
    // feedback the pre-skew balance left the rows visually cramped
    // against each other. The 60/40 ratio scales with the leftover
    // amount, so at short title bars (large leftover) the extra
    // breathing room is more pronounced; at tall title bars (small
    // leftover) the shift is subtle. For 12 and 20 counts the
    // leftover is ~0 (vertically-constrained slot fills exactly)
    // and the guard below skips entirely.
    if (numVGutters > 0 && marginCount > 0) {
      const availableHeight = canvasHeight - bgH;
      const usedHeight = numRows * slotHeight + numVGutters * vGutter + marginCount * margin;
      const leftover = availableHeight - usedHeight;
      if (leftover > 1) {
        const gutterShare = leftover * 0.6;
        const marginShare = leftover * 0.4;
        vGutter += gutterShare / numVGutters;
        margin += marginShare / marginCount;
      }
    } else if (numVGutters > 0) {
      // Fallback for exotic position/row counts where there are no
      // title bar margins to absorb half. Dump it all into vGutters.
      const usedHeight = numRows * slotHeight + numVGutters * vGutter;
      const leftover = totalVerticalSpace - usedHeight;
      if (leftover > 1) {
        vGutter += leftover / numVGutters;
      }
    }
    
    // Calculate title bar position based on uniform slot height
    let titleY;
    if (position === 'top') {
      titleY = 0;
    } else if (position === 'bottom') {
      titleY = canvasHeight - bgH;
    } else {
      // Middle positions: title bar comes after rowsAbove rows + margin
      const aboveHeight = rowsAbove * slotHeight + (rowsAbove > 0 ? (rowsAbove - 1) * vGutter : 0);
      titleY = aboveHeight + margin;
    }
    
    // Draw rows above title bar (flush at top)
    let imageIndex = 0;
    
    if (rowsAbove > 0) {
      let currentY = 0; // Start flush at top
      for (let row = 0; row < rowsAbove && imageIndex < images.length; row++) {
        for (let col = 0; col < numCols && imageIndex < images.length; col++) {
          const slotX = sideGutter + col * (slotWidth + hGutter);
          drawCoverImage(ctx, images[imageIndex], slotX, currentY, slotWidth, slotHeight, shouldStretch);
          imageIndex++;
        }
        currentY += slotHeight + vGutter;
      }
    }
    
    // Draw title bar at correct position
    drawTitleBarAt(ctx, styles, canvasWidth, titleY);
    
    // Draw rows below title bar (flush at bottom)
    if (rowsBelow > 0) {
      // Work backwards from bottom to ensure flush
      const belowTotalHeight = rowsBelow * slotHeight + (rowsBelow > 0 ? (rowsBelow - 1) * vGutter : 0);
      let currentY = canvasHeight - belowTotalHeight; // Start so last row ends at bottom
      
      for (let row = 0; row < rowsBelow && imageIndex < images.length; row++) {
        for (let col = 0; col < numCols && imageIndex < images.length; col++) {
          const slotX = sideGutter + col * (slotWidth + hGutter);
          drawCoverImage(ctx, images[imageIndex], slotX, currentY, slotWidth, slotHeight, shouldStretch);
          imageIndex++;
        }
        currentY += slotHeight + vGutter;
      }
    }
  }
  
  /**
   * Layout: Bookshelf
   * Grid of covers with shelf lines under each row
   * Title bar at configurable position
   * Rows are flush with top and bottom edges
   * 12 covers = 3×4 (3 cols, 4 rows), 20 covers = 4×5 (4 cols, 5 rows)
   */
  function drawLayoutBookshelf(ctx, canvas, images, styles, shouldStretch, options = {}) {
    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    let position = options.titleBarPosition || 'classic';
    
    const shelfLineWidth = 6 * (CONFIG.PDF_DPI / 72);
    const shelfColor = '#5D4037';
    const shelfOverhang = 20 * (CONFIG.PDF_DPI / 72);
    // `margin` is the gap around the title bar. Mutable so the 16-count
    // rescue below can grow it to absorb leftover vertical space.
    let margin = styles.outerMarginPx;

    const bookAspect = 0.75;
    
    // 12 covers = 3×4, 16 covers = 4×4, 20 covers = 4×5 (tri-fold: 15 = 3×5, 18 = 3×6)
    const { cols: numCols, rows: numRows, sideShare } = BookUtils.getClassicGrid(images.length);

    // Determine row distribution
    let rowsAbove, rowsBelow;
    switch (position) {
      case 'top': rowsAbove = 0; rowsBelow = numRows; break;
      case 'classic': rowsAbove = 1; rowsBelow = numRows - 1; break;
      case 'center':
        rowsAbove = Math.floor(numRows / 2);
        rowsBelow = numRows - rowsAbove;
        break;
      case 'lower': rowsAbove = numRows - 1; rowsBelow = 1; break;
      case 'bottom': rowsAbove = numRows; rowsBelow = 0; break;
      default: rowsAbove = 1; rowsBelow = numRows - 1;
    }
    
    // First, draw title bar to get actual height
    const { bgH } = drawTitleBarAt(ctx, styles, canvasWidth, 0);
    // Clear it - we'll redraw at correct position
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasWidth, bgH + 1);

    // No header: no room left for a bar (see drawLayoutClassic).
    const { classicNoHeaderAspect } = CONFIG.FORMATS[getFormat()];
    const closeUp = !bgH && !!classicNoHeaderAspect;
    if (closeUp) { position = 'bottom'; rowsAbove = numRows; rowsBelow = 0; }
    
    // All rows have shelves underneath
    const numShelves = numRows;
    const totalShelfHeight = numShelves * shelfLineWidth;
    
    // Calculate actual number of vGutters used
    const numVGutters = (position === 'top' || position === 'bottom') ? (numRows - 1) : 
                        (rowsAbove > 0 ? rowsAbove - 1 : 0) + (rowsBelow > 0 ? rowsBelow - 1 : 0);
    
    // Calculate available space
    const marginCount = closeUp ? 0 : (position === 'top' || position === 'bottom') ? 1 : 2;
    const totalVerticalSpace = canvasHeight - bgH - marginCount * margin - totalShelfHeight;
    
    // Gutter ratios
    const vGutterRatio = 0.05;
    const hGutterRatio = 0.12;
    
    // Calculate slot dimensions that fit BOTH horizontally and vertically
    const slotHeightFromVertical = totalVerticalSpace / (numRows + numVGutters * vGutterRatio);
    const slotWidthFromVertical = slotHeightFromVertical * bookAspect;
    
    const slotWidthFromHorizontal = canvasWidth / (numCols + (numCols + 1) * hGutterRatio);
    const slotHeightFromHorizontal = slotWidthFromHorizontal / bookAspect;
    
    // Use the smaller to ensure fit
    let slotWidth, slotHeight;
    if (slotWidthFromVertical <= slotWidthFromHorizontal) {
      slotWidth = slotWidthFromVertical;
      slotHeight = slotHeightFromVertical;
    } else {
      slotWidth = slotWidthFromHorizontal;
      slotHeight = slotHeightFromHorizontal;
    }

    // Horizontally-constrained rescue for 16-count (see drawLayoutClassic
    // for the full rationale). Same mechanism: let the slot grow toward
    // the vertical ideal by tightening hGutter, stopping at a minimum
    // so covers don't touch. No-op for 12 and 20 counts.
    if (slotWidthFromHorizontal < slotWidthFromVertical) {
      const minHGutter = 4 * (CONFIG.PDF_DPI / 72); // ~33 px at 600 DPI
      const maxSlotWidth = (canvasWidth - (numCols + 1) * minHGutter) / numCols;
      const grownSlotWidth = Math.min(slotWidthFromVertical, maxSlotWidth);
      if (grownSlotWidth > slotWidth) {
        slotWidth = grownSlotWidth;
        slotHeight = slotWidth / bookAspect;
      }
    }
    if (closeUp) slotHeight = Math.min(slotHeightFromVertical, slotWidth / classicNoHeaderAspect);

    let vGutter = slotHeight * vGutterRatio;
    const hGutter = (canvasWidth - numCols * slotWidth) / (numCols - 1 + 2 * sideShare);
    const sideGutter = hGutter * sideShare;

    // Balanced leftover redistribution (see drawLayoutClassic for the
    // full rationale). Split any remaining vertical space between
    // inter-row vGutters and title-bar margins. Uses the same 60/40
    // skew toward vGutters as Classic does, so 16-count Bookshelf
    // rows feel less tightly packed to match. Shelves are added to
    // usedHeight here since they're a real vertical cost (each row
    // pairs its slot with a shelf underneath). No-op for 12 and 20
    // counts.
    if (numVGutters > 0 && marginCount > 0) {
      const availableHeight = canvasHeight - bgH;
      const usedHeight = numRows * slotHeight + numVGutters * vGutter + marginCount * margin + totalShelfHeight;
      const leftover = availableHeight - usedHeight;
      if (leftover > 1) {
        const gutterShare = leftover * 0.6;
        const marginShare = leftover * 0.4;
        vGutter += gutterShare / numVGutters;
        margin += marginShare / marginCount;
      }
    } else if (numVGutters > 0) {
      // Fallback for exotic positions with no title bar margins.
      const usedHeight = numRows * slotHeight + numVGutters * vGutter;
      const leftover = totalVerticalSpace - usedHeight;
      if (leftover > 1) {
        vGutter += leftover / numVGutters;
      }
    }

    // Helper to draw a row with shelf (handles partial rows)
    const standOnShelf = CONFIG.FORMATS[getFormat()].coversStandOnShelf;
    let globalImageIndex = 0;
    const drawRowWithShelf = (rowY, height) => {
      const coversInRow = Math.min(numCols, images.length - globalImageIndex);
      for (let col = 0; col < coversInRow; col++) {
        const slotX = sideGutter + col * (slotWidth + hGutter);
        const img = images[globalImageIndex];
        // Unstretched, a square or wide cover is shorter than its slot:
        // give it a slot of its own height, down on the shelf.
        const h = standOnShelf && !shouldStretch ? Math.min(height, slotWidth * img.height / img.width) : height;
        drawCoverImage(ctx, img, slotX, rowY + (height - h), slotWidth, h, shouldStretch);
        globalImageIndex++;
      }
      // Shelf under the row
      const shelfY = rowY + height;
      ctx.fillStyle = shelfColor;
      ctx.fillRect(sideGutter - shelfOverhang, shelfY, canvasWidth - 2 * sideGutter + 2 * shelfOverhang, shelfLineWidth);
    };
    
    // Calculate title bar position based on uniform slot height
    let titleY;
    if (position === 'top') {
      titleY = 0;
    } else if (position === 'bottom') {
      titleY = canvasHeight - bgH;
    } else {
      // Middle positions: title bar comes after rowsAbove rows (each with book + shelf) + vGutters + margin
      const aboveHeight = rowsAbove * (slotHeight + shelfLineWidth) + (rowsAbove > 0 ? (rowsAbove - 1) * vGutter : 0);
      titleY = aboveHeight + margin;
    }
    
    // Draw rows above title bar (flush at top)
    if (rowsAbove > 0) {
      let currentY = 0; // Start flush at top
      for (let row = 0; row < rowsAbove && globalImageIndex < images.length; row++) {
        drawRowWithShelf(currentY, slotHeight);
        currentY += slotHeight + shelfLineWidth + vGutter;
      }
    }
    
    // Draw title bar at correct position
    drawTitleBarAt(ctx, styles, canvasWidth, titleY);
    
    // Draw rows below title bar (flush at bottom)
    if (rowsBelow > 0) {
      // Work backwards from bottom to ensure flush
      const belowTotalHeight = rowsBelow * (slotHeight + shelfLineWidth) + (rowsBelow > 0 ? (rowsBelow - 1) * vGutter : 0);
      let currentY = canvasHeight - belowTotalHeight;
      
      for (let row = 0; row < rowsBelow && globalImageIndex < images.length; row++) {
        drawRowWithShelf(currentY, slotHeight);
        currentY += slotHeight + shelfLineWidth + vGutter;
      }
    }
  }
  
  /**
   * Layout: Staggered
   * Brick pattern with gutters, every row fills edge-to-edge (covers bleed off edges)
   * Title bar at configurable position
   * Rows are flush with top and bottom edges
   * 12 covers = 4 rows (3 per row), 20 covers = 5 rows (4 per row)
   */
  function drawLayoutStaggered(ctx, canvas, images, styles, shouldStretch, options = {}) {
    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    const position = options.titleBarPosition || 'center';

    const planned = CONFIG.FORMATS[getFormat()].staggered;
    if (planned) {
      drawPlannedCollage(ctx, canvas, images, styles, page => BookUtils.planStaggered({ ...page, ...planned, position }), shouldStretch);
      return;
    }
    
    const bookAspect = 0.667;
    const hGutter = 6 * (CONFIG.PDF_DPI / 72);
    const vGutter = 6 * (CONFIG.PDF_DPI / 72);
    const titleGutter = 8 * (CONFIG.PDF_DPI / 72);
    
    // Dynamic rows: 4 for 12 covers, 5 for 16 or 20 covers.
    // 16-count uses 5 rows (like 20) so the rows are denser and the
    // visual reads more like the higher-count mode the user wanted.
    const coverCount = images.length;
    const numRows = coverCount <= CONFIG.MIN_COVERS_FOR_COLLAGE ? 4 : 5;
    
    // Determine row distribution
    let rowsAbove, rowsBelow;
    switch (position) {
      case 'top': rowsAbove = 0; rowsBelow = numRows; break;
      case 'classic': rowsAbove = 1; rowsBelow = numRows - 1; break;
      case 'center': 
        rowsAbove = Math.floor(numRows / 2); 
        rowsBelow = numRows - rowsAbove; 
        break;
      case 'lower': rowsAbove = numRows - 1; rowsBelow = 1; break;
      case 'bottom': rowsAbove = numRows; rowsBelow = 0; break;
      default: rowsAbove = Math.floor(numRows / 2); rowsBelow = numRows - rowsAbove;
    }
    
    // Calculate offset per row to ensure all covers appear.
    // Floor instead of ceil matters for 16-count specifically: with
    // ceil(16/5)=4, row 4's offset (4*4=16) wraps to 0, making rows
    // 0 and 4 identical. With floor(16/5)=3 the offsets are 0,3,6,9,12
    // — all distinct mod 16. For 12 and 20 counts floor == ceil
    // (integer division: 12/4=3, 20/5=4), so this is a no-op.
    const imageOffsetPerRow = Math.floor(images.length / numRows);
    
    // Helper to draw a row filling edge-to-edge with partial covers bleeding off both edges
    const drawBrickRow = (y, h, useOffset, imgOffset) => {
      if (shouldStretch) {
        // === LEGACY STRETCHED PATH ===
        // Uniform cover width (h * bookAspect), fixed count, centered
        // with optional stagger offset. Unchanged from pre-feature.
        const w = h * bookAspect;
        const spacing = w + hGutter;

        const coversNeeded = Math.ceil(canvasWidth / spacing) + 2;
        const totalWidth = coversNeeded * w + (coversNeeded - 1) * hGutter;

        let startX = (canvasWidth - totalWidth) / 2;
        if (useOffset) {
          startX -= spacing / 2;
        }

        for (let i = 0; i < coversNeeded; i++) {
          const imgIdx = (imgOffset + i) % images.length;
          const x = startX + i * spacing;
          drawCoverImage(ctx, images[imgIdx], x, y, w, h, shouldStretch);
        }
      } else {
        // === MASONRY-PACK PATH ===
        //
        // --- TUNING NOTES ------------------------------------------------
        // If a library gives feedback on how the masonry-pack mode looks
        // in Staggered, these are the knobs worth touching (in order of
        // likelihood):
        //
        // hGutter (6pt, near top of drawLayoutStaggered): horizontal
        //   spacing between packed covers in a row. Tighten to 3-4pt for
        //   a denser "pinboard" feel; loosen to 8-10pt for more breathing
        //   room.
        //
        // Left bleed start (`cursor = -h`): one row-height of bleed past
        //   the left edge. Tighten to `-h * 0.5` to pull the leftmost
        //   cover onto the canvas; loosen to `-h * 1.5` for more bleed.
        //
        // Right bleed end (`canvasWidth + h`): same idea on the right.
        //   Both edges should usually be adjusted symmetrically.
        //
        // maxIterPerRow (200): safety cap, not a tuning knob. Only trips
        //   if the dimension fallback fails, which shouldn't happen in
        //   practice.
        //
        // The motivating use case is children's / YA collections where
        // cover aspect ratios vary widely (square picture books, tall
        // middle-grade paperbacks, slim YA). Adult fiction lists with
        // uniform trade-paperback covers will look nearly identical to
        // stretch-on mode. Staggered in particular tends to look better
        // with stretch-on for uniform-aspect collections; the masonry
        // path is mainly valuable when cover sizes vary.
        // ------------------------------------------------------------------
        //
        // Each cover in the row has a variable width derived from its
        // natural aspect ratio; row height stays uniform at h. Alternate
        // rows get a half-cover-width stagger offset to preserve the
        // brick pattern. Covers bleed off left and right edges via a
        // cursor-based loop.
        //
        // Cycling logic (imgOffset + i pattern) is preserved identically
        // from the stretched path above: cover at position i in the row
        // is the same book regardless of stretch mode — just packed
        // tighter with aspect-ratio-preserving width.
        const fallbackW = h * bookAspect;
        let cursor = -h; // one row-height of bleed past the left edge
        // Apply a half-cover-width offset on alternate rows to
        // preserve the brick-pattern stagger, even with variable-
        // width masonry covers. Uses the uniform slot width
        // (h * bookAspect) as the offset basis — same as the
        // stretch path — since per-cover widths vary.
        if (useOffset) {
          cursor -= (fallbackW + hGutter) / 2;
        }
        let i = 0;
        const maxIterPerRow = 200;

        while (cursor < canvasWidth + h && i < maxIterPerRow) {
          const imgIdx = (imgOffset + i) % images.length;
          const img = images[imgIdx];

          // Per-cover width from natural aspect ratio. Defensive fallback
          // to fallbackW if the image isn't loaded or has zero natural
          // dimensions — prevents infinite loops on pathological covers.
          let drawW;
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            drawW = h * (img.naturalWidth / img.naturalHeight);
          } else {
            drawW = fallbackW;
          }
          if (!(drawW > 0)) drawW = fallbackW;

          // drawW was computed to match the cover's natural aspect at row
          // height h, so stretch-to-fit into (drawW, h) is equivalent to
          // aspect-fit. Pass shouldStretch=true here so drawCoverImage
          // uses the cheap 4-arg draw path and the fallback-on-missing
          // branch still fires for unloaded images.
          drawCoverImage(ctx, img, cursor, y, drawW, h, true);

          cursor += drawW + hGutter;
          i++;
        }
      }
    };
    
    // First, draw title bar to get actual height
    const { bgH } = drawTitleBarAt(ctx, styles, canvasWidth, 0);
    // Clear it - we'll redraw at correct position
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasWidth, bgH + 1);
    
    // Calculate actual number of vGutters used
    const numVGutters = (position === 'top' || position === 'bottom') ? (numRows - 1) : 
                        (rowsAbove > 0 ? rowsAbove - 1 : 0) + (rowsBelow > 0 ? rowsBelow - 1 : 0);
    
    // Calculate uniform slot height based on actual bgH and vGutter count
    const marginCount = (position === 'top' || position === 'bottom') ? 1 : 2;
    const totalRowSpace = canvasHeight - bgH - marginCount * titleGutter;
    const uniformSlotHeight = (totalRowSpace - numVGutters * vGutter) / numRows;
    
    // Calculate title bar position based on uniform slot height
    let titleY;
    if (position === 'top') {
      titleY = 0;
    } else if (position === 'bottom') {
      titleY = canvasHeight - bgH;
    } else {
      // Middle positions: title bar comes after rowsAbove rows + titleGutter
      const aboveHeight = rowsAbove * uniformSlotHeight + (rowsAbove > 0 ? (rowsAbove - 1) * vGutter : 0);
      titleY = aboveHeight + titleGutter;
    }
    
    // Draw rows above title bar (flush at top)
    let globalRowIndex = 0;
    let imageOffset = 0;
    
    if (rowsAbove > 0) {
      let currentY = 0; // Start flush at top
      for (let row = 0; row < rowsAbove; row++) {
        const shouldOffset = globalRowIndex % 2 === 1;
        drawBrickRow(currentY, uniformSlotHeight, shouldOffset, imageOffset);
        imageOffset += imageOffsetPerRow;
        globalRowIndex++;
        currentY += uniformSlotHeight + vGutter;
      }
    }
    
    // Draw title bar at correct position
    drawTitleBarAt(ctx, styles, canvasWidth, titleY);
    
    // Draw rows below title bar (flush at bottom)
    if (rowsBelow > 0) {
      // Work backwards from bottom to ensure flush
      const belowTotalHeight = rowsBelow * uniformSlotHeight + (rowsBelow > 0 ? (rowsBelow - 1) * vGutter : 0);
      let currentY = canvasHeight - belowTotalHeight; // Start so last row ends at bottom
      
      for (let row = 0; row < rowsBelow; row++) {
        const shouldOffset = globalRowIndex % 2 === 1;
        drawBrickRow(currentY, uniformSlotHeight, shouldOffset, imageOffset);
        imageOffset += imageOffsetPerRow;
        globalRowIndex++;
        currentY += uniformSlotHeight + vGutter;
      }
    }
  }
  
  /**
   * Layout: Tilted
   * A staggered grid rotated at configurable angle, with partial covers
   * bleeding off edges to fill the white space created by rotation.
   * Stagger direction can be vertical (columns offset) or horizontal (rows offset).
   * Title bar draws ON TOP with white margin background.
   */
  function drawLayoutTilted(ctx, canvas, images, styles, shouldStretch, options = {}) {
    const coverShare = CONFIG.FORMATS[getFormat()].tiltedCoverShare;
    if (coverShare) {
      drawTiltedPlan(ctx, canvas, images, styles, shouldStretch, options, coverShare);
      return;
    }

    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    const position = options.titleBarPosition || 'center';
    
    const bookAspect = 0.667;
    
    // Rotation angle from options (negative = counter-clockwise)
    const rotationDeg = options.tiltDegree ?? -25;
    const rotationRad = rotationDeg * (Math.PI / 180);
    const cosA = Math.cos(rotationRad);
    const sinA = Math.sin(rotationRad);
    
    // Offset direction from options
    const offsetDirection = options.tiltOffsetDirection || 'vertical';
    
    // Gutters
    const hGutter = 6 * (CONFIG.PDF_DPI / 72);
    const vGutter = 6 * (CONFIG.PDF_DPI / 72);
    const titleGutter = 8 * (CONFIG.PDF_DPI / 72);
    
    // Get actual title bar height first
    const { bgH } = drawTitleBarAt(ctx, styles, canvasWidth, 0);
    // Clear it - we'll redraw at correct position after covers
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasWidth, bgH + 1);
    
    // Calculate title bar Y position based on position setting using actual bgH
    let titleY;
    switch (position) {
      case 'top':
        titleY = 0;
        break;
      case 'classic':
        // About 1/4 down from top
        titleY = (canvasHeight - bgH) * 0.25;
        break;
      case 'center':
        titleY = (canvasHeight - bgH) / 2;
        break;
      case 'lower':
        // About 3/4 down from top
        titleY = (canvasHeight - bgH) * 0.75;
        break;
      case 'bottom':
        titleY = canvasHeight - bgH;
        break;
      default:
        titleY = (canvasHeight - bgH) / 2;
    }
    
    // Calculate cover size.
    //
    // The base formula sizes slots to fill two "sections" (above and
    // below the title bar) with 2.5 rows each. tiltedShrinkFactor is
    // a uniform post-scale that tightens every cover in both
    // dimensions — 0.95 = 5% smaller per dimension (~9.75% smaller
    // in area), 1.0 = full size. The user exposes this as a "Cover
    // Size (%)" setting in the Tilted Layout Settings panel (50–110
    // percent, default 100). Shrinking can help maximize the number
    // of unique books visible in the rotated grid since smaller
    // slots mean more cells fit on screen at a given tilt angle.
    // Applies uniformly across 12/16/20 counts and all title bar
    // positions.
    const sectionHeight = (canvasHeight - bgH - 2 * titleGutter) / 2;
    const rowsPerSection = 2.5;
    const tiltedShrinkFactor = (typeof options.tiltCoverSize === 'number' && options.tiltCoverSize > 0)
      ? options.tiltCoverSize
      : 1.0;
    const slotHeight = ((sectionHeight - (rowsPerSection - 1) * vGutter) / rowsPerSection) * tiltedShrinkFactor;
    const slotWidth = slotHeight * bookAspect;
    
    // Spacing between cover centers
    const hStep = slotWidth + hGutter;
    const vStep = slotHeight + vGutter;
    
    // Stagger offset (half a cover dimension)
    const staggerOffset = (offsetDirection === 'vertical') ? vStep / 2 : hStep / 2;
    
    // Center of canvas (rotation pivot point)
    const centerX = canvasWidth / 2;
    const centerY = canvasHeight / 2;
    
    // Helper: rotate a point around canvas center
    const rotatePoint = (x, y) => {
      const dx = x - centerX;
      const dy = y - centerY;
      return {
        x: centerX + dx * cosA - dy * sinA,
        y: centerY + dx * sinA + dy * cosA
      };
    };
    
    // Helper: check if a rotated rectangle intersects the canvas. The
    // optional w / h parameters override the default fixed slot
    // dimensions — used by the masonry-pack path, where each cover has
    // its own aspect-ratio-preserving size. Without per-cover dims,
    // wide covers (drawW > slotWidth) near the left/right edges get
    // mis-culled because the check sees a narrower fake bbox than the
    // cover actually occupies on the canvas.
    const coverIntersectsBand = (cx, cy, bandTop, bandBottom, w, h) => {
      const hw = (w !== undefined ? w : slotWidth) / 2;
      const hh = (h !== undefined ? h : slotHeight) / 2;
      const corners = [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh }
      ].map(c => ({
        x: cx + c.x * cosA - c.y * sinA,
        y: cy + c.x * sinA + c.y * cosA
      }));

      const minY = Math.min(...corners.map(c => c.y));
      const maxY = Math.max(...corners.map(c => c.y));
      const minX = Math.min(...corners.map(c => c.x));
      const maxX = Math.max(...corners.map(c => c.x));

      return maxX > 0 && minX < canvasWidth && maxY > bandTop && minY < bandBottom;
    };
    
    // Helper: draw a cover at rotated position
    const drawRotatedCover = (img, cx, cy) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotationRad);
      
      if (img && img.complete && img.naturalWidth > 0) {
        if (shouldStretch) {
          ctx.drawImage(img, -slotWidth / 2, -slotHeight / 2, slotWidth, slotHeight);
        } else {
          const imgAspect = img.naturalWidth / img.naturalHeight;
          const slotAspect = slotWidth / slotHeight;
          let drawW, drawH;
          
          if (imgAspect > slotAspect) {
            drawW = slotWidth;
            drawH = slotWidth / imgAspect;
          } else {
            drawH = slotHeight;
            drawW = slotHeight * imgAspect;
          }
          
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        }
      } else {
        ctx.fillStyle = '#ddd';
        ctx.fillRect(-slotWidth / 2, -slotHeight / 2, slotWidth, slotHeight);
      }
      
      ctx.restore();
    };
    
    // Calculate grid size needed to cover canvas after rotation. The
    // multiplier was 0.8 historically; bumped to 1.0 because at 0.8
    // some configurations (especially small tilt angles + large covers)
    // left visible gaps near the rotated corners where the grid didn't
    // extend far enough. 1.0 means the grid half-extent equals the
    // canvas diagonal, which guarantees coverage at any rotation. If
    // bleed ever feels excessive on a particular collection, tighten
    // back toward 0.8; if you see gaps, push past 1.0.
    const canvasDiag = Math.sqrt(canvasWidth * canvasWidth + canvasHeight * canvasHeight);
    const gridExtent = canvasDiag * 1.0;

    // numCols sized from gridExtent so the grid is wide enough to cover
    // the canvas after rotation.
    //
    // numRows is sized from gridExtent the same way, then rounded UP
    // to a multiple of 12. Without the round-up, a fixed numRows = 12
    // leaves a small triangular gap at the rotated corners when
    // tiltCoverSize is below ~79% at 45° tilt (the slot height shrinks
    // and 12 rows of vStep no longer reach the canvas corners). With
    // the round-up, numRows / 2 is always a multiple of 6 — the LCM
    // of the row cycle lengths used in getImageForCell (3 for 12-count,
    // 4 for 16-count vertical/sequential, 6 for 16-count center and
    // 20-count horizontal). That keeps the row sitting at canvas
    // center on rowMod 0 for every cycle, preserving the
    // "doubled-row groups frame the title bar" alignment the
    // 16/20-count center-horizontal patterns were tuned for.
    //
    // The round-up adds at most 11 rows beyond what the dynamic ceil
    // would give. coverIntersectsBand cheaply rejects any of those
    // that fall off-canvas after rotation, so the cost is just the
    // iteration.
    //
    // numCols stays a plain ceil — col cycle lengths are 4/5/20 (LCM
    // 20) but the original numCols was always dynamic, so no pattern
    // depends on a fixed col-at-center alignment.
    const numCols = Math.ceil(gridExtent * 2 / hStep) + 2;
    const baseRows = Math.ceil(gridExtent * 2 / vStep) + 2;
    const numRows = Math.ceil(baseRows / 12) * 12;
    
    // Grid origin (top-left of virtual unrotated grid, centered on canvas)
    const gridOriginX = centerX - (numCols * hStep) / 2;
    const gridOriginY = centerY - (numRows * vStep) / 2;
    
    // Deterministic image selection based on cover count, offset
    // direction, and title bar position. 16-count and 20-count share
    // the same overall shape: a sequential pattern for horizontal
    // non-center, a doubled-row pattern for horizontal center, and a
    // col-shuffled pattern for vertical. The only differences are
    // books-per-row (4 for 16-count, 5 for 20-count) and the choice
    // to use 12-count-style vertical for 16-count. 12-count has its
    // own 3×4 patterns. The outer `% totalImages` wrap at the bottom
    // is a defensive safety net.
    const totalImages = images.length;
    const useRegularSequential = (totalImages === CONFIG.MAX_COVERS_FOR_COLLAGE || totalImages === 16)
      && position !== 'center'
      && offsetDirection === 'horizontal';

    const getImageForCell = (row, col) => {
      let idx;
      // Sequential row-group order for 16 and 20 count horizontal
      // non-center. 4 rows of N books (N=5 for 20-count, N=4 for
      // 16-count) cycle through the full list, then the pattern
      // repeats every 4 rows. For 16-count specifically, add a
      // period-3 coprime col offset so row 0 and row 4 contain the
      // same 4 books in a DIFFERENT order, extending the visual
      // cycle from 4 rows to LCM(4,3)=12 rows. 20-count doesn't
      // need the offset (5 books per row is enough variety for the
      // visible row count in Tilted).
      if (useRegularSequential) {
        const booksPerRow = totalImages === CONFIG.MAX_COVERS_FOR_COLLAGE ? 5 : 4;
        const rowGroup = (row % 4) * booksPerRow;
        const colOffset = totalImages === 16 ? row % 3 : 0;
        idx = rowGroup + ((col + colOffset) % booksPerRow);
      } else if (totalImages <= CONFIG.MIN_COVERS_FOR_COLLAGE) {
        // 12-count: 3 row groups of 4 horizontal, or 4 col groups of
        // 3 vertical.
        if (offsetDirection === 'horizontal') {
          const rowGroup = (row % 3) * 4;
          idx = rowGroup + (col % 4);
        } else {
          const colGroup = (col % 4) * 3;
          const rowOffset = col % 3;
          idx = colGroup + ((row + rowOffset) % 3);
        }
      } else if (totalImages === 16 && offsetDirection === 'vertical') {
        // 16-count vertical (any position): 12-count-style col-group
        // pattern, adapted with 4-book col groups and period-3 row
        // offset (coprime). Kept from the previous revision — the
        // user explicitly asked for vertical to stay on 12-count-style
        // loop while horizontal moves to 20-count-style.
        const colGroup = (col % 4) * 4;
        const rowOffset = col % 3;
        idx = colGroup + ((row + rowOffset) % 4);
      } else if (totalImages === 16) {
        // 16-count horizontal CENTER position: adapted from the
        // 20-count center-horizontal doubled 6-row pattern, with
        // 4-book row groups instead of 5. Double-visibility rows
        // land on the same visible bands around the title bar to
        // keep the primary books in the reader's eye.
        //   rowMod 0,2 → books 0-3  (double)
        //   rowMod 1   → books 4-7
        //   rowMod 3,5 → books 8-11 (double)
        //   rowMod 4   → books 12-15
        // Repeats every 6 rows.
        const rowMod = row % 6;
        let rowGroup;
        if (rowMod === 0 || rowMod === 2) {
          rowGroup = 0;   // books 0-3
        } else if (rowMod === 1) {
          rowGroup = 4;   // books 4-7
        } else if (rowMod === 3 || rowMod === 5) {
          rowGroup = 8;   // books 8-11
        } else {
          rowGroup = 12;  // books 12-15
        }
        idx = rowGroup + (col % 4);
      } else {
        // 20-image logic
        if (offsetDirection === 'horizontal') {
          // Pattern for maximum visibility:
          // Row 0,2: books 0-4 (1-5)
          // Row 1: books 5-9 (6-10)
          // Row 3,5: books 10-14 (11-15)
          // Row 4: books 15-19 (16-20)
          // Repeats every 6 rows
          const rowMod = row % 6;
          let rowGroup;
          if (rowMod === 0 || rowMod === 2) {
            rowGroup = 0;  // books 0-4
          } else if (rowMod === 1) {
            rowGroup = 5;  // books 5-9
          } else if (rowMod === 3 || rowMod === 5) {
            rowGroup = 10; // books 10-14
          } else {
            rowGroup = 15; // books 15-19
          }
          idx = rowGroup + (col % 5);
        } else {
          // Vertical: each column cycles through 4 books
          // 5 column groups to show all 20: 0-3, 4-7, 8-11, 12-15, 16-19
          // Add cycle offset to prevent same book appearing in repeated columns
          const cycleNum = Math.floor(col / 5);
          const colGroup = (col % 5) * 4;  // 0, 4, 8, 12, 16
          const rowOffset = (col % 4 + cycleNum * 2) % 4;
          idx = colGroup + ((row + rowOffset) % 4);
        }
      }
      // Defensive wrap: every branch above is supposed to return an
      // in-bounds index, but clamp anyway in case a future count is
      // added that slips through. Double-modulo handles any edge case
      // where idx could theoretically go negative.
      return ((idx % totalImages) + totalImages) % totalImages;
    };
    
    // === DRAW FULL GRID ===
    // Draw everything, title bar will cover the appropriate region.
    //
    // Branch:
    //   shouldStretch === true  → fixed-slot grid with stagger (legacy path,
    //                             byte-for-byte identical to pre-feature)
    //   shouldStretch === false → masonry-pack: columns (vertical offset) or
    //                             rows (horizontal offset) packed with
    //                             aspect-ratio-preserving cover dimensions.
    //                             Stagger offsets are dropped in this mode
    //                             (pure masonry look), individual tilt
    //                             rotation is preserved, books cycle
    //                             monotonically, covers bleed off edges.
    const masonryMode = !shouldStretch;
    if (!masonryMode) {
      for (let row = 0; row < numRows; row++) {
        for (let col = 0; col < numCols; col++) {
          let gridX, gridY;

          if (offsetDirection === 'vertical') {
            // Vertical stagger: odd COLUMNS shift down
            const isOddCol = col % 2 === 1;
            const colStagger = isOddCol ? staggerOffset : 0;
            gridX = gridOriginX + col * hStep + slotWidth / 2;
            gridY = gridOriginY + row * vStep + colStagger + slotHeight / 2;
          } else {
            // Horizontal stagger: odd ROWS shift right
            const isOddRow = row % 2 === 1;
            const rowStagger = isOddRow ? staggerOffset : 0;
            gridX = gridOriginX + col * hStep + rowStagger + slotWidth / 2;
            gridY = gridOriginY + row * vStep + slotHeight / 2;
          }

          const rotated = rotatePoint(gridX, gridY);

          // Draw if cover intersects the canvas at all
          if (coverIntersectsBand(rotated.x, rotated.y, -slotHeight, canvasHeight + slotHeight)) {
            const imgIdx = getImageForCell(row, col) % images.length;
            drawRotatedCover(images[imgIdx], rotated.x, rotated.y);
          }
        }
      }
    } else {
      // === MASONRY-PACK MODE ===
      //
      // --- TUNING NOTES --------------------------------------------------
      // If a library gives feedback on how the masonry-pack mode looks in
      // Tilted, these are the knobs worth touching (in order of likelihood):
      //
      // gridExtent factor (see `canvasDiag * 1.0` a few dozen lines up):
      //   controls how far past canvas edges the pattern extends. It was
      //   0.8 until gaps showed at the rotated corners; tighten back
      //   toward 0.8 if bleed feels excessive on a particular collection,
      //   push past 1.0 if gaps reappear.
      //
      // hGutter / vGutter (6pt, near top of function): horizontal and
      //   vertical spacing between packed covers. Tighten to 3-4pt for a
      //   denser "pinboard" feel; loosen to 8-10pt for more breathing room.
      //
      // maxIterPerLine (200): safety cap, not a tuning knob. Only trips
      //   if the dimension fallback fails, which shouldn't happen in
      //   practice.
      //
      // The motivating use case is children's / YA collections where cover
      // aspect ratios vary widely (square picture books, tall middle-grade
      // paperbacks, slim YA). Adult fiction lists with uniform trade-
      // paperback covers will look nearly identical to stretch-on mode.
      // ------------------------------------------------------------------
      //
      // Packing bounds: symmetric around canvas center on the pack axis,
      // using the same gridExtent the tilted layout already uses for its
      // bleed calculations. Covers start before the canvas and continue
      // past it so the pattern looks continuous through rotation.
      const packStart = offsetDirection === 'vertical'
        ? centerY - gridExtent
        : centerX - gridExtent;
      const packEnd = offsetDirection === 'vertical'
        ? centerY + gridExtent
        : centerX + gridExtent;

      // Number of lines (columns for vertical mode, rows for horizontal).
      // Both dimensions are now sized from gridExtent in the stretched
      // path, so masonry just reuses numCols / numRows directly.
      const numLines = offsetDirection === 'vertical' ? numCols : numRows;

      // Cover selection reuses the existing getImageForCell() formulas so
      // the masonry packing picks books with the same per-line patterns the
      // stretched tilted path uses. getImageForCell expects (row, col):
      //   vertical mode walks down a column, so depth → row, line → col
      //   horizontal mode walks across a row, so line → row, depth → col

      // Belt-and-suspenders iteration cap per line. With a defensive
      // non-zero dimension fallback below, this should never trip in
      // practice. 200 iterations is ~60,000 px of packing at a typical
      // cover size, far beyond any reasonable gridExtent.
      const maxIterPerLine = 200;

      for (let line = 0; line < numLines; line++) {
        let cursor = packStart;
        // Restore the brick-pattern stagger in masonry mode: shift
        // odd lines by half a step along the pack axis (same offset
        // as the stretch path). This gives the characteristic flair
        // of Staggered/Tilted even with variable-dimension covers.
        if (line % 2 === 1) {
          cursor += staggerOffset;
        }
        let depth = 0;

        while (cursor < packEnd && depth < maxIterPerLine) {
          const imgIdx = offsetDirection === 'vertical'
            ? getImageForCell(depth, line) % images.length
            : getImageForCell(line, depth) % images.length;
          const img = images[imgIdx];

          // Per-cover dimensions from natural aspect ratio. If the image
          // isn't ready (no naturalWidth/Height), fall back to the fixed
          // slot dims so the loop always makes forward progress and
          // doesn't infinite-loop on a zero-dimension cover.
          let drawW, drawH;
          if (offsetDirection === 'vertical') {
            drawW = slotWidth;
            if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
              drawH = slotWidth * (img.naturalHeight / img.naturalWidth);
            } else {
              drawH = slotHeight;
            }
            if (!(drawH > 0)) drawH = slotHeight;
          } else {
            drawH = slotHeight;
            if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
              drawW = slotHeight * (img.naturalWidth / img.naturalHeight);
            } else {
              drawW = slotWidth;
            }
            if (!(drawW > 0)) drawW = slotWidth;
          }

          // Unrotated grid-space center of the cover. Same grid origin as
          // the stretched path, with stagger restored via cursor offset.
          let gridX, gridY;
          if (offsetDirection === 'vertical') {
            gridX = gridOriginX + line * hStep + slotWidth / 2;
            gridY = cursor + drawH / 2;
          } else {
            gridX = cursor + drawW / 2;
            gridY = gridOriginY + line * vStep + slotHeight / 2;
          }

          const rotated = rotatePoint(gridX, gridY);

          // Pass per-cover drawW/drawH so the cull uses the cover's
          // actual aspect-ratio-preserving dimensions. Without this,
          // wide covers (drawW > slotWidth) near the left/right edges
          // get falsely culled — their real bbox extends into the
          // canvas while the fixed-slot check thinks they're fully
          // off-canvas. The vertical band buffer stays at slotHeight
          // since drawH can vary in either direction depending on
          // aspect ratio.
          if (coverIntersectsBand(rotated.x, rotated.y, -slotHeight, canvasHeight + slotHeight, drawW, drawH)) {
            ctx.save();
            ctx.translate(rotated.x, rotated.y);
            ctx.rotate(rotationRad);
            if (img && img.complete && img.naturalWidth > 0) {
              ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
            } else {
              ctx.fillStyle = '#ddd';
              ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
            }
            ctx.restore();
          }

          // Advance along the packing axis by the variable dimension plus
          // the standard gutter.
          if (offsetDirection === 'vertical') {
            cursor += drawH + vGutter;
          } else {
            cursor += drawW + hGutter;
          }

          depth++;
        }
      }
    }
    
    // === DRAW WHITE MARGIN + TITLE BAR ON TOP ===
    // titleY was calculated using actual bgH, so it's already correct
    
    // Calculate margin sizes based on position
    let marginAbove = titleGutter;
    let marginBelow = titleGutter;
    if (position === 'top') {
      marginAbove = 0;
    } else if (position === 'bottom') {
      marginBelow = 0;
    }
    
    // Draw white rectangle behind title bar
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, titleY - marginAbove, canvasWidth, bgH + marginAbove + marginBelow);
    
    // Draw title bar on top of white margin
    drawTitleBarAt(ctx, styles, canvasWidth, titleY);
  }

  /**
   * Tilted for a format with a tiltedCoverShare (the tri-fold): the same
   * covers, gutters, stagger, bar heights and settings as above, with the
   * sizes, places and titles from BookUtils.planTilted instead of the
   * bifold's per-count patterns. With no header text there is no bar and
   * no white strip.
   */
  function drawTiltedPlan(ctx, canvas, images, styles, shouldStretch, options, coverShare) {
    const W = canvas.width, H = canvas.height;
    const gutter = 6 * (CONFIG.PDF_DPI / 72);
    const titleGutter = 8 * (CONFIG.PDF_DPI / 72);
    const bookAspect = 0.667;
    const position = options.titleBarPosition || 'center';
    const tiltDegree = Number.isFinite(options.tiltDegree) ? options.tiltDegree : -25;   // an emptied box is NaN

    const { bgH } = drawTitleBarAt(ctx, styles, W, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, bgH + 1);
    const barY = floatingTitleBarY(position, bgH, H);
    const zoneTop = bgH ? Math.max(0, barY - (position === 'top' ? 0 : titleGutter)) : 0;
    const zoneBottom = bgH ? Math.min(H, barY + bgH + (position === 'bottom' ? 0 : titleGutter)) : 0;

    const { cells } = BookUtils.planTilted({
      width: W, height: H, zoneTop, zoneBottom, gutter, tiltDegree,
      offsetDirection: options.tiltOffsetDirection || 'vertical',
      scale: options.tiltCoverSize, share: coverShare,
      aspects: images.map(img => (shouldStretch ? bookAspect : img.naturalWidth / img.naturalHeight)),
    });
    cells.forEach(c => {
      ctx.save();
      ctx.translate(c.cx, c.cy);
      ctx.rotate(tiltDegree * (Math.PI / 180));
      ctx.drawImage(images[c.t], -c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    });

    if (bgH) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, zoneTop, W, zoneBottom - zoneTop);
      drawTitleBarAt(ctx, styles, W, barY);
    }
  }


  /**
   * Draws Masonry or Staggered where the format plans them per list
   * (CONFIG.FORMATS masonry / staggered). plan is given the bar's height
   * and the gutters, and returns barY plus covers, each cut to its region
   * (the whole page unless the plan has regions).
   */
  function drawPlannedCollage(ctx, canvas, images, styles, plan, stretch) {
    const W = canvas.width, H = canvas.height;
    const { bgH } = drawTitleBarAt(ctx, styles, W, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, bgH + 1);

    const { barY, covers, regions = [{ y: 0, h: H }] } = plan({
      width: W,
      height: H,
      barHeight: bgH,
      gutter: 6 * (CONFIG.PDF_DPI / 72),
      titleGutter: 8 * (CONFIG.PDF_DPI / 72),
      aspects: images.map(img => (stretch ? 2 / 3 : collageImageAspect(img))),
    });
    regions.forEach((region, r) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, region.y, W, region.h);
      ctx.clip();
      // Each box has its cover's own shape, or the stretched one, so the cover fills it.
      covers.filter(c => (c.region || 0) === r)
        .forEach(c => drawCoverImage(ctx, images[c.t], c.x, c.y, c.w, c.h, true));
      ctx.restore();
    });
    drawTitleBarAt(ctx, styles, W, barY);
  }

  /**
   * Layout: Masonry
   * True masonry layout with columns (5 for 12 covers, 6 for 20 covers).
   * Each column stacks independently.
   * Covers maintain natural aspect ratio (width matches column, height scales proportionally).
   * Images loop in order (0,1,2...11,0,1,2... or 0,1,2...19,0,1,2...).
   * Title bar overlays the collage with a white background and margins.
   */
  function drawLayoutMasonry(ctx, canvas, images, styles, options = {}) {
    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    const position = options.titleBarPosition || 'classic';

    const planned = CONFIG.FORMATS[getFormat()].masonry;
    if (planned) {
      drawPlannedCollage(ctx, canvas, images, styles, page => BookUtils.planMasonry({ ...page, ...planned, position }));
      return;
    }
    
    // Gutters scale with DPI
    const baseGutter = 6 * (CONFIG.PDF_DPI / 72);
    const titleGutter = 8 * (CONFIG.PDF_DPI / 72);
    
    // Column count based on cover count: 5 for 12, 6 for 16 or 20
    const imageCount = images.length;
    const numCols = imageCount <= CONFIG.MIN_COVERS_FOR_COLLAGE ? 5 : 6;
    
    // Calculate column width - gutters only BETWEEN columns, not at edges
    const totalHGutter = (numCols - 1) * baseGutter;
    const colWidth = (canvasWidth - totalHGutter) / numCols;
    
    // Column X positions - first column starts at 0, last column ends at canvasWidth
    const getColX = (colIdx) => colIdx * (colWidth + baseGutter);
    
    // =========================================================================
    // MEASURE TITLE BAR FIRST (before drawing anything)
    // =========================================================================
    
    const { bgH } = drawTitleBarAt(ctx, styles, canvasWidth, 0);
    // Clear the measurement draw
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasWidth, bgH + 1);
    
    // Calculate title bar Y position
    let titleY;
    switch (position) {
      case 'top': titleY = 0; break;
      case 'classic': titleY = (canvasHeight - bgH) * 0.22; break;
      case 'center': titleY = (canvasHeight - bgH) / 2; break;
      case 'lower': titleY = (canvasHeight - bgH) * 0.75; break;
      case 'bottom': titleY = canvasHeight - bgH; break;
      default: titleY = (canvasHeight - bgH) * 0.22;
    }
    
    // =========================================================================
    // HELPER FUNCTIONS
    // =========================================================================
    
    const getCoverHeight = (img, width) => {
      if (!img || !img.naturalWidth || !img.naturalHeight) return width * 1.5;
      return width / (img.naturalWidth / img.naturalHeight);
    };
    
    const drawCover = (img, x, y, w, h) => {
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, x, y, w, h);
      } else {
        ctx.fillStyle = '#ddd';
        ctx.fillRect(x, y, w, h);
      }
    };
    
    // =========================================================================
    // PLACE COVERS IN TRUE MASONRY STYLE
    // =========================================================================
    
    // When title bar is at top, covers start below it; otherwise start at 0
    const startY = position === 'top' ? bgH + titleGutter : 0;
    
    // Track column heights (each column stacks independently)
    const colHeights = new Array(numCols).fill(startY);
    
    let step = 0;
    const maxCovers = 200; // Safety limit
    
    // Keep placing until all columns extend past canvas bottom
    while (Math.min(...colHeights) < canvasHeight && step < maxCovers) {
      // Place one cover in each column (left to right) per round
      for (let col = 0; col < numCols && step < maxCovers; col++) {
        // Check if this column still needs covers
        if (colHeights[col] >= canvasHeight) continue;
        
        // Simple loop: 0,1,2...11,0,1,2... or 0,1,2...19,0,1,2...
        const imgIdx = step % imageCount;
        const img = images[imgIdx];
        const coverH = getCoverHeight(img, colWidth);
        
        const x = getColX(col);
        const y = colHeights[col];
        
        drawCover(img, x, y, colWidth, coverH);
        
        // Update column height (cover height + gutter)
        colHeights[col] = y + coverH + baseGutter;
        
        step++;
      }
    }
    
    // =========================================================================
    // DRAW TITLE BAR ON TOP (same as Tilted)
    // =========================================================================
    
    // Calculate margin sizes based on position
    let marginAbove = titleGutter;
    let marginBelow = titleGutter;
    if (position === 'top') {
      marginAbove = 0;
    } else if (position === 'bottom') {
      marginBelow = 0;
    }
    
    // Draw white rectangle behind title bar
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, titleY - marginAbove, canvasWidth, bgH + marginAbove + marginBelow);
    
    // Draw title bar on top of white margin
    drawTitleBarAt(ctx, styles, canvasWidth, titleY);
  }

  // ---------------------------------------------------------------------------
  // Layouts: Honeycomb and Jigsaw
  //
  // Geometry and title dealing live in BookUtils (planHoneycomb,
  // assignHoneycombTitles, planJigsaw, layoutJigsaw, cutJigsawSeams) where
  // they are tested; these functions only draw. Both layouts ignore the
  // Stretch toggle: every cover keeps its own proportions. Stroke widths and
  // shadow blurs were tuned on a 750px-wide proof, so they scale by
  // canvas.width / 750 (shadowBlur is in device pixels and does not follow
  // the transform, which is why it needs the factor explicitly).
  // ---------------------------------------------------------------------------

  function collageImageAspect(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    return w > 0 && h > 0 ? w / h : 0.67;
  }

  // Draws img to cover the box completely, cropping the overflow evenly.
  function drawCoverCropped(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!(iw > 0 && ih > 0)) return;
    const s = Math.max(w / iw, h / ih);
    ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
  }

  // Same title bar heights as Tilted, for layouts with no rows to split.
  function floatingTitleBarY(position, barH, canvasHeight) {
    switch (position) {
      case 'top': return 0;
      case 'classic': return (canvasHeight - barH) * 0.25;
      case 'lower': return (canvasHeight - barH) * 0.75;
      case 'bottom': return canvasHeight - barH;
      default: return (canvasHeight - barH) / 2;
    }
  }

  function hexagonPath(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 90);
      const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.closePath();
  }

  // A softened copy of a cover, for the Honeycomb backdrop: shrunk to a few
  // pixels, so scaling it back up blurs it. A plain drawImage, so it needs no
  // canvas filter support and prints the same everywhere.
  const _softCoverCache = new WeakMap();
  function softenedCover(img) {
    if (_softCoverCache.has(img)) return _softCoverCache.get(img);
    // 18px across: half the blur of the first version (10px), which washed
    // out too much of the cover's color. Much past ~24px the cover's own
    // title starts to show through as a ghost in the neighbouring cells.
    const a = collageImageAspect(img);
    const t = document.createElement('canvas');
    t.width = Math.max(4, Math.round(18 * Math.min(1, a)));
    t.height = Math.max(4, Math.round(18 / Math.max(1, a)));
    const tctx = t.getContext('2d');
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(img, 0, 0, t.width, t.height);
    _softCoverCache.set(img, t);
    return t;
  }

  // A linear gradient across a box, in the title bar's four directions.
  function linearGradientForBox(ctx, x, y, w, h, direction) {
    switch (direction) {
      case 'to-top': return ctx.createLinearGradient(x, y + h, x, y);
      case 'to-right': return ctx.createLinearGradient(x, y, x + w, y);
      case 'to-left': return ctx.createLinearGradient(x + w, y, x, y);
      default: return ctx.createLinearGradient(x, y, x, y + h);
    }
  }

  // The fill for Honeycomb's Color backdrop. By default it follows the title
  // bar's background, gradient included; unchecking Match the title bar
  // hands it to its own color and gradient controls.
  function readHoneycombFill(styles) {
    if (elements.honeycombColorMatch?.checked !== false) {
      return { color: styles.bgColor, gradient: !!styles.bgGradient, color2: styles.bgColor2, direction: styles.bgGradientDirection };
    }
    return {
      color: elements.honeycombColor?.value || '#1a202c',
      gradient: !!elements.honeycombGradientToggle?.checked,
      color2: elements.honeycombColor2?.value || '#333333',
      direction: elements.honeycombGradientDirection?.value || 'to-bottom',
    };
  }

  // Honeycomb's Cover Size, clamped exactly as Tilted's is (50 to 110).
  function readHoneycombCoverSizePct() {
    const raw = parseFloat(elements.honeycombCoverSize?.value ?? '100');
    return isFinite(raw) ? Math.max(50, Math.min(110, raw)) : 100;
  }

  // Shows the Color backdrop's controls only when they apply.
  function updateHoneycombColorControls() {
    const isColor = elements.honeycombBackdrop?.value === 'color';
    const match = elements.honeycombColorMatch?.checked !== false;
    if (elements.honeycombColorSettings) elements.honeycombColorSettings.hidden = !isColor;
    if (elements.honeycombColorCustom) elements.honeycombColorCustom.hidden = match;
    if (elements.honeycombGradientSettings) elements.honeycombGradientSettings.hidden = !elements.honeycombGradientToggle?.checked;
  }

  /**
   * Layout: Honeycomb
   * A comb of hexagons running off every edge. Each cell holds a whole cover,
   * framed on a backdrop chosen by options.honeycombBackdrop: 'soft' (default,
   * a softened, darkened wash of that cover), 'sharp' (the cover itself,
   * enlarged and lightly darkened) or 'color' (options.honeycombFill, which
   * follows the title bar unless the user sets its own). Every
   * title gets one whole cell; every other cell repeats titles in Staggered's
   * rhythm. The title bar floats at Tilted's heights on a white strip.
   */
  function drawLayoutHoneycomb(ctx, canvas, images, styles, options = {}) {
    const W = canvas.width, H = canvas.height, S = W / 750;
    const SQ3 = Math.sqrt(3);
    const { linePt, phases } = CONFIG.FORMATS[getFormat()].honeycomb;
    const line = linePt * (CONFIG.PDF_DPI / 72);
    const gutter = 6 * (CONFIG.PDF_DPI / 72);     // whole cells keep half of this clear of the page's sides
    const margin = styles.outerMarginPx;
    const n = images.length;
    const backdrop = options.honeycombBackdrop || 'soft';
    const fill = options.honeycombFill || { color: styles.bgColor };
    const coverSize = Math.max(0.5, Math.min(1.1, options.honeycombCoverSize || 1));

    const { bgH } = drawTitleBarAt(ctx, styles, W, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, bgH + 1);
    const barY = floatingTitleBarY(options.titleBarPosition || 'classic', bgH, H);
    const zoneTop = bgH ? barY - margin : -1, zoneBottom = bgH ? barY + bgH + margin : -1;

    const plan = BookUtils.planHoneycomb({ width: W, height: H, count: n, zoneTop, zoneBottom, gutter, scale: coverSize, phases });
    if (plan) {
      const { titles } = BookUtils.assignHoneycombTitles(plan.cells, n, plan.dx);
      const ri = plan.r - (line * 0.9) / SQ3;     // inset so neighbouring cells show a white seam
      // Every cell of a title looks the same, so each title's cell is drawn
      // once on its own small canvas and stamped wherever that title repeats.
      // Drawing all ~60 cells in place (a hexagon clip, a backdrop, a darken
      // and a shadowed cover each) made Honeycomb rasterize several times
      // slower than any other layout, and every edit regenerates the cover.
      // Stamps land on whole pixels, so they are copied, never resampled.
      const tw = Math.ceil(SQ3 * ri) + 4, th = Math.ceil(2 * ri) + 4;
      const tiles = new Map();
      const tileFor = (t) => {
        if (!tiles.has(t)) {
          const tile = document.createElement('canvas');
          tile.width = tw;
          tile.height = th;
          drawHoneycombCell(tile.getContext('2d'), images[t], tw / 2, th / 2, ri, backdrop, fill, S);
          tiles.set(t, tile);
        }
        return tiles.get(t);
      };
      plan.cells.forEach((c, i) => {
        if (!images[titles[i]]) return;
        ctx.drawImage(tileFor(titles[i]), Math.round(c.cx - tw / 2), Math.round(c.cy - th / 2));
      });
    }

    if (bgH) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, barY - margin * 0.6, W, bgH + margin * 1.2);
      drawTitleBarAt(ctx, styles, W, barY);
    }
  }

  // One Honeycomb cell centred on (cx, cy): the backdrop clipped to the
  // hexagon, then the whole cover on top with a soft shadow. fill is
  // { color, gradient, color2, direction } for the 'color' backdrop
  // ('bar' is the same thing under the name it had before it could be set).
  function drawHoneycombCell(ctx, img, cx, cy, ri, backdrop, fill, S) {
    const SQ3 = Math.sqrt(3);
    const bx = cx - (SQ3 / 2) * ri, by = cy - ri, bw = SQ3 * ri, bh = 2 * ri;
    ctx.save();
    hexagonPath(ctx, cx, cy, ri);
    ctx.clip();
    if (backdrop === 'color' || backdrop === 'bar') {
      if (fill.gradient) {
        const g = linearGradientForBox(ctx, bx, by, bw, bh, fill.direction);
        g.addColorStop(0, fill.color);
        g.addColorStop(1, fill.color2);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = fill.color;
      }
      ctx.fillRect(bx, by, bw, bh);
    } else {
      ctx.imageSmoothingQuality = 'high';
      drawCoverCropped(ctx, backdrop === 'sharp' ? img : softenedCover(img), bx, by, bw, bh);
      // Softened is darkened about half as much as it first was, so more of
      // the cover's own color reaches the cell.
      ctx.fillStyle = backdrop === 'sharp' ? 'rgba(12,14,22,0.18)' : 'rgba(12,14,22,0.15)';
      ctx.fillRect(bx, by, bw, bh);
    }
    // Largest rectangle of the cover's shape whose corners stay inside the
    // hexagon. (Cover Size scales the cells themselves, in planHoneycomb.)
    const a = collageImageAspect(img);
    const p = Math.min((SQ3 / 2) * ri, ri / (1 / a + 1 / SQ3)) * 0.95;
    const q = p / a;
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = 8 * S;
    ctx.shadowOffsetY = 2 * S;
    ctx.drawImage(img, cx - p, cy - q, 2 * p, 2 * q);
    ctx.restore();
  }

  // Traces one Jigsaw piece edge from p0 to p1 (outward normal nx, ny).
  // knobs: [{ at, s (+1 tab out / -1 blank), size, head, neck, lean }].
  function traceJigsawEdge(ctx, p0, p1, nx, ny, knobs, u) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const ux = (p1[0] - p0[0]) / L, uy = (p1[1] - p0[1]) / L;
    const P = (a, b) => [p0[0] + ux * a + nx * b, p0[1] + uy * a + ny * b];
    knobs.slice().sort((x, y) => x.at - y.at).forEach((k) => {
      const m = k.at;
      const Q = (da, b) => P(m + da + k.lean * b, k.s * b);
      const n1 = 0.16 * u * k.neck, n2 = 0.09 * u * k.neck, n3 = 0.06 * u * k.neck;
      const h1 = 0.17 * u * k.head, h2 = 0.09 * u * k.head;
      const v = (f) => f * u * k.size;
      ctx.lineTo(...P(m - n1, 0));
      ctx.bezierCurveTo(...Q(-n2, 0), ...Q(-n3, v(0.05)), ...Q(-n2, v(0.10)));
      ctx.bezierCurveTo(...Q(-h1, v(0.20)), ...Q(-h2, v(0.27)), ...Q(0, v(0.27)));
      ctx.bezierCurveTo(...Q(h2, v(0.27)), ...Q(h1, v(0.20)), ...Q(n2, v(0.10)));
      ctx.bezierCurveTo(...Q(n3, v(0.05)), ...Q(n2, 0), ...Q(n1, 0));
    });
    ctx.lineTo(p1[0], p1[1]);
  }

  // Outlines a Jigsaw piece from the shared boundaries cutJigsawSeams gave it.
  function jigsawPiecePath(ctx, p, u) {
    const { x, y, w, h } = p;
    const shape = (k) => ({ size: k.size, head: k.head, neck: k.neck });
    const along = (B, lo, hi, outDir, toAt, leanSign) => (B ? B.knobs.filter((k) => k.x > lo && k.x < hi)
      .map((k) => ({ ...shape(k), at: toAt(k.x), s: k.dir === outDir ? 1 : -1, lean: k.lean * leanSign })) : []);
    const side = (V, outDir, toAt, leanSign) => (V ? [{ ...shape(V.knob), at: toAt(V.knob.y), s: V.knob.dir === outDir ? 1 : -1, lean: V.knob.lean * leanSign }] : []);
    ctx.beginPath();
    ctx.moveTo(x, y);
    traceJigsawEdge(ctx, [x, y], [x + w, y], 0, -1, along(p.top, x, x + w, 'up', (kx) => kx - x, 1), u);
    traceJigsawEdge(ctx, [x + w, y], [x + w, y + h], 1, 0, side(p.right, 'right', (ky) => ky - y, 1), u);
    traceJigsawEdge(ctx, [x + w, y + h], [x, y + h], 0, 1, along(p.bottom, x, x + w, 'down', (kx) => x + w - kx, -1), u);
    traceJigsawEdge(ctx, [x, y + h], [x, y], -1, 0, side(p.left, 'left', (ky) => y + h - ky, -1), u);
    ctx.closePath();
  }

  /**
   * Layout: Jigsaw
   * An edge-to-edge puzzle. Rows fill the page top to bottom and run off both
   * sides; every title gets one whole piece (centered in its row, list order)
   * and repeats fill the rest in Staggered's rhythm. The title bar is a
   * full-width piece whose tabs grow out of both its edges into the rows
   * beside it, so nothing cuts into it and it needs no extra padding.
   * options.jigsawSeed fixes the cut. options.jigsawLines false leaves the
   * seams out: the same covers in the same places, edge to edge.
   * Covers are drawn whole and the tabs are seams over them, so no tab ever
   * hides part of a neighbouring cover.
   */
  function drawLayoutJigsaw(ctx, canvas, images, styles, options = {}) {
    const W = canvas.width, H = canvas.height, S = W / 750;
    const n = images.length;
    const aspects = images.map(collageImageAspect);
    const mean = aspects.reduce((s, v) => s + v, 0) / n;
    const position = options.titleBarPosition || 'classic';
    const lines = options.jigsawLines !== false;

    const { bgH: textBarH } = drawTitleBarAt(ctx, styles, W, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, textBarH + 1);

    // The bar's tabs grow out of it into the rows beside it and none cut into
    // it, so it needs no room beyond its own padding.
    const barH = textBarH;
    const plan = BookUtils.planJigsaw(aspects, W, H - barH, CONFIG.FORMATS[getFormat()].jigsaw);
    const u = 0.8 * plan.pieceHeight * Math.min(1, mean);
    const R = plan.rows, ch = plan.pieceHeight;
    const b = { top: 0, classic: 1, center: Math.floor(R / 2), lower: R - 1, bottom: R }[position] ?? 1;

    const rowTops = [];
    let y = 0;
    for (let r = 0; r < R; r++) {
      if (r === b && barH) y += barH;
      rowTops.push(y);
      y += ch;
    }
    const rows = BookUtils.layoutJigsaw(plan, aspects, W, rowTops);
    const barStyles = { ...styles, bgSideMarginPx: 0 };
    // A header taller than the page leaves no room for covers.
    if (!rows.some((row) => row.length)) {
      drawTitleBarAt(ctx, barStyles, W, position === 'bottom' ? H - barH : 0);
      return;
    }
    const strips = [];
    rows.forEach((row, r) => {
      if (r === b && barH) strips.push({ bar: true, y: rowTops[r] - barH, h: barH, pieces: [] });
      strips.push({ y: rowTops[r], h: ch, pieces: row.map((p) => ({ x: p.x, w: p.w, y: rowTops[r], h: ch, img: images[p.t] })) });
    });
    if (b === R && barH) strips.push({ bar: true, y: H - barH, h: barH, pieces: [] });
    // The bar spans every column it touches, past the page edges, so its seams meet every piece.
    const all = strips.flatMap((s) => s.pieces);
    const minX = Math.min(...all.map((p) => p.x)), maxX = Math.max(...all.map((p) => p.x + p.w));
    strips.forEach((s) => { if (s.bar) s.pieces.push({ x: minX, w: maxX - minX, y: s.y, h: s.h, bar: true }); });
    BookUtils.cutJigsawSeams(strips, BookUtils.seededRandom((options.jigsawSeed || 1) * 7919 + n * 131), u);

    // Every cover is drawn whole in its own rectangle, and the puzzle is cut
    // as seams on top. A tab is an outline over whatever it sits on, so it
    // shows the neighbouring cover (or the bar) rather than hiding it; filling
    // tabs from the cover they sprout from painted over the neighbour's
    // details. No tab reaches into the bar, so no seam crosses its text.
    strips.flatMap((s) => s.pieces).forEach((p) => {
      if (p.bar) {
        drawTitleBarAt(ctx, barStyles, W, p.y);
        return;
      }
      // Pieces meet at fractions of a pixel, which shows as a pale hairline
      // where no seam covers it, so without seams each grows to whole pixels.
      const box = lines ? p : { x: Math.floor(p.x), y: Math.floor(p.y) };
      if (!lines) {
        box.w = Math.ceil(p.x + p.w) - box.x;
        box.h = Math.ceil(p.y + p.h) - box.y;
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.w, box.h);
      ctx.clip();
      drawCoverCropped(ctx, p.img, box.x, box.y, box.w, box.h);
      ctx.restore();
    });
    if (!lines) return;
    const pieces = strips.flatMap((s) => s.pieces);
    ctx.lineJoin = 'round';
    // One white cut with a soft shadow, which keeps it visible between two
    // pale covers. A dark line down the middle of the white was tried and
    // read as two thin parallel lines.
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 3 * S;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 4 * S;
    pieces.forEach((p) => { jigsawPiecePath(ctx, p, u); ctx.stroke(); });
    ctx.restore();
  }

  // The picker's tiles are too narrow for readable names, so one caption
  // under the row names the selected layout, or the hovered tile while the
  // pointer is over one. The selection changes from many places (a click,
  // undo, a loaded file, reset, the tour), so the caption watches the tiles'
  // classes instead of being told by each of them.
  function initLayoutNameCaption() {
    const caption = elements.collageLayoutName;
    const selector = elements.collageLayoutSelector;
    if (!caption || !selector) return;
    const nameOf = (opt) => opt?.querySelector('.layout-option-label')?.textContent.trim() || '';
    let hovered = null;
    const refresh = () => {
      const selected = selector.querySelector('.layout-option.selected');
      const shown = hovered || selected;
      caption.textContent = nameOf(shown);
      caption.classList.toggle('is-preview', !!hovered && hovered !== selected);
    };
    selector.querySelectorAll('.layout-option').forEach((opt) => {
      opt.addEventListener('mouseenter', () => { hovered = opt; refresh(); });
      opt.addEventListener('mouseleave', () => { if (hovered === opt) hovered = null; refresh(); });
    });
    new MutationObserver((muts) => { if (muts.some((m) => m.target !== caption)) refresh(); }).observe(selector, { subtree: true, attributes: true, attributeFilter: ['class'] });
    refresh();
  }

  function autoRegenerateCoverIfAble() {
    if (elements.frontCoverUploader.classList.contains('has-image')) {
      generateCoverCollage();
    }
  }
  
  /**
   * Toggles between shared and per-line cover header styling. The
   * textarea is the single text source in both modes; only the style
   * panel swaps.
   */
  function toggleCoverMode(isAdvanced) {
    // Toggle style controls visibility using classes
    if (elements.coverSimpleStyle) {
      elements.coverSimpleStyle.classList.toggle('hidden', isAdvanced);
    }
    if (elements.coverAdvancedStyle) {
      elements.coverAdvancedStyle.classList.toggle('visible', isAdvanced);
    }

    // Sync the per-line group labels/visibility with the textarea's lines
    updateCoverLineStyleGroups();
    updateCoverCaseButtonsState();

    // Force scroll recalculation for the Front Cover tab panel
    forceTabScrollRecalc('tab-front-cover');
  }

  /**
   * Syncs the per-line style groups with the textarea's non-empty lines:
   * groups for lines that don't exist are hidden (group 1 always stays
   * so the panel isn't empty), each group's label quotes its line's
   * text, and the overflow hint appears when lines 4+ will inherit
   * Line 3's style.
   */
  function updateCoverLineStyleGroups() {
    if (!elements.coverAdvancedStyle) return;
    const lines = BookUtils.splitCoverLines(elements.coverTitleInput?.value || '');
    const groups = elements.coverAdvancedStyle.querySelectorAll('.line-style-group');
    const visibleCount = Math.max(1, Math.min(lines.length, groups.length));
    groups.forEach((group, i) => {
      group.hidden = !(i < visibleCount);
      const label = group.querySelector('.line-style-label');
      if (!label) return;
      const text = lines[i];
      label.textContent = `Line ${i + 1}`;
      if (text) {
        // Quote the line's text, truncated so long lines don't wrap the
        // panel header. Truncate by code point (Array.from), not code
        // unit — a .slice() could split an emoji's surrogate pair.
        const chars = Array.from(text);
        const snippet = chars.length > 28 ? chars.slice(0, 28).join('') + '…' : text;
        // The snippet rides in a child span exempted from the label's
        // text-transform: uppercase so it shows what the user typed.
        const snippetSpan = document.createElement('span');
        snippetSpan.className = 'line-style-label-snippet';
        snippetSpan.textContent = `: "${snippet}"`;
        label.appendChild(snippetSpan);
      }
    });
    if (elements.coverLinesOverflowHint) {
      elements.coverLinesOverflowHint.hidden = !(lines.length > groups.length);
    }
  }

  // ---------------------------------------------------------------------------
  // Looks (cover style presets from CONFIG.LOOKS)
  // ---------------------------------------------------------------------------

  /**
   * Builds a drawTitleBarAt-compatible styles object from a look and raw
   * cover text — the preview twin of getCoverTitleStyles, which reads the
   * live DOM controls instead. Field shapes must stay in sync with what
   * getCoverTitleStyles produces (simple: text/font/fontStyle/fontSizePx/
   * color; advanced: lines[] of text/font/fontStyle/sizePx/color/spacingPx).
   */
  function buildLookTitleStyles(look, rawText) {
    const pxPerPt = CONFIG.PDF_DPI / 72;
    const ct = look.coverTitle;
    // As applyLook stamps them: short of three lines, the last one repeats.
    const sizes = BookUtils.getHeaderSizes(getFormat(), [ct.simple.sizePt,
      ...[0, 1, 2].map(i => ct.lines[Math.min(i, ct.lines.length - 1)].sizePt)], []);
    const layout = {
      bgColor: ct.bgColor,
      bgGradient: !!ct.bgGradient,
      bgColor2: ct.bgColor2 || '#333333',
      bgGradientDirection: ct.bgGradientDirection || 'to-bottom',
      // Production-default bar geometry (the values index.html's margin
      // and padding controls ship with) so a preview cover matches what
      // applying the look and clicking Create Cover produces.
      outerMarginPx: 10 * pxPerPt,
      padXPx: 0,
      padYPx: 10 * pxPerPt,
      bgSideMarginPx: 0,
    };
    if (!look.ui.coverAdvancedMode) {
      const s = ct.simple;
      return {
        ...layout,
        isAdvancedMode: false,
        // Raw trimmed text, not joined splitCoverLines output — simple
        // mode preserves blank interior lines as gaps at render time,
        // and the preview should match what applying produces.
        text: String(rawText || '').trim(),
        font: s.font,
        fontStyle: BookUtils.buildCanvasFontStyle(s.bold, s.italic),
        fontSizePx: sizes[0] * pxPerPt,
        color: s.color,
      };
    }
    return {
      ...layout,
      isAdvancedMode: true,
      lines: BookUtils.splitCoverLines(rawText).map((text, i) => {
        const entry = ct.lines[Math.min(i, ct.lines.length - 1)];
        return {
          text,
          font: entry.font,
          fontStyle: BookUtils.buildCanvasFontStyle(entry.bold, entry.italic),
          sizePx: sizes[Math.min(i, 2) + 1] * pxPerPt,
          color: entry.color,
          spacingPx: (i > 0 ? entry.spacingPt : 0) * pxPerPt,
        };
      }),
    };
  }

  // Sample cover images for the gallery's preview renders: muted solid
  // "book covers" generated once and cached as data-URL Images. The
  // layout draw functions read naturalWidth/naturalHeight, so these
  // must be real Image elements, not canvases. One shared set for all
  // looks keeps the cards comparable side by side.
  let _lookSampleCoversPromise = null;

  function getLookSampleCoverImages() {
    if (_lookSampleCoversPromise) return _lookSampleCoversPromise;
    const colors = [
      '#8a6d4f', '#4f6b8a', '#7a4f52', '#5d7a5a',
      '#6b5b7a', '#a08060', '#54707a', '#7a6a54',
      '#4a5568', '#8a5d6b', '#5d7a72', '#70597a',
    ];
    _lookSampleCoversPromise = Promise.all(colors.map(color => {
      const c = document.createElement('canvas');
      c.width = 150;
      c.height = 225;
      const cctx = c.getContext('2d');
      cctx.fillStyle = color;
      cctx.fillRect(0, 0, c.width, c.height);
      // Lighter inset panel so the placeholder reads as a generic
      // cover, not a paint chip.
      cctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      cctx.fillRect(15, 22, c.width - 30, Math.round(c.height * 0.42));
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = c.toDataURL('image/png');
      });
    }));
    return _lookSampleCoversPromise;
  }

  /**
   * Renders a look as a complete miniature cover: the REAL layout draw
   * functions run at full collage size on `scratch` with the sample
   * covers and the look's styling, and the result is downscaled to a
   * portrait card thumbnail — what the card shows IS the tool's output
   * for this look. `scratch` is a full-size work canvas
   * (sizeCollageCanvas) owned by the modal build that requested the
   * render (its ~57 MB backing store must not outlive the build).
   */
  function renderLookCoverCanvas(look, rawText, images, scratch) {
    const ctx = scratch.getContext('2d');
    // save/restore guards the shared scratch against any transform or
    // style state a layout function leaves behind (the production path
    // uses a fresh canvas per render and never notices).
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, scratch.width, scratch.height);
    const styles = buildLookTitleStyles(look, rawText);
    const options = {
      titleBarPosition: look.ui.titleBarPosition,
      tiltDegree: look.ui.tiltDegree ?? -25,
      tiltOffsetDirection: look.ui.tiltOffsetDirection || 'vertical',
      tiltCoverSize: (look.ui.tiltCoverSizePct ?? 100) / 100,
      coverCount: images.length,
    };
    switch (look.ui.collageLayout) {
      case 'masonry':
        drawLayoutMasonry(ctx, scratch, images, styles, options);
        break;
      case 'staggered':
        drawLayoutStaggered(ctx, scratch, images, styles, false, options);
        break;
      case 'tilted':
        drawLayoutTilted(ctx, scratch, images, styles, false, options);
        break;
      default:
        if (look.ui.showShelves) {
          drawLayoutBookshelf(ctx, scratch, images, styles, false, options);
        } else {
          drawLayoutClassic(ctx, scratch, images, styles, false, options);
        }
    }
    ctx.restore();

    const out = document.createElement('canvas');
    out.width = 180;
    out.height = Math.round(out.width * scratch.height / scratch.width);
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(scratch, 0, 0, scratch.width, scratch.height, 0, 0, out.width, out.height);
    return out;
  }

  /**
   * Applies a look: patches ONLY the cover-styling slice of the current
   * serialized state and reapplies it through applyState, the same
   * restore path files, drafts, and undo already exercise. One undo
   * entry; the user's text, books, and images ride through untouched.
   */
  function applyLook(look) {
    // The tour swaps in scripted sample state; a look applied mid-tour
    // would be lost on exit (and pushUndo is a no-op during the tour).
    if (_tourActive) return;
    // Per-look undo group: re-stamping the SAME look inside the
    // coalesce window merges harmlessly (idempotent), but trying look A
    // then look B in quick succession keeps two undo steps so one
    // Ctrl+Z gets back to A, not all the way to pre-A.
    pushUndo('apply-look:' + look.id);

    const st = serializeState();
    // Empty cover text gets the look's sample text as an editable
    // starting point — otherwise applying on a fresh tool changes
    // nothing visible and reads as a no-op. Pre-injection state is in
    // the undo snapshot above, so one Ctrl+Z removes it again.
    const injectedSampleText = BookUtils.splitCoverLines(st.ui.coverTitle).length === 0;
    if (injectedSampleText) {
      st.ui.coverTitle = look.sampleText;
    }
    st.ui.coverAdvancedMode = !!look.ui.coverAdvancedMode;
    st.ui.collageLayout = look.ui.collageLayout;
    st.ui.showShelves = !!look.ui.showShelves;
    st.ui.titleBarPosition = look.ui.titleBarPosition;
    // Tilt prefs are only stamped by looks that actually use the tilted
    // layout; other looks leave the user's tilt settings alone.
    if (look.ui.collageLayout === 'tilted') {
      st.ui.tiltDegree = look.ui.tiltDegree;
      st.ui.tiltOffsetDirection = look.ui.tiltOffsetDirection;
      st.ui.tiltCoverSizePct = look.ui.tiltCoverSizePct;
    }
    // Pad the look's 2-entry lines (headline + subline) to the 3-line
    // serialized schema by repeating the last entry, so line 3's style
    // group lands on the subline style. Non-gradient looks omit
    // bgColor2/direction; default them like the rest of the codebase.
    const lookLines = look.coverTitle.lines;
    st.styles.coverTitle = {
      ...st.styles.coverTitle, // margins/padding are user knobs, not look territory
      bgColor: look.coverTitle.bgColor,
      bgGradient: !!look.coverTitle.bgGradient,
      bgColor2: look.coverTitle.bgColor2 || '#333333',
      bgGradientDirection: look.coverTitle.bgGradientDirection || 'to-bottom',
      simple: { ...look.coverTitle.simple },
      lines: [0, 1, 2].map(i => ({ ...lookLines[Math.min(i, lookLines.length - 1)] })),
      trifoldSizesPt: null, // the look's own sizes, in the tri-fold's proportion
    };

    applyState(st, { silent: true });
    debouncedSave();
    const hasCover = elements.frontCoverUploader?.classList.contains('has-image');
    autoRegenerateCoverIfAble();
    let message;
    if (injectedSampleText) {
      message = `${look.name} applied with sample cover text. Edit the text to make it yours.`;
    } else if (hasCover) {
      message = `${look.name} applied.`;
    } else {
      message = `${look.name} applied. You'll see it when you create your cover.`;
    }
    showNotification(message, 'success');
  }

  /** Rebuilds the Front Cover tab's 3-chip featured strip. */
  function renderLooksStrip() {
    const strip = document.getElementById('looks-strip');
    if (!strip || !Array.isArray(CONFIG.LOOKS)) return;
    const featured = BookUtils.pickFeaturedLooks(
      CONFIG.LOOKS, new Date().getMonth() + 1, CONFIG.LOOKS_STRIP_COUNT
    );
    strip.innerHTML = '';
    featured.forEach(look => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'looks-chip';
      btn.title = `Apply ${look.name}`;
      const art = document.createElement('span');
      art.className = 'looks-chip-art';
      art.style.background = `linear-gradient(120deg, ${look.chip[0]} 55%, ${look.chip[1]} 55%)`;
      const name = document.createElement('span');
      name.className = 'looks-chip-name';
      name.textContent = look.name;
      btn.append(art, name);
      btn.addEventListener('click', () => applyLook(look));
      strip.appendChild(btn);
    });
  }

  /**
   * Builds one gallery card shell: meta immediately, art filled in
   * later by openLooksModal's progressive pass (so opening the modal
   * never waits on 9 full-size cover renders). Returns { card, art }.
   */
  function buildLookCard(look) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'look-card';
    card.setAttribute('aria-label', `Apply the ${look.name} look`);

    const art = document.createElement('div');
    art.className = 'look-card-art';
    card.appendChild(art);

    const meta = document.createElement('div');
    meta.className = 'look-card-meta';
    const nm = document.createElement('span');
    nm.className = 'look-card-name';
    nm.textContent = look.name;
    meta.appendChild(nm);
    // Seasonal tag lives in the meta row, not over the art — a
    // top-positioned title bar would collide with an overlay badge.
    if (Array.isArray(look.months) && look.months.length > 0) {
      const tag = document.createElement('span');
      tag.className = 'look-card-tag';
      tag.textContent = 'Seasonal';
      nm.appendChild(tag);
    }
    const ds = document.createElement('span');
    ds.className = 'look-card-desc';
    ds.textContent = look.description;
    meta.appendChild(ds);
    card.appendChild(meta);

    card.addEventListener('click', () => {
      applyLook(look);
      closeLooksModal();
    });
    return { card, art };
  }

  // Monotonic id for gallery builds. The progressive card fill checks
  // it between frames so closing (or reopening) the modal cancels a
  // stale build instead of appending renders into a dead grid.
  let _looksBuildSeq = 0;

  function openLooksModal() {
    const modal = document.getElementById('looks-modal');
    const grid = document.getElementById('looks-grid');
    const note = document.getElementById('looks-preview-note');
    if (!modal || !grid || !Array.isArray(CONFIG.LOOKS)) return;

    // Rung 2 of the preview ladder: the moment the user has any cover
    // text, every preview cover carries THEIR words in the look's
    // styling. With no text yet (rung 1), each card uses its sampleText.
    const userRaw = elements.coverTitleInput?.value || '';
    const hasUserText = BookUtils.splitCoverLines(userRaw).length > 0;
    if (note) {
      note.textContent = hasUserText
        ? 'Previews show your own cover text on a sample cover.'
        : 'Previews use sample covers and sample titles. Type your cover header text first to see your own words on them.';
    }

    grid.innerHTML = '';
    const pending = [];
    CONFIG.LOOKS.forEach(look => {
      const { card, art } = buildLookCard(look);
      grid.appendChild(card);
      pending.push({ look, art, barText: hasUserText ? userRaw : look.sampleText });
    });
    modal.style.display = 'flex';

    const buildId = ++_looksBuildSeq;
    // Fonts are no longer all loaded at startup, so load each look's own
    // title faces first: the same precondition generateCoverCollage
    // renders under, and the preview must not draw with fallback fonts.
    const lookFonts = waitForFonts().then(() => Promise.all(
      pending.map(p => loadCanvasFonts(buildLookTitleStyles(p.look, p.barText)))));
    Promise.all([getLookSampleCoverImages(), lookFonts]).then(([images]) => {
      if (buildId !== _looksBuildSeq) return;
      // Full-size work canvas shared by this build's renders and
      // released with this closure when the fill completes or is
      // cancelled — its backing store must not outlive the build.
      const scratch = document.createElement('canvas');
      sizeCollageCanvas(scratch);
      const fill = (i) => {
        if (buildId !== _looksBuildSeq || i >= pending.length) return;
        const item = pending[i];
        item.art.appendChild(renderLookCoverCanvas(item.look, item.barText, images, scratch));
        requestAnimationFrame(() => fill(i + 1));
      };
      fill(0);
    }).catch(() => {
      // Previews are best-effort: cards still show name/description and
      // still apply on click even if sample-image generation failed.
    });
  }

  function closeLooksModal() {
    _looksBuildSeq++; // cancel any in-flight progressive fill
    const modal = document.getElementById('looks-modal');
    if (modal) modal.style.display = 'none';
  }

  function initLooks() {
    const group = document.getElementById('looks-group');
    // Feature flag: the markup ships with the hidden attribute so the
    // group can't flash before init; when disabled we simply leave it
    // hidden and wire nothing (the modal stays display:none inert).
    if (!CONFIG.LOOKS_ENABLED) return;
    if (group) group.hidden = false;
    renderLooksStrip();
    const browseBtn = document.getElementById('browse-looks-button');
    const modal = document.getElementById('looks-modal');
    const closeBtn = document.getElementById('looks-close-btn');
    if (browseBtn) browseBtn.addEventListener('click', openLooksModal);
    if (closeBtn) closeBtn.addEventListener('click', closeLooksModal);
    attachOverlayClickClose(modal, closeLooksModal);
    attachEscapeClose(modal, closeLooksModal);
  }

  // ---------------------------------------------------------------------------
  // Collage cover count (bifold 12 / 16 / 20, tri-fold 15 / 18) + Extra
  // Collage Covers (bifold only; the tri-fold's covers all come from the list)
  // ---------------------------------------------------------------------------

  /** The shown format's collage cover count. Each format has its own (_coverCounts). */
  function getCollageCoverCount() {
    return _coverCounts[getFormat()];
  }

  /**
   * Derived maximum number of "extra" cover slots in the extras grid,
   * computed from a format's cover count. Bifold: 12 → 0, 16 → 4, 20 → 8.
   * Tri-fold: always 0, it has no grid.
   */
  function getMaxExtraCovers(format = getFormat()) {
    const count = _coverCounts[format];
    return BookUtils.countUsesExtraCovers(count) ? count - CONFIG.MIN_COVERS_FOR_COLLAGE : 0;
  }

  /**
   * How many titles are starred on their own as they are added: what the
   * list has to supply. The bifold's 12 whatever its count, since extra
   * covers fill the rest; the tri-fold's whole count.
   */
  function getAutoStarLimit() {
    return CONFIG.FORMATS[getFormat()].extraCoversGrid ? CONFIG.MIN_COVERS_FOR_COLLAGE : getCollageCoverCount();
  }

  /**
   * Whether a title that just got a cover brings the collage to its count,
   * which redraws an app-made cover. Being past the count redraws too
   * (hasCoversToSpare): the new cover may be one of those it draws.
   */
  function newCoverFillsCollage() {
    const count = getCollageCoverCount();
    return BookUtils.countTotalCovers(getFormatBooks(), extraCollageCovers, count) === count || hasCoversToSpare();
  }

  /** The added covers the shown count uses, and those with no place (BookUtils.placeExtraCovers). */
  function placeExtraCovers() {
    return BookUtils.placeExtraCovers({
      starred: BookUtils.getStarredBooksWithCovers(getFormatBooks()).length,
      added: extraCollageCovers.length,
      room: getMaxExtraCovers(),
    });
  }

  /**
   * Whether stars have taken places that added covers held at this count,
   * as stars given on the tri-fold do on a 16 or 20 cover bifold. False
   * where the count alone is too small for the added covers (20 picked
   * down to 16) and where there is no tri-fold: both stay as they always
   * were on the bifold.
   */
  function hasCrowdedExtras() {
    return _trifoldAvailable && extraCollageCovers.length <= getMaxExtraCovers() && placeExtraCovers().crowdedOut > 0;
  }

  /**
   * Whether there are more covers than the count draws, so losing or
   * changing one on the cover brings in another and the cover must be
   * redrawn. Only stars given in the other format get there.
   */
  function hasCoversToSpare() {
    const count = getCollageCoverCount();
    if (BookUtils.countUsesExtraCovers(count)) return hasCrowdedExtras();
    return BookUtils.countTotalCovers(getFormatBooks(), extraCollageCovers, count) > count;
  }

  /**
   * Show the format's cover count and what it asks for: the count buttons
   * (CONFIG.FORMATS[f].coverCounts), the hint over the layouts, the extra
   * covers section and the empty front cover box's text. Called by
   * setFormatState and by every count change.
   */
  function updateCoverCountControls() {
    const { coverCounts } = CONFIG.FORMATS[getFormat()];
    const count = getCollageCoverCount();
    const usesExtras = BookUtils.countUsesExtraCovers(count);

    // index.html ships the bifold's buttons; another format's are built.
    const group = document.querySelector('.collage-cover-count-group');
    const shown = Array.from(elements.collageCoverCountRadios, radio => Number(radio.value));
    if (group && String(shown) !== String(coverCounts)) {
      group.replaceChildren(...coverCounts.map(n => {
        const label = document.createElement('label');
        label.className = 'collage-cover-count-option';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'collage-cover-count';
        radio.value = n;
        const text = document.createElement('span');
        text.textContent = n;
        label.append(radio, text);
        return label;
      }));
      elements.collageCoverCountRadios = group.querySelectorAll('input');
      elements.collageCoverCountRadios.forEach(bindCoverCountRadio);
    }
    elements.collageCoverCountRadios.forEach(radio => { radio.checked = Number(radio.value) === count; });

    if (elements.extraCoversSection) {
      elements.extraCoversSection.style.display = usesExtras ? 'block' : 'none';
    }
    if (elements.collageCoverHint) {
      elements.collageCoverHint.textContent = usesExtras
        ? `Add covers 13-${count} below to create collage`
        : `Star ${count} titles to include in the collage`;
    }
    if (elements.extraCoversLabel) {
      elements.extraCoversLabel.textContent = usesExtras
        ? `Additional Covers (Covers 13-${count})`
        : 'Additional Covers';
    }
    const placeholderText = elements.frontCoverUploader?.querySelector('.placeholder-text');
    if (placeholderText) {
      placeholderText.innerHTML = frontCoverPlaceholderHtml(usesExtras
        ? `Add covers 13-${count} using the Additional Covers section`
        : `Star ${count} titles to include in the collage`);
    }
    // An undo can bring back the tri-fold from behind the open search.
    if (!CONFIG.FORMATS[getFormat()].extraCoversGrid) closeExtraCoverSearchModal();
  }

  /**
   * Set the shown format's cover count; the other format's is untouched.
   * A count above the default clears the front cover and stars more titles
   * up to it; the default (12, or the tri-fold's 15) unstars titles past
   * it. Redraws the collage where there are enough covers.
   *
   * With isRestoring=true only the controls and the list are refreshed: a
   * loaded state's stars and cover are left as they are, and nothing is
   * drawn or saved.
   *
   * Where the format says so (keepsUploadOnCountChange: the tri-fold), an
   * uploaded cover stays in the box and nothing is drawn over it, unless
   * Create Cover is already drawing one.
   */
  function setCollageCoverCount(count, isRestoring = false) {
    const spec = CONFIG.FORMATS[getFormat()];
    if (spec.coverCounts.indexOf(count) === -1) count = spec.defaultCoverCount;
    _coverCounts[getFormat()] = count;
    updateCoverCountControls();

    // Force scroll recalculation for the Front Cover tab panel
    forceTabScrollRecalc('tab-front-cover');

    const keepsUpload = spec.keepsUploadOnCountChange && hasUploadedCover();
    if (!isRestoring) {
      // Only the format's slots: a title it hides is never starred here
      // and keeps the star it has.
      const formatBooks = getFormatBooks();
      if (count > spec.defaultCoverCount) {
        if (!keepsUpload) clearFrontCoverForExtendedMode();
        // The bifold's 15 slots all fit under 16 and 20, leaving the extras
        // grid room for uploads above the starred range.
        BookUtils.pickAutoStars(formatBooks, count).forEach(book => { book.includeInCollage = true; });
        // extraCollageCovers is never trimmed when the count goes down
        // (or the format has no grid): a user who has 8 extras at 20 and
        // drops to 12 keeps all 8 in memory, and going back brings them
        // back unchanged. renderExtraCoversGrid caps the visible slots at
        // getMaxExtraCovers(), and generateCoverCollage takes only the
        // count's covers.
      } else {
        BookUtils.getStarredBooks(formatBooks).slice(count).forEach(book => { book.includeInCollage = false; });
      }
    }

    renderBooklist();
    if (BookUtils.countUsesExtraCovers(count)) renderExtraCoversGrid();

    if (!isRestoring) {
      if ((!keepsUpload || _collageRegenPromise) && BookUtils.hasEnoughCoversForCollage(getFormatBooks(), extraCollageCovers, count)) {
        generateCoverCollage();
      }
      debouncedSave();
    }
  }
  
  /**
   * The empty front cover box's text, with the shown format's upload
   * sizes. index.html ships the bifold's 12-cover version of it;
   * applyFrontCoverLayout keeps the size line right across a switch.
   * @param {string} howMany - the last line: what Create Cover needs
   */
  function frontCoverPlaceholderHtml(howMany) {
    return 'Click to upload a custom cover<br/><span class="cover-size-hint">'
      + BookUtils.formatUploadHint(CONFIG.FORMATS[getFormat()].frontCoverUploadHint)
      + '</span><br/><br/>OR<br/><br/>Use the Create Cover tool<br/>in the Front Cover tab<br/>(' + howMany + ')';
  }

  /**
   * Empty the front cover box when a count above the format's default is
   * picked: the cover in it no longer matches, and the empty box's text
   * says what the new count needs.
   */
  function clearFrontCoverForExtendedMode() {
    dropFormatCoverRebuild();
    const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
    if (frontCoverImg) {
      // Use transparent gif instead of placehold.co URL
      frontCoverImg.src = CONFIG.TRANSPARENT_GIF;
      frontCoverImg.dataset.isPlaceholder = "true";
    }
    elements.frontCoverUploader?.classList.remove('has-image');
  }
  
  /**
   * Updates the extra covers count display in both section and modal
   */
  function updateExtraCoversCount() {
    const maxExtras = getMaxExtraCovers();
    // Count starred books beyond 12
    const { fromList: starredBeyond12, used } = placeExtraCovers();
    const extraCount = extraCollageCovers.length;
    const totalExtra = starredBeyond12 + used;
    const crowded = hasCrowdedExtras();

    if (elements.extraCoversCount) {
      elements.extraCoversCount.textContent = totalExtra;
    }
    if (elements.extraCoversMax) {
      elements.extraCoversMax.textContent = maxExtras;
    }
    if (elements.extraCoversUsed) {
      elements.extraCoversUsed.textContent = crowded
        ? `, with ${used} of your ${extraCount} added covers. Unstar titles to use the rest.` : '';
    }
    const modalCount = document.getElementById('modal-cover-count');
    if (modalCount) {
      if (starredBeyond12 > 0) {
        modalCount.textContent = `${totalExtra} of ${maxExtras} slots filled (${starredBeyond12} from list, ${crowded ? `${used} of your ${extraCount}` : extraCount} added)`;
      } else {
        modalCount.textContent = `${totalExtra} of ${maxExtras} extra slots filled`;
      }
    }
  }
  
  /**
   * Renders the extra covers grid. Slot count is derived from the
   * current collage cover count: 4 for 16-mode, 8 for 20-mode, 0 for
   * 12-mode and the tri-fold, whose section is hidden: setFormat calls
   * this there and empties the grid, applyState does not and leaves the
   * old slots in it. Shows starred books 13+ first (from list, not
   * removable), then user-added extras.
   */
  function renderExtraCoversGrid() {
    if (!elements.extraCoversGrid) return;
    const maxExtras = getMaxExtraCovers();

    elements.extraCoversGrid.innerHTML = '';

    // Get starred books with covers, take those beyond position 12
    const booksWithCovers = BookUtils.getStarredBooksWithCovers(getFormatBooks());
    const starredBeyond12 = booksWithCovers.slice(CONFIG.MIN_COVERS_FOR_COLLAGE); // Books 13, 14, 15...

    let slotIndex = 0;

    // First: show covers from starred books beyond 12 (from list, not removable)
    for (let i = 0; i < starredBeyond12.length && slotIndex < maxExtras; i++) {
      const book = starredBeyond12[i];
      const slot = document.createElement('div');
      slot.className = 'extra-cover-slot has-cover from-list';
      slot.dataset.slotIndex = slotIndex;
      slot.title = `${book.title} (from your list)`;
      
      const img = document.createElement('img');
      img.src = BookUtils.getBookCoverUrl(book, 'L');
      img.alt = book.title;
      img.onerror = function() {
        this.onerror = null;
        this.src = BookUtils.getBookCoverUrl(book, 'M');
      };
      slot.appendChild(img);
      
      // Label to indicate it's from the list
      const label = document.createElement('span');
      label.className = 'from-list-label';
      label.textContent = `#${13 + i}`;
      slot.appendChild(label);
      
      elements.extraCoversGrid.appendChild(slot);
      slotIndex++;
    }
    
    // Second: show extra covers added via search/upload (removable and draggable)
    for (let i = 0; i < extraCollageCovers.length && slotIndex < maxExtras; i++) {
      const existingCover = extraCollageCovers[i];
      
      if (existingCover && existingCover.coverData) {
        const slot = document.createElement('div');
        slot.className = 'extra-cover-slot has-cover draggable-extra';
        slot.dataset.slotIndex = slotIndex;
        slot.dataset.extraIndex = i;
        slot.dataset.extraId = existingCover.id;
        
        // Drag handle
        const dragHandle = document.createElement('span');
        dragHandle.className = 'extra-drag-handle';
        dragHandle.innerHTML = '⋮⋮';
        dragHandle.title = 'Drag to reorder';
        slot.appendChild(dragHandle);
        
        const img = document.createElement('img');
        img.src = existingCover.coverData;
        img.alt = 'Extra cover';
        slot.appendChild(img);
        
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'remove-btn';
        removeBtn.innerHTML = '&times;';
        removeBtn.title = 'Remove cover';
        removeBtn.onclick = (e) => {
          e.stopPropagation();
          // By id, not position: a drag reorders the grid without
          // rebuilding these buttons.
          removeExtraCoverById(existingCover.id);
          // Folio: wince at cover removal
          if (window.folio) window.folio.react('wince');
        };
        slot.appendChild(removeBtn);
        
        elements.extraCoversGrid.appendChild(slot);
        slotIndex++;
      }
    }
    
    // Third: show empty slots for remaining positions
    while (slotIndex < maxExtras) {
      const slot = document.createElement('div');
      slot.className = 'extra-cover-slot';
      slot.dataset.slotIndex = slotIndex;

      const placeholder = document.createElement('span');
      placeholder.className = 'slot-placeholder';
      placeholder.innerHTML = '<i class="fa-solid fa-plus"></i>';
      slot.appendChild(placeholder);

      // File input for upload
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/*';
      const currentSlotIndex = slotIndex;

      // Shared handler for processing an image file (used by both file input and drag-drop)
      const processExtraCoverFile = (file) => {
        // Check if at max covers total
        const currentCount = getCollageCoverCount();
        if (BookUtils.isAtCoverLimit(getFormatBooks(), extraCollageCovers, currentCount)) {
          showNotification(`Maximum ${currentCount} covers reached.`);
          return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
          compressImage(e.target.result, { maxDimension: 1600 }).then(compressed => {
            addExtraCover(compressed, currentSlotIndex);
          });
        };
        reader.onerror = () => showNotification('Failed to read image file.', 'error');
        reader.readAsDataURL(file);
      };
      
      fileInput.onchange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
          processExtraCoverFile(file);
        }
        e.target.value = ''; // Clear input so same file can be re-selected
      };
      slot.appendChild(fileInput);
      
      slot.onclick = () => fileInput.click();
      
      // Add drag-and-drop support
      setupDragDropUpload(slot, processExtraCoverFile);
      
      elements.extraCoversGrid.appendChild(slot);
      slotIndex++;
    }
    
    updateExtraCoversCount();
  }
  
  /**
   * Adds an extra cover at the specified slot (or next available)
   */
  function addExtraCover(coverData, preferredSlot = null) {
    pushUndo('add-extra-cover');
    // An upload can still be read when the format is switched to one with
    // no grid; it then joins the bifold's extras, which wait there.
    const format = CONFIG.FORMATS[getFormat()].extraCoversGrid ? getFormat() : CONFIG.DEFAULT_FORMAT;
    const currentCount = _coverCounts[format];
    const maxExtras = getMaxExtraCovers(format);
    // Check if at max
    if (BookUtils.isAtCoverLimit(BookUtils.getFormatBooks(myBooklist, format), extraCollageCovers, currentCount)) {
      showNotification(`Maximum ${currentCount} covers reached.`);
      return null;
    }

    const newCover = {
      id: `extra-${crypto.randomUUID()}`,
      coverData: coverData
    };

    if (preferredSlot !== null && preferredSlot < maxExtras) {
      // Insert at specific slot
      if (extraCollageCovers.length <= preferredSlot) {
        extraCollageCovers.push(newCover);
      } else {
        extraCollageCovers.splice(preferredSlot, 0, newCover);
        // Trim if over max slots
        if (extraCollageCovers.length > maxExtras) {
          extraCollageCovers = extraCollageCovers.slice(0, maxExtras);
        }
      }
    } else {
      // Add to end if room
      if (extraCollageCovers.length < maxExtras) {
        extraCollageCovers.push(newCover);
      } else {
        showNotification('All extra cover slots are full.');
        return null;
      }
    }

    renderExtraCoversGrid();
    debouncedSave();

    // Folio: acknowledge extra cover upload
    if (window.folio) window.folio.celebrate({
      reaction: 'nod', state: 'excited', event: 'cover-uploaded',
    });

    // Auto-generate cover when the last slot is filled (if auto-generated image exists)
    const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
    if (format === getFormat() && frontCoverImg?.dataset.isAutoGenerated === 'true') {
      const starredAfterAdd = BookUtils.getStarredBooks(getFormatBooks()).length;
      if (starredAfterAdd + extraCollageCovers.length === currentCount) {
        generateCoverCollage();
      }
    }

    return newCover.id;
  }

  /**
   * Removes an extra cover by its id
   */
  function removeExtraCoverById(coverId) {
    const index = extraCollageCovers.findIndex(c => c.id === coverId);
    if (index !== -1) {
      pushUndo('remove-extra-cover');
      const replaced = hasCoversToSpare(); // an added cover that was waiting takes its place
      extraCollageCovers.splice(index, 1);
      renderExtraCoversGrid();
      renderBooklist();
      debouncedSave();
      if (replaced && hasAutoGeneratedCover()) generateCoverCollage();
      return true;
    }
    return false;
  }
  
  /**
   * Opens the extra cover search modal
   */
  function openExtraCoverSearchModal() {
    if (!elements.extraCoverSearchModal) return;
    elements.extraCoverSearchModal.style.display = 'flex';
    
    // Clear main search field
    const searchInput = document.getElementById('extra-cover-search-input');
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    
    // Clear advanced fields
    ['extra-title-input', 'extra-author-input', 'extra-subject-input', 'extra-isbn-input'].forEach(id => {
      const input = document.getElementById(id);
      if (input) input.value = '';
    });
    
    const resultsContainer = document.getElementById('extra-cover-search-results');
    if (resultsContainer) {
      resultsContainer.innerHTML = '<p class="modal-search-placeholder">Enter a search term to find covers</p>';
    }
    
    // Update count display
    updateExtraCoversCount();
  }
  
  /**
   * Closes the extra cover search modal
   */
  function closeExtraCoverSearchModal() {
    if (elements.extraCoverSearchModal) {
      elements.extraCoverSearchModal.style.display = 'none';
    }
  }
  
  /**
   * Performs search for extra cover modal with advanced fields
   */
  async function searchExtraCovers() {
    const resultsContainer = document.getElementById('extra-cover-search-results');
    if (!resultsContainer) return;
    
    // Build query from all fields
    const keyword = document.getElementById('extra-cover-search-input')?.value?.trim() || '';
    const title = document.getElementById('extra-title-input')?.value?.trim() || '';
    const author = document.getElementById('extra-author-input')?.value?.trim() || '';
    const subject = document.getElementById('extra-subject-input')?.value?.trim() || '';
    const isbn = document.getElementById('extra-isbn-input')?.value?.trim() || '';
    
    // Build query string
    const queryParts = [];
    if (keyword) queryParts.push(keyword);
    if (title) queryParts.push(`title:${title}`);
    if (author) queryParts.push(`author:${author}`);
    if (subject) queryParts.push(`subject:${subject}`);
    if (isbn) queryParts.push(`isbn:${isbn}`);
    
    const query = queryParts.join(' ');
    
    if (!query) {
      resultsContainer.innerHTML = '<p class="modal-search-placeholder">Enter a search term to find covers</p>';
      return;
    }
    
    resultsContainer.innerHTML = '<p class="modal-search-placeholder">Searching...</p>';
    
    try {
      const response = await fetchWithTimeout(`${CONFIG.OPEN_LIBRARY_SEARCH_URL}?q=${encodeURIComponent(query)}&limit=15`, {}, CONFIG.OPEN_LIBRARY_TIMEOUT_MS);
      if (!response.ok) throw new Error('Search failed');
      
      const data = await response.json();
      const books = data.docs || [];
      
      if (books.length === 0) {
        resultsContainer.innerHTML = '<p class="modal-search-placeholder">No results found</p>';
        return;
      }
      
      // Filter to only books with covers
      const booksWithCovers = books.filter(b => b.cover_i);
      
      if (booksWithCovers.length === 0) {
        resultsContainer.innerHTML = '<p class="modal-search-placeholder">No titles with covers found</p>';
        return;
      }
      
      resultsContainer.innerHTML = '';
      const grid = document.createElement('div');
      grid.className = 'modal-results-grid';
      
      booksWithCovers.slice(0, 12).forEach(book => {
        const card = createExtraCoverSearchCard(book);
        grid.appendChild(card);
      });
      
      resultsContainer.appendChild(grid);
      
    } catch (err) {
      console.error('Extra cover search error:', err);
      resultsContainer.innerHTML = '<p class="modal-search-placeholder">Search failed. Please try again.</p>';
    }
  }
  
  /**
   * Creates a search result card for the extra covers modal (matches main search style)
   */
  function createExtraCoverSearchCard(book) {
    const initialCoverId = book.cover_i || 'placehold';
    
    const card = document.createElement('div');
    card.className = 'modal-cover-result book-card';
    card.dataset.key = book.key;
    
    // Cover carousel
    const coverCarousel = document.createElement('div');
    coverCarousel.className = 'cover-carousel';
    
    const coverImg = document.createElement('img');
    coverImg.src = BookUtils.getCoverUrl(initialCoverId, 'L');
    coverImg.alt = `Cover for ${book.title}`;
    coverImg.loading = 'lazy';
    coverImg.onerror = function() {
      this.onerror = null;
      this.src = BookUtils.getCoverUrl(initialCoverId, 'M');
    };
    coverCarousel.appendChild(coverImg);
    
    // Title
    const titleEl = document.createElement('p');
    titleEl.className = 'book-title modal-cover-title';
    titleEl.textContent = book.title || 'Unknown Title';
    
    // Author
    const authorEl = document.createElement('p');
    authorEl.className = 'book-author modal-cover-author';
    const authorName = book.author_name ? book.author_name[0] : 'Unknown Author';
    authorEl.textContent = authorName;
    authorEl.title = authorName;
    
    // Actions group
    const actionsGroup = document.createElement('div');
    actionsGroup.className = 'card-actions-group';
    
    // Carousel controls
    const { carouselControls, state: carouselState } = createCarouselControls(
      coverImg,
      initialCoverId,
      book.key,
      { ariaLive: false, stopPropagation: true }
    );
    
    // Track added cover id for removal
    let addedCoverId = null;
    
    // Add to Collage button
    const addButton = document.createElement('button');
    addButton.className = 'add-to-list-button add-to-collage-button';
    addButton.setAttribute('aria-label', `Add "${book.title}" to collage`);
    addButton.textContent = 'Add to Collage';
    
    addButton.addEventListener('click', async () => {
      // If already added, remove it
      if (addButton.classList.contains('added') && addedCoverId) {
        if (removeExtraCoverById(addedCoverId)) {
          addButton.textContent = 'Add to Collage';
          addButton.classList.remove('added');
          addButton.setAttribute('aria-label', `Add "${book.title}" to collage`);
          addedCoverId = null;
          showNotification(`Removed "${book.title}" from collage`);
        }
        return;
      }
      
      // Check if at limit
      {
        const currentCount = getCollageCoverCount();
        if (BookUtils.isAtCoverLimit(getFormatBooks(), extraCollageCovers, currentCount)) {
          showNotification(`Maximum ${currentCount} covers reached.`);
          return;
        }
      }
      
      addButton.disabled = true;
      const originalText = addButton.textContent;
      addButton.textContent = 'Adding...';
      
      // Get current cover from carousel state
      const currentCoverId = carouselState.allCoverIds[carouselState.currentCoverIndex];
      const largeCoverUrl = BookUtils.getCoverUrl(currentCoverId, 'L');
      const mediumCoverUrl = BookUtils.getCoverUrl(currentCoverId, 'M');
      
      try {
        // Try large first, fallback to medium
        let dataUrl;
        try {
          dataUrl = await loadImageAsDataUrl(largeCoverUrl);
        } catch {
          dataUrl = await loadImageAsDataUrl(mediumCoverUrl);
        }
        
        addedCoverId = addExtraCover(dataUrl);
        if (addedCoverId) {
          addButton.textContent = '✓ Added';
          addButton.classList.add('added');
          addButton.setAttribute('aria-label', `Remove "${book.title}" from collage`);
          addButton.disabled = false;
          showNotification(`Added "${book.title}" to collage`, 'success');
        } else {
          addButton.textContent = originalText;
          addButton.disabled = false;
        }
      } catch {
        addButton.textContent = originalText;
        addButton.disabled = false;
        showNotification('Failed to load cover image', 'error');
      }
    });
    
    // Assemble card
    card.appendChild(coverCarousel);
    card.appendChild(titleEl);
    card.appendChild(authorEl);
    actionsGroup.appendChild(carouselControls);
    actionsGroup.appendChild(addButton);
    card.appendChild(actionsGroup);
    
    return card;
  }
  
  /**
   * Loads an image URL and converts to data URL
   */
  function loadImageAsDataUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.9));
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = reject;
      img.src = url;
    });
  }
  
  /**
   * One cover count button. Radios flip their DOM state BEFORE the
   * `change` event fires, so capture pre-change state via mousedown/keydown
   * on each radio input.
   */
  function bindCoverCountRadio(radio) {
    bindPreChangeCapture(radio, 'set-collage-cover-count');
    radio.addEventListener('change', function() {
      if (!radio.checked) return;
      setCollageCoverCount(parseInt(radio.value, 10));
      // Folio: perk at the mode switch
      if (window.folio) window.folio.react('perk');
    });
  }

  /**
   * Binds events for extra covers feature
   */
  function bindExtraCoversEvents() {
    // Collage cover count radio group: the bifold's, from index.html.
    // updateCoverCountControls builds and binds another format's.
    elements.collageCoverCountRadios.forEach(bindCoverCountRadio);

    // Search button
    const searchBtn = document.getElementById('extra-cover-search-btn');
    if (searchBtn) {
      searchBtn.addEventListener('click', openExtraCoverSearchModal);
    }
    
    // Modal close button
    const modalClose = elements.extraCoverSearchModal?.querySelector('.modal-close');
    if (modalClose) {
      modalClose.addEventListener('click', closeExtraCoverSearchModal);
    }
    
    // Modal Done button
    const modalDone = elements.extraCoverSearchModal?.querySelector('.modal-done-btn');
    if (modalDone) {
      modalDone.addEventListener('click', closeExtraCoverSearchModal);
    }
    
    // Modal overlay click to close - track mousedown to prevent closing during text selection
    if (elements.extraCoverSearchModal) {
      let mouseDownOnOverlay = false;
      elements.extraCoverSearchModal.addEventListener('mousedown', (e) => {
        mouseDownOnOverlay = e.target === elements.extraCoverSearchModal;
      });
      elements.extraCoverSearchModal.addEventListener('click', (e) => {
        if (e.target === elements.extraCoverSearchModal && mouseDownOnOverlay) {
          closeExtraCoverSearchModal();
        }
        mouseDownOnOverlay = false;
      });
      attachEscapeClose(elements.extraCoverSearchModal, closeExtraCoverSearchModal);
    }

    // Modal search submit
    const searchSubmit = document.getElementById('extra-cover-search-submit');
    if (searchSubmit) {
      searchSubmit.addEventListener('click', searchExtraCovers);
    }

    // Modal search input enter key
    const searchInput = document.getElementById('extra-cover-search-input');
    if (searchInput) {
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          searchExtraCovers();
        }
      });
    }

    // Advanced fields enter key support
    ['extra-title-input', 'extra-author-input', 'extra-subject-input', 'extra-isbn-input'].forEach(id => {
      const input = document.getElementById(id);
      if (input) {
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            searchExtraCovers();
          }
        });
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Quick Add
  //
  // Two-tab modal for adding books without going through Open Library:
  //
  //   Single book — 3 inputs (Title required, Author required, Call Number
  //     optional) plus a Title Case toggle. Enter submits the form. Suitable
  //     for adding one book at a time.
  //
  //   Spreadsheet — a textarea where the user pastes tab-separated rows
  //     copied from any spreadsheet app (Google Sheets, Excel, Numbers).
  //     One row per book, columns in order Title / Author / Call Number.
  //     Optional header row auto-detected. Cmd/Ctrl+Enter submits; plain
  //     Enter inserts a newline (inverse of the drafter modal — TSV pastes
  //     are inherently multi-line and arrow-key editing across rows is
  //     part of the use case). Soft cap of CONFIG.QUICK_ADD_MAX_PASTE_ROWS
  //     guards against accidental whole-file pastes.
  //
  // Both tabs apply BookUtils.flipAuthorName ("Smith, John" → "John Smith"
  // when single comma) and the Title Case toggle (independent per tab,
  // both default-on, both reset on each modal open). Both go through the
  // same field set as the search-add flow (title, author, callNumber,
  // authorDisplay = "By <author> - <callNumber>"), so books from either
  // tab are indistinguishable from search-added books once they're in
  // the list. Both tabs also share one pushUndo('add-book') per submit
  // (one per book on Single, one per batch on Spreadsheet).
  //
  // Spreadsheet-tab specifics:
  //  - No description auto-draft per row — would hammer the Apps Script
  //    endpoint for a 50-row paste, and the books have no covers anyway.
  //  - Partial success (overflow rows or skipped invalid rows) keeps the
  //    modal open with an info notification; full success closes the
  //    modal with a success notification.
  //  - Auto-star uses a running counter so the first 12 added books get
  //    starred (matching the per-call behavior of Open Library search-add
  //    across N consecutive adds).
  //
  // The native <input> / <textarea> elements strip formatting on paste,
  // so no extra paste handler is needed (unlike contenteditable book
  // fields which need handlePastePlainText).
  // ---------------------------------------------------------------------------

  // True while the Multiple titles box holds rows an add left behind (no
  // slot, or no Title/Author). Closing the window keeps them, because
  // switching to the roomier format or freeing a slot means closing it.
  // They go once they are added or deleted, or the list is replaced.
  let _quickAddLeftover = false;

  function openQuickAddModal() {
    const modal = document.getElementById('quick-add-modal');
    const titleInput = document.getElementById('quick-add-title');
    const authorInput = document.getElementById('quick-add-author');
    const callInput = document.getElementById('quick-add-callnumber');
    const titleCaseInput = document.getElementById('quick-add-titlecase');
    const errorEl = document.getElementById('quick-add-error');
    const multiText = document.getElementById('quick-add-multi-text');
    const multiTitleCase = document.getElementById('quick-add-multi-titlecase');
    const multiError = document.getElementById('quick-add-multi-error');
    if (!modal) return;

    // Reset Single pane fields and toggle.
    if (titleInput) titleInput.value = '';
    if (authorInput) authorInput.value = '';
    if (callInput) callInput.value = '';
    if (titleCaseInput) titleCaseInput.checked = true;
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
    updateQuickAddSubmitEnabled();

    // Reset Multiple titles pane fields, toggle, and paste status.
    const leftover = _quickAddLeftover && multiText ? BookUtils.parseQuickAddTsv(multiText.value) : null;
    if (leftover) {
      multiText.select(); // so pasting another list replaces them
    } else {
      _quickAddLeftover = false;
      if (multiText) multiText.value = '';
      if (multiTitleCase) multiTitleCase.checked = true;
    }
    if (multiError) {
      multiError.hidden = true;
      multiError.textContent = '';
    }
    // Off every time, rows left from last time or not: it spends drafts.
    const draftRow = document.getElementById('quick-add-draft-row');
    if (draftRow) {
      draftRow.hidden = !canDraftUnasked();
      document.getElementById('quick-add-draft').checked = false;
      updateQuickAddDraftCost();
    }
    const pasteStatus = document.getElementById('quick-add-paste-status');
    if (pasteStatus) {
      const n = leftover ? leftover.rows.length : 0;
      pasteStatus.textContent = n ? n + (n === 1 ? ' row' : ' rows') + ' from last time ' + (n === 1 ? 'is' : 'are') + ' still here.' : '';
      pasteStatus.classList.remove('is-success', 'is-error');
    }

    // Default to the Multiple titles tab on open — the workhorse path
    // (clipboard / extension / spreadsheet paste). The Single title tab
    // stays one click away for the occasional one-off.
    setQuickAddTab('multi');

    modal.style.display = 'flex';
    // Focus on next tick so the modal is visible first (some browsers
    // refuse focus on display:none → flex transitions in the same tick).
    setTimeout(function() { if (titleInput) titleInput.focus(); }, 0);
  }

  /** The format's empty slots, in list order. */
  function emptySlotIndexes() {
    return myBooklist.map((_, i) => i).filter(i => myBooklist[i].isBlank && i < MAX_BOOKS);
  }

  /** How many drafts Add would use, under the drafting checkbox while it is ticked. */
  function updateQuickAddDraftCost() {
    const box = document.getElementById('quick-add-draft');
    const line = document.getElementById('quick-add-draft-cost');
    if (!box || !line) return;
    line.hidden = !box.checked;
    if (!box.checked) return;
    const parsed = BookUtils.parseQuickAddTsv(document.getElementById('quick-add-multi-text').value, {
      maxRows: CONFIG.QUICK_ADD_MAX_PASTE_ROWS,
    });
    const rows = parsed ? parsed.rows.filter(row => row.title && row.author).length : 0;
    const perPerson = window.LIBRARY_CONFIG?.drafterDailyLimitPerPerson;
    line.textContent = BookUtils.formatDraftCost(Math.min(rows, emptySlotIndexes().length),
      Number.isInteger(perPerson) && perPerson >= 0 ? perPerson : CONFIG.DRAFTER_DAILY_LIMIT);
  }

  function closeQuickAddModal() {
    const modal = document.getElementById('quick-add-modal');
    if (modal) modal.style.display = 'none';
  }

  // Reset modal: the header's Reset button (and its More-menu proxy on
  // phones) opens this. Cancel takes focus so Enter or Space right after
  // opening does nothing destructive.
  function openResetModal() {
    const modal = document.getElementById('reset-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    setTimeout(function() { document.getElementById('reset-cancel-btn')?.focus(); }, 0);
  }

  function closeResetModal() {
    const modal = document.getElementById('reset-modal');
    if (modal) modal.style.display = 'none';
  }

  function bindResetModalEvents() {
    const modal = document.getElementById('reset-modal');
    if (!modal) return;
    document.getElementById('reset-close-btn')?.addEventListener('click', closeResetModal);
    document.getElementById('reset-cancel-btn')?.addEventListener('click', closeResetModal);
    document.getElementById('reset-clear-content-btn')?.addEventListener('click', () => {
      closeResetModal();
      clearContentKeepStyles();
    });
    document.getElementById('reset-everything-btn')?.addEventListener('click', () => {
      closeResetModal();
      resetToBlank();
    });
    attachOverlayClickClose(modal, closeResetModal);
    attachEscapeClose(modal, closeResetModal);
  }

  // Toggle which Quick Add tab is visible. Manages the tab buttons'
  // active state + ARIA + tabindex (active tab gets 0 for keyboard
  // navigation; inactive gets -1 so Tab skips it), the pane visibility,
  // and reconfigures the single shared submit button so it acts like a
  // form submit on Single (preserving native Enter-in-input submission
  // via type="submit" + form="quick-add-form") and a plain button on
  // Multi (click → submitQuickAddMulti via the data-mode-aware listener
  // wired in bindQuickAddEvents). Focuses the right input/textarea on
  // the next tick.
  function setQuickAddTab(name) {
    const tabSingle = document.getElementById('quick-add-tab-single');
    const tabMulti = document.getElementById('quick-add-tab-multi');
    const paneSingle = document.getElementById('quick-add-form');
    const paneMulti = document.getElementById('quick-add-pane-multi');
    const submitBtn = document.getElementById('quick-add-submit-btn');
    if (!tabSingle || !tabMulti || !paneSingle || !paneMulti) return;

    const active = (name === 'multi') ? 'multi' : 'single';

    tabSingle.classList.toggle('active', active === 'single');
    tabMulti.classList.toggle('active', active === 'multi');
    tabSingle.setAttribute('aria-selected', active === 'single' ? 'true' : 'false');
    tabMulti.setAttribute('aria-selected', active === 'multi' ? 'true' : 'false');
    tabSingle.tabIndex = active === 'single' ? 0 : -1;
    tabMulti.tabIndex = active === 'multi' ? 0 : -1;

    paneSingle.hidden = active !== 'single';
    paneMulti.hidden = active !== 'multi';

    if (submitBtn) {
      submitBtn.dataset.mode = active;
      if (active === 'single') {
        submitBtn.type = 'submit';
        submitBtn.setAttribute('form', 'quick-add-form');
      } else {
        submitBtn.type = 'button';
        submitBtn.removeAttribute('form');
      }
    }
    updateQuickAddSubmitEnabled();

    setTimeout(function() {
      if (active === 'single') {
        const t = document.getElementById('quick-add-title');
        if (t) t.focus();
      } else {
        const t = document.getElementById('quick-add-multi-text');
        if (t) t.focus();
      }
    }, 0);
  }

  // Enable the unified submit button only when the active tab has the
  // required input. On Single: both Title and Author must have content.
  // On Multi: the textarea must have any non-whitespace content. Mode
  // is read from the button's data-mode attribute (set by setQuickAddTab).
  function updateQuickAddSubmitEnabled() {
    const submitBtn = document.getElementById('quick-add-submit-btn');
    if (!submitBtn) return;
    const mode = submitBtn.dataset.mode === 'multi' ? 'multi' : 'single';
    let ready;
    if (mode === 'single') {
      const titleInput = document.getElementById('quick-add-title');
      const authorInput = document.getElementById('quick-add-author');
      ready = !!(titleInput && authorInput
        && titleInput.value.trim().length > 0
        && authorInput.value.trim().length > 0);
    } else {
      const multiText = document.getElementById('quick-add-multi-text');
      ready = !!(multiText && multiText.value.trim().length > 0);
    }
    submitBtn.disabled = !ready;
  }

  function submitQuickAdd() {
    const titleInput = document.getElementById('quick-add-title');
    const authorInput = document.getElementById('quick-add-author');
    const callInput = document.getElementById('quick-add-callnumber');
    const titleCaseToggle = document.getElementById('quick-add-titlecase');
    const errorEl = document.getElementById('quick-add-error');
    if (!titleInput || !authorInput || !errorEl) return;

    let title = (titleInput.value || '').trim();
    let author = (authorInput.value || '').trim();
    const callNumberRaw = (callInput && callInput.value ? callInput.value : '').trim();

    if (!title || !author) {
      errorEl.textContent = 'Title and Author are required.';
      errorEl.hidden = false;
      return;
    }

    if (titleCaseToggle && titleCaseToggle.checked) {
      title = BookUtils.toTitleCase(title);
    }
    author = BookUtils.flipAuthorName(author);

    // Find the next blank slot, mirroring handleAddToList's logic.
    const firstBlankIndex = myBooklist.findIndex(function(item, index) {
      return item.isBlank && index < MAX_BOOKS;
    });
    if (firstBlankIndex === -1) {
      errorEl.textContent = noEmptySlotsMessage('No empty title slots left. Remove a title first, or turn off the QR/branding toggles to free up a slot.');
      errorEl.hidden = false;
      return;
    }

    const callNumber = callNumberRaw || CONFIG.PLACEHOLDERS.callNumber;
    // Build authorDisplay so the byline renders "By <author> - <callNumber>",
    // matching the search-added pattern.
    const authorDisplay = 'By ' + author + ' - ' + callNumber;
    const currentStarredCount = BookUtils.getStarredBooks(getFormatBooks()).length;

    const newBook = {
      key: 'quickadd-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      isBlank: false,
      title: title,
      author: author,
      callNumber: callNumber,
      authorDisplay: authorDisplay,
      description: CONFIG.PLACEHOLDERS.description,
      cover_ids: [],
      currentCoverIndex: 0,
      customCoverData: CONFIG.PLACEHOLDER_COVER_URL,
      includeInCollage: currentStarredCount < getAutoStarLimit(),
    };

    pushUndo('add-book');
    myBooklist[firstBlankIndex] = newBook;

    if (window.folio) {
      window.folio.celebrate({ reaction: 'nod', state: 'excited', event: 'quick-add-single' });
    }
    celebrateIfSlotsFull();

    closeQuickAddModal();
    renderBooklist();
    debouncedSave();
  }

  /**
   * Folio's "every slot filled" beat, for any add path. It waits past the
   * add's own celebration so the two lines don't collide.
   */
  function celebrateIfSlotsFull() {
    if (!window.folio) return;
    if (!getFormatBooks().every(function(b) { return !b.isBlank; })) return;
    setTimeout(function() {
      if (window.folio) window.folio.celebrate({
        state: 'excited', event: 'slots-full', returnAfter: 5000,
      });
    }, 4200);
  }

  // Spreadsheet-tab submit. Parses pasted TSV, validates, applies title
  // case + author flip, and fills as many blank slots as it can. Single
  // pushUndo for the whole batch, single Folio celebrate, single render
  // and save. See the Quick Add comment block for design rationale.
  function submitQuickAddMulti() {
    const textarea = document.getElementById('quick-add-multi-text');
    const titleCaseToggle = document.getElementById('quick-add-multi-titlecase');
    const errorEl = document.getElementById('quick-add-multi-error');
    if (!textarea || !errorEl) return;

    const setError = (msg) => {
      errorEl.textContent = msg;
      errorEl.hidden = false;
    };

    const parsed = BookUtils.parseQuickAddTsv(textarea.value, {
      maxRows: CONFIG.QUICK_ADD_MAX_PASTE_ROWS,
    });
    if (!parsed) {
      setError('Paste tab-separated rows from a spreadsheet (Google Sheets, Excel, Numbers).');
      return;
    }

    // Detect "no tabs anywhere" — every parsed row has empty author and
    // empty callNumber (i.e. nothing got split). Helps users who pasted
    // CSV or plain text by mistake.
    const everyRowSingleCell = parsed.rows.every(function(r) {
      return !r.author && !r.callNumber;
    });
    if (everyRowSingleCell && parsed.rows.length > 0) {
      setError('No tabs found. Copy from a spreadsheet so cells are tab-separated. Pasting from a CSV file or Word table won’t work. Open it in a spreadsheet first.');
      return;
    }

    // Each valid entry keeps its index into parsed.rows so the
    // partial-success path below can trim exactly the added rows out
    // of the textarea via BookUtils.removeQuickAddRows.
    const valid = [];
    let skipped = 0;
    parsed.rows.forEach(function(row, idx) {
      if (row.title && row.author) {
        valid.push({ row: row, idx: idx });
      } else {
        skipped++;
      }
    });

    if (valid.length === 0) {
      setError('No valid rows. Each row needs a Title and an Author, separated by tabs.');
      return;
    }

    // Said wherever the paste is too long for this format and another holds more.
    const roomier = _trifoldAvailable ? BookUtils.formatRoomierNote(getFormat()) : '';
    const roomierNote = roomier && ' ' + roomier;

    const blanks = emptySlotIndexes();
    if (blanks.length === 0) {
      _quickAddLeftover = true;
      setError(noEmptySlotsMessage('No empty title slots. Remove a title first or turn off the QR / branding toggles.' + roomierNote));
      return;
    }

    const useTitleCase = !!(titleCaseToggle && titleCaseToggle.checked);
    const toAdd = Math.min(valid.length, blanks.length);
    const overflow = valid.length - toAdd;

    pushUndo('add-book');
    let starred = BookUtils.getStarredBooks(getFormatBooks()).length;
    const batchStamp = Date.now();

    for (let i = 0; i < toAdd; i++) {
      const row = valid[i].row;
      const title = useTitleCase ? BookUtils.toTitleCase(row.title) : row.title;
      const author = BookUtils.flipAuthorName(row.author);
      const callNumber = row.callNumber || CONFIG.PLACEHOLDERS.callNumber;
      // row.coverUrl comes from an optional 4th column. The Booklister
      // Helper browser extension fills it with the cover embedded as a
      // data:image URL; a hand-made spreadsheet can put a plain http(s)
      // image link there instead. Plain 3-column pastes leave it empty,
      // in which case we fall back to the cover-pending placeholder.
      // parseQuickAddTsv has already reduced it to http(s) or
      // data:image, or empty.
      const coverUrl = row.coverUrl || CONFIG.PLACEHOLDER_COVER_URL;
      const include = starred < getAutoStarLimit();
      if (include) starred++;

      myBooklist[blanks[i]] = {
        key: 'quickadd-' + batchStamp + '-' + i + '-' + Math.random().toString(36).slice(2, 8),
        isBlank: false,
        title: title,
        author: author,
        callNumber: callNumber,
        authorDisplay: 'By ' + author + ' - ' + callNumber,
        description: CONFIG.PLACEHOLDERS.description,
        cover_ids: [],
        currentCoverIndex: 0,
        customCoverData: coverUrl,
        includeInCollage: include,
      };
    }
    const draftAsked = canDraftUnasked() && !!document.getElementById('quick-add-draft')?.checked;
    const drafting = draftAsked && !isExportingPdf; // the PDF would print "Drafting..."
    if (drafting) startDraftRun(blanks.slice(0, toAdd).map(i => myBooklist[i]));

    // A one-row paste is one title, not "a stack".
    if (window.folio) {
      window.folio.celebrate({
        reaction: 'nod', state: 'excited',
        event: toAdd === 1 ? 'book-added' : 'quick-add-multi',
      });
    }
    celebrateIfSlotsFull();
    renderBooklist();
    debouncedSave();
    pumpDraftRun();

    // Build the outcome message.
    const added = 'Added ' + toAdd + ' title' + (toAdd === 1 ? '' : 's') + '.'
      + (drafting ? ' Drafting ' + (toAdd === 1 ? 'its description.' : 'their descriptions.')
        : draftAsked ? ' No descriptions drafted, because a PDF is being generated.' : '');
    const headerNote = parsed.headerSkipped ? ' Header row skipped.' : '';
    const truncNote = parsed.truncated
      ? ' Only the first ' + parsed.truncatedAt + ' rows were processed this time.'
      : '';

    if (overflow === 0 && skipped === 0) {
      // Plain success: close modal, success notification.
      _quickAddLeftover = false;
      closeQuickAddModal();
      // The window that had focus is gone; Tab goes on to Stop from here.
      if (drafting) document.getElementById('draft-run')?.focus({ preventScroll: true });
      showNotification(added + headerNote, 'success');
    } else {
      // Partial: stay open and trim ONLY the added rows out of the
      // textarea. What remains is exactly what still needs attention —
      // overflow rows that didn't fit, rows skipped for a missing
      // Title/Author (fixable in place), and anything past the
      // truncation cap — so the user can adjust and resubmit without
      // re-pasting, and can't accidentally re-add what already went in.
      const addedIdx = new Set(valid.slice(0, toAdd).map(function(v) { return v.idx; }));
      textarea.value = BookUtils.removeQuickAddRows(textarea.value, addedIdx, parsed.headerSkipped);
      _quickAddLeftover = true;
      const pasteStatus = document.getElementById('quick-add-paste-status');
      if (pasteStatus) pasteStatus.textContent = ''; // its row count is out of date
      updateQuickAddDraftCost(); // likewise
      let msg = added;
      const showRoomier = overflow > 0 && !!roomierNote;
      if (overflow > 0) msg += ' ' + overflow + ' didn’t fit (no more empty slots).' + roomierNote;
      if (skipped > 0) msg += ' ' + skipped + ' skipped (missing Title or Author).';
      msg += headerNote + truncNote;
      msg += ' The rows that weren’t added are still in the box.';
      showNotification(msg, 'info', true, showRoomier ? CONFIG.NOTIFICATION_DURATION_LONG_MS : null);
    }
  }

  // ---------------------------------------------------------------------------
  // Title capitalization transforms (Text & Styling tab)
  //
  // Rewrites the titles ALREADY in the list rather than transforming them
  // at add time. Quick Add's per-tab Title Case checkboxes are unchanged
  // and still govern what happens on add; this is the after-the-fact fix
  // for when a paste arrives in the wrong convention. Because one undo
  // entry covers the whole batch, pressing the wrong button costs one
  // Ctrl+Z, which is what makes it safe to leave the add-time default
  // alone.
  //
  // Titles only. Author names are deliberately out of scope: "bell hooks"
  // and "de la Cruz" are correct as catalogued, and the Booklister Helper
  // extension already cleans and flips them on the way in. The front cover
  // header has its own twin of these buttons (applyCoverCaseTransform
  // below), which shares TITLE_CASE_TRANSFORMS but acts on the textarea.
  // ---------------------------------------------------------------------------

  const TITLE_CASE_TRANSFORMS = {
    // A title that is entirely uppercase reads to toTitleCase as a run of
    // acronyms, so it would pass through untouched — which the UPPERCASE
    // button below makes reachable in one click. Flatten the case first in
    // that one case so the three buttons compose in any order. This lives
    // here rather than inside BookUtils.toTitleCase on purpose: Quick Add's
    // add-time behavior is unchanged, and so is that function's test suite.
    title: {
      label: 'Title Case',
      fn: (s) => BookUtils.toTitleCase(BookUtils.isCaselessTitle(s) ? BookUtils.toSentenceCase(s) : s),
    },
    sentence: { label: 'sentence case', fn: (s) => BookUtils.toSentenceCase(s) },
    // No BookUtils wrapper for this one: String.prototype.toUpperCase is
    // already the whole behavior, and a pass-through in book-utils.js
    // would be a function with nothing to test.
    upper: { label: 'UPPERCASE', fn: (s) => s.toUpperCase() },
  };

  /**
   * Whether a book's title is real content worth transforming. Skips
   * blank slots and the untouched placeholder so pressing a button on a
   * half-filled list doesn't stamp "[enter title]" into the empty rows.
   */
  function hasTransformableTitle(book) {
    if (!book || book.isBlank) return false;
    const title = (book.title || '').trim();
    return !!title && title !== CONFIG.PLACEHOLDERS.title;
  }

  function applyTitleCaseTransform(mode) {
    const transform = TITLE_CASE_TRANSFORMS[mode];
    if (!transform) return;

    const targets = getFormatBooks().filter(hasTransformableTitle);
    if (targets.length === 0) {
      showNotification('No titles to convert yet.', 'info');
      return;
    }

    // Count the titles the transform actually CHANGES, not the ones it
    // touches, so the message reports work done rather than buttons
    // pressed. Both transforms are idempotent, so a list already in the
    // requested case bails here and never costs an undo entry.
    const pending = targets.filter((book) => transform.fn(book.title) !== book.title);
    if (pending.length === 0) {
      // Deliberately does NOT claim the titles are already in the
      // requested case. They may not be: an all-caps title passes
      // through toTitleCase untouched (every word trips its
      // acronym-preservation branch), so "already in Title Case" would
      // be a flat lie about titles that are plainly shouting.
      showNotification('No titles changed.', 'info');
      return;
    }

    // Group per mode so Title Case followed by sentence case are two
    // separate undo steps rather than coalescing into one.
    pushUndo('convert-title-case-' + mode);
    pending.forEach((book) => { book.title = transform.fn(book.title); });

    renderBooklist();
    debouncedSave();
    showNotification(
      'Converted ' + pending.length + ' title' + (pending.length === 1 ? '' : 's')
        + ' to ' + transform.label + '.',
      'success'
    );
  }

  /**
   * Enable the transform buttons only when there's something to convert.
   * Called from renderBooklist so it tracks adds, deletes, loads and
   * undo/redo without needing listeners of its own.
   */
  function updateTitleCaseButtonsState() {
    const enabled = getFormatBooks().some(hasTransformableTitle);
    [elements.applyTitleCaseBtn, elements.applySentenceCaseBtn, elements.applyUpperCaseBtn].forEach((btn) => {
      if (btn) btn.disabled = !enabled;
    });
    // The disabled buttons are invisible while the disclosure is closed, so
    // the summary itself is muted too. Otherwise a fresh empty list looks
    // identical to a list that's ready to convert.
    if (elements.titleCaseGroup) {
      elements.titleCaseGroup.classList.toggle('is-empty', !enabled);
    }
  }

  // ---------------------------------------------------------------------------
  // Cover header capitalization (Front Cover tab)
  //
  // The same three buttons as the Title box, sitting under the header
  // textarea. They exist to invite experimenting ("what does this look
  // like in caps?") more than to repair a paste, which is why they act on
  // the highlighted part of the text when there is one: that gives
  // per-line and per-word control without a disclosure in every Line
  // style box. With nothing highlighted, every line changes.
  //
  // The highlight survives the press (the buttons suppress mousedown's
  // default so the textarea keeps focus, and the changed range is
  // re-selected), so pressing through all three on the same words costs
  // one highlight. The range logic lives in BookUtils.transformTextSelection.
  // ---------------------------------------------------------------------------

  // Whether the textarea's current selection is still one the user meant
  // for these buttons. A textarea keeps its selection after it loses
  // focus, but browsers stop drawing it, so a highlight made minutes ago
  // and forgotten would silently narrow a later press. It stays live only
  // while focus is in the textarea or has moved from there to the buttons.
  let _coverCaseSelectionLive = false;

  function applyCoverCaseTransform(mode) {
    const transform = TITLE_CASE_TRANSFORMS[mode];
    const input = elements.coverTitleInput;
    if (!transform || !input) return;

    const useSelection = document.activeElement === input || _coverCaseSelectionLive;
    const start = useSelection ? input.selectionStart : 0;
    const end = useSelection ? input.selectionEnd : 0;
    const result = BookUtils.transformTextSelection(input.value, start, end, transform.fn);
    if (result.text === input.value) {
      showNotification('No text changed.', 'info');
      return;
    }

    // Group per mode so pressing through the three buttons gives one undo
    // step each rather than coalescing into one.
    pushUndo('convert-cover-case-' + mode);
    input.value = result.text;
    input.setSelectionRange(result.start, result.end);

    // The textarea's own input handler never fires for a programmatic
    // write, so do its work here. Its pre-edit snapshot is reset too: one
    // captured before this press would otherwise be committed by the next
    // keystroke, and undoing that typing would also undo this press.
    clearPreEditSnapshot();
    if (document.activeElement === input) capturePreEditSnapshot();
    if (elements.coverAdvancedToggle?.checked) updateCoverLineStyleGroups();
    updateCoverCaseButtonsState();
    debouncedSave();
    debouncedCoverRegen();
  }

  /**
   * Enable the cover case buttons only when the header has text. Called
   * from the textarea's input handler and from toggleCoverMode, which
   * every programmatic write (applyState, looks, undo/redo, reset) runs
   * through after setting the value.
   */
  function updateCoverCaseButtonsState() {
    const enabled = BookUtils.splitCoverLines(elements.coverTitleInput?.value || '').length > 0;
    [elements.applyCoverTitleCaseBtn, elements.applyCoverSentenceCaseBtn, elements.applyCoverUpperCaseBtn]
      .forEach((btn) => { if (btn) btn.disabled = !enabled; });
    if (elements.coverCaseGroup) {
      elements.coverCaseGroup.classList.toggle('is-empty', !enabled);
    }
  }

  // ---------------------------------------------------------------------------
  // Byline word transform (Author style box)
  //
  // The author line is a single hand-editable string ("By Ada Lovelace -
  // 510 LOV"), so swapping the leading word is a rewrite of content the
  // user can already type over, not a setting. It is deliberately one-shot:
  // books added after a press keep the default "By", which is the right
  // trade for a workflow that pastes a whole list at once and formats it
  // afterwards. Nothing about the chosen word is serialized.
  //
  // The words come from CONFIG.BYLINE_PREFIXES, which is also what
  // getAiDescription's author parse strips. One list, so a word the
  // buttons can write is always a word the drafter can read back.
  // ---------------------------------------------------------------------------

  /**
   * The author line as the user sees it. Search-added books carry
   * authorDisplay: null and have the line derived at render time, so a
   * transform that only read the field would silently skip them.
   */
  function currentAuthorLine(bookItem) {
    if (bookItem.authorDisplay !== null && bookItem.authorDisplay !== undefined) {
      return bookItem.authorDisplay;
    }
    return bookItem.author && bookItem.author.startsWith('[Enter')
      ? `${bookItem.author} - ${bookItem.callNumber}`
      : `By ${bookItem.author} - ${bookItem.callNumber}`;
  }

  /**
   * Whether a book's byline is real content worth rewriting. Blank slots
   * are skipped for two reasons: their line carries no byline word to
   * begin with, and writing one onto them would push authorDisplay off
   * CONFIG.PLACEHOLDERS.authorWithCall, which is the sentinel
   * BookUtils.isDraftStateEffectivelyEmpty checks before suppressing the
   * "Draft restored" toast on an empty draft.
   */
  function hasTransformableByline(book) {
    if (!book || book.isBlank) return false;
    const line = (currentAuthorLine(book) || '').trim();
    return !!line && line !== CONFIG.PLACEHOLDERS.authorWithCall;
  }

  function applyBylinePrefixTransform(prefix) {
    const want = (prefix === null || prefix === undefined) ? '' : String(prefix);
    const label = want || 'no byline word';

    const targets = getFormatBooks().filter(hasTransformableByline);
    if (targets.length === 0) {
      showNotification('No author lines to change yet.', 'info');
      return;
    }

    // Resolve every line first so the count reports work done rather than
    // buttons pressed. setBylinePrefix returns null both for "already
    // correct" and for "cannot tell the opener from the name", which are
    // the same thing from here: leave that book alone.
    const pending = [];
    targets.forEach((book) => {
      const next = BookUtils.setBylinePrefix(currentAuthorLine(book), want);
      if (next !== null) pending.push({ book, next });
    });

    if (pending.length === 0) {
      // Non-committal on purpose. A line with a hand-written opener AND a
      // hand-corrected name is deliberately left alone, so "already set"
      // would be a claim this transform has not verified.
      showNotification('No author lines changed.', 'info');
      return;
    }

    // Grouped per word so By then Por are two undo steps, matching the
    // case buttons.
    pushUndo('set-byline-prefix-' + (want || 'none'));
    pending.forEach((entry) => { entry.book.authorDisplay = entry.next; });

    renderBooklist();
    debouncedSave();

    const skipped = targets.length - pending.length;
    showNotification(
      'Changed ' + pending.length + ' author line' + (pending.length === 1 ? '' : 's')
        + ' to ' + label + (skipped > 0 ? '. ' + skipped + ' left alone.' : '.'),
      'success'
    );
  }

  /**
   * Fill the word picker from CONFIG.BYLINE_PREFIXES, plus the
   * remove-it-entirely option. Generated rather than written in the
   * markup so adding a language is a single CONFIG entry.
   *
   * A picker rather than one button per word: capitalization over in the
   * Title box is a closed set of three, but this set grows with every
   * language the library runs displays in, and six buttons in this panel
   * measure 38px each.
   */
  function initBylinePrefixSelect() {
    const select = elements.bylinePrefixSelect;
    if (!select) return;
    select.innerHTML = '';
    const words = Array.isArray(CONFIG.BYLINE_PREFIXES) ? CONFIG.BYLINE_PREFIXES : [];
    words.forEach((entry) => {
      const opt = document.createElement('option');
      opt.value = entry.value;
      opt.textContent = entry.label;
      select.appendChild(opt);
    });
    // Empty value is the remove case, last so the real words read first.
    const none = document.createElement('option');
    none.value = '';
    none.textContent = 'No byline word';
    select.appendChild(none);
    updateBylineButtonsState();
  }

  /**
   * Mirror of updateTitleCaseButtonsState: disable the picker and its
   * Apply button when there is nothing to change, and mute the summary
   * so that state is legible while the disclosure is closed.
   */
  function updateBylineButtonsState() {
    const enabled = getFormatBooks().some(hasTransformableByline);
    if (elements.bylinePrefixSelect) elements.bylinePrefixSelect.disabled = !enabled;
    if (elements.applyBylinePrefixBtn) elements.applyBylinePrefixBtn.disabled = !enabled;
    if (elements.bylinePrefixGroup) {
      elements.bylinePrefixGroup.classList.toggle('is-empty', !enabled);
    }
  }

  // ---------------------------------------------------------------------------
  // Book Edit Sheet (phone-sized layouts)
  //
  // On small screens the preview is auto-fit far below 100% zoom, which
  // makes the in-place contenteditable fields impractical to tap and
  // edit. Tapping a book's text block (wired in createListItemDetails)
  // opens this modal with full-size inputs for the same three fields.
  // Saving mirrors the in-place editors' write paths: one pre-mutation
  // undo snapshot, direct mutation of the book object, re-render,
  // debounced autosave. Only fields the user actually changed are
  // written, so opening and saving without edits is a no-op (and a
  // blank book stays blank).
  // ---------------------------------------------------------------------------
  let _bookBeingEdited = null;
  let _bookEditOriginals = null;

  // Sheet-facing values for a book: placeholder sentinels become empty
  // inputs, and the author line is built exactly like the in-place
  // author field so the user edits what they see in the preview.
  function _bookEditPrefill(bookItem) {
    const title = bookItem.title === CONFIG.PLACEHOLDERS.title ? '' : bookItem.title;
    let authorLine;
    if (bookItem.authorDisplay !== null && bookItem.authorDisplay !== undefined) {
      authorLine = bookItem.authorDisplay;
    } else {
      authorLine = bookItem.author.startsWith('[Enter')
        ? `${bookItem.author} - ${bookItem.callNumber}`
        : `By ${bookItem.author} - ${bookItem.callNumber}`;
    }
    if (authorLine === CONFIG.PLACEHOLDERS.authorWithCall) authorLine = '';
    const description = bookItem.description === CONFIG.PLACEHOLDERS.description ? '' : bookItem.description;
    return { title, authorLine, description };
  }

  function openBookEditSheet(bookItem) {
    const modal = document.getElementById('book-edit-modal');
    const titleInput = document.getElementById('book-edit-title');
    const authorInput = document.getElementById('book-edit-author');
    const descInput = document.getElementById('book-edit-description');
    if (!modal || !titleInput || !authorInput || !descInput) return;

    _bookBeingEdited = bookItem;
    _bookEditOriginals = _bookEditPrefill(bookItem);
    titleInput.value = _bookEditOriginals.title;
    authorInput.value = _bookEditOriginals.authorLine;
    descInput.value = _bookEditOriginals.description;

    resetBookEditDeleteConfirm();
    updateBookEditActions();
    modal.style.display = 'flex';
    // Focus on next tick so the modal is visible first (some browsers
    // refuse focus on display:none → flex transitions in the same tick).
    // Focus the Star button rather than the title field: the sheet only
    // opens at phone width, where a focused text field raises the
    // keyboard over the action buttons before the user has chosen to type.
    // The first ENABLED action, since Star is disabled on a blank slot or
    // when the collage is full.
    const firstAction = modal.querySelector('.book-edit-action:not([disabled]):not([hidden])');
    setTimeout(function() { (firstAction || titleInput).focus(); }, 0);
  }

  // Sync the sheet's action buttons with the book being edited. Called on
  // open and after every action that leaves the sheet open (star, move),
  // since those re-render the list and can change the position, the star
  // state and the collage limit.
  function updateBookEditActions() {
    const book = _bookBeingEdited;
    if (!book) return;
    const index = myBooklist.indexOf(book);
    const isBlank = !!book.isBlank;

    const starBtn = document.getElementById('book-edit-star-btn');
    const starLabel = document.getElementById('book-edit-star-label');
    const starNote = document.getElementById('book-edit-star-note');
    if (starBtn) {
      const { isStarred, atLimit, maxCovers } = getStarLimitState(book);
      const blocked = isBlank || (!isStarred && atLimit);
      starBtn.disabled = blocked;
      starBtn.setAttribute('aria-pressed', String(isStarred));
      if (starLabel) starLabel.textContent = isStarred ? 'Starred for cover' : 'Star for cover';
      if (starNote) {
        starNote.hidden = !(!isBlank && !isStarred && atLimit);
        starNote.textContent = `All ${maxCovers} cover spots are taken. Unstar another title to star this one.`;
      }
    }

    const position = document.getElementById('book-edit-position');
    if (position) position.textContent = index >= 0 ? `${index + 1} of ${MAX_BOOKS}` : '';
    const upBtn = document.getElementById('book-edit-up-btn');
    const downBtn = document.getElementById('book-edit-down-btn');
    if (upBtn) upBtn.disabled = index <= 0;
    if (downBtn) downBtn.disabled = index < 0 || index >= MAX_BOOKS - 1;

    // Same gate as the Magic button beside each title on desktop.
    const draftBtn = document.getElementById('book-edit-draft-btn');
    if (draftBtn) {
      draftBtn.hidden = !isDrafterAvailable();
      draftBtn.disabled = isBlank || isBeingDrafted(book.key);
    }
    const deleteBtn = document.getElementById('book-edit-delete-btn');
    if (deleteBtn) deleteBtn.disabled = isBlank;
  }

  // Delete asks for a second tap instead of a dialog: on desktop the X is a
  // small target beside the title, but here it is a large button a thumb
  // can hit on the way to something else, and undo sits behind the
  // collapsed zoom bar in Preview.
  let _bookEditDeleteTimer = null;
  function resetBookEditDeleteConfirm() {
    clearTimeout(_bookEditDeleteTimer);
    const btn = document.getElementById('book-edit-delete-btn');
    const label = document.getElementById('book-edit-delete-label');
    if (btn) btn.classList.remove('is-confirming');
    if (label) label.textContent = 'Delete';
  }

  function closeBookEditSheet() {
    const modal = document.getElementById('book-edit-modal');
    if (modal) modal.style.display = 'none';
    resetBookEditDeleteConfirm();
    _bookBeingEdited = null;
    _bookEditOriginals = null;
  }

  function saveBookEditSheet() {
    const book = _bookBeingEdited;
    const originals = _bookEditOriginals;
    const titleInput = document.getElementById('book-edit-title');
    const authorInput = document.getElementById('book-edit-author');
    const descInput = document.getElementById('book-edit-description');
    if (!book || !originals || !titleInput || !authorInput || !descInput) {
      closeBookEditSheet();
      return;
    }

    const title = titleInput.value;
    const authorLine = authorInput.value;
    const description = descInput.value;
    const changed = title !== originals.title ||
      authorLine !== originals.authorLine ||
      description !== originals.description;
    if (!changed) {
      closeBookEditSheet();
      return;
    }

    pushUndo('edit-book-sheet'); // snapshots the pre-mutation state
    if (title !== originals.title) {
      book.title = title;
      if (book.isBlank && title.trim() !== '') book.isBlank = false;
    }
    if (authorLine !== originals.authorLine) book.authorDisplay = authorLine;
    if (description !== originals.description) book.description = description;

    renderBooklist();
    debouncedSave();
    closeBookEditSheet();
    pumpDraftRun(); // its "Drafting..." may be typed over
  }

  function bindBookEditSheetEvents() {
    const modal = document.getElementById('book-edit-modal');
    const closeBtn = document.getElementById('book-edit-close-btn');
    const cancelBtn = document.getElementById('book-edit-cancel-btn');
    const saveBtn = document.getElementById('book-edit-save-btn');

    if (closeBtn) closeBtn.addEventListener('click', closeBookEditSheet);
    if (cancelBtn) cancelBtn.addEventListener('click', closeBookEditSheet);
    if (saveBtn) saveBtn.addEventListener('click', saveBookEditSheet);

    // Title actions. Star and Move leave the sheet open (and any typed but
    // unsaved text in its fields, which Save still writes); Draft and
    // Delete close it. Each calls the function the desktop control calls.
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };
    on('book-edit-star-btn', () => {
      if (!_bookBeingEdited) return;
      toggleBookStar(_bookBeingEdited);
      updateBookEditActions();
    });
    const move = (delta) => {
      const book = _bookBeingEdited;
      if (!book) return;
      const index = myBooklist.indexOf(book);
      if (index < 0) return;
      handleBookReorder(index, index + delta);
      updateBookEditActions();
      // Reaching the top or bottom disables the button just pressed, which
      // would drop keyboard focus out of the sheet; hand it to the other.
      const pressed = document.getElementById(delta < 0 ? 'book-edit-up-btn' : 'book-edit-down-btn');
      const other = document.getElementById(delta < 0 ? 'book-edit-down-btn' : 'book-edit-up-btn');
      if (pressed && pressed.disabled && other && !other.disabled) other.focus();
    };
    on('book-edit-up-btn', () => move(-1));
    on('book-edit-down-btn', () => move(1));
    on('book-edit-draft-btn', () => {
      const book = _bookBeingEdited;
      if (!book) return;
      // Commit typed edits first so the drafter sees the edited title and
      // author, then close: the draft lands in the list, not in this form.
      saveBookEditSheet();
      handleMagicButtonClick(book, { shiftKey: false });
    });
    on('book-edit-delete-btn', () => {
      const book = _bookBeingEdited;
      const btn = document.getElementById('book-edit-delete-btn');
      const label = document.getElementById('book-edit-delete-label');
      if (!book || !btn) return;
      if (!btn.classList.contains('is-confirming')) {
        btn.classList.add('is-confirming');
        if (label) label.textContent = 'Tap again to delete';
        clearTimeout(_bookEditDeleteTimer);
        _bookEditDeleteTimer = setTimeout(resetBookEditDeleteConfirm, 4000);
        return;
      }
      resetBookEditDeleteConfirm();
      const index = myBooklist.indexOf(book);
      // Close WITHOUT saving: handleDeleteBook swaps a new blank object into
      // this slot, so a later Save would write to a book no longer listed.
      closeBookEditSheet();
      if (index >= 0) handleDeleteBook(book, index);
    });

    // Click-outside to dismiss (mousedown-tracked, like the other modals).
    attachOverlayClickClose(modal, closeBookEditSheet);
    attachEscapeClose(modal, closeBookEditSheet);
  }

  function bindQuickAddEvents() {
    const openBtn = document.getElementById('quickAddBtn');
    const closeBtn = document.getElementById('quick-add-close-btn');
    const cancelBtn = document.getElementById('quick-add-cancel-btn');
    const form = document.getElementById('quick-add-form');
    const modal = document.getElementById('quick-add-modal');
    const titleInput = document.getElementById('quick-add-title');
    const authorInput = document.getElementById('quick-add-author');
    const callInput = document.getElementById('quick-add-callnumber');

    if (openBtn) openBtn.addEventListener('click', openQuickAddModal);
    if (closeBtn) closeBtn.addEventListener('click', closeQuickAddModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeQuickAddModal);

    // Form submit handles both the button click (type="submit") and
    // pressing Enter in any input. The native required-field check is
    // bypassed by `novalidate` so we can render a friendlier message in
    // the error region instead of the browser's default tooltip.
    if (form) {
      form.addEventListener('submit', function(e) {
        e.preventDefault();
        submitQuickAdd();
      });
    }

    // Click-outside to dismiss. attachOverlayClickClose tracks
    // mousedown so dragging a text-selection out of an input doesn't
    // accidentally close the modal.
    attachOverlayClickClose(modal, closeQuickAddModal);
    attachEscapeClose(modal, closeQuickAddModal);

    // Live-update submit-button enablement and clear stale errors as the
    // user edits the required fields.
    function onInput() {
      updateQuickAddSubmitEnabled();
      const errorEl = document.getElementById('quick-add-error');
      if (errorEl && !errorEl.hidden) {
        errorEl.hidden = true;
        errorEl.textContent = '';
      }
    }
    if (titleInput) titleInput.addEventListener('input', onInput);
    if (authorInput) authorInput.addEventListener('input', onInput);
    if (callInput) callInput.addEventListener('input', onInput);

    // ---- Spreadsheet tab wiring ----
    const tabSingle = document.getElementById('quick-add-tab-single');
    const tabMulti = document.getElementById('quick-add-tab-multi');
    const submitBtn = document.getElementById('quick-add-submit-btn');
    const multiText = document.getElementById('quick-add-multi-text');
    const multiError = document.getElementById('quick-add-multi-error');

    if (tabSingle) tabSingle.addEventListener('click', function() { setQuickAddTab('single'); });
    if (tabMulti) tabMulti.addEventListener('click', function() { setQuickAddTab('multi'); });

    // Arrow-key navigation across the tab strip (Left/Right/Home/End).
    function onTabKey(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') {
        return;
      }
      e.preventDefault();
      // Two tabs, Multi on the left now. Left/Home → multi, Right/End → single.
      if (e.key === 'ArrowLeft' || e.key === 'Home') {
        setQuickAddTab('multi');
      } else {
        setQuickAddTab('single');
      }
    }
    if (tabSingle) tabSingle.addEventListener('keydown', onTabKey);
    if (tabMulti) tabMulti.addEventListener('keydown', onTabKey);

    // Unified submit button click router. On Single (type=submit), the
    // browser also fires the form's submit event, which is handled
    // above — so we no-op here to avoid double-firing. On Multi
    // (type=button, no form attribute), no submit fires, so we invoke
    // the multi handler explicitly.
    if (submitBtn) {
      submitBtn.addEventListener('click', function() {
        if (submitBtn.dataset.mode === 'multi') {
          submitQuickAddMulti();
        }
      });
    }

    if (multiText) {
      // Cmd/Ctrl+Enter submits. Plain Enter is left to the browser
      // (inserts a newline) — TSV pastes are inherently multi-line and
      // users need arrow-key editing across rows.
      multiText.addEventListener('keydown', function(e) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          submitQuickAddMulti();
        }
      });
      // Live-update submit-button enablement for Multi tab and clear
      // stale error as the user edits.
      multiText.addEventListener('input', function(e) {
        // A paste leaves the caret at the end of the last row, which can
        // be a whole cover's worth of text off to the right.
        if (e.inputType === 'insertFromPaste') requestAnimationFrame(() => { multiText.scrollLeft = 0; });
        updateQuickAddSubmitEnabled();
        updateQuickAddDraftCost();
        if (multiError && !multiError.hidden) {
          multiError.hidden = true;
          multiError.textContent = '';
        }
      });
    }

    document.getElementById('quick-add-draft')?.addEventListener('change', updateQuickAddDraftCost);
    document.getElementById('draft-run-stop')?.addEventListener('click', () => stopDraftRun());

    // "Paste from clipboard" button (Multiple titles tab): reads the
    // clipboard and, if it parses as spreadsheet rows, imports directly
    // through the normal multi-submit pipeline — clicking the button is
    // already a clear "add these" intent, so no separate Add step is
    // needed. submitQuickAddMulti brings slot-fitting, title-case, undo,
    // auto-star, and the success / partial-success notifications. The
    // textarea stays as the universal manual-paste path: clipboard reads
    // can be blocked or prompt-gated on some browsers / privacy settings,
    // and the textarea is also where you'd paste-and-tweak before adding.
    // Any clipboard failure here falls back to a hint and leaves the
    // manual Ctrl/Cmd+V flow untouched.
    const pasteBtn = document.getElementById('quick-add-paste-btn');
    const pasteStatus = document.getElementById('quick-add-paste-status');
    function setQuickAddPasteStatus(msg, kind) {
      if (!pasteStatus) return;
      pasteStatus.textContent = msg || '';
      pasteStatus.classList.remove('is-success', 'is-error');
      if (kind) pasteStatus.classList.add('is-' + kind);
    }
    if (pasteBtn && multiText) {
      pasteBtn.addEventListener('click', async function() {
        let text;
        try {
          text = await navigator.clipboard.readText();
        } catch {
          setQuickAddPasteStatus('Couldn’t read the clipboard. Paste manually with Ctrl/Cmd+V.', 'error');
          return;
        }
        const parsed = BookUtils.parseQuickAddTsv(text, { maxRows: CONFIG.QUICK_ADD_MAX_PASTE_ROWS });
        if (!parsed || parsed.rows.length === 0) {
          setQuickAddPasteStatus('Clipboard doesn’t have spreadsheet rows to add.', 'error');
          return;
        }
        multiText.value = text;
        if (multiError && !multiError.hidden) {
          multiError.hidden = true;
          multiError.textContent = '';
        }
        submitQuickAddMulti();
        // submitQuickAddMulti clears the textarea on full/partial success
        // and leaves it intact on hard failure (no slots, etc.). The empty
        // textarea is our signal that at least one row landed, so wiping
        // the clipboard is safe — and welcome, given the extension's TSV
        // can be hundreds of kilobytes of base64 cover bytes the user
        // doesn't want hanging around.
        if (multiText.value === '') {
          try {
            await navigator.clipboard.writeText('');
          } catch {
            // Best-effort; some browsers reject empty writes or revoke
            // permission after a successful read. Not worth surfacing.
          }
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // QR Code Generation
  // ---------------------------------------------------------------------------
  function generateQrCode() {
    const url = elements.qrUrlInput.value;
    if (!url) {
      showNotification('Please enter a URL for the QR code.');
      return;
    }
    
    elements.qrCodeCanvas.innerHTML = '';

    try {
      new QRCode(elements.qrCodeCanvas, {
        text: url,
        width: CONFIG.QR_SIZE_PX,
        height: CONFIG.QR_SIZE_PX,
        colorDark: "#000000",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel[CONFIG.QR_ERROR_CORRECTION]
      });
      // Successful generation: mark the uploader as having an image so
      // the empty-state placeholder text + dashed border disappear,
      // matching the front-cover / branding pattern. .has-generated-qr
      // tracks URL-generated QR state separately from .has-custom-upload
      // (custom upload) so clearCustomQr() can preserve .has-image when
      // a URL QR is still active.
      if (elements.qrCodeUploader) elements.qrCodeUploader.classList.add('has-image', 'has-generated-qr');
      // Folio: nod at successful QR generation
      if (window.folio) window.folio.react('nod');
    } catch (err) {
      console.error(err);
      showNotification('Error generating QR code. Check the URL.');
      // Folio: wince at QR failure
      if (window.folio) window.folio.react('wince');
    }
  }
  
  // ---------------------------------------------------------------------------
  // PDF Export
  // ---------------------------------------------------------------------------
  /**
   * JPEG data URL of a captured print page, or a PdfCaptureError when the
   * capture silently failed. Every real page is drawn on an opaque white
   * background (html2canvas backgroundColor), so a canvas whose sample
   * points are fully transparent, which has no 2D context, or which
   * encodes to the empty "data:," URL, is a canvas the browser could not
   * allocate at export resolution, not a page. Throwing here keeps a blank
   * page out of the PDF instead of saving it.
   */
  function capturedPageDataUrl(canvas) {
    const fail = () => {
      const err = new Error('The page canvas came back empty at export resolution.');
      err.name = 'PdfCaptureError';
      return err;
    };
    const w = canvas && canvas.width;
    const h = canvas && canvas.height;
    const ctx = w && h ? canvas.getContext('2d') : null;
    if (!ctx) throw fail();
    const points = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w >> 1, h >> 1]];
    let opaque;
    try {
      opaque = points.some(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3] > 0);
    } catch {
      opaque = false; // an unreadable canvas is no better than an empty one
    }
    if (!opaque) throw fail();
    const url = canvas.toDataURL('image/jpeg', 0.92);
    if (!url || url.length < 32) throw fail();
    return url;
  }

  /**
   * jsPDF and html2canvas (~160 KB compressed, ~0.5 MB of script to parse)
   * are needed only to export, so index.html parks their tags in
   * <template id="pdf-library-scripts"> instead of loading them on every
   * visit. This copies them into <head> on first use (hover or focus on
   * Generate PDF starts it early). The tags keep their integrity hashes,
   * which `npm run sri` maintains in place since it rewrites the HTML
   * text wherever the tag sits. A failed load is forgotten so the next
   * press retries.
   */
  let _pdfLibrariesPromise = null;
  function ensurePdfLibraries() {
    if (window.jspdf?.jsPDF && typeof window.html2canvas === 'function') return Promise.resolve();
    if (_pdfLibrariesPromise) return _pdfLibrariesPromise;
    const tpl = document.getElementById('pdf-library-scripts');
    const sources = tpl ? Array.from(tpl.content.querySelectorAll('script[src]')) : [];
    _pdfLibrariesPromise = Promise.all(sources.map(src => new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src.getAttribute('src');
      if (src.integrity) el.integrity = src.integrity;
      el.crossOrigin = src.getAttribute('crossorigin') || 'anonymous';
      el.onload = () => resolve();
      el.onerror = () => { el.remove(); reject(new Error('load failed: ' + el.src)); };
      document.head.appendChild(el);
    }))).then(() => {
      if (!window.jspdf?.jsPDF || typeof window.html2canvas !== 'function') {
        throw new Error('PDF libraries loaded but did not register');
      }
    }).catch(err => {
      _pdfLibrariesPromise = null;
      throw err;
    });
    return _pdfLibrariesPromise;
  }

  /** Each title, author and description field holding an unfilled prompt, with the text that prints instead ('' for none). */
  function fieldsWithPrompts(root) {
    return Array.from(root.querySelectorAll('.title-field, .author-field, .description-field'), field => {
      const text = field.innerText;
      return { field, text, kept: BookUtils.stripUnfilledPrompts(text) };
    }).filter(({ text, kept }) => kept !== text);
  }

  function removeUnfilledPrompts(clonedDoc) {
    fieldsWithPrompts(clonedDoc).forEach(({ field, kept }) => {
      if (kept) field.innerText = kept;
      else field.style.display = 'none';
    });
  }

  async function exportPdf() {
    if (isExportingPdf) return;
    if (refuseDuringDraftRun('Generate the PDF')) return;
    // Fetch jsPDF + html2canvas on first export; say so plainly if the
    // CDN is unreachable rather than failing on an undefined global.
    try {
      await ensurePdfLibraries();
    } catch (err) {
      console.error('[Booklister] PDF libraries unavailable:', err);
      showNotification('The PDF tools could not load. Check your connection and try again. Your list is safe.', 'error');
      return;
    }
    if (isExportingPdf) return; // a second press landed while the libraries loaded
    if (refuseDuringDraftRun('Generate the PDF')) return; // or a run started
    isExportingPdf = true;
    updateExportLocks();
    setLoading(elements.exportPdfButton, true, 'Generating...');
    
    // Get file name from list name input (primary), or fallback to 'booklist'
    const listName = (elements.listNameInput?.value || '').trim();
    const baseName = listName.length > 0 ? listName : 'booklist';
    
    // Sanitize filename: only remove characters forbidden by file systems
    const safeBase = baseName.replace(/[<>:"/\\|?*]+/g, '').trim() || 'booklist';
    const suggestedName = `${safeBase}.pdf`;
    
    showNotification('Generating PDF, please wait...', 'info', false);

    // A cover still being remade for a format switch lands before anything
    // is captured, never between the pages. The locks above keep another
    // from starting. Nothing to wait for otherwise. A redraw that throws
    // must not end the export here, before the try that lifts the locks.
    if (_formatCoverRebuild) {
      await formatCoverSettled().catch(err => console.error('[Booklister] Cover redraw failed:', err));
    }

    // Measured now, before the export's own changes to the page, so the
    // finishing message names the panels as they print. Caught here for the
    // same reason as above.
    let tightPanels = '';
    try {
      await loadListFonts();
      if (_fitObserver) checkPanelFit();
      tightPanels = BookUtils.formatFitWarningExport(_fitWarningNames);
    } catch (err) {
      console.error('[Booklister] Fonts or fit check before the export failed:', err);
    }
    
    // Hide elements for print
    const elementsToRestore = [];
    
    document.querySelectorAll('.list-item').forEach(item => {
      if (item.dataset.isBlank === 'true') {
        elementsToRestore.push({ el: item, display: item.style.display });
        item.style.display = 'none';
      }
    });
    
    document.querySelectorAll('#back-cover-panel .custom-uploader').forEach(uploader => {
      const img = uploader.querySelector('img');
      if (img && img.src.includes('placehold.co')) {
        elementsToRestore.push({ el: uploader, display: uploader.style.display });
        uploader.style.display = 'none';
      }
    });
    
    const frontCoverImg = elements.frontCoverUploader.querySelector('img');
    const isPlaceholder = frontCoverImg.dataset.isPlaceholder !== "false" &&
      (frontCoverImg.src.includes('placehold.co') || frontCoverImg.src.includes('data:image/gif'));
    
    if (isPlaceholder) {
      elementsToRestore.push({ el: elements.frontCoverPanel, display: elements.frontCoverPanel.style.display });
      elements.frontCoverPanel.style.display = 'none';
    }
    
    elements.previewArea.classList.add('print-mode');

    // Reset zoom to 1.0 for accurate html2canvas capture
    const savedZoom = elements.previewArea.style.zoom;
    elements.previewArea.style.zoom = 1;

    try {
      await new Promise(resolve => setTimeout(resolve, CONFIG.PDF_RENDER_DELAY_MS));
      await waitForFonts();
      // Defense in depth: make sure every <img> in both print pages is
      // fully decoded before html2canvas takes its snapshot. Guards
      // against the specific case where branded-library logos or
      // freshly-set images would capture as empty boxes because the
      // bytes hadn't finished arriving over the network when capture
      // started. Resolves silently on broken/missing images so they
      // don't block the export.
      await waitForImagesDecoded('#print-page-1 img, #print-page-2 img');
      // An app-made cover still in the other format's shape (its redraw
      // failed, or had too few covers) prints as it is; say so at the end.
      const coverNote = _trifoldAvailable
        ? BookUtils.formatCoverExportNotice({ format: getFormat(), madeFor: getMadeCoverFormat() }) : '';
      const notes = [CONFIG.FORMATS[getFormat()].foldHint, coverNote, tightPanels].filter(Boolean).map(note => ' ' + note).join('');
      
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'in',
        format: 'letter',
        compress: true
      });

      // PDF metadata
      pdf.setProperties({
        title: safeBase,
        creator: 'Booklister',
        subject: 'Printable Booklist',
      });

      const scale = CONFIG.PDF_CANVAS_SCALE;
      const options = {
        scale,
        useCORS: true,
        backgroundColor: '#FFFFFF',
        // Editor prompts nobody filled in ("[Enter a brief description
        // here...]", " - [Call #]") are not part of the list. They come out
        // of html2canvas's copy of the page, so the editor never changes.
        onclone: removeUnfilledPrompts
      };

      // Each canvas is ~135 MB at 600 DPI, and browsers are slow to
      // GC large canvas buffers — repeated exports pile up hundreds
      // of MB and slow subsequent runs. Setting width/height to 0
      // after we're done with each one forces the browser to release
      // the backing buffer immediately.
      const canvas1 = await html2canvas(document.getElementById('print-page-1'), options);
      pdf.addImage(capturedPageDataUrl(canvas1), 'JPEG', 0, 0, CONFIG.PDF_WIDTH_IN, CONFIG.PDF_HEIGHT_IN);
      canvas1.width = 0; canvas1.height = 0;
      pdf.addPage();

      const canvas2 = await html2canvas(document.getElementById('print-page-2'), options);
      pdf.addImage(capturedPageDataUrl(canvas2), 'JPEG', 0, 0, CONFIG.PDF_WIDTH_IN, CONFIG.PDF_HEIGHT_IN);
      canvas2.width = 0; canvas2.height = 0;

      pdf.save(suggestedName);
      showNotification(
        'PDF download started. Print at Default or Actual Size scaling for best quality.'
          + notes,
        'success',
        true,
        notes ? CONFIG.NOTIFICATION_DURATION_LONG_MS : 5000
      );

      // Folio: excited about PDF. The 'satisfied' reaction overlays
      // the 'excited' state immediately (no animation head-start) —
      // matches the original timing.
      if (window.folio) window.folio.celebrate({
        reaction: 'satisfied', state: 'excited', event: 'pdf-exported',
        reactionDelay: 0,
      });

    } catch (err) {
      console.error("PDF Generation failed:", err);
      if (err && err.name === 'PdfCaptureError') {
        // A device that can't hold a 600 DPI page canvas (iOS 17 and
        // earlier cap canvases at ~16.7M px; each page is 33.7M) used to
        // hand back a blank page and a blank PDF with no error at all.
        showNotification(
          "This device couldn't build the full-resolution PDF, so no file was saved. " +
          'Save your list and open it on a computer to export it.',
          'error',
          true,
          9000
        );
      } else {
        showNotification("An error occurred generating the PDF. Please check the console.", 'error');
      }
      // Folio: a PDF that fails at the last step is a jolt too.
      if (window.folio) window.folio.celebrate({
        reaction: 'startle', state: 'worried', event: 'pdf-failed',
        reactionDelay: 500, returnAfter: 5500,
      });
    } finally {
      isExportingPdf = false;
      updateExportLocks();
      elements.previewArea.classList.remove('print-mode');
      // The fit check skips print mode; catch up on anything it missed.
      scheduleFitCheck();
      elements.previewArea.style.zoom = savedZoom;
      elementsToRestore.forEach(item => item.el.style.display = item.display || '');
      setLoading(elements.exportPdfButton, false);
      // Leaving a tour during the export skips this check; catch up. Only
      // then: retrying a redraw that failed would replace the message above.
      if (_coverMatchSkipped) matchCoverToFormat();
    }
  }
  
  /**
   * While a PDF is being made, nothing may swap the whole page under it:
   * the two pages are captured a second or more apart, so a format
   * switch, undo, redo or Load in between gave a PDF of two different
   * lists. So did Reset and starting the tour (page 2 blank). Their
   * buttons are disabled; undo(), redo() and refuseDuringExport()'s
   * callers check isExportingPdf too. Typing is not locked, nor is
   * leaving a tour. Called when an export starts and when it ends,
   * failed or not.
   */
  function updateExportLocks() {
    updateFormatControlLock();
    updateUndoRedoButtons();
    [elements.loadListButton, elements.resetBlankButton, document.getElementById('tour-button')]
      .forEach(btn => { if (btn) btn.disabled = isExportingPdf; });
    syncMobileMenuLocks();
  }

  /**
   * For what would replace the whole list: true, with a notice, while a
   * PDF is being made. The buttons are disabled then; this covers a file,
   * a dialog or a tour menu that was already open.
   * @param {string} advice - what to do instead, a sentence
   */
  function refuseDuringExport(advice) {
    if (!isExportingPdf) return false;
    showNotification('A PDF is being generated. ' + advice, 'info');
    return true;
  }

  // ---------------------------------------------------------------------------
  // Save/Load System
  // ---------------------------------------------------------------------------
  function getUploaderImageSrc(uploaderEl) {
    if (!uploaderEl) return null;
    const img = uploaderEl.querySelector('img');
    if (!img || !img.src) return null;
    if (img.src.includes('placehold.co')) return null;
    // Filter out transparent placeholder GIF used when image is cleared
    if (img.src === CONFIG.TRANSPARENT_GIF) return null;
    // If img.src is an absolute URL on the current origin, return just the
    // path portion so saved files travel correctly between booklister.org
    // instances. Absolute cross-origin URLs taint the html2canvas capture
    // during PDF export, leaving the brand block blank in the output.
    if (img.src.startsWith(window.location.origin + '/')) {
      return img.src.slice(window.location.origin.length);
    }
    return img.src;
  }
  
  function captureStyleGroups() {
    // GOTCHA: each [data-style-group] box is read with querySelector, which
    // returns the FIRST match in the group. The Title box also contains the
    // capitalization transform (#title-case-group), whose controls are
    // deliberately plain .btn elements. Anything added inside a style group
    // that carries .font-select, .font-size-input, .color-picker,
    // .bold-toggle, .italic-toggle, .line-spacing or .align-toggle will be
    // picked up here as that group's style setting.
    //
    // title, author and desc are the bifold's, as in every version; what
    // was set on the tri-fold is beside them in trifoldListStyles.
    const styles = {};
    captureListStyles();
    
    document.querySelectorAll('.export-controls .form-group[data-style-group]').forEach(group => {
      const k = group.dataset.styleGroup;
      const lineSpacingInput = group.querySelector('.line-spacing');
      const activeAlign = group.querySelector('.align-toggle.active');
      styles[k] = {
        ...(_bifoldListStyles?.[k] || readTypeControls(group)),
        lineSpacing: lineSpacingInput ? parseFloat(lineSpacingInput.value ?? '1.3') : null,
        textAlign: activeAlign ? (activeAlign.dataset.align || null) : null,
      };
    });
    
    styles.trifoldListStyles = _trifoldListStyles;

    // Cover title styles - shared settings. The sizes in `simple` and
    // `lines` are the bifold's, as in every version; the tri-fold's own
    // sit beside them in trifoldSizesPt (null: follows the bifold's).
    captureHeaderSizes();
    const headerSizes = getBifoldHeaderSizeValues();
    styles.coverTitle = {
      outerMarginPt: parseFloat(document.getElementById('cover-title-outer-margin')?.value ?? '10'),
      padXPt: parseFloat(document.getElementById('cover-title-pad-x')?.value ?? '0'),
      padYPt: parseFloat(document.getElementById('cover-title-pad-y')?.value ?? '10'),
      sideMarginPt: parseFloat(document.getElementById('cover-title-side-margin')?.value ?? '0'),
      bgColor: document.getElementById('cover-title-bg-color')?.value ?? '#000000',
      bgGradient: document.getElementById('cover-title-gradient-toggle')?.checked ?? false,
      bgColor2: document.getElementById('cover-title-bg-color2')?.value ?? '#333333',
      bgGradientDirection: document.getElementById('cover-title-gradient-direction')?.value ?? 'to-bottom',
      // Simple mode styling
      simple: {
        font: elements.coverFontSelect?.value ?? "'Oswald', sans-serif",
        sizePt: parseFloat(headerSizes[0]),
        color: elements.coverTextColor?.value ?? '#FFFFFF',
        bold: !!elements.coverBoldToggle?.classList.contains('active'),
        italic: !!elements.coverItalicToggle?.classList.contains('active'),
      },
      // Advanced mode per-line styling with individual spacing
      lines: elements.coverLines.map((line, index) => ({
        font: line.font?.value ?? "'Oswald', sans-serif",
        sizePt: parseFloat(headerSizes[index + 1]),
        color: line.color?.value ?? '#FFFFFF',
        bold: !!line.bold?.classList.contains('active'),
        italic: !!line.italic?.classList.contains('active'),
        spacingPt: (index > 0 && line.spacing) ? parseFloat(line.spacing.value ?? '10') : 0,
      })),
      trifoldSizesPt: { simple: _trifoldHeaderSizes[0], lines: _trifoldHeaderSizes.slice(1) },
    };
    
    return styles;
  }
  
  // ---------------------------------------------------------------------------
  // Format (bifold / tri-fold; docs/trifold/SPEC.md section 8)
  // ---------------------------------------------------------------------------

  /** The format the page renders in: the saved one, or the bifold where the tri-fold is unavailable. */
  function getFormat() {
    return BookUtils.resolveFormat(_savedFormat, _trifoldAvailable).shown;
  }

  /**
   * The slots of myBooklist the current format shows and counts (the
   * bifold's first 15 of the 20 every list holds; see CONFIG.LIST_SLOTS).
   * Starring, cover counts, the collage, the extras grid, Folio's context
   * and the title transforms walk this, never the whole list, so a title
   * the format hides cannot land on its cover. Same objects, not copies.
   */
  function getFormatBooks() {
    return BookUtils.getFormatBooks(myBooklist, getFormat());
  }

  /**
   * Record a format (as read from a state, or picked in the switch) and
   * mark the page with the one it renders in. Does not re-render;
   * applyState renders afterwards and setFormat re-renders itself.
   * #preview-area[data-format] is the marker rendering keys off.
   */
  function setFormatState(value) {
    // Bank the logo on screen against the format it belongs to before
    // the format changes, then show the new format's. The header's size
    // boxes and the list text's style boxes likewise.
    captureShownBranding();
    captureHeaderSizes();
    captureListStyles();
    const bifoldHeaderSizes = getBifoldHeaderSizeValues();
    const bifoldListStyles = getBifoldListStyles();
    _savedFormat = BookUtils.resolveFormat(value, _trifoldAvailable).saved;
    const shown = getFormat();
    renderHeaderSizes(shown, bifoldHeaderSizes);
    renderListStyles(shown, bifoldListStyles);
    if (elements.previewArea) elements.previewArea.dataset.format = shown;
    applyPageLayout(shown);
    applyDescriptionWrap();
    renderBrandingLogo();
    // The title limit follows the format (bifold 13-15, tri-fold 18-20),
    // and so does the cover count, with its buttons and texts.
    updateMaxBooks();
    updateCoverCountControls();
    if (elements.formatRadios) {
      elements.formatRadios.forEach(radio => { radio.checked = radio.value === shown; });
    }
  }

  /**
   * Size the print pages' panels for a format and draw its fold lines,
   * all from CONFIG.FORMATS via BookUtils.getPageLayout: each panel the
   * format uses is shown at its width, the other format's panels are
   * hidden, the bifold's centre .page-divider shows only where a fold is
   * at the page centre, and every other fold gets a .fold-line (editor
   * only; print mode hides it like the divider). Then sizes the back
   * panel's QR block and logo box (applyBackPanelLayout), the title blocks
   * and the front cover box.
   */
  function applyPageLayout(format) {
    const layout = BookUtils.getPageLayout(format);
    layout.hiddenPanelIds.forEach(id => {
      const panel = document.getElementById(id);
      if (!panel) return;
      panel.hidden = true;
      panel.style.width = '';
    });
    layout.pages.forEach(pageLayout => {
      const pageEl = document.getElementById(pageLayout.id);
      if (!pageEl) return;
      pageLayout.panels.forEach(p => {
        const panel = document.getElementById(p.id);
        if (!panel) return;
        panel.hidden = false;
        panel.style.width = `${p.widthPx}px`;
      });
      const divider = pageEl.querySelector(':scope > .page-divider');
      if (divider) divider.hidden = !pageLayout.centreFold;
      pageEl.querySelectorAll(':scope > .fold-line').forEach(line => line.remove());
      pageLayout.foldsPx.forEach(x => {
        const line = document.createElement('div');
        line.className = 'fold-line';
        line.setAttribute('aria-hidden', 'true');
        line.style.left = `${x}px`;
        // On screen the dashed line shows the fold; what prints is these.
        if (pageLayout.foldTicks) {
          line.classList.add('has-ticks');
          line.append(...['top', 'bottom'].map(edge => {
            const tick = document.createElement('span');
            tick.className = `fold-tick fold-tick-${edge}`;
            return tick;
          }));
        }
        pageEl.appendChild(line);
      });
    });
    applyBackPanelLayout(format);
    applyTitleBlockLayout(format);
    applyFrontCoverLayout(format);
  }

  /**
   * Size the front cover box for a format (CONFIG.FORMATS frontCoverBox:
   * bifold 480 x 768, as styles.css has it; tri-fold 306 x 768) and name
   * its upload sizes in the empty box. An image in the box is fitted whole
   * and centered, whatever its shape.
   */
  function applyFrontCoverLayout(format) {
    const spec = CONFIG.FORMATS[format];
    const box = elements.frontCoverUploader;
    if (!box) return;
    box.style.width = `${spec.frontCoverBox.widthPx}px`;
    box.style.height = `${spec.frontCoverBox.heightPx}px`;
    const size = BookUtils.formatUploadHint(spec.frontCoverUploadHint);
    box.querySelectorAll('.cover-size-hint').forEach(el => { el.textContent = size; });
  }

  // ---------------------------------------------------------------------------
  // Front cover per format (docs/trifold/DECISIONS.md A25)
  // ---------------------------------------------------------------------------
  // A cover the app made (dataset.isAutoGenerated) follows the format: the
  // switch redraws it in the new format's shape from the titles that format
  // shows. An uploaded cover is never touched. The redraw pushes no undo
  // step of its own: the switch's snapshot holds the old format with its old
  // cover, and Undo waits for a redraw that is still running
  // (flushCollageRegen), so one step brings back both. It lands with an
  // autosave, like every rebuild.

  /** Whether the front cover box holds a cover the app made. */
  function hasAutoGeneratedCover() {
    const box = elements.frontCoverUploader;
    return !!box && box.classList.contains('has-image')
      && box.querySelector('img')?.dataset.isAutoGenerated === 'true';
  }

  /** Whether the front cover box holds a cover the user uploaded. */
  function hasUploadedCover() {
    return !!elements.frontCoverUploader?.classList.contains('has-image') && !hasAutoGeneratedCover();
  }

  /** The format an app-made cover in the box was drawn for; null for none, an upload, or another size. */
  function getMadeCoverFormat() {
    if (!hasAutoGeneratedCover()) return null;
    const img = elements.frontCoverUploader.querySelector('img');
    return BookUtils.getCollageFormat(img.naturalWidth, img.naturalHeight);
  }

  /**
   * Hold `work` as the rebuild under way until the cover has settled, or a
   * newer one replaces it. A setting changed meanwhile starts the drawing
   * over, which ends `work` early with nothing landed; the rebuild is then
   * that newer drawing, so this holds on until none is running or queued.
   */
  function trackFormatCoverRebuild(work) {
    const settled = work.catch(() => {}).then(async () => {
      while (_formatCoverRebuild === settled && collageRegenPending()) {
        await (_collageRegenPromise || afterNextPaint());
      }
      if (_formatCoverRebuild === settled) _formatCoverRebuild = null;
    });
    _formatCoverRebuild = settled;
    return settled;
  }

  /**
   * Discard a rebuild under way because something newer owns the box: an
   * upload, the delete button, a loaded or restored state, the tour.
   * Without this it would land a second later on top of an uploaded cover.
   * No effect when there is none.
   */
  function dropFormatCoverRebuild() {
    if (!_formatCoverRebuild) return;
    _formatCoverRebuild = null;
    debouncedCoverRegen.cancel();
    discardCollageInFlight();
  }

  /** Keep a collage being drawn from landing, and count it as not being drawn. */
  function discardCollageInFlight() {
    _collageGenId++;
    _collageRegenPromise = null;
  }

  /**
   * Wait until the cover is in the format's shape, including a rebuild
   * that a style change in the meantime has started over (run at once if
   * it is still queued).
   */
  async function formatCoverSettled() {
    while (_formatCoverRebuild || collageRegenPending()) {
      await (collageRegenPending() ? flushCollageRegen() : _formatCoverRebuild);
    }
  }

  /** Redraw the cover for the shown format; false where it has too few covers. */
  function rebuildCoverForFormat() {
    if (!BookUtils.hasEnoughCoversForCollage(getFormatBooks(), extraCollageCovers, getCollageCoverCount())) return false;
    trackFormatCoverRebuild(generateCoverCollage());
    return true;
  }

  /**
   * The switch's half: redraw a cover the app made, or one it is drawing
   * right now for the format just left. Where the new format has too few
   * covers the old cover stays, as after any refused rebuild. It may well
   * be the new format's own (switched away while the other was short, and
   * back), so what it was drawn for is read off its size.
   * @returns {string} a notice about a cover that is in another shape or
   *   was not made, or ''
   */
  function switchCoverFormat() {
    const drawing = _collageRegenPromise !== null;
    if (!drawing && !hasAutoGeneratedCover()) return '';
    // A queued rebuild would only repeat this one, or its refusal.
    debouncedCoverRegen.cancel();
    if (rebuildCoverForFormat()) return '';
    if (drawing) discardCollageInFlight(); // in the old format's shape
    const kept = hasAutoGeneratedCover();
    const madeFor = getMadeCoverFormat();
    if (madeFor === getFormat()) return '';
    const count = getCollageCoverCount();
    return BookUtils.formatCoverShortNotice({
      format: getFormat(), kept, madeFor, needed: count,
      have: BookUtils.countTotalCovers(getFormatBooks(), extraCollageCovers, count),
    });
  }

  /**
   * After a state is applied (undo, redo, Load, the draft): redraw an
   * app-made cover that is in another format's shape. States can hold one:
   * a draft or an undo step caught between a switch and its rebuild, or a
   * tri-fold list from before the tri-fold had covers of its own. Told by
   * the image's size, so an old bifold cover of some other size is left
   * alone. Does nothing where the tri-fold is unavailable.
   */
  function matchCoverToFormat() {
    _coverMatchSkipped = isExportingPdf;
    if (!_trifoldAvailable || isExportingPdf || !hasAutoGeneratedCover()) return;
    const img = elements.frontCoverUploader.querySelector('img');
    const decoded = typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
    const settled = trackFormatCoverRebuild(decoded.then(() => {
      if (_formatCoverRebuild !== settled || _tourActive || !hasAutoGeneratedCover()) return null;
      if (collageRegenPending()) return _collageRegenPromise; // already being redrawn
      const madeFor = getMadeCoverFormat();
      if (!madeFor || madeFor === getFormat()) return null;
      return rebuildCoverForFormat() ? _collageRegenPromise : null;
    }));
  }

  /**
   * Size the title blocks for a format, from CONFIG.FORMATS via
   * BookUtils.getTitleBlockLayout: the cover box, the block's minimum
   * height, the gap and the text column, as variables on <body> that the
   * title-block rules in styles.css read (with the bifold's values as
   * their fallbacks, so the bifold renders as before). On <body>, not the
   * preview, so the copy of a title that follows the pointer during a
   * drag (Sortable puts it on <body>) is sized like the block it copies.
   * A format with no fixed column (the tri-fold) gets 0 px, which with
   * the column's flex-grow means "the rest of the panel".
   */
  function applyTitleBlockLayout(format) {
    const layout = BookUtils.getTitleBlockLayout(format);
    const style = document.body.style;
    style.setProperty('--title-cover-w', `${layout.coverBox.widthPx}px`);
    style.setProperty('--title-cover-h', `${layout.coverBox.heightPx}px`);
    style.setProperty('--title-block-min-h', `${layout.minHeightPx}px`);
    style.setProperty('--title-block-gap', `${layout.gapPx}px`);
    style.setProperty('--title-text-column', `${layout.textColumnPx == null ? 0 : layout.textColumnPx}px`);
  }

  /**
   * Size the back panel's QR block (and the code inside it) and logo box
   * for a format, from CONFIG.FORMATS via BookUtils.getBackPanelLayout.
   * The bifold gets the values styles.css already gives it (480 x 144
   * block, 144 px code, 480 x 144 logo); the tri-fold a 306 x 144 block
   * with a 120 px code, an 8 pt empty-blurb hint (the bifold's 230
   * characters overflow the 144 px block at the blurb's size) and a
   * 306 x 144 logo. Display stays with
   * updateBackCoverVisibility, which sets it inline on the same elements.
   */
  function applyBackPanelLayout(format) {
    const layout = BookUtils.getBackPanelLayout(format);
    const size = (el, w, h) => {
      if (!el) return;
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
    };
    const qrBlock = document.getElementById('qr-code-area');
    size(qrBlock, layout.qrBlock.widthPx, layout.qrBlock.heightPx);
    if (qrBlock) qrBlock.style.gap = `${layout.qrGapPx}px`;
    size(document.getElementById('qr-code-uploader'), layout.qrCodePx, layout.qrCodePx);
    size(document.getElementById('qr-code-canvas'), layout.qrCodePx, layout.qrCodePx);
    size(document.getElementById('branding-uploader'), layout.logoBox.widthPx, layout.logoBox.heightPx);
    // The empty logo box's size hint names this format's logo shape.
    const logoHint = BookUtils.formatUploadHint(CONFIG.FORMATS[format].logoUploadHint);
    document.querySelectorAll('#branding-uploader .logo-size-hint').forEach(el => { el.textContent = logoHint; });
    // The empty blurb's hint (#qr-code-text::before) in a smaller size
    // where the format asks for one; unset, it takes the blurb's own.
    const blurb = document.getElementById('qr-code-text');
    if (blurb) {
      if (layout.qrPlaceholderFontPt) blurb.style.setProperty('--qr-placeholder-font-size', `${layout.qrPlaceholderFontPt}pt`);
      else blurb.style.removeProperty('--qr-placeholder-font-size');
    }
  }

  /**
   * Record the logo the uploader shows as the current format's own,
   * unless it is the tri-fold's fallback (the bifold logo shown because
   * the tri-fold has none). Reading the uploader keeps paths that write
   * it directly (the tour's sample logo) working.
   */
  function captureShownBranding() {
    if (!elements.brandingUploader || _brandingShowsFallback) return;
    _brandingLogos[getFormat()] = getUploaderImageSrc(elements.brandingUploader);
  }

  /**
   * Show the current format's logo in the back panel's uploader, or the
   * bifold's, fitted, with a hint to upload a tri-fold one
   * (BookUtils.pickBrandingLogo). The fallback hint is editor only;
   * print mode never shows it.
   */
  function renderBrandingLogo() {
    const uploader = elements.brandingUploader;
    if (!uploader) return;
    const pick = BookUtils.pickBrandingLogo(_brandingLogos, getFormat());
    applyUploaderImage(uploader, pick.src);
    _brandingShowsFallback = pick.fallback;
    uploader.classList.toggle('is-fallback', pick.fallback);
    const hint = uploader.querySelector('.branding-fallback-hint');
    if (hint) {
      hint.hidden = !pick.fallback;
      // The uploader's name replaces its contents for a screen reader, so
      // the hint is tied to it as its description.
      hint.id = 'branding-fallback-hint';
      if (pick.fallback) uploader.setAttribute('aria-describedby', hint.id);
      else uploader.removeAttribute('aria-describedby');
    }
  }

  /**
   * Make src a format's own logo and show the current format's. null
   * deletes it: the box is then empty, in the tri-fold too, even where it
   * was showing the bifold's.
   */
  function setBrandingLogo(format, src) {
    captureShownBranding();
    _brandingLogos[format] = src || null;
    if (format === 'trifold') _brandingLogos.trifoldRemoved = !src;
    renderBrandingLogo();
  }

  /**
   * A library's default logo for a format: brandingImagePath for the
   * bifold, brandingImagePathTrifold for the tri-fold ('' where the
   * library has none). Branded instances only.
   */
  function libraryBrandingPath(format) {
    const config = window.LIBRARY_CONFIG;
    if (!config) return '';
    return (format === 'trifold' ? config.brandingImagePathTrifold : config.brandingImagePath) || '';
  }

  /**
   * Re-mark every search result's Add / checkmark button against the
   * format's slots. Whether a result counts as added depends on the
   * format (a title in slot 16-20 is shown in the tri-fold and hidden in
   * the bifold), and handleAddToList acts on what the button says, so a
   * stale button would delete a hidden title or add a duplicate. Called
   * only when the format changes (setFormat, applyState): the bifold's
   * other paths keep their behavior.
   */
  function syncResultButtonsToFormat() {
    const books = getFormatBooks();
    document.querySelectorAll('#results-container .add-to-list-button[data-book-key]').forEach(button => {
      const workKey = button.dataset.bookKey;
      const added = books.some(item => BookUtils.keyMatchesWork(item.key, workKey));
      const title = button.closest('.book-card')?.querySelector('.book-title')?.textContent || '';
      if (added) {
        button.innerHTML = '&#10003;';
        button.classList.add('added');
        if (title) button.setAttribute('aria-label', `Remove "${title}" from booklist`);
      } else {
        button.textContent = 'Add to List';
        button.classList.remove('added');
        if (title) button.setAttribute('aria-label', `Add "${title}" to booklist`);
      }
    });
  }

  /** Whether the shown blocks wrap their description under the cover box. */
  function isDescriptionWrapOn() {
    return BookUtils.wrapsDescription(_descriptionWrap, getFormat(), _trifoldAvailable);
  }

  /**
   * Apply the shown format's wrap setting to every title block and its
   * checkbox. No re-render: the class alone switches the layout, so
   * fields keep focus and caret.
   */
  function applyDescriptionWrap() {
    const on = isDescriptionWrapOn();
    document.querySelectorAll('#preview-area .list-item').forEach(item => {
      item.classList.toggle('wraps-description', on);
    });
    if (elements.descriptionWrapToggle) {
      elements.descriptionWrapToggle.checked = !!_descriptionWrap[getFormat()];
    }
  }

  // ---------------------------------------------------------------------------
  // Fit warning (docs/trifold/PLAN.md 4.3)
  // ---------------------------------------------------------------------------
  // A title panel whose contents are taller than its space (blocks with
  // long text, the QR block, the logo), or whose QR blurb runs out of its
  // block into the title above or the logo below, is outlined on the sheet
  // (.is-overfull, editor only) and named in the toolbar (#fit-warning).
  // Non-blocking: nothing is stopped or changed. Both formats, but only
  // where the tri-fold is available, so booklister.org shows no change
  // before launch. Never in print mode, so never in the PDF.

  let _fitObserver = null;
  let _fitCheckFrame = 0;
  let _fitCheckTimer = null;
  let _fitWarningMessage = '';
  let _fitWarningNames = []; // the panels it names, for the export's message

  /** Watch every title panel, its pieces and their text fields for size changes. */
  function initFitWarning() {
    if (!_trifoldAvailable || typeof window.ResizeObserver === 'undefined') return;
    _fitObserver = new window.ResizeObserver(() => scheduleFitCheck());
    // The QR blurb's box never changes size, so typing in it and a font
    // arriving for it need their own triggers (applyStyles is the third).
    elements.previewArea.addEventListener('input', scheduleFitCheck);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', scheduleFitCheck);
    observePanelFit();
  }

  /**
   * (Re)observe the title panels, their direct children (title blocks, QR
   * block, logo) and every editable field in them: typing, a style
   * change, a font arriving, wrapping or a QR / logo toggle all change one
   * of those sizes. A squeezed block keeps its size while its text grows,
   * so the fields are what catch typing. Called after every render.
   */
  function observePanelFit() {
    if (!_fitObserver) return;
    _fitObserver.disconnect();
    ALL_TITLE_PANEL_IDS.forEach(id => {
      const panel = document.getElementById(id);
      if (!panel) return;
      _fitObserver.observe(panel);
      Array.from(panel.children).forEach(child => _fitObserver.observe(child));
      panel.querySelectorAll('.editable-field').forEach(field => _fitObserver.observe(field));
    });
    scheduleFitCheck();
  }

  /**
   * Run checkPanelFit once things settle: CONFIG.FIT_CHECK_DELAY_MS after
   * the last change (a check at a zoom other than 1 costs a few
   * relayouts of the preview, so it waits out a burst of typing rather
   * than running per keystroke), then before the next paint.
   */
  function scheduleFitCheck() {
    if (!_fitObserver) return;
    clearTimeout(_fitCheckTimer);
    _fitCheckTimer = setTimeout(() => {
      if (_fitCheckFrame) return;
      _fitCheckFrame = requestAnimationFrame(() => {
        _fitCheckFrame = 0;
        checkPanelFit();
      });
    }, CONFIG.FIT_CHECK_DELAY_MS);
  }

  /**
   * Measure each of the format's shown title panels and mark the ones
   * whose pieces, each at its natural height, need more than the panel's
   * content height (BookUtils.getPanelFit). The panel squeezes its pieces
   * when they do not fit, so they are measured with .fit-measuring on
   * (no shrinking), and at zoom 1, the zoom exportPdf captures at (text
   * laid out at another zoom lands up to ~1 px differently). Both are set
   * and undone in this one task: there is no paint in between, and the
   * ResizeObserver sees only the final sizes. Sizes are converted to
   * sheet px through the panel's own computed height. Skipped in print
   * mode (the PDF export) and mid-drag; both schedule a check when they
   * end. The scroll position is written back only if the zoom change
   * moved it: writing it, even unchanged, stops a smooth scroll that is
   * under way.
   */
  function checkPanelFit() {
    const preview = elements.previewArea;
    if (!preview || preview.classList.contains('print-mode')) return;
    if (document.body.classList.contains('is-dragging-title')) return;
    const savedZoom = preview.style.zoom;
    const scroller = preview.closest('.main-content');
    const scrollTop = scroller ? scroller.scrollTop : 0;
    const scrollLeft = scroller ? scroller.scrollLeft : 0;
    if (savedZoom && Number(savedZoom) !== 1) preview.style.zoom = 1;
    try {
      measurePanelFit();
    } finally {
      if (preview.style.zoom !== savedZoom) {
        preview.style.zoom = savedZoom;
        if (scroller && Math.abs(scroller.scrollTop - scrollTop) > 1) scroller.scrollTop = scrollTop;
        if (scroller && Math.abs(scroller.scrollLeft - scrollLeft) > 1) scroller.scrollLeft = scrollLeft;
      }
    }
  }

  /** checkPanelFit's measurement and marking, at whatever zoom it set. */
  function measurePanelFit() {
    const format = getFormat();
    const panels = getTitlePanelElements().map(panel => {
      const cs = window.getComputedStyle(panel);
      const rect = panel.getBoundingClientRect();
      if (cs.display === 'none' || !rect.height) return null;
      const height = parseFloat(cs.height) || 0;
      return {
        panel,
        scale: height / rect.height,
        available: height - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0)
          - (parseFloat(cs.borderTopWidth) || 0) - (parseFloat(cs.borderBottomWidth) || 0),
      };
    }).filter(Boolean);

    // Unfilled prompts do not print (removeUnfilledPrompts), so each such
    // field steps out of the layout and a copy holding what does print
    // stands in. The field itself is not edited: its caret and the
    // browser's own undo stay as they are.
    const prompts = panels.flatMap(p => Array.from(p.panel.querySelectorAll('.list-item[data-is-blank="false"]')))
      .flatMap(fieldsWithPrompts);
    prompts.forEach(entry => {
      entry.field.classList.add('fit-not-printed');
      if (!entry.kept) return;
      entry.standIn = entry.field.cloneNode(false);
      entry.standIn.classList.remove('fit-not-printed');
      entry.standIn.innerText = entry.kept;
      entry.field.after(entry.standIn);
    });
    panels.forEach(p => p.panel.classList.add('fit-measuring'));
    panels.forEach(p => {
      p.blurb = null;
      p.pieces = [];
      Array.from(p.panel.children).forEach(child => {
        const cs = window.getComputedStyle(child);
        if (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed') return;
        // Blank titles are left out of the PDF (exportPdf's own test).
        if (child.dataset.isBlank === 'true') return;
        if (child.id === 'qr-code-area') p.blurb = measureBlurb(child, p.scale, p.pieces.length);
        p.pieces.push(child.getBoundingClientRect().height * p.scale
          + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0));
      });
    });
    panels.forEach(p => p.panel.classList.remove('fit-measuring'));
    prompts.forEach(({ field, standIn }) => {
      field.classList.remove('fit-not-printed');
      if (standIn) standIn.remove();
    });

    const over = new Set();
    const names = [];
    const tenth = n => (Math.round(n * 10) / 10).toString();
    let blurbCrosses = false;
    let anyOverfull = false;
    panels.forEach(p => {
      const fit = BookUtils.getPanelFit(p.available, p.pieces);
      const blurb = p.blurb
        ? BookUtils.getBlurbFit({ ...p.blurb, availablePx: p.available, piecesPx: p.pieces })
        : { crosses: false };
      if (fit.overfull) p.panel.dataset.fitOverPx = tenth(fit.overPx);
      else delete p.panel.dataset.fitOverPx;
      if (blurb.crosses) p.panel.dataset.fitBlurbPx = tenth(blurb.overPx);
      else delete p.panel.dataset.fitBlurbPx;
      if (!fit.overfull && !blurb.crosses) return;
      over.add(p.panel);
      names.push(BookUtils.getPanelName(format, p.panel.id));
      anyOverfull = anyOverfull || fit.overfull;
      blurbCrosses = blurbCrosses || blurb.crosses;
    });
    // Clear the other panels, the other format's included.
    ALL_TITLE_PANEL_IDS.forEach(id => {
      const panel = document.getElementById(id);
      if (!panel) return;
      panel.classList.toggle('is-overfull', over.has(panel));
      if (!over.has(panel)) { delete panel.dataset.fitOverPx; delete panel.dataset.fitBlurbPx; }
    });

    _fitWarningNames = names;
    const message = BookUtils.formatFitWarning(names, {
      blurb: !blurbCrosses ? null : anyOverfull ? 'also' : 'only',
    });
    if (message === _fitWarningMessage) return;
    _fitWarningMessage = message;
    // The line shows the panel names first and holds only the hint's box
    // (styles.css), so a narrow toolbar cuts the end of the list rather
    // than the names; the whole sentence is on hover and in the status.
    // Phones show the whole sentence instead (#fit-warning-full), wrapped.
    if (elements.fitWarningText) elements.fitWarningText.textContent = BookUtils.formatFitWarningShort(names);
    if (elements.fitWarningFull) elements.fitWarningFull.textContent = message;
    if (elements.fitWarning) {
      elements.fitWarning.hidden = !message;
      elements.fitWarning.title = message;
    }
    // Spoken once per change of the panels named, not on every keystroke.
    if (elements.fitStatus) elements.fitStatus.textContent = message;
  }

  /**
   * How far the QR blurb's text passes its block above and below, in
   * sheet px (BookUtils.getBlurbFit's input); null with no blurb (the
   * editor's hint never prints). An empty logo box prints nothing, so its
   * height counts as room.
   */
  function measureBlurb(block, scale, index) {
    const text = elements.qrCodeTextArea;
    if (!text || text.classList.contains('is-empty')) return null;
    const range = document.createRange();
    range.selectNodeContents(text);
    const rect = range.getBoundingClientRect();
    if (!rect.height) return null;
    const box = block.getBoundingClientRect();
    const logo = elements.brandingUploader;
    const emptyLogoPx = logo && !logo.classList.contains('has-image') ? logo.getBoundingClientRect().height * scale : 0;
    return {
      index,
      abovePx: (box.top - rect.top) * scale,
      belowPx: (rect.bottom - box.bottom) * scale,
      freeBelowPx: emptyLogoPx,
    };
  }

  /**
   * The Description box's "Wrap under the cover" checkbox. Shown only
   * where the tri-fold is available (no trace of it on booklister.org
   * before launch); it sets the shown format's own value (SPEC.md
   * section 3: each format remembers its own).
   */
  function initDescriptionWrapControl() {
    const toggle = elements.descriptionWrapToggle;
    if (!toggle) return;
    applyDescriptionWrap();
    if (!_trifoldAvailable) return;
    if (elements.descriptionWrapRow) elements.descriptionWrapRow.hidden = false;
    bindPreChangeCapture(toggle, 'change-style');
    toggle.addEventListener('change', () => {
      _descriptionWrap[getFormat()] = toggle.checked;
      applyDescriptionWrap();
      debouncedSave();
    });
  }

  let _switchNotice = ''; // the last one shown, to take down when stale

  /**
   * Say so when the switch just hid titles, starred some (how many), had
   * to keep the other format's cover (coverNotice, '' when it did not) or
   * left added covers without a place because of stars given on the
   * tri-fold, and take that notice
   * down when the next switch has nothing to say. From the switch only:
   * undo, Load and the draft restore go through applyState.
   */
  function noticeAfterSwitch(before, shownBefore, starred, coverNotice) {
    const hidden = BookUtils.countHiddenTitles(myBooklist, MAX_BOOKS);
    const seen = hidden - BookUtils.countHiddenTitles(myBooklist, shownBefore);
    const titlesNotice = seen > 0 ? BookUtils.formatHiddenTitlesNotice({
      format: getFormat(), from: before, room: MAX_BOOKS, hidden, seen,
    }) : '';
    const extrasNotice = BookUtils.formatCrowdedExtrasNotice({
      ...placeExtraCovers(),
      starred: BookUtils.getStarredBooksWithCovers(getFormatBooks()).length,
    });
    const starsNotice = BookUtils.formatSwitchStarsNotice(getFormat(), starred);
    const notice = [titlesNotice, starsNotice, coverNotice, extrasNotice].filter(Boolean).join(' ');
    if (notice) {
      _switchNotice = notice;
      showNotification(notice, 'info', true, CONFIG.NOTIFICATION_DURATION_LONG_MS);
    } else if (_switchNotice && elements.notificationArea?.textContent === _switchNotice) {
      hideNotification();
    }
  }

  /**
   * Star what the new format's cover still needs (starsOnSwitch,
   * BookUtils.pickSwitchStars). Not where the list has added covers: the
   * bifold's cover would lose them to the new stars. Nor under an uploaded
   * cover, which uses no stars.
   * @returns {number} how many were starred
   */
  function starForSwitch(before) {
    if (!CONFIG.FORMATS[getFormat()].starsOnSwitch || extraCollageCovers.length || hasUploadedCover()) return 0;
    const picks = BookUtils.pickSwitchStars(getFormatBooks(), getCollageCoverCount(), CONFIG.FORMATS[before].defaultCoverCount);
    picks.forEach(book => { book.includeInCollage = true; });
    return picks.length;
  }

  /** The switch: change format and re-render. */
  function setFormat(value) {
    if (_tourActive || isExportingPdf || !_trifoldAvailable) return;
    const before = getFormat();
    const shownBefore = MAX_BOOKS;
    setFormatState(value);
    if (getFormat() === before) return;
    const starred = starForSwitch(before);
    renderBooklist();
    // The format decides which slots count, so the extras grid's
    // "from list" covers and its count, and the search results'
    // added marks, change with it.
    renderExtraCoversGrid();
    updateExtraCoversCount();
    forceTabScrollRecalc('tab-front-cover'); // the extras section may have come or gone
    syncResultButtonsToFormat();
    const coverNotice = switchCoverFormat();
    debouncedSave();
    noticeAfterSwitch(before, shownBefore, starred, coverNotice);
  }

  /**
   * Locked during the tour, which keeps the format it started in, and while
   * a PDF is being made (updateExportLocks). Either can end while the other
   * is still on, so both ends call this rather than enabling the switch.
   */
  function updateFormatControlLock() {
    if (!elements.formatRadios) return;
    elements.formatRadios.forEach(radio => { radio.disabled = _tourActive || isExportingPdf; });
  }

  /** Mark the page's format and reveal the switch where the tri-fold is available. */
  function initFormatControl() {
    setFormatState(_savedFormat);
    if (!_trifoldAvailable || !elements.formatControl) return;
    elements.formatControl.hidden = false;
    elements.formatRadios.forEach(radio => {
      bindPreChangeCapture(radio, 'set-format');
      radio.addEventListener('change', () => {
        if (radio.checked) setFormat(radio.value);
      });
    });
  }

  function serializeState() {
    const books = myBooklist.map(b => ({
      key: b.key,
      isBlank: !!b.isBlank,
      title: b.title,
      author: b.author,
      callNumber: b.callNumber,
      authorDisplay: b.authorDisplay || null,
      description: b.description,
      cover_ids: Array.isArray(b.cover_ids) ? b.cover_ids : [],
      currentCoverIndex: typeof b.currentCoverIndex === 'number' ? b.currentCoverIndex : 0,
      customCoverData: b.customCoverData || null,
      includeInCollage: b.includeInCollage !== false, // default true
    }));
    
    // Get selected collage layout
    const selectedLayout = elements.collageLayoutSelector?.querySelector('.layout-option.selected')?.dataset.layout || 'classic';
    
    // Get title bar position
    const titleBarPosition = elements.titleBarPosition?.value || 'classic';
    
    // Get tilted layout settings
    const tiltDegree = parseFloat(elements.tiltDegree?.value ?? '-25');
    const tiltOffsetDirection = elements.tiltOffsetDirection?.value || 'vertical';
    const tiltCoverSizePctRaw = parseFloat(elements.tiltCoverSize?.value ?? '100');
    const tiltCoverSizePct = isFinite(tiltCoverSizePctRaw)
      ? Math.max(50, Math.min(110, tiltCoverSizePctRaw))
      : 100;
    
    // Get list name (used for filename)
    const listName = (elements.listNameInput?.value || '').trim();
    
    // Capture cover text. coverTitle (the textarea) is the single text
    // source; coverLineTexts is DERIVED from it so pre-unified versions
    // of the app can still open new files in their advanced mode.
    const isAdvancedMode = elements.coverAdvancedToggle?.checked || false;
    const coverTitle = elements.coverTitleInput?.value || '';
    const coverLineTexts = BookUtils.splitCoverLines(coverTitle).slice(0, 3);
    while (coverLineTexts.length < 3) coverLineTexts.push('');
    // Read the QR blurb from the DOM-independent mirror (_currentQrText)
    // rather than elements.qrCodeTextArea.innerText. innerText returns
    // '' on any display:none element, so when the user has Show QR Code
    // toggled off, serializing would silently wipe their saved blurb.
    // _currentQrText is kept in sync via the input handler and applyState.
    const qrTextContent = (_currentQrText || '').trim();

    // Branding on branded instances is auto-applied from the library
    // config (applyLibraryConfig) on every load, not uploaded by the
    // user. Flag that case so isDraftStateEffectivelyEmpty doesn't treat
    // the library logo as user content and fire a spurious "Draft
    // restored" toast on an otherwise-empty branded instance.
    // Each format has its own logo (SPEC.md section 6), each flagged the
    // same way against its own library default.
    captureShownBranding();
    const brandingSrc = _brandingLogos.bifold;
    const brandingIsLibraryDefault = BookUtils.isLibraryLogo(brandingSrc, libraryBrandingPath('bifold'));
    const brandingTrifoldSrc = _brandingLogos.trifold;
    const brandingTrifoldIsLibraryDefault = BookUtils.isLibraryLogo(brandingTrifoldSrc, libraryBrandingPath('trifold'));

    return {
      schema: 'booklist-v1',
      savedAt: new Date().toISOString(),
      meta: { 
        listName: listName || 'booklist'
      },
      books,
      extraCollageCovers: extraCollageCovers.map(ec => ({
        id: ec.id,
        coverData: ec.coverData
      })),
      ui: {
        // The saved format, not the shown one: see _savedFormat.
        format: _savedFormat,
        // Each format's own value, kept even where it does not render.
        descriptionWrap: { ..._descriptionWrap },
        stretchCovers: !!elements.stretchCoversToggle?.checked,
        stretchBlockCovers: !!elements.stretchBlockCoversToggle?.checked,
        showQr: !!elements.toggleQrCode?.checked,
        showBranding: !!elements.toggleBranding?.checked,
        coverAdvancedMode: isAdvancedMode,
        // Marks states whose coverTitle is the single text source, so
        // applyState knows not to run the legacy coverLineTexts migration.
        coverTextModel: 'unified',
        coverTitle,
        coverLineTexts, // Derived compat field for pre-unified versions
        collageLayout: selectedLayout,
        showShelves: !!elements.showShelvesToggle?.checked,
        titleBarPosition,
        tiltDegree,
        tiltOffsetDirection,
        tiltCoverSizePct,
        jigsawSeed: _jigsawSeed,
        jigsawLines: elements.jigsawLinesToggle?.checked !== false,
        honeycombBackdrop: elements.honeycombBackdrop?.value || 'soft',
        honeycombFill: {
          match: elements.honeycombColorMatch?.checked !== false,
          color: elements.honeycombColor?.value || '#1a202c',
          gradient: !!elements.honeycombGradientToggle?.checked,
          color2: elements.honeycombColor2?.value || '#333333',
          direction: elements.honeycombGradientDirection?.value || 'to-bottom',
        },
        honeycombCoverSizePct: readHoneycombCoverSizePct(),
        // Each format's own count, as with descriptionWrap. The bifold's
        // keeps the name older versions read.
        collageCoverCount: _coverCounts.bifold,
        collageCoverCountTrifold: _coverCounts.trifold,
        qrCodeUrl: elements.qrUrlInput?.value || '',
        qrCodeText: qrTextContent,
      },
      styles: captureStyleGroups(),
      images: {
        frontCover: getUploaderImageSrc(elements.frontCoverUploader),
        frontCoverIsAutoGenerated: elements.frontCoverUploader?.querySelector('img')?.dataset.isAutoGenerated === 'true',
        branding: brandingSrc,
        brandingIsLibraryDefault,
        // The tri-fold's own logo; null while it has none (the tri-fold
        // then shows the bifold one, or nothing if its logo was deleted).
        // Files without these open as before.
        brandingTrifold: brandingTrifoldSrc,
        brandingTrifoldIsLibraryDefault,
        brandingTrifoldRemoved: _brandingLogos.trifoldRemoved,
        // customQr is the user-uploaded override of the auto-generated QR.
        // Null when no custom upload — the auto-generated QR (driven by
        // ui.qrCodeUrl) renders instead.
        customQr: (elements.qrCodeCustomImg && !elements.qrCodeCustomImg.hidden && elements.qrCodeCustomImg.src) || null,
      },
    };
  }
  
  function downloadBooklist(state) {
    const data = JSON.stringify(state, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    // Sanitize filename: only remove characters forbidden by file systems
    const safeBase = (state.meta?.listName || 'booklist').replace(/[<>:"/\\|?*]+/g, '').trim() || 'booklist';
    const suggestedName = `${safeBase}.booklist`;
    
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 750);
    return true;
  }
  
  function applyStyleGroups(loadedStyles) {
    if (!loadedStyles) return;

    // The styles below are the bifold's, and a missing one keeps what its
    // box holds, so its boxes come back first.
    renderListStyles('bifold', getBifoldListStyles());
    
    document.querySelectorAll('.export-controls .form-group[data-style-group]').forEach(group => {
      const s = loadedStyles[group.dataset.styleGroup];
      if (!s) return;
      
      const fontSel = group.querySelector('.font-select');
      const sizeInp = group.querySelector('.font-size-input');
      const colorInp = group.querySelector('.color-picker');
      const boldBtn = group.querySelector('.bold-toggle');
      const italicBtn = group.querySelector('.italic-toggle');
      const lineSpacingInp = group.querySelector('.line-spacing');
      
      if (fontSel) fontSel.value = s.font ?? fontSel.value;
      if (sizeInp) sizeInp.value = s.sizePt ?? sizeInp.value;
      if (colorInp) colorInp.value = s.color ?? colorInp.value;
      if (boldBtn) boldBtn.classList.toggle('active', !!s.bold);
      if (italicBtn) italicBtn.classList.toggle('active', !!s.italic);
      if (lineSpacingInp && s.lineSpacing != null) lineSpacingInp.value = s.lineSpacing;

      // Text alignment (QR only today, but generic by design). Only apply
      // when the saved state actually specifies an alignment, so files
      // from before this setting round-trip cleanly with the default
      // (center) still active.
      if (s.textAlign) {
        group.querySelectorAll('.align-toggle').forEach(btn => {
          const isActive = btn.dataset.align === s.textAlign;
          btn.classList.toggle('active', isActive);
          btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
      }
    });
    
    _trifoldListStyles = BookUtils.readOwnListStyles(loadedStyles.trifoldListStyles);
    renderListStyles(getFormat(), readListStyleBoxes());
    
    // Cover title styles
    const ct = loadedStyles.coverTitle || {};
    
    // Shared settings
    const setNum = (id, val) => { const el = document.getElementById(id); if (el && typeof val === 'number') el.value = val; };
    const setStr = (id, val) => { const el = document.getElementById(id); if (el && typeof val === 'string') el.value = val; };
    
    setNum('cover-title-outer-margin', ct.outerMarginPt);
    setNum('cover-title-pad-x', ct.padXPt);
    setNum('cover-title-pad-y', ct.padYPt);
    setNum('cover-title-side-margin', ct.sideMarginPt);
    setStr('cover-title-bg-color', ct.bgColor);
    const gradToggle = document.getElementById('cover-title-gradient-toggle');
    if (gradToggle) gradToggle.checked = !!ct.bgGradient;
    setStr('cover-title-bg-color2', ct.bgColor2 || '#333333');
    const bgColor2El = document.getElementById('cover-title-bg-color2');
    // If the gradient input was wrapped by setupColorPopovers, hide/show
    // the wrapper so the palette trigger hides along with the input.
    const bgColor2Target = bgColor2El?.closest('.color-palette-wrap') || bgColor2El;
    if (bgColor2Target) bgColor2Target.style.display = ct.bgGradient ? '' : 'none';
    setStr('cover-title-gradient-direction', ct.bgGradientDirection || 'to-bottom');
    const gradDirRow = document.getElementById('cover-title-gradient-direction-row');
    if (gradDirRow) gradDirRow.style.display = ct.bgGradient ? '' : 'none';
    // Sync the session flag to the loaded state. Derived purely from the
    // restored state (not carried over from the previous in-memory flag).
    // Treat the restored direction as already-chosen — so a later manual
    // gradient enable preserves it rather than snapping back to the
    // top-to-bottom default — whenever gradient is on OR the saved
    // direction is non-default. A blank/default state leaves the flag
    // false so the first enable still defaults to top-to-bottom.
    _gradientEnabledThisSession = !!ct.bgGradient
      || (!!ct.bgGradientDirection && ct.bgGradientDirection !== 'to-bottom');

    // Simple mode styling
    const simple = ct.simple || {};
    if (elements.coverFontSelect) elements.coverFontSelect.value = simple.font ?? elements.coverFontSelect.value;
    if (elements.coverTextColor) elements.coverTextColor.value = simple.color ?? '#FFFFFF';
    if (elements.coverBoldToggle) elements.coverBoldToggle.classList.toggle('active', simple.bold !== false);
    if (elements.coverItalicToggle) elements.coverItalicToggle.classList.toggle('active', !!simple.italic);
    
    // Advanced mode per-line styling with individual spacing
    const savedLines = ct.lines || [];
    const savedLineSizes = CONFIG.FORMATS.bifold.headerSizesPt.lines.map((size, i) => savedLines[i]?.sizePt ?? size);
    _trifoldHeaderSizes = BookUtils.readOwnHeaderSizes(ct.trifoldSizesPt);
    renderHeaderSizes(getFormat(), [simple.sizePt ?? CONFIG.FORMATS.bifold.headerSizesPt.simple, ...savedLineSizes].map(String));
    elements.coverLines.forEach((line, i) => {
      const saved = savedLines[i] || {};
      if (line.font) line.font.value = saved.font ?? "'Oswald', sans-serif";
      if (line.color) line.color.value = saved.color ?? '#FFFFFF';
      if (line.bold) line.bold.classList.toggle('active', i === 0 ? saved.bold !== false : !!saved.bold);
      if (line.italic) line.italic.classList.toggle('active', !!saved.italic);
      // Restore per-line spacing (only for lines 2 and 3)
      if (i > 0 && line.spacing) {
        line.spacing.value = saved.spacingPt ?? 10;
      }
    });
    
    // Refresh custom font dropdowns to reflect loaded values
    refreshAllCustomFontDropdowns();
  }
  
  /**
   * Refreshes all custom font dropdowns to sync with their hidden select values
   */
  function refreshAllCustomFontDropdowns() {
    document.querySelectorAll('.font-select.has-custom-dropdown').forEach(select => {
      if (select._customDropdown) {
        select._customDropdown.updateValue(select.value);
      }
    });
  }
  
  /**
   * Normalize a saved branding image URL so it loads from the current origin
   * when possible. Old .booklist files baked absolute URLs into the branding
   * src (see getUploaderImageSrc history), and loading an absolute
   * booklister.org URL on a different booklister.org subdomain produces a
   * cross-origin image that renders in the DOM preview but taints the
   * html2canvas capture during PDF export. Stripping the origin turns the
   * reference back into a same-origin relative path, which every deployment
   * resolves locally.
   */
  function normalizeBrandingUrl(rawSrc) {
    if (!rawSrc || typeof rawSrc !== 'string') return rawSrc;
    // Data URLs have no origin and no CORS issues.
    if (rawSrc.startsWith('data:')) return rawSrc;
    // Only rewrite absolute HTTP(S) URLs on known booklister.org hosts.
    try {
      const u = new URL(rawSrc);
      if (u.hostname === 'booklister.org' || u.hostname.endsWith('.booklister.org')) {
        return u.pathname + u.search + u.hash;
      }
      return rawSrc;
    } catch {
      // Not a valid absolute URL — probably already a relative path.
      return rawSrc;
    }
  }

  function applyUploaderImage(uploaderEl, dataUrl) {
    if (!uploaderEl) return;
    const img = uploaderEl.querySelector('img');
    if (!img) return;
    
    // Treat transparent placeholder GIF as null (handles legacy drafts)
    const isTransparentGif = dataUrl && dataUrl === CONFIG.TRANSPARENT_GIF;
    
    if (dataUrl && !isTransparentGif) {
      img.src = dataUrl;
      img.dataset.isPlaceholder = "false";
      uploaderEl.classList.add('has-image');
    } else {
      // Reset to transparent gif so placeholder text shows via CSS
      img.src = CONFIG.TRANSPARENT_GIF;
      img.dataset.isPlaceholder = 'true';
      uploaderEl.classList.remove('has-image');
    }
  }
  
  function applyState(loaded, { silent = false } = {}) {
    if (!loaded || loaded.schema !== 'booklist-v1') {
      if (!silent) showNotification('Invalid or unsupported booklist file.', 'error');
      return;
    }

    dropFormatCoverRebuild(); // it was for the cover this state replaces
    
    // Restore list name (with backwards compatibility for older files)
    const listName = loaded.meta?.listName || loaded.meta?.fileNameHint || '';
    if (elements.listNameInput) {
      elements.listNameInput.value = listName !== 'booklist' ? listName : '';
    }
    
    // UI toggles
    if (elements.toggleQrCode) elements.toggleQrCode.checked = !!loaded.ui?.showQr;
    if (elements.toggleBranding) elements.toggleBranding.checked = !!loaded.ui?.showBranding;
    if (elements.stretchCoversToggle) elements.stretchCoversToggle.checked = !!loaded.ui?.stretchCovers;
    if (elements.stretchBlockCoversToggle) elements.stretchBlockCoversToggle.checked = !!loaded.ui?.stretchBlockCovers;

    // Format. A file from before the tri-fold has none: bifold. Set
    // before the render below so it renders in the right format. The
    // wrap setting and the cover counts first, so setFormatState shows
    // the loaded values.
    _descriptionWrap = BookUtils.readDescriptionWrap(loaded.ui?.descriptionWrap);
    _coverCounts = BookUtils.readCoverCounts(loaded.ui);
    const formatBefore = getFormat();
    setFormatState(loaded.ui?.format);
    
    // Restore cover text + style mode. States without the
    // coverTextModel marker predate the unified model: in their
    // advanced mode the line inputs (coverLineTexts) were the rendered
    // truth, so migrate them into the textarea.
    const isAdvancedMode = !!loaded.ui?.coverAdvancedMode;
    const legacyLines = Array.isArray(loaded.ui?.coverLineTexts) ? loaded.ui.coverLineTexts : [];
    const isLegacyState = loaded.ui?.coverTextModel !== 'unified';
    let coverText = loaded.ui?.coverTitle || '';
    let migratedLineStyles = null;
    if (isLegacyState && isAdvancedMode && legacyLines.some(t => (t || '').trim())) {
      coverText = legacyLines.map(t => (t || '').trim()).filter(Boolean).join('\n');
      // Joining drops any blank line inputs, shifting later texts up a
      // slot — their saved style entries must shift with them or the
      // migrated cover renders with the wrong line's font/size/color.
      // Computed here, applied at the applyStyleGroups call below;
      // `loaded` itself is never mutated (undo/redo snapshots and the
      // load-file rollback reuse the same object).
      const savedLineStyles = loaded.styles?.coverTitle?.lines;
      if (Array.isArray(savedLineStyles)) {
        migratedLineStyles = BookUtils.compactLegacyCoverLineStyles(legacyLines, savedLineStyles);
      }
    }
    // Set the text BEFORE toggleCoverMode so the per-line group labels
    // are computed from the restored text.
    if (elements.coverTitleInput) {
      elements.coverTitleInput.value = coverText;
    }
    if (elements.coverAdvancedToggle) {
      elements.coverAdvancedToggle.checked = isAdvancedMode;
      toggleCoverMode(isAdvancedMode);
    }
    
    // Restore collage layout selection
    const savedLayout = loaded.ui?.collageLayout || 'classic';
    if (elements.collageLayoutSelector) {
      elements.collageLayoutSelector.querySelectorAll('.layout-option').forEach(opt => {
        opt.classList.toggle('selected', opt.dataset.layout === savedLayout);
      });
    }
    
    // Restore show shelves toggle for classic layout
    if (elements.showShelvesToggle) {
      elements.showShelvesToggle.checked = !!loaded.ui?.showShelves;
    }
    
    // Restore title bar position
    if (elements.titleBarPosition) {
      elements.titleBarPosition.value = loaded.ui?.titleBarPosition || 'classic';
    }
    
    // Restore tilted layout settings
    if (elements.tiltDegree) {
      elements.tiltDegree.value = loaded.ui?.tiltDegree ?? -25;
    }
    if (elements.tiltOffsetDirection) {
      elements.tiltOffsetDirection.value = loaded.ui?.tiltOffsetDirection || 'vertical';
    }
    if (elements.tiltCoverSize) {
      // Back-compat: older saves don't have this field. Default to
      // 100 (no shrink) so existing drafts open unchanged.
      const loadedPct = loaded.ui?.tiltCoverSizePct;
      const pct = (typeof loadedPct === 'number' && isFinite(loadedPct))
        ? Math.max(50, Math.min(110, loadedPct))
        : 100;
      elements.tiltCoverSize.value = pct;
    }

    // Restore what fills each Honeycomb cell behind its cover (older saves: softened).
    // 'bar' is the Color backdrop's name from before its color could be set.
    if (elements.honeycombBackdrop) {
      const backdrop = loaded.ui?.honeycombBackdrop === 'bar' ? 'color' : loaded.ui?.honeycombBackdrop;
      elements.honeycombBackdrop.value = ['soft', 'sharp', 'color'].includes(backdrop) ? backdrop : 'soft';
    }
    // The Color backdrop's own fill; older saves match the title bar.
    {
      const f = loaded.ui?.honeycombFill || {};
      const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
      if (elements.honeycombColorMatch) elements.honeycombColorMatch.checked = f.match !== false;
      if (elements.honeycombColor) elements.honeycombColor.value = hex(f.color, '#1a202c');
      if (elements.honeycombGradientToggle) elements.honeycombGradientToggle.checked = !!f.gradient;
      if (elements.honeycombColor2) elements.honeycombColor2.value = hex(f.color2, '#333333');
      if (elements.honeycombGradientDirection) {
        elements.honeycombGradientDirection.value = ['to-bottom', 'to-top', 'to-right', 'to-left'].includes(f.direction) ? f.direction : 'to-bottom';
      }
      updateHoneycombColorControls();
    }
    // Honeycomb's Cover Size; older saves have none, so 100 (no shrink).
    if (elements.honeycombCoverSize) {
      const pct = loaded.ui?.honeycombCoverSizePct;
      elements.honeycombCoverSize.value = (typeof pct === 'number' && isFinite(pct)) ? Math.max(50, Math.min(110, pct)) : 100;
    }

    // Restore the Jigsaw cut. Older saves have no seed; 1 is the default cut.
    _jigsawSeed = (typeof loaded.ui?.jigsawSeed === 'number' && isFinite(loaded.ui.jigsawSeed))
      ? loaded.ui.jigsawSeed
      : 1;
    // Its lines are on unless the save says off.
    if (elements.jigsawLinesToggle) elements.jigsawLinesToggle.checked = loaded.ui?.jigsawLines !== false;
    
    // Show/hide tilted settings based on layout
    updateTiltedSettingsVisibility();
    
    // Load extra collage covers (will be rendered after books are loaded)
    extraCollageCovers = Array.isArray(loaded.extraCollageCovers)
      ? loaded.extraCollageCovers.map(ec => ({
          id: ec.id || `extra-${crypto.randomUUID()}`,
          coverData: BookUtils.sanitizeImageSrc(ec.coverData)
        })).filter(ec => ec.coverData)
      : [];

    // QR Code URL
    if (elements.qrUrlInput) elements.qrUrlInput.value = loaded.ui?.qrCodeUrl || '';
    
    // QR Code Text. Empty content → CSS ::before placeholder shows via
    // the .is-empty class. Old .booklist files may have saved the literal
    // placeholder string back when it lived in the DOM; filter it out so
    // those files round-trip cleanly into the new model.
    if (elements.qrCodeTextArea) {
      const loadedText = (loaded.ui?.qrCodeText || '').trim();
      const realText = (loadedText && loadedText !== CONFIG.PLACEHOLDERS.qrText) ? loadedText : '';
      elements.qrCodeTextArea.innerText = realText;
      // Mirror into the DOM-independent source of truth so a later
      // serializeState call reads it correctly even if the QR area
      // is hidden (Show QR Code toggled off).
      _currentQrText = realText;
      updateQrEmptyState();
    }
    
    // Regenerate QR code. If a URL was saved we generate a real QR and
    // mark the uploader .has-image (so the empty-state placeholder text
    // disappears). Otherwise we restore the empty transparent-GIF
    // default and leave .has-image off so the placeholder text shows.
    elements.qrCodeCanvas.innerHTML = '';
    const loadedUrl = loaded.ui?.qrCodeUrl || '';
    let qrGenerated = false;
    if (loadedUrl) {
      try {
        new QRCode(elements.qrCodeCanvas, {
          text: loadedUrl,
          width: CONFIG.QR_SIZE_PX,
          height: CONFIG.QR_SIZE_PX,
          colorDark: "#000000",
          colorLight: "#ffffff",
          correctLevel: QRCode.CorrectLevel[CONFIG.QR_ERROR_CORRECTION]
        });
        qrGenerated = true;
      } catch (err) {
        console.error("Failed to re-generate QR code on load:", err);
        elements.qrCodeCanvas.innerHTML = `<img alt="QR Code Placeholder" src="${CONFIG.QR_PLACEHOLDER_IMG}"/>`;
        elements.qrCodeCanvas.removeAttribute('title');
      }
    } else {
      elements.qrCodeCanvas.innerHTML = `<img alt="QR Code Placeholder" src="${CONFIG.QR_PLACEHOLDER_IMG}"/>`;
      elements.qrCodeCanvas.removeAttribute('title');
    }
    if (elements.qrCodeUploader) {
      elements.qrCodeUploader.classList.toggle('has-image', qrGenerated);
      elements.qrCodeUploader.classList.toggle('has-generated-qr', qrGenerated);
    }
    
    // Styles. When the legacy cover migration compacted line texts past
    // blank inputs, apply the correspondingly reordered per-line styles
    // via a shallow-patched copy (never mutate `loaded` — see above).
    applyStyleGroups(migratedLineStyles
      ? { ...loaded.styles, coverTitle: { ...loaded.styles.coverTitle, lines: migratedLineStyles } }
      : loaded.styles);
    
    // Images
    applyUploaderImage(elements.frontCoverUploader, BookUtils.sanitizeImageSrc(loaded.images?.frontCover));
    // Restore isAutoGenerated flag for front cover
    const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
    if (frontCoverImg) {
      frontCoverImg.dataset.isAutoGenerated = loaded.images?.frontCoverIsAutoGenerated ? 'true' : 'false';
    }
    // Both formats' logos; a file from before the tri-fold has one, the
    // bifold's (and gets the library's tri-fold logo if that one is the
    // library's: BookUtils.pickLoadedTrifoldLogo). The uploader shows the
    // current format's.
    _brandingLogos.bifold = normalizeBrandingUrl(BookUtils.sanitizeImageSrc(loaded.images?.branding)) || null;
    _brandingLogos.trifold = normalizeBrandingUrl(BookUtils.sanitizeImageSrc(
      BookUtils.pickLoadedTrifoldLogo(loaded.images, libraryBrandingPath('bifold'), libraryBrandingPath('trifold'))
    )) || null;
    _brandingLogos.trifoldRemoved = !_brandingLogos.trifold && loaded.images?.brandingTrifoldRemoved === true;
    _brandingShowsFallback = false;
    renderBrandingLogo();

    // Custom QR override (if any). _applyCustomQr / _clearCustomQr are
    // populated by setupQrUploaderHandler() at init; safe to call
    // either way.
    const customQr = BookUtils.sanitizeImageSrc(loaded.images?.customQr);
    if (customQr) {
      _applyCustomQr(customQr);
    } else {
      _clearCustomQr();
    }

    // Books
    const incoming = Array.isArray(loaded.books) ? loaded.books : [];
    let starCount = 0;
    // States from older, bifold-only versions are capped at 12 stars, or
    // 15 where the count takes extra covers; every other state keeps the
    // stars it has (BookUtils.getRestoredStarLimit). The cap counts only
    // the slots the format shows; a title it hides keeps its star.
    const maxStars = BookUtils.getRestoredStarLimit(loaded.ui);
    const formatSlots = BookUtils.getFormatSlotCount(getFormat());
    // Every list holds CONFIG.LIST_SLOTS (20); a file from before the
    // tri-fold holds 15 and is padded below. Never cut to a format's count.
    myBooklist = incoming.slice(0, CONFIG.LIST_SLOTS).map((b, i) => {
      const wasStarred = b.includeInCollage !== false;
      const shown = i < formatSlots;
      const shouldStar = wasStarred && !b.isBlank && (!shown || starCount < maxStars);
      if (shouldStar && shown) starCount++;
      
      return {
        // A file can carry anything here; coerce so later string calls
        // (.startsWith, .includes, querySelector by key) cannot throw.
        key: (typeof b.key === 'string' && b.key) ? b.key : 'loaded-' + crypto.randomUUID(),
        isBlank: !!b.isBlank,
        title: typeof b.title === 'string' ? b.title : CONFIG.PLACEHOLDERS.title,
        author: typeof b.author === 'string' ? b.author : CONFIG.PLACEHOLDERS.author,
        callNumber: typeof b.callNumber === 'string' ? b.callNumber : CONFIG.PLACEHOLDERS.callNumber,
        authorDisplay: typeof b.authorDisplay === 'string' && b.authorDisplay ? b.authorDisplay : null,
        description: typeof b.description === 'string' ? b.description : CONFIG.PLACEHOLDERS.description,
        cover_ids: Array.isArray(b.cover_ids) ? b.cover_ids : [],
        currentCoverIndex: typeof b.currentCoverIndex === 'number' ? b.currentCoverIndex : 0,
        customCoverData: BookUtils.sanitizeImageSrc(b.customCoverData),
        includeInCollage: shouldStar,
      };
    });
    
    myBooklist = BookUtils.padBooklist(myBooklist);
    settleDraftingText();
    
    handleLayoutChange();
    renderBooklist();
    pumpDraftRun(); // some of its titles may have gone, or come back
    applyStyles();
    applyBlockCoverStyle();
    updateBackCoverVisibility();

    // Apply collage cover count AFTER books are loaded so renderExtraCoversGrid sees the correct data
    setCollageCoverCount(getCollageCoverCount(), true);

    // A state in another format (a load, undo/redo across the switch,
    // the tour's exit) changes which slots count as added.
    if (getFormat() !== formatBefore) syncResultButtonsToFormat();

    // Auto-generate cover collage if:
    // 1. All required covers are present
    // 2. Front cover is empty
    // 3. User previously had an auto-generated cover (flag explicitly true)
    // This respects user intent - if they never generated or uploaded custom, don't assume
    const hasFrontCover = elements.frontCoverUploader?.classList.contains('has-image');
    const wasAutoGenerated = loaded.images?.frontCoverIsAutoGenerated === true;

    if (!silent && BookUtils.hasEnoughCoversForCollage(getFormatBooks(), extraCollageCovers, getCollageCoverCount()) && !hasFrontCover && wasAutoGenerated) {
      // Small delay to ensure DOM is ready
      setTimeout(() => generateCoverCollage(), 150);
    }

    matchCoverToFormat();

    if (!silent) showNotification('Booklist loaded.', 'success');
  }
  
  // Local draft storage (IndexedDB — no localStorage size limits)
  let _draftSaveGenId = 0; // Generation counter to handle concurrent saves

  function saveDraftLocal() {
    if (_resetting) return; // A reset is clearing the draft; don't write it back
    const thisGenId = ++_draftSaveGenId;
    const { json, images } = _packDraft(serializeState());
    _writeDraft(json, images).then(() => {
      // Each cover rebuild leaves the previous front cover unreferenced;
      // sweep once editing pauses rather than letting them pile up until
      // the next page load. The sweep re-reads the stored draft inside
      // its own transaction, so it is safe whenever it runs.
      clearTimeout(_draftCleanTimer);
      _draftCleanTimer = setTimeout(_cleanImageStore, 10000);
      // Only update flags if this is still the latest save
      if (thisGenId === _draftSaveGenId) {
        isDirtyLocal = false;
      }
      try { localStorage.setItem('has-draft', 'true'); } catch { /* private browsing, best-effort */ }
    }).catch(() => {
      showNotification('Failed to save draft. Use Save to download a .booklist file.', 'error');
    });
  }

  async function restoreDraftLocalIfPresent() {
    try {
      // Check for legacy localStorage draft and migrate to IndexedDB
      try {
        const legacyRaw = localStorage.getItem('booklist-draft');
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw);
          // Restore front cover from old IDB key
          try {
            const frontCover = await _getImageIDB('draft-front-cover');
            if (frontCover && parsed.images) parsed.images.frontCover = frontCover;
          } catch { /* legacy front-cover read, best-effort */ }
          // Migrate to new IDB key
          await _putImageIDB('draft', JSON.stringify(parsed));
          // Clean up old storage
          localStorage.removeItem('booklist-draft');
          _deleteImageIDB('draft-front-cover');
          try { localStorage.setItem('has-draft', 'true'); } catch { /* private browsing, best-effort */ }
          applyState(parsed, { silent: true });
          if (!BookUtils.isDraftStateEffectivelyEmpty(parsed)) {
            showNotification('Draft restored from this browser.', 'success');
          }
          return;
        }
      } catch { /* legacy migration failed — try new IDB path */ }

      // Read from IndexedDB
      const raw = await _getImageIDB('draft');
      if (!raw) return;
      // Older drafts carry images inline; newer ones point at '__draftimg:'
      // entries. _unpackDraft handles both (it is a no-op on the old shape).
      const parsed = await _unpackDraft(JSON.parse(raw));
      if (parsed.startFormat) {
        // Left by "Reset everything": the page as it opens, in that format.
        const blank = serializeState();
        blank.ui.format = parsed.startFormat;
        applyState(blank, { silent: true });
        return;
      }
      applyState(parsed, { silent: true });
      if (!BookUtils.isDraftStateEffectivelyEmpty(parsed)) {
        showNotification('Draft restored from this browser.', 'success');
      }
    } catch (err) {
      // Don't swallow this silently: a throw mid-applyState leaves a
      // partially restored UI, and the user's next edit would autosave
      // that partial state over the intact draft. Tell them so they can
      // recover from a .booklist file before editing.
      console.error('Draft restore failed:', err);
      showNotification('Could not restore your saved draft. If you have a saved .booklist file, load it before making changes.', 'error');
    }
  }

  async function resetToBlank() {
    if (refuseDuringExport('Reset the list again when it finishes.')) return;
    // Block any further autosave and cancel a pending debounced save, so a
    // stale timer can't write the still-populated in-memory state back into
    // the draft slot during the awaits below (which would survive reload).
    _resetting = true;
    debouncedSave.cancel();
    debouncedCoverRegen.cancel();
    try { localStorage.removeItem('has-draft'); } catch { /* private browsing, best-effort */ }
    try { localStorage.removeItem('booklist-draft'); } catch { /* legacy key cleanup, best-effort */ }
    try { localStorage.removeItem('booklist-tour-backup'); } catch { /* legacy key cleanup, best-effort */ }
    isDirtyLocal = false; // Prevent beforeunload after user already confirmed reset
    // Wipe the whole IndexedDB image store, awaited so the reload can't
    // race it. This clears not just the draft but also the tour-backup
    // key — otherwise recoverTourBackupIfPresent() resurrects the pre-tour
    // state into a fresh draft on the next load and the "Draft restored"
    // toast reappears even though the user just reset.
    //
    // Race the clear against a timeout so a hung IndexedDB (e.g. the open
    // request blocked by another tab) can't strand the reset: _resetting
    // stays true until the page reloads, so the reload MUST happen. Worst
    // case the clear didn't finish, but the reload re-runs cleanup anyway.
    //
    // The format is how someone is working, not part of the list, so it
    // outlives the reset: a draft holding nothing else goes in the emptied
    // store, which restoreDraftLocalIfPresent opens as a blank list.
    const format = getFormat();
    try {
      await Promise.race([
        _clearImageDB().then(() => (format === CONFIG.DEFAULT_FORMAT ? null
          : _putImageIDB('draft', JSON.stringify({ schema: 'booklist-v1', startFormat: format })))),
        new Promise(resolve => setTimeout(resolve, 1500)),
      ]);
    } catch { /* best-effort; reload regardless */ }
    location.reload();
  }

  /**
   * The gentle reset: blanks every piece of list CONTENT and keeps every
   * style, so a finished list's look can be reused for the next one.
   * Unlike resetToBlank() this is an ordinary undoable edit, built the
   * way applyLook() is: patch a copy of serializeState() and apply it.
   *
   * Content (cleared): books, extra collage covers, the front cover image
   * (generated or uploaded), cover header text, list name, QR URL, QR
   * blurb and custom QR image. Kept: branding, styles, layout, collage
   * count and the show/hide toggles. The QR fields are content by the
   * owner's call: they usually change to fit each list, while the
   * branding logo is the library's and stays.
   *
   * If serializeState() gains a new content field, decide here whether
   * this clears it.
   */
  function clearContentKeepStyles() {
    if (_tourActive) return;
    if (refuseDuringExport('Reset the list again when it finishes.')) return;
    pushUndo('clear-content');

    const st = serializeState();
    st.meta.listName = '';
    st.books = []; // applyState pads the list with blank slots
    st.extraCollageCovers = [];
    st.ui.coverTitle = '';
    st.ui.coverLineTexts = ['', '', ''];
    st.ui.qrCodeUrl = '';
    st.ui.qrCodeText = '';
    st.images.frontCover = null;
    st.images.frontCoverIsAutoGenerated = false;
    st.images.customQr = null;

    debouncedCoverRegen.cancel();
    applyState(st, { silent: true });
    _quickAddLeftover = false;
    debouncedSave();
    showNotification('Content cleared, styles kept. Undo brings it back.', 'success');
    // Ears up at the empty shelf: a fresh start, not an alarm.
    if (window.folio) window.folio.celebrate({
      reaction: 'perk',
      state: 'idle',
      event: 'content-cleared',
    });
  }

  // ---------------------------------------------------------------------------
  // File Upload Handlers
  // ---------------------------------------------------------------------------
  
  /**
   * Adds drag-and-drop functionality to an uploader element
   * @param {HTMLElement} uploaderElement - The uploader container
   * @param {Function} onFileDrop - Callback when a valid image file is dropped
   */
  function setupDragDropUpload(uploaderElement, onFileDrop) {
    // Only a drag carrying files is ours. Anything else (a title block
    // being reordered) must pass through untouched: claiming it lit the
    // box up as if a drop would replace its image, and stopping the
    // event froze the reorder placeholder while the pointer was over it.
    const carriesFiles = e => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');

    // Prevent default drag behaviors
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
      uploaderElement.addEventListener(eventName, (e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
      });
    });
    
    // Highlight on drag enter/over
    ['dragenter', 'dragover'].forEach(eventName => {
      uploaderElement.addEventListener(eventName, (e) => {
        if (carriesFiles(e)) uploaderElement.classList.add('drag-over');
      });
    });
    
    // Remove highlight on drag leave/drop
    ['dragleave', 'drop'].forEach(eventName => {
      uploaderElement.addEventListener(eventName, () => {
        uploaderElement.classList.remove('drag-over');
      });
    });
    
    // Handle dropped files
    uploaderElement.addEventListener('drop', (e) => {
      if (!carriesFiles(e)) return;
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        const file = files[0];
        // Check if the file is an image
        if (file.type.startsWith('image/')) {
          onFileDrop(file);
        } else {
          showNotification('Please drop an image file.', 'error');
        }
      }
    });
  }
  
  function setupFileChangeHandler(uploaderElement) {
    const fileInput = uploaderElement.querySelector('input[type="file"]');
    const imgElement = uploaderElement.querySelector('img');

    // Shared handler for processing an image file
    const processImageFile = (file) => {
      pushUndo('upload-branding');
      // The upload is the current format's logo (SPEC.md section 6),
      // decided when it starts.
      const format = getFormat();
      const reader = new FileReader();
      reader.onload = (event) => {
        compressImage(event.target.result, { maxDimension: 3000 }).then(compressed => {
          if (uploaderElement === elements.brandingUploader) {
            setBrandingLogo(format, compressed);
          } else {
            imgElement.src = compressed;
            imgElement.dataset.isPlaceholder = "false";
            uploaderElement.classList.add('has-image');
          }
          debouncedSave();
        });
      };
      reader.onerror = () => showNotification('Failed to read image file.', 'error');
      reader.readAsDataURL(file);
    };
    
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        processImageFile(file);
      }
      // Clear input so same file can be re-selected
      e.target.value = '';
    });
    
    // Add drag-and-drop support
    setupDragDropUpload(uploaderElement, processImageFile);
  }

  // QR uploader — slightly different shape than the cover/branding
  // uploaders. The auto-generated QR code stays in #qr-code-canvas; a
  // sibling <img id="qr-code-custom-img"> overlays it when the user
  // uploads a custom image. We toggle visibility between the two
  // rather than replacing src on a single img, so removing the custom
  // image instantly reveals the still-correct generated QR underneath
  // (no regeneration needed; the URL field is preserved).
  //
  // While a custom QR is set, the URL input and Update button are
  // disabled (and the body gets .has-custom-qr for the greyed-out
  // styling) — the URL has no effect on the displayed image until the
  // user removes the custom upload via the delete button.
  function setupQrUploaderHandler() {
    if (!elements.qrCodeUploader) return;
    const fileInput = elements.qrCodeUploader.querySelector('input[type="file"]');
    const deleteBtn = elements.qrCodeUploader.querySelector('.qr-delete-btn');
    const customImg = elements.qrCodeCustomImg;
    const canvas = elements.qrCodeCanvas;

    const processImageFile = (file) => {
      pushUndo('upload-qr');
      const reader = new FileReader();
      reader.onload = (event) => {
        // 900px matches CONFIG.QR_SIZE_PX exactly — same effective
        // pixel density as the auto-generated QR at 600 DPI export.
        compressImage(event.target.result, { maxDimension: CONFIG.QR_SIZE_PX }).then(compressed => {
          applyCustomQr(compressed);
          debouncedSave();
        });
      };
      reader.onerror = () => showNotification('Failed to read image file.', 'error');
      reader.readAsDataURL(file);
    };

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) processImageFile(file);
      e.target.value = '';
    });

    if (deleteBtn) {
      deleteBtn.addEventListener('click', (ev) => {
        // Prevent the click from bubbling to the parent <label>, which
        // would otherwise trigger the hidden file input's open dialog.
        ev.preventDefault();
        ev.stopPropagation();
        pushUndo('remove-qr-upload');
        clearCustomQr();
        debouncedSave();
      });
    }

    const generatedDeleteBtn = elements.qrCodeUploader.querySelector('.qr-generated-delete-btn');
    if (generatedDeleteBtn) {
      generatedDeleteBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        pushUndo('clear-generated-qr');
        elements.qrCodeCanvas.innerHTML = `<img alt="QR Code Placeholder" src="${CONFIG.QR_PLACEHOLDER_IMG}"/>`;
        // QRCode.js (davidshimjs/qrcodejs) writes title=url onto the
        // container element on generate; clearing innerHTML doesn't
        // touch attributes on the parent, so wipe it explicitly.
        elements.qrCodeCanvas.removeAttribute('title');
        if (elements.qrUrlInput) elements.qrUrlInput.value = '';
        elements.qrCodeUploader.classList.remove('has-image', 'has-generated-qr');
        debouncedSave();
      });
    }

    setupDragDropUpload(elements.qrCodeUploader, processImageFile);

    // Local helpers — kept inside the setup function so the toggling
    // semantics live next to the wiring that uses them. applyCustomQr
    // and clearCustomQr are also called from applyState() below via
    // module-level wrappers so a saved draft restores correctly.
    function applyCustomQr(dataUrl) {
      customImg.src = dataUrl;
      customImg.hidden = false;
      if (canvas) canvas.style.display = 'none';
      elements.qrCodeUploader.classList.add('has-image', 'has-custom-upload');
      document.body.classList.add('has-custom-qr');
      if (elements.qrUrlInput) elements.qrUrlInput.disabled = true;
      if (elements.generateQrButton) elements.generateQrButton.disabled = true;
    }
    function clearCustomQr() {
      customImg.removeAttribute('src');
      customImg.hidden = true;
      if (canvas) canvas.style.display = '';
      elements.qrCodeUploader.classList.remove('has-custom-upload');
      // Only remove has-image if no URL-generated QR is still active.
      if (!elements.qrCodeUploader.classList.contains('has-generated-qr')) {
        elements.qrCodeUploader.classList.remove('has-image');
      }
      document.body.classList.remove('has-custom-qr');
      if (elements.qrUrlInput) elements.qrUrlInput.disabled = false;
      if (elements.generateQrButton) elements.generateQrButton.disabled = false;
    }

    // Expose for applyState / reset to call.
    _applyCustomQr = applyCustomQr;
    _clearCustomQr = clearCustomQr;
  }

  // Module-level shims populated by setupQrUploaderHandler so other
  // parts of the app (state restore, reset) can drive the same
  // visibility toggling without re-querying DOM.
  let _applyCustomQr = function() {};
  let _clearCustomQr = function() {};

  function setupFrontCoverHandler() {
    const frontCoverFileInput = elements.frontCoverUploader.querySelector('input[type="file"]');
    const frontCoverImgElement = elements.frontCoverUploader.querySelector('img');

    // Shared handler for processing an image file
    const processImageFile = (file) => {
      pushUndo('upload-front-cover');
      elements.frontCoverUploader.dataset.fileName = file.name;

      const reader = new FileReader();
      reader.onload = (event) => {
        compressImage(event.target.result, { maxDimension: 4800 }).then(compressed => {
          dropFormatCoverRebuild();
          frontCoverImgElement.src = compressed;
          frontCoverImgElement.dataset.isPlaceholder = "false";
          frontCoverImgElement.dataset.isAutoGenerated = "false";
          elements.frontCoverUploader.classList.add('has-image');
          debouncedSave(); // Save draft with updated flag

          // Folio: excited about front cover upload
          if (window.folio) window.folio.celebrate({
            reaction: 'nod', state: 'excited', event: 'cover-uploaded',
          });
        });
      };
      reader.onerror = () => showNotification('Failed to read image file.', 'error');
      reader.readAsDataURL(file);
    };
    
    frontCoverFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        processImageFile(file);
      }
      // Clear input so same file can be re-selected
      e.target.value = '';
    });
    
    // Add drag-and-drop support
    setupDragDropUpload(elements.frontCoverUploader, processImageFile);
    
    elements.frontCoverUploader.addEventListener('click', () => {
      frontCoverFileInput.click();
    });
  }
  
  // ---------------------------------------------------------------------------
  // Drag and Drop (Sortable)
  // ---------------------------------------------------------------------------

  // A title's handle sits beside its block, about 23px out. Sortable
  // 1.15.0 reads a pointer more than 10px left of a list as "insert first"
  // and more than 10px right of it as "insert last" (_ghostIsFirst and
  // _ghostIsLast), so pulling a title straight up by its handle dropped it
  // at the top of the page and pulling it straight down did nothing. Give
  // Sortable a pointer inside the column instead: beside the titles, only
  // its height says where the title goes. `_onDragOver` is private, so
  // re-check this when the pinned Sortable version changes.
  function keepDragInTitleColumn(sortable) {
    const onDragOver = sortable._onDragOver;
    sortable._onDragOver = function(evt) {
      const block = sortable.el.querySelector(':scope > .list-item');
      if (block && evt && evt.rootEl) {
        const rect = block.getBoundingClientRect();
        evt.clientX = Math.min(Math.max(evt.clientX, rect.left + 1), rect.right - 1);
      }
      return onDragOver(evt);
    };
  }

  function initializeSortable() {
    // Sortable comes from a CDN. If it was blocked (a content filter, an
    // outage, an integrity mismatch), `new Sortable` would throw here and
    // abort init() before the draft restore runs, which leaves autosave
    // suppressed for the whole session with no warning. Degrade instead:
    // dragging is unavailable, everything else (including saving) works.
    if (typeof Sortable !== 'function') {
      console.warn('[Booklister] Sortable did not load; drag-to-reorder is disabled.');
      showNotification('Drag-and-drop could not load, so dragging titles won\'t work right now. Everything else, including saving, still works. Reloading the page may fix it.', 'error', false);
      return;
    }
    const sortableOptions = {
      group: 'shared-list',
      handle: '.drag-handle',
      // Only title blocks are drop positions. Without this the back
      // cover's QR code and logo blocks counted too, and the placeholder
      // could sit between them, where no title can actually land.
      draggable: '.list-item',
      animation: 150,
      ghostClass: 'sortable-ghost',
      onStart: function() {
        const zoom = parseFloat(getComputedStyle(elements.previewArea).zoom) || 1;
        document.body.style.setProperty('--drag-zoom', zoom);
        // Without this the browser starts selecting the text the pointer
        // sweeps over partway through the drag, lighting up every title
        // along the way (Sortable only prevents it on Safari).
        document.body.classList.add('is-dragging-title');
        try { window.getSelection().removeAllRanges(); } catch { /* no selection API */ }
        // Folio: watch the drag
        if (window.folio) window.folio.react('watch');
      },
      // The browser's own drag mode blocks the mouse wheel for the whole
      // drag, so a title could not reach a page that was scrolled out of
      // view. Sortable's pointer-driven mode leaves the wheel working.
      forceFallback: true,
      // The copy that follows the pointer goes on <body>: inside the
      // CSS-zoomed preview, Sortable placed it off by the zoom factor.
      // onStart passes the zoom along so the copy still matches in size.
      fallbackOnBody: true,
      // The placeholder moved: show every block's landing number now, and
      // put its controls on the side its current panel uses (the inside
      // right, last on its page, carries them on the right).
      onChange: function(evt) {
        const controls = evt.item.querySelector('.list-item-controls');
        if (controls) controls.classList.toggle('controls-right', controlsGoRight(evt.item.parentElement));
        renumberListItems();
      },
      // Only the current format's panels take a title. The others still
      // carry a Sortable (one set for both formats, made once at init),
      // and a hidden panel is empty with a 0 x 0 box at the window's
      // top-left corner, which Sortable's empty-list detection (within
      // emptyInsertThreshold of the box, shown or not) would otherwise
      // offer as a drop position when the pointer passes that corner.
      onMove: function(evt) {
        return getTitlePanelElements().includes(evt.to);
      },
      onEnd: function(evt) {
        document.body.classList.remove('is-dragging-title');
        // The fit check skips mid-drag (a page briefly holds a sixth
        // block); a drop that does not re-render still needs one.
        scheduleFitCheck();
        if (window.folio) window.folio.stopWatch();
        const items = getListItemsInOrder();
        // Dropped outside the current format's panels (onMove should make
        // this impossible): treat it as cancelled rather than appending the
        // title after the rendered blocks, where it could land in a hidden
        // slot.
        if (!items.includes(evt.item)) {
          renderBooklist();
          return;
        }
        const newBooklist = items
          .map(item => myBooklist.find(b => b.key === item.dataset.id))
          .filter(Boolean);
        myBooklist.forEach(b => { if (!newBooklist.includes(b)) newBooklist.push(b); });

        // Dropped back where it started: no undo step, no rebuild of the
        // 600 DPI cover. A trip into another panel and back can still
        // leave blocks redistributed, so re-render only in that case.
        const unchanged = newBooklist.every((b, i) => b === myBooklist[i]);
        if (unchanged) {
          if (evt.from !== evt.to) renderBooklist();
          else renumberListItems();
          return;
        }

        pushUndo('drag-reorder');
        if (window.folio) window.folio.react('nod');
        myBooklist = newBooklist;
        renderBooklist();
        
        // Auto-regenerate if there's an auto-generated cover
        const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
        if (frontCoverImg?.dataset.isAutoGenerated === 'true') {
          generateCoverCollage();
        }
      },
    };
    
    // Every panel any format puts titles in, so one group spans the
    // bifold's three and the tri-fold's five. A panel the current format
    // hides is display: none, and onMove refuses it as a drop position.
    ALL_TITLE_PANEL_IDS.forEach(id => {
      const panel = document.getElementById(id);
      if (panel) keepDragInTitleColumn(new Sortable(panel, sortableOptions));
    });
    
    // Extra covers sortable (only for draggable-extra items, not from-list)
    if (elements.extraCoversGrid) {
      new Sortable(elements.extraCoversGrid, {
        handle: '.extra-drag-handle',
        animation: 150,
        ghostClass: 'sortable-ghost',
        filter: '.from-list, .slot-placeholder',
        draggable: '.draggable-extra',
        onEnd: function(evt) {
          // Dropped back in place: nothing to undo or rebuild.
          if (evt.oldIndex === evt.newIndex) return;
          pushUndo('reorder-extra');
          // Rebuild extraCollageCovers array based on new order
          const draggableItems = elements.extraCoversGrid.querySelectorAll('.draggable-extra');
          const drawnIds = Array.from(draggableItems, item => item.dataset.extraId);
          extraCollageCovers = BookUtils.reorderDrawnCovers(extraCollageCovers, drawnIds);
          debouncedSave();
          
          // Auto-regenerate if there's an auto-generated cover
          const frontCoverImg = elements.frontCoverUploader?.querySelector('img');
          if (frontCoverImg?.dataset.isAutoGenerated === 'true') {
            generateCoverCollage();
          }
        }
      });
    }
  }
  
  // ---------------------------------------------------------------------------
  // Event Binding
  // ---------------------------------------------------------------------------
  function bindEvents() {
    // Search form
    elements.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      getBooks();
    });
    
    // Folio: perk when search input is focused
    elements.searchForm.querySelectorAll('input').forEach(function(input) {
      input.addEventListener('focus', function() {
        if (window.folio) window.folio.react('perk');
      });
    });

    // Auto-draft description toggle (branded instances only; the row
    // itself stays hidden on the public tool via applyLibraryConfig).
    if (elements.autoDescriptionToggle) {
      elements.autoDescriptionToggle.addEventListener('change', () => {
        setAutoDescriptionPreference(elements.autoDescriptionToggle.checked);
      });
    }
    
    // List name input (triggers autosave). Uses the same pre-edit
    // snapshot pattern as QR URL and the style inputs: text inputs
    // have their .value mutated by the browser BEFORE the input event
    // fires, so a plain pushUndo call would capture post-edit state.
    if (elements.listNameInput) {
      elements.listNameInput.addEventListener('focus', capturePreEditSnapshot);
      elements.listNameInput.addEventListener('blur', clearPreEditSnapshot);
      elements.listNameInput.addEventListener('input', () => {
        commitPreEditSnapshot('edit-list-name');
        debouncedSave();
      });
    }
    
    // Cover generation
    elements.generateCoverButton.addEventListener('click', () => {
      pushUndo('generate-collage');
      generateCoverCollage({ announce: true });
    });
    // Stretch toggles: capture BEFORE the change event (which fires
    // after the checkbox is already flipped). mousedown/keydown both
    // fire pre-mutation.
    bindPreChangeCapture(elements.stretchCoversToggle, 'change-style');
    elements.stretchCoversToggle.addEventListener('change', () => {
      autoRegenerateCoverIfAble();
      debouncedSave();
    });
    bindPreChangeCapture(elements.stretchBlockCoversToggle, 'change-style');
    elements.stretchBlockCoversToggle.addEventListener('change', () => {
      applyBlockCoverStyle();
      debouncedSave();
    });

    // Title capitalization transforms. No bindPreChangeCapture here:
    // these are buttons, not inputs the browser mutates before the
    // event fires, so applyTitleCaseTransform pushes its own undo
    // snapshot immediately before mutating.
    if (elements.applyTitleCaseBtn) {
      elements.applyTitleCaseBtn.addEventListener('click', () => applyTitleCaseTransform('title'));
    }
    if (elements.applySentenceCaseBtn) {
      elements.applySentenceCaseBtn.addEventListener('click', () => applyTitleCaseTransform('sentence'));
    }
    if (elements.applyBylinePrefixBtn) {
      // Apply on the button, never on the select's change event: keyboard
      // users scroll a focused select through every option, and firing per
      // option would run a transform and push an undo entry for each one.
      elements.applyBylinePrefixBtn.addEventListener('click', () => {
        if (!elements.bylinePrefixSelect) return;
        applyBylinePrefixTransform(elements.bylinePrefixSelect.value);
      });
    }
    if (elements.applyUpperCaseBtn) {
      elements.applyUpperCaseBtn.addEventListener('click', () => applyTitleCaseTransform('upper'));
    }
    
    // Layout selector
    if (elements.collageLayoutSelector) {
      elements.collageLayoutSelector.querySelectorAll('.layout-option').forEach(option => {
        option.addEventListener('click', () => {
          pushUndo('change-layout');
          elements.collageLayoutSelector.querySelectorAll('.layout-option').forEach(opt => {
            opt.classList.remove('selected');
          });
          option.classList.add('selected');
          // Show/hide tilted settings based on selected layout
          updateTiltedSettingsVisibility();
          debouncedSave();
          autoRegenerateCoverIfAble();
        });
        // Folio: evaluating when hovering layouts
        option.addEventListener('mouseenter', function() {
          if (window.folio) {
            if (window.folio.currentState() !== 'evaluating') window.folio.react('perk');
            window.folio.setState('evaluating', 'comparing-layouts');
          }
        });
      });
      // Folio: back to idle when leaving layout selector
      elements.collageLayoutSelector.addEventListener('mouseleave', function() {
        if (window.folio) window.folio.setState('idle');
      });
      initLayoutNameCaption();
    }
    
    // Show shelves toggle for classic layout
    if (elements.showShelvesToggle) {
      bindPreChangeCapture(elements.showShelvesToggle, 'change-style');
      elements.showShelvesToggle.addEventListener('change', () => {
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }

    // Honeycomb: what fills each cell behind its cover
    if (elements.honeycombBackdrop) {
      bindPreChangeCapture(elements.honeycombBackdrop, 'change-style');
      elements.honeycombBackdrop.addEventListener('change', () => {
        updateHoneycombColorControls();
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }

    // Honeycomb's Color backdrop. Unchecking Match the title bar starts the
    // cells' own controls from the bar's current background, so nothing jumps.
    if (elements.honeycombColorMatch) {
      bindPreChangeCapture(elements.honeycombColorMatch, 'change-style');
      elements.honeycombColorMatch.addEventListener('change', () => {
        if (!elements.honeycombColorMatch.checked) {
          const bar = getCoverTitleStyles();
          if (elements.honeycombColor) elements.honeycombColor.value = bar.bgColor;
          if (elements.honeycombGradientToggle) elements.honeycombGradientToggle.checked = !!bar.bgGradient;
          if (elements.honeycombColor2) elements.honeycombColor2.value = bar.bgColor2;
          if (elements.honeycombGradientDirection) elements.honeycombGradientDirection.value = bar.bgGradientDirection;
        }
        updateHoneycombColorControls();
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }
    [elements.honeycombGradientToggle, elements.honeycombGradientDirection].forEach((el) => {
      if (!el) return;
      bindPreChangeCapture(el, 'change-style');
      el.addEventListener('change', () => {
        updateHoneycombColorControls();
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    });
    // Color inputs change before input fires: the pre-edit snapshot pattern.
    [elements.honeycombColor, elements.honeycombColor2].forEach((el) => {
      if (!el) return;
      el.addEventListener('focus', capturePreEditSnapshot);
      el.addEventListener('blur', clearPreEditSnapshot);
      el.addEventListener('input', () => {
        commitPreEditSnapshot('change-style');
        debouncedSave();
        debouncedCoverRegen();
      });
      el.addEventListener('change', autoRegenerateCoverIfAble);
    });
    // Honeycomb Cover Size: the same control, clamping and snapshot
    // pattern as Tilted's.
    if (elements.honeycombCoverSize) {
      elements.honeycombCoverSize.addEventListener('focus', capturePreEditSnapshot);
      elements.honeycombCoverSize.addEventListener('blur', () => {
        clearPreEditSnapshot();
        elements.honeycombCoverSize.value = readHoneycombCoverSizePct();
      });
      ['input', 'change'].forEach((type) => elements.honeycombCoverSize.addEventListener(type, () => {
        commitPreEditSnapshot('change-style');
        debouncedSave();
        debouncedCoverRegen();
      }));
    }

    // Jigsaw: with or without the puzzle lines
    if (elements.jigsawLinesToggle) {
      bindPreChangeCapture(elements.jigsawLinesToggle, 'change-style');
      elements.jigsawLinesToggle.addEventListener('change', () => {
        updateTiltedSettingsVisibility();
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }

    // Jigsaw: Recut cuts a new set of tabs (the repeats follow the pattern and stay put)
    if (elements.jigsawRecutButton) {
      elements.jigsawRecutButton.addEventListener('click', () => {
        pushUndo('recut-jigsaw');
        _jigsawSeed += 1;
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }

    // Title bar position dropdown
    if (elements.titleBarPosition) {
      bindPreChangeCapture(elements.titleBarPosition, 'change-style');
      elements.titleBarPosition.addEventListener('change', () => {
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }

    // Tilted layout settings. tiltDegree is a number input — use the
    // pre-edit snapshot pattern with focus/blur so typing captures the
    // state before the first keystroke, matching other style inputs.
    if (elements.tiltDegree) {
      elements.tiltDegree.addEventListener('focus', capturePreEditSnapshot);
      elements.tiltDegree.addEventListener('blur', clearPreEditSnapshot);
      elements.tiltDegree.addEventListener('input', () => {
        commitPreEditSnapshot('change-style');
        debouncedSave();
        debouncedCoverRegen();
      });
      elements.tiltDegree.addEventListener('change', () => {
        commitPreEditSnapshot('change-style');
        debouncedSave();
        debouncedCoverRegen();
      });
    }
    if (elements.tiltOffsetDirection) {
      bindPreChangeCapture(elements.tiltOffsetDirection, 'change-style');
      elements.tiltOffsetDirection.addEventListener('change', () => {
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }
    // Tilted cover size (percent) — number input, same pre-edit
    // snapshot pattern as tiltDegree.
    if (elements.tiltCoverSize) {
      elements.tiltCoverSize.addEventListener('focus', capturePreEditSnapshot);
      elements.tiltCoverSize.addEventListener('blur', () => {
        clearPreEditSnapshot();
        // Snap out-of-range values back to valid range on blur so the
        // field always shows a value the user can trust. The HTML
        // min/max attributes are advisory — users can type anything.
        const raw = parseFloat(elements.tiltCoverSize.value);
        if (!isFinite(raw)) {
          elements.tiltCoverSize.value = 100;
        } else {
          elements.tiltCoverSize.value = Math.max(50, Math.min(110, raw));
        }
      });
      elements.tiltCoverSize.addEventListener('input', () => {
        commitPreEditSnapshot('change-style');
        debouncedSave();
        debouncedCoverRegen();
      });
      elements.tiltCoverSize.addEventListener('change', () => {
        commitPreEditSnapshot('change-style');
        debouncedSave();
        debouncedCoverRegen();
      });
    }


    // Margins & Padding inputs. Number inputs mutate BEFORE the input
    // event, so use the pre-edit snapshot pattern (focus → capture,
    // first input → commit, blur → clear) so undo captures the state
    // before the user started typing.
    ['cover-title-outer-margin', 'cover-title-side-margin', 'cover-title-pad-x', 'cover-title-pad-y'].forEach(id => {
      const input = document.getElementById(id);
      if (input) {
        input.addEventListener('focus', capturePreEditSnapshot);
        input.addEventListener('blur', clearPreEditSnapshot);
        input.addEventListener('input', () => {
          commitPreEditSnapshot('change-cover-style');
          debouncedSave();
        });
        input.addEventListener('change', autoRegenerateCoverIfAble);
      }
    });

    // BG Color picker. Color pickers mutate BEFORE input fires, so
    // same pre-edit snapshot pattern.
    const bgColorPicker = document.getElementById('cover-title-bg-color');
    if (bgColorPicker) {
      bgColorPicker.addEventListener('focus', capturePreEditSnapshot);
      bgColorPicker.addEventListener('blur', clearPreEditSnapshot);
      bgColorPicker.addEventListener('input', () => {
        commitPreEditSnapshot('change-cover-style');
        debouncedSave();
      });
      bgColorPicker.addEventListener('change', autoRegenerateCoverIfAble);
    }

    // Gradient toggle checkbox. Pre-change capture (mousedown/keydown)
    // so undo/redo sees the pre-flip state.
    const gradToggle = document.getElementById('cover-title-gradient-toggle');
    if (gradToggle) {
      bindPreChangeCapture(gradToggle, 'change-cover-style');
      gradToggle.addEventListener('change', () => {
        const bgColor2El = document.getElementById('cover-title-bg-color2');
        // Target the palette wrapper if it exists so the trigger
        // button hides/shows alongside the color input.
        const target = bgColor2El?.closest('.color-palette-wrap') || bgColor2El;
        if (target) target.style.display = gradToggle.checked ? '' : 'none';
        const gradDirRow = document.getElementById('cover-title-gradient-direction-row');
        const gradDirSelect = document.getElementById('cover-title-gradient-direction');
        if (gradToggle.checked) {
          // Reset to top-to-bottom only the first time gradient is
          // enabled this session; preserve the user's choice across
          // subsequent off→on flips.
          if (!_gradientEnabledThisSession && gradDirSelect) {
            gradDirSelect.value = 'to-bottom';
          }
          _gradientEnabledThisSession = true;
          if (gradDirRow) gradDirRow.style.display = '';
        } else {
          if (gradDirRow) gradDirRow.style.display = 'none';
        }
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }

    // Gradient end color picker. Color inputs mutate BEFORE input
    // fires, so use the focus/blur pre-edit snapshot pattern to
    // capture the pre-interaction color.
    const bgColor2Picker = document.getElementById('cover-title-bg-color2');
    if (bgColor2Picker) {
      bgColor2Picker.addEventListener('focus', capturePreEditSnapshot);
      bgColor2Picker.addEventListener('blur', clearPreEditSnapshot);
      bgColor2Picker.addEventListener('input', () => {
        commitPreEditSnapshot('change-cover-style');
        debouncedSave();
      });
      bgColor2Picker.addEventListener('change', autoRegenerateCoverIfAble);
    }

    // Gradient direction select. Browser sets .value before `change`
    // fires, so bindPreChangeCapture (mousedown/keydown) is the
    // correct pre-mutation hook — same pattern as the collage
    // cover-count radios. Its own undo group keeps each direction
    // change as a discrete entry on the stack.
    const gradDirSelect = document.getElementById('cover-title-gradient-direction');
    if (gradDirSelect) {
      bindPreChangeCapture(gradDirSelect, 'change-gradient-direction');
      gradDirSelect.addEventListener('change', () => {
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }

    // Cover mode toggle
    if (elements.coverAdvancedToggle) {
      bindPreChangeCapture(elements.coverAdvancedToggle, 'change-style');
      elements.coverAdvancedToggle.addEventListener('change', (e) => {
        toggleCoverMode(e.target.checked);
        debouncedSave();
        autoRegenerateCoverIfAble();
      });
    }
    
    // Cover header textarea handler. The textarea lives in
    // #cover-simple-mode (a separate form-group from
    // #cover-title-style-group), so the main style-groups loop below
    // doesn't catch it and a dedicated handler is needed.
    if (elements.coverTitleInput) {
      // Pre-edit snapshot pattern for the cover title textarea. The
      // previous plain pushUndo() path captured the post-mutation DOM
      // state (the textarea's .value has already been updated by the
      // browser before `input` fires), which made Ctrl+Z a no-op for
      // the first coalesced edit and could visually manifest as
      // undo/redo "doubling" the text. Same pattern used by the
      // per-line style controls and qr text.
      elements.coverTitleInput.addEventListener('focus', capturePreEditSnapshot);
      elements.coverTitleInput.addEventListener('blur', clearPreEditSnapshot);
      elements.coverTitleInput.addEventListener('input', () => {
        commitPreEditSnapshot('edit-cover-text');
        // Keep the per-line group labels in sync while the panel is
        // visible; no point re-rendering them while it's hidden (the
        // toggle handler recomputes on reveal).
        if (elements.coverAdvancedToggle?.checked) {
          updateCoverLineStyleGroups();
        }
        updateCoverCaseButtonsState();
        debouncedSave();
        debouncedCoverRegen();
      });
      elements.coverTitleInput.addEventListener('focus', () => { _coverCaseSelectionLive = true; });
      elements.coverTitleInput.addEventListener('blur', (e) => {
        _coverCaseSelectionLive = !!(e.relatedTarget && elements.coverCaseGroup?.contains(e.relatedTarget));
      });
    }

    // Cover header capitalization. mousedown's default is suppressed so a
    // mouse press leaves focus, and the visible highlight, in the
    // textarea. Keyboard users tab onto the buttons normally; the blur
    // handler above keeps their selection live for that hop.
    if (elements.coverCaseGroup) {
      elements.coverCaseGroup.addEventListener('focusout', (e) => {
        if (e.relatedTarget !== elements.coverTitleInput
            && !elements.coverCaseGroup.contains(e.relatedTarget)) {
          _coverCaseSelectionLive = false;
        }
      });
    }
    [
      [elements.applyCoverTitleCaseBtn, 'title'],
      [elements.applyCoverSentenceCaseBtn, 'sentence'],
      [elements.applyCoverUpperCaseBtn, 'upper'],
    ].forEach(([btn, mode]) => {
      if (!btn) return;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => applyCoverCaseTransform(mode));
    });

    // NOTE: Simple mode style controls (cover-font-select, cover-font-size,
    // cover-text-color) and the cover-bold-toggle / cover-italic-toggle
    // buttons used to have dedicated handlers here. They were REMOVED because
    // those elements live inside #cover-title-style-group, which is already
    // bound by the main style-groups loop further down. The dedicated
    // handlers were duplicating every click and double-toggling the 'active'
    // class on the bold/italic buttons, which is why those toggles silently
    // stopped working. The main loop handles all of these elements correctly
    // (with the pre-edit pattern for undo and debouncedSave() on every edit).

    // A header size emptied on the tri-fold, or set to 0 or less, follows
    // the bifold's again: show the size it goes back to.
    headerSizeInputs().forEach(input => {
      input?.addEventListener('change', () => {
        if (!_bifoldHeaderSizes || parseFloat(input.value) > 0) return;
        captureHeaderSizes();
        renderHeaderSizes(getFormat(), _bifoldHeaderSizes);
      });
    });

    // The list text's size boxes likewise.
    listStyleBoxes().forEach(([, box]) => {
      const input = box.querySelector('.font-size-input');
      input.addEventListener('change', () => {
        if (!_bifoldListStyles || parseFloat(input.value) > 0) return;
        captureListStyles();
        renderListStyles(getFormat(), _bifoldListStyles);
      });
    });

    // Per-line style controls
    elements.coverLines.forEach((line, lineIdx) => {
      // Font select — pre-edit pattern.
      if (line.font) {
        line.font.addEventListener('focus', capturePreEditSnapshot);
        line.font.addEventListener('blur', clearPreEditSnapshot);
        line.font.addEventListener('change', () => {
          commitPreEditSnapshot('change-cover-style');
          debouncedSave();
          autoRegenerateCoverIfAble();
        });
      }
      // Size input — pre-edit pattern.
      if (line.size) {
        line.size.addEventListener('focus', capturePreEditSnapshot);
        line.size.addEventListener('blur', clearPreEditSnapshot);
        line.size.addEventListener('input', () => {
          commitPreEditSnapshot('change-cover-style');
          debouncedSave();
          debouncedCoverRegen();
        });
      }
      // Color picker — pre-edit pattern. This is the big one: without the
      // pre-edit capture, Ctrl+Z on colors would pop the already-dragged-to
      // color instead of reverting to what it was before the picker opened.
      if (line.color) {
        line.color.addEventListener('focus', capturePreEditSnapshot);
        line.color.addEventListener('blur', clearPreEditSnapshot);
        line.color.addEventListener('input', () => {
          commitPreEditSnapshot('change-cover-style');
          debouncedSave();
          debouncedCoverRegen();
        });
      }
      // Spacing input — pre-edit pattern. Both input and change fire on
      // number inputs; both go through the same commit helper so only one
      // undo entry is pushed per focus session.
      if (line.spacing) {
        line.spacing.addEventListener('focus', capturePreEditSnapshot);
        line.spacing.addEventListener('blur', clearPreEditSnapshot);
        line.spacing.addEventListener('input', () => {
          commitPreEditSnapshot('change-cover-style');
          debouncedSave();
          debouncedCoverRegen();
        });
        line.spacing.addEventListener('change', () => {
          commitPreEditSnapshot('change-cover-style');
          debouncedSave();
          debouncedCoverRegen();
        });
      }
      // Bold toggle — button, pushUndo-before-mutation works correctly.
      // Per-line, per-kind coalesce key (see bindPreChangeCapture) so one
      // line's bold doesn't merge with another line's italic or with a
      // font/color commit a moment earlier.
      if (line.bold) {
        line.bold.addEventListener('click', () => {
          pushUndo('change-cover-style:line' + lineIdx + ':bold');
          line.bold.classList.toggle('active');
          debouncedSave();
          autoRegenerateCoverIfAble();
        });
      }
      // Italic toggle — button, pushUndo-before-mutation works correctly.
      if (line.italic) {
        line.italic.addEventListener('click', () => {
          pushUndo('change-cover-style:line' + lineIdx + ':italic');
          line.italic.classList.toggle('active');
          debouncedSave();
          autoRegenerateCoverIfAble();
        });
      }
    });
    
    // Layout toggles. Same pre-change capture pattern — change fires
    // after the checkbox is already flipped, so hook mousedown/keydown.
    bindPreChangeCapture(elements.toggleQrCode, 'toggle-ui');
    elements.toggleQrCode.addEventListener('change', () => {
      handleLayoutChange();
    });
    bindPreChangeCapture(elements.toggleBranding, 'toggle-ui');
    elements.toggleBranding.addEventListener('change', () => {
      handleLayoutChange();
    });
    
    // QR code
    elements.generateQrButton.addEventListener('click', () => {
      pushUndo('change-qr');
      generateQrCode();
    });
    
    // Spacing inputs and background color for cover auto-regen.
    // Undo capture for these is handled by the dedicated focus/blur
    // pre-edit snapshot handlers higher up (margins, bg colors); this
    // loop only triggers live regeneration on input/change so the
    // preview updates as the user drags a slider or edits a number.
    // Do NOT call pushUndo here — the event fires post-mutation and
    // would create duplicate undo entries on top of the pre-edit ones.
    const coverLayoutInputIds = ['cover-title-outer-margin', 'cover-title-pad-x', 'cover-title-pad-y', 'cover-title-side-margin', 'cover-title-bg-color', 'cover-title-bg-color2'];
    coverLayoutInputIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        ['input', 'change'].forEach(evt => el.addEventListener(evt, () => {
          debouncedSave();
          debouncedCoverRegen();
        }));
      }
    });
    
    // Style controls
    document.querySelectorAll('.export-controls .form-group[data-style-group], #cover-title-style-group').forEach(group => {
      // For input/select elements: use the pre-edit snapshot pattern so Ctrl+Z
      // actually works for color pickers, font selects, font-size fields, etc.
      // (The browser mutates the DOM value before the change/input event fires,
      // so a plain pushUndo in the handler would capture the post-change state.)
      // debouncedSave() is called on every change so style edits persist across
      // refresh/tab-close even when nothing else triggers a save.
      // The Description box's wrap checkbox is a setting, not a style,
      // and takes its undo step through bindPreChangeCapture
      // (initDescriptionWrapControl); also binding it here would push a
      // second, identical step.
      group.querySelectorAll('select, input:not(#description-wrap-toggle)').forEach(input => {
        input.addEventListener('focus', capturePreEditSnapshot);
        input.addEventListener('blur', clearPreEditSnapshot);
        input.addEventListener('change', () => {
          commitPreEditSnapshot('change-style');
          debouncedSave();
          applyStyles();
          if (group.id === 'cover-title-style-group') {
            debouncedCoverRegen();
          }
        });
        input.addEventListener('input', () => {
          commitPreEditSnapshot('change-style');
          debouncedSave();
          applyStyles();
          if (group.id === 'cover-title-style-group') {
            debouncedCoverRegen();
          }
        });
      });

      // For buttons: pushUndo-before-mutation works correctly because the
      // click handler runs before classList.toggle, so serializeState captures
      // the old class state. No pre-edit pattern needed, but debouncedSave()
      // is still required so the toggled state persists across refresh.
      group.querySelectorAll('button').forEach(button => {
        // Skip line-specific bold/italic buttons (they have their own handlers)
        if (button.classList.contains('line-bold') || button.classList.contains('line-italic')) {
          return;
        }
        // Per-control coalesce key so toggling, say, the title's bold
        // never merges into a different control's recent undo entry (see
        // the coalescing note in bindPreChangeCapture). The 3 align
        // buttons share one key per group since they're a mutually-
        // exclusive set — one logical "alignment" control.
        const groupKey = group.dataset.styleGroup || group.id || 'style';
        const btnKind = button.classList.contains('bold-toggle') ? 'bold'
          : button.classList.contains('italic-toggle') ? 'italic'
          : button.classList.contains('align-toggle') ? 'align'
          : 'btn';
        const undoKey = 'change-style:' + groupKey + ':' + btnKind;
        button.addEventListener('click', (e) => {
          pushUndo(undoKey);
          const btn = e.currentTarget;
          if (btn.classList.contains('bold-toggle') || btn.classList.contains('italic-toggle')) {
            btn.classList.toggle('active');
            btn.setAttribute('aria-pressed', btn.classList.contains('active') ? 'true' : 'false');
          } else if (btn.classList.contains('align-toggle')) {
            // Mutex: only one align button active per group.
            group.querySelectorAll('.align-toggle').forEach(b => {
              b.classList.remove('active');
              b.setAttribute('aria-pressed', 'false');
            });
            btn.classList.add('active');
            btn.setAttribute('aria-pressed', 'true');
          }
          debouncedSave();
          applyStyles();
          if (group.id === 'cover-title-style-group') {
            autoRegenerateCoverIfAble();
          }
        });
      });
    });
    
    // Header actions
    elements.exportPdfButton.addEventListener('click', exportPdf);
    // Start fetching the PDF libraries when the pointer or keyboard
    // reaches the button, so they are usually ready by the click.
    const warmPdfLibraries = () => { ensurePdfLibraries().catch(() => {}); };
    elements.exportPdfButton.addEventListener('pointerenter', warmPdfLibraries, { once: true });
    elements.exportPdfButton.addEventListener('focus', warmPdfLibraries, { once: true });
    
    elements.saveListButton.addEventListener('click', () => {
      const state = serializeState();
      const didSave = downloadBooklist(state);
      if (didSave) {
        showNotification('Booklist saved to file.', 'success');
        saveDraftLocal(); // Sync browser draft with saved file (direct call, not debounced)
        isDirtyLocal = false;    // Nothing unsaved anywhere
        hasUnsavedFile = false;  // File has been downloaded
        updateSaveIndicator();
        // Folio: save complete. Same simultaneous reaction+state
        // shape as the PDF celebration.
        if (window.folio) window.folio.celebrate({
          reaction: 'satisfied', state: 'excited', event: 'save-complete',
          reactionDelay: 0, returnAfter: 3000,
        });
      }
    });
    
    elements.loadListButton.addEventListener('click', () => {
      elements.loadListInput.click();
    });
    
    elements.loadListInput.addEventListener('change', async (e) => {
      // Same reasoning as the reset button above: clearUndoHistory()
      // wipes the whole IndexedDB image store including the tour-backup
      // key, so loading a file mid-tour would destroy the user's
      // stashed pre-tour state. Load isn't part of the tour flow either.
      if (_tourActive) {
        e.target.value = '';
        return;
      }
      const file = e.target.files?.[0];
      if (!file) return;
      const blockedByExport = () => refuseDuringExport('Load the file again when it finishes.');
      if (blockedByExport()) {
        e.target.value = '';
        return;
      }
      // Snapshot the current state so a malformed file can be rolled
      // back instead of leaving a half-applied UI that the next
      // autosave would write over the intact draft.
      const preLoadState = serializeState();
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (blockedByExport()) return;
        applyState(parsed);
        // Clear undo history only AFTER applyState succeeds.
        // clearUndoHistory() wipes the entire IndexedDB image store —
        // including the 'draft' key — so clearing first meant a file
        // that passed JSON.parse but threw inside applyState (e.g. a
        // null entry in books) destroyed the autosaved draft with
        // nothing to replace it: refresh after the error toast lost
        // all of the user's work.
        clearUndoHistory();
        _quickAddLeftover = false; // those rows belonged to the other list
        // Direct save (not debounced) so the IndexedDB draft reflects
        // the just-loaded file immediately. The previous code used
        // debouncedSave() which scheduled a write 400ms later — if the
        // user refreshed within that window (or the browser killed the
        // pending setTimeout on beforeunload), the IDB draft still
        // held the PREVIOUS draft and refresh would revert to it,
        // losing everything from the loaded file including the QR
        // blurb text. The save-file path at the button handler uses
        // saveDraftLocal() directly for the same reason; the load path
        // was just never updated to match.
        saveDraftLocal();
        hasUnsavedFile = false; // File was just loaded from disk
        updateSaveIndicator();
        // Folio: greet on file load (guard suppresses cascading hooks
        // — only 'greeting' state changes are allowed through during
        // the guarded window, so applyState's many side-effect hooks
        // can't stomp this transition).
        if (window.folio) {
          window.folio.guard(3500);
          window.folio.celebrate({
            state: 'greeting', event: 'file-loaded', reactionDelay: 0,
          });
        }
      } catch (err) {
        console.error('Import failed:', err);
        // Roll back any partial application of the bad file so the
        // UI (and the next autosave) reflect the pre-load state.
        try { applyState(preLoadState, { silent: true }); } catch { /* rollback is best-effort */ }
        showNotification('Could not load this file. Is it a valid .booklist?', 'error');
      } finally {
        e.target.value = '';
      }
    });
    
    elements.resetBlankButton.addEventListener('click', () => {
      // The guided tour swaps in a sample list and stashes the user's real
      // work in the tour-backup IndexedDB slot. Resetting mid-tour would
      // wipe that backup along with everything else. Reset isn't part of
      // the tour flow, so ignore the click while a tour is active.
      if (_tourActive) return;
      openResetModal();
    });
    bindResetModalEvents();
    
    // File uploaders
    setupFileChangeHandler(elements.brandingUploader);
    setupFrontCoverHandler();
    setupQrUploaderHandler();

    // Branding delete button - clears the branding image
    const brandingDeleteBtn = elements.brandingUploader.querySelector('.branding-delete-btn');
    if (brandingDeleteBtn) {
      brandingDeleteBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        // Empties the current format's box and leaves the other format's
        // logo alone, also where the tri-fold was showing the bifold's.
        pushUndo('upload-branding');
        setBrandingLogo(getFormat(), null);
        debouncedSave();
      });
    }
    
    // Branding "Use Default" button - reloads the library-provided
    // default brand image. CSS hides this button on the public tool
    // (no library default exists); it only appears on branded
    // instances when applyLibraryConfig has added body.has-library-branding
    // AND the user has cleared their branding image. The guard below
    // is defensive in case the button is ever triggered without a
    // library default available.
    const brandingDefaultBtn = elements.brandingUploader.querySelector('.branding-default-btn');
    if (brandingDefaultBtn) {
      brandingDefaultBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        // The current format's library logo. A tri-fold whose library has
        // no tri-fold logo goes back to showing the bifold's, which is
        // restored too if it is gone (never replaced: it may be the
        // user's own).
        const format = getFormat();
        const libraryBranding = libraryBrandingPath(format);
        if (!libraryBranding && !libraryBrandingPath('bifold')) return;
        pushUndo('upload-branding');
        if (libraryBranding) {
          setBrandingLogo(format, libraryBranding);
        } else {
          _brandingLogos.trifoldRemoved = false;
          if (_brandingLogos.bifold) renderBrandingLogo();
          else setBrandingLogo('bifold', libraryBrandingPath('bifold'));
        }
        debouncedSave();
      });
    }

    // Front cover delete button - clears the cover image
    const coverDeleteBtn = elements.frontCoverUploader.querySelector('.cover-delete-btn');
    if (coverDeleteBtn) {
      coverDeleteBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        pushUndo('upload-front-cover');
        dropFormatCoverRebuild();
        const imgElement = elements.frontCoverUploader.querySelector('img');
        imgElement.src = CONFIG.TRANSPARENT_GIF;
        imgElement.dataset.isPlaceholder = 'true';
        imgElement.dataset.isAutoGenerated = 'false';
        elements.frontCoverUploader.classList.remove('has-image');
        debouncedSave();
      });
    }
  }
  
  // ---------------------------------------------------------------------------
  // QR Text Placeholder Setup
  // ---------------------------------------------------------------------------
  function setupQrPlaceholder() {
    // Soft placeholder via CSS ::before pseudo-element on .is-empty (see
    // styles.css). Wire the placeholder text from CONFIG into the CSS
    // custom property so config.js stays the single source of truth.
    // JSON.stringify produces a CSS-compatible double-quoted string and
    // escapes any embedded quotes / newlines safely.
    elements.qrCodeTextArea.style.setProperty(
      '--qr-placeholder-text',
      JSON.stringify(CONFIG.PLACEHOLDERS.qrText)
    );
    updateQrEmptyState();

    // Strip formatting on paste (same as other editable fields)
    elements.qrCodeTextArea.addEventListener('paste', handlePastePlainText);

    // Pre-edit snapshot pattern for undo. The QR blurb text is a
    // contenteditable div, so its DOM content is mutated BEFORE the
    // input event fires. serializeState reads the blurb text directly
    // from the DOM via innerText (no intermediate JS store), so plain
    // pushUndo on input would capture the post-edit state and Ctrl+Z
    // would be a no-op. Capture on focus, commit on first input, clear
    // on blur — same pattern used by style inputs.
    elements.qrCodeTextArea.addEventListener('focus', capturePreEditSnapshot);

    elements.qrCodeTextArea.addEventListener('input', () => {
      sanitizeContentEditable(elements.qrCodeTextArea);
      // Mirror current DOM text into the module-level source of truth
      // so serializeState can read it even if the QR area gets hidden
      // later (via Show QR Code toggle).
      _currentQrText = (elements.qrCodeTextArea.innerText || '').trim();
      updateQrEmptyState();
      commitPreEditSnapshot('edit-qr-text');
      debouncedSave();
    });

    elements.qrCodeTextArea.addEventListener('blur', () => {
      clearPreEditSnapshot();
    });

    // Save QR URL input on change — uses the same pre-edit snapshot
    // pattern. The <input type="text"> value is mutated by the browser
    // before the input event fires, so without the pattern, pushUndo
    // captures post-edit state.
    if (elements.qrUrlInput) {
      elements.qrUrlInput.addEventListener('focus', capturePreEditSnapshot);
      elements.qrUrlInput.addEventListener('blur', clearPreEditSnapshot);
      elements.qrUrlInput.addEventListener('input', () => {
        commitPreEditSnapshot('edit-qr');
        debouncedSave();
      });
    }
  }

  /**
   * Toggle the .is-empty class on #qr-code-text based on current content.
   * Uses textContent, NOT innerText: innerText is layout-aware and returns
   * '' for an element that hasn't been laid out yet (or sits in a
   * display:none subtree). During a draft restore, applyState sets the
   * blurb and calls this before the browser has performed first layout, so
   * an innerText read would wrongly report empty and the scrub below would
   * wipe the just-restored text. textContent is layout-independent and
   * matches the layout-independent innerHTML it guards. A stray <br> left
   * by the browser after delete-all has no text, so textContent still
   * trims to '' and the scrub fires. The scrub keeps the contenteditable
   * truly empty so pressing Enter on the "empty" field doesn't keep adding
   * <br>s and bloat the fixed-height container. Caret is restored to
   * position 0 if the field still has focus, so active typing isn't
   * disrupted.
   */
  function updateQrEmptyState() {
    if (!elements.qrCodeTextArea) return;
    const el = elements.qrCodeTextArea;
    const isEmpty = (el.textContent || '').trim() === '';
    el.classList.toggle('is-empty', isEmpty);
    if (isEmpty && el.innerHTML !== '') {
      const wasFocused = document.activeElement === el;
      el.innerHTML = '';
      if (wasFocused) {
        const range = document.createRange();
        range.setStart(el, 0);
        range.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  }
  
  // ---------------------------------------------------------------------------
  // Custom Font Dropdown System (Hover Preview)
  // ---------------------------------------------------------------------------
  
  /**
   * Creates a custom dropdown for a font select element
   * @param {HTMLSelectElement} select - The original select element
   * @param {Object} options - Configuration options
   * @param {string} options.type - 'cover-simple' | 'cover-advanced' | 'book-block'
   * @param {number} [options.lineIndex] - Line index for cover-advanced (0, 1, 2)
   */
  // Shared registry of open font dropdowns so a single document click handler
  // can close them all, instead of one document listener per dropdown.
  const openFontDropdowns = new Set();
  document.addEventListener('click', (e) => {
    openFontDropdowns.forEach(dd => {
      if (!dd.wrapper.contains(e.target)) {
        dd.close();
      }
    });
  });

  // Fonts currently chosen in OTHER in-use font fields, most-used first.
  // The font-dropdown analog of getUsedColors: surfaces choices made
  // elsewhere in the tool so the user can match them with one click.
  //
  // We scan only selects that actually became font pickers (those carry
  // a ._customDropdown). That cleanly excludes the styling-only selects
  // that borrow the .font-select class (title bar position, tilt offset
  // direction, gradient direction) without re-deriving populateFontSelects'
  // allowlist. The value check against the known FONTS labels is a second
  // safety net so a stray non-font value can never leak in.
  function getUsedFonts(excludeSelect) {
    const labelByValue = {};
    CONFIG.FONTS.forEach(f => { labelByValue[f.value] = f.label; });
    const freq = {};
    document.querySelectorAll('.font-select').forEach(sel => {
      if (sel === excludeSelect) return;
      if (!sel._customDropdown) return;
      if (!_controlInUse(sel)) return;
      const v = sel.value;
      if (!(v in labelByValue)) return;
      freq[v] = (freq[v] || 0) + 1;
    });
    return Object.keys(freq)
      .sort((a, b) => freq[b] - freq[a])
      .slice(0, 6)
      .map(v => ({ value: v, label: labelByValue[v] }));
  }

  function createCustomFontDropdown(select, options = {}) {
    const { type } = options;
    
    // Mark original select as having custom dropdown
    select.classList.add('has-custom-dropdown');
    
    // Create wrapper
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-font-dropdown';
    
    // Create trigger button
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-font-dropdown-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    
    // Create dropdown list
    const list = document.createElement('ul');
    list.className = 'custom-font-dropdown-list';
    list.setAttribute('role', 'listbox');
    list.tabIndex = -1;
    
    // Track state
    let isOpen = false;
    let committedValue = select.value;
    let highlightedIndex = -1;

    // Type-ahead state: typed characters accumulate into a buffer that
    // resets after a pause (CONFIG.FONT_TYPEAHEAD_RESET_MS), matching
    // native <select> behavior.
    let typeAheadBuffer = '';
    let typeAheadTimer = null;
    
    // Populate options. dataset.index is the rendered-option index (skips
    // the non-selectable section labels) so it stays in lockstep with the
    // querySelectorAll('.custom-font-dropdown-option') list the keyboard
    // navigation walks — important now that a "Used in this booklist"
    // group can prepend duplicate options ahead of the full list.
    function populateList() {
      list.innerHTML = '';
      let renderIndex = 0;

      function addOption(value, label, isUsed) {
        const li = document.createElement('li');
        li.className = 'custom-font-dropdown-option' + (isUsed ? ' is-used-font' : '');
        li.setAttribute('role', 'option');
        li.dataset.value = value;
        li.dataset.index = renderIndex++;
        li.textContent = label;
        // Style each option in its respective font
        li.style.fontFamily = value;
        const isSelected = value === select.value;
        li.classList.toggle('selected', isSelected);
        li.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        list.appendChild(li);
      }

      function addSectionLabel(text, extraClass) {
        const li = document.createElement('li');
        li.className = 'custom-font-dropdown-section-label' + (extraClass ? ' ' + extraClass : '');
        li.setAttribute('role', 'presentation');
        li.textContent = text;
        list.appendChild(li);
      }

      // "Used in this booklist" — fonts chosen in the tool's other fields.
      const usedFonts = getUsedFonts(select);
      if (usedFonts.length > 0) {
        addSectionLabel('Used in this booklist');
        usedFonts.forEach(f => addOption(f.value, f.label, true));
        addSectionLabel('All fonts', 'all-fonts-label');
      }

      // Full font list (CONFIG.FONTS, via the hidden <select>'s options).
      Array.from(select.options).forEach(opt => addOption(opt.value, opt.textContent, false));
    }
    
    // Update trigger display
    function updateTrigger() {
      const selectedOption = select.options[select.selectedIndex];
      if (selectedOption) {
        trigger.textContent = selectedOption.textContent;
        trigger.style.fontFamily = selectedOption.value;
      }
    }
    
    // Preview function based on type
    function triggerPreview(fontValue) {
      const originalValue = select.value;
      select.value = fontValue;
      
      if (type === 'cover-simple' || type === 'cover-advanced') {
        // Debounced preview: select.value is set above and the debounced
        // regen reads it at fire time, so the font the user pauses on wins.
        // Replaces the old per-mouseenter generateCoverCollage() that made
        // hovering the font list sluggish (a full collage render for every
        // option the cursor crossed). The undo/redo flush accounts for any
        // still-pending preview render.
        if (elements.frontCoverUploader?.classList.contains('has-image')) {
          debouncedPreviewRegen();
        }
      } else if (type === 'book-block') {
        // Apply styles to book list
        applyStyles();
      }

      return originalValue;
    }
    
    // Revert preview
    function revertPreview() {
      select.value = committedValue;

      if (type === 'cover-simple' || type === 'cover-advanced') {
        // Debounced like triggerPreview, so rapid hover-in/hover-out
        // coalesces into a single render of the committed font.
        if (elements.frontCoverUploader?.classList.contains('has-image')) {
          debouncedPreviewRegen();
        }
      } else if (type === 'book-block') {
        applyStyles();
      }
    }
    
    // Commit selection
    function commitSelection(value) {
      // The custom dropdown handles clicks on its own UI, so the hidden
      // <select> never gets a focus event — the focus→capturePreEditSnapshot
      // pattern the native controls use never fires here. The snapshot is
      // therefore managed manually, and differently per type:
      //   - Cover fonts captured it on OPEN (see openDropdown), before any
      //     hover preview re-rendered the collage. Re-capturing here would
      //     record a torn state (old font setting + previewed new-font image),
      //     so undo would revert the dropdown but not the cover. Hence the skip.
      //   - Book fonts capture here: their preview is live DOM styling with no
      //     serialized side effect, so reverting select.value to the committed
      //     font (below) gives a clean pre-change snapshot. clearPreEditSnapshot
      //     first drops any stale snapshot leaked from an earlier input.
      //
      // The select.value revert also matters regardless of type: triggerPreview
      // left it on the previewed font, so reset it to committed before the real
      // choice is re-applied two lines down (and before the change event fires).
      select.value = committedValue;

      if (type !== 'cover-simple' && type !== 'cover-advanced') {
        clearPreEditSnapshot();
        capturePreEditSnapshot();
      }

      committedValue = value;
      select.value = value;

      // The committed change drives its own regen (the 'change' dispatch
      // below for cover fonts → debouncedCoverRegen), so drop any pending
      // hover-preview render to avoid a redundant duplicate generation.
      debouncedPreviewRegen.cancel();

      // Update selected state in list
      list.querySelectorAll('.custom-font-dropdown-option').forEach(li => {
        const isSelected = li.dataset.value === value;
        li.classList.toggle('selected', isSelected);
        li.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      });

      updateTrigger();

      // Trigger change event on original select for any listeners. The
      // change event handlers in the main style-groups and cover-lines
      // loops will call commitPreEditSnapshot, which will find the
      // snapshot we just captured and push it to the undo stack.
      select.dispatchEvent(new Event('change', { bubbles: true }));

      // Save state
      debouncedSave();
    }
    
    // Entry for the shared registry (avoids closing self via the shared handler)
    const dropdownRef = { wrapper, close: () => closeDropdown(true) };

    // Open dropdown
    function openDropdown() {
      if (isOpen) return;
      isOpen = true;
      // Cover fonts: capture the undo snapshot NOW, before any hover preview
      // re-renders the collage. Previews overwrite the cover image, so a
      // snapshot taken at commit time (after previewing) would pair the OLD
      // font with the NEW font's previewed image — a torn state where undo
      // reverts the dropdown but leaves the cover showing the new font. This
      // mirrors the focus→capturePreEditSnapshot the native cover controls
      // (color, size, margins) use. Book fonts preview via applyStyles with
      // no serialized side effect, so they keep capturing at commit time.
      if (type === 'cover-simple' || type === 'cover-advanced') {
        clearPreEditSnapshot();
        capturePreEditSnapshot();
      }
      // Rebuild so the "Used in this booklist" section reflects the fonts
      // currently chosen in other fields (they may have changed since the
      // dropdown was last built).
      populateList();
      wrapper.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      openFontDropdowns.add(dropdownRef);

      // Anchor the keyboard cursor on the current font in the FULL list
      // (not its duplicate in the used section) so Enter without moving is
      // a no-op and the selection reads in alphabetical context.
      const items = Array.from(list.querySelectorAll('.custom-font-dropdown-option'));
      let idx = items.findIndex(li => li.dataset.value === committedValue && !li.classList.contains('is-used-font'));
      if (idx < 0) idx = items.findIndex(li => li.dataset.value === committedValue);
      highlightedIndex = idx >= 0 ? idx : 0;

      if (list.querySelector('.custom-font-dropdown-option.is-used-font')) {
        // Pin to the top so the used-fonts section is the first thing seen;
        // mark the highlight without scrolling away from it.
        updateHighlight(false);
        list.scrollTop = 0;
      } else {
        // No used section: keep the original behavior of revealing the
        // current font in context.
        updateHighlight(true);
      }
    }

    // Close dropdown
    function closeDropdown(revert = true) {
      if (!isOpen) return;
      isOpen = false;
      wrapper.classList.remove('open');
      trigger.setAttribute('aria-expanded', 'false');
      highlightedIndex = -1;
      openFontDropdowns.delete(dropdownRef);

      // Reset type-ahead so a reopened dropdown starts a fresh match.
      clearTimeout(typeAheadTimer);
      typeAheadBuffer = '';

      // Remove highlight from all options
      list.querySelectorAll('.custom-font-dropdown-option').forEach(li => {
        li.classList.remove('highlighted');
      });

      if (revert && select.value !== committedValue) {
        revertPreview();
      }
    }
    
    // Update visual highlight. scroll=false marks the highlight without
    // scrolling to it — used on open when the list is intentionally
    // pinned to the top to reveal the "Used in this booklist" section.
    function updateHighlight(scroll = true) {
      const items = list.querySelectorAll('.custom-font-dropdown-option');
      items.forEach((li, idx) => {
        li.classList.toggle('highlighted', idx === highlightedIndex);
      });

      // Scroll highlighted into view
      if (scroll && highlightedIndex >= 0 && items[highlightedIndex]) {
        items[highlightedIndex].scrollIntoView({ block: 'nearest' });
      }
    }

    // Type-ahead: jump the highlight to the font whose label starts with
    // what the user typed. Two native-select behaviors are mirrored:
    //   - Typing a prefix ("cor") highlights the first label matching it.
    //   - Re-pressing the same single letter cycles through all labels
    //     starting with that letter ("c" → Calibri → Caveat → Cinzel...).
    // Matching only considers options in the full alphabetical list (the
    // "Used in this booklist" duplicates at the top are skipped) so the
    // jump always lands in alphabetical context, same as the open anchor.
    function handleTypeAhead(char) {
      const candidates = Array.from(list.querySelectorAll('.custom-font-dropdown-option'))
        .filter(li => !li.classList.contains('is-used-font'));
      if (candidates.length === 0) return;

      clearTimeout(typeAheadTimer);
      typeAheadTimer = setTimeout(() => { typeAheadBuffer = ''; }, CONFIG.FONT_TYPEAHEAD_RESET_MS);

      const ch = char.toLowerCase();
      const isRepeatOfSingleChar = typeAheadBuffer.length > 0 &&
        typeAheadBuffer === typeAheadBuffer[0].repeat(typeAheadBuffer.length) &&
        ch === typeAheadBuffer[0];

      let match = null;
      if (isRepeatOfSingleChar) {
        // Cycle: next option after the current highlight starting with ch.
        const startsWith = candidates.filter(li => li.textContent.toLowerCase().startsWith(ch));
        if (startsWith.length > 0) {
          const pos = startsWith.findIndex(li => parseInt(li.dataset.index, 10) > highlightedIndex);
          match = startsWith[pos >= 0 ? pos : 0];
        }
        // Keep the buffer as-is conceptually (it stays "all same char");
        // appending preserves that invariant for the next press.
        typeAheadBuffer += ch;
      } else {
        typeAheadBuffer += ch;
        match = candidates.find(li => li.textContent.toLowerCase().startsWith(typeAheadBuffer)) || null;
      }

      if (match) {
        highlightedIndex = parseInt(match.dataset.index, 10);
        updateHighlight();
        triggerPreview(match.dataset.value);
      }
    }

    // Event handlers
    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) {
        closeDropdown(true);
      } else {
        openDropdown();
      }
    });
    
    trigger.addEventListener('keydown', (e) => {
      const items = list.querySelectorAll('.custom-font-dropdown-option');

      // Type-ahead: printable characters jump the list to the typed font.
      // Space only participates mid-phrase (e.g. "open s..."); with an
      // empty buffer it keeps its commit/open role in the switch below.
      if (isOpen && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey &&
          (e.key !== ' ' || typeAheadBuffer !== '')) {
        e.preventDefault();
        handleTypeAhead(e.key);
        return;
      }

      switch (e.key) {
        case 'Enter':
        case ' ':
          e.preventDefault();
          if (isOpen) {
            if (highlightedIndex >= 0 && items[highlightedIndex]) {
              const value = items[highlightedIndex].dataset.value;
              commitSelection(value);
              closeDropdown(false);
            }
          } else {
            openDropdown();
          }
          break;
          
        case 'Escape':
          if (isOpen) {
            e.preventDefault();
            closeDropdown(true);
            trigger.focus();
          }
          break;
          
        case 'ArrowDown':
          e.preventDefault();
          if (!isOpen) {
            openDropdown();
          } else {
            highlightedIndex = Math.min(highlightedIndex + 1, items.length - 1);
            updateHighlight();
            // Preview on keyboard nav
            if (items[highlightedIndex]) {
              triggerPreview(items[highlightedIndex].dataset.value);
            }
          }
          break;
          
        case 'ArrowUp':
          e.preventDefault();
          if (!isOpen) {
            openDropdown();
          } else {
            highlightedIndex = Math.max(highlightedIndex - 1, 0);
            updateHighlight();
            // Preview on keyboard nav
            if (items[highlightedIndex]) {
              triggerPreview(items[highlightedIndex].dataset.value);
            }
          }
          break;
          
        case 'Home':
          if (isOpen) {
            e.preventDefault();
            highlightedIndex = 0;
            updateHighlight();
            if (items[highlightedIndex]) {
              triggerPreview(items[highlightedIndex].dataset.value);
            }
          }
          break;
          
        case 'End':
          if (isOpen) {
            e.preventDefault();
            highlightedIndex = items.length - 1;
            updateHighlight();
            if (items[highlightedIndex]) {
              triggerPreview(items[highlightedIndex].dataset.value);
            }
          }
          break;
      }
    });
    
    // Mouse events on list items
    list.addEventListener('mouseenter', (e) => {
      const li = e.target.closest('.custom-font-dropdown-option');
      if (li) {
        highlightedIndex = parseInt(li.dataset.index, 10);
        updateHighlight();
        triggerPreview(li.dataset.value);
      }
    }, true);
    
    list.addEventListener('mouseleave', () => {
      // Revert to committed value when leaving the list
      if (isOpen) {
        revertPreview();
      }
    });
    
    list.addEventListener('click', (e) => {
      const li = e.target.closest('.custom-font-dropdown-option');
      if (li) {
        e.preventDefault();
        e.stopPropagation();
        commitSelection(li.dataset.value);
        closeDropdown(false);
        trigger.focus();
      }
    });
    
    // Close on scroll (prevents visual detachment)
    const scrollHandler = () => { if (isOpen) closeDropdown(true); };
    let scrollParent = wrapper.parentElement;
    while (scrollParent && scrollParent !== document.body) {
      if (scrollParent.scrollHeight > scrollParent.clientHeight) {
        scrollParent.addEventListener('scroll', scrollHandler, { passive: true });
      }
      scrollParent = scrollParent.parentElement;
    }
    
    // Initialize
    populateList();
    updateTrigger();
    
    // Insert into DOM
    wrapper.appendChild(trigger);
    wrapper.appendChild(list);
    select.parentNode.insertBefore(wrapper, select);
    
    // Store reference for external updates
    select._customDropdown = {
      wrapper,
      trigger,
      list,
      updateValue: (newValue) => {
        committedValue = newValue;
        select.value = newValue;
        populateList();
        updateTrigger();
      },
      refresh: () => {
        populateList();
        updateTrigger();
      }
    };
    
    return wrapper;
  }
  
  /**
   * Initializes custom font dropdowns for all font selects
   */
  function initializeCustomFontDropdowns() {
    // Cover Header - Simple mode
    const coverFontSelect = document.getElementById('cover-font-select');
    if (coverFontSelect) {
      createCustomFontDropdown(coverFontSelect, { type: 'cover-simple' });
    }
    
    // Cover Header - Advanced mode (Line 1, 2, 3)
    ['line-1-font', 'line-2-font', 'line-3-font'].forEach((id, index) => {
      const el = document.getElementById(id);
      if (el) {
        createCustomFontDropdown(el, { type: 'cover-advanced', lineIndex: index });
      }
    });
    
    // Book Block fonts (title, author, desc) - inside .export-controls, excluding QR
    document.querySelectorAll('.export-controls .form-group[data-style-group]:not([data-style-group="qr"]) .font-select').forEach(select => {
      createCustomFontDropdown(select, { type: 'book-block' });
    });
    
    // QR Text font
    const qrFontSelect = document.getElementById('qr-font-select');
    if (qrFontSelect) {
      createCustomFontDropdown(qrFontSelect, { type: 'book-block' });
    }
  }
  
  // ---------------------------------------------------------------------------
  // Undo/Redo Core API
  // ---------------------------------------------------------------------------

  /** Update the enabled/disabled state of undo/redo buttons */
  function updateUndoRedoButtons() {
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    // During the tour, undo()/redo() are no-ops (guarded on _tourActive),
    // so show the buttons as disabled instead of clickable-but-dead.
    // exitTourMode calls this again after clearing the flag. The same
    // while a PDF is being made (updateExportLocks).
    const locked = _tourActive || isExportingPdf;
    if (btnUndo) btnUndo.disabled = locked || _undoStack.length === 0;
    if (btnRedo) btnRedo.disabled = locked || _redoStack.length === 0;
  }

  /**
   * Capture a snapshot of the current state before a mutation.
   * @param {string} group - A label for coalescing (e.g. 'edit-text', 'add-book')
   */
  function pushUndo(group) {
    if (_isRestoring || _tourActive) return;

    const now = Date.now();
    const state = serializeState();
    const snapshot = _extractImages(state);

    // Coalesce: if same group within the coalescing window, replace top instead of pushing
    if (group && group === _lastUndoGroup && (now - _lastUndoTime) < UNDO_COALESCE_MS && _undoStack.length > 0) {
      // Don't replace — keep the original pre-mutation snapshot on top.
      // Still clear the redo stack: this is a new mutation, and a stale
      // redo entry surviving here would silently overwrite the new edit
      // when clicked. (Normally redo is already empty on this path —
      // undo()/redo() reset the coalesce state — but keep it explicit.)
      _lastUndoTime = now;
      if (_redoStack.length > 0) {
        _redoStack = [];
        updateUndoRedoButtons();
        _scheduleUndoImagePrune();
      }
      return;
    }

    _undoStack.push(JSON.stringify(snapshot));
    _lastUndoGroup = group;
    _lastUndoTime = now;

    // Clear redo stack on new action
    _redoStack = [];

    // Cap stack size
    if (_undoStack.length > UNDO_MAX) {
      _undoStack.shift();
    }

    updateUndoRedoButtons();
    _scheduleUndoImagePrune();
  }

  /**
   * Wire pre-change undo capture onto an element whose `change` event
   * fires AFTER the browser has already mutated the DOM state
   * (checkboxes, radios, selects).
   *
   * The tricky part: for `<input type="checkbox">`, the browser runs
   * "pre-click activation steps" that flip `.checked` BEFORE the
   * click event is dispatched to the element (HTML spec). So a
   * `click` listener on the input sees the ALREADY-TOGGLED state —
   * it's useless for pre-change capture. `mousedown`, by contrast,
   * fires strictly before any click activation and sees pre-toggle
   * state, so it's the right hook for direct mouse clicks on the
   * input itself.
   *
   * Label clicks are even trickier: when a user clicks a
   * `<label for="...">`, the mousedown event fires on the LABEL, not
   * on the associated input — mousedown does NOT forward through the
   * label. The label's click handler runs, its default action
   * dispatches a synthetic click on the input, the input's pre-click
   * activation steps toggle the checkbox, and finally the input's
   * click handlers run with `.checked` already flipped. So neither
   * `mousedown` nor `click` on the input catches a label click
   * pre-toggle. The ONLY reliable pre-toggle event is `mousedown` or
   * `click` on the LABEL itself (both fire before the label's
   * default action runs the synthetic click on the input).
   *
   * Keyboard interactions (space/enter/arrow keys on focused
   * element) fire `keydown` before the browser's default action,
   * and don't involve any click dispatch, so `keydown` is
   * straightforwardly pre-mutation.
   *
   * Events attached:
   *   - input element: `mousedown` (pre-toggle, direct clicks),
   *     filtered `keydown` (pre-mutation, keyboard). NOT `click`
   *     (post-toggle, wrong).
   *   - associated label(s): `mousedown` (pre-toggle, label clicks).
   *     Both `label[for="id"]` siblings and `element.closest('label')`
   *     wrappers are covered.
   *
   * pushUndo's coalescing handles rapid repeated interactions and
   * same-tick duplicate captures.
   */
  function bindPreChangeCapture(element, group) {
    if (!element) return;
    // Coalesce key specific to THIS control. pushUndo() merges
    // consecutive snapshots that share a group within UNDO_COALESCE_MS;
    // the intent is to fold rapid repeats of ONE control into a single
    // undo step. But many distinct controls were passing the same coarse
    // label (e.g. 'change-style' is shared by the title-bar position,
    // both stretch toggles, show-shelves, tilt offset, the advanced-mode
    // toggle — and commitPreEditSnapshot stamps the same label for every
    // font/size/color edit). So changing two unrelated settings within a
    // second coalesced them into one entry, and a single undo reverted
    // both. Appending the element identity keeps same-control repeats
    // merging while never matching a different control. Radio groups
    // share a `name`, so they intentionally still coalesce as one unit.
    const key = group + ':' + (element.name || element.id || '');
    const capture = () => {
      // A press on the format switch while an export locks it changes
      // nothing, so it must not cost a no-op undo step (and the redo stack).
      if (isExportingPdf && element.disabled) return;
      pushUndo(key);
    };

    // Direct interactions with the input itself.
    element.addEventListener('mousedown', capture);

    // Allow-list of keys that can actually mutate a checkbox, radio,
    // or select. Ctrl+Z/Cmd+Z and other non-mutating keys must skip
    // — otherwise they'd pollute the undo stack with no-op snapshots
    // right before undo() runs and race it into a no-op pop.
    const MUTATING_KEYS = new Set([
      ' ', 'Enter', 'Spacebar',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'PageUp', 'PageDown', 'Home', 'End',
    ]);
    element.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!MUTATING_KEYS.has(e.key)) return;
      capture();
    });

    // Associated labels: mousedown on either a sibling `<label for>`
    // or a wrapping `<label>` fires pre-toggle for label clicks,
    // which is the only reliable pre-mutation signal available when
    // the user clicks label text instead of the checkbox itself.
    const labels = new Set();
    if (element.id) {
      document.querySelectorAll(`label[for="${element.id}"]`).forEach((l) => labels.add(l));
    }
    const ancestorLabel = element.closest && element.closest('label');
    if (ancestorLabel) labels.add(ancestorLabel);
    labels.forEach((label) => {
      label.addEventListener('mousedown', capture);
    });
  }

  /**
   * Capture the current state as a pre-edit snapshot, to be committed later
   * when a style input actually changes. Used for inputs where the browser
   * updates the DOM value BEFORE the change/input event fires (color pickers,
   * selects, number inputs), which would otherwise cause pushUndo to capture
   * the post-change state and make Ctrl+Z meaningless for that input.
   *
   * Call on focus. Safe to call multiple times — only captures once per
   * focus session (until committed or cleared).
   */
  function capturePreEditSnapshot() {
    if (_isRestoring || _tourActive) return;
    if (_pendingPreEditSnapshot !== null) return; // Already captured this session
    const state = serializeState();
    _pendingPreEditSnapshot = JSON.stringify(_extractImages(state));
  }

  /**
   * Commit the pending pre-edit snapshot to the undo stack, if one exists.
   * Call on the input/change event. Only pushes once per focus session — once
   * committed, subsequent calls are no-ops until a new capturePreEditSnapshot.
   */
  function commitPreEditSnapshot(group) {
    if (_isRestoring || _tourActive) return;
    if (_pendingPreEditSnapshot === null) return;

    _undoStack.push(_pendingPreEditSnapshot);
    _lastUndoGroup = group;
    _lastUndoTime = Date.now();
    _redoStack = [];
    if (_undoStack.length > UNDO_MAX) {
      _undoStack.shift();
    }
    updateUndoRedoButtons();

    _pendingPreEditSnapshot = null;
    _scheduleUndoImagePrune();
  }

  /**
   * Discard any uncommitted pre-edit snapshot. Call on blur so stale snapshots
   * don't leak across unrelated interactions.
   */
  function clearPreEditSnapshot() {
    _pendingPreEditSnapshot = null;
  }

  /**
   * Restore a snapshot, handling async image resolution and side-effect guards.
   * @param {string} jsonString - JSON-stringified snapshot with image refs
   * @returns {Promise<void>}
   */
  function restoreSnapshot(jsonString) {
    _isRestoring = true;

    // Cancel pending async operations
    debouncedSave.cancel();
    debouncedCoverRegen.cancel();
    debouncedPreviewRegen.cancel();
    discardCollageInFlight();

    const state = JSON.parse(jsonString);
    return _restoreImages(state).then(resolved => {
      applyState(resolved, { silent: true });
    }).finally(() => {
      _isRestoring = false;
      // Single clean save of the restored state (isDirtyLocal cleared by
      // saveDraftLocal's async completion, not here — avoids premature flag)
      saveDraftLocal();
      hasUnsavedFile = true;
      updateSaveIndicator();
      updateUndoRedoButtons();
    });
  }

  /**
   * Semantic equality check for two serialized snapshots, ignoring
   * the `savedAt` timestamp that serializeState stamps on every call.
   * Without this, two snapshots taken milliseconds apart with
   * IDENTICAL logical state would compare unequal purely because
   * their savedAt strings differ, which defeats the undo/redo dedup
   * loop and was one of the causes of "undo flashes but doesn't do
   * anything" on toggles.
   */
  function _snapshotsEqual(a, b) {
    if (a === b) return true;
    // Strip the savedAt timestamp before comparing. serializeState
    // stamps a fresh `"savedAt":"..."` on every call, so two
    // snapshots with logically identical state can still differ
    // byte-for-byte. A simple regex replace avoids the overhead and
    // error-handling of JSON.parse — the snapshot format is
    // controlled internally so the field name is stable.
    const SAVED_AT_RE = /"savedAt":"[^"]*"/;
    return a.replace(SAVED_AT_RE, '') === b.replace(SAVED_AT_RE, '');
  }

  // True while the on-screen collage is still rendering to match the latest
  // setting (a debounced commit-path regen is queued, or a
  // generateCoverCollage() is mid-flight). Undo/redo use this to decide
  // whether they must let the render finish before reverting.
  function collageRegenPending() {
    return _collageRegenPromise !== null || debouncedCoverRegen.pending();
  }

  // Force a queued commit-path regen to run now and resolve once the collage
  // has caught up. Undo/redo call this when collageRegenPending() so the
  // cover on screen reflects the change being reverted — otherwise undoing a
  // setting whose async render is still pending looks like a no-op (the
  // change was never visible) and the NEXT undo appears to revert two steps
  // at once. The hover-preview debounce is intentionally NOT flushed here: a
  // preview is transient and uncommitted, and restoreSnapshot cancels it.
  function flushCollageRegen() {
    debouncedCoverRegen.flush();
    return _collageRegenPromise || Promise.resolve();
  }

  function undo() {
    if (_tourActive || isExportingPdf || _undoRedoBusy || _undoStack.length === 0) return;
    if (collageRegenPending()) {
      // Finish the pending render so this undo reverts a change the user can
      // actually see, then run the real undo. Guarded so overlapping presses
      // during the (usually brief) await can't double-pop the stack.
      _undoRedoBusy = true;
      flushCollageRegen().finally(() => {
        _undoRedoBusy = false;
        _undoNow();
      });
      return;
    }
    _undoNow();
  }

  function _undoNow() {
    if (_undoStack.length === 0 || _tourActive || isExportingPdf) return;

    // Compute current state once so we can skip no-op entries and
    // avoid calling serializeState multiple times.
    const currentState = serializeState();
    const currentSnapshot = _extractImages(currentState);
    const currentJson = JSON.stringify(currentSnapshot);

    // Skip any top-of-stack entries that equal the current state.
    // See _snapshotsEqual for why string equality alone isn't
    // enough — savedAt timestamps differ even when logical state
    // is identical.
    while (_undoStack.length > 0 && _snapshotsEqual(_undoStack[_undoStack.length - 1], currentJson)) {
      _undoStack.pop();
    }

    if (_undoStack.length === 0) {
      updateUndoRedoButtons();
      return;
    }

    // Reset coalesce state: a same-group action arriving within the
    // coalesce window AFTER an undo must push a fresh pre-mutation
    // snapshot, not coalesce into a stack whose top just changed.
    _lastUndoGroup = null;
    _lastUndoTime = 0;

    // Push current state onto redo stack, pop real undo entry, restore.
    _redoStack.push(currentJson);
    const snapshot = _undoStack.pop();
    restoreSnapshot(snapshot);
  }

  function redo() {
    if (_tourActive || isExportingPdf || _undoRedoBusy || _redoStack.length === 0) return;
    if (collageRegenPending()) {
      // Mirror undo(): let the pending collage render settle so this redo
      // reapplies a visible change, guarded against overlapping presses.
      _undoRedoBusy = true;
      flushCollageRegen().finally(() => {
        _undoRedoBusy = false;
        _redoNow();
      });
      return;
    }
    _redoNow();
  }

  function _redoNow() {
    if (_redoStack.length === 0 || _tourActive || isExportingPdf) return;

    // Same de-dup dance as undo() — skip any top-of-stack redo
    // entries that already match current, so redo doesn't flash.
    const currentState = serializeState();
    const currentSnapshot = _extractImages(currentState);
    const currentJson = JSON.stringify(currentSnapshot);

    while (_redoStack.length > 0 && _snapshotsEqual(_redoStack[_redoStack.length - 1], currentJson)) {
      _redoStack.pop();
    }

    if (_redoStack.length === 0) {
      updateUndoRedoButtons();
      return;
    }

    // Same coalesce-state reset as undo() — see comment there.
    _lastUndoGroup = null;
    _lastUndoTime = 0;

    _undoStack.push(currentJson);
    const snapshot = _redoStack.pop();
    restoreSnapshot(snapshot);
  }

  function clearUndoHistory() {
    _undoStack = [];
    _redoStack = [];
    _lastUndoGroup = null;
    _lastUndoTime = 0;
    _imageDataToId.clear();
    _imageCache.clear();
    _clearImageDB();
    updateUndoRedoButtons();
  }

  function initUndoRedoControls() {
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    if (btnUndo) btnUndo.addEventListener('click', undo);
    if (btnRedo) btnRedo.addEventListener('click', redo);

    // Keyboard shortcuts. Only skip our undo/redo when focus is in
    // a text-editable form field that has its own native undo history
    // (typing should use browser undo for character-by-character
    // granularity, not our snapshot-based undo). Checkboxes, radios,
    // color pickers, selects, and buttons do NOT have native undo, so
    // our handler needs to run for them — otherwise Ctrl+Z after
    // clicking e.g. "Stretch Book Covers" does nothing because the
    // checkbox is still focused and the old early-return stole the
    // keypress without routing it anywhere.
    const TEXT_INPUT_TYPES = new Set([
      'text', 'search', 'url', 'email', 'tel', 'password', 'number',
      'date', 'datetime-local', 'month', 'time', 'week'
    ]);
    document.addEventListener('keydown', (e) => {
      const el = document.activeElement;
      const tag = el?.tagName;
      const type = (el?.type || '').toLowerCase();
      const isTextField =
        tag === 'TEXTAREA' ||
        (tag === 'INPUT' && TEXT_INPUT_TYPES.has(type));
      if (isTextField) return;

      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'Z' && e.shiftKey) || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
    });

    updateUndoRedoButtons();
  }

  // ---------------------------------------------------------------------------
  // Tour Mode: save/restore full app state so the tour starts from blank
  // ---------------------------------------------------------------------------
  const TOUR_BACKUP_IDB_KEY = 'tour-backup';

  /**
   * Enter tour mode: snapshot current state + undo history to IndexedDB,
   * then reset the app to a blank slate.  Suppresses undo/autosave while active.
   * Returns a Promise<boolean> — false if backup failed or a PDF is being
   * generated (tour should not start).
   */
  async function enterTourMode() {
    if (_tourActive) return false;
    const blockedByExport = () => refuseDuringExport('Start the tour again when it finishes.');
    if (blockedByExport()) return false;
    if (refuseDuringDraftRun('Start the tour')) return false;

    // 1. Capture current state (full serialization, images inline)
    const snapshot = serializeState();

    // 2. Capture undo/redo stacks (already JSON strings with image refs)
    const backup = {
      state: snapshot,
      undoStack: _undoStack.slice(),
      redoStack: _redoStack.slice(),
      lastUndoGroup: _lastUndoGroup,
      lastUndoTime: _lastUndoTime,
    };

    // 3. Persist to IndexedDB so an accidental refresh can recover
    try {
      await _putImageIDB(TOUR_BACKUP_IDB_KEY, JSON.stringify(backup));
    } catch {
      showNotification('Could not back up your current work. Save as a .booklist file before starting the tour.', 'error');
      return false;
    }
    if (blockedByExport()) { // it started while the backup was being written
      _deleteImageIDB(TOUR_BACKUP_IDB_KEY);
      return false;
    }

    // 4. Activate tour guard (suppresses pushUndo + autosave)
    _tourActive = true;
    _isRestoring = true; // Also suppress side-effects during the blank reset
    dropFormatCoverRebuild(); // exitTourMode's applyState starts it again

    // 5. Reset to blank, in the format on screen: the tour runs in it. The
    // user's wrap settings and cover counts are in the backup and come back
    // in exitTourMode, with the format itself (it can be a tri-fold where
    // only the bifold can show).
    _descriptionWrap = BookUtils.readDescriptionWrap(null);
    _coverCounts = BookUtils.readCoverCounts(null);
    setFormatState(getFormat());
    updateFormatControlLock();
    initializeBooklist();

    // Reset UI controls to defaults
    if (elements.listNameInput) elements.listNameInput.value = '';
    if (elements.coverTitleInput) elements.coverTitleInput.value = '';
    if (elements.stretchCoversToggle) elements.stretchCoversToggle.checked = false;
    if (elements.stretchBlockCoversToggle) elements.stretchBlockCoversToggle.checked = false;
    if (elements.coverAdvancedToggle) {
      // Per-line styling is the shipped default (checkbox is `checked`
      // in index.html) — the tour's blank reset must match a fresh page.
      elements.coverAdvancedToggle.checked = true;
      toggleCoverMode(true);
    }
    setCollageCoverCount(getCollageCoverCount(), true);
    extraCollageCovers = [];

    // Reset collage layout to classic
    if (elements.collageLayoutSelector) {
      elements.collageLayoutSelector.querySelectorAll('.layout-option').forEach(opt => {
        opt.classList.toggle('selected', opt.dataset.layout === 'classic');
      });
    }
    if (elements.showShelvesToggle) elements.showShelvesToggle.checked = false;
    if (elements.titleBarPosition) elements.titleBarPosition.value = 'classic';
    if (elements.tiltDegree) elements.tiltDegree.value = -25;
    if (elements.tiltOffsetDirection) elements.tiltOffsetDirection.value = 'vertical';
    if (elements.tiltCoverSize) elements.tiltCoverSize.value = 100;
    _jigsawSeed = 1;
    if (elements.jigsawLinesToggle) elements.jigsawLinesToggle.checked = true;
    if (elements.honeycombBackdrop) elements.honeycombBackdrop.value = 'soft';
    if (elements.honeycombColorMatch) elements.honeycombColorMatch.checked = true;
    if (elements.honeycombColor) elements.honeycombColor.value = '#1a202c';
    if (elements.honeycombGradientToggle) elements.honeycombGradientToggle.checked = false;
    if (elements.honeycombColor2) elements.honeycombColor2.value = '#333333';
    if (elements.honeycombGradientDirection) elements.honeycombGradientDirection.value = 'to-bottom';
    if (elements.honeycombCoverSize) elements.honeycombCoverSize.value = 100;
    updateHoneycombColorControls();
    updateTiltedSettingsVisibility();

    // Clear front cover and branding images
    applyUploaderImage(elements.frontCoverUploader, null);
    _brandingLogos.bifold = null;
    _brandingLogos.trifold = null;
    _brandingLogos.trifoldRemoved = false;
    _brandingShowsFallback = false;
    renderBrandingLogo();

    // Reset QR — clear URL, restore the placeholder image, and drop
    // any custom QR override.
    if (elements.qrUrlInput) elements.qrUrlInput.value = '';
    if (elements.qrCodeCanvas) {
      // Empty-state default: the local grey "QR Code" placeholder PNG.
      elements.qrCodeCanvas.innerHTML = '<img alt="QR Code Placeholder" src="' + CONFIG.QR_PLACEHOLDER_IMG + '"/>';
      elements.qrCodeCanvas.removeAttribute('title');
    }
    _clearCustomQr();
    if (elements.qrCodeUploader) elements.qrCodeUploader.classList.remove('has-image', 'has-generated-qr');
    if (elements.qrCodeTextArea) {
      elements.qrCodeTextArea.innerText = '';
      updateQrEmptyState();
    }
    _currentQrText = '';

    // Disable undo/redo buttons
    updateUndoRedoButtons();

    // Reset the text/style controls to the HTML defaults snapshot
    // captured at init. Without this the tour would start with whatever
    // styles the user had set pre-tour, then visibly snap to the sample
    // styles at the your-booklist section's applyState(TOUR_SAMPLE_STATE)
    // call. The QR placeholder size shift was the most visible symptom.
    if (_initialStyleGroups) {
      applyStyleGroups(_initialStyleGroups);
      applyStyles();
    }

    _isRestoring = false;
    return true;
  }

  /**
   * Exit tour mode: restore the user's original state + undo history from the
   * IndexedDB backup.
   */
  async function exitTourMode() {
    if (!_tourActive) return;

    // Invalidate any in-flight collage generation and cancel debounced ops
    // so tour callbacks don't fire after state is restored
    discardCollageInFlight();
    debouncedSave.cancel();
    debouncedCoverRegen.cancel();

    _isRestoring = true;

    try {
      const raw = await _getImageIDB(TOUR_BACKUP_IDB_KEY);
      if (raw) {
        const backup = JSON.parse(raw);

        // Restore the user's state
        if (backup.state) {
          applyState(backup.state, { silent: true });
        }

        // Restore undo/redo stacks
        _undoStack = Array.isArray(backup.undoStack) ? backup.undoStack : [];
        _redoStack = Array.isArray(backup.redoStack) ? backup.redoStack : [];
        _lastUndoGroup = backup.lastUndoGroup || null;
        _lastUndoTime = backup.lastUndoTime || 0;
      }
    } catch { /* corrupted backup — user keeps blank state */ }

    // Clean up
    _deleteImageIDB(TOUR_BACKUP_IDB_KEY);
    _tourActive = false;
    _isRestoring = false;
    updateFormatControlLock();

    // Re-sync draft with restored state
    saveDraftLocal();
    updateUndoRedoButtons();
    updateSaveIndicator();
  }

  /**
   * Check if a tour backup exists in IndexedDB (called on startup for crash
   * recovery). If found, move the pre-tour state into the draft slot so
   * the normal restore path picks it up, then remove the tour backup.
   */
  async function recoverTourBackupIfPresent() {
    // Clean up legacy localStorage tour backup if present (from pre-IDB versions)
    try { localStorage.removeItem('booklist-tour-backup'); } catch { /* legacy key cleanup, best-effort */ }

    try {
      const raw = await _getImageIDB(TOUR_BACKUP_IDB_KEY);
      if (!raw) return false;
      const backup = JSON.parse(raw);
      if (backup.state) {
        // Write the pre-tour state directly into the draft IDB slot
        await _putImageIDB('draft', JSON.stringify(backup.state));
        try { localStorage.setItem('has-draft', 'true'); } catch { /* private browsing, best-effort */ }
      }
      _deleteImageIDB(TOUR_BACKUP_IDB_KEY);
      return true;
    } catch {
      _deleteImageIDB(TOUR_BACKUP_IDB_KEY);
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Zoom Controls
  // ---------------------------------------------------------------------------
  function applyZoom() {
    const target = elements.previewArea;
    if (!target) return;
    // Clear the inline zoom style at 100% so the browser treats the
    // element as unzoomed (avoids containing-block / layout quirks
    // from the CSS `zoom` property at value 1.0)
    if (currentZoom === 1.0) {
      target.style.zoom = '';
    } else {
      target.style.zoom = currentZoom;
    }
    const resetBtn = document.getElementById('btn-zoom-reset');
    if (resetBtn) resetBtn.textContent = Math.round(currentZoom * 100) + '%';
  }

  function computeFitToScreenZoom() {
    const container = document.querySelector('.main-content');
    if (!container || !elements.previewArea) return 1.0;
    const containerW = container.clientWidth;
    // Subtract toolbar height (list name row + hint) from available vertical space
    const toolbar = container.querySelector('.toolbar');
    const toolbarH = toolbar ? toolbar.offsetHeight : 0;
    const containerH = container.clientHeight - toolbarH;
    // Page is 11in wide; at 96 DPI that's 1056px, plus some padding
    const contentW = 11 * 96 + 40;
    const contentH = elements.previewArea.scrollHeight || (8.5 * 96 + 40);
    const fitW = containerW / contentW;
    const fitH = containerH / contentH;
    return Math.min(fitW, fitH) * 0.98;
  }

  function computeFitToWidthZoom() {
    const container = document.querySelector('.main-content');
    if (!container) return 1.0;
    const containerW = container.clientWidth;
    const contentW = 11 * 96 + 40;
    return (containerW / contentW) * 0.98;
  }

  function computeFitToHeightZoom() {
    const container = document.querySelector('.main-content');
    if (!container) return 1.0;
    // Fill the full visible height with ONE page. The List Name / hint
    // toolbar is a scrollable sibling (not pinned), so it must not shrink
    // the target — it simply scrolls above page 1. clientHeight is the
    // visible window height; leave a small gap top and bottom.
    const availH = container.clientHeight - 2 * FIT_HEIGHT_GAP_PX;
    const pageH = 8.5 * 96; // one page at 96 DPI (1056x816 landscape)
    return availH / pageH;
  }

  // The .page element currently occupying the most of the preview
  // viewport — i.e. the one the user is looking at. Used to re-anchor
  // after a Fit-to-Height rescale.
  function getMostVisiblePage() {
    const container = document.querySelector('.main-content');
    if (!container) return null;
    const pages = document.querySelectorAll('#preview-area .page');
    if (!pages.length) return null;
    const cRect = container.getBoundingClientRect();
    let best = null;
    let bestOverlap = -Infinity;
    pages.forEach(page => {
      const r = page.getBoundingClientRect();
      const overlap = Math.min(r.bottom, cRect.bottom) - Math.max(r.top, cRect.top);
      if (overlap > bestOverlap) { bestOverlap = overlap; best = page; }
    });
    return best;
  }

  // Scroll the container so the given page's top sits FIT_HEIGHT_GAP_PX
  // below the viewport top. Call AFTER applyZoom so the measured rects
  // reflect the new scale. smooth=true animates the scroll (used by
  // arrow-key page navigation; Fit-to-Height uses an instant jump).
  function anchorPageToTop(page, smooth) {
    const container = document.querySelector('.main-content');
    if (!container || !page) return;
    const delta = page.getBoundingClientRect().top - container.getBoundingClientRect().top;
    const top = container.scrollTop + delta - FIT_HEIGHT_GAP_PX;
    container.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  }

  // Move between the stacked preview pages. dir: +1 next, -1 previous.
  // Steps relative to whatever page is currently most in view and
  // anchors the target's top (smooth scroll), mirroring Fit-to-Height.
  function navigatePreviewPage(dir) {
    const pages = Array.from(document.querySelectorAll('#preview-area .page'));
    if (!pages.length) return;
    let idx = pages.indexOf(getMostVisiblePage());
    if (idx < 0) idx = 0;
    const target = Math.max(0, Math.min(pages.length - 1, idx + dir));
    anchorPageToTop(pages[target], true);
  }

  function initZoomControls() {
    const btnIn = document.getElementById('btn-zoom-in');
    const btnOut = document.getElementById('btn-zoom-out');
    const btnReset = document.getElementById('btn-zoom-reset');
    const btnFit = document.getElementById('btn-zoom-fit');

    if (btnIn) btnIn.addEventListener('click', function() {
      currentZoom = Math.min(ZOOM_MAX, currentZoom + ZOOM_STEP);
      applyZoom();
    });
    if (btnOut) btnOut.addEventListener('click', function() {
      currentZoom = Math.max(ZOOM_MIN, currentZoom - ZOOM_STEP);
      applyZoom();
    });
    if (btnReset) btnReset.addEventListener('click', function() {
      currentZoom = 1.0;
      applyZoom();
      // Reset scroll position
      const container = document.querySelector('.main-content');
      if (container) { container.scrollTop = 0; container.scrollLeft = 0; }
    });
    if (btnFit) btnFit.addEventListener('click', function() {
      currentZoom = computeFitToScreenZoom();
      currentZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, currentZoom));
      applyZoom();
      const container = document.querySelector('.main-content');
      if (container) { container.scrollTop = 0; container.scrollLeft = 0; }
    });
    const btnFitW = document.getElementById('btn-zoom-fit-width');
    if (btnFitW) btnFitW.addEventListener('click', function() {
      currentZoom = computeFitToWidthZoom();
      currentZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, currentZoom));
      applyZoom();
      const container = document.querySelector('.main-content');
      if (container) { container.scrollLeft = 0; }
    });
    const btnFitH = document.getElementById('btn-zoom-fit-height');
    if (btnFitH) btnFitH.addEventListener('click', function() {
      // Capture the page in view BEFORE rescaling so we can re-anchor to
      // the same one (fits whichever page the user is looking at).
      const targetPage = getMostVisiblePage();
      currentZoom = computeFitToHeightZoom();
      currentZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, currentZoom));
      applyZoom();
      anchorPageToTop(targetPage);
    });

    // Ctrl+scroll wheel zoom
    const scrollContainer = document.querySelector('.main-content');
    if (scrollContainer) {
      scrollContainer.addEventListener('wheel', function(e) {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        currentZoom = e.deltaY < 0
          ? Math.min(ZOOM_MAX, currentZoom + ZOOM_STEP)
          : Math.max(ZOOM_MIN, currentZoom - ZOOM_STEP);
        applyZoom();
      }, { passive: false });
    }

    // Expander for the floating zoom/undo panel. The toggle only exists
    // where CSS has reflowed the panel into a horizontal bar (<= 1100px);
    // wider windows get the full-height box form with no toggle at all.
    //
    // The panel ships with .collapsed in index.html so phones never
    // flash it open before this runs, so clear that class above the
    // ceiling — up there the rows must show, since there is no button
    // to bring them back. Narrow windows and phones stay tucked until
    // the user asks. Deliberately NOT re-evaluated on resize: once the
    // user has expressed a preference by clicking, yanking the panel
    // open or shut under them would be worse than leaving it put.
    const zoomToggle = document.getElementById('zoom-controls-toggle');
    const zoomPanel = document.getElementById('zoom-controls');
    if (zoomToggle && zoomPanel) {
      const setZoomPanelCollapsed = function(collapsed) {
        zoomPanel.classList.toggle('collapsed', collapsed);
        zoomToggle.setAttribute('aria-expanded', String(!collapsed));
        zoomToggle.setAttribute(
          'aria-label',
          collapsed ? 'Show zoom and undo controls' : 'Hide zoom and undo controls'
        );
      };
      if (window.innerWidth > CONFIG.ZOOM_PANEL_REFLOW_MAX_PX) {
        setZoomPanelCollapsed(false);
      }
      zoomToggle.addEventListener('click', function() {
        setZoomPanelCollapsed(!zoomPanel.classList.contains('collapsed'));
      });
    }

    // Clicking a zoom control should "enter" the preview region so the
    // arrow-key page navigation below works afterward. Some browsers
    // (Safari) don't focus a <button> on click, so focus the
    // tabindex="-1" .main-content explicitly. preventScroll so focusing
    // the scroll container itself doesn't nudge the view.
    if (zoomPanel && scrollContainer) {
      zoomPanel.addEventListener('mousedown', function() {
        scrollContainer.focus({ preventScroll: true });
      });
    }

    // Arrow / Page keys navigate between the stacked preview pages — but
    // ONLY when the user is "in" the preview region: they clicked the
    // preview or a zoom control (both live inside .main-content). Layered
    // guards keep arrows working everywhere else:
    //   - e.defaultPrevented: another handler already consumed the key
    //     (e.g. a focused drag-handle reordering a book).
    //   - modifier keys: leave zoom (Ctrl+wheel) / undo (Ctrl+Z) alone.
    //   - _tourActive: the guided tour drives steps with arrows.
    //   - focus must be inside .main-content AND not a text field, so
    //     typing in the List Name input or a contenteditable book / QR
    //     field keeps native cursor movement.
    document.addEventListener('keydown', function(e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || _tourActive) return;
      let dir;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') dir = 1;
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') dir = -1;
      else return;
      const mc = document.querySelector('.main-content');
      const el = document.activeElement;
      if (!mc || !el || !mc.contains(el)) return;
      const tag = el.tagName;
      if (el.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      navigatePreviewPage(dir);
    });
  }

  // Single source of truth for "phone-sized layout" — matches the
  // stacked-layout breakpoint in styles.css. Gates the auto-fit zoom
  // and the tap-to-edit book sheet.
  function isMobileLayout() {
    return !!(window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
  }

  // ---------------------------------------------------------------------------
  // Phone chrome: Edit / Preview views and the header's More menu
  //
  // At max-width 768px the desktop's side-by-side sidebar and preview
  // become two full-height views, switched by #mobile-view-switch. The
  // choice lives on body[data-mobile-view] and the CSS in the 768px block
  // does the showing and hiding; neither view is ever display: none (see
  // the comment there), so this only has to track the choice and keep the
  // covered view inert. Above 768px nothing here has any visible effect.
  // ---------------------------------------------------------------------------

  // Set once the user picks a view themselves, so the post-restore
  // default below never overrides a choice already made.
  let _mobileViewChosenByUser = false;

  function setMobileView(view) {
    if (view !== 'edit' && view !== 'preview') return;
    document.body.dataset.mobileView = view;
    document.querySelectorAll('.mobile-view-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.view === view));
    });
    applyMobileViewInert();
  }

  // The covered view stays laid out, so without inert its controls would
  // still be reachable by Tab and read by screen readers.
  function applyMobileViewInert() {
    const sidebar = document.querySelector('.sidebar');
    const main = document.querySelector('.main-content');
    const mobile = isMobileLayout();
    const view = document.body.dataset.mobileView;
    if (sidebar) sidebar.inert = mobile && view !== 'edit';
    if (main) main.inert = mobile && view !== 'preview';
  }

  /** Book entry fields are typed into in place on desktop and are not
   *  editable at all on phones, where a tap opens the edit sheet (see
   *  createListItemDetails). Re-applied when the width crosses 768px so a
   *  rotation or resize needs no re-render. */
  function syncEntryEditability() {
    const editable = String(!isMobileLayout());
    document.querySelectorAll('.list-item-details .editable-field').forEach((field) => {
      field.contentEditable = editable;
    });
  }

  // One-time nudge: the first time the Preview view opens at phone width
  // with a title in it, the first entry glows twice, pointing at what the
  // toolbar hint ("Tap a title to edit...") means. Remembered per browser;
  // storage failures (private mode) just mean it can play again. Skipped
  // under reduced motion, where the hint alone does the job, and during
  // the tour, which shows the sheet itself.
  const EDIT_HINT_SEEN_KEY = 'booklister.editHintSeen';
  function pulseFirstEntryOnce() {
    if (_tourActive || !isMobileLayout()) return;
    if (document.body.dataset.mobileView !== 'preview') return;
    try { if (localStorage.getItem(EDIT_HINT_SEEN_KEY) === 'true') return; } catch { /* storage blocked */ }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const book = getFormatBooks().find(b => !b.isBlank);
    if (!book) return;
    const item = Array.from(document.querySelectorAll('#preview-area .list-item'))
      .find(el => el.dataset.id === book.key);
    const target = item && item.querySelector('.list-item-details');
    if (!target) return;
    try { localStorage.setItem(EDIT_HINT_SEEN_KEY, 'true'); } catch { /* storage blocked */ }
    target.scrollIntoView({ block: 'nearest' });
    target.classList.add('edit-hint-pulse');
    target.addEventListener('animationend', () => target.classList.remove('edit-hint-pulse'), { once: true });
  }

  /** For the tour: show whichever view contains `el` (phones only). */
  function showMobileViewFor(el) {
    if (!el || !isMobileLayout()) return;
    const sidebar = document.querySelector('.sidebar');
    setMobileView(sidebar && sidebar.contains(el) ? 'edit' : 'preview');
  }

  /** Title count on the Preview button, so an add made from the Edit view
   *  visibly lands somewhere. Called from renderBooklist. */
  function updateMobileViewCount() {
    const badge = document.getElementById('mobile-view-count');
    const btn = document.querySelector('.mobile-view-btn[data-view="preview"]');
    if (!badge || !btn) return;
    const count = getFormatBooks().filter(b => !b.isBlank).length;
    badge.textContent = String(count);
    badge.hidden = count === 0;
    const hint = document.getElementById('toolbar-hint-phone');
    if (hint) {
      hint.textContent = count
        ? 'Tap a title to edit, star, move, or delete it.'
        : 'Find titles in the Edit view\u2019s Search tab.';
    }
    btn.setAttribute('aria-label', count
      ? `Preview (${count} title${count === 1 ? '' : 's'})`
      : 'Preview');
  }

  // Header controls the phone header hides, in menu order. Each menu item
  // is a proxy that clicks the real control, so no handler is duplicated,
  // and one that is absent or [hidden] (sign-out and the admin link only
  // exist on branded instances) is left out.
  const MOBILE_MENU_CONTROLS = [
    // No Folio toggle: phones never show the floating cat (initToggle in
    // folio.js), so a Show Folio item would do nothing visible.
    { id: 'tour-button', icon: 'fa-circle-question', label: () => 'Guided tour' },
    { id: 'save-list-button', icon: 'fa-download', label: () => 'Save list' },
    { id: 'load-list-button', icon: 'fa-upload', label: () => 'Load saved list' },
    { id: 'reset-blank-button', icon: 'fa-rotate-right', label: () => 'Reset…' },
    { id: 'library-admin-link', icon: 'fa-user-gear', label: (el) => el.textContent.trim() || 'Admin' },
    { id: 'auth-signout-button', icon: 'fa-right-from-bracket', label: () => 'Sign out' },
  ];

  /**
   * A menu item is disabled exactly while the control it clicks is (Load,
   * Reset and the tour during a PDF export), also when that changes with
   * the menu open.
   */
  function syncMobileMenuLocks() {
    document.querySelectorAll('#mobile-more-menu [data-control]').forEach(item => {
      item.disabled = !!document.getElementById(item.dataset.control)?.disabled;
    });
  }

  function buildMobileMoreMenu(menu, close) {
    menu.textContent = '';
    MOBILE_MENU_CONTROLS.forEach(({ id, icon, label }) => {
      const target = document.getElementById(id);
      if (!target || target.hidden) return;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'mobile-more-item';
      item.dataset.control = id;
      item.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i>`;
      item.append(document.createTextNode(label(target)));
      item.addEventListener('click', () => {
        close(false);
        target.click();
      });
      menu.appendChild(item);
    });
    syncMobileMenuLocks();
    // The tool page's footer is hidden on phones; its links live here.
    const links = document.querySelectorAll('.site-footer-nav a');
    if (links.length) {
      const divider = document.createElement('div');
      divider.className = 'mobile-more-divider';
      menu.appendChild(divider);
      links.forEach((a) => {
        const link = a.cloneNode(true);
        link.className = 'mobile-more-item';
        menu.appendChild(link);
      });
    }
  }

  function initMobileChrome() {
    document.querySelectorAll('.mobile-view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        _mobileViewChosenByUser = true;
        setMobileView(btn.dataset.view);
        pulseFirstEntryOnce();
      });
    });
    if (window.matchMedia) {
      window.matchMedia('(max-width: 768px)').addEventListener('change', () => {
        applyMobileViewInert();
        syncEntryEditability();
      });
    }
    applyMobileViewInert();

    // The tool is a fixed-viewport app: the document itself should never
    // be scrolled, because every surface scrolls inside its own container.
    // Mobile browsers can still leave it offset (the address bar sliding
    // in and out, the keyboard pushing a focused field into view), and then
    // nothing the user can touch scrolls it back: the header sits above the
    // screen and a bare strip shows below the page. Undo any such offset.
    // Phones only; content pages don't load app.js at all.
    // Stands down while a text field has focus: iOS scrolls the document on
    // purpose then, to keep the field above the keyboard, and undoing that
    // would hide what the user is typing. The focusout pass cleans up after.
    const isEditingText = () => {
      const el = document.activeElement;
      return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    };
    const resetDocumentScroll = () => {
      if (!isMobileLayout() || isEditingText()) return;
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
    };
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', resetDocumentScroll);
    }
    window.addEventListener('scroll', resetDocumentScroll, { passive: true });
    document.addEventListener('focusout', () => setTimeout(resetDocumentScroll, 100));

    const moreBtn = document.getElementById('mobile-more-button');
    const menu = document.getElementById('mobile-more-menu');
    if (!moreBtn || !menu) return;
    const close = (returnFocus) => {
      if (menu.hidden) return;
      menu.hidden = true;
      moreBtn.setAttribute('aria-expanded', 'false');
      if (returnFocus) moreBtn.focus();
    };
    moreBtn.addEventListener('click', () => {
      if (!menu.hidden) { close(false); return; }
      // Rebuilt on every open so labels (Show/Hide Folio) and branded-only
      // items reflect the current state.
      buildMobileMoreMenu(menu, close);
      menu.hidden = false;
      moreBtn.setAttribute('aria-expanded', 'true');
      const first = menu.querySelector('.mobile-more-item:not(:disabled)');
      if (first) first.focus();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) close(true);
    });
    document.addEventListener('pointerdown', (e) => {
      if (!menu.hidden && !menu.contains(e.target) && !moreBtn.contains(e.target)) close(false);
    });
    window.addEventListener('resize', () => { if (!isMobileLayout()) close(false); });
  }

  // On phone-sized layouts the 11in-wide preview would load at 100%
  // zoom showing only its top-left corner, so fit it to the screen
  // width once at startup. Re-fits on viewport changes (orientation
  // flips, mobile browser chrome collapsing) only while the zoom is
  // still exactly the value the auto-fit chose — once the user zooms
  // manually (including the tour's resetZoom), their choice wins until
  // reload. View-only: never touches state, and exportPdf already
  // forces zoom to 1 for the html2canvas capture regardless.
  function initMobileAutoFit() {
    if (!isMobileLayout()) return;
    fitToWidth();
    let autoZoom = currentZoom;
    let resizeTimer = null;
    window.addEventListener('resize', function() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function() {
        if (!isMobileLayout()) return;
        if (Math.abs(currentZoom - autoZoom) > 0.001) return;
        fitToWidth();
        autoZoom = currentZoom;
      }, 150);
    });
  }

  // ---------------------------------------------------------------------------
  // Public API / Initialization
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // Per-library config application (branded library instances only).
  //
  // Listens for the 'library-config-ready' custom event dispatched by
  // assets/js/library-config.js. On the public tool the event fires with a
  // null config and nothing happens. On branded instances we apply the
  // fields from LIBRARY_CONFIG to the running tool. Font overrides are
  // skipped if the user has already changed the relevant font-select away
  // from its HTML data-default value.
  //
  // The event can fire before OR after init() depending on how fast the
  // Firestore read resolves, so we listen at IIFE top level (which runs
  // when app.js loads, before DOMContentLoaded) and stash a pending config
  // if DOM element refs haven't been cached yet.
  // ---------------------------------------------------------------------------
  let _pendingLibraryConfig = null;
  let _libraryConfigApplied = false;

  function applyLibraryConfig(config) {
    if (!config || _libraryConfigApplied) return;
    _libraryConfigApplied = true;

    // Signal to CSS that a library config is in play. Used to scale up
    // the .header-credit "for <library>" byline to match the logo size.
    document.body.classList.add('has-library-config');

    // Per-library CSS hook. Adds a `library-<id>` class to the body so
    // stylesheets can target a specific library instance for customization
    // (e.g., hide the site footer for one library that doesn't want it).
    // Library IDs are alphanumeric + hyphen from the hostname subdomain,
    // so they're safe to interpolate into a class name.
    if (window.LIBRARY_ID) {
      document.body.classList.add('library-' + window.LIBRARY_ID);
    }

    // Libraries own their displayName and their logos
    // (brandingImagePath, and brandingImagePathTrifold where
    // library-config.js found a tri-fold logo beside it). Fonts, layout, and extended mode are per-USER
    // preferences that start from the Booklister defaults — not
    // per-library — so we don't touch them here.

    // Document title + header credit byline.
    if (config.displayName) {
      document.title = 'Booklister \u00B7 ' + config.displayName;
      const credit = document.querySelector('.header-credit');
      if (credit) credit.textContent = 'for ' + config.displayName;
    }

    // Default branding image — only if the user hasn't uploaded one.
    // The body class is added unconditionally (even if the user already
    // has their own image) so that the "Use Default" button becomes
    // available as a fallback when the user clears their branding,
    // letting them restore the library default.
    if (config.brandingImagePath && elements.brandingUploader) {
      document.body.classList.add('has-library-branding');
      // The bifold's logo (a tri-fold with none shows it as its fallback).
      captureShownBranding();
      if (!_brandingLogos.bifold) setBrandingLogo('bifold', config.brandingImagePath);
    }
    // The tri-fold's own library logo (SPEC.md section 6), applied the
    // same way: only where the tri-fold has none. One that was deleted
    // stays deleted; Use Default brings it back.
    if (config.brandingImagePathTrifold && elements.brandingUploader) {
      captureShownBranding();
      // Not beside a bifold logo of the user's own: a draft with one and
      // no tri-fold logo shows the user's in both formats, whether it is
      // restored after the config, before it, or loaded as a file
      // (BookUtils.pickLoadedTrifoldLogo).
      const usersOwn = _brandingLogos.bifold
        && !BookUtils.isLibraryLogo(_brandingLogos.bifold, config.brandingImagePath);
      if (!_brandingLogos.trifold && !_brandingLogos.trifoldRemoved && !usersOwn) setBrandingLogo('trifold', config.brandingImagePathTrifold);
    }

    // Auto-draft description toggle — only meaningful on branded
    // instances (where the description backend is actually wired up).
    // When the library has disabled the autodrafter entirely, keep
    // the row hidden so staff don't see a toggle that does nothing.
    if (elements.autoDescriptionToggleRow && elements.autoDescriptionToggle) {
      const hint = document.getElementById('auto-description-hint');
      if (!isDrafterAvailable() || config.requireSourceText) {
        elements.autoDescriptionToggleRow.hidden = true;
        if (hint) hint.style.display = 'none';
      } else {
        elements.autoDescriptionToggleRow.hidden = false;
        elements.autoDescriptionToggle.checked = getAutoDescriptionPreference();
        if (hint) hint.style.display = '';
      }
    }

    // Role-aware Admin link. Only library admins (users whose memberships
    // doc has role: 'admin') see this — regular staff and public-branded
    // visitors don't. The link opens the admin console in a new tab so
    // they can manage their library's staff roster without losing their
    // current booklist draft. library-config.js sets window.LIBRARY_USER_ROLE
    // after reading the signed-in user's own memberships doc.
    if (window.LIBRARY_USER_ROLE === 'admin') {
      const headerActions = document.querySelector('.header-actions');
      const signOutBtn = document.getElementById('auth-signout-button');
      if (headerActions && !document.getElementById('library-admin-link')) {
        const adminLink = document.createElement('a');
        adminLink.id = 'library-admin-link';
        adminLink.href = 'https://admin.booklister.org/';
        adminLink.target = '_blank';
        adminLink.rel = 'noopener';
        adminLink.title = 'Open the admin console';
        adminLink.setAttribute('aria-label', 'Open the admin console in a new tab');
        adminLink.innerHTML =
          '<i class="fa-solid fa-user-shield" aria-hidden="true"></i> Admin';
        if (signOutBtn) {
          headerActions.insertBefore(adminLink, signOutBtn);
        } else {
          headerActions.appendChild(adminLink);
        }
      }
    }

    // Re-render the book list so magic buttons appear now that the
    // drafter availability is known (books rendered before the config
    // arrived won't have them).
    renderBooklist();

    // Reveal the tool. An inline script in index.html added this class
    // synchronously at page load to hide everything until a valid config
    // was available, preventing a flash of the unbranded tool on gated
    // subdomains. Removing it now (at the end of applyLibraryConfig)
    // means the body becomes visible with the branded state already in
    // place.
    document.documentElement.classList.remove('awaiting-library-config');
  }

  function _onLibraryConfigReady(evt) {
    const config = (evt && evt.detail && evt.detail.config) || window.LIBRARY_CONFIG || null;
    if (!config) return;
    // If init() hasn't cached the element refs yet, stash; init() applies.
    if (!elements.coverFontSelect) {
      _pendingLibraryConfig = config;
    } else {
      applyLibraryConfig(config);
    }
  }
  window.addEventListener('library-config-ready', _onLibraryConfigReady);

  // Drain notifications that were queued while the tool wasn't yet
  // visible (because .awaiting-library-config was set, or because the
  // gated-library auth modal was up). Two triggers cover both flows:
  //
  //   * 'auth-modal-hidden' — auth.js dispatches this when the login
  //     modal transitions from visible to hidden (successful sign-in
  //     on a gated instance).
  //   * 'library-config-ready' — fires when library config is applied
  //     and applyLibraryConfig clears the .awaiting-library-config
  //     class. Covers the case where a branded instance loads with a
  //     persisted session and the modal never opens at all.
  //
  // The drain is deferred via setTimeout(0) so it runs after any
  // synchronous listeners for the same event finish their work (e.g.
  // applyLibraryConfig clearing the class, auth.js hiding the modal).
  // That way the showNotification gate at the start of the drained
  // call sees the post-ready state and lets the toast through instead
  // of re-queueing.
  function _drainDeferredNotifications() {
    if (_deferredNotifications.length === 0) return;
    let delay = 250;
    while (_deferredNotifications.length > 0) {
      const args = _deferredNotifications.shift();
      setTimeout(() => showNotification(args.message, args.type, args.autoHide, args.duration), delay);
      // Space the next toast by how long THIS one stays on screen, so an
      // earlier (longer) error toast isn't overwritten before it's read.
      // A non-auto-hiding toast still gets a sensible gap.
      const onScreen = (typeof args.duration === 'number' && args.duration > 0)
        ? args.duration
        : (args.type === 'success'
          ? CONFIG.NOTIFICATION_DURATION_SUCCESS_MS
          : CONFIG.NOTIFICATION_DURATION_MS);
      delay += onScreen + 300;
    }
  }
  window.addEventListener('auth-modal-hidden', () => setTimeout(_drainDeferredNotifications, 0));
  window.addEventListener('library-config-ready', () => setTimeout(_drainDeferredNotifications, 0));

  // Belt-and-suspenders: if library-config.js has already run and set the
  // global before we got here (possible under future script-order changes,
  // e.g. if app.js ever becomes a module itself), stash it so init() still
  // applies it. The 'library-config-ready' listener above handles the
  // normal case where the event fires after we've attached.
  if (window.LIBRARY_CONFIG && !_pendingLibraryConfig) {
    _pendingLibraryConfig = window.LIBRARY_CONFIG;
  }

  function init() {
    cacheElements();
    populateFontSelects();
    bindEvents();
    bindExtraCoversEvents();
    bindQuickAddEvents();
    bindBookEditSheetEvents();
    setupQrPlaceholder();
    initializeBooklist();
    applyStyles();
    // Snapshot the HTML default style-group values now, before any draft
    // restore can mutate the controls. enterTourMode restores from this
    // so the tour starts at a consistent visual baseline regardless of
    // the user's pre-tour customizations.
    _initialStyleGroups = captureStyleGroups();
    initializeSortable();
    initializeCustomFontDropdowns();
    renderExtraCoversGrid();
    
    // Initialize zoom and undo/redo controls
    initZoomControls();
    initUndoRedoControls();
    initMobileAutoFit();
    initMobileChrome();
    initFormatControl();
    initDescriptionWrapControl();
    initFitWarning();

    // Sync the style panels to the checkbox's shipped default (checked:
    // per-line styling); also syncs the per-line group labels with the
    // (empty or draft-restored) textarea. Read the DOM rather than
    // hardcoding so index.html stays the single source of the default.
    toggleCoverMode(!!elements.coverAdvancedToggle?.checked);

    // Set initial tilted settings visibility
    updateTiltedSettingsVisibility();

    // Looks strip + gallery modal (cover style presets)
    initBylinePrefixSelect();
    initLooks();

    // Color palette popovers on the primary color pickers
    setupColorPopovers();

    // Easter egg: Ctrl+Alt+D (or Ctrl+Option+D on Mac) opens the
    // drafter settings modal for runtime config tweaking.
    //
    // Matches the physical D key (ev.code) as well as the letter. Alt is
    // a character modifier on many layouts, so ev.key alone missed:
    // Windows treats Ctrl+Alt as AltGr, and US-International's AltGr+D
    // types "ð"; Mac's Option+D types "∂". The ev.key check stays for
    // layouts whose D sits elsewhere (Dvorak). Cmd+Option+D is also
    // accepted but macOS usually takes it first (it toggles the Dock).
    document.addEventListener('keydown', function(ev) {
      const isD = ev.code === 'KeyD' || ev.key === 'd' || ev.key === 'D';
      if ((ev.ctrlKey || ev.metaKey) && ev.altKey && isD) {
        ev.preventDefault();
        if (isDrafterAvailable()) showDrafterSettingsModal();
      }
    });

    // Apply any library config that arrived before init() ran. On the
    // public tool this is a no-op; on branded instances the listener
    // either stashed the config here (if it arrived early) or has already
    // applied it directly (if it arrived after init() started).
    if (_pendingLibraryConfig) {
      applyLibraryConfig(_pendingLibraryConfig);
      _pendingLibraryConfig = null;
      // applyLibraryConfig cleared .awaiting-library-config. If
      // 'library-config-ready' fired before init() ran, its drain
      // listener saw the class still set and re-queued anything pending
      // with no later re-drain. Flush here now that the tool is visible.
      _drainDeferredNotifications();
    }

    // Recover tour backup (if page was refreshed mid-tour), then restore draft.
    // Both are async (IndexedDB), chained to ensure correct ordering.
    // Autosave stays suppressed (_initialRestorePending) until this chain
    // settles so the blank init render can't clobber the saved draft.
    recoverTourBackupIfPresent()
      .then(() => restoreDraftLocalIfPresent())
      .finally(() => {
        _initialRestorePending = false;
        // Clear out stored images the draft no longer uses. After the
        // restore, so the draft as stored is the one being kept.
        _cleanImageStore();
        // Phones open on Edit (search is where a list begins) unless a
        // restored draft already has titles to look at. A view the user
        // picked while the restore was running wins.
        if (!_mobileViewChosenByUser && getFormatBooks().some(b => !b.isBlank)) {
          setMobileView('preview');
          pulseFirstEntryOnce();
        }
      });

    // Folio: context provider. Gives folio.js read-only access to live
    // booklist facts (for context-aware quips) without the IIFE layers
    // sharing any state — folio.js pulls through this one function and
    // never reaches into app internals.
    if (window.folio && window.folio.setContextProvider) {
      window.folio.setContextProvider(() => ({
        bookCount: getFormatBooks().filter(b => !b.isBlank).length,
        maxBooks: MAX_BOOKS,
        starredCovers: BookUtils.countTotalCovers(
          getFormatBooks(), extraCollageCovers, getCollageCoverCount()
        ),
        requiredCovers: BookUtils.getRequiredCovers(getCollageCoverCount()),
        listName: (elements.listNameInput?.value || '').trim(),
      }));
    }

    // Folio: greet based on whether a draft exists (has-draft flag is
    // sync). Only when Folio is actually shown (same localStorage
    // convention as folio.js's initToggle) — he's opt-in and hidden by
    // default, and an invisible greeting would burn the moment: a user
    // who toggles him on seconds later should get the toggled-on
    // greeting from folio.js, not catch the tail of this one.
    let folioShown = false;
    try { folioShown = localStorage.getItem('folio-hidden') === 'false'; } catch { /* private browsing */ }
    // Phones never show the floating cat (folio.js initToggle), so no
    // invisible greeting there either.
    if (isMobileLayout()) folioShown = false;
    if (window.folio && folioShown) {
      window.folio.guard(3500);
      let hasDraft = false;
      try { hasDraft = !!localStorage.getItem('has-draft'); } catch { /* private browsing */ }
      window.folio.celebrate({
        state: 'greeting',
        event: hasDraft ? 'draft-restored' : 'page-load',
        reactionDelay: 0,
      });
    }
    
    // Warn before leaving with unsaved changes (only if localStorage hasn't caught up)
    window.addEventListener('beforeunload', (e) => {
      if (isDirtyLocal) {
        // Different browsers need different approaches
        e.preventDefault();
        e.returnValue = 'You have unsaved changes.';
        return 'You have unsaved changes.';
      }
    });
    
    // Page load / draft restore is not a user edit
    hasUnsavedFile = false;
    updateSaveIndicator();
    
    // Folio: evaluating state when browsing font dropdowns
    document.addEventListener('mouseenter', function(e) {
      if (e.target.closest && e.target.closest('.custom-dropdown-list')) {
        if (window.folio) {
          if (window.folio.currentState() !== 'evaluating') window.folio.react('perk');
          window.folio.setState('evaluating', 'font-previewing');
        }
      }
    }, true);
    document.addEventListener('mouseleave', function(e) {
      if (e.target.closest && e.target.closest('.custom-dropdown-list')) {
        if (window.folio) window.folio.setState('idle');
      }
    }, true);
    
    // Folio: evaluating state when browsing cover carousels (debounced)
    (function() {
      let carouselSettleTimer = null;
      document.addEventListener('click', function(e) {
        if (e.target.closest && e.target.closest('.carousel-button')) {
          clearTimeout(carouselSettleTimer);
          if (window.folio) {
            if (window.folio.currentState() !== 'evaluating') window.folio.react('perk');
            window.folio.setState('evaluating', 'browsing-covers');
          }
          carouselSettleTimer = setTimeout(function() {
            if (window.folio) window.folio.setState('idle');
          }, 3000);
        }
      });
    })();
  }
  
  // Expose necessary functions for external access
  /** Reset zoom to 100% (called by tour system and on page load) */
  function resetZoom() {
    currentZoom = 1.0;
    applyZoom();
  }

  /** Fit preview to the width of the main content area. */
  function fitToWidth() {
    currentZoom = computeFitToWidthZoom();
    currentZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, currentZoom));
    applyZoom();
    const container = document.querySelector('.main-content');
    if (container) container.scrollLeft = 0;
  }

  return {
    init,
    showNotification,
    getAiDescription, // For testing
    updateBackCoverVisibility, // For tour: visual-only toggle update (no data trim)
    resetZoom, // For tour: reset zoom before spotlight positioning
    fitToWidth, // For tour: fit preview to content width on small screens
    showMobileViewFor, // For tour: on phones, show the view holding a step's target
    openBookEditSheetAt(index) { // For tour: phone steps show the edit sheet
      if (myBooklist[index]) openBookEditSheet(myBooklist[index]);
    },
    closeBookEditSheet, // For tour: close it again (and on exit)
    enterTourMode, // For tour: save state + blank the app
    exitTourMode,  // For tour: restore pre-tour state
    applyState,    // For tour: load sample booklist during tour
    generateCoverCollage, // For tour: generate collage during tour
    get isDirtyLocal() { return isDirtyLocal; },   // For debugging
    get hasUnsavedFile() { return hasUnsavedFile; }, // For debugging
  };
  
})();

// =============================================================================
// TAB SWITCHING
// =============================================================================
/* exported openTab -- global so other scripts can switch tabs */
function openTab(evt, tabName) {
  const tabcontent = document.getElementsByClassName("tab-content");
  for (let i = 0; i < tabcontent.length; i++) {
    tabcontent[i].classList.remove("active");
  }
  
  const tablinks = document.getElementsByClassName("tab-btn");
  for (let i = 0; i < tablinks.length; i++) {
    tablinks[i].classList.remove("active");
    tablinks[i].setAttribute('aria-selected', 'false');
  }
  
  document.getElementById(tabName).classList.add("active");
  evt.currentTarget.classList.add("active");
  evt.currentTarget.setAttribute('aria-selected', 'true');
}

// The tab buttons used to carry onclick="openTab(...)" attributes. They are
// wired here instead because index.html's Content-Security-Policy forbids
// inline event handlers. app.js loads at the end of <body>, so the buttons
// already exist.
document.querySelectorAll('.tab-btn[aria-controls]').forEach(btn => {
  btn.addEventListener('click', evt => openTab(evt, btn.getAttribute('aria-controls')));
});

// Stylesheets marked data-async-css (Google Fonts, Font Awesome) load with
// media="print" so they don't block first paint; switch each on once it
// has loaded. This replaces an inline onload attribute, which the CSP
// forbids. fontStylesheetReady() in the IIFE relies on media leaving 'print'.
document.querySelectorAll('link[data-async-css]').forEach(link => {
  const enable = () => { link.media = 'all'; };
  if (link.sheet) enable();
  else link.addEventListener('load', enable, { once: true });
});

// =============================================================================
// INITIALIZATION
// =============================================================================
document.addEventListener('DOMContentLoaded', () => {
  BooklistApp.init();
});
