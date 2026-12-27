#!/usr/bin/env node
/**
 * Chunk 7.4 acceptance: Tilted on the tri-fold (PLAN.md 7.4, SPEC.md 7;
 * decision A34).
 *
 * Every cover is drawn by the app and read back from what it put on the
 * canvas (TILTED_DRAW_PROBE), so these are the covers people get:
 *   1. 15 and 18 covers, every title bar position, both offset directions,
 *      Stretch on and off: no title missing, each at least 90 % visible in
 *      one piece, copies of a title never side by side, covers big enough
 *      to recognize
 *   2. the same at both ends of the tilt and Cover Size ranges, with a tall
 *      title bar and with none (at 110 %, each title at least 60 % visible)
 *   3. at least as good as the bifold's Tilted cover, measured the same way
 *   4. the cover fills the page: no uncovered corner or strip
 *   5. the same settings draw the same cover
 *   6. the bifold's Tilted draws exactly what it did before this chunk
 * Saves both counts at every bar position and offset on one sheet:
 * tools/trifold-check/out/review/7.4-tilted-positions.png.
 */

import {
  TILTED_DRAW_PROBE, bookEntry, coverHues, coverShowing, createCover, launchBrowser, loadBooklist, makeSolidCovers,
  TOOL_DIR, coverSheet, frontCoverPng, jacketCovers, openApp, readDrawnCovers, saveBooklist, serveRepo, settle,
} from '../lib.mjs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const AT_ONCE = 4;
const HUES = coverHues(20);
const ASPECTS = [2 / 3, 0.64, 1, 2 / 3, 4 / 3, 0.7, 2 / 3, 0.62];   // the covers' own shapes, for Stretch off
const POSITIONS = ['top', 'classic', 'center', 'lower', 'bottom'];
const DIRECTIONS = ['vertical', 'horizontal'];
const HEADER = 'Staff Picks\nWinter Reading';
const TALL = 'Staff Picks\nWinter Reading\nfor Long Nights\nand Short Days\nMain Library';
const IN = 600;

let failures = 0;
const queue = [];
const pictures = {};   // cover count -> the covers for the sheet
/** Queue a section: run(page, check, covers), in a page of its own, AT_ONCE at a time. */
const section = (name, run, path = '/index.html?trifold=1') => queue.push({ name, run, path, out: [] });

const { server, origin } = await serveRepo(8774);
const browser = await launchBrowser();

async function runSection({ name, run, path, out }) {
  const check = (ok, what, why = '') => {
    if (!ok) failures++;
    out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
  };
  const { context, page, errors } = await openApp(browser, origin, { path, initScript: TILTED_DRAW_PROBE });
  try {
    const covers = [];
    for (let i = 0; i < HUES.length; i++) {
      covers.push((await makeSolidCovers(page, [HUES[i]], { width: Math.round(600 * ASPECTS[i % ASPECTS.length]), height: 600 }))[0]);
    }
    await run(page, check, covers, await saveBooklist(page));
    check(!errors.length, `${name}: no page errors`, errors.join(' | '));
  } catch (err) {
    check(false, `${name}: script error`, String(err && err.stack).split('\n').slice(0, 4).join(' | '));
  } finally {
    await context.close();
  }
}

/** Load a list whose first `count` covers make the cover (the bifold's past 15 are extra covers). */
async function openList(page, base, covers, format, count) {
  const s = JSON.parse(JSON.stringify(base));
  Object.assign(s.ui, { format, [format === 'trifold' ? 'collageCoverCountTrifold' : 'collageCoverCount']: count, showQr: false, showBranding: false });
  const listed = format === 'trifold' ? count : Math.min(count, 15);
  s.books = Array.from({ length: 20 }, (_, i) => (i < listed ? bookEntry(i, { title: `T${i + 1}`, cover: covers[i], starred: true }) : { ...base.books[i] }));
  s.extraCollageCovers = covers.slice(listed, count).map((coverData, i) => ({ id: `extra-${i}`, coverData }));
  await loadBooklist(page, s);
  await settle(page, 600);
}

/** Draw one Tilted cover and read it back. */
async function draw(page, covers, { pos = 'classic', dir = 'vertical', deg = -25, size = 100, stretch = true, text = HEADER }) {
  await page.evaluate(s => {
    const set = (id, v) => { document.getElementById(id).value = v; };
    set('title-bar-position', s.pos); set('tilt-offset-direction', s.dir); set('tilt-degree', s.deg);
    set('tilt-cover-size', s.size); set('cover-title-input', s.text);
    document.getElementById('stretch-covers-toggle').checked = s.stretch;
    // createCover waits for a new image, and the same settings give the same one.
    document.querySelector('#front-cover-uploader img').src = 'data:,';
  }, { pos, dir, deg, size, stretch, text });
  await createCover(page, { layout: 'tilted', shelves: false });
  return readDrawnCovers(page, covers);
}

