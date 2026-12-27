#!/usr/bin/env node
/**
 * Chunk 4.4 acceptance: wrapped text in the PDF (PLAN.md 4.4).
 *
 * The real Generate PDF button runs on wrapped lists, and each page is
 * screenshotted at the moment html2canvas captures it (capturePdf's
 * `beforeCapture`: print mode, zoom 1, blank titles and the placeholder
 * front cover hidden, exactly the DOM the PDF is drawn from). The PDF's
 * page images are shrunk to sheet px (1056 x 816, 6.25 = the export's
 * scale) and compared with the screenshots:
 *
 *   - text placement, line by line (lib.mjs `measureTextLines` +
 *     `inkLines`): every title, author and description line has ink in
 *     the PDF; its left and right ink edges are within 1 px of the
 *     screenshot's; its vertical position differs from the screenshot's
 *     by no more than the bifold's own export already does (html2canvas
 *     draws text ~0.9 px low in both formats), give or take 0.5 px, and
 *     each field's median offset is within 0.4 px of the bifold's, and
 *     so is that of the description lines below the cover boxes and of
 *     those beside them, apart; each line's ink in the PDF is as heavy as
 *     on screen, give or take the bifold's own ratio +- 0.06 (a dropped
 *     word)
 *   - the wrap itself reaches the PDF: every description line below its
 *     cover box starts under the box in the PDF image, and every line
 *     beside the box starts right of it
 *   - the downscaled pages (132 px wide, each pixel 8 x 8 sheet px)
 *     differ by no more than the bifold's own largest difference + 12,
 *     chosen from planted faults: a 1 px shift passes, 2 px fails (see
 *     DECISIONS.md A20)
 *   - two planted faults prove the finer checks: the lines below the
 *     boxes 1 px down, and a word dropped mid-line
 *
 * Lists: a 20-title tri-fold with mixed descriptions and cover shapes; an
 * 18-title tri-fold at the Magic button's ceiling with the QR block and
 * logo (titles wrapping on the back); the bifold with wrapping on (O4).
 * The reference is the bifold with wrapping off, the PDF that ships.
 * Also: the PDF does not depend on the editor's zoom.
 */

import {
  LONG_DESCRIPTION, SAMPLE_DESCRIPTIONS, SPEC_LONGEST_DESCRIPTION, appByline, capturePdf, comparePng,
  compareShrunk, countPdfPages, editPng, fitState, inkLines, launchBrowser, loadBooklist, measureTextLines, openApp,
  plainByline, saveBooklist, serveRepo, setFieldValue, settle, shapedCovers, uploadGenerated,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const DESKTOP = { width: 1600, height: 2000 };
const PAGES = ['print-page-1', 'print-page-2'];
// CONFIG.PDF_CANVAS_SCALE: shrinking by it gives sheet px.
const SHEET_SHRINK = 6.25;
// Ink edges are found on a 1 px grid: 1 px is antialiasing, 2 px a shift
// (a planted 1 px shift reads 2; A20).
const EDGE_TOL = 1;
// How far a line's vertical offset may fall outside the bifold's own
// range, and a field's median from the bifold's (A20: the good lists'
// medians sat up to 0.22 px from the bifold's; planted shifts of the
// description text put it 0.52 px off at 0.5 px and 1.00 at 1 px, and
// pushed the line range 0.93 past the bifold's at 1 px).
const DY_MARGIN = 0.5;
const DY_MEDIAN_TOL = 0.4;
// A line's ink (inkLines `mass`, its total darkness) in the PDF over the
// screenshot's may fall this far outside the bifold's own ratios (A20:
// html2canvas draws text a little heavier, the bifold 1.00 to 1.19, the
// good lists 0.97 to 1.18; a 16 px gap planted mid-line read 0.90, a
// 28 px word 0.84).
const INK_MARGIN = 0.06;
// Downscaled pages: 132 px wide, each pixel the mean of 8 x 8 sheet px.
// The largest channel difference allowed is the bifold reference's own
// largest plus this, so it follows the fonts and Chromium as the line
// checks do (A20: the reference measured 29 / 31, so the limit is 43;
// the good lists 29 to 38; a planted 1 px text shift 40 / 41, 2 px
// 53 / 56, text 2 px right 48 / 52, covers 2 px down 59 / 67, one
// description missing 102, wrapping lost 224).
const SHRUNK_WIDTH = 132;
const SHRUNK_MARGIN = 12;

const fmt = n => (n == null ? 'none' : n.toFixed(2));
const median = v => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1]; };

