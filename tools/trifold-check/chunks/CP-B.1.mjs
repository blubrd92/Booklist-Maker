#!/usr/bin/env node
/**
 * Chunk CP-B.1 acceptance: the December review's fixes (PLAN.md CP-B.1),
 * one section per item:
 *
 *   1. while a PDF is made the format switch, undo, redo and Load do
 *      nothing (both pages show the same list), typing still works, and
 *      everything comes back afterwards, after a failed export too, but
 *      never the switch during the tour
 *   2. a switch that hides titles says so once, with live numbers; the
 *      "no empty slots" messages say titles are hidden; without
 *      ?trifold=1 those messages are main's
 *   3, 4. the fit warning's wording, and the export's reminder
 *   5. blank title blocks do not count; a QR blurb that runs into the
 *      title above or the logo below warns, exactly where the page as
 *      printed shows it does
 *   6. a fit check does not stop a smooth scroll
 *   7. a file from before the tri-fold keeps a library's tri-fold logo
 *   8. without ?trifold=1 the Text & Styling boxes are main's height
 *   9. the format switch's focus ring is inside its segment
 *  10. long words stay in the tri-fold's column on phones
 *  11. the preview chip: one tri-fold state per page load, focus kept
 *      when the library list arrives, main's chip size on narrow windows
 */

import {
  LONG_DESCRIPTION, SAMPLE_DESCRIPTIONS, SAMPLE_TITLES, SPEC_LONGEST_DESCRIPTION, appByline, bookEntry,
  buildFixture, capturePdf, dispatchLibraryConfig, fitState, launchBrowser, listState, loadBooklist,
  openApp, readFitWarning, readLogo, saveBooklist, searchFor, serveRepo, setFieldValue, settle, shapedCovers, stubOpenLibrary, withEarlierType,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};
const J = JSON.stringify;

const TRIFOLD = '/index.html?trifold=1';
const TOL = 0.5; // CONFIG.FIT_WARNING_TOLERANCE_PX
const EXPORT_DONE = 'PDF download started. Print at Default or Actual Size scaling for best quality. Fold the front cover in last, so it ends on top.';

// Measured on main (25930cc), Text & Styling tab, px: each style box's
// height and the row under them (this environment's fonts).
const MAIN_STYLE_HEIGHTS = {
  1600: { title: 164.8, author: 164.8, desc: 122.19 },
  390: { title: 185.8, author: 185.8, desc: 143.19 },
};
// Measured on main at 390 px: how much of Generate PDF (123 px) the
// preview chip covers.
const MAIN_CHIP_COVERS = { '': 65, '?library=test': 59 };

const { server, origin } = await serveRepo(8756);
const browser = await launchBrowser();

const pickFormat = async (page, format) => {
  await page.locator(`.format-option:has(input[value="${format}"])`).click();
  await settle(page, 300);
};
/** Keep every message the notification area shows; takeNotes empties the list. */
const recordNotes = page => page.evaluate(() => {
  const area = document.getElementById('notification-area');
  window.__notes = [];
  new window.MutationObserver(() => window.__notes.push(area.textContent)).observe(area, { childList: true });
});
const takeNotes = page => page.evaluate(() => window.__notes.splice(0));
const locks = page => page.evaluate(() => ({
  radios: Array.from(document.querySelectorAll('input[name="booklist-format"]')).map(r => r.disabled).join(),
  undo: document.getElementById('btn-undo').disabled,
  redo: document.getElementById('btn-redo').disabled,
  load: document.getElementById('load-list-button').disabled,
  reset: document.getElementById('reset-blank-button').disabled, // CP-B.3
  tour: document.getElementById('tour-button').disabled,
  format: document.getElementById('preview-area').dataset.format,
  checked: document.querySelector('input[name="booklist-format"]:checked').value,
}));
const strip = state => { const s = JSON.parse(J(state)); delete s.savedAt; return J(s); };

