#!/usr/bin/env node
/**
 * Jigsaw's "Show Jigsaw Lines" (January 2027), in both formats.
 *   1. on by default, and for files saved before it existed
 *   2. off: no line and no pale gap anywhere between the covers or beside the
 *      title bar, for covers of many shapes, and no Recut
 *   3. turning it back on, or Undo, gives the very same cover as before
 *   4. it is saved in the file and the draft
 */

import { collageState, createCover, launchBrowser, loadBooklist, openApp, reloadDraft, saveBooklist, serveRepo, settle } from '../lib.mjs';

const J = JSON.stringify;
let failures = 0;
const check = (ok, what, why = '') => { if (ok) console.log(`ok   ${what}`); else { failures++; console.log(`FAIL ${what}: ${why}`); } };
const SHAPES = [[1000, 1500], [1000, 1000], [900, 1510], [1300, 1000], [1000, 1333], [977, 1489]];
const JIGSAW = { layout: 'jigsaw', shelves: false };

const { server, origin } = await serveRepo(8994);
const browser = await launchBrowser();

const coverOf = page => page.evaluate(() => document.querySelector('#front-cover-uploader img').src);
/** Pixels of the front cover that are not dark, leaving out JPEG's own noise. */
const pale = page => page.evaluate(async () => {
  const img = new Image(); img.src = document.querySelector('#front-cover-uploader img').src; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > 130) n++;
  return n;
});
const flip = async page => {
  const before = await coverOf(page);
  await page.click('#jigsaw-lines-toggle'); // a real press: that is when Undo takes its snapshot
  await page.waitForFunction(b => document.querySelector('#front-cover-uploader img').src !== b, before, { timeout: 15000 });
  await settle(page, 300);
};
const controls = page => page.evaluate(() => ({
  on: document.getElementById('jigsaw-lines-toggle').checked,
  shown: !!document.getElementById('jigsaw-lines-toggle').getClientRects().length,
  recut: !!document.getElementById('jigsaw-recut-button').getClientRects().length,
}));

async function run(format, n) {
  const { context, page, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1' });
  const covers = await page.evaluate(({ shapes, n }) => Array.from({ length: n }, (_, i) => {
    const [w, h] = shapes[i % shapes.length];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = `hsl(${i * 29}, 60%, 20%)`; x.fillRect(0, 0, w, h);
    return c.toDataURL('image/png');
  }), { shapes: SHAPES, n });
  const state = collageState(await saveBooklist(page), covers);
  state.ui.format = format;
  state.ui.coverTitle = '';
  delete state.ui.jigsawLines;
  await loadBooklist(page, state);
  await page.evaluate(() => document.querySelector('[aria-controls="tab-front-cover"]').click());
  await createCover(page, JIGSAW);
  let c = await controls(page);
  check(c.on && c.shown && c.recut, `${format}: a file without the setting opens with the lines on, Recut offered`, J(c));
  const withLines = await coverOf(page);
  const linePixels = await pale(page);
  await flip(page);
  c = await controls(page);
  const left = await pale(page);
  check(linePixels > 100000 && left === 0, `${format}: off, no line or pale gap is left between the covers`, `${linePixels} pale pixels with lines, ${left} without`);
  check(!c.on && c.shown && !c.recut, `${format}: off, Recut is put away`, J(c));
  await flip(page);
  check(await coverOf(page) === withLines, `${format}: back on, the cover is the very same`);
  await flip(page);

  // With a title bar (dark on dark), at each of its places.
  const withBar = await saveBooklist(page);
  check(withBar.ui.jigsawLines === false, `${format}: the file says the lines are off`, J(withBar.ui.jigsawLines));
  withBar.ui.coverTitle = 'Staff Picks\nFor Winter';
  const ct = withBar.styles.coverTitle;
  ct.simple.color = '#202020'; ct.lines.forEach(l => { l.color = '#202020'; });
  const gaps = [];
  for (const bar of ['top', 'classic', 'center', 'lower', 'bottom']) {
    withBar.ui.titleBarPosition = bar;
    await loadBooklist(page, withBar);
    await createCover(page, JIGSAW);
    const p = await pale(page);
    if (p) gaps.push(`${bar}: ${p}`);
  }
  check(!gaps.length, `${format}: no pale gap beside the title bar, wherever it sits`, gaps.join(', '));
  check(!(await controls(page)).on, `${format}: a loaded file keeps the lines off`);

  await reloadDraft(page, { format });
  check(!(await controls(page)).on, `${format}: the draft keeps them off over a reload`);
  await page.evaluate(() => document.querySelector('[aria-controls="tab-front-cover"]').click());
  await flip(page);
  await page.click('#btn-undo');
  await settle(page, 600);
  check(!(await controls(page)).on, `${format}: undo takes the change back`);
  check(!errors.length, `${format}: no page errors`, errors.join(' | '));
  await context.close();
}

try {
  await Promise.all([run('bifold', 12), run('trifold', 15)]);
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `jigsaw-lines: ${failures} FAILED` : 'jigsaw-lines: all checks pass');
process.exit(failures ? 1 : 0);
