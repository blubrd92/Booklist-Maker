#!/usr/bin/env node
/**
 * Chunk 1.3 acceptance: the three-panel sheet (docs/trifold/SPEC.md
 * section 2, PLAN.md 1.3).
 *
 *   - the bifold is unchanged: two 528 px panels per page, the tri-fold
 *     panels hidden, only the centre divider, no fold lines
 *   - the tri-fold: panels 348 / 354 / 354 and 354 / 354 / 348 on screen
 *     and in print mode, at the right offsets, in the right order
 *   - padding 24 px left, right and top; bottom 27 px on title panels,
 *     24 px on the front cover and on the back when its logo is last;
 *     content widths 306 / 300; all of it in print mode too
 *   - fold lines at 348 / 702 and 354 / 708, shown in the editor, hidden
 *     in print mode; the centre divider hidden in the tri-fold
 *   - switching back restores the bifold layout
 *   - a tri-fold PDF exports two pages
 */

import {
  buildFixture, capturePdf, countPdfPages, launchBrowser, measurePageLayout, openApp, serveRepo, settle,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
const pick = (page, value) => page.click(`.format-option:has(input[value="${value}"])`);

// SPEC section 2.
const TRIFOLD_PAGES = {
  'print-page-1': [['flap-panel', 348], ['back-cover-panel', 354], ['front-cover-panel', 354]],
  'print-page-2': [['inside-left-panel', 354], ['inside-middle-panel', 354], ['inside-right-panel', 348]],
};
const TRIFOLD_FOLDS = { 'print-page-1': [348, 702], 'print-page-2': [354, 708] };
const BIFOLD_PAGES = {
  'print-page-1': [['back-cover-panel', 528], ['front-cover-panel', 528]],
  'print-page-2': [['inside-left-panel', 528], ['inside-right-panel', 528]],
};
// With the QR block and the logo on, the logo is last on the back: 24 px.
const BOTTOM = {
  'flap-panel': 27, 'inside-left-panel': 27, 'inside-middle-panel': 27, 'inside-right-panel': 27,
  'back-cover-panel': 24, 'front-cover-panel': 24,
};

/** Check panel order, widths and offsets against a { pageId: [[id, width]...] } table. */
function checkWidths(layout, expected, label) {
  for (const [pageId, want] of Object.entries(expected)) {
    const got = layout[pageId].panels.filter(p => p.shown);
    const ids = got.map(p => p.id).join(', ');
    check(ids === want.map(w => w[0]).join(', '), `${label}: ${pageId} shows ${want.map(w => w[0]).join(', ')}`, `got ${ids}`);
    let x = 0;
    want.forEach(([id, width]) => {
      const p = got.find(q => q.id === id);
      check(!!p && near(p.width, width) && near(p.left, x),
        `${label}: #${id} is ${width} px wide at x ${x}`,
        p ? `width ${p.width}, left ${p.left}` : 'not shown');
      x += width;
    });
    check(near(layout[pageId].width, 1056), `${label}: ${pageId} is 1056 px wide`, `got ${layout[pageId].width}`);
  }
}

function checkPadding(layout, label) {
  for (const pageId of Object.keys(TRIFOLD_PAGES)) {
    for (const p of layout[pageId].panels.filter(q => q.shown)) {
      const { top, right, bottom, left } = p.padding;
      check(top === 24 && right === 24 && left === 24 && bottom === BOTTOM[p.id],
        `${label}: #${p.id} padding 24 / 24 / ${BOTTOM[p.id]} / 24`,
        `top ${top}, right ${right}, bottom ${bottom}, left ${left}`);
      const content = p.width > 350 ? 306 : 300;
      check(near(p.contentWidth, content), `${label}: #${p.id} content width ${content}`, `got ${p.contentWidth}`);
    }
  }
}

function checkFolds(layout, { shown }, label) {
  for (const [pageId, want] of Object.entries(TRIFOLD_FOLDS)) {
    const folds = layout[pageId].folds;
    const xs = folds.map(f => f.x);
    // A hidden line has no box to measure; count it instead.
    if (shown) {
      check(folds.length === want.length && want.every((x, i) => near(xs[i], x)),
        `${label}: ${pageId} fold lines at ${want.join(' and ')}`, `got ${xs.join(', ') || 'none'}`);
    } else {
      check(folds.length === want.length, `${label}: ${pageId} keeps its ${want.length} fold lines`, `got ${folds.length}`);
    }
    check(folds.every(f => f.shown === shown), `${label}: ${pageId} fold lines ${shown ? 'shown' : 'hidden'}`,
      folds.map(f => f.shown).join(', '));
    check(!layout[pageId].divider, `${label}: ${pageId} centre divider hidden`);
  }
}

function checkBifold(layout, label) {
  checkWidths(layout, BIFOLD_PAGES, label);
  for (const pageId of Object.keys(BIFOLD_PAGES)) {
    check(layout[pageId].divider, `${label}: ${pageId} centre divider shown`);
    check(layout[pageId].folds.length === 0, `${label}: ${pageId} has no fold lines`, `${layout[pageId].folds.length} found`);
  }
  const extra = ['flap-panel', 'inside-middle-panel'].filter(id =>
    Object.values(layout).some(pg => pg.panels.some(p => p.id === id && p.shown)));
  check(!extra.length, `${label}: tri-fold panels hidden`, extra.join(', '));
}

const { server, origin } = await serveRepo(8734);
const browser = await launchBrowser();

try {
  // 1. booklister.org as it is: no parameter, nothing of the tri-fold.
  {
    const { context, page, errors } = await openApp(browser, origin);
    checkBifold(await measurePageLayout(page), 'no parameter');
    check(!errors.length, 'no page errors (no parameter)', errors.join('; '));
    await context.close();
  }

  // 2. The tri-fold, on screen, in print mode and in the PDF.
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    await buildFixture(page, { titles: 4, qr: true, branding: true });
    checkBifold(await measurePageLayout(page), 'bifold with ?trifold=1');

    await pick(page, 'trifold');
    await settle(page, 300);
    const screen = await measurePageLayout(page);
    checkWidths(screen, TRIFOLD_PAGES, 'tri-fold editor');
    checkPadding(screen, 'tri-fold editor');
    checkFolds(screen, { shown: true }, 'tri-fold editor');

    const print = await measurePageLayout(page, { printMode: true });
    checkWidths(print, TRIFOLD_PAGES, 'tri-fold print mode');
    checkPadding(print, 'tri-fold print mode');
    checkFolds(print, { shown: false }, 'tri-fold print mode');

    const { pages, pdfBytes } = await capturePdf(page);
    check(countPdfPages(pdfBytes) === 2, 'tri-fold PDF has two pages', `got ${countPdfPages(pdfBytes)}`);
    check(Object.keys(pages).length === 2, 'PDF export captured #print-page-1 and #print-page-2');
    await settle(page, 300);
    const afterPdf = await measurePageLayout(page);
    checkFolds(afterPdf, { shown: true }, 'after the PDF export');

    // 3. Back to the bifold: exactly the old layout again.
    await page.waitForTimeout(1200);
    await pick(page, 'bifold');
    await settle(page, 300);
    checkBifold(await measurePageLayout(page), 'switched back to bifold');

    check(!errors.length, 'no page errors (?trifold=1)', errors.join('; '));
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `chunk 1.3: ${failures} FAIL` : 'chunk 1.3: all checks pass');
process.exit(failures ? 1 : 0);
