#!/usr/bin/env node
/**
 * Chunk CP-B.3 acceptance: leftovers from CP-B.1's checks (PLAN.md CP-B.3),
 * one section per item (item 7 is a fix in 2.3.mjs):
 *
 *   1. while a PDF is made, both Reset choices and the guided tour do
 *      nothing but say why, and work again afterwards
 *   2. on phones the More menu shows Load, Reset and the tour as disabled
 *      meanwhile, also when the export ends with the menu open
 *   3. "no empty title slots" names the QR / branding toggles only where
 *      they would show the hidden titles, and what it says is true
 *   4. a draft from before the tri-fold with the user's own logo shows
 *      that logo in the tri-fold however late the library config arrives
 *   5. a deleted tri-fold logo (saved as null) stays deleted through a
 *      draft reload, undo and redo
 *   6. in all five tri-fold panels, wrapping on and off: a typed title
 *      prints, unfilled prompts and empty slots do not, and the fit check
 *      measures exactly what the PDF lays out
 */

import {
  LONG_DESCRIPTION, SAMPLE_DESCRIPTIONS, SPEC_LONGEST_DESCRIPTION, TITLE_PANEL_IDS, appByline, bookEntry, buildFixture, capturePdf,
  dispatchLibraryConfig, fitState as fitList, inkLines, launchBrowser, listState, loadBooklist, measureTextLines, openApp, plainByline,
  readFitWarning, readLogo, reloadDraft, saveBooklist, serveRepo, setFieldValue, settle, shapedCovers, withEarlierType,
} from '../lib.mjs';

/** The fit check's lists, in the type they were measured with (more panels too full than in the tool's own). */
const fitState = (...args) => withEarlierType(fitList(...args));

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};
const J = JSON.stringify;
const TRIFOLD = '/index.html?trifold=1';
const TOL = 0.5; // CONFIG.FIT_WARNING_TOLERANCE_PX

const { server, origin } = await serveRepo(8758);
const browser = await launchBrowser();

const pickFormat = async (page, format) => {
  await page.locator(`.format-option:has(input[value="${format}"])`).click();
  await settle(page, 300);
};
const recordNotes = page => page.evaluate(() => {
  const area = document.getElementById('notification-area');
  window.__notes = [];
  new window.MutationObserver(() => window.__notes.push(area.textContent)).observe(area, { childList: true });
});
const takeNotes = page => page.evaluate(() => window.__notes.splice(0));
const exportOver = page => page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
const strip = state => { const s = JSON.parse(J(state)); delete s.savedAt; return J(s); };
/** Read or rewrite one entry of the app's IndexedDB image store. */
const store = (page, key, value) => page.evaluate(({ key, value }) => new Promise((ok, fail) => {
  const open = window.indexedDB.open('booklist-undo-images', 1);
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('images', 'readwrite');
    const req = value === undefined ? tx.objectStore('images').get(key) : tx.objectStore('images').put(value, key);
    tx.oncomplete = () => { open.result.close(); ok(req.result); };
  };
}), { key, value });

async function section(run) {
  try {
    await run();
  } catch (err) {
    failures++;
    console.log(`FAIL script error: ${err && err.stack ? err.stack.split('\n').slice(0, 5).join(' | ') : err}`);
  }
}

