#!/usr/bin/env node
/**
 * Chunk 6.4 acceptance: Honeycomb and Jigsaw on the tri-fold's narrow cover
 * (PLAN.md 6.4, SPEC.md 7; decision A30). The rules themselves are unit
 * tested at every size (tests/book-utils.test.js); this draws the covers.
 *
 *   1. both layouts, 15 and 18 covers, at every title bar position, with
 *      headers of one to four lines and with none, and Jigsaw, which cuts its pieces to
 *      the covers' shapes, for lists of books, mixed shapes, all squares
 *      and very mixed shapes: 1913 x 4800, every title whole at
 *      least once, clear of the title bar and of the page's edges, and no
 *      two copies of a title touching
 *   2. Honeycomb at Cover Sizes from 50 to 110, and its other backdrops
 *   3. a header taller than the page neither hangs nor breaks any of the
 *      six layouts, in either format, and the covers return once it is put right
 *   4. the bifold's planning numbers are still the original ones
 *
 * Saves out/review/6.4-honeycomb-jigsaw.png for the checkpoint.
 */

import { join } from 'node:path';
import {
  COLLAGE_VARIANTS, COVER_DRAW_PROBE, SAMPLE_COVER_ASPECTS, TOOL_DIR, collageState, coverSheet, drawCover, jacketCovers, launchBrowser,
  loadBooklist, openApp, saveBooklist, serveRepo,
} from '../lib.mjs';

const W = 1913, H = 4800;
const BARS = ['top', 'classic', 'center', 'lower', 'bottom'];
const HEADERS = ['Staff Picks', 'Staff Picks\nWinter Reading', "Women's History Month\nBiographies and Memoirs\nMarch 2027",
  'Novelas en español\npara el verano\nBiblioteca Pública\nJunio y julio'];
const VERY_MIXED = [0.66, 1, 0.68, 1.33, 0.55, 0.67, 0.8, 0.66, 0.62, 1, 1.25, 0.6, 0.75, 0.67, 0.9, 0.7, 1.33, 0.68];
const SHAPES = {
  books: i => [0.66, 0.67, 0.65, 0.68][i % 4],
  mixed: i => SAMPLE_COVER_ASPECTS[i % SAMPLE_COVER_ASPECTS.length],
  squares: () => 1,
  'very mixed': i => VERY_MIXED[i],
};
/** Bar positions paired with header lengths, so four or five draws see them all. */
const LOOKS = [['classic', 1], ['top', 0], ['center', 3], ['lower', 2], ['bottom', 1]];

let failures = 0;
const check = (out, ok, what, why = '') => {
  if (!ok) failures++;
  out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
};

const { server, origin } = await serveRepo(8766);
const browser = await launchBrowser();
const tiles = {};

/**
 * What is wrong with a drawn cover, '' when nothing: each title's best copy
 * must be whole (`least` of its box above 100% Cover Size), and no two
 * copies of one title may touch: Honeycomb's cells when their centers are
 * nearer than about one cell, Jigsaw's pieces when their boxes meet.
 */
function faults(r, n, { honeycomb, least = 1, noBar = false }) {
  if (!r.drawn || r.w !== W || r.h !== H) return `${r.w} x ${r.h}, drawn: ${r.drawn}`;
  const bar = { ...r.rects[r.rects.length - 1] };
  if (noBar) Object.assign(bar, { y: -1, h: 0 });
  else if (bar.w !== W || bar.h < 200) return `no title bar found: ${JSON.stringify(bar)}`;
  const wrong = [];
  // Stamped cells carry 2 px of slack a side, and covers in a true grid are
  // cropped by up to 5% to share one piece width.
  const slack = honeycomb ? 3 : 30;
  for (let t = 0; t < n; t++) {
    const mine = r.pics.filter(p => p.from === t);
    const shown = p => {
      const [x0, x1, y0, y1] = [p.x + slack, p.x + p.w - slack, p.y + slack, p.y + p.h - slack];
      const wide = Math.min(W, x1) - Math.max(0, x0);
      const high = Math.min(H, y1) - Math.max(0, y0) - Math.max(0, Math.min(bar.y + bar.h, y1) - Math.max(bar.y, y0));
      return Math.max(0, wide) * Math.max(0, high) / ((x1 - x0) * (y1 - y0));
    };
    const best = Math.max(0, ...mine.map(shown));
    if (best < least - 1e-6) wrong.push(`title ${t + 1} shows ${(best * 100).toFixed(0)}% at best`);
    mine.forEach((p, i) => mine.slice(i + 1).forEach(q => {
      const dx = Math.abs(p.x + p.w / 2 - q.x - q.w / 2), dy = Math.abs(p.y + p.h / 2 - q.y - q.h / 2);
      if (honeycomb ? Math.hypot(dx, dy) < p.w * 1.15 : dx <= (p.w + q.w) / 2 + 2 && dy <= (p.h + q.h) / 2 + 2) wrong.push(`two copies of title ${t + 1} touch`);
    }));
  }
  if (r.pics.some(p => p.from === undefined)) wrong.push('a picture that is no title of the list');
  return wrong.slice(0, 4).join('; ');
}