const pct = v => `${Math.round(v * 100)} %`;
const name = s => [s.pos || 'classic', s.dir || 'vertical', s.deg === undefined ? '' : `${s.deg} degrees`, s.size ? `size ${s.size}` : '', s.stretch === false ? 'own shapes' : '', s.text === undefined ? '' : (s.text ? 'tall bar' : 'no header')].filter(Boolean).join(', ');

/**
 * Draw each of these covers and check them together: no title missing or
 * beside itself, the least visible title at `least` or more, every corner
 * and edge of the page covered. `pics` collects a picture of each.
 */
async function checkCovers(page, check, covers, n, what, least, list, pics = null) {
  const seen = [];
  for (const s of list) {
    const drawn = await draw(page, covers, s);
    seen.push({ s, drawn, m: coverShowing(drawn, n) });
    if (pics) pics.push({ label: `${n} ${name(s)}`, row: !pics.length, thumb: `data:image/png;base64,${(await frontCoverPng(page, 230, 577)).toString('base64')}` });
  }
  const bad = test => seen.filter(({ m, drawn }) => test(m, drawn)).map(({ s, m }) => `${name(s)}: ${m.missing} missing, least ${pct(m.least)}, ${m.beside} beside, ${m.apart.toFixed(2)} apart`).join(' | ');
  const worst = seen.reduce((a, b) => (b.m.least < a.m.least ? b : a));
  check(!bad(m => m.missing), `${what}: all ${n} titles on every cover (${seen.length} drawn)`, bad(m => m.missing));
  check(!bad(m => m.least < least), `${what}: every title at least ${pct(least)} visible in one piece (least: ${pct(worst.m.least)}, ${name(worst.s)})`, bad(m => m.least < least));
  check(!bad(m => m.beside || m.apart < 1.4), `${what}: no title beside itself, copies at least 1.4 cover heights apart (closest ${Math.min(...seen.map(x => x.m.apart)).toFixed(2)})`, bad(m => m.beside || m.apart < 1.4));
  return seen;
}

/** Points of the page, out to its edges, that no cover or its gutter reaches. */
function uncovered({ W, H, zoneTop, zoneBottom, tilt, cells }) {
  const rad = tilt * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad), G = 50;
  const holes = [];
  for (let x = 0; x <= W; x += W / 24) {
    for (let y = 0; y <= H; y += H / 60) {
      if (zoneBottom > zoneTop && y >= zoneTop && y <= zoneBottom) continue;   // under the bar
      const hit = cells.some(c => {
        const dx = x - c.cx, dy = y - c.cy;
        return Math.abs(dx * cos + dy * sin) <= c.w / 2 + G && Math.abs(dy * cos - dx * sin) <= c.h / 2 + G;
      });
      if (!hit) holes.push(`${Math.round(x)},${Math.round(y)}`);
    }
  }
  return holes;
}

for (const n of [15, 18]) {
  section(`${n} covers, starting tilt and size`, async (page, check, _, base) => {
    const covers = await jacketCovers(page, Array.from({ length: n }, (_, i) => ASPECTS[i % ASPECTS.length]));   // real titles, for the sheet
    await openList(page, base, covers, 'trifold', n);
    const list = POSITIONS.flatMap(pos => DIRECTIONS.map((dir, i) => ({ pos, dir, stretch: (POSITIONS.indexOf(pos) + i) % 2 === 0 })));
    const seen = await checkCovers(page, check, covers, n, `${n} covers, every bar position and offset`, 0.9, list, pictures[n] = []);
    // Classic's covers are 0.89 in wide at 15 and 0.74 in at 18 (SPEC.md 7).
    const widths = seen.filter(x => x.s.stretch).map(x => x.drawn.cells[0].w / IN);
    const min = n === 15 ? 0.65 : 0.6;
    check(Math.min(...widths) >= min, `${n} covers: covers print at least ${min} in wide (${Math.min(...widths).toFixed(2)} to ${Math.max(...widths).toFixed(2)} in)`, JSON.stringify(widths));
    const holes = seen.flatMap(x => uncovered(x.drawn).map(h => `${name(x.s)} at ${h}`));
    check(!holes.length, `${n} covers: nothing left uncovered out to the edges and corners`, holes.slice(0, 5).join(' | '));
    const again = await draw(page, covers, list[0]);
    check(JSON.stringify(again) === JSON.stringify(seen[0].drawn), `${n} covers: the same settings draw the same cover`, 'the covers moved');
  });

  section(`${n} covers, ends of the ranges`, async (page, check, covers, base) => {
    await openList(page, base, covers, 'trifold', n);
    const at = (size, deg) => DIRECTIONS.map(dir => ({ deg, size, dir, stretch: (dir === 'vertical') === (deg > 0) }));
    const small = await checkCovers(page, check, covers, n, `${n} covers, Cover Size 50, tilt -45 to 45`, 0.97, [-45, 45].flatMap(deg => at(50, deg)));
    await checkCovers(page, check, covers, n, `${n} covers, Cover Size 100, tilt -45 to 45`, 0.9, [-45, 0, 45].flatMap(deg => at(100, deg)));
    const large = await checkCovers(page, check, covers, n, `${n} covers, Cover Size 110, tilt -45 to 45`, 0.6, [-45, 0, 45].flatMap(deg => at(110, deg)));
    const holes = small.concat(large).flatMap(x => uncovered(x.drawn).map(h => `${name(x.s)} at ${h}`));
    check(!holes.length, `${n} covers: nothing left uncovered at 50 or 110`, holes.slice(0, 5).join(' | '));
    const [tall, none] = await checkCovers(page, check, covers, n, `${n} covers, a five-line header and no header`, 0.9, [{ text: TALL }, { text: '' }]);
    check(tall.drawn.zoneBottom - tall.drawn.zoneTop > 900 && none.drawn.zoneBottom === 0,
      `${n} covers: the header's bar is ${pct((tall.drawn.zoneBottom - tall.drawn.zoneTop) / 4800)} of the page; no header, no white strip`, JSON.stringify([tall.drawn.zoneTop, tall.drawn.zoneBottom, none.drawn.zoneTop, none.drawn.zoneBottom]));
  });
}

