/**
 * Booklister Helper content script
 *
 * Runs on BiblioCommons record pages (*.bibliocommons.com/v2/record/*)
 * and list pages (*.bibliocommons.com/v2/list/*). On a 'capture'
 * message from the background service worker (sent when the user
 * clicks the toolbar icon), extracts the bib metadata, fetches the
 * holdings API for branch-specific call number resolution, fetches
 * the cover image, formats one TSV row per book, and copies the
 * result to the clipboard for pasting into Booklister's Quick Add
 * Spreadsheet tab.
 *
 * Two capture modes:
 *
 * Single-record mode (URL = /v2/record/<bibId>): captures the one
 * book on the page. If the user has Accumulate mode enabled in
 * options, the row is appended to a running list in storage and the
 * full accumulated TSV is placed on the clipboard.
 *
 * List-page mode (URL = /v2/list/<...>): captures every book on the
 * curated list in display order, in parallel. BiblioCommons shows a list
 * 20 titles at a time; when the user presses the popup's "Load next 20",
 * this script presses the page's own "Show next 20 items" button once (see
 * loadNext). Operates independently of Accumulate mode; the list-page
 * TSV always overwrites the clipboard rather than appending. Booklister's
 * Quick Add handler already truncates over-limit pastes with a
 * partial-success notification, so a 50-title list pastes the first 13-15 on a bifold or
 * 18-20 on a tri-fold (per current MAX_BOOKS) and tells the user how many overflowed.
 *
 * The gateway and Syndetics fetches must run in the content script's
 * page context (not the service worker) for the gateway, but the
 * cover fetch is delegated to the service worker because Syndetics
 * doesn't return CORS headers; the service worker has host_permissions
 * for *.syndetics.com which lets it read the response body regardless.
 */

'use strict';