/**
 * Export the list now on screen; screenshot and measure each page just
 * before html2canvas captures it. Returns per page the screenshot, the
 * PDF image, the lines and both ink readings, plus the PDF bytes.
 */
async function exportAndRead(page) {
  const shots = {}, lines = {};
  const { pages, pdfBytes } = await capturePdf(page, {
    shrink: SHEET_SHRINK, smoothing: 'high',
    beforeCapture: async id => {
      await page.mouse.move(0, 0);
      shots[id] = await (await page.$('#' + id)).screenshot();
      lines[id] = (await measureTextLines(page)).filter(l => l.page === id);
    },
  });
  const out = { pdfBytes, pages: {} };
  for (const id of PAGES) {
    out.pages[id] = {
      shot: shots[id], pdf: pages[id], lines: lines[id],
      inkShot: await inkLines(page, shots[id], lines[id]),
      inkPdf: await inkLines(page, pages[id], lines[id]),
    };
  }
  await settle(page, 300);
  return out;
}

/** Per-line differences (PDF minus screenshot) over both pages. */
function lineStats(read) {
  const rows = [];
  for (const id of PAGES) {
    const p = read.pages[id];
    p.lines.forEach((l, i) => rows.push({ ...l, a: p.inkShot[i], b: p.inkPdf[i] }));
  }
  const inked = rows.filter(r => r.a.left != null && r.b.left != null);
  const dyOf = r => r.b.cy - r.a.cy;
  const dy = inked.map(dyOf);
  const byField = {};
  for (const r of inked) (byField[r.field] ||= []).push(dyOf(r));
  const below = rows.filter(r => r.field === 'description' && r.wraps && r.top >= r.box.bottom);
  const beside = rows.filter(r => r.bottom <= r.box.bottom);
  const isInked = r => r.a.left != null && r.b.left != null;
  // The description lines on each side of the box's bottom, apart: a
  // float fault moves only one group, which the all-lines median dilutes.
  const groups = {
    below: below.filter(isInked).map(dyOf),
    beside: beside.filter(r => r.field === 'description' && isInked(r)).map(dyOf),
  };
  return {
    rows, inked, below, beside,
    missing: rows.filter(r => !isInked(r)),
    dl: Math.max(...inked.map(r => Math.abs(r.b.left - r.a.left))),
    dr: Math.max(...inked.map(r => Math.abs(r.b.right - r.a.right))),
    dyMin: Math.min(...dy), dyMax: Math.max(...dy),
    medians: Object.fromEntries(Object.entries(byField).map(([f, v]) => [f, median(v)])),
    groupMedians: Object.fromEntries(Object.entries(groups).filter(([, v]) => v.length).map(([g, v]) => [g, median(v)])),
    massRatio: inked.map(r => r.b.mass / r.a.mass),
  };
}

async function shrunkStats(page, read) {
  const out = {};
  for (const id of PAGES) out[id] = await compareShrunk(page, read.pages[id].shot, read.pages[id].pdf, { width: SHRUNK_WIDTH });
  return out;
}