section('bifold', async (page, check, covers, base) => {
  const cases = POSITIONS.flatMap(pos => DIRECTIONS.map(dir => ({ pos, dir })));
  const least = {};
  for (const [format, n] of [['bifold', 12], ['bifold', 16], ['trifold', 15], ['trifold', 18]]) {
    await openList(page, base, covers, format, n);
    const seen = [];
    for (const s of cases) seen.push(coverShowing(await draw(page, covers, s), n));
    const shares = seen.map(m => m.least).sort((a, b) => a - b);
    least[n] = { worst: shares[0], middle: (shares[4] + shares[5]) / 2, average: seen.reduce((sum, m) => sum + m.shown.reduce((a, b) => a + b, 0) / n, 0) / seen.length };
  }
  const says = n => `${pct(least[n].worst)}, ${pct(least[n].middle)}, ${(least[n].average * 100).toFixed(1)} %`;
  for (const n of [15, 18]) {
    check(['worst', 'middle', 'average'].every(k => least[n][k] >= least[12][k] && least[n][k] >= least[16][k]),
      `${n} covers against the bifold's 12 and 16, over every bar position and offset (least visible title on the worst cover, on the middle one, all titles on average): ${says(n)}; bifold ${says(12)} and ${says(16)}`, JSON.stringify(least));
  }
});

// The bifold's covers, as drawn at commit e05ed16: each draw's title, place
// and size, to the pixel. No header, so no font can move them.
const BIFOLD_DRAWS = {
  '12 classic, vertical': '49 0b613fb03960',
  '12 center, horizontal, own shapes': '43 3d513efbc12a',
  '12 classic, horizontal, 15 degrees, size 80': '63 72372d8add8c',
  '16 classic, vertical': '49 6cb4a94a5602',
  '16 center, horizontal, own shapes': '43 05ceb8a77a8e',
  '16 classic, horizontal, 15 degrees, size 80': '63 08f7f28cc7b8',
  '20 classic, vertical': '49 bbea2d91ea2b',
  '20 center, horizontal, own shapes': '43 a25c875dde93',
  '20 classic, horizontal, 15 degrees, size 80': '63 ee7356f335f7',
};
section('bifold unchanged', async (page, check, covers, base) => {
  for (const n of [12, 16, 20]) {
    await openList(page, base, covers, 'bifold', n);
    for (const s of [{ dir: 'vertical' }, { dir: 'horizontal', pos: 'center', stretch: false }, { dir: 'horizontal', deg: 15, size: 80 }]) {
      const { cells } = await draw(page, covers, { ...s, text: '' });
      const key = `${n} ${name(s)}`;
      const hash = createHash('sha256').update(cells.map(c => [c.t, c.cx, c.cy, c.w, c.h].map(Math.round).join(',')).join(';')).digest('hex').slice(0, 12);
      check(BIFOLD_DRAWS[key] === `${cells.length} ${hash}`, `bifold without ?trifold=1, ${key}: ${cells.length} draws, as before 7.4`, `${cells.length} ${hash}, not ${BIFOLD_DRAWS[key]}`);
    }
  }
}, '/index.html');

try {
  const todo = queue.slice();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (todo.length) await runSection(todo.shift()); }));
  queue.forEach(({ out }) => console.log(out.join('\n')));
  const { page } = await openApp(browser, origin);
  await coverSheet(page, [15, 18].flatMap(n => pictures[n] || []), join(TOOL_DIR, 'out', 'review', '7.4-tilted-positions.png'));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `7.4: ${failures} FAILED` : '7.4: all checks pass');
process.exit(failures ? 1 : 0);
