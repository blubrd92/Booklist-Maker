#!/usr/bin/env node
/**
 * Chunk 4.3 acceptance: the fit warning (PLAN.md 4.3; decision A19), on
 * lists in the tri-fold's type until chunk 9.3 (withEarlierType; the new
 * one leaves these lists room), and one list too long for the tool's own.
 *
 *   - the standard lists do not warn: 4.2's fit cases (a) and (b) (the
 *     Magic button's ~285-character ceiling, one-line and "By Name - CALL"
 *     author lines), a mixed 18-title tri-fold with the QR block and
 *     logo, and the bifold regression check's two lists (13 titles with
 *     QR and logo, 15 with neither)
 *   - the overfull fixture, 4.2's (c2) (labelled FIXTURE: unflipped
 *     "Last, First" author lines), warns: the inside left is outlined
 *     and named, over 10 px short, and the toolbar line replaces the hint
 *   - the realistic case (c) (293-character descriptions, "By First Last -
 *     CALL" lines) warns too: the inside left, 4.4 px short, is named
 *   - in every case the panels marked are exactly those 4.2's own
 *     measurement (measureTitleBlocks + panelFit) finds short, and by the
 *     same amount (within 0.5 px); the toolbar line names them, names
 *     first ("Text too tight: inside left, ..."), in title order, and
 *     the whole sentence goes to its title and the screen-reader status
 *   - the sheet does not move: #print-page-1's top is the same before
 *     the warning, while it shows and after it clears, typing at desktop
 *     width and with (c)'s three panels and a five-panel list at 1600,
 *     1100, 900, 800 and 769 px windows; the warning takes the hint's box
 *     (one line from 900 up, wrapping into the hint's two lines below),
 *     and the list name, switch and hint sit where they did before 4.3
 *     (switch centered, hint flush right or on its own row)
 *   - every panel name on the line is whole, and clear of any ellipsis:
 *     (c)'s three and all five, at every width above (A19)
 *   - live: typing a panel full shows the warning, undo clears it; the
 *     measurement does not depend on the preview's zoom, and the check
 *     leaves the zoom and scroll position as it found them
 *   - the bifold warns too (inside left, inside right, back cover) when
 *     overfull, and a switch re-measures in the new format
 *   - it never reaches the PDF: the outline draws on screen (screenshots
 *     with and without it differ) but not in print mode, and the PDF's
 *     page images are identical with and without it; the export still
 *     runs (non-blocking) and the warning is back afterwards
 *   - where the tri-fold is unavailable (no ?trifold=1) nothing warns;
 *     either way the screen-reader status takes no room in the page
 *   - on a phone (390 px) the line shows in the Preview view, as the
 *     whole sentence, wrapped
 */

import {
  LONG_DESCRIPTION, SAMPLE_DESCRIPTIONS, SPEC_LONGEST_DESCRIPTION, appByline, buildFixture,
  capturePdf, captureScreen, comparePng, countPdfPages, fitState as fitList, launchBrowser, listState, loadBooklist,
  measureTitleBlocks, openApp, panelFit, plainByline, readFitWarning, saveBooklist, serveRepo, settle, shapedCovers,
  toolbarBoxes, withEarlierType,
} from '../lib.mjs';

/** Lists in the type their numbers were measured with, whatever the tool starts with; fitList makes one in the tool's own. */
const fitState = (...args) => withEarlierType(fitList(...args));

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const DESKTOP = { width: 1600, height: 2000 };
const PHONE = { width: 390, height: 844 };
// CONFIG.FIT_WARNING_TOLERANCE_PX, and how closely the app's measurement
// must agree with 4.2's.
const TOL = 0.5;
// (c2)'s inside left, pinned in 4.2 as over this.
const HARD_SHORT_PX = 10;
const OWN_TYPE_EXTRA = 'By the thaw she has read it twice, slowly, and told no one at the ferry what it says or who sent it.';
// (c)'s inside left (A18): 4.4 px short.
const C_SHORT_PX = 4.4;
const NAMES = {
  trifold: { 'inside-left-panel': 'inside left', 'inside-middle-panel': 'inside middle', 'inside-right-panel': 'inside right', 'flap-panel': 'flap', 'back-cover-panel': 'back' },
  bifold: { 'inside-left-panel': 'inside left', 'inside-right-panel': 'inside right', 'back-cover-panel': 'back cover' },
};
const ORDER = {
  trifold: ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'],
  bifold: ['inside-left-panel', 'inside-right-panel', 'back-cover-panel'],
};

