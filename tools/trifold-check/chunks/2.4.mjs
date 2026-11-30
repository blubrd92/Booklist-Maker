#!/usr/bin/env node
/**
 * Chunk 2.4 acceptance: switching formats, phone check (docs/trifold/SPEC.md
 * section 4, "Switching formats never deletes a title"; PLAN.md 2.4).
 *
 *   - an 18-title tri-fold switched to the bifold shows 13 (15 with the QR
 *     code and logo off); switched back it shows all 18 in the same order,
 *     and the saved list is the one it started as
 *   - the switched list's autosave survives a reload in between
 *   - Folio's context follows the format (count and limit)
 *   - at 390 px wide the preview's sheet fits the screen in both formats,
 *     the format switch is reachable in the Preview view, and the
 *     tap-to-edit sheet moves titles across tri-fold panel boundaries
 *     with the right "N of M"
 *
 * The tri-fold's front cover uploader is still the bifold's 480 px box in
 * a 354 px panel (6.1 sizes it to 306 x 768), so at 390 px it reaches
 * past the screen's right edge; the fit checks leave it out and pin that
 * it is the only thing that does (decision A9).
 */

import {
  FOLIO_CONTEXT_PROBE, TITLE_PANEL_IDS, bookEntry, launchBrowser, loadBooklist, measurePreviewFit,
  openApp, readFolioContext, readTitlePanels, reloadDraft, saveBooklist, serveRepo, settle,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const LIST_SLOTS = 20;
const PHONE = { width: 390, height: 844 };
const UPLOADER = 'front-cover-uploader';

const names = n => Array.from({ length: n }, (_, i) => `T${i + 1}`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Shown titles in list order (TITLE_PANEL_IDS is the tri-fold's title order;
 *  the bifold's inside left, inside right, back is the same order with the
 *  middle and flap empty). */
const inOrder = panels => TITLE_PANEL_IDS.flatMap(id => panels[id]);

/** An 18-title tri-fold list, QR code and logo on; every title carries its own author and call number, the first five starred. */
function eighteen(base) {
  const state = JSON.parse(JSON.stringify(base));
  state.ui.format = 'trifold';
  state.ui.showQr = true;
  state.ui.showBranding = true;
  state.books = Array.from({ length: LIST_SLOTS }, (_, i) => (i < 18
    ? bookEntry(i, { title: `T${i + 1}`, starred: i < 5 })
    : { ...base.books[i] }));
  return state;
}

const switchTo = async (page, format) => {
  await page.evaluate(f => document.querySelector(`input[name="booklist-format"][value="${f}"]`).click(), format);
  await settle(page, 300);
};
const setToggles = async (page, on) => {
  await page.evaluate(on => {
    for (const id of ['toggle-qr-code', 'toggle-branding']) {
      const box = document.getElementById(id);
      if (box.checked !== on) box.click();
    }
  }, on);
  await settle(page, 300);
};

const { server, origin } = await serveRepo(8744);
const browser = await launchBrowser();

try {
  // ---------------------------------------------------------------------
  // Desktop: the round trip.
  // ---------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, initScript: FOLIO_CONTEXT_PROBE });
    const base = await saveBooklist(page);
    await loadBooklist(page, eighteen(base), 'trifold-18.booklist');
    const before = (await saveBooklist(page)).books;

    let shown = inOrder(await readTitlePanels(page));
    check(same(shown.map(b => b.title), names(18)) && same(shown.map(b => b.number), names(18).map((_, i) => i + 1)),
      'the tri-fold shows 18 titles numbered 1-18', JSON.stringify(shown.map(b => b.title)));
    let ctx = await readFolioContext(page);
    check(ctx && ctx.bookCount === 18 && ctx.maxBooks === 18, "Folio's context in the tri-fold: 18 titles, limit 18", JSON.stringify(ctx));

    // 1. Tri-fold to bifold: 13 with QR code and logo, 15 without.
    await switchTo(page, 'bifold');
    let panels = await readTitlePanels(page);
    shown = inOrder(panels);
    check(same(shown.map(b => b.title), names(13)), 'switched to the bifold: titles 1-13 show', JSON.stringify(shown.map(b => b.title)));
    check(panels['inside-middle-panel'].length === 0 && panels['flap-panel'].length === 0,
      'switched to the bifold: the middle and flap hold no titles');
    ctx = await readFolioContext(page);
    check(ctx && ctx.maxBooks === 13 && ctx.bookCount === 15,
      "Folio's context in the bifold: limit 13, counting the bifold's 15 slots as the bifold does",
      JSON.stringify(ctx));

    await setToggles(page, false);
    shown = inOrder(await readTitlePanels(page));
    check(same(shown.map(b => b.title), names(15)), 'bifold with QR code and logo off: titles 1-15 show', JSON.stringify(shown.map(b => b.title)));
    ctx = await readFolioContext(page);
    check(ctx && ctx.maxBooks === 15 && ctx.bookCount === 15, "Folio's context: 15 of 15", JSON.stringify(ctx));
    await setToggles(page, true);
    shown = inOrder(await readTitlePanels(page));
    check(same(shown.map(b => b.title), names(13)), 'QR code and logo back on: titles 1-13 show again', JSON.stringify(shown.map(b => b.title)));

    // 2. The bifold draft survives a reload, hidden titles and all.
    await reloadDraft(page, { format: 'bifold' });
    const format = await page.evaluate(() => document.querySelector('#preview-area').dataset.format);
    check(format === 'bifold', 'the reloaded draft opens in the bifold', format);
    shown = inOrder(await readTitlePanels(page));
    check(same(shown.map(b => b.title), names(13)), 'after the reload: titles 1-13 show', JSON.stringify(shown.map(b => b.title)));
    const saved = await saveBooklist(page);
    check(saved.books.length === LIST_SLOTS && same(saved.books.slice(0, 18).map(b => b.title), names(18)),
      'after the reload the bifold list still holds titles 14-18', JSON.stringify(saved.books.map(b => b.title)));

    // 3. Back to the tri-fold: all 18, same order, same list.
    await switchTo(page, 'trifold');
    panels = await readTitlePanels(page);
    shown = inOrder(panels);
    check(same(shown.map(b => b.title), names(18)) && same(shown.map(b => b.number), names(18).map((_, i) => i + 1)),
      'back in the tri-fold: all 18 show, numbered 1-18, in the same order', JSON.stringify(shown.map(b => b.title)));
    check(same(panels['flap-panel'].map(b => b.title), ['T13', 'T14', 'T15', 'T16'])
      && same(panels['back-cover-panel'].map(b => b.title), ['T17', 'T18']),
    'titles 13-16 are back in the flap and 17-18 on the back', JSON.stringify([panels['flap-panel'], panels['back-cover-panel']]));
    const after = (await saveBooklist(page)).books;
    check(same(after, before), 'the round trip saves exactly the list it started as (text, keys, stars)',
      after.map((b, i) => (same(b, before[i]) ? '' : `slot ${i + 1}`)).filter(Boolean).join(', '));
    ctx = await readFolioContext(page);
    check(ctx && ctx.bookCount === 18 && ctx.maxBooks === 18, "Folio's context back in the tri-fold: 18 of 18", JSON.stringify(ctx));

    // 4. "Clear content, keep styles" from the bifold blanks the hidden
    // titles too (A6's one exception, kept as is), and undo brings them back.
    await switchTo(page, 'bifold');
    await page.evaluate(() => document.getElementById('reset-clear-content-btn').click());
    await settle(page, 400);
    const cleared = (await saveBooklist(page)).books;
    check(cleared.length === LIST_SLOTS && cleared.every(b => b.isBlank),
      'Clear content in the bifold blanks all 20 slots, hidden titles 16-18 included (A6)',
      JSON.stringify(cleared.filter(b => !b.isBlank).map(b => b.title)));
    await page.evaluate(() => document.getElementById('btn-undo').click());
    await settle(page, 400);
    await switchTo(page, 'trifold');
    shown = inOrder(await readTitlePanels(page));
    check(same(shown.map(b => b.title), names(18)), 'undo brings all 18 back', JSON.stringify(shown.map(b => b.title)));

    check(errors.length === 0, 'desktop: no page errors', errors.join(' | '));
    await context.close();
  }

  // ---------------------------------------------------------------------
  // Phone (390 px): fit, the switch, the tap-to-edit sheet.
  // ---------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: PHONE });
    const base = await saveBooklist(page);
    await loadBooklist(page, eighteen(base), 'trifold-18.booklist');
    await page.locator('.mobile-view-btn[data-view="preview"]').click();
    await settle(page, 400);

    const fits = async label => {
      const fit = await measurePreviewFit(page, { skip: [UPLOADER] });
      check(fit.zoom < 0.4 && fit.pages.every(p => p.left >= 0 && p.right <= fit.clientWidth),
        `${label}: both pages fit the 390 px screen (zoom ${fit.zoom.toFixed(3)})`, JSON.stringify(fit.pages));
      check(fit.overflow.length === 0, `${label}: nothing but the front cover uploader reaches past the screen's edge`,
        fit.overflow.slice(0, 4).join(', '));
      return fit;
    };

    const fit = await fits('tri-fold');
    const all = await measurePreviewFit(page);
    check(all.overflow.length > 0 && all.overflow.every(o => o.startsWith(UPLOADER) || o.includes('placeholder-text')),
      `tri-fold: the front cover uploader still overhangs until 6.1 (scroll width ${all.scrollWidth} of ${fit.clientWidth})`,
      all.overflow.join(', '));

    // Editing is by the sheet in every tri-fold panel.
    const editable = await page.evaluate(() => Array.from(document.querySelectorAll(
      '#inside-middle-panel .editable-field, #flap-panel .editable-field')).filter(f => f.isContentEditable).length);
    check(editable === 0, 'the middle and flap fields are not editable in place at phone width', `${editable} editable`);

    // The format switch sits in the Preview view and can be tapped.
    const tapFormat = async label => {
      await page.locator('.format-option', { hasText: label }).click();
      await settle(page, 300);
    };
    await tapFormat('Bifold');
    let shown = inOrder(await readTitlePanels(page));
    check(same(shown.map(b => b.title), names(13)), 'phone: tapping Bifold shows titles 1-13', JSON.stringify(shown.map(b => b.title)));
    await fits('bifold');
    const bifoldFit = await measurePreviewFit(page);
    check(bifoldFit.scrollWidth === bifoldFit.clientWidth && bifoldFit.overflow.length === 0,
      'bifold: no horizontal scroll at all, as before', `scroll width ${bifoldFit.scrollWidth}, ${bifoldFit.overflow.join(', ')}`);
    await tapFormat('Tri-fold');
    shown = inOrder(await readTitlePanels(page));
    check(same(shown.map(b => b.title), names(18)), 'phone: tapping Tri-fold brings back all 18 in order', JSON.stringify(shown.map(b => b.title)));

    // The sheet: tap a title, read its position, move it.
    const sheet = () => page.evaluate(() => ({
      open: document.getElementById('book-edit-modal').style.display === 'flex',
      title: document.getElementById('book-edit-title').value,
      position: document.getElementById('book-edit-position').textContent,
      up: !document.getElementById('book-edit-up-btn').disabled,
      down: !document.getElementById('book-edit-down-btn').disabled,
    }));
    const tapTitle = async (panel, n) => {
      await page.locator(`#${panel} > .list-item`).nth(n).locator('.list-item-details').click();
      await settle(page, 200);
      return sheet();
    };
    const close = async () => {
      await page.locator('#book-edit-cancel-btn').click();
      await settle(page, 200);
    };
    const titlesIn = async id => (await readTitlePanels(page))[id].map(b => b.title);

    let s = await tapTitle('flap-panel', 0);
    check(s.open && s.title === 'T13' && s.position === '13 of 18', 'tapping the flap\'s first title opens the sheet at "13 of 18"', JSON.stringify(s));
    await page.locator('#book-edit-up-btn').click();
    await settle(page, 200);
    s = await sheet();
    check(s.position === '12 of 18', 'Up moves it to "12 of 18"', s.position);
    check(same(await titlesIn('inside-right-panel'), ['T9', 'T10', 'T11', 'T13'])
      && same(await titlesIn('flap-panel'), ['T12', 'T14', 'T15', 'T16']),
    'title 13 crossed into the inside right; title 12 opens the flap');
    await page.locator('#book-edit-down-btn').click();
    await page.locator('#book-edit-down-btn').click();
    await settle(page, 200);
    s = await sheet();
    check(s.position === '14 of 18' && same(await titlesIn('inside-right-panel'), ['T9', 'T10', 'T11', 'T12'])
      && same(await titlesIn('flap-panel'), ['T14', 'T13', 'T15', 'T16']),
    'Down twice takes it to "14 of 18", back in the flap', `${s.position} ${JSON.stringify(await titlesIn('flap-panel'))}`);
    await close();

    s = await tapTitle('back-cover-panel', 0);
    check(s.title === 'T17' && s.position === '17 of 18', 'the back\'s first title reads "17 of 18"', JSON.stringify(s));
    await page.locator('#book-edit-up-btn').click();
    await settle(page, 200);
    s = await sheet();
    check(s.position === '16 of 18' && same(await titlesIn('flap-panel'), ['T14', 'T13', 'T15', 'T17'])
      && same(await titlesIn('back-cover-panel'), ['T16', 'T18']),
    'Up moves it across the back / flap boundary to "16 of 18"', `${s.position} ${JSON.stringify(await readTitlePanels(page))}`);
    await close();

    s = await tapTitle('back-cover-panel', 1);
    check(s.title === 'T18' && s.position === '18 of 18' && s.up && !s.down, 'the last title reads "18 of 18" with Down disabled', JSON.stringify(s));
    await close();
    s = await tapTitle('inside-left-panel', 0);
    check(s.title === 'T1' && s.position === '1 of 18' && !s.up && s.down, 'the first title reads "1 of 18" with Up disabled', JSON.stringify(s));
    await close();

    // The same sheet in the bifold counts against 13.
    await tapFormat('Bifold');
    s = await tapTitle('back-cover-panel', 2);
    check(s.position === '13 of 13' && !s.down, 'in the bifold the sheet counts against 13 ("13 of 13", Down disabled)', JSON.stringify(s));
    await close();
    await tapFormat('Tri-fold');
    shown = inOrder(await readTitlePanels(page));
    const moved = [...names(11), 'T12', 'T14', 'T13', 'T15', 'T17', 'T16', 'T18'];
    check(same(shown.map(b => b.title), moved),
      'the moves made on the phone survive a switch and back', JSON.stringify(shown.map(b => b.title)));

    check(errors.length === 0, 'phone: no page errors', errors.join(' | '));
    await context.close();
  }

  console.log(failures ? `chunk 2.4: ${failures} check(s) failed` : 'chunk 2.4: all checks pass');
} finally {
  await browser.close();
  server.close();
}

process.exit(failures ? 1 : 0);
