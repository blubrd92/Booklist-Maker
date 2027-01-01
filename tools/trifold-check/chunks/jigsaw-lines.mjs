#!/usr/bin/env node
/**
 * Jigsaw's "Jigsaw-Shaped Lines" (January 2027), in both formats.
 *   1. on by default, and for files saved before it existed
 *   2. off: the same line between every two covers and beside the title bar,
 *      but every bit of it straight, for covers of many shapes, and no Recut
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
/**
 * The cover's light pixels (its lines: the covers and the header are dark),
 * and how many of them are in no straight line,
 * one that runs on for 300 px or more.
 */
const readLines = page => page.evaluate(async () => {
  const img = new Image(); img.src = document.querySelector('#front-cover-uploader img').src; await img.decode();
  const W = img.width, H = img.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, W, H).data;
  const light = new Uint8Array(W * H);
  for (let i = 0; i < light.length; i++) light[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 200 ? 1 : 0;
  const across = new Uint16Array(W * H), down = new Uint16Array(W * H);
  const runs = (out, n, len, at) => { for (let a = 0; a < n; a++) for (let b = 0; b < len;) {
    let e = b; while (e < len && light[at(a, e)]) e++;
    // A line that runs off the page is cut short by it, so it counts as long.
    for (let k = b; k < e; k++) out[at(a, k)] = e - b + (b === 0 || e === len ? 300 : 0);
    b = Math.max(e, b + 1);
  } };
  runs(across, H, W, (y, x) => y * W + x);
  runs(down, W, H, (x, y) => y * W + x);
  let total = 0, bent = 0;
  for (let i = 0; i < light.length; i++) if (light[i]) {
    total++;
    // A line's soft edge flickers around "light", so its pixels count as the line they touch.
    const straight = k => across[k] >= 300 || down[k] >= 300;
    if (!straight(i) && ![1, 2, 3].some(n => [i - n, i + n, i - n * W, i + n * W].some(k => k >= 0 && k < light.length && straight(k)))) bent++;
  }
  return { total, bent };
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
  check(c.on && c.shown && c.recut, `${format}: a file without the setting opens jigsaw-shaped, Recut offered`, J(c));
  const withLines = await coverOf(page);
  const shaped = await readLines(page);
  await flip(page);
  c = await controls(page);
  const straight = await readLines(page);
  check(shaped.bent > 20000, `${format}: jigsaw-shaped, the lines bend`, J(shaped));
  check(straight.total > 50000 && straight.bent === 0, `${format}: off, there are lines and every one is straight`, J(straight));
  check(!c.on && c.shown && !c.recut, `${format}: off, Recut is put away`, J(c));
  await flip(page);
  check(await coverOf(page) === withLines, `${format}: back on, the cover is the very same`);
  await flip(page);

  // With a title bar (dark on dark), at each of its places.
  const withBar = await saveBooklist(page);
  check(withBar.ui.jigsawLines === false, `${format}: the file says the lines are straight`, J(withBar.ui.jigsawLines));
  withBar.ui.coverTitle = 'Staff Picks\nFor Winter';
  const ct = withBar.styles.coverTitle;
  ct.simple.color = '#202020'; ct.lines.forEach(l => { l.color = '#202020'; });
  const gaps = [];
  for (const bar of ['top', 'classic', 'center', 'lower', 'bottom']) {
    withBar.ui.titleBarPosition = bar;
    await loadBooklist(page, withBar);
    await createCover(page, JIGSAW);
    const l = await readLines(page);
    if (l.total < 50000 || l.bent) gaps.push(`${bar}: ${J(l)}`);
  }
  check(!gaps.length, `${format}: straight beside the title bar too, wherever it sits`, gaps.join(', '));
  check(!(await controls(page)).on, `${format}: a loaded file keeps them straight`);

  await reloadDraft(page, { format });
  check(!(await controls(page)).on, `${format}: the draft keeps them straight over a reload`);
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