/** The sentence BookUtils.formatFitWarning builds (SPEC wording pinned here). */
function sentence(names) {
  if (!names.length) return '';
  const [where, each] = names.length === 1
    ? [`the ${names[0]} panel`, 'there']
    : [`the ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} panels`, 'in each'];
  return `The text is very tight in ${where}, and lines may touch when printed. Shorten a description or author line ${each} until this message clears.`;
}

/** The visible line BookUtils.formatFitWarningShort builds: names first. */
function line(names) {
  return names.length ? `Text too tight: ${names.join(', ')}` : '';
}

/**
 * 4.2's measurement (measureTitleBlocks + panelFit), every shown title
 * panel's spare room (negative = short), plus, on the back, the QR block
 * and logo at their own heights from CONFIG.FORMATS (the panel squeezes
 * them when it is too full, so their boxes cannot be read off the page).
 */
async function referenceSpare(page) {
  const by = {};
  for (const b of await measureTitleBlocks(page)) (by[b.panel] ||= []).push(b);
  const out = {};
  for (const [id, bs] of Object.entries(by)) out[id] = panelFit(bs).spare;
  const backPieces = await page.evaluate(() => {
    const layout = window.BookUtils.getBackPanelLayout(document.getElementById('preview-area').dataset.format);
    const shows = el => window.getComputedStyle(el).display !== 'none';
    return (shows(document.getElementById('qr-code-area')) ? layout.qrBlock.heightPx : 0)
      + (shows(document.getElementById('branding-uploader')) ? layout.logoBox.heightPx : 0);
  });
  if (out['back-cover-panel'] != null) out['back-cover-panel'] -= backPieces;
  return out;
}

const fmt = n => (n == null ? 'none' : n.toFixed(1));

/**
 * The warning against 4.2's measurement, for a list just loaded: the
 * panels marked are those short by more than TOL, each by the same
 * amount, every outline draws, and the line names them in title order
 * (or is hidden, with the hint back, when none is short).
 */
async function checkAgainstReference(page, label, format) {
  const spare = await referenceSpare(page);
  const w = await readFitWarning(page);
  const short = ORDER[format].filter(id => spare[id] != null && spare[id] < -TOL);
  const table = ORDER[format].filter(id => spare[id] != null).map(id => `${NAMES[format][id]} ${fmt(-spare[id])}${w.flagged.includes(id) ? ' (warned)' : ''}`).join(', ');
  check(JSON.stringify([...w.flagged].sort()) === JSON.stringify([...short].sort()),
    `${label}: the panels marked are the ones short by over ${TOL} px (px over: ${table})`,
    `marked ${w.flagged.join(', ') || 'none'}, short ${short.join(', ') || 'none'}`);
  const off = w.flagged.filter(id => spare[id] == null || Math.abs(w.overPx[id] + spare[id]) > TOL);
  check(!off.length, `${label}: each marked panel's excess matches 4.2's measurement within ${TOL} px`,
    off.map(id => `${id} app ${w.overPx[id]} vs ${fmt(-spare[id])}`).join('; '));
  const want = sentence(short.map(id => NAMES[format][id]));
  const wantLine = line(short.map(id => NAMES[format][id]));
  if (short.length) {
    check(w.shown && w.text === wantLine && !w.hintShown, `${label}: the toolbar names them, names first, in place of the hint ("${w.text}")`,
      `shown ${w.shown}, hint ${w.hintShown}, text "${w.text}", want "${wantLine}"`);
    check(w.flagged.every(id => w.outline[id]), `${label}: every marked panel is outlined on the sheet`, JSON.stringify(w.outline));
    check(w.status === want && w.title === want, `${label}: the whole sentence goes to the screen-reader status and the line's title ("${want}")`,
      `status "${w.status}", title "${w.title}"`);
  } else {
    check(!w.shown && w.hintShown && w.text === '', `${label}: no warning, the toolbar hint shows`, `shown ${w.shown}, hint ${w.hintShown}, "${w.text}"`);
  }
  return { spare, w };
}

const { server, origin } = await serveRepo(8752);
const browser = await launchBrowser();