async function run({ n, shape, out }) {
  const { context, page, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1', initScript: COVER_DRAW_PROBE });
  try {
    const covers = await jacketCovers(page, Array.from({ length: n }, (_, i) => SHAPES[shape](i)));
    await loadBooklist(page, collageState(await saveBooklist(page), covers));
    for (const layout of ['honeycomb', 'jigsaw']) {
      const looks = layout === 'jigsaw' || shape === 'mixed' ? LOOKS : shape === 'very mixed' ? [LOOKS[2]] : [];
      if (!looks.length) continue;
      const bad = [];
      for (const [bar, lines] of looks.length > 1 ? looks.concat([['classic', -1]]) : looks) {
        const onSheet = (shape === 'mixed') || (shape === 'squares' && layout === 'jigsaw' && bar === 'classic') || (shape === 'very mixed' && bar === 'center');
        const r = await drawCover(page, { layout, bar, header: HEADERS[lines] || '', thumb: onSheet ? 200 : 0 });
        const why = faults(r, n, { honeycomb: layout === 'honeycomb', noBar: lines < 0 });
        if (why) bad.push(lines < 0 ? `no header: ${why}` : `bar ${bar}, ${lines + 1} lines: ${why}`);
        if (onSheet && lines >= 0) tiles[`${layout} ${n} ${shape} ${bar}`] = r.thumb;
      }
      check(out, !bad.length, `${layout}, ${n} ${shape}: every title whole and no copies touching, ${looks.length > 1 ? 'at all five bar positions, 1 to 4 header lines and none' : 'bar center, 4 header lines'}`, bad.join(' | '));
    }
    if (shape === 'very mixed') {
      const bad = [];
      for (let pct = 50; pct <= 110; pct += 10) {
        // The bar positions in turn; 110 at the top bar is the hardest case (A30).
        const bar = pct === 110 ? 'top' : BARS[(pct / 10) % 5];
        const r = await drawCover(page, { layout: 'honeycomb', bar, header: HEADERS[2], coverSize: pct, thumb: [50, 80, 110].includes(pct) ? 200 : 0 });
        // PLAN.md's floor is 80% of the cell, a hexagon, and the unit tests
        // hold that. This sees only each cell's square box, whose cut
        // corners count although nothing is drawn there, so the same cell
        // can read a few percent lower here.
        const why = faults(r, n, { honeycomb: true, least: pct > 100 ? 0.75 : 1 });
        if (why) bad.push(`${pct}%, bar ${bar}: ${why}`);
        if (r.thumb) tiles[`honeycomb ${n} Cover Size ${pct}`] = r.thumb;
      }
      check(out, !bad.length, `honeycomb, ${n}: Cover Size 50 to 110, every title whole up to 100 and nearly whole above`, bad.join(' | '));
      for (const backdrop of ['sharp', 'color']) {
        const why = faults(await drawCover(page, { layout: 'honeycomb', header: HEADERS[0], backdrop }), n, { honeycomb: true });
        check(out, !why, `honeycomb, ${n}: the ${backdrop} backdrop draws too`, why);
      }
    }
    check(out, !errors.length, `${n} ${shape}: no page errors`, errors.join(' | '));
  } catch (err) {
    check(out, false, `${n} ${shape}: script error`, String(err && err.stack).split('\n').slice(0, 4).join(' | '));
  } finally {
    await context.close();
  }
}

/**
 * A header typed as tall as the page (200 pt for 20) once hung Jigsaw for
 * good on lists of mixed shapes. Every layout must draw it, header and all,
 * and the cover must come back when the size is put right.
 */
async function tallHeaders(out) {
  for (const [format, n, size, lines] of [['trifold', 15, 200, 'STAFF\nPICKS'], ['bifold', 12, 400, 'STAFF\nPICKS']]) {
    const { context, page, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1', initScript: COVER_DRAW_PROBE });
    const draw = (v, pt) => Promise.race([
      drawCover(page, { layout: v.layout, shelves: v.shelves, header: `${lines}\n${lines}`, controls: { 'cover-advanced-toggle': false, 'cover-font-size': pt } }),
      new Promise(done => { setTimeout(() => done(null), 15000); }),
    ]);
    const covers = await jacketCovers(page, Array.from({ length: n }, (_, i) => SHAPES.mixed(i)));
    await loadBooklist(page, collageState(await saveBooklist(page), covers, { format }));
    const bad = [];
    for (const v of COLLAGE_VARIANTS) {
      const tall = await draw(v, size);
      if (!tall) { bad.push(`${v.name} hangs`); break; }
      const bar = tall.rects.filter(q => q.fill !== '#ffffff' && q.h > 1000).pop();
      if (!bar || bar.h < H) bad.push(`${v.name}: header ${bar && Math.round(bar.h)} px`);
      const back = await draw(v, format === 'trifold' ? 20 : 40);
      if (!back || new Set(back.pics.map(p => p.from)).size < n) bad.push(`${v.name}: ${back && new Set(back.pics.map(p => p.from)).size} titles once corrected`);
    }
    check(out, !bad.length && !errors.length, `${format}: a header taller than the page draws in every layout, and the covers come back at ${format === 'trifold' ? 20 : 40} pt`, bad.concat(errors).join(' | '));
    await context.close().catch(() => {});
  }
}

try {
  const jobs = [15, 18].flatMap(n => Object.keys(SHAPES).map(shape => ({ n, shape, out: [] })));
  const todo = jobs.slice().sort((a, b) => (b.shape === 'very mixed') - (a.shape === 'very mixed'));
  await Promise.all([0, 1, 2].map(async () => { while (todo.length) await run(todo.shift()); }));
  jobs.forEach(({ out }) => console.log(out.join('\n')));

  const out = [];
  await tallHeaders(out);
  const { page } = await openApp(browser, origin);
  const bifold = await page.evaluate(() => {
    const { honeycomb, jigsaw } = window.CONFIG.FORMATS.bifold;
    return JSON.stringify({ honeycomb, jigsaw });
  });
  check(out, bifold === '{"honeycomb":{"linePt":6,"phases":4},"jigsaw":{"maxRows":7,"apart":false}}', 'the bifold plans both layouts as it always did (check:bifold compares the covers)', bifold);
  const row = (names) => names.map((name, i) => ({ label: name.replace(' very mixed', ' v. mixed'), thumb: tiles[name], row: i === 0 })).filter(t => t.thumb);
  await coverSheet(page, [15, 18].flatMap(n => [
    ...row(BARS.map(bar => `honeycomb ${n} mixed ${bar}`).concat([50, 80, 110].map(p => `honeycomb ${n} Cover Size ${p}`))),
    ...row(BARS.map(bar => `jigsaw ${n} mixed ${bar}`).concat(`jigsaw ${n} squares classic`, `jigsaw ${n} very mixed center`, `honeycomb ${n} very mixed center`)),
  ]), join(TOOL_DIR, 'out', 'review', '6.4-honeycomb-jigsaw.png'));
  check(out, true, 'contact sheet: tools/trifold-check/out/review/6.4-honeycomb-jigsaw.png');
  console.log(out.join('\n'));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `6.4: ${failures} FAILED` : '6.4: all checks pass');
process.exit(failures ? 1 : 0);
