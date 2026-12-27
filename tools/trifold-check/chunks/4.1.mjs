#!/usr/bin/env node
/**
 * Chunk 4.1 acceptance: the title block rebuilt for wrapping
 * (docs/trifold/SPEC.md section 3, PLAN.md 4.1).
 *
 *   - the setting is per format, tri-fold on and bifold off by default,
 *     in a checkbox in the Description box that carries none of the
 *     classes captureStyleGroups() reads; it shows only where the
 *     tri-fold is available, and each format remembers its own value
 *     through Save, the draft reload and Load (a file without it opens
 *     at the defaults)
 *   - with wrapping on, title and author sit beside the cover box (its
 *     right edge plus the 10 px gap), no description text overlaps the
 *     box, and every description line below the box's bottom edge starts
 *     at the block's left edge and runs across the full column, on screen
 *     and in print mode, in the tri-fold and in the bifold
 *   - with it off, every description line starts beside the box, and the
 *     bifold's pages are pixel-identical to the same list with no
 *     ?trifold=1 and to themselves before wrapping was turned on and off
 *   - where the tri-fold is unavailable nothing wraps, the control is
 *     hidden, and Save keeps the file's values
 *   - in a wrapped block: typing below the box, a formatted paste (stays
 *     plain text), undo of both, the toggle itself as one undo step, a
 *     drag across panels, a cover upload by the file input and by a
 *     dropped file, clicks anywhere on the cover box reaching the box,
 *     the floating controls centred on the block, and the phone's
 *     tap-to-edit sheet
 *   - with wrapping on, the tri-fold's left-side controls clear the
 *     neighbouring panel's blocks (A8: middle vs inside left, back vs flap)
 */

import {
  SAMPLE_DESCRIPTIONS, bookEntry, capturePrintMode, captureScreen, comparePng, dragTitle, launchBrowser,
  loadBooklist, makeSolidCovers, measureTitleBlocks, openApp, readTitlePanels, reloadDraft, saveBooklist,
  serveRepo, settle, uploadGenerated,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const PLAIN = '/index.html';
const LIST_SLOTS = 20;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1600, height: 2000 };
const TOL = 0.5;
const near = (a, b, tol = TOL) => Math.abs(a - b) <= tol;

// SPEC.md section 3: the 10 px gap between the cover box and the text,
// and the defaults (tri-fold on, bifold off).
const GAP = 10;
const DEFAULTS = { bifold: false, trifold: true };
// A line below the box "spans the full column": all but a paragraph's
// last line fill at least this share of the block's width (word breaks
// leave the rest).
const FULL_LINE_SHARE = 0.75;
// captureStyleGroups() reads these classes (SPEC.md section 3).
const STYLE_CLASSES = ['font-select', 'font-size-input', 'color-picker', 'bold-toggle', 'italic-toggle', 'line-spacing', 'align-toggle'];

const MAX_DESCRIPTION = SAMPLE_DESCRIPTIONS.reduce((a, b) => (b.length > a.length ? b : a));
const SHORT_DESCRIPTION = SAMPLE_DESCRIPTIONS[0];
// Long descriptions on even titles, short on odd: both kinds in every panel.
const isLong = i => i % 2 === 0;

/** Covers of the three shapes catalogs hold: book, square, wide. */
async function mixedCovers(page) {
  const book = await makeSolidCovers(page, ['#7a1f1f', '#1f5a2a', '#1f3a5f'], { width: 300, height: 450 });
  const square = await makeSolidCovers(page, ['#6b3fa0', '#a0603f'], { width: 400, height: 400 });
  const wide = await makeSolidCovers(page, ['#2f7f7f', '#7f7f2f'], { width: 480, height: 360 });
  return [book[0], square[0], wide[0], book[1], square[1], wide[1], book[2]];
}