const { server, origin } = await serveRepo(8754);
const browser = await launchBrowser();
try {
  const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: DESKTOP });
  const base = await saveBooklist(page);
  const covers = await shapedCovers(page);

  // The reference: the bifold, wrapping off, as it ships.
  const longer = i => (i % 3 === 0 ? `${LONG_DESCRIPTION} ${SAMPLE_DESCRIPTIONS[0]}` : SAMPLE_DESCRIPTIONS[i % SAMPLE_DESCRIPTIONS.length]);
  const bifoldState = wrap => {
    const s = fitState(base, covers, { format: 'bifold', description: longer, byline: appByline });
    s.ui.descriptionWrap = { bifold: wrap, trifold: true };
    return s;
  };
  await loadBooklist(page, bifoldState(false), 'bifold-ref.booklist');
  const ref = await exportAndRead(page);
  const refLines = lineStats(ref);
  const refShrunk = await shrunkStats(page, ref);
  check(countPdfPages(ref.pdfBytes) === 2, 'reference (bifold, wrapping off) exports 2 pages', String(countPdfPages(ref.pdfBytes)));
  check(refLines.below.length === 0 && !refLines.rows.some(r => r.wraps), `reference: nothing wraps (${refLines.rows.length} lines)`, `${refLines.below.length} lines below a box`);
  check(refLines.missing.length === 0, 'reference: every line has ink in the screenshot and the PDF', refLines.missing.map(r => `${r.title} ${r.field} ${r.line}`).join(', '));
  const refInkLo = Math.min(...refLines.massRatio), refInkHi = Math.max(...refLines.massRatio);
  console.log(`     reference offsets (PDF - screen, sheet px): left ${fmt(refLines.dl)}, right ${fmt(refLines.dr)}, vertical ${fmt(refLines.dyMin)} to ${fmt(refLines.dyMax)}; medians ${Object.entries(refLines.medians).map(([f, v]) => `${f} ${fmt(v)}`).join(', ')}; ink PDF / screen ${fmt(refInkLo)} to ${fmt(refInkHi)}`);
  const dyLo = refLines.dyMin - DY_MARGIN, dyHi = refLines.dyMax + DY_MARGIN;
  const inkLo = refInkLo - INK_MARGIN, inkHi = refInkHi + INK_MARGIN;
  const refDescMedian = refLines.medians.description;
  // The downscaled pages' limit follows the bifold's own export too.
  const shrunkMax = Math.max(...PAGES.map(id => refShrunk[id].maxDelta)) + SHRUNK_MARGIN;
  console.log(`     reference downscaled to ${SHRUNK_WIDTH} px: largest difference ${PAGES.map(id => `#${id} ${refShrunk[id].maxDelta} (mean ${refShrunk[id].meanDelta.toFixed(2)})`).join(', ')}; limit ${shrunkMax}`);

  /** The line checks for one wrapped list, as [{ key, ok, what, why }]. */
  function lineChecks(label, s, { minBelow = 1 } = {}) {
    const out = [];
    const c = (key, ok, what, why = '') => out.push({ key, ok, what, why });
    c('below', s.below.length >= minBelow, `${label}: ${s.below.length} description lines run under a cover box (of ${s.rows.length} lines)`, `want at least ${minBelow}`);
    c('missing', s.missing.length === 0, `${label}: every line has ink in the screenshot and the PDF`, s.missing.map(r => `${r.title} ${r.field} ${r.line}`).join(', '));
    c('edges', s.dl <= EDGE_TOL && s.dr <= EDGE_TOL, `${label}: every line's ink starts and ends where the screenshot's does (within ${EDGE_TOL} px: left ${fmt(s.dl)}, right ${fmt(s.dr)})`,
      s.inked.filter(r => Math.abs(r.b.left - r.a.left) > EDGE_TOL || Math.abs(r.b.right - r.a.right) > EDGE_TOL)
        .slice(0, 5).map(r => `${r.title} ${r.field} ${r.line}: ${fmt(r.a.left)}-${fmt(r.a.right)} vs ${fmt(r.b.left)}-${fmt(r.b.right)}`).join('; '));
    const inkBad = s.inked.filter(r => r.b.mass / r.a.mass < inkLo || r.b.mass / r.a.mass > inkHi);
    const ratios = s.massRatio;
    c('ink', inkBad.length === 0, `${label}: every line has as much ink in the PDF as on screen (PDF / screen ${fmt(Math.min(...ratios))} to ${fmt(Math.max(...ratios))}, the bifold's ${fmt(refInkLo)} to ${fmt(refInkHi)} +- ${INK_MARGIN})`,
      inkBad.slice(0, 5).map(r => `${r.title} ${r.field} ${r.line}: ${fmt(r.b.mass / r.a.mass)}`).join('; '));
    c('dy', s.dyMin >= dyLo && s.dyMax <= dyHi, `${label}: every line's vertical offset (${fmt(s.dyMin)} to ${fmt(s.dyMax)} px) is within the bifold's own (${fmt(refLines.dyMin)} to ${fmt(refLines.dyMax)}) +- ${DY_MARGIN}`,
      s.inked.filter(r => r.b.cy - r.a.cy < dyLo || r.b.cy - r.a.cy > dyHi).slice(0, 5).map(r => `${r.title} ${r.field} ${r.line}: ${fmt(r.b.cy - r.a.cy)}`).join('; '));
    for (const [field, m] of Object.entries(s.medians)) {
      const r = refLines.medians[field];
      c(`median-${field}`, Math.abs(m - r) <= DY_MEDIAN_TOL, `${label}: ${field} lines' median vertical offset ${fmt(m)} px matches the bifold's ${fmt(r)} (within ${DY_MEDIAN_TOL})`, `differs by ${fmt(m - r)}`);
    }
    for (const [group, m] of Object.entries(s.groupMedians)) {
      c(`median-${group}`, Math.abs(m - refDescMedian) <= DY_MEDIAN_TOL,
        `${label}: description lines ${group} a box: median vertical offset ${fmt(m)} px matches the bifold's description lines' ${fmt(refDescMedian)} (within ${DY_MEDIAN_TOL})`, `differs by ${fmt(m - refDescMedian)}`);
    }
    const underBad = s.below.filter(r => !(r.b.left != null && r.b.left < r.box.right));
    c('under', underBad.length === 0, `${label}: in the PDF all ${s.below.length} lines below a box start under it`,
      underBad.slice(0, 5).map(r => `${r.title} line ${r.line}: ink ${fmt(r.b.left)}-${fmt(r.b.right)}, box ${fmt(r.box.left)}-${fmt(r.box.right)}`).join('; '));
    const besideBad = s.beside.filter(r => r.b.left != null && r.b.left < r.box.right);
    c('beside', besideBad.length === 0, `${label}: in the PDF all ${s.beside.length} lines beside a box start right of it`,
      besideBad.slice(0, 5).map(r => `${r.title} ${r.field} ${r.line}: ink from ${fmt(r.b.left)}, box to ${fmt(r.box.right)}`).join('; '));
    return out;
  }

  /** Every check for one wrapped list. */
  async function checkWrapped(label, read, opts = {}) {
    const s = lineStats(read);
    check(countPdfPages(read.pdfBytes) === 2, `${label}: the PDF has 2 pages`, String(countPdfPages(read.pdfBytes)));
    for (const r of lineChecks(label, s, opts)) check(r.ok, r.what, r.why);
    const shr = await shrunkStats(page, read);
    for (const id of PAGES) {
      const r = shr[id];
      check(r.maxDelta <= shrunkMax,
        `${label}: #${id} downscaled to ${r.width} x ${r.height} differs by at most ${shrunkMax} (largest ${r.maxDelta}, reference ${refShrunk[id].maxDelta}; mean ${r.meanDelta.toFixed(2)})`,
        `largest ${r.maxDelta}`);
    }
    return s;
  }

  /** `read` with faults planted in its PDF images (editPng ops per page). */
  async function planted(read, opsFor) {
    const out = { ...read, pages: {} };
    for (const id of PAGES) {
      const p = read.pages[id];
      const pdf = await editPng(page, p.pdf, opsFor(id, p.lines));
      out.pages[id] = { ...p, pdf, inkPdf: await inkLines(page, pdf, p.lines) };
    }
    return out;
  }

  /** A planted fault must fail `key`; reports which other checks saw it. */
  function expectCaught(label, read, key) {
    const results = lineChecks(label, lineStats(read));
    const hit = results.find(r => r.key === key);
    const others = results.filter(r => !r.ok && r.key !== key).map(r => r.key);
    check(hit && !hit.ok, `planted fault, ${label}: caught by the ${key} check${others.length ? ` (also ${others.join(', ')})` : ' alone'}`,
      hit ? `passed: ${hit.what}` : `no ${key} check ran`);
  }

  // 1. Tri-fold, 20 titles, mixed descriptions and cover shapes.
  const mixed = fitState(base, covers, { description: i => SAMPLE_DESCRIPTIONS[i % SAMPLE_DESCRIPTIONS.length], byline: appByline });
  await loadBooklist(page, mixed, 'mixed.booklist');
  const mixedRead = await exportAndRead(page);
  await checkWrapped('tri-fold, 20 mixed titles', mixedRead, { minBelow: 10 });

  // Planted faults on that list's PDF, each a fault a float or capture
  // bug could plausibly make that the other checks would miss or dilute.
  // Only the description lines under a cover box move 1 px down:
  const belowDown = await planted(mixedRead, (id, lines) => {
    const byBlock = {};
    for (const l of lines) {
      if (l.field !== 'description' || !l.wraps || l.top < l.box.bottom) continue;
      const k = `${l.panel}:${l.block}`;
      const b = (byBlock[k] ||= { x: l.blockLeft, w: l.blockRight - l.blockLeft, top: l.top, bottom: l.bottom });
      b.top = Math.min(b.top, l.top); b.bottom = Math.max(b.bottom, l.bottom);
    }
    return Object.values(byBlock).map(b => ({ shift: { x: b.x, y: b.top, w: b.w, h: b.bottom - b.top }, dy: 1 }));
  });
  expectCaught('the lines below the boxes 1 px down', belowDown, 'median-below');
  // One word gone from the middle of a full line (its edges unchanged):
  let dropped = null;
  const dropWord = await planted(mixedRead, (id, lines) => {
    const l = !dropped && lines.find(x => x.field === 'description' && x.right - x.left > 120);
    if (!l) return [];
    dropped = `${l.title} line ${l.line}`;
    const mid = (l.left + l.right) / 2;
    return [{ fill: { x: mid - 14, y: l.top, w: 28, h: l.bottom - l.top }, color: '#ffffff' }];
  });
  expectCaught(`a word dropped from ${dropped}`, dropWord, 'ink');

  // The export sets zoom 1 itself: the editor's zoom changes nothing.
  await page.evaluate(() => { document.getElementById('preview-area').style.zoom = 0.5; });
  await settle(page, 300);
  const zoomed = await capturePdf(page, { shrink: SHEET_SHRINK, smoothing: 'high' });
  for (const id of PAGES) {
    const r = await comparePng(page, mixedRead.pages[id].pdf, zoomed.pages[id]);
    check(r.same, `tri-fold: #${id} in the PDF is identical exported from zoom 0.5 and from the fit zoom`, `${r.diffPixels} px differ`);
  }
  const zoomAfter = await page.evaluate(() => document.getElementById('preview-area').style.zoom);
  check(zoomAfter === '0.5', 'the export leaves the editor zoom as it found it', zoomAfter);

  // 2. Tri-fold at the ceiling with the QR block and logo (18 titles,
  // two of them wrapping on the back between the QR block and logo).
  const full = fitState(base, covers, { description: () => SPEC_LONGEST_DESCRIPTION, byline: plainByline, qr: true, logo: true });
  await loadBooklist(page, full, 'full.booklist');
  await page.evaluate(() => {
    const t = document.querySelector('#qr-code-text');
    t.focus(); t.innerText = 'Scan to find every title on this list in the catalog and place a hold.';
    t.dispatchEvent(new window.Event('input', { bubbles: true })); t.blur();
  });
  await setFieldValue(page, '#qr-url-input', 'https://example.org/lists/staff-picks');
  await page.evaluate(() => document.querySelector('#generate-qr-button').click());
  await uploadGenerated(page, '#branding-uploader input[type="file"]', { width: 1900, height: 900, label: 'TRI' });
  await page.waitForFunction(() => {
    const img = document.querySelector('#branding-uploader img');
    return img && img.src.startsWith('data:') && img.getAttribute('data-is-placeholder') !== 'true' && img.complete;
  });
  await settle(page);
  const fullRead = await exportAndRead(page);
  const fullStats = await checkWrapped('tri-fold, 18 titles at the ceiling with QR and logo', fullRead, { minBelow: 18 });
  const backTitles = new Set(fullStats.rows.filter(r => r.panel === 'back-cover-panel').map(r => r.title));
  const backBelow = fullStats.below.filter(r => r.panel === 'back-cover-panel').length;
  check(backTitles.size === 2 && backBelow > 0, `tri-fold with QR and logo: the back's ${backTitles.size} titles wrap in the PDF (${backBelow} lines under their boxes)`, `${backTitles.size} titles, ${backBelow} lines`);

  // 3. The bifold with wrapping on (offered there, off by default; O4).
  await loadBooklist(page, bifoldState(true), 'bifold-wrap.booklist');
  await checkWrapped('bifold, wrapping on', await exportAndRead(page), { minBelow: 3 });

  check(errors.length === 0, 'no page errors', errors.join(' | '));
  await context.close();
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `4.4: ${failures} check(s) failed` : '4.4: all checks pass');
process.exit(failures ? 1 : 0);