try {
  // ---------------------------------------------------------------------
  // 1. Reset and the tour during an export
  // ---------------------------------------------------------------------
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    await recordNotes(page);
    await buildFixture(page);
    await pickFormat(page, 'trifold');
    const saved = await saveBooklist(page);
    await page.evaluate(() => { window.__samePage = true; });
    const seen = {};
    await capturePdf(page, { shrink: 16, beforeCapture: async id => {
      const s = seen[id] = {};
      s.disabled = await page.evaluate(() => ['reset-blank-button', 'tour-button'].map(b => document.getElementById(b).disabled).join());
      // A dialog or tour menu that was already open: press its buttons.
      await takeNotes(page);
      await page.evaluate(() => document.getElementById('reset-clear-content-btn').click());
      s.clear = await takeNotes(page);
      await page.evaluate(() => document.getElementById('reset-everything-btn').click());
      await page.waitForTimeout(400);
      s.all = await takeNotes(page);
      await page.evaluate(() => { window.tour.open(); document.querySelector('.tour-full-btn').click(); });
      await page.waitForTimeout(400);
      s.tour = await takeNotes(page);
      s.touring = await page.evaluate(() => document.body.classList.contains('tour-active') || !!document.querySelector('.tour-panel.visible'));
      s.first = await page.evaluate(() => document.querySelector('#inside-left-panel .title-field').innerText);
    } });
    const NOTE = 'A PDF is being generated. ';
    for (const id of ['print-page-1', 'print-page-2']) {
      const s = seen[id];
      check(s.disabled === 'true,true', `export: as #${id} is captured, Reset and the tour button are disabled`, s.disabled);
      check(J(s.clear) === J([`${NOTE}Reset the list again when it finishes.`]) && J(s.all) === J(s.clear) && s.first === saved.books[0].title,
        'export: both choices of an open Reset dialog are refused, with a notice', J(s));
      check(J(s.tour) === J([`${NOTE}Start the tour again when it finishes.`]) && !s.touring, 'export: so is starting the tour', J(s));
    }
    await exportOver(page);
    await page.waitForTimeout(1800); // past resetToBlank's longest wait before it reloads
    check(await page.evaluate(() => window.__samePage === true) && strip(await saveBooklist(page)) === strip(saved)
      && await store(page, 'tour-backup') === undefined,
    'export: afterwards the page and the list are the same, and no tour backup is left', '');

    // Everything works again.
    check(await page.evaluate(() => !document.getElementById('reset-blank-button').disabled && !document.getElementById('tour-button').disabled)
      && await page.evaluate(() => BooklistApp.enterTourMode()), 'export over: Reset is enabled and the tour starts');
    await page.evaluate(() => BooklistApp.exitTourMode());
    await page.click('#reset-blank-button');
    await page.click('#reset-clear-content-btn');
    await settle(page, 300);
    check((await saveBooklist(page)).books.every(b => b.isBlank), 'export over: Reset clears the list');
    check(errors.length === 0, 'reset and tour: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 2. The phone's More menu during an export
  // ---------------------------------------------------------------------
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 390, height: 844 } });
    const menu = () => page.evaluate(() => ({
      open: !document.getElementById('mobile-more-menu').hidden,
      off: Array.from(document.querySelectorAll('#mobile-more-menu button')).filter(b => b.disabled).map(b => b.textContent.trim()),
      on: Array.from(document.querySelectorAll('#mobile-more-menu button')).filter(b => !b.disabled).map(b => b.textContent.trim()),
      opacity: Array.from(document.querySelectorAll('#mobile-more-menu button:disabled')).map(b => window.getComputedStyle(b).opacity).join(),
      focus: document.activeElement.textContent.trim(),
    }));
    let during;
    await capturePdf(page, { shrink: 16, beforeCapture: async id => {
      if (id !== 'print-page-2') return;
      await page.click('#mobile-more-button');
      during = await menu();
    } });
    check(during.open && J(during.off) === J(['Guided tour', 'Load saved list', 'Reset…']) && J(during.on) === J(['Save list']) && during.opacity === '0.5,0.5,0.5',
      `phone, More during an export: ${during.off.join(', ')} are greyed out and disabled; ${during.on.join(', ')} is not`, J(during));
    check(during.focus === 'Save list', 'phone: the menu opens with the first usable item focused', during.focus);
    await exportOver(page);
    const after = await menu();
    check(after.open && after.off.length === 0 && after.on.length === 4, 'phone: the open menu\'s items come back when the export ends', J(after));
    check(errors.length === 0, 'phone: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 3. The "no empty title slots" advice
  // ---------------------------------------------------------------------
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);
    const message = async () => {
      await page.click('#quickAddBtn');
      await page.click('#quick-add-tab-single');
      await setFieldValue(page, '#quick-add-title', 'New One');
      await setFieldValue(page, '#quick-add-author', 'Jo Smith');
      await page.click('#quick-add-submit-btn');
      const text = await page.locator('#quick-add-error').innerText();
      await page.keyboard.press('Escape');
      return text;
    };
    const shown = () => page.evaluate(() => Array.from(document.querySelectorAll('#preview-area .list-item'))
      .filter(b => b.getClientRects().length).map(b => b.querySelector('.title-field').innerText.trim()));
    const toggles = async on => {
      await page.click('[aria-controls="tab-settings"]').catch(() => {});
      await page.evaluate(on => ['toggle-qr-code', 'toggle-branding'].forEach(id => { const t = document.getElementById(id); if (t.checked !== on) t.click(); }), on);
      await settle(page, 300);
    };
    // Titles 1-13, then 19 and 20: past what either format shows beside
    // the QR code and logo.
    const state = listState(base, covers, { format: 'bifold', count: 20, qr: true, logo: true, description: () => SAMPLE_DESCRIPTIONS[0], byline: appByline });
    for (let i = 13; i < 18; i++) state.books[i] = { ...base.books[i] };
    await loadBooklist(page, state);
    const both = await message();
    check(both === 'No empty title slots. 2 of your titles are hidden in this format. Switch to Tri-fold and turn off the QR / branding toggles to see them, or remove a title first.',
      `bifold hiding only titles 19 and 20: "${both}"`, both);
    await toggles(false);
    const bifold = await shown();
    await pickFormat(page, 'trifold');
    const trifold = await shown();
    check(!bifold.includes('T19') && !bifold.includes('T20') && trifold.includes('T19') && trifold.includes('T20'),
      '...which is so: the toggles alone show neither, the tri-fold without them shows both', J({ bifold, trifold }));
    await toggles(true);
    for (let i = 13; i < 18; i++) state.books[i] = { ...bookEntry(i, { title: `T${i + 1}` }) };
    state.ui.format = 'trifold';
    await loadBooklist(page, state);
    const tri = await message();
    check(tri === 'No empty title slots. 2 of your titles are hidden to make room for the QR code or logo. Remove a title first, or turn off the QR / branding toggles to see them.',
      `tri-fold hiding titles 19 and 20: "${tri}"`, tri);
    await toggles(false);
    check((await shown()).length === 20, '...and there the toggles do show them');
    check(errors.length === 0, 'no empty slots: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 4. and 5. The tri-fold logo in drafts
  // ---------------------------------------------------------------------
  await section(async () => {
    const LOGO = 'assets/img/libraries/test/logo.png';
    const TRI = 'assets/img/libraries/test/logo-trifold.png';
    const CONFIG = { displayName: 'Test Library', brandingImagePath: LOGO, brandingImagePathTrifold: TRI };
    const show = l => J({ ...l, src: (l.src || '').slice(0, 60) });
    // `early` hands over the config before init, so before the draft
    // restore; otherwise the script does it after the restore. (Set in the
    // listener: library-config.js, a module, writes null first.)
    const early = `if (window.localStorage.getItem('test-early-config')) {
      document.addEventListener('DOMContentLoaded', () => {
        window.LIBRARY_CONFIG = ${J(CONFIG)}; window.LIBRARY_ID = 'test';
        window.dispatchEvent(new window.CustomEvent('library-config-ready', { detail: { config: window.LIBRARY_CONFIG } }));
      }, { capture: true, once: true });
    }`;
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, initScript: early });
    const base = await saveBooklist(page);
    const own = (await shapedCovers(page))[2];
    base.books[0] = bookEntry(0);
    base.ui.format = 'trifold';
    const reload = async (draft, isEarly) => {
      await loadBooklist(page, base);
      await settle(page, 700);
      if (draft) await store(page, 'draft', J(draft));
      await page.evaluate(on => (on ? window.localStorage.setItem('test-early-config', '1') : window.localStorage.removeItem('test-early-config')), isEarly);
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#preview-area')?.dataset.format === 'trifold');
      await settle(page, 300);
      const applied = () => page.evaluate(() => document.body.classList.contains('has-library-branding'));
      if (await applied() !== isEarly) throw new Error(`the config was ${isEarly ? 'not ' : ''}applied before the restore`);
      if (!isEarly) await dispatchLibraryConfig(page, CONFIG);
      return readLogo(page);
    };
    const draftWith = images => { const d = JSON.parse(J(base)); delete d.images.brandingTrifold; delete d.images.brandingTrifoldIsLibraryDefault; Object.assign(d.images, images); return d; };
    const usersOwn = l => l.src.startsWith('data:') && l.fallback;
    const libraryTri = l => l.src.endsWith(TRI) && !l.fallback;

    const oldOwn = draftWith({ branding: own, brandingIsLibraryDefault: false });
    const late = await reload(oldOwn, false);
    check(usersOwn(late), 'draft from before the tri-fold, the user\'s own logo, config after the restore: the tri-fold shows the user\'s', show(late));
    // An edit autosaves the draft in today's shape; the next reload must agree.
    await page.evaluate(() => { const t = document.getElementById('list-name-input'); t.focus(); t.value = 'Edited'; t.dispatchEvent(new window.Event('input', { bubbles: true })); });
    await reloadDraft(page, { format: 'trifold' });
    await dispatchLibraryConfig(page, CONFIG);
    const again = await readLogo(page);
    check(await page.evaluate(() => document.getElementById('list-name-input').value) === 'Edited' && usersOwn(again), '...and still does after an edit and another reload', show(again));
    const first = await reload(oldOwn, true);
    check(usersOwn(first), '...as with the config before the restore', show(first));
    await loadBooklist(page, oldOwn);
    const file = await readLogo(page);
    check(usersOwn(file), '...and as a loaded file', show(file));
    for (const [isEarly, when] of [[false, 'after'], [true, 'before']]) {
      const l = await reload(draftWith({ branding: LOGO, brandingIsLibraryDefault: true }), isEarly);
      check(libraryTri(l), `draft from before the tri-fold, the library's logo, config ${when} the restore: the library's tri-fold logo`, show(l));
    }

    // 5. Deleted: saved as brandingTrifoldRemoved. The config is in place
    // (`early` from the last reload), so the draft has the last word.
    const deleted = l => !l.hasImage && !l.fallback;
    await page.evaluate(() => document.querySelector('.branding-delete-btn').click());
    await settle(page, 1300);
    check(deleted(await readLogo(page)), 'set-up: the tri-fold logo deleted, its box empty', show(await readLogo(page)));
    const raw = JSON.parse(await store(page, 'draft'));
    check(raw.images.brandingTrifold === null && raw.images.brandingTrifoldRemoved === true, 'deleted: the draft says so', J([raw.images.brandingTrifold, raw.images.brandingTrifoldRemoved]));
    await reloadDraft(page, { format: 'trifold' });
    check(deleted(await readLogo(page)) && (await saveBooklist(page)).images.brandingTrifold === null, 'deleted: still deleted after a draft reload', show(await readLogo(page)));
    await page.evaluate(() => document.querySelector('#description-wrap-toggle').click());
    await settle(page, 300);
    const step = async id => { await page.evaluate(id => { document.activeElement.blur(); document.getElementById(id).click(); }, id); await settle(page, 500); return readLogo(page); };
    const undone = await step('btn-undo');
    const redone = await step('btn-redo');
    check(deleted(undone) && deleted(redone) && (await saveBooklist(page)).images.brandingTrifold === null, 'deleted: undo and redo of another change keep it deleted', J([show(undone), show(redone)]));
    // Undoing the deletion itself, and redoing it.
    const back = await reload(draftWith({ branding: LOGO, brandingTrifold: TRI }), true);
    await page.evaluate(() => document.querySelector('.branding-delete-btn').click());
    await settle(page, 300);
    const gone = await readLogo(page);
    const undid = await step('btn-undo');
    const redid = await step('btn-redo');
    check(libraryTri(back) && deleted(gone) && libraryTri(undid) && deleted(redid), 'undoing the deletion brings the tri-fold logo back, redoing it deletes it again', J([back, gone, undid, redid].map(show)));
    check(errors.length === 0, 'tri-fold logo in drafts: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 6. Typed titles, empty slots and unfilled prompts in the tri-fold's PDF
  // ---------------------------------------------------------------------
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);
    // Read html2canvas's own copy of each page, which is what the PDF is
    // drawn from, once the app has taken the prompts out of it.
    await page.hover('#export-pdf-button');
    await page.waitForFunction(() => window.html2canvas && window.jspdf, null, { timeout: 60000 });
    await page.evaluate(ids => {
      const real = window.html2canvas;
      window.__copy = {};
      window.html2canvas = (el, opts) => real(el, { ...opts, onclone: doc => {
        opts.onclone?.(doc);
        const css = n => doc.defaultView.getComputedStyle(n);
        for (const id of ids) {
          const panel = doc.getElementById(id);
          if (!el.contains(document.getElementById(id)) || css(panel).display === 'none') continue;
          const cs = css(panel);
          const pieces = Array.from(panel.children).filter(n => css(n).display !== 'none' && css(n).position !== 'absolute');
          pieces.forEach(n => { n.style.flexShrink = '0'; });
          window.__copy[id] = {
            room: panel.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
            need: pieces.reduce((t, n) => t + n.getBoundingClientRect().height, 0),
            blocks: pieces.filter(n => n.classList.contains('list-item')).map(n => ['title', 'author', 'description'].map(f => {
              const field = n.querySelector(`.${f}-field`);
              return css(field).display === 'none' ? null : field.innerText.trim();
            })),
          };
          pieces.forEach(n => { n.style.flexShrink = ''; });
        }
      } });
    }, TITLE_PANEL_IDS);
    const copyOf = async (opts = {}) => {
      await page.evaluate(() => { window.__copy = {}; });
      const pdf = await capturePdf(page, { shrink: 4, ...opts });
      await exportOver(page);
      return { pdf, copy: await page.evaluate(() => window.__copy) };
    };

    const type = async (sel, text) => {
      await page.focus(sel);
      await page.keyboard.insertText(text);
      await page.evaluate(() => document.activeElement.blur());
    };
    const field = (panel, n, name) => `#${panel} > .list-item:nth-child(${n}) .${name}-field`;
    for (const wrap of [true, false]) {
      const w = `wrapping ${wrap ? 'on' : 'off'}`;
      await loadBooklist(page, listState(base, covers, { count: 0, wrap, description: () => '' }));
      // Nothing re-renders the list between the typing and the export.
      for (const [i, panel] of TITLE_PANEL_IDS.entries()) {
        await type(field(panel, 1, 'title'), `Typed Title ${i + 1}`);
        await type(field(panel, 3, 'author'), `By Author Only ${i + 1}`);
      }
      // One typed, then emptied again.
      await type(field('flap-panel', 2, 'title'), 'Gone');
      await page.evaluate(sel => { const f = document.querySelector(sel); f.innerText = ''; f.dispatchEvent(new window.Event('input', { bubbles: true })); }, field('flap-panel', 2, 'title'));
      let lines;
      const { pdf, copy } = await copyOf({ beforeCapture: async id => { if (id === 'print-page-1') lines = await measureTextLines(page); } });
      const wrong = TITLE_PANEL_IDS.filter((panel, i) => J(copy[panel]?.blocks) !== J([[`Typed Title ${i + 1}`, null, null], [null, `By Author Only ${i + 1}`, null]]));
      check(wrong.length === 0, `PDF, ${w}: in all five panels a title and an author line typed into empty slots are in the page, prompts and empty slots are not`, J(wrong.map(p => [p, copy[p]])));
      // And in the picture: ink where a title was typed, none where a
      // prompt stood below it.
      const isPrompt = l => l.field === 'description' || (l.field === 'author' && l.title.startsWith('Typed'));
      let typedInk = Infinity; let promptInk = 0; let prompts = 0;
      for (const id of ['print-page-1', 'print-page-2']) {
        const here = lines.filter(l => l.page === id && l.title.startsWith('Typed') && (l.field === 'title' || isPrompt(l)));
        const ink = await inkLines(page, pdf.pages[id], here);
        here.forEach((l, i) => {
          if (l.field === 'title') typedInk = Math.min(typedInk, ink[i].mass);
          else { prompts++; promptInk = Math.max(promptInk, ink[i].ink); }
        });
      }
      check(typedInk > 50 && prompts >= 10 && promptInk === 0, `PDF image, ${w}: every typed title is drawn (least ${Math.round(typedInk)}), none of the ${prompts} prompt lines under them`, J({ typedInk, promptInk, prompts }));
      const editor = await page.evaluate(sel => document.querySelector(sel).innerText, field('inside-left-panel', 1, 'description'));
      check(editor === '[Enter a brief description here...]', `editor, ${w}: the prompts are still there after the export`, editor);
    }

    // The fit check against that copy: the same panels, by the same amount.
    const noCall = i => `${plainByline(i)} - [Call #]`;
    const PROMPT = '[Enter a brief description here...]';
    const sized = async pt => { await setFieldValue(page, '[data-style-group="desc"] .font-size-input', String(pt)); await settle(page, 300); };
    let warned = 0; let clear = 0;
    for (const [what, state, pt] of [
      ['293-character descriptions, call numbers', fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: appByline }), 11],
      ['293-character descriptions, no call numbers filled in', fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: noCall }), 11],
      ['the same at 12 pt', fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: noCall }), 12],
      ['285 characters, no call numbers, wrapping off', fitState(base, covers, { description: () => SPEC_LONGEST_DESCRIPTION, byline: noCall, wrap: false }), 11],
      ['every other description unfilled, 13 pt', fitState(base, covers, { description: i => (i % 2 ? PROMPT : LONG_DESCRIPTION), byline: noCall }), 13],
      ['the same, wrapping off', fitState(base, covers, { description: i => (i % 2 ? PROMPT : LONG_DESCRIPTION), byline: noCall, wrap: false }), 13],
      ['no descriptions, 24 pt, wrapping off', fitState(base, covers, { description: () => PROMPT, byline: noCall, wrap: false }), 24],
    ]) {
      await loadBooklist(page, state);
      await sized(pt);
      const fit = await readFitWarning(page);
      const { copy } = await copyOf();
      const over = Object.fromEntries(TITLE_PANEL_IDS.map(id => [id, copy[id].need - copy[id].room]));
      const bad = TITLE_PANEL_IDS.filter(id => (over[id] > TOL) !== fit.flagged.includes(id)
        || (over[id] > TOL && Math.abs(over[id] - Number(fit.overPx[id])) > TOL));
      warned += fit.flagged.length; clear += TITLE_PANEL_IDS.length - fit.flagged.length;
      check(bad.length === 0, `fit check, ${what}: warns for exactly the panels too full in the PDF (${TITLE_PANEL_IDS.map(id => `${over[id].toFixed(1)}${fit.flagged.includes(id) ? ' warns' : ''}`).join(', ')} px over)`,
        J({ over, app: fit.overPx, flagged: fit.flagged }));
    }
    check(warned > 0 && clear > 0, `fit check: the cases cover both (${warned} panels warn, ${clear} do not)`);

    // Typing one word into an empty slot changes no field's size, but the
    // block now prints, and four do not fit.
    const three = fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: appByline });
    for (let i = 3; i < 20; i++) three.books[i] = { ...base.books[i] };
    await loadBooklist(page, three);
    await sized(13);
    const beforeTyping = (await readFitWarning(page)).flagged;
    await type(field('inside-left-panel', 4, 'title'), 'One');
    const afterTyping = (await readFitWarning(page)).flagged;
    check(!beforeTyping.length && J(afterTyping) === J(['inside-left-panel']), 'fit check: an empty slot counts from the first title typed into it', J({ beforeTyping, afterTyping }));

    // The check runs while the caret is in a line that holds a prompt.
    await loadBooklist(page, fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: noCall }));
    const author = field('inside-left-panel', 2, 'author');
    const caret = () => page.evaluate(sel => {
      const f = document.querySelector(sel); const s = window.getSelection();
      const r = document.createRange(); r.selectNodeContents(f);
      if (document.activeElement !== f || !f.contains(s.anchorNode)) return -1;
      r.setEnd(s.anchorNode, s.anchorOffset);
      return r.toString().length;
    }, author);
    await page.focus(author);
    await page.evaluate(sel => { const f = document.querySelector(sel); window.getSelection().collapse(f.firstChild, 4); }, author);
    await page.keyboard.type('x');
    await settle(page, 500);
    const at = await caret();
    await page.keyboard.type('y');
    await settle(page, 500);
    const text = await page.evaluate(sel => document.querySelector(sel).innerText.replace(/\u00a0/g, ' '), author);
    const want = noCall(1).slice(0, 4) + 'xy' + noCall(1).slice(4);
    check(at === 5 && await caret() === 6 && text === want && await page.evaluate(() => document.querySelectorAll('.fit-not-printed').length) === 0,
      'fit check: typing beside a prompt keeps the caret and the text', J({ at, text, want }));
    check(errors.length === 0, 'printing what was typed: no page errors', errors.join(' | '));
    await context.close();
  });
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `CP-B.3: ${failures} check(s) failed` : 'CP-B.3: all checks passed');
process.exit(failures ? 1 : 0);