/** A list of `count` titles T1..Tn, mixed covers and description lengths. */
function fixture(base, covers, { format, count, wrap }) {
  const state = JSON.parse(JSON.stringify(base));
  state.ui.format = format;
  state.ui.showQr = true;
  state.ui.showBranding = true;
  if (wrap === undefined) delete state.ui.descriptionWrap;
  else state.ui.descriptionWrap = wrap;
  state.books = Array.from({ length: LIST_SLOTS }, (_, i) => (i < count
    ? { ...bookEntry(i, { title: `T${i + 1}`, cover: covers[i % covers.length] }),
      description: isLong(i) ? MAX_DESCRIPTION : SHORT_DESCRIPTION }
    : { ...base.books[i] }));
  return state;
}

const switchTo = async (page, format) => {
  await page.evaluate(f => document.querySelector(`input[name="booklist-format"][value="${f}"]`).click(), format);
  await settle(page, 300);
};
const openStylingTab = async page => {
  await page.locator('.tab-btn[aria-controls="tab-text-styling"]').click();
  await settle(page, 200);
};
/** A real click on the checkbox (the undo step is taken on mousedown). */
const clickWrap = async page => {
  await page.locator('#description-wrap-toggle').click();
  await settle(page, 300);
};
const control = page => page.evaluate(() => {
  const toggle = document.getElementById('description-wrap-toggle');
  const row = document.getElementById('description-wrap-row');
  return {
    exists: !!toggle,
    shown: !!row && !row.hidden && window.getComputedStyle(row).display !== 'none',
    checked: !!toggle && toggle.checked,
  };
});
const wrappedCount = page => page.evaluate(() => document.querySelectorAll('#preview-area .list-item.wraps-description').length);
const clickUndo = async page => { await page.evaluate(() => document.getElementById('btn-undo').click()); await settle(page, 500); };
const clickRedo = async page => { await page.evaluate(() => document.getElementById('btn-redo').click()); await settle(page, 500); };

/**
 * Wrapping geometry of every shown block. `wrapOn`: title and author
 * beside the box, nothing over the box, lines below the box from the
 * block's left edge across the column. Off: every line beside the box.
 */
function checkGeometry(blocks, { wrapOn, label }) {
  const bad = [];
  let wrappedBelow = 0;
  for (const b of blocks) {
    const col = b.box.right + GAP;
    if (b.wraps !== wrapOn) bad.push(`${b.title}: wraps-description ${b.wraps}`);
    for (const [name, f] of [['title', b.titleBox], ['author', b.authorBox]]) {
      if (f.left < col - TOL) bad.push(`${b.title}: ${name} starts at ${f.left}, before ${col}`);
    }
    const below = b.lines.filter(l => l.top >= b.box.bottom - TOL);
    for (const l of b.lines) {
      if (l.right > b.block.right + TOL) bad.push(`${b.title}: a line ends at ${l.right}, past the block (${b.block.right})`);
      const besideBox = l.top < b.box.bottom - TOL;
      if (besideBox && l.left < col - TOL) bad.push(`${b.title}: a line at ${l.top} overlaps the cover box (starts ${l.left})`);
      if (!wrapOn && !near(l.left, col)) bad.push(`${b.title}: line at ${l.top} starts at ${l.left}, not beside the box (${col})`);
      if (wrapOn && besideBox && !near(l.left, col)) bad.push(`${b.title}: line at ${l.top} beside the box starts at ${l.left}, not ${col}`);
    }
    if (wrapOn && below.length) {
      wrappedBelow++;
      below.forEach((l, i) => {
        if (!near(l.left, b.block.left)) bad.push(`${b.title}: line below the box starts at ${l.left}, not the block's left ${b.block.left}`);
        if (i < below.length - 1 && l.right - l.left < FULL_LINE_SHARE * b.block.width) {
          bad.push(`${b.title}: line below the box is ${(l.right - l.left).toFixed(1)} of ${b.block.width} px wide`);
        }
      });
    }
  }
  check(bad.length === 0, `${label}: ${wrapOn ? 'title and author beside the box, lines below it across the whole block' : 'every description line beside the box'} (${blocks.length} blocks)`,
    bad.slice(0, 5).join('; '));
  return wrappedBelow;
}

const { server, origin } = await serveRepo(8748);
const browser = await launchBrowser();