/** One section; an error in it fails that section and the rest still run. */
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
  // 1. Export lock
  // ---------------------------------------------------------------------
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    await recordNotes(page);
    await buildFixture(page);
    await pickFormat(page, 'trifold');
    await settle(page, 1200); // past the 1 s in which two switches are one undo step
    await pickFormat(page, 'bifold');
    await page.evaluate(() => document.getElementById('btn-undo').click()); // so there is something to redo
    await settle(page, 600);
    const before = await locks(page);
    check(before.radios === 'false,false' && !before.undo && !before.redo && !before.load && before.format === 'trifold',
      'export: before it, the switch, undo, redo and Load all work (tri-fold on screen)', J(before));
    const saved = await saveBooklist(page);
    const other = JSON.parse(J(saved));
    other.books.forEach((b, i) => { if (!b.isBlank) b.title = `OTHER ${i + 1}`; });
    other.ui.format = 'bifold';

    const seen = {};
    const meddle = async id => {
      seen[id] = { locks: await locks(page) };
      const label = page.locator('.format-option:has(input[value="bifold"])');
      const box = await label.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.evaluate(() => { document.activeElement.blur(); document.getElementById('btn-undo').click(); });
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+y');
      await page.evaluate(() => document.getElementById('btn-redo').click());
      await page.setInputFiles('#load-list-input', { name: 'other.booklist', mimeType: 'application/json', buffer: Buffer.from(J(other)) });
      await page.waitForTimeout(500);
      seen[id].after = await locks(page);
      seen[id].firstTitle = await page.evaluate(() => document.querySelector('#inside-left-panel .title-field').innerText);
    };
    await capturePdf(page, { shrink: 16, beforeCapture: meddle });
    for (const id of ['print-page-1', 'print-page-2']) {
      const s = seen[id];
      check(s.locks.radios === 'true,true' && s.locks.undo && s.locks.redo && s.locks.load,
        `export: as #${id} is captured, the switch, undo, redo and Load are disabled`, J(s.locks));
      check(s.after.format === 'trifold' && s.after.checked === 'trifold' && s.firstTitle === saved.books[0].title,
        `export: pressing all of them there changes nothing (still the tri-fold, "${s.firstTitle}" first, and the switch agrees)`, J(s));
    }
    await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
    const after = await locks(page);
    check(J(after) === J(before), 'export: afterwards the switch, undo, redo and Load work again, the redo step still there', `${J(before)} -> ${J(after)}`);
    check(strip(await saveBooklist(page)) === strip(saved), 'export: the list is the one it started with', 'saved states differ');

    // Typing stays allowed: typed as page 1 is captured, on page 2.
    const field = '#inside-middle-panel .description-field';
    let onPage2 = '';
    await capturePdf(page, {
      shrink: 16,
      beforeCapture: async id => {
        if (id === 'print-page-1') {
          await page.evaluate(sel => { const d = document.querySelector(sel); d.focus(); window.getSelection().selectAllChildren(d); }, field);
          await page.keyboard.insertText('Typed while the PDF was being made.');
        } else onPage2 = await page.evaluate(sel => document.querySelector(sel).innerText, field);
      },
    });
    await page.evaluate(() => document.activeElement.blur());
    check(onPage2 === 'Typed while the PDF was being made.', 'export: text typed meanwhile is kept and is on the page still to be captured', onPage2);

    // A failed export unlocks too.
    await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
    await takeNotes(page);
    await page.evaluate(() => {
      const real = window.html2canvas;
      window.html2canvas = async () => {
        window.html2canvas = real;
        window.__lockedAtFailure = Array.from(document.querySelectorAll('input[name="booklist-format"]')).every(r => r.disabled);
        throw new Error('planted failure');
      };
      document.getElementById('export-pdf-button').click();
    });
    await page.waitForFunction(() => window.__lockedAtFailure !== undefined && !document.getElementById('export-pdf-button').disabled);
    const failed = await locks(page);
    const failNotes = await takeNotes(page);
    check(await page.evaluate(() => window.__lockedAtFailure) && failed.radios === 'false,false' && !failed.undo && !failed.load && !failed.reset && !failed.tour
      && failNotes.some(n => n.includes('error occurred')),
    'export: a failed export unlocks the switch, undo, Load, Reset and the tour as well', J({ failed, failNotes }));

    // The tour and an export overlapping: whichever ends first must not
    // unlock the switch. (A tour cannot start during an export: CP-B.3.)
    const radiosOff = async () => (await locks(page)).radios === 'true,true';
    check(await page.evaluate(() => BooklistApp.enterTourMode()), 'set-up: the tour starts once no PDF is being made');
    await capturePdf(page, { shrink: 16, beforeCapture: async () => {} });
    await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
    check(await radiosOff(), 'export ending during the tour: the switch stays disabled', J(await locks(page)));
    let stillOff = false;
    await capturePdf(page, { shrink: 16, beforeCapture: async id => {
      if (id === 'print-page-2') { await page.evaluate(() => BooklistApp.exitTourMode()); stillOff = await radiosOff(); }
    } });
    await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
    check(stillOff && !(await radiosOff()), 'the tour ending during an export: the switch stays disabled until the export ends', J({ stillOff, now: await locks(page) }));
    check(errors.length === 0, 'export: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 2. Hidden titles, 3. and 4. fit wording and the export's reminder
  // ---------------------------------------------------------------------
  const noSlots = async page => {
    const out = {};
    await page.click('#quickAddBtn');
    await page.click('#quick-add-tab-multi');
    await setFieldValue(page, '#quick-add-multi-text', 'New One\tSmith, Jo\tFIC');
    await page.click('#quick-add-submit-btn');
    out.multi = await page.locator('#quick-add-multi-error').innerText();
    // setFieldValue, not fill: the modal moves focus a tick after opening
    // or switching tabs, and fill's text would land in the wrong field.
    await page.click('#quick-add-tab-single');
    await setFieldValue(page, '#quick-add-title', 'New One');
    await setFieldValue(page, '#quick-add-author', 'Jo Smith');
    await page.click('#quick-add-submit-btn');
    out.single = await page.locator('#quick-add-error').innerText();
    await page.keyboard.press('Escape');
    await takeNotes(page);
    await searchFor(page, 'anything');
    await page.locator('#results-container .add-to-list-button').first().click();
    out.search = (await takeNotes(page)).pop();
    return out;
  };
  const DOCS = [{ key: '/works/OL1W', title: 'A Searched Title', author_name: ['Jo Smith'] }];
  let eighteen;
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    await stubOpenLibrary(page, DOCS);
    await recordNotes(page);
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);
    const list = (count, extra = {}) => listState(base, covers, { count, qr: true, logo: true, byline: appByline, description: i => SAMPLE_DESCRIPTIONS[i % 5], ...extra });
    eighteen = list(18);
    const load = async state => { await loadBooklist(page, state); await takeNotes(page); };

    const NOTICE_18 = 'The bifold has room for 13 titles. The other 5 are hidden, not deleted. Switch back to Tri-fold to see them.';
    await load(eighteen);
    await pickFormat(page, 'bifold');
    let notes = await takeNotes(page);
    check(J(notes) === J([NOTICE_18]), `switch, 18 titles: one notice, "${notes[0]}"`, J(notes));
    const messages = await noSlots(page);
    const NO_SLOTS_18 = 'No empty title slots. 5 of your titles are hidden in this format. Switch to Tri-fold to see them, or remove a title first.';
    for (const [k, name] of [['multi', 'Quick Add spreadsheet'], ['single', 'Quick Add single title'], ['search', 'search-add']]) {
      check(messages[k] === NO_SLOTS_18, `no empty slot, ${name}: "${messages[k]}"`, `want "${NO_SLOTS_18}"`);
    }
    await takeNotes(page);
    const showing = () => page.evaluate(() => document.getElementById('notification-area').classList.contains('show'));
    await pickFormat(page, 'trifold');
    await pickFormat(page, 'bifold');
    const up = await showing();
    await pickFormat(page, 'trifold');
    notes = await takeNotes(page);
    check(J(notes) === J([NOTICE_18]) && up && !(await showing()), 'switching back: no notice, and the one still up is taken down', J({ notes, up }));

    await pickFormat(page, 'bifold');
    await takeNotes(page);
    await page.evaluate(() => { document.activeElement.blur(); document.getElementById('btn-undo').click(); });
    await settle(page, 500);
    await page.evaluate(() => document.getElementById('btn-redo').click());
    await settle(page, 500);
    notes = await takeNotes(page);
    check((await locks(page)).format === 'bifold' && notes.length === 0, 'undo and redo across the switch: no notice', J(notes));
    await loadBooklist(page, list(18, { format: 'bifold' }));
    notes = await takeNotes(page);
    check(J(notes) === J(['Booklist loaded.']), 'loading an 18-title bifold: only "Booklist loaded."', J(notes));

    for (const [state, want, what] of [
      [list(14), 'The bifold has room for 13 titles. The other one is hidden, not deleted. Switch back to Tri-fold to see it.', '14 titles (one hidden)'],
      [list(20), 'The bifold has room for 13 titles. The other 7 are hidden, not deleted. Switch back to Tri-fold to see 5 of them.', '20 titles, 2 of them hidden behind the QR code and logo already'],
      [list(17, { logo: false }), 'The bifold has room for 14 titles. The other 3 are hidden, not deleted. Switch back to Tri-fold to see them.', '17 titles, QR code only'],
      [list(13), undefined, '13 titles: none hidden, no notice'],
    ]) {
      await load(state);
      await pickFormat(page, 'bifold');
      notes = await takeNotes(page);
      check(J(notes) === J(want ? [want] : []), `switch, ${what}`, J(notes));
    }

    // On the tri-fold itself there is nothing roomier to switch to.
    await load(list(20));
    const tri = await noSlots(page);
    const NO_SLOTS_TRI = 'No empty title slots. 2 of your titles are hidden to make room for the QR code or logo. Remove a title first, or turn off the QR / branding toggles to see them.';
    check(tri.multi === NO_SLOTS_TRI && tri.single === NO_SLOTS_TRI && tri.search === NO_SLOTS_TRI, `no empty slot in a tri-fold holding 20: "${tri.multi}"`, J(tri));
    await load(list(13, { format: 'bifold' }));
    const full = await noSlots(page);
    check(full.multi.startsWith('No empty title slots. Remove a title first or') && full.single.startsWith('No empty title slots left.') && full.search.startsWith('All 13 title slots are full.'),
      'no empty slot, nothing hidden: the messages are as before', J(full));

    // 3 and 4.
    await load(withEarlierType(fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: appByline })));
    const w3 = await readFitWarning(page);
    check(w3.text === 'Text too tight: inside left, inside middle, inside right'
      && w3.title === 'The text is very tight in the inside left, inside middle and inside right panels, and lines may touch when printed. Shorten a description or author line in each until this message clears.',
    `fit warning, three panels: "${w3.text}" / "${w3.title}"`, J(w3));
    const exportNote = async () => { await takeNotes(page); await capturePdf(page, { shrink: 16 }); await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled); return (await takeNotes(page)).pop(); };
    let done = await exportNote();
    check(done === `${EXPORT_DONE} Check the inside left, inside middle and inside right panels before you print. Their text is very tight.`, `export with three tight panels: "${done}"`, done);
    const one = withEarlierType(fitState(base, covers, { description: i => (i < 4 ? LONG_DESCRIPTION : SAMPLE_DESCRIPTIONS[0]), byline: appByline }));
    await load(one);
    const w1 = await readFitWarning(page);
    check(w1.title === 'The text is very tight in the inside left panel, and lines may touch when printed. Shorten a description or author line there until this message clears.' && w1.title === w1.status,
      `fit warning, one panel: "${w1.title}"`, J(w1));
    done = await exportNote();
    check(done === `${EXPORT_DONE} Check the inside left panel before you print. Its text is very tight.`, `export with one tight panel: "${done}"`, done);
    // Exporting right after the change, before the delayed check has run.
    one.books[0].description = 'Short.'; one.books[1].description = 'Short.';
    await load(one);
    done = await exportNote();
    check(done === EXPORT_DONE, 'export with nothing tight: only the message and how to fold', done);

    // 5a. Blank slots: three titles and a blank in the inside left, larger
    // description type. The blocks that print fit; with the blank they do not.
    const blanky = list(3);
    for (let i = 0; i < 3; i++) { blanky.books[i].title = SAMPLE_TITLES[i][0]; blanky.books[i].description = LONG_DESCRIPTION; }
    await load(blanky);
    for (const pt of [13, 16]) {
      await setFieldValue(page, '[data-style-group="desc"] .font-size-input', String(pt));
      await settle(page, 300);
      const w = await readFitWarning(page);
      const need = await page.evaluate(() => {
        const p = document.getElementById('inside-left-panel');
        const area = document.getElementById('preview-area');
        const zoom = area.style.zoom;
        area.style.zoom = 1;
        p.classList.add('fit-measuring');
        const cs = window.getComputedStyle(p);
        const room = p.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        const sum = list => list.reduce((t, x) => t + x.getBoundingClientRect().height, 0);
        const all = Array.from(p.children);
        const out = { room, printed: sum(all.filter(x => x.dataset.isBlank !== 'true')), withBlank: sum(all) };
        p.classList.remove('fit-measuring');
        area.style.zoom = zoom;
        return out;
      });
      const should = need.printed > need.room + TOL;
      check(w.flagged.includes('inside-left-panel') === should && (pt === 13 ? !should && need.withBlank > need.room + TOL : should),
        `blank slot, descriptions at ${pt} pt: ${should ? 'warns' : 'no warning'} (${Math.round(need.printed)} px printed, ${Math.round(need.withBlank)} with the blank, room ${Math.round(need.room)})`,
        J({ flagged: w.flagged, need }));
    }

    // 5b. The QR blurb. The truth is the page as the export leaves it:
    // print mode, zoom 1, blank titles hidden.
    const TEXT = 'Every title on this list is on our shelves now. Scan the code with your phone to see the full list in our online catalog, place a hold, or have a copy sent to your nearest branch. Ask at the desk and we will gladly find you another good read, or suggest an audiobook.';
    const setBlurb = text => page.evaluate(text => {
      const t = document.getElementById('qr-code-text');
      t.innerText = text;
      t.dispatchEvent(new window.Event('input', { bubbles: true }));
    }, text);
    const printedBlurb = () => page.evaluate(() => {
      const area = document.getElementById('preview-area');
      const back = document.getElementById('back-cover-panel');
      const zoom = area.style.zoom;
      const blanks = Array.from(back.querySelectorAll('.list-item[data-is-blank="true"]')).map(el => [el, el.style.display]);
      area.style.zoom = 1;
      area.classList.add('print-mode');
      blanks.forEach(([el]) => { el.style.display = 'none'; });
      const range = document.createRange();
      range.selectNodeContents(document.getElementById('qr-code-text'));
      const text = range.getBoundingClientRect();
      const block = document.getElementById('qr-code-area');
      const shown = Array.from(back.children).filter(el => window.getComputedStyle(el).display !== 'none');
      const at = shown.indexOf(block);
      const cs = window.getComputedStyle(back);
      const panel = back.getBoundingClientRect();
      const above = at > 0 ? shown[at - 1].getBoundingClientRect().bottom : panel.top + parseFloat(cs.paddingTop);
      const next = shown[at + 1];
      const logoEmpty = next && next.id === 'branding-uploader' && !next.classList.contains('has-image');
      const below = next && !logoEmpty ? next.getBoundingClientRect().top : panel.bottom - parseFloat(cs.paddingBottom);
      const out = { above: text.top - above, below: below - text.bottom, block: block.offsetHeight };
      area.classList.remove('print-mode');
      area.style.zoom = zoom;
      blanks.forEach(([el, d]) => { el.style.display = d; });
      return out;
    });
    let flaggedCount = 0;
    let fineCount = 0;
    for (const [what, make] of [
      ['two 285-character titles, QR code and logo', () => list(18, { description: () => SPEC_LONGEST_DESCRIPTION })],
      ['two short titles, QR code and logo', () => list(18, { description: () => SAMPLE_DESCRIPTIONS[0] })],
      ['three 285-character titles, QR code, no logo', () => list(19, { logo: false, description: () => SPEC_LONGEST_DESCRIPTION })],
      ['no titles on the back, QR code and logo', () => list(8, { description: () => SAMPLE_DESCRIPTIONS[0] })],
      ['bifold, two 285-character titles, QR code and logo', () => list(13, { format: 'bifold', description: () => SPEC_LONGEST_DESCRIPTION })],
    ]) {
      const state = make();
      state.images.branding = covers[2];
      await load(state);
      const rows = [];
      let wrong = '';
      for (const n of [100, 175, 205, 236, 268]) {
        await setBlurb(TEXT.slice(0, n).trim());
        const w = await readFitWarning(page);
        const p = await printedBlurb();
        const crosses = Math.min(p.above, p.below) < -TOL;
        const warned = w.flagged.includes('back-cover-panel');
        if (warned) flaggedCount++; else fineCount++;
        rows.push(`${n}: ${Math.min(p.above, p.below).toFixed(1)}${warned ? ' warns' : ''}`);
        if (warned !== crosses || p.block !== 144) wrong += ` ${n} chars ${J(p)} warned ${warned};`;
        if (warned && !w.overPx['back-cover-panel'] && !/Shorten the QR code text there/.test(w.title)) wrong += ` title "${w.title}"`;
      }
      check(!wrong, `QR blurb, ${what}: warns exactly where its text runs out of its space (px of room by length: ${rows.join(', ')}; block 144 px)`, wrong);
    }
    check(flaggedCount > 0 && fineCount > 0, `QR blurb: the cases cover both (${flaggedCount} warn, ${fineCount} do not)`, '');
    // The QR text's own type size changes no box; it must still be caught.
    await load(list(18, { description: () => SPEC_LONGEST_DESCRIPTION }));
    await setBlurb(TEXT.slice(0, 150).trim());
    const small = await readFitWarning(page);
    await setFieldValue(page, '[data-style-group="qr"] .font-size-input', '18');
    const large = await readFitWarning(page);
    check(!small.flagged.length && large.flagged.join() === 'back-cover-panel', 'QR blurb: raising its type size alone brings the warning', J({ small: small.flagged, large: large.flagged }));

    // ---------------------------------------------------------------------
    // 6. A smooth scroll under way when a check runs
    // ---------------------------------------------------------------------
    await page.setViewportSize({ width: 1400, height: 700 });
    for (const zoom of ['0.8', '1.4']) {
      const r = await page.evaluate(async zoom => {
        document.getElementById('preview-area').style.zoom = zoom;
        const m = document.querySelector('.main-content');
        m.scrollTo({ top: 0, behavior: 'instant' });
        await new Promise(f => window.setTimeout(f, 500));
        const target = Math.min(900, m.scrollHeight - m.clientHeight);
        // The check runs FIT_CHECK_DELAY_MS after the change; the scroll
        // starts just before that.
        const d = document.querySelector('#inside-left-panel .description-field');
        d.innerText = `${d.innerText} A line or two more, so that the block grows and the check runs.`;
        d.dispatchEvent(new window.Event('input', { bubbles: true }));
        await new Promise(f => window.setTimeout(f, window.CONFIG.FIT_CHECK_DELAY_MS - 60));
        m.scrollTo({ top: target, behavior: 'smooth' });
        await new Promise(f => window.setTimeout(f, 1800));
        return { target, top: m.scrollTop };
      }, zoom);
      check(r.target > 200 && Math.abs(r.top - r.target) <= 1, `zoom ${zoom}: a smooth scroll that a fit check lands in still arrives (${Math.round(r.top)} of ${Math.round(r.target)} px)`, J(r));
    }
    check(errors.length === 0, 'hidden titles, fit warning and scrolling: no page errors', errors.join(' | '));
    await context.close();
  });
  await section(async () => {
    // Before launch: main's messages, though the file holds 18 titles.
    const { context, page, errors } = await openApp(browser, origin, { path: '/index.html' });
    await stubOpenLibrary(page, DOCS);
    await recordNotes(page);
    await loadBooklist(page, eighteen);
    const m = await noSlots(page);
    check(m.multi === 'No empty title slots. Remove a title first or turn off the QR / branding toggles.'
      && m.single === 'No empty title slots left. Remove a title first, or turn off the QR/branding toggles to free up a slot.'
      && m.search === 'All 13 title slots are full. Please delete one before adding another.',
    'without ?trifold=1 the "no empty slots" messages are main\'s, word for word', J(m));

    // 8. Box heights.
    await page.click('[aria-controls="tab-text-styling"]');
    for (const [width, want] of Object.entries(MAIN_STYLE_HEIGHTS)) {
      await page.setViewportSize({ width: Number(width), height: 1200 });
      await page.waitForTimeout(200);
      if (width === '390') await page.evaluate(() => document.querySelector('.mobile-view-btn[data-view="edit"]').click());
      const got = await page.evaluate(() => Object.fromEntries(['title', 'author', 'desc'].map(g =>
        [g, Math.round(document.querySelector(`[data-style-group="${g}"]`).getBoundingClientRect().height * 100) / 100])));
      check(Object.keys(want).every(g => Math.abs(got[g] - want[g]) < 0.05), `without ?trifold=1, ${width} px: the Title, Author and Description boxes are main's height (${Object.values(got).join(' / ')})`, `want ${J(want)}, got ${J(got)}`);
    }
    check(errors.length === 0, 'without ?trifold=1: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 7. Files from before the tri-fold on a branded instance
  // ---------------------------------------------------------------------
  await section(async () => {
    const LOGO = 'assets/img/libraries/test/logo.png';
    const TRI = 'assets/img/libraries/test/logo-trifold.png';
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    await dispatchLibraryConfig(page, { displayName: 'Test Library', brandingImagePath: LOGO, brandingImagePathTrifold: TRI });
    const base = await saveBooklist(page);
    const own = (await shapedCovers(page))[2];
    base.books[0] = bookEntry(0);
    const triLogo = async edit => {
      const state = JSON.parse(J(base));
      edit(state.images);
      state.ui.format = 'trifold';
      await loadBooklist(page, state);
      return { logo: await readLogo(page), saved: (await saveBooklist(page)).images };
    };
    const old = im => { delete im.brandingTrifold; delete im.brandingTrifoldIsLibraryDefault; };
    let r = await triLogo(old);
    check(r.logo.src.endsWith(TRI) && !r.logo.fallback && r.saved.brandingTrifoldIsLibraryDefault, 'file from before the tri-fold, library logo: the tri-fold shows the library\'s tri-fold logo', J(r.logo));
    r = await triLogo(im => { old(im); im.branding = `https://test.booklister.org/${LOGO}`; });
    check(r.logo.src.endsWith(TRI) && !r.logo.fallback, '...also when the file holds the logo\'s full address', J(r.logo));
    r = await triLogo(im => { im.brandingTrifold = null; im.brandingTrifoldIsLibraryDefault = false; im.brandingTrifoldRemoved = false; });
    check(r.logo.src.endsWith(TRI) && !r.logo.fallback, 'a file saved before the library had a tri-fold logo gets it (A74)', J(r.logo));
    r = await triLogo(im => { im.brandingTrifold = null; im.brandingTrifoldIsLibraryDefault = false; im.brandingTrifoldRemoved = true; });
    check(!r.logo.hasImage && r.saved.brandingTrifold === null && r.saved.brandingTrifoldRemoved === true, 'a deleted tri-fold logo stays deleted in a file', J(r.logo));
    r = await triLogo(im => { old(im); im.branding = own; im.brandingIsLibraryDefault = false; });
    check(r.logo.src.startsWith('data:') && r.logo.fallback && r.saved.brandingTrifold === null, 'an old file with its own uploaded logo: the tri-fold shows that one, not the library\'s', J({ ...r.logo, src: r.logo.src.slice(0, 30) }));
    r = await triLogo(im => { old(im); im.branding = null; });
    check(!r.logo.hasImage && r.saved.brandingTrifold === null, 'an old file with no logo: the tri-fold has none either', J(r.logo));
    check(errors.length === 0, 'branded instance: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 9. Focus ring
  // ---------------------------------------------------------------------
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    await page.click('#list-name-input');
    await page.keyboard.press('Tab');
    for (const [key, format] of [[null, 'bifold'], ['ArrowRight', 'trifold']]) {
      if (key) await page.keyboard.press(key);
      await page.waitForTimeout(300);
      const ring = await page.evaluate(() => {
        const input = document.activeElement;
        const span = input.nextElementSibling;
        const cs = window.getComputedStyle(span);
        return { value: input.value, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`, offset: cs.outlineOffset, background: cs.backgroundColor };
      });
      check(ring.value === format && ring.outline === '2px solid rgb(255, 255, 255)' && ring.offset === '-4px' && ring.background !== 'rgb(255, 255, 255)',
        `focus ring on ${format}: 2 px white, 4 px inside the selected segment`, J(ring));
    }
    const count = await page.evaluate(() => {
      const input = document.querySelector('input[name="collage-cover-count"]:checked');
      document.querySelector('[aria-controls="tab-front-cover"]').click();
      input.focus({ focusVisible: true });
      const cs = window.getComputedStyle(input.nextElementSibling);
      return `${cs.outlineWidth} ${cs.outlineOffset}`;
    });
    check(count === '2px 1px', 'the cover count buttons keep main\'s ring (2 px, 1 px outside)', count);
    check(errors.length === 0, 'focus ring: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 10. Long words on a phone
  // ---------------------------------------------------------------------
  await section(async () => {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 390, height: 844 } });
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);
    const WORDS = ['Donaudampfschifffahrtsgesellschaft', 'www.sonomalibrary.org/booklists/winter-reads-2026', 'Supercalifragilisticexpialidocious', 'Antidisestablishmentarianism'];
    for (const wrap of [true, false]) {
      const state = listState(base, covers, { count: 4, wrap, description: () => SAMPLE_DESCRIPTIONS[0], byline: i => `By ${WORDS[i]}` });
      WORDS.forEach((w, i) => { state.books[i].title = w; });
      await loadBooklist(page, state);
      const over = await page.evaluate(() => {
        const pageEl = document.getElementById('print-page-2');
        const k = pageEl.offsetWidth / pageEl.getBoundingClientRect().width;
        return Array.from(document.querySelectorAll('#inside-left-panel .title-field, #inside-left-panel .author-field')).map(f => {
          const r = document.createRange();
          r.selectNodeContents(f);
          const panel = f.closest('.panel').getBoundingClientRect();
          return Math.round((r.getBoundingClientRect().right - panel.right) * k + 24);
        });
      });
      check(over.length === 8 && over.every(px => px <= 1), `phone, wrapping ${wrap ? 'on' : 'off'}: long words in titles and author lines stay in the column (px past it: ${over.join(', ')})`, 'text runs past the column');
    }
    check(errors.length === 0, 'long words: no page errors', errors.join(' | '));
    await context.close();
  });

  // ---------------------------------------------------------------------
  // 11. The preview chip, on a routed *.pages.dev host
  // ---------------------------------------------------------------------
  await section(async () => {
    const HOST = 'https://abc123.test-project.pages.dev';
    const openPreviewContext = async (viewport, releaseList = Promise.resolve()) => {
      const context = await browser.newContext({ viewport });
      await context.route(`${HOST}/**`, async route => {
        const path = route.request().url().slice(HOST.length).split('?')[0];
        const r = await fetch(origin + (path === '/' ? '/index.html' : path));
        await route.fulfill({ status: r.status, contentType: r.headers.get('content-type') || 'text/plain', body: Buffer.from(await r.arrayBuffer()) });
      });
      await context.route('**://firestore.googleapis.com/**', async route => {
        await releaseList;
        await route.fulfill({
          contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
          body: J({ documents: [{ name: 'x/libraries-public/test', fields: { displayName: { stringValue: 'Test Library' } } }] }),
        });
      });
      await context.route(/gstatic\.com\/firebasejs/, route => route.abort());
      return context;
    };
    const openPreview = async (context, path = '/') => {
      const page = await context.newPage();
      await page.goto(HOST + path);
      await page.waitForSelector('.preview-helper-chip');
      await page.waitForTimeout(300);
      return page;
    };
    const chipState = async page => {
      if (await page.locator('.preview-helper-panel').isHidden()) await page.click('.preview-helper-chip');
      return page.evaluate(() => {
        const input = document.querySelector('.preview-helper-switch');
        return {
          page: !document.getElementById('format-control').hidden,
          on: input.checked,
          chip: document.querySelector('.preview-helper-chip').textContent.includes('tri-fold'),
          why: input.closest('label').querySelector('.preview-helper-option-sub').textContent,
        };
      });
    };
    const agree = s => s.on === s.page && s.chip === s.page;

    const context = await openPreviewContext({ width: 1400, height: 900 });
    const a = await openPreview(context);
    const b = await openPreview(context);
    let s = await chipState(b);
    check(agree(s) && !s.page, 'chip: a fresh preview has the tri-fold off, switch and page agree', J(s));
    await Promise.all([b.waitForEvent('load'), b.click('.preview-helper-toggle')]);
    await b.waitForSelector('.preview-helper-chip');
    s = await chipState(b);
    check(agree(s) && s.page, 'chip: flipping it turns the page and the switch on', J(s));
    s = await chipState(a);
    check(agree(s) && !s.page && s.why === 'turns on when this page reloads',
      `chip: the other open tab still shows itself, off ("${s.why}")`, J(s));

    await context.close();

    // Stay on the leave warning (a fresh browser, nothing stored).
    const staying = await openPreviewContext({ width: 1400, height: 900 });
    const c = await openPreview(staying);
    await chipState(c);
    let dialogs = 0;
    c.on('dialog', d => { dialogs++; d.dismiss(); });
    // The warning shows only until the autosave lands, so edit and flip
    // in one go.
    await c.evaluate(() => {
      const t = document.querySelector('#inside-left-panel .title-field');
      t.innerText = 'Unsaved';
      t.dispatchEvent(new window.Event('input', { bubbles: true }));
      window.setTimeout(() => document.querySelector('.preview-helper-switch').click(), 0);
    });
    await c.waitForTimeout(1200);
    s = await chipState(c);
    check(dialogs === 1 && agree(s) && !s.page && s.why === 'turns on when this page reloads', `chip: after Stay on the leave warning the switch still shows the page ("${s.why}")`, J({ dialogs, s }));
    await c.click('.preview-helper-chip');
    s = await chipState(c);
    check(agree(s) && !s.page, 'chip: ...and when the panel is opened again', J(s));
    await staying.close();

    // Focus when the library list arrives.
    let release;
    const slow = await openPreviewContext({ width: 1400, height: 900 }, new Promise(r => { release = r; }));
    const p = await openPreview(slow, '/');
    await p.focus('.preview-helper-chip');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(100);
    await p.keyboard.press('Tab');
    await p.keyboard.press('Tab');
    const focus = () => p.evaluate(() => document.activeElement.innerText || document.activeElement.className || document.activeElement.tagName);
    const beforeList = await focus();
    release();
    await p.waitForFunction(() => /Test Library/.test(document.querySelector('.preview-helper-panel').textContent));
    const afterList = await focus();
    check(beforeList.startsWith('Public tool') && afterList === beforeList, `chip: the focused option keeps focus when the library list arrives ("${afterList.split('\n')[0]}")`, `${beforeList} -> ${afterList}`);
    await slow.close();

    // The chip's size with the tri-fold on.
    const covers = page => page.evaluate(() => {
      const c = document.querySelector('.preview-helper-chip').getBoundingClientRect();
      const e = document.getElementById('export-pdf-button').getBoundingClientRect();
      return Math.round(Math.max(0, Math.min(c.right, e.right) - Math.max(c.left, e.left)));
    });
    const phone = await openPreviewContext({ width: 390, height: 844 });
    for (const [q, want] of Object.entries(MAIN_CHIP_COVERS)) {
      const page = await openPreview(phone, `/${q ? `${q}&` : '?'}trifold=1`);
      if (q) await dispatchLibraryConfig(page, { displayName: 'Test Library' });
      const px = await covers(page);
      check(px > 0 && px <= want, `chip at 390 px, tri-fold on, ${q || 'public'}: covers ${px} px of Generate PDF (main ${want})`, `${px} px`);
      await page.close();
    }
    await phone.close();
  });
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `CP-B.1: ${failures} check(s) failed` : 'CP-B.1: all checks passed');
process.exit(failures ? 1 : 0);