try {
  // ---------------------------------------------------------------------
  // Tri-fold: standard lists, the realistic case and the fixture.
  // ---------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: DESKTOP });
    await page.evaluate(() => BooklistApp.resetZoom());
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);

    const cases = [
      { id: 'a', label: `(a) ${SPEC_LONGEST_DESCRIPTION.length} chars, one-line bylines`, description: () => SPEC_LONGEST_DESCRIPTION, byline: plainByline, warns: false },
      { id: 'b', label: `(b) ${SPEC_LONGEST_DESCRIPTION.length} chars, "By Name - CALL" bylines`, description: () => SPEC_LONGEST_DESCRIPTION, byline: appByline, warns: false },
      { id: 'c', label: `(c) ${LONG_DESCRIPTION.length} chars, "By First Last - CALL" bylines (realistic)`, description: () => LONG_DESCRIPTION, byline: appByline, warns: true },
      { id: 'c2', label: `FIXTURE (c2), not a real list: ${LONG_DESCRIPTION.length} chars, "By Last, First - CALL" bylines`, description: () => LONG_DESCRIPTION, warns: true },
    ];
    for (const fc of cases) {
      await loadBooklist(page, fitState(base, covers, fc), `fit-${fc.id}.booklist`);
      await settle(page, 400);
      const { spare, w } = await checkAgainstReference(page, `tri-fold ${fc.label}`, 'trifold');
      if (!fc.warns) {
        check(!w.flagged.length, `tri-fold ${fc.label}: a standard list does not warn`, w.flagged.join(', '));
      } else if (fc.id === 'c') {
        const left = w.overPx['inside-left-panel'];
        check(left != null && Math.abs(left - C_SHORT_PX) <= TOL,
          `tri-fold ${fc.label}: the inside left warns, ${fmt(left)} px over (A18: ${C_SHORT_PX})`, `over ${left}, spare ${fmt(spare['inside-left-panel'])}`);
        check(w.text.includes('inside left'), `tri-fold ${fc.label}: the line names the inside left`, w.text);
      } else {
        const left = w.overPx['inside-left-panel'];
        check(left != null && left > HARD_SHORT_PX,
          `tri-fold ${fc.label}: the inside left warns, over ${HARD_SHORT_PX} px (${fmt(left)})`, `over ${left}`);
      }
    }

    // The same in the type the tool starts with: (c) with a longer
    // description in the first and last title of each panel, a line or two
    // (16 px each) too much.
    await loadBooklist(page, fitList(base, covers, {
      description: i => (i % 4 === 0 || i % 4 === 3 ? `${LONG_DESCRIPTION} ${OWN_TYPE_EXTRA}` : LONG_DESCRIPTION), byline: appByline,
    }), 'own-type.booklist');
    await settle(page, 400);
    const own = await checkAgainstReference(page, "tri-fold in the tool's own type, a line or two too long", 'trifold');
    const over = Object.values(own.w.overPx);
    check(over.length > 0 && Math.min(...over) > 5 && Math.max(...over) < 35, `tri-fold in the tool's own type: a line or two too much, 5 to 35 px (${over.join(', ')})`, JSON.stringify(own.w.overPx));

    // A mixed list: 18 titles, QR block and logo, every sample description.
    await loadBooklist(page, listState(base, covers, {
      count: 18, qr: true, logo: true, byline: appByline,
      description: i => SAMPLE_DESCRIPTIONS[i % SAMPLE_DESCRIPTIONS.length],
    }), 'mixed-18.booklist');
    await settle(page, 400);
    const mixed = await checkAgainstReference(page, 'tri-fold, 18 mixed titles, QR block and logo', 'trifold');
    check(!mixed.w.flagged.length, 'tri-fold, 18 mixed titles, QR block and logo: a standard list does not warn', mixed.w.flagged.join(', '));

    // Live: type the inside left's first description full, then undo.
    await loadBooklist(page, fitState(base, covers, cases[0]), 'live.booklist');
    await settle(page, 400);
    const beforeTyping = await readFitWarning(page);
    const field = '#inside-left-panel > .list-item:first-child .description-field';
    await page.evaluate(sel => {
      const d = document.querySelector(sel);
      d.focus();
      const r = document.createRange(); r.selectNodeContents(d); r.collapse(false);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }, field);
    await page.keyboard.insertText(` ${SPEC_LONGEST_DESCRIPTION}`);
    const typed = await readFitWarning(page);
    check(typed.flagged.includes('inside-left-panel') && typed.shown && typed.text === line(['inside left']),
      `typing a description long: the inside left warns while the field still has focus ("${typed.text}")`, JSON.stringify(typed));
    const stillFocused = await page.evaluate(sel => document.activeElement === document.querySelector(sel), field);
    check(stillFocused, 'typing a description long: the warning does not take focus (non-blocking)', 'focus moved');
    check(typed.sheetTop === beforeTyping.sheetTop && !beforeTyping.shown,
      `typing a description long: the sheet stays put as the warning appears (#print-page-1 top ${beforeTyping.sheetTop} px)`,
      `${beforeTyping.sheetTop} -> ${typed.sheetTop}`);
    await page.evaluate(sel => document.querySelector(sel).blur(), field);
    await page.evaluate(() => document.getElementById('btn-undo').click());
    await settle(page, 300);
    const undone = await readFitWarning(page);
    const undoneText = await page.evaluate(sel => document.querySelector(sel).innerText.trim(), field);
    check(undoneText === SPEC_LONGEST_DESCRIPTION && !undone.flagged.length && !undone.shown && undone.hintShown,
      'undo: the description is back and the warning clears', `text ${undoneText.length} chars, ${JSON.stringify(undone)}`);
    check(undone.sheetTop === beforeTyping.sheetTop, `undo: the sheet stays put as the warning clears (${undone.sheetTop} px)`,
      `${beforeTyping.sheetTop} -> ${undone.sheetTop}`);

    // Zoom: the fixture measures the same at 0.5 and 1.5, and the check
    // leaves the zoom and scroll position alone.
    await loadBooklist(page, fitState(base, covers, cases[3]), 'zoom.booklist');
    await settle(page, 400);
    const atOne = (await readFitWarning(page)).overPx;
    // A short window, so the preview scrolls even at zoom 0.5.
    await page.setViewportSize({ width: 1600, height: 600 });
    for (const z of ['0.5', '1.5']) {
      await page.evaluate(z => { document.getElementById('preview-area').style.zoom = z; }, z);
      const top = await page.evaluate(() => {
        const m = document.querySelector('.main-content');
        m.scrollTop = Math.min(300, m.scrollHeight - m.clientHeight);
        return m.scrollTop;
      });
      await page.evaluate(sel => {
        const d = document.querySelector(sel);
        d.innerText = `${d.innerText.trim()} `;
        d.dispatchEvent(new window.Event('input', { bubbles: true }));
      }, '#inside-middle-panel > .list-item:first-child .description-field');
      const w = await readFitWarning(page);
      const after = await page.evaluate(() => ({ zoom: document.getElementById('preview-area').style.zoom, top: document.querySelector('.main-content').scrollTop }));
      const same = Object.keys(atOne).every(id => Math.abs((w.overPx[id] ?? NaN) - atOne[id]) <= 0.05) && w.flagged.length === Object.keys(atOne).length;
      check(same, `zoom ${z}: the same panels by the same px as at zoom 1 (${JSON.stringify(w.overPx)})`, `zoom 1 ${JSON.stringify(atOne)}`);
      check(after.zoom === z && after.top === top && top > 0, `zoom ${z}: the check leaves the zoom and scroll position (${top} px) as they were`, JSON.stringify(after));
    }
    await page.setViewportSize(DESKTOP);
    await page.evaluate(() => BooklistApp.resetZoom());
    await settle(page, 300);

    // Switch to the bifold and back: the warning re-measures per format.
    await page.locator('.format-option:has(input[value="bifold"])').click();
    await settle(page, 400);
    const bi = await checkAgainstReference(page, 'fixture (c2) switched to the bifold', 'bifold');
    check(!bi.w.flagged.some(id => id === 'flap-panel' || id === 'inside-middle-panel'),
      'switched to the bifold: no tri-fold-only panel stays marked', bi.w.flagged.join(', '));
    await page.locator('.format-option:has(input[value="trifold"])').click();
    await settle(page, 400);
    await checkAgainstReference(page, 'fixture (c2) switched back to the tri-fold', 'trifold');

    // The PDF: the outline shows on screen and nowhere in print.
    const shown = await captureScreen(page);
    const hideStyle = await page.addStyleTag({ content: '.panel.is-overfull::after { display: none !important; }' });
    const hidden = await captureScreen(page);
    const screenDiff = await comparePng(page, hidden['print-page-2'], shown['print-page-2']);
    check(!screenDiff.same && screenDiff.diffPixels > 0, `on screen the outline draws (${screenDiff.diffPixels} px differ without it)`, 'screenshots identical');
    const printOutline = await page.evaluate(() => {
      document.getElementById('preview-area').classList.add('print-mode');
      const out = window.getComputedStyle(document.getElementById('inside-left-panel'), '::after').display;
      document.getElementById('preview-area').classList.remove('print-mode');
      return out;
    });
    check(printOutline === 'none', 'print mode hides the outline (::after display none even with the test style off)', printOutline);
    const pdfWithout = await capturePdf(page);
    await page.evaluate(el => el.remove(), hideStyle);
    await settle(page, 300);
    const before = await readFitWarning(page);
    check(before.flagged.includes('inside-left-panel') && before.outline['inside-left-panel'], 'before the export the inside left is marked and outlined', JSON.stringify(before));
    const pdfWith = await capturePdf(page);
    check(pdfWith.pdfBytes.length > 0 && countPdfPages(pdfWith.pdfBytes) === 2, `an overfull list still exports (non-blocking): ${countPdfPages(pdfWith.pdfBytes)} pages, ${pdfWith.pdfBytes.length} bytes`, 'no PDF');
    for (const id of ['print-page-1', 'print-page-2']) {
      const r = await comparePng(page, pdfWithout.pages[id], pdfWith.pages[id]);
      check(r.same, `the PDF's #${id} is identical with and without the warning (${r.width} x ${r.height})`, `${r.diffPixels} px differ`);
    }
    await settle(page, 300);
    const after = await readFitWarning(page);
    check(after.flagged.includes('inside-left-panel') && after.shown, 'after the export the warning is back', JSON.stringify(after));

    check(errors.length === 0, 'tri-fold: no page errors', errors.join(' | '));
    await context.close();
  }

  // ---------------------------------------------------------------------
  // The sheet does not move when the warning appears or clears, with the
  // longest realistic sentence ((c): three panels), at a desktop width
  // and with narrower main areas (the hint on its own toolbar row; at 800
  // and 769 the switch on its own row too and the hint on two lines); the
  // toolbar items sit where they did before 4.3; every panel name on the
  // line is whole, for (c) and for a five-panel list.
  // ---------------------------------------------------------------------
  const sameBoxes = (a, b) => ['name', 'format', 'hint'].every(k => ['left', 'right', 'top'].every(e => Math.abs(a[k][e] - b[k][e]) < 0.05));
  const boxText = b => ['name', 'format', 'hint'].map(k => `${k} ${b[k].left}-${b[k].right}@${b[k].top}`).join(', ');
  const ALL5 = ORDER.trifold.map(id => NAMES.trifold[id]);
  for (const viewport of [DESKTOP, { width: 1100, height: 1000 }, { width: 900, height: 1000 }, { width: 800, height: 1000 }, { width: 769, height: 1000 }]) {
    const label = `${viewport.width} px window`;
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport });
    await page.evaluate(() => BooklistApp.resetZoom());
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);
    const quiet = { id: 'b', description: () => SPEC_LONGEST_DESCRIPTION, byline: appByline };
    const loud = { id: 'c', description: () => LONG_DESCRIPTION, byline: appByline };
    const three = ['inside left', 'inside middle', 'inside right'];
    await loadBooklist(page, fitState(base, covers, quiet), 'quiet.booklist');
    await settle(page, 400);
    const q = await readFitWarning(page);
    const qBoxes = await toolbarBoxes(page);
    const beforeBoxes = await toolbarBoxes(page, { asBefore: true });
    await loadBooklist(page, fitState(base, covers, loud), 'loud.booklist');
    await settle(page, 400);
    const l = await readFitWarning(page, three);
    const lBoxes = await toolbarBoxes(page);
    await loadBooklist(page, fitState(base, covers, quiet), 'quiet-again.booklist');
    await settle(page, 400);
    const q2 = await readFitWarning(page);
    const want = sentence(three);
    check(!q.shown && l.shown && l.text === line(three) && !q2.shown,
      `${label}: (c) shows the three-panel line, (b) before and after shows none`, JSON.stringify({ q: q.shown, l: l.text, q2: q2.shown }));
    check(l.sheetTop === q.sheetTop && q2.sheetTop === q.sheetTop,
      `${label}: #print-page-1's top stays at ${q.sheetTop} px as the warning appears and clears`,
      `${q.sheetTop} -> ${l.sheetTop} -> ${q2.sheetTop}`);
    check(Math.abs(l.box.top - q.hintBox.top) < 0.01 && Math.abs(l.box.height - q.hintBox.height) < 0.01 && Math.abs(l.box.width - q.hintBox.width) < 0.01,
      `${label}: the warning takes the hint's box (${Math.round(l.box.width)} x ${l.box.height.toFixed(1)} px)`,
      `warning ${JSON.stringify(l.box)}, hint ${JSON.stringify(q.hintBox)}`);
    check(sameBoxes(qBoxes, beforeBoxes) && sameBoxes(lBoxes, beforeBoxes),
      `${label}: the list name, switch and hint sit where they did before 4.3, with and without the warning (${boxText(beforeBoxes)})`,
      `before ${boxText(beforeBoxes)}; now ${boxText(qBoxes)}; warning shown ${boxText(lBoxes)}`);
    // From 900 up the hint is one line, so the warning is; below, the
    // hint wraps to two lines and the warning wraps into the same box.
    const wide = viewport.width >= 900;
    const fitsLines = w => (wide ? w.oneLine : w.lines <= 2);
    const linesText = w => (w.lines === 1 ? 'one line' : `${w.lines} lines`);
    check(fitsLines(l) && three.every(n => l.uncut[n]) && l.title === want,
      `${label}: (c)'s line is ${linesText(l)}${wide ? '' : ' (in the hint\'s two-line box)'}, every panel name whole${l.cut ? ' (cut with an ellipsis)' : ''}, the whole sentence in the title`,
      JSON.stringify({ oneLine: l.oneLine, lines: l.lines, cut: l.cut, uncut: l.uncut, title: l.title }));

    // Five panels, every one too full (two Magic-button descriptions in
    // every title, no QR block or logo).
    const double = `${LONG_DESCRIPTION} ${SPEC_LONGEST_DESCRIPTION}`;
    await loadBooklist(page, listState(base, covers, { count: 20, byline: appByline, description: () => double }), 'five.booklist');
    await settle(page, 400);
    const f = await readFitWarning(page, ALL5);
    const whole = ALL5.filter(n => f.uncut[n]);
    check(ORDER.trifold.every(id => f.flagged.includes(id)) && f.text === line(ALL5) && f.title === sentence(ALL5),
      `${label}: a list too full in all five panels names all five ("${f.text}")`, JSON.stringify({ flagged: f.flagged, text: f.text }));
    check(fitsLines(f) && whole.length === ALL5.length,
      `${label}: the five-panel line is ${linesText(f)}, every name whole${f.cut ? ' (cut with an ellipsis)' : ''}`,
      JSON.stringify({ oneLine: f.oneLine, lines: f.lines, cut: f.cut, uncut: f.uncut }));
    check(f.sheetTop === q.sheetTop, `${label}: the five-panel line does not move the sheet either (${f.sheetTop} px)`, `${q.sheetTop} -> ${f.sheetTop}`);
    check(errors.length === 0, `${label}: no page errors`, errors.join(' | '));
    await context.close();
  }

  // ---------------------------------------------------------------------
  // Bifold (tri-fold available): the regression check's lists, an
  // overfull one.
  // ---------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: DESKTOP });
    await page.evaluate(() => BooklistApp.resetZoom());
    await buildFixture(page, { titles: 13, qr: true, branding: true });
    await checkAgainstReference(page, 'bifold full13 (QR block and logo)', 'bifold');
    const full13 = await readFitWarning(page);
    check(!full13.flagged.length, 'bifold full13: a standard list does not warn', full13.flagged.join(', '));
    check(errors.length === 0, 'bifold full13: no page errors', errors.join(' | '));
    await context.close();
  }
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: DESKTOP });
    await page.evaluate(() => BooklistApp.resetZoom());
    await buildFixture(page, { titles: 15, qr: false, branding: false });
    await checkAgainstReference(page, 'bifold allbooks15 (neither)', 'bifold');
    const all15 = await readFitWarning(page);
    check(!all15.flagged.length, 'bifold allbooks15: a standard list does not warn', all15.flagged.join(', '));

    // Overfull: two Magic-button descriptions back to back in every title.
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);
    const double = `${LONG_DESCRIPTION} ${SPEC_LONGEST_DESCRIPTION}`;
    await loadBooklist(page, listState(base, covers, { format: 'bifold', count: 15, qr: true, logo: true, byline: appByline, description: () => double }), 'bifold-over.booklist');
    await settle(page, 400);
    const { w } = await checkAgainstReference(page, `bifold, every description ${double.length} chars`, 'bifold');
    check(w.text === line(['inside left', 'inside right', 'back cover']),
      'bifold overfull: the line names the inside left, inside right and back cover', w.text);
    check(errors.length === 0, 'bifold: no page errors', errors.join(' | '));

    // ...and where the tri-fold is unavailable, the same list shows nothing.
    const off = await openApp(browser, origin, { path: '/index.html', viewport: DESKTOP });
    await loadBooklist(off.page, listState(base, covers, { format: 'bifold', count: 15, qr: true, logo: true, byline: appByline, description: () => double }), 'bifold-over.booklist');
    await settle(off.page, 400);
    const spare = await referenceSpare(off.page);
    const wo = await readFitWarning(off.page);
    const marks = await off.page.evaluate(() => document.querySelectorAll('[data-fit-over-px]').length);
    check(Object.values(spare).some(v => v < -HARD_SHORT_PX) && !wo.flagged.length && !wo.shown && wo.hintShown && marks === 0 && !wo.status,
      `without ?trifold=1 the same overfull list shows no warning (as booklister.org before launch; least spare ${fmt(Math.min(...Object.values(spare)))} px)`,
      JSON.stringify({ ...wo, marks }));
    check(off.errors.length === 0, 'tri-fold unavailable: no page errors', off.errors.join(' | '));
    // The screen-reader status is a body child, in the body's flex
    // column: it must take no room there, or the whole page moves (a
    // live region's [aria-live] position: relative had put it in the
    // flow and lifted every page 1 px).
    for (const [where, p] of [['tri-fold available', page], ['tri-fold unavailable', off.page]]) {
      const moved = await p.evaluate(() => {
        const top = () => [document.querySelector('.app-header').getBoundingClientRect().top, document.querySelector('.app-container').getBoundingClientRect().height];
        const status = document.getElementById('fit-status');
        const next = status.nextSibling;
        const before = top();
        status.remove();
        const after = top();
        next.parentNode.insertBefore(status, next);
        return { position: window.getComputedStyle(status).position, before, after };
      });
      check(moved.position === 'absolute' && moved.before.every((v, i) => v === moved.after[i]),
        `${where}: the fit status takes no room in the page (header top ${moved.before[0]} px, tool ${moved.before[1]} px tall, with or without it)`,
        JSON.stringify(moved));
    }
    await off.context.close();
    await context.close();
  }

  // ---------------------------------------------------------------------
  // Phone: the line shows in the Preview view.
  // ---------------------------------------------------------------------
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: PHONE });
    const base = await saveBooklist(page);
    const covers = await shapedCovers(page);
    await loadBooklist(page, fitState(base, covers, { description: () => LONG_DESCRIPTION }), 'phone.booklist');
    await page.locator('.mobile-view-btn[data-view="preview"]').click();
    await settle(page, 400);
    const w = await readFitWarning(page);
    const box = await page.evaluate(() => {
      const r = document.getElementById('fit-warning').getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    check(w.shown && w.flagged.includes('inside-left-panel') && box.left >= 0 && box.right <= PHONE.width && box.bottom > box.top,
      `phone preview: the line shows on screen (${Math.round(box.left)}-${Math.round(box.right)} px of ${PHONE.width})`, JSON.stringify({ w, box }));
    // Phones edit in the sheet, not in place, so the whole sentence wraps.
    const fullLines = await page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.getElementById('fit-warning-full'));
      return new Set(Array.from(r.getClientRects()).map(x => Math.round(x.top))).size;
    });
    check(w.fullShown && w.full === w.title && w.full === w.status && fullLines > 1,
      `phone preview: the whole sentence shows in place of the short line, wrapped on ${fullLines} lines (${Math.round(w.box.height)} px tall)`,
      JSON.stringify({ fullShown: w.fullShown, full: w.full, title: w.title, fullLines }));
    check(errors.length === 0, 'phone: no page errors', errors.join(' | '));
    await context.close();
  }
} catch (err) {
  failures++;
  console.log(`FAIL script error: ${err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : err}`);
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `4.3: ${failures} check(s) failed` : '4.3: all checks passed');
process.exit(failures ? 1 : 0);
