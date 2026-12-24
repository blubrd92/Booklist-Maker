// Preview deploy mode-picker chip.
//
// Renders a small fixed-position chip on Cloudflare Pages preview hosts
// (`*.pages.dev`) that shows the current mode (public tool vs branded
// library) and lets you switch with one click. Replaces the need to
// remember and type out `?library=<id>` query params manually. The
// chip stays visible even when the body is hidden by the
// `awaiting-library-config` flash-prevention class, so it can be used
// to escape if a library config fails to load (e.g., bad library ID).
//
// Self-gates on hostname: a no-op on every host except `.pages.dev`.
// So this file ships in production but does literally nothing there.
//
// DOCUMENTED INVARIANT EXCEPTION (see CLAUDE.md "Constraints worth
// protecting"): on preview deploys this module makes a single
// Firestore REST call (no Firebase SDK, no auth) to `libraries-public/`
// to fetch the current list of test libraries. This is the ONLY
// network request to Firebase made on previews and it never fires on
// production. If the call fails (offline, CORS change, rules change),
// the panel says so and stays usable through "Used in this browser" and
// "Custom library ID…".
//
// Gated libraries can't be listed (reading them needs a sign-in), so the
// panel remembers every ?library= this browser has opened a preview with
// (localStorage, this browser only) and offers them again. That is how a
// gated library like San Rafael stays one click away.
//
// The panel also carries a Tri-fold on/off switch while the tri-fold is
// unlaunched (CONFIG.TRIFOLD_ENABLED false). It is remembered in
// localStorage (CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY, this browser only),
// which app.js reads on *.pages.dev and hands to
// BookUtils.isTrifoldAvailable; this file asks the same function, once,
// as the page loads, so the switch always shows what this page is
// showing, even after another tab changes the stored choice or the
// leave warning keeps this page open.
// Because the choice lives in storage rather than the address, it
// survives library switches and links without ?trifold=1.

