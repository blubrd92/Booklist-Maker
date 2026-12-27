#!/usr/bin/env node
/**
 * Checkpoint G, change 5 (decision A73): the fold ticks.
 *   1. the PDF's inside page has a gray tick at the top and bottom of both
 *      folds, in empty margin; nothing else on either page differs from the
 *      same list exported without them
 *   2. none in the editor, whose dashed fold lines stay; none on the outside
 *   3. a bifold has none, also after switching from a tri-fold
 */

import { capturePdf, launchBrowser, loadFullList, runSections, serveRepo, settle } from '../lib.mjs';

const J = JSON.stringify;
const FOLDS = [354, 708];
/* Sheet px. A pixel or two of room around each tick for its soft edge. */
const BOXES = FOLDS.flatMap(x => [[x - 3, 14, x + 3, 28], [x - 3, 788, x + 3, 802]]);
const pick = async (page, format) => { await page.locator(`.format-option:has(input[value="${format}"])`).click(); await settle(page, 600); };
const shownTicks = page => page.evaluate(() => Array.from(document.querySelectorAll('.fold-tick')).filter(t => t.getClientRects().length).length);

/** How two images of a page (816 px tall as a sheet) differ, inside and outside `boxes`; and each box's darkest gray in the first. */
const compare = (page, a, b, boxes) => page.evaluate(async ([a, b, boxes]) => {
  const read = async src => {
    const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  };
  const [p, q] = [await read(a), await read(b)];
  const k = p.width / 1056;
  const out = { same: p.width === q.width && p.height === q.height, outside: 0, darkest: boxes.map(() => 255), without: boxes.map(() => 255) };
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const i = (y * p.width + x) * 4;
    const box = boxes.findIndex(([l, t, r, b]) => x >= l * k && x < r * k && y >= t * k && y < b * k);
    if (box >= 0) { out.darkest[box] = Math.min(out.darkest[box], p.data[i]); out.without[box] = Math.min(out.without[box], q.data[i]); }
    else if (Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i + 1] - q.data[i + 1]) + Math.abs(p.data[i + 2] - q.data[i + 2]) > 24) out.outside++;
  }
  return out;
}, [a.toString('base64'), b.toString('base64'), boxes]);

const sections = [
  { name: 'tri-fold', async run(page, base, check) {
    await loadFullList(page, 'trifold');
    const before = await page.evaluate(() => Array.from(document.querySelectorAll('.fold-line')).filter(l => l.getClientRects().length && window.getComputedStyle(l).borderLeftStyle === 'dashed').length);
    check(before === 4 && await shownTicks(page) === 0, 'the editor shows its four dashed fold lines and no ticks', J([before, await shownTicks(page)]));
    const { pages } = await capturePdf(page, { shrink: 2 });
    await page.addStyleTag({ content: '.fold-line { display: none !important; visibility: hidden !important; } .fold-tick { display: none !important; }' });
    const { pages: plain } = await capturePdf(page, { shrink: 2 });
    const inside = await compare(page, pages['print-page-2'], plain['print-page-2'], BOXES);
    check(inside.same && inside.darkest.every(v => v > 120 && v < 190), 'the PDF\'s inside page has a gray tick at the top and bottom of both folds', J(inside));
    check(inside.without.every(v => v === 255) && inside.outside === 0, 'in margin that is empty without them, and nothing else on the page moved', J(inside));
    const outside = await compare(page, pages['print-page-1'], plain['print-page-1'], []);
    check(outside.same && outside.outside === 0, 'the outside, front cover included, is the same with and without', J(outside));
  } },
  { name: 'bifold', async run(page, base, check) {
    await pick(page, 'trifold');
    await pick(page, 'bifold');
    const left = await page.evaluate(() => document.querySelectorAll('.fold-tick, .fold-line').length);
    check(left === 0, 'back on the bifold no tick or fold line is left', J(left));
    await loadFullList(page, 'bifold');
    let shown = null;
    await capturePdf(page, { shrink: 8, beforeCapture: async () => { shown = (shown || 0) + await shownTicks(page); } });
    check(shown === 0, 'and its PDF is drawn without any', J(shown));
  } },
];

const { server, origin } = await serveRepo(8875);
const browser = await launchBrowser();
let failures;
try {
  failures = await runSections(browser, origin, sections, { atOnce: 2 });
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-G.5: ${failures} FAILED` : 'CP-G.5: all checks pass');
process.exit(failures ? 1 : 0);