(function () {
  // ---------------------------------------------------------------------------
  // SSR state + URL utilities
  // ---------------------------------------------------------------------------

  /**
   * BiblioCommons server-renders a Redux state dump into a single JSON
   * <script> element. Same shape across consortiums (verified against
   * MARINet and Sonoma County, both running nerf07 9.35.x).
   */
  function readStateBlob() {
    const node = document.querySelector('script[type="application/json"][data-iso-key="_0"]');
    if (!node || !node.textContent) return null;
    try {
      return JSON.parse(node.textContent);
    } catch {
      return null;
    }
  }

  function getBibIdFromUrl() {
    const m = location.pathname.match(/\/v2\/record\/([^/?#]+)/);
    return m ? m[1] : null;
  }

  function getLibraryDomain() {
    const host = location.hostname;
    const m = host.match(/^([^.]+)\.bibliocommons\.com$/);
    return m ? m[1] : null;
  }

  function isListPage() {
    return /\/v2\/list\//.test(location.pathname);
  }

  // ---------------------------------------------------------------------------
  // Field cleaners
  // ---------------------------------------------------------------------------

  // Fallback text when a BiblioCommons record genuinely has no author/creator
  // (rare but real: some reference works, anonymous publications, government
  // documents). Booklister's Quick Add handler skips any row whose author
  // cell is empty, so an empty author here would silently drop the title
  // from the user's paste with no indication. Emitting a visible placeholder
  // both gets the row through Booklister's validation and tells the user "fix
  // me before printing" when they review the booklist.
  const NO_AUTHOR_PLACEHOLDER = 'No author listed';

  /**
   * Strip BiblioCommons' "lifetime dates" suffix from author names so
   * Booklister's flipAuthorName handles the comma-flip correctly.
   *
   *   "Styron, William, 1925-2006"     → "Styron, William"
   *   "Lawson, Jenny, 1973-"           → "Lawson, Jenny"
   *   "Hickey, Jon, 1981-,"            → "Hickey, Jon"
   *   "Smith, John, 1981 (musician)"   → "Smith, John, 1981 (musician)"
   *                                       (left alone; date isn't at end)
   *   "Whiteside, Stephen P. H.,"      → "Whiteside, Stephen P. H."
   *                                       (strips just the trailing comma)
   *   "Smith, John"                    → "Smith, John"
   *   "Plain Name"                     → "Plain Name"
   *
   * BiblioCommons emits dates in two contexts with subtly different
   * shapes: catalogBibs.brief.creators[].fullName on /v2/record/ pages
   * tends to be "Last, First, YYYY-YYYY" with no trailing comma, but
   * list.bibsByMetadataId[].authors[] on /v2/list/ pages often adds a
   * trailing comma (e.g. "Hickey, Jon, 1981-,"). The regex anchors
   * with [,\s]* before $ to tolerate the trailing comma.
   *
   * Single-comma names go through Booklister's flipAuthorName on add;
   * multi-comma names (after our cleanup) stay as-is to avoid mangling
   * co-author lists.
   */
  function cleanAuthor(raw) {
    if (!raw) return '';
    let s = String(raw).trim();
    // 1. Trailing parenthesized date: " (1925-2006)" or " (1981-)".
    //    LC catalog format; rare in BiblioCommons but cheap to handle.
    s = s.replace(/\s*\(\d{3,4}-?\d{0,4}\)\s*$/, '');
    // 2. Trailing comma + date range / open-ended date / solo year,
    //    with optional trailing comma + whitespace afterward (the
    //    list-page trailing-comma artifact).
    s = s.replace(/,\s*\d{3,4}-?\d{0,4}[,\s]*$/, '');
    // 3. Stray trailing comma / whitespace left over from BiblioCommons'
    //    own formatting (e.g. "Whiteside, Stephen P. H.,").
    s = s.replace(/[,\s]+$/, '');
    return s;
  }

  /**
   * Combine title + subtitle as "Title: Subtitle" since Booklister's
   * title field is single-line. The post-colon word gets capitalized
   * by Booklister's title-case rule.
   */
  function buildTitle(title, subTitle) {
    const t = (title || '').trim();
    const s = (subTitle || '').trim();
    if (!t) return s;
    if (!s) return t;
    return `${t}: ${s}`;
  }

  // ---------------------------------------------------------------------------
  // Bib extraction: produces a normalized brief shape regardless of
  // whether we're on a record page or a list page. Normalized shape:
  //   { bibId, title, subTitle, author, coverUrl, fallbackCallNumber }
  // ---------------------------------------------------------------------------

  /**
   * Extract a normalized brief from a single-record SSR state blob.
   * Reads from state.entities.catalogBibs[bibId] which is keyed
   * differently than the list-page bibs and uses nested fields[] for
   * call numbers.
   */
  function extractRecordBrief(state, bibId) {
    const bib = state?.entities?.catalogBibs?.[bibId];
    if (!bib) return null;

    const brief = bib.brief || {};
    const creators = Array.isArray(brief.creators) ? brief.creators : [];
    const authorRaw = creators.length > 0 ? (creators[0].fullName || '') : '';

    let fallbackCallNumber = '';
    const fields = Array.isArray(bib.fields) ? bib.fields : [];
    for (const cat of fields) {
      if (cat?.category !== 'CALLCLASS') continue;
      for (const item of cat.items || []) {
        if (item?.fieldName !== 'CALLNO_LOCAL') continue;
        const fv = item.fieldValues || [];
        const values = fv[0]?.primary?.values || [];
        if (values.length > 0) {
          fallbackCallNumber = values[0];
          break;
        }
      }
      if (fallbackCallNumber) break;
    }

    const ci = brief.coverImage || {};
    const candidate = ci.large || ci.medium || ci.small || '';
    const coverUrl = (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim()))
      ? candidate.trim()
      : '';

    return {
      bibId,
      title: brief.title || '',
      subTitle: brief.subTitle || '',
      author: cleanAuthor(authorRaw) || NO_AUTHOR_PLACEHOLDER,
      coverUrl,
      fallbackCallNumber,
    };
  }

  /**
   * Extract normalized briefs from a list-page SSR state, in display
   * order. Reads from state.list.bibsByMetadataId (full bib data per
   * book, keyed by metadataId) and state.list.items (an array that
   * preserves the curator's intended order).
   *
   * Returns an array of briefs. Books missing from bibsByMetadataId
   * (rare; happens when a bib was deleted from the catalog after the
   * list was created) are silently skipped.
   */
  function extractListBibs(state) {
    const items = state?.list?.items;
    const bibsByMd = state?.list?.bibsByMetadataId;
    if (!Array.isArray(items) || !bibsByMd || typeof bibsByMd !== 'object') {
      return [];
    }

    const result = [];
    for (const item of items) {
      const id = item?.metadataId;
      if (!id) continue;
      const bib = bibsByMd[id];
      if (!bib) continue;

      const authors = Array.isArray(bib.authors) ? bib.authors : [];
      const authorRaw = authors.length > 0
        ? (typeof authors[0] === 'string' ? authors[0] : (authors[0]?.name || ''))
        : '';

      const imageUrl = (typeof bib.imageUrl === 'string' && /^https?:\/\//i.test(bib.imageUrl.trim()))
        ? bib.imageUrl.trim()
        : '';

      result.push({
        bibId: id,
        title: bib.title || '',
        subTitle: bib.subtitle || '',
        author: cleanAuthor(authorRaw) || NO_AUTHOR_PLACEHOLDER,
        coverUrl: imageUrl,
        fallbackCallNumber: bib.callNumber || '',
      });
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Lists longer than one page. The embedded state only ever holds the 20
  // titles the page arrived with; the page's own "Show next 20 items" button
  // adds the rest as cards, which is where later titles are read from.
  // ---------------------------------------------------------------------------

  // Found by its data-key, never its words, which follow the page's language.
  const LOAD_MORE_SELECTOR = 'button[data-key="load-more"]';
  const CARD_SELECTOR = 'li.item';
  const CARD_LINK = '.item__title-link';
  // How long one press may take before the popup says loading stopped.
  const LOAD_TIMEOUT_MS = 15000;
  // Covers appear a moment after their cards.
  const LOAD_COVERS_MS = 1000;
  const LOAD_POLL_MS = 150;
  // The button is gone although the page counts more items than it shows:
  // wait this long for it to come back before believing it.
  const LOAD_END_GRACE_MS = 3000;

  const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
  const loadMoreButton = () => document.querySelector(LOAD_MORE_SELECTOR);
  // By their title links, so a card put up while the page loads doesn't count
  // as an answer.
  const countCards = () => document.querySelectorAll(`${CARD_SELECTOR} ${CARD_LINK}`).length;
  // Every card that says anything, title or not: what the page itself counts.
  const countItems = () => [...document.querySelectorAll(CARD_SELECTOR)]
    .filter((card) => card.textContent.trim()).length;

  /**
   * A card's cover address, turned to the large size. A cover comes in three
   * sizes whose addresses differ only in one part: Syndetics' SC.GIF, MC.GIF
   * and LC.JPG, Content Cafe's Type=S, M and L (and content= likewise). The
   * embedded state always gives the large one.
   */
  function largeCover(src) {
    return /^https?:\/\/([^/?#]+\.)?btol\.com\//i.test(src)
      ? src.replace(/([?&](?:content|type)=)[SM](?=&|$)/gi, '$1L')
      : src.replace(/([?&]issn=\/)[SM]C\.GIF/i, '$1LC.JPG');
  }

  /**
   * One list card as the same brief extractListBibs gives, or null for an
   * item that is not a title in this catalog (a list can hold web links).
   */
  function readCard(card, isRanked) {
    const link = card.querySelector(CARD_LINK);
    const record = link && link.hostname === location.hostname
      && link.pathname.match(/\/v2\/record\/([^/]+)/);
    if (!record) return null;
    const text = (selector) => (card.querySelector(selector)?.textContent || '').trim();

    // A ranked list writes each title's number in front of it: "42. Title".
    const title = text(CARD_LINK);
    // "New York : Scribner, 2018 — Bio Laymon, K": publisher, then the listed
    // call number. E-books have no call number, and then no dash either.
    const printInfo = text('.item__additional-print-info');
    const dash = printInfo.lastIndexOf(' — ');
    const src = largeCover(card.querySelector('img.cp-jacket-cover')?.src || '');

    return {
      bibId: record[1],
      title: isRanked ? title.replace(/^\d+\.\s+/, '') : title,
      subTitle: text('.item__subtitle'),
      author: cleanAuthor(text('.author-link')) || NO_AUTHOR_PLACEHOLDER,
      coverUrl: /^https?:\/\//i.test(src) ? src : '',
      fallbackCallNumber: dash === -1 ? '' : printInfo.slice(dash + 3).trim(),
    };
  }

  /**
   * Every title on the list page so far, in list order: the embedded ones,
   * then the cards the embedded state does not know. `loaded` and `total`
   * count list items, web links included, as the page's own "You've viewed
   * 60 of 100 items" does; `total` is 0 for a list that fits on one page.
   * `firstPage` is how many of `bibs` the page arrived with, `batch` how many
   * items the page adds at a time. `state` is 'more' (a further batch can be
   * asked for), 'done', or 'stuck' (see listState).
   */
  function readListPage() {
    const state = readStateBlob();
    const list = state?.list;
    const bibs = extractListBibs(state);
    const items = Array.isArray(list?.items) ? list.items : [];
    const embedded = new Set(items.map((item) => String(item?.itemId)));
    const known = new Set(bibs.map((b) => b.bibId));
    const firstPage = bibs.length;
    for (const card of document.querySelectorAll(CARD_SELECTOR)) {
      if (embedded.has(card.dataset.key)) continue;
      const brief = readCard(card, list?.list?.isRanked === true);
      if (!brief || known.has(brief.bibId)) continue;
      known.add(brief.bibId);
      bibs.push(brief);
    }
    const { pages, count, limit = 20 } = list?.pagination || {};
    const loaded = Math.max(items.length, countItems());
    const total = pages > 1 ? count : 0;
    return { bibs, firstPage, loaded, total, batch: limit, state: listState(loaded, total, limit) };
  }

  // The last press, by this script or by the user, so nobody asks again
  // while the page is still answering: not a popup closed and reopened, nor
  // one opened just after the user pressed the button on the page.
  // `settled`: since then, the page's button was waited for and stayed away.
  let lastPress = { cards: -1, items: -1, at: 0, settled: false };
  const notePress = () => { lastPress = { cards: countCards(), items: countItems(), at: Date.now(), settled: false }; };
  window.addEventListener('click', (e) => {
    if (e.target?.closest?.(LOAD_MORE_SELECTOR)) notePress();
  }, true);

  /** Whether the last press may still bring something. */
  const answering = () => lastPress.cards === countCards() && Date.now() - lastPress.at < LOAD_TIMEOUT_MS;

  /**
   * What can still be loaded. Without the page's button that is a guess:
   * 'stuck' if the last press brought nothing, so only reloading the page can
   * bring the button back; 'more' if the button may still be to come, because
   * a press is recent or nothing was ever loaded; else 'done', also with fewer items than the page
   * claims, because it counts some it shows no card for.
   */
  function listState(loaded, total, batch) {
    if (loadMoreButton() || answering()) return 'more';
    if (loaded >= total) return 'done';
    if (lastPress.items === countItems()) return 'stuck';
    const recent = !lastPress.settled && Date.now() - lastPress.at < LOAD_TIMEOUT_MS + LOAD_END_GRACE_MS;
    return recent || loaded <= batch ? 'more' : 'done';
  }

  /**
   * Whether the page has its button. With items still missing it may only be
   * gone for the moment, so that gets LOAD_END_GRACE_MS.
   */
  async function waitForButton() {
    const { loaded, total } = readListPage();
    const giveUpAt = Date.now() + (loaded < total ? LOAD_END_GRACE_MS : 0);
    while (!loadMoreButton()) {
      if (Date.now() >= giveUpAt) {
        lastPress.settled = true;
        return false;
      }
      await sleep(LOAD_POLL_MS);
    }
    return true;
  }

  /**
   * Get the page to show its next titles, with one press of its button, or
   * none if it is still answering one or already holds more than the `shown`
   * items the popup knows of (an answer that came too late). Resolves to the list as the popup
   * reads it (listReply), with `state` 'failed' if nothing came but asking
   * again may help. The popup may have closed meanwhile: the titles stay on
   * the page for the next time it opens.
   */
  async function loadNext(shown) {
    const failed = () => {
      const reply = listReply();
      return reply.state === 'more' ? { ...reply, state: 'failed' } : reply;
    };
    const cameLate = () => !answering() && readListPage().loaded > shown;
    if (!answering() && !cameLate() && !await waitForButton() && !cameLate()) return failed();
    if (!cameLate()) {
      // Asked again, because a second popup may have pressed during the wait.
      if (!answering()) {
        notePress();
        loadMoreButton().click();
      }
      const { cards, items, at } = lastPress;
      while (countCards() <= cards && Date.now() - at < LOAD_TIMEOUT_MS) await sleep(LOAD_POLL_MS);
      // Cards without a title link (web links, say) are an answer too, but
      // only after the wait is it sure that they are not just there while the
      // page loads.
      if (countItems() <= items) return failed();
    }
    await sleep(LOAD_COVERS_MS);
    await waitForButton();
    return listReply();
  }

  // ---------------------------------------------------------------------------
  // Holdings API + branch / call-number selection
  // ---------------------------------------------------------------------------

  async function fetchHoldings(libraryDomain, bibId) {
    const url = `https://gateway.bibliocommons.com/v2/libraries/${encodeURIComponent(libraryDomain)}/bibs/${encodeURIComponent(bibId)}/availability?locale=en-US`;
    try {
      const resp = await fetch(url, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) return null;
      return await resp.json();
    } catch {
      return null;
    }
  }

  function flattenItems(holdingsResponse) {
    const items = holdingsResponse?.entities?.bibItems;
    if (!items || typeof items !== 'object') return [];
    // Coerce every field: one odd item (null, a numeric code) from an API
    // change must not throw and sink the whole list capture.
    const str = (v) => (v == null ? '' : String(v));
    return Object.values(items)
      .filter((it) => it && typeof it === 'object')
      .map((it) => ({
        branchName: str(it.branch?.name || it.branchName),
        branchCode: str(it.branch?.code),
        callNumber: str(it.callNumber),
        statusType: str(it.availability?.statusType),
        local: !!it.local,
      }));
  }

  /**
   * Pick the best item for the user's preferred branch:
   *   1. If preferredBranch is set, filter items whose branchName
   *      CONTAINS it, or whose branchCode EQUALS it (case-insensitive).
   *      Codes are short ("MA"), so substring-matching them would
   *      over-match; names are long, so substring is the friendly fit.
   *   2. Otherwise filter to items where the API marks `local: true`.
   *   3. If either filter yields nothing, fall through to all items.
   *   4. Within the candidate list, prefer AVAILABLE over UNAVAILABLE.
   *   5. Take the first remaining item.
   */
  function pickItem(allItems, preferredBranchSubstring) {
    if (allItems.length === 0) return null;
    const pref = (preferredBranchSubstring || '').trim().toLowerCase();
    let candidates;
    if (pref) {
      candidates = allItems.filter((it) =>
        it.branchName.toLowerCase().includes(pref) ||
        it.branchCode.toLowerCase() === pref
      );
      if (candidates.length === 0) {
        candidates = allItems.filter((it) => it.local);
      }
    } else {
      candidates = allItems.filter((it) => it.local);
    }
    if (candidates.length === 0) candidates = allItems;
    const available = candidates.filter((it) => it.statusType === 'AVAILABLE');
    return available.length > 0 ? available[0] : candidates[0];
  }

  // ---------------------------------------------------------------------------
  // Cover fetch (delegated to the service worker for CORS bypass)
  // ---------------------------------------------------------------------------

  async function fetchCoverAsDataUrl(coverUrl) {
    if (!coverUrl) return '';
    try {
      const resp = await browser.runtime.sendMessage({
        type: 'fetch-image-as-data-url',
        url: coverUrl,
      });
      if (resp && resp.ok && typeof resp.dataUrl === 'string') {
        return resp.dataUrl;
      }
    } catch {
      // SW may have been wakened too late; treat as no-cover.
    }
    return '';
  }

  // ---------------------------------------------------------------------------
  // Per-book pipeline: brief → TSV row
  // ---------------------------------------------------------------------------

  /**
   * Run the holdings + cover fetches in parallel for one book, pick
   * the best call number per the user's preferred branch, and format
   * a single TSV row. Used by both single-record and list-page modes.
   */
  // A 50-title list used to fire 50 holdings requests and 50 cover
  // fetches at once; six at a time is what a browser allows per host
  // anyway, and it keeps the catalog's gateway from rate-limiting us.
  const CAPTURE_CONCURRENCY = 6;

  /** Like Promise.all over items.map(fn), but at most `limit` in flight. Keeps order. */
  async function mapWithConcurrency(items, limit, fn) {
    const results = new Array(items.length);
    let next = 0;
    async function worker() {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
  }

  async function captureOneBibToTsvRow(libraryDomain, brief, preferredBranch) {
    let callNumber = brief.fallbackCallNumber || '';
    const [holdings, coverDataUrl] = await Promise.all([
      fetchHoldings(libraryDomain, brief.bibId),
      fetchCoverAsDataUrl(brief.coverUrl),
    ]);
    if (holdings) {
      try {
        const items = flattenItems(holdings);
        const picked = pickItem(items, preferredBranch);
        if (picked && picked.callNumber) callNumber = picked.callNumber;
      } catch (err) {
        // Unexpected holdings shape: keep the listed call number rather
        // than failing this title (and, via the list, every title).
        console.warn('[Booklister Helper] holdings parse failed; using listed call number:', err);
      }
    }
    const fullTitle = buildTitle(brief.title, brief.subTitle);
    return buildTsvRow(fullTitle, brief.author, callNumber, coverDataUrl);
  }

  function buildTsvRow(title, author, callNumber, coverUrl) {
    const clean = (s) => String(s || '').replace(/[\t\r\n]+/g, ' ').trim();
    return `${clean(title)}\t${clean(author)}\t${clean(callNumber)}\t${clean(coverUrl)}`;
  }

  // ---------------------------------------------------------------------------
  // Storage helpers (preferences + accumulated list)
  // ---------------------------------------------------------------------------

  async function readPreferredBranch() {
    try {
      const stored = await browser.storage.sync.get({ preferredBranch: '' });
      return stored.preferredBranch || '';
    } catch {
      return '';
    }
  }

  async function readAccumulateMode() {
    try {
      const stored = await browser.storage.sync.get({ accumulateMode: false });
      return !!stored.accumulateMode;
    } catch {
      return false;
    }
  }

  async function readAccumulatedRows() {
    try {
      const stored = await browser.storage.local.get({ accumulatedRows: [] });
      return Array.isArray(stored.accumulatedRows) ? stored.accumulatedRows : [];
    } catch {
      return [];
    }
  }

  async function writeAccumulatedRows(rows) {
    try {
      await browser.storage.local.set({ accumulatedRows: rows });
      return true;
    } catch {
      // Storage failures shouldn't break the clipboard write, but the
      // caller needs to know so its toast doesn't claim the row was
      // added to a list that didn't actually persist.
      return false;
    }
  }

  // Pending-recovery storage: when the clipboard write fails (typically
  // because the user switched tabs mid-capture and the document isn't
  // focused), we stash the TSV here so a click-to-copy toast can retry
  // the write under a user gesture once they return. Stored in local
  // (not session) so content scripts can access it without an access-
  // level dance; a timestamp + stale check keeps it from haunting later
  // page loads.
  const PENDING_RECOVERY_MAX_AGE_MS = 60 * 60 * 1000; // 1 hour

  async function savePendingRecovery(tsv, successMessage) {
    try {
      await browser.storage.local.set({
        pendingRecovery: { tsv, successMessage, timestamp: Date.now() },
      });
    } catch {
      // Best-effort; if we can't save, the user will need to recapture.
    }
  }

  async function loadPendingRecovery() {
    try {
      const stored = await browser.storage.local.get({ pendingRecovery: null });
      const p = stored.pendingRecovery;
      if (!p || typeof p.tsv !== 'string' || !p.tsv) return null;
      if (typeof p.timestamp !== 'number' || (Date.now() - p.timestamp) > PENDING_RECOVERY_MAX_AGE_MS) {
        await clearPendingRecovery();
        return null;
      }
      return p;
    } catch {
      return null;
    }
  }

  async function clearPendingRecovery() {
    try {
      await browser.storage.local.remove('pendingRecovery');
    } catch {
      // ignore
    }
  }

  // ---------------------------------------------------------------------------
  // Clipboard + toast
  // ---------------------------------------------------------------------------

  async function writeToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  // durationMs (optional) overrides the default auto-dismiss timing
  // (1.5s for info, 2.5s otherwise) — used by toasts whose message has
  // to outlive a multi-second operation.
  function showToast(message, kind, durationMs) {
    const existing = document.getElementById('booklister-helper-toast');
    if (existing) existing.remove();

    const el = document.createElement('div');
    el.id = 'booklister-helper-toast';
    el.textContent = message;
    el.style.cssText = [
      'position:fixed',
      'top:20px',
      'right:20px',
      'z-index:2147483647',
      'padding:12px 16px',
      'border-radius:6px',
      'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
      'font-size:14px',
      'font-weight:500',
      'color:#fff',
      `background:${kind === 'error' ? '#b00020' : kind === 'info' ? '#1565c0' : '#2e7d32'}`,
      'box-shadow:0 4px 12px rgba(0,0,0,0.2)',
      'opacity:0',
      'transition:opacity 200ms ease',
      'max-width:360px',
    ].join(';');
    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; });
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 250);
    }, durationMs || (kind === 'info' ? 1500 : 2500));
  }

  // A persistent toast with a "Click to copy" affordance. Used for clipboard
  // recovery: when the original write failed (usually because the tab wasn't
  // focused), we show this so the user can retry under a real user gesture.
  // No auto-dismiss; the toast removes itself when the action succeeds, or
  // when the user clicks the close button.
  function showActionToast(message, onClick) {
    const existing = document.getElementById('booklister-helper-toast');
    if (existing) existing.remove();

    const el = document.createElement('div');
    el.id = 'booklister-helper-toast';
    el.style.cssText = [
      'position:fixed',
      'top:20px',
      'right:20px',
      'z-index:2147483647',
      'padding:12px 16px',
      'border-radius:6px',
      'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
      'font-size:14px',
      'font-weight:500',
      'color:#fff',
      'background:#1565c0',
      'box-shadow:0 4px 12px rgba(0,0,0,0.2)',
      'opacity:0',
      'transition:opacity 200ms ease',
      'max-width:360px',
      'display:flex',
      'align-items:center',
      'gap:12px',
      'cursor:pointer',
    ].join(';');

    const text = document.createElement('span');
    text.textContent = message;
    text.style.cssText = 'flex:1';
    el.appendChild(text);

    const close = document.createElement('button');
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss');
    close.style.cssText = [
      'background:transparent',
      'border:0',
      'color:#fff',
      'font-size:20px',
      'line-height:1',
      'padding:0 4px',
      'cursor:pointer',
      'opacity:0.8',
    ].join(';');
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 250);
    });
    el.appendChild(close);

    el.addEventListener('click', () => {
      onClick(el);
    });

    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; });
  }

  // Shared write-with-recovery: try the clipboard write, and if it fails
  // (the common cause is the document not being focused — e.g. the user
  // switched tabs while the capture was running), stash the TSV and show
  // a persistent click-to-copy toast that retries under a user gesture.
  async function writeWithRecovery(tsv, successMessage) {
    const wrote = await writeToClipboard(tsv);
    if (wrote) {
      await clearPendingRecovery();
      showToast(successMessage, 'success');
      return { ok: true };
    }
    await savePendingRecovery(tsv, successMessage);
    showActionToast(
      'Capture ready. Click here to copy to your clipboard.',
      async (toastEl) => {
        const retry = await writeToClipboard(tsv);
        if (retry) {
          await clearPendingRecovery();
          if (toastEl) {
            toastEl.style.opacity = '0';
            setTimeout(() => toastEl.remove(), 250);
          }
          showToast(successMessage, 'success');
        } else {
          showToast('Still could not copy. Click the page first, then try again.', 'error');
        }
      },
    );
    return { ok: false, reason: 'clipboard-failed-recoverable' };
  }

  // ---------------------------------------------------------------------------
  // Mode handlers
  // ---------------------------------------------------------------------------

  async function handleSingleCapture() {
    const bibId = getBibIdFromUrl();
    const libraryDomain = getLibraryDomain();
    if (!bibId || !libraryDomain) {
      showToast('Open a BiblioCommons title record first.', 'error');
      return { ok: false, reason: 'not-on-record-page' };
    }

    const state = readStateBlob();
    const brief = state ? extractRecordBrief(state, bibId) : null;
    if (!brief || !brief.title) {
      showToast("Couldn't read the title from the page.", 'error');
      return { ok: false, reason: 'no-bib-metadata' };
    }

    const pref = await readPreferredBranch();
    const row = await captureOneBibToTsvRow(libraryDomain, brief, pref);

    const accumulate = await readAccumulateMode();
    let tsv;
    let toastMessage;

    if (accumulate) {
      const existing = await readAccumulatedRows();
      existing.push(row);
      const persisted = await writeAccumulatedRows(existing);
      tsv = existing.join('\n');
      toastMessage = persisted
        ? `Added (${existing.length} ${existing.length === 1 ? 'title' : 'titles'} in list). Paste into Booklister Quick Add → Multiple titles.`
        : 'Copied to clipboard, but the accumulated list could not be saved (storage full?). Paste now to avoid losing it.';
    } else {
      tsv = row;
      toastMessage = 'Copied! Paste into Booklister Quick Add → Multiple titles tab.';
    }

    return writeWithRecovery(tsv, toastMessage);
  }

  async function handleListCapture(bibIdFilter) {
    const libraryDomain = getLibraryDomain();
    if (!libraryDomain) {
      showToast("Couldn't identify the library from this URL.", 'error');
      return { ok: false, reason: 'no-library' };
    }

    let { bibs } = readListPage();
    if (bibs.length === 0) {
      showToast('No titles found on this list page.', 'error');
      return { ok: false, reason: 'empty-list' };
    }

    // Optional filter from the popup's selection UI. The popup owns the
    // order truth: it sends bib IDs in the user's chosen Sort order, and
    // the captured rows must follow it (filtering in page order here
    // would silently undo the popup's Sort dropdown). The no-filter path
    // (context-menu "Capture for Booklister") keeps the curator's page
    // order.
    if (Array.isArray(bibIdFilter) && bibIdFilter.length > 0) {
      const byId = new Map(bibs.map((b) => [b.bibId, b]));
      bibs = bibIdFilter.map((id) => byId.get(id)).filter(Boolean);
      if (bibs.length === 0) {
        showToast('No matching titles found.', 'error');
        return { ok: false, reason: 'no-matches' };
      }
    }

    // Long duration: the capture pipeline runs 5-10s for a typical list,
    // longer for a long one, and this is the instruction telling the user
    // not to tab away — it must stay up while the work runs, not vanish
    // after 1.5s. The confirmation replaces it.
    const minutes = Math.ceil(bibs.length / 100);
    const wait = bibs.length <= 20 ? 'a few seconds' : minutes === 1 ? 'about a minute' : `about ${minutes} minutes`;
    showToast(`Capturing ${bibs.length} titles, this may take ${wait}. Stay on this tab until you see the confirmation.`, 'info', Math.max(10000, bibs.length * 1000));

    const pref = await readPreferredBranch();
    const rows = await mapWithConcurrency(bibs, CAPTURE_CONCURRENCY,
      (b) => captureOneBibToTsvRow(libraryDomain, b, pref));

    const tsv = rows.join('\n');
    const noun = rows.length === 1 ? 'title' : 'titles';
    let successMessage = `Copied ${rows.length} ${noun}. Paste into Booklister Quick Add → Multiple titles tab. Booklister will fit as many as your slots allow.`;

    // A list capture overwrites the clipboard with just these list titles;
    // it deliberately doesn't touch the accumulated list. If the user has
    // one going, say so, so the clipboard swap isn't a surprise. They can
    // re-copy the accumulated list from the popup's Settings tab.
    if (await readAccumulateMode()) {
      const accumulated = await readAccumulatedRows();
      if (accumulated.length > 0) {
        const accNoun = accumulated.length === 1 ? 'title' : 'titles';
        successMessage += ` Your accumulated list of ${accumulated.length} ${accNoun} is still saved.`;
      }
    }
    return writeWithRecovery(tsv, successMessage);
  }

  async function handleCapture() {
    if (isListPage()) return handleListCapture();
    return handleSingleCapture();
  }

  /**
   * Return shallow briefs for the popup's selection UI. Skips the
   * per-book holdings + cover fetches (those run later, only for the
   * books the user actually selects). Cover URL is the raw Syndetics
   * URL; popup's <img> tag loads it directly without the SW proxy
   * (img tags don't need CORS for display).
   */
  function listReply() {
    const { bibs, ...page } = readListPage();
    return {
      bibs: bibs.map((b) => ({
        bibId: b.bibId,
        title: b.title,
        subTitle: b.subTitle,
        author: b.author,
        callNumber: b.fallbackCallNumber,
        coverUrl: b.coverUrl,
      })),
      ...page,
    };
  }

  function handleListPageBibs() {
    const reply = listReply();
    if (reply.bibs.length === 0 && reply.state !== 'more') return { ok: false, reason: 'empty-list' };
    return { ok: true, ...reply };
  }

  /**
   * Return a single shallow brief for the popup's record-page Capture
   * tab preview. Like handleListPageBibs, this skips the holdings +
   * cover fetches; the call number shown is the SSR-state fallback,
   * which the real capture later refines via the holdings API. The
   * preview is just a "this is the book you're about to capture"
   * confirmation, not the final captured data.
   */
  function handleRecordPageBrief() {
    const bibId = getBibIdFromUrl();
    if (!bibId) return { ok: false, reason: 'not-on-record-page' };
    const state = readStateBlob();
    if (!state) return { ok: false, reason: 'no-state' };
    const brief = extractRecordBrief(state, bibId);
    if (!brief || !brief.title) return { ok: false, reason: 'no-bib-metadata' };
    return {
      ok: true,
      brief: {
        bibId: brief.bibId,
        title: brief.title,
        subTitle: brief.subTitle,
        author: brief.author,
        callNumber: brief.fallbackCallNumber,
        coverUrl: brief.coverUrl,
      },
    };
  }

  browser.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'capture') {
      handleCapture().then(sendResponse).catch((err) => {
        console.error('[Booklister Helper] capture failed:', err);
        showToast('Capture failed. Reload the page and try again.', 'error');
        sendResponse({ ok: false, reason: 'exception' });
      });
      return true; // keep channel open for async response
    }
    if (msg?.type === 'capture-selected-bibs') {
      // Popup → fire-and-forget. The popup window has already closed by
      // the time we get here, so there's no sender to respond to.
      handleListCapture(Array.isArray(msg.bibIds) ? msg.bibIds : []).catch((err) => {
        console.error('[Booklister Helper] selected-capture failed:', err);
        showToast('Capture failed. Reload the page and try again.', 'error');
      });
      return false;
    }
    if (msg?.type === 'list-page-bibs') {
      // Synchronous reply: no async work, just read what the page has.
      sendResponse(handleListPageBibs());
      return false;
    }
    if (msg?.type === 'load-next-titles') {
      loadNext(msg.shown).then(sendResponse).catch((err) => {
        console.error('[Booklister Helper] loading more of the list failed:', err);
        sendResponse(null);
      });
      return true;
    }
    if (msg?.type === 'record-page-brief') {
      // Synchronous reply: just read the state blob for the popup's
      // record-page capture preview.
      sendResponse(handleRecordPageBrief());
      return false;
    }
    return false;
  });

  // On script load, check for a stashed capture from a previous tab-switch
  // and re-surface the click-to-copy recovery toast so the user can finish
  // the handoff.
  (async () => {
    const pending = await loadPendingRecovery();
    if (!pending) return;
    showActionToast(
      'Capture ready. Click here to copy to your clipboard.',
      async (toastEl) => {
        const wrote = await writeToClipboard(pending.tsv);
        if (wrote) {
          await clearPendingRecovery();
          if (toastEl) {
            toastEl.style.opacity = '0';
            setTimeout(() => toastEl.remove(), 250);
          }
          showToast(pending.successMessage, 'success');
        } else {
          showToast('Still could not copy. Click the page first, then try again.', 'error');
        }
      },
    );
  })();
})();