(function() {
  'use strict';

  if (!window.location.hostname.endsWith('.pages.dev')) return;

  // Public Firebase project config — the API key is the same one
  // exposed in firebase-init.js. Firebase web API keys are not
  // secrets; they identify the project to Google's endpoints. Access
  // is enforced by Firestore rules (libraries-public has
  // `allow read: if true`, so this fetch works without auth).
  const PROJECT_ID = 'booklister-50296';
  const API_KEY = 'AIzaSyCRQahoA79yeWbbFUIEs4-4mft_KSGpjcw';
  const FIRESTORE_URL =
    'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID +
    '/databases/(default)/documents/libraries-public?key=' + API_KEY;

  // The public list comes only from Firestore. There used to be a
  // hardcoded fallback list here; it went stale the moment a library in
  // it was converted to gated (San Rafael, November 2026) and kept
  // labelling it "public branded". An empty answer now means "no public
  // libraries", and a failed fetch is shown as such.
  let chip = null;
  let panel = null;
  let isExpanded = false;
  let libraries = [];
  let listState = 'loading'; // 'loading' | 'loaded' | 'failed'

  // Library IDs this browser has previewed, most recent first. Per-viewer
  // convenience only, so every read and write tolerates blocked storage.
  const RECENT_KEY = 'booklister.previewLibraries';
  const RECENT_MAX = 8;
  function readRecent() {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(list) ? list.filter(function(id) { return typeof id === 'string' && id; }) : [];
    } catch {
      return [];
    }
  }
  function rememberLibrary(id) {
    if (!id) return;
    try {
      const list = [id].concat(readRecent().filter(function(x) { return x !== id; })).slice(0, RECENT_MAX);
      localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    } catch { /* storage blocked; the panel just won't remember */ }
  }

  // Tri-fold switch. Null when the page has no BookUtils/CONFIG (only
  // index.html loads this file today, after both) or once the format has
  // launched, in which cases the switch is not shown.
  function readTrifold() {
    try {
      return localStorage.getItem(CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY);
    } catch {
      return null;
    }
  }
  function trifoldOn() {
    if (typeof BookUtils === 'undefined' || typeof CONFIG === 'undefined') return null;
    if (CONFIG.TRIFOLD_ENABLED === true || !CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY) return null;
    return BookUtils.isTrifoldAvailable({
      enabled: false,
      hostname: window.location.hostname,
      search: window.location.search,
      remembered: readTrifold(),
    });
  }
  // What this page loaded with (app.js decided the same way a moment
  // ago). Never asked again: storage can change under an open page.
  const pageTrifold = trifoldOn();
  const pageChoiceStored = readTrifold() !== null;

  // Why the switch reads the way it does, for its second line.
  function trifoldReason(on) {
    const param = new URLSearchParams(window.location.search).get('trifold');
    if (param === '1' || param === '0') return 'set by ?trifold=' + param + ' in the address, this load only';
    const stored = readTrifold();
    if ((stored === '1' || stored === '0') && (stored === '1') !== on) {
      return 'turns ' + (stored === '1' ? 'on' : 'off') + ' when this page reloads';
    }
    if (!pageChoiceStored && on) return 'on by default on the trifold branch preview';
    return on ? 'the format switch shows in the toolbar' : 'shows the format switch in the toolbar';
  }
  function setTrifold(on) {
    const url = new URL(window.location.href);
    // The stored choice governs from now on, so drop any ?trifold= that
    // would override it. If storage is blocked, carry it in the address.
    url.searchParams.delete('trifold');
    try {
      localStorage.setItem(CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY, on ? '1' : '0');
    } catch {
      url.searchParams.set('trifold', on ? '1' : '0');
    }
    const next = url.toString();
    if (next === window.location.href) {
      window.location.reload();
    } else {
      window.location.assign(next);
    }
  }

  function buildTrifoldToggle(on) {
    const row = document.createElement('label');
    row.className = 'preview-helper-toggle';

    const text = document.createElement('span');
    text.className = 'preview-helper-toggle-text';
    const main = document.createElement('span');
    main.className = 'preview-helper-option-main';
    main.textContent = 'Tri-fold';
    const sub = document.createElement('span');
    sub.className = 'preview-helper-option-sub';
    sub.textContent = trifoldReason(on);
    text.appendChild(main);
    text.appendChild(sub);
    row.appendChild(text);

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'preview-helper-switch';
    input.setAttribute('role', 'switch');
    input.dataset.previewKey = 'trifold';
    input.checked = on;
    input.addEventListener('change', function() {
      setTrifold(input.checked);
      // Still here a moment later: the leave warning was answered with
      // Stay (timers wait behind it), so show this page's state again.
      setTimeout(function() {
        input.checked = on;
        sub.textContent = trifoldReason(on);
      }, 500);
    });
    row.appendChild(input);
    return row;
  }

  function getCurrentLibrary() {
    return new URLSearchParams(window.location.search).get('library') || null;
  }

  function buildChip() {
    chip = document.createElement('button');
    chip.className = 'preview-helper-chip';
    chip.type = 'button';
    chip.setAttribute('aria-label', 'Preview deploy mode picker');
    chip.addEventListener('click', toggle);
    updateChipLabel();
    document.body.appendChild(chip);
  }

  function updateChipLabel() {
    const current = getCurrentLibrary();
    chip.textContent = '\u{1F4CD} PREVIEW · ' + (current || 'public');
    if (pageTrifold) {
      // Its own element so narrow headers can drop it (preview-helper.css).
      const suffix = document.createElement('span');
      suffix.className = 'preview-helper-chip-trifold';
      suffix.textContent = ' · tri-fold';
      chip.appendChild(suffix);
    }
  }

  function buildPanel() {
    panel = document.createElement('div');
    panel.className = 'preview-helper-panel';
    panel.setAttribute('role', 'dialog');
    panel.hidden = true;
    document.body.appendChild(panel);
  }

  // Redraw the panel. The library list can arrive while someone is
  // tabbing through it, so focus goes back to the same control.
  function rebuildPanelContent() {
    const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.previewKey : null;
    fillPanel();
    if (!focused) return;
    const again = Array.from(panel.querySelectorAll('[data-preview-key]'))
      .find(function(el) { return el.dataset.previewKey === focused; });
    if (again) again.focus({ preventScroll: true });
  }

  function fillPanel() {
    panel.innerHTML = '';

    const heading = document.createElement('h3');
    heading.textContent = 'Preview deploy';
    panel.appendChild(heading);

    const help = document.createElement('p');
    help.className = 'preview-helper-help';
    help.textContent = 'Switch which mode this preview renders as.';
    panel.appendChild(help);

    if (pageTrifold !== null) panel.appendChild(buildTrifoldToggle(pageTrifold));

    const list = document.createElement('div');
    list.className = 'preview-helper-options';

    list.appendChild(buildOption(null, 'Public tool', 'mirrors booklister.org'));
    libraries.forEach(function(lib) {
      list.appendChild(buildOption(lib.id, lib.displayName, 'public branded · ?library=' + lib.id));
    });
    if (listState !== 'loaded') {
      const note = document.createElement('p');
      note.className = 'preview-helper-help';
      note.textContent = listState === 'loading'
        ? 'Loading the public library list…'
        : "The public library list didn't load.";
      list.appendChild(note);
    }

    // Libraries this browser has previewed that aren't in the public list:
    // gated ones (which can't be listed without signing in) or typed IDs.
    const publicIds = libraries.map(function(lib) { return lib.id; });
    readRecent().filter(function(id) { return publicIds.indexOf(id) === -1; }).forEach(function(id) {
      list.appendChild(buildOption(id, id, 'used in this browser · gated or custom · ?library=' + id));
    });

    list.appendChild(buildOption('__custom__', 'Custom library ID…', 'paste any ID, e.g. for gated libraries'));

    panel.appendChild(list);
  }

  function buildOption(id, label, sublabel) {
    const row = document.createElement('button');
    row.className = 'preview-helper-option';
    row.type = 'button';
    row.dataset.previewKey = 'library:' + (id || '');
    const current = getCurrentLibrary();
    if (id === current || (id === null && !current)) {
      row.classList.add('preview-helper-option-active');
    }

    const main = document.createElement('span');
    main.className = 'preview-helper-option-main';
    main.textContent = label;
    row.appendChild(main);

    const sub = document.createElement('span');
    sub.className = 'preview-helper-option-sub';
    sub.textContent = sublabel;
    row.appendChild(sub);

    row.addEventListener('click', function() { switchTo(id); });
    return row;
  }

  function switchTo(libraryId) {
    if (libraryId === '__custom__') {
      const v = window.prompt('Library ID:');
      if (!v) return;
      libraryId = v.trim();
      if (!libraryId) return;
    }
    const url = new URL(window.location.href);
    if (libraryId) {
      url.searchParams.set('library', libraryId);
    } else {
      url.searchParams.delete('library');
    }
    window.location.assign(url.toString());
  }

  function toggle() {
    isExpanded = !isExpanded;
    if (isExpanded) {
      rebuildPanelContent();
      panel.hidden = false;
      // Defer so the click that opened the panel doesn't immediately close it.
      setTimeout(function() {
        document.addEventListener('click', onOutsideClick, true);
      }, 0);
    } else {
      panel.hidden = true;
      document.removeEventListener('click', onOutsideClick, true);
    }
  }

  function onOutsideClick(e) {
    if (!panel.contains(e.target) && !chip.contains(e.target)) {
      toggle();
    }
  }

  function fetchLibraries() {
    fetch(FIRESTORE_URL)
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(json) {
        if (!json) throw new Error('no list');
        // Firestore omits `documents` when the collection is empty.
        const fresh = (Array.isArray(json.documents) ? json.documents : []).map(function(doc) {
          const parts = doc.name.split('/');
          const id = parts[parts.length - 1];
          const fields = doc.fields || {};
          const dn = fields.displayName ? fields.displayName.stringValue : null;
          return { id: id, displayName: dn || id };
        });
        libraries = fresh;
        listState = 'loaded';
        if (isExpanded) rebuildPanelContent();
      })
      .catch(function() {
        listState = 'failed';
        if (isExpanded) rebuildPanelContent();
      });
  }

  function init() {
    if (!document.body) return;
    rememberLibrary(getCurrentLibrary());
    buildChip();
    buildPanel();
    fetchLibraries();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