try {
  // ---------------------------------------------------------------------
  // Desktop, tri-fold available.
  // ---------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: DESKTOP });

    // The control and its defaults.
    let c = await control(page);
    check(c.exists && c.shown && !c.checked && await wrappedCount(page) === 0,
      'fresh page (bifold): the wrap checkbox shows, unchecked, and no block wraps', JSON.stringify(c));
    const placement = await page.evaluate(classes => {
      const toggle = document.getElementById('description-wrap-toggle');
      const row = document.getElementById('description-wrap-row');
      const group = toggle.closest('[data-style-group]');
      const offenders = [row, ...row.querySelectorAll('*')].filter(el => classes.some(k => el.classList.contains(k)));
      return { group: group && group.dataset.styleGroup, offenders: offenders.length };
    }, STYLE_CLASSES);
    check(placement.group === 'desc' && placement.offenders === 0,
      'the checkbox sits in the Description box and carries none of captureStyleGroups()\'s classes', JSON.stringify(placement));
    await switchTo(page, 'trifold');
    c = await control(page);
    check(c.checked && await wrappedCount(page) === LIST_SLOTS, 'switching to the tri-fold: checked, all 20 blocks wrap', JSON.stringify(c));
    const fresh = await saveBooklist(page);
    check(JSON.stringify(fresh.ui.descriptionWrap) === JSON.stringify(DEFAULTS),
      'Save writes ui.descriptionWrap { bifold: false, trifold: true } by default', JSON.stringify(fresh.ui.descriptionWrap));

    // An 18-title tri-fold with mixed covers and description lengths.
    const covers = await mixedCovers(page);
    await loadBooklist(page, fixture(fresh, covers, { format: 'trifold', count: 18 }), 'wrap-18.booklist');
    c = await control(page);
    check(c.checked, 'a file without the setting opens the tri-fold wrapped', JSON.stringify(c));

    for (const printMode of [false, true]) {
      const blocks = await measureTitleBlocks(page, { printMode });
      const n = checkGeometry(blocks, { wrapOn: true, label: `tri-fold, wrap on, ${printMode ? 'print mode' : 'screen'}` });
      const longShown = blocks.filter(b => isLong(Number(b.title.slice(1)) - 1)).length;
      check(n === longShown && n > 0, `tri-fold, ${printMode ? 'print mode' : 'screen'}: every ~293-character description runs under its box (${n} of ${longShown})`);
    }

    // A8: the left-side controls clear the neighbouring panel's blocks.
    {
      const blocks = await measureTitleBlocks(page);
      for (const [mine, neighbour] of [['inside-middle-panel', 'inside-left-panel'], ['back-cover-panel', 'flap-panel']]) {
        const reach = Math.max(...blocks.filter(b => b.panel === neighbour).map(b => b.block.right));
        const clear = Math.min(...blocks.filter(b => b.panel === mine).map(b => b.controls.left));
        check(clear >= reach, `${mine}'s controls clear ${neighbour}'s blocks (${(clear - reach).toFixed(1)} px)`, `controls from ${clear}, blocks to ${reach}`);
      }
      const offCentre = blocks.filter(b => !near(b.controls.top + b.controls.height / 2, b.block.top + b.block.height / 2, 1));
      check(offCentre.length === 0, 'the floating controls stay centred on every wrapped block', offCentre.map(b => b.title).join(', '));
    }

    // Off in the tri-fold: one undo step, redo, and the column again.
    await openStylingTab(page);
    await clickWrap(page);
    c = await control(page);
    check(!c.checked && await wrappedCount(page) === 0, 'unchecking stops every tri-fold block wrapping', JSON.stringify(c));
    checkGeometry(await measureTitleBlocks(page), { wrapOn: false, label: 'tri-fold, wrap off' });
    await clickUndo(page);
    c = await control(page);
    // The Load cleared the undo history, so the toggle was its only step.
    const undoLeft = await page.evaluate(() => !document.getElementById('btn-undo').disabled);
    check(c.checked && await wrappedCount(page) > 0 && !undoLeft, 'one undo turns wrapping back on, and it was a single step',
      JSON.stringify({ ...c, undoLeft }));
    await clickRedo(page);
    c = await control(page);
    check(!c.checked && await wrappedCount(page) === 0, 'redo turns it off again', JSON.stringify(c));

    // Each format remembers its own value.
    await switchTo(page, 'bifold');
    c = await control(page);
    check(!c.checked && await wrappedCount(page) === 0, 'bifold: still its own default (off) after the tri-fold was turned off', JSON.stringify(c));
    await clickWrap(page);
    check((await control(page)).checked, 'bifold: turned on');
    for (const printMode of [false, true]) {
      checkGeometry(await measureTitleBlocks(page, { printMode }), { wrapOn: true, label: `bifold, wrap on, ${printMode ? 'print mode' : 'screen'}` });
    }
    await switchTo(page, 'trifold');
    c = await control(page);
    check(!c.checked && await wrappedCount(page) === 0, 'tri-fold: back to its own value (off), not the bifold\'s', JSON.stringify(c));
    let saved = await saveBooklist(page);
    check(JSON.stringify(saved.ui.descriptionWrap) === JSON.stringify({ bifold: true, trifold: false }),
      'Save writes each format\'s own value', JSON.stringify(saved.ui.descriptionWrap));
    await reloadDraft(page, { format: 'trifold' });
    c = await control(page);
    check(!c.checked && await wrappedCount(page) === 0, 'reload (draft): the tri-fold is still off', JSON.stringify(c));
    await switchTo(page, 'bifold');
    c = await control(page);
    check(c.checked && await wrappedCount(page) > 0, 'reload (draft): the bifold is still on', JSON.stringify(c));
    saved = await saveBooklist(page);
    check(JSON.stringify(saved.ui.descriptionWrap) === JSON.stringify({ bifold: true, trifold: false }),
      'reload (draft): Save still writes both values', JSON.stringify(saved.ui.descriptionWrap));
    await loadBooklist(page, fixture(fresh, covers, { format: 'trifold', count: 18, wrap: { bifold: true, trifold: false } }), 'wrap-saved.booklist');
    check(!(await control(page)).checked && await wrappedCount(page) === 0, 'Load: a file with the tri-fold off opens unwrapped');
    await loadBooklist(page, fixture(fresh, covers, { format: 'trifold', count: 18 }), 'wrap-default.booklist');
    check((await control(page)).checked && await wrappedCount(page) > 0, 'Load: a file without the setting opens at the tri-fold default (on)');
    await switchTo(page, 'bifold');
    check(!(await control(page)).checked && await wrappedCount(page) === 0, 'Load: ...and the bifold default (off)');
    await switchTo(page, 'trifold');

    // Editing a wrapped block.
    const descOf = (n, from) => from.books.find(b => b.title === `T${n}`).description;
    // Typing below the box: click the end of T1's last line (under the box).
    const target = await page.evaluate(() => {
      const item = Array.from(document.querySelectorAll('#inside-left-panel > .list-item')).find(i => i.querySelector('.title-field').innerText.trim() === 'T1');
      const box = item.querySelector('.cover-uploader').getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(item.querySelector('.description-field'));
      const rects = Array.from(range.getClientRects()).filter(r => r.width);
      const last = rects[rects.length - 1];
      return { x: last.right - 2, y: last.top + last.height / 2, below: last.top >= box.bottom };
    });
    check(target.below, 'T1\'s last description line sits under its cover box');
    await page.mouse.click(target.x, target.y);
    await page.keyboard.press('End');
    await page.keyboard.type(' Typed under the box.');
    const typedFocus = await page.evaluate(() => document.activeElement?.classList.contains('description-field')
      && document.activeElement.closest('.list-item').querySelector('.title-field').innerText.trim());
    await page.evaluate(() => document.activeElement?.blur());
    await settle(page, 600);
    saved = await saveBooklist(page);
    check(typedFocus === 'T1' && descOf(1, saved) === `${MAX_DESCRIPTION} Typed under the box.`,
      'typing at a line under the box edits that title\'s description', `focus ${typedFocus}, "${descOf(1, saved).slice(-40)}"`);
    await clickUndo(page);
    saved = await saveBooklist(page);
    check(descOf(1, saved) === MAX_DESCRIPTION, 'undo takes the typing back', `"${descOf(1, saved).slice(-40)}"`);

    // A formatted paste lands as plain text.
    const pasted = await page.evaluate(() => {
      const item = Array.from(document.querySelectorAll('#inside-left-panel > .list-item')).find(i => i.querySelector('.title-field').innerText.trim() === 'T3');
      const d = item.querySelector('.description-field');
      d.focus();
      const range = document.createRange(); range.selectNodeContents(d);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      const dt = new window.DataTransfer();
      dt.setData('text/html', '<b>A pasted</b> <i>summary</i> with <span style="color:red">styling</span>, long enough to run past the cover box and under it: one, two, three, four, five, six, seven, eight, nine, ten, eleven, twelve, thirteen, fourteen, fifteen.');
      dt.setData('text/plain', 'A pasted summary with styling, long enough to run past the cover box and under it: one, two, three, four, five, six, seven, eight, nine, ten, eleven, twelve, thirteen, fourteen, fifteen.');
      d.dispatchEvent(new window.ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      const out = { elements: d.querySelectorAll('b, i, span, font').length, text: d.innerText };
      d.blur();
      return out;
    });
    await settle(page, 600);
    saved = await saveBooklist(page);
    check(pasted.elements === 0 && descOf(3, saved).startsWith('A pasted summary with styling,'),
      'a formatted paste into a wrapped description lands as plain text', JSON.stringify(pasted).slice(0, 120));
    const t3 = (await measureTitleBlocks(page)).find(b => b.title === 'T3');
    check(t3.lines.some(l => l.top >= t3.box.bottom - TOL && near(l.left, t3.block.left)), 'the pasted text wraps under the box');
    await clickUndo(page);
    saved = await saveBooklist(page);
    check(descOf(3, saved) === MAX_DESCRIPTION, 'undo takes the paste back');

    // Clicks anywhere on the cover box reach the box, not the description.
    const hits = await page.evaluate(() => {
      const item = document.querySelector('#inside-left-panel > .list-item');
      const up = item.querySelector('.cover-uploader');
      const r = up.getBoundingClientRect();
      const pts = [[0.5, 0.5], [0.04, 0.96], [0.96, 0.96], [0.04, 0.04], [0.96, 0.5]];
      return pts.map(([fx, fy]) => {
        const el = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
        return !!el && el.closest('.cover-uploader') === up;
      });
    });
    check(hits.every(Boolean), 'every point tested on a wrapped block\'s cover box (centre, corners, edge) hits the box', JSON.stringify(hits));

    // Upload through the file input.
    const firstCover = () => page.evaluate(() => document.querySelector('#inside-left-panel > .list-item .cover-uploader img').getAttribute('src'));
    const before = await firstCover();
    await uploadGenerated(page, '#inside-left-panel > .list-item .cover-uploader input[type="file"]', { width: 300, height: 450, label: 'UP', color: '#204060' });
    await page.waitForFunction(prev => document.querySelector('#inside-left-panel > .list-item .cover-uploader img').getAttribute('src') !== prev, before, { timeout: 10000 }).catch(() => {});
    await settle(page, 300);
    const afterUpload = await firstCover();
    check(afterUpload !== before && afterUpload.startsWith('data:'), 'a cover uploaded through a wrapped block\'s box replaces its cover');
    check(await page.evaluate(() => document.querySelector('#inside-left-panel > .list-item').classList.contains('wraps-description')),
      'the block still wraps after the upload');

    // A dropped file: the box lights up, then takes the file.
    const drop = await page.evaluate(async () => {
      const item = document.querySelectorAll('#inside-left-panel > .list-item')[1];
      const up = item.querySelector('.cover-uploader');
      const c = document.createElement('canvas'); c.width = 300; c.height = 300;
      const x = c.getContext('2d'); x.fillStyle = '#994411'; x.fillRect(0, 0, 300, 300);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
      const dt = new window.DataTransfer();
      dt.items.add(new window.File([blob], 'drop.png', { type: 'image/png' }));
      const textDt = new window.DataTransfer(); textDt.setData('text/plain', 'not a file');
      up.dispatchEvent(new window.DragEvent('dragenter', { dataTransfer: textDt, bubbles: true, cancelable: true }));
      const litByText = up.classList.contains('drag-over');
      up.dispatchEvent(new window.DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
      up.dispatchEvent(new window.DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      const lit = up.classList.contains('drag-over');
      const src = up.querySelector('img').getAttribute('src');
      up.dispatchEvent(new window.DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      return { litByText, lit, src, cleared: !up.classList.contains('drag-over') };
    });
    await page.waitForFunction(prev => document.querySelectorAll('#inside-left-panel > .list-item')[1].querySelector('.cover-uploader img').getAttribute('src') !== prev, drop.src, { timeout: 10000 }).catch(() => {});
    await settle(page, 300);
    const droppedSrc = await page.evaluate(() => document.querySelectorAll('#inside-left-panel > .list-item')[1].querySelector('.cover-uploader img').getAttribute('src'));
    check(!drop.litByText && drop.lit && drop.cleared, 'a file dragged over a wrapped block\'s box lights it (a text drag does not)', JSON.stringify({ ...drop, src: undefined }));
    check(droppedSrc !== drop.src && droppedSrc.startsWith('data:'), 'a file dropped on a wrapped block\'s box becomes its cover');

    // Drag T1 from the inside left over the middle's second block.
    const order = async () => {
      const panels = await readTitlePanels(page);
      return ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'].flatMap(id => panels[id]).map(b => b.title);
    };
    const beforeDrag = await order();
    await page.mouse.move(0, 0);
    const mid = await dragTitle(page, '#inside-left-panel > .list-item:nth-child(1)', '#inside-middle-panel > .list-item:nth-child(2)');
    const afterDrag = await order();
    const moved = afterDrag.indexOf('T1');
    const rest = arr => arr.filter(t => t !== 'T1');
    check(moved > 0 && JSON.stringify(rest(afterDrag)) === JSON.stringify(rest(beforeDrag)) && mid.ghost?.panel === 'inside-middle-panel',
      `dragging a wrapped block to the middle panel moves it (now ${moved + 1}) and keeps the rest in order`,
      `ghost ${JSON.stringify(mid.ghost)}, ${afterDrag.slice(0, 8).join(',')}`);
    check(await wrappedCount(page) === LIST_SLOTS, 'every block still wraps after the drag');
    checkGeometry(await measureTitleBlocks(page), { wrapOn: true, label: 'tri-fold after the drag' });

    check(errors.length === 0, 'no page errors (tri-fold available)', errors.join(' | '));
    await context.close();
  }

  // ---------------------------------------------------------------------
  // Bifold with wrapping off: identical with and without ?trifold=1, and
  // after wrapping was turned on and off again.
  // ---------------------------------------------------------------------
  {
    const a = await openApp(browser, origin, { path: TRIFOLD, viewport: DESKTOP });
    const base = await saveBooklist(a.page);
    const covers = await mixedCovers(a.page);
    const state = fixture(base, covers, { format: 'bifold', count: 13 });
    await loadBooklist(a.page, state, 'bifold-13.booklist');
    const shotsA = { screen: await captureScreen(a.page), print: await capturePrintMode(a.page) };
    await openStylingTab(a.page);
    await clickWrap(a.page);
    check(await wrappedCount(a.page) === 15, 'bifold: wrapping on reaches its 15 blocks');
    await clickWrap(a.page);
    const shotsA2 = { screen: await captureScreen(a.page), print: await capturePrintMode(a.page) };

    const b = await openApp(browser, origin, { path: PLAIN, viewport: DESKTOP });
    await loadBooklist(b.page, state, 'bifold-13.booklist');
    const shotsB = { screen: await captureScreen(b.page), print: await capturePrintMode(b.page) };

    for (const kind of ['screen', 'print']) {
      for (const id of ['print-page-1', 'print-page-2']) {
        const r1 = await comparePng(a.page, shotsB[kind][id], shotsA[kind][id]);
        check(r1.same, `bifold, wrap off, ${kind} ${id}: identical with and without ?trifold=1`, `${r1.diffPixels} px differ`);
        const r2 = await comparePng(a.page, shotsA[kind][id], shotsA2[kind][id]);
        check(r2.same, `bifold, ${kind} ${id}: identical after wrapping was turned on and off`, `${r2.diffPixels} px differ`);
      }
    }

    // Unavailable: nothing wraps, no control, Save keeps the file's values.
    const both = { bifold: true, trifold: true };
    await loadBooklist(b.page, fixture(base, covers, { format: 'bifold', count: 13, wrap: both }), 'wrap-on.booklist');
    const cb = await control(b.page);
    check(!cb.shown && await wrappedCount(b.page) === 0,
      'without the tri-fold, a file with the bifold\'s wrap on renders unwrapped and shows no control', JSON.stringify(cb));
    const keptB = await saveBooklist(b.page);
    check(JSON.stringify(keptB.ui.descriptionWrap) === JSON.stringify(both), '...and Save keeps the file\'s values', JSON.stringify(keptB.ui.descriptionWrap));
    const fresh = await openApp(browser, origin, { path: PLAIN, viewport: DESKTOP });
    check(!(await control(fresh.page)).shown, 'without the tri-fold, a fresh page shows no wrap control');

    check(a.errors.length === 0 && b.errors.length === 0 && fresh.errors.length === 0, 'no page errors (bifold)', [...a.errors, ...b.errors, ...fresh.errors].join(' | '));
    await a.context.close();
    await b.context.close();
    await fresh.context.close();
  }

  // ---------------------------------------------------------------------
  // Phone: the tap-to-edit sheet edits a wrapped block.
  // ---------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: PHONE });
    const base = await saveBooklist(page);
    const covers = await mixedCovers(page);
    await loadBooklist(page, fixture(base, covers, { format: 'trifold', count: 18 }), 'phone-18.booklist');
    await page.locator('.mobile-view-btn[data-view="preview"]').click();
    await settle(page, 400);
    // Tap T1's description where it runs under the box.
    const tap = await page.evaluate(() => {
      const item = Array.from(document.querySelectorAll('#inside-left-panel > .list-item')).find(i => i.querySelector('.title-field').innerText.trim() === 'T1');
      item.scrollIntoView({ block: 'center' });
      const box = item.querySelector('.cover-uploader').getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(item.querySelector('.description-field'));
      const below = Array.from(range.getClientRects()).filter(r => r.width && r.top >= box.bottom);
      const r = below[0];
      return r ? { x: r.left + Math.min(r.width / 2, 20), y: r.top + r.height / 2, wraps: item.classList.contains('wraps-description') } : null;
    });
    check(!!tap && tap.wraps, 'phone: T1 wraps under its box in the tri-fold');
    if (tap) {
      await page.mouse.click(tap.x, tap.y);
      await settle(page, 300);
      const sheet = await page.evaluate(() => ({
        open: document.getElementById('book-edit-modal').style.display === 'flex',
        title: document.getElementById('book-edit-title').value,
        description: document.getElementById('book-edit-description').value,
      }));
      check(sheet.open && sheet.title === 'T1' && sheet.description === MAX_DESCRIPTION,
        'phone: tapping the text under the box opens T1\'s sheet with its description', JSON.stringify({ ...sheet, description: sheet.description.slice(0, 30) }));
      await page.locator('#book-edit-description').fill('Edited in the sheet, and long enough to run under the cover box once it passes the bottom edge of the box: one, two, three, four, five, six, seven.');
      await page.locator('#book-edit-save-btn').click();
      await settle(page, 400);
      const after = await page.evaluate(() => {
        const item = Array.from(document.querySelectorAll('#inside-left-panel > .list-item')).find(i => i.querySelector('.title-field').innerText.trim() === 'T1');
        return { text: item.querySelector('.description-field').innerText, wraps: item.classList.contains('wraps-description') };
      });
      check(after.text.startsWith('Edited in the sheet') && after.wraps, 'phone: the sheet\'s edit shows in the block, which still wraps', JSON.stringify(after).slice(0, 100));
    }
    check(errors.length === 0, 'no page errors (phone)', errors.join(' | '));
    await context.close();
  }
} catch (err) {
  failures++;
  console.log(`FAIL script error: ${err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : err}`);
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `4.1: ${failures} check(s) failed` : '4.1: all checks passed');
process.exit(failures ? 1 : 0);
