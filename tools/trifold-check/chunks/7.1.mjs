#!/usr/bin/env node
/**
 * Chunk 7.1 acceptance: Classic, with and without shelves, on the
 * tri-fold's narrow cover (PLAN.md stage 7, SPEC.md 7; decision A31).
 *
 * For 15 covers (3 x 5) and 18 (3 x 6), shelves off and on, Stretch on and
 * off, at every title bar position with headers of one to four lines and none, on a
 * list of mixed cover shapes:
 *   1. every title once, in list order, whole, none overlapping, clear of
 *      the bar; the rows start at the page's top and end at its bottom
 *   2. covers at least SPEC.md 7's 0.89 in (15) and 0.74 in (18) wide; the
 *      two side margins alike, at 18 narrower than the space between covers
 *   3. Stretch on fills every place in the grid, off keeps each cover's shape
 *   4. with no header the rows are evenly spaced down the whole page, with
 *      no hole where the title bar would be, and every bar position gives
 *      the same cover (8.1, A35)
 *   5. one shelf under every row, the page's full width, and every cover
 *      stands on it, square and wide ones with Stretch off too
 * And: the bifold keeps its own spacing and shelves.
 *
 * Saves out/review/7.1-classic.png for the checkpoint.
 */

import { join } from 'node:path';
import {
  COVER_DRAW_PROBE, SAMPLE_COVER_ASPECTS, TOOL_DIR, collageState, coverSheet, drawCover, jacketCovers, launchBrowser,
  loadBooklist, openApp, saveBooklist, serveRepo,
} from '../lib.mjs';

const W = 1913, H = 4800, DPI = 600;
const HEADERS = ['Staff Picks', 'Staff Picks\nWinter Reading', "Women's History Month\nBiographies and Memoirs\nMarch 2027",
  'Novelas en español\npara el verano\nBiblioteca Pública\nJunio y julio'];
const LOOKS = [['classic', 1], ['top', 0], ['center', 3], ['lower', 2], ['bottom', 1]];
/** Without a header, where the bar would be: every place. One of them is on the sheet. */
const NO_HEADER = LOOKS.map(([bar]) => [bar, -1]);
/** With no header the rows close up (A35): no wider a gap than this, and covers between 2:3 and 3:4. */
const NO_HEADER_GAP = 100;
const SHELF = '#5d4037';
const ROWS = { 15: 5, 18: 6 };
const WIDTH_IN = { 15: 0.89, 18: 0.74 };
const aspectOf = i => SAMPLE_COVER_ASPECTS[i % SAMPLE_COVER_ASPECTS.length];
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

let failures = 0;
const check = (out, ok, what, why = '') => {
  if (!ok) failures++;
  out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
};

/** What is wrong with a drawn cover; nothing gives an empty list. */
function faults(r, n, { shelves, stretch, noBar }) {
  const { pics, rects } = r;
  if (r.w !== W || r.h !== H) return [`${r.w} x ${r.h}`];
  if (pics.length !== n || pics.some((p, i) => p.from !== i)) return [`titles drawn: ${pics.map(p => p.from + 1)}`];
  const wrong = [];
  const bar = noBar ? { y: 0, h: 0 } : rects.filter(q => q.w === W && q.h > 200 && q.fill !== '#ffffff').pop();
  const rows = Array.from({ length: ROWS[n] }, (_, k) => pics.slice(k * 3, k * 3 + 3));
  pics.forEach((p, i) => {
    if (p.x < -0.5 || p.y < -0.5 || p.x + p.w > W + 0.5 || p.y + p.h > H + 0.5) wrong.push(`title ${i + 1} runs off the page`);
    if (p.y < bar.y + bar.h && p.y + p.h > bar.y) wrong.push(`title ${i + 1} is under the bar`);
    pics.slice(i + 1).forEach((q, k) => { if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) wrong.push(`titles ${i + 1} and ${i + k + 2} overlap`); });
    const a = !stretch ? aspectOf(i) : noBar ? Math.min(0.75, Math.max(2 / 3, p.w / p.h)) : 0.75;
    if (Math.abs(p.w / p.h / a - 1) > 0.02) wrong.push(`title ${i + 1} is ${(p.w / p.h).toFixed(2)} wide to high, want ${a.toFixed(2)}`);
  });
  // A square or wide cover is as wide as its place in the grid, stretched or not.
  const slotW = Math.max(...pics.map(p => p.w));
  const centers = [0, 1, 2].map(c => pics[c].x + pics[c].w / 2);
  if (rows.some(row => row.some((p, c) => !near(p.x + p.w / 2, centers[c])))) wrong.push('the columns do not line up');
  if (!near(centers[1], W / 2) || !near(centers[0], W - centers[2])) wrong.push(`not centered: ${centers.map(Math.round)}`);
  const step = centers[1] - centers[0];
  const side = centers[0] - slotW / 2, between = step - slotW;
  if (!near(side, between * (n === 18 ? 0.6 : 1), 2)) wrong.push(`${Math.round(side)} px at the sides, ${Math.round(between)} between covers`);
  if (!shelves && slotW < WIDTH_IN[n] * DPI) wrong.push(`covers ${(slotW / DPI).toFixed(3)} in wide`);
  const shelfRects = rects.filter(q => q.fill === SHELF);
  if (shelfRects.length !== (shelves ? ROWS[n] : 0)) wrong.push(`${shelfRects.length} shelves`);
  rows.forEach((row, k) => {
    if (k && Math.min(...row.map(p => p.y)) < Math.max(...rows[k - 1].map(p => p.y + p.h))) wrong.push(`row ${k + 1} is not below row ${k}`);
    if (!shelves) return;
    const s = shelfRects.slice().sort((a, b) => a.y - b.y)[k];
    if (!row.every(p => near(p.y + p.h, s.y))) wrong.push(`row ${k + 1}: covers end at ${row.map(p => Math.round(p.y + p.h))}, shelf at ${Math.round(s.y)}`);
    if (s.x > 0.5 || s.x + s.w < W - 0.5) wrong.push(`shelf ${k + 1} spans ${Math.round(s.x)} to ${Math.round(s.x + s.w)}`);
    if (s.y < bar.y + bar.h && s.y + s.h > bar.y) wrong.push(`shelf ${k + 1} is under the bar`);
  });
  if (noBar) {
    // Where each row stands (its shelf, or its covers' middles) steps evenly;
    // Stretch on shows the gaps themselves.
    const at = rows.map((row, k) => (shelves ? shelfRects.slice().sort((a, b) => a.y - b.y)[k].y : row[0].y + row[0].h / 2));
    const steps = at.slice(1).map((y, k) => y - at[k]);
    if (Math.max(...steps) - Math.min(...steps) > 2) wrong.push(`rows step by ${steps.map(Math.round)}`);
    const gaps = rows.slice(1).map((row, k) => row[0].y - (rows[k][0].y + rows[k][0].h) - (shelves ? 50 : 0));
    if (stretch && Math.max(...gaps) > NO_HEADER_GAP) wrong.push(`${gaps.map(Math.round)} px between rows`);
  }
  // The first and last things on the page touch its edges.
  const top = Math.min(bar.y, ...pics.map(p => p.y));
  const end = Math.max(bar.y + bar.h, ...(shelves ? shelfRects.map(s => s.y + s.h) : pics.map(p => p.y + p.h)));
  const room = noBar ? 3 : 1; // an unstretched 2:3 cover's own rounding
  if (!near(top, 0, room) || !near(end, H, room)) wrong.push(`content from ${Math.round(top)} to ${Math.round(end)}`);
  return wrong;
}

const { server, origin } = await serveRepo(8767);
const browser = await launchBrowser();
const tiles = {};
const open = path => openApp(browser, origin, { path, initScript: COVER_DRAW_PROBE });

async function run({ n, shelves, out }) {
  const { context, page, errors } = await open('/index.html?trifold=1');
  try {
    const covers = await jacketCovers(page, Array.from({ length: n }, (_, i) => aspectOf(i)));
    await loadBooklist(page, collageState(await saveBooklist(page), covers));
    for (const stretch of [true, false]) {
      const bad = [];
      const sizes = [];
      const bare = new Set();
      for (const [bar, lines] of [...LOOKS, ...NO_HEADER]) {
        const r = await drawCover(page, { layout: 'classic', shelves, stretch, bar, header: HEADERS[lines] || '', thumb: 200 });
        const why = faults(r, n, { shelves, stretch, noBar: lines < 0 });
        if (why.length) bad.push(`bar ${bar}, ${lines + 1} lines: ${why.slice(0, 3).join('; ')}`);
        sizes.push(Math.max(...r.pics.map(p => p.w)) / DPI);
        if (lines < 0) {
          bare.add(JSON.stringify(r.pics.map(p => [p.x, p.y, p.w, p.h].map(Math.round))));
          tiles[`${n}${shelves ? ' shelves' : ''}${stretch ? '' : ' unstretched'} no header`] = r.thumb;
        } else tiles[`${n}${shelves ? ' shelves' : ''}${stretch ? '' : ' unstretched'} ${bar}`] = r.thumb;
      }
      if (bare.size !== 1) bad.push(`no header: ${bare.size} different covers from the five bar positions`);
      check(out, !bad.length, `${n} covers, shelves ${shelves ? 'on' : 'off'}, Stretch ${stretch ? 'on' : 'off'}: right at all five bar positions, 1 to 4 header lines, and closed up at all five with none; covers ${Math.min(...sizes).toFixed(2)} to ${Math.max(...sizes).toFixed(2)} in wide`, bad.join(' | '));
    }
    check(out, !errors.length, `${n} covers, shelves ${shelves ? 'on' : 'off'}: no page errors`, errors.join(' | '));
  } catch (err) {
    check(out, false, `${n} covers: script error`, String(err && err.stack).split('\n').slice(0, 4).join(' | '));
  } finally {
    await context.close();
  }
}

/** The bifold's own spacing (equal gutters) and shelves (a square cover centered above its shelf). */
async function bifold(out) {
  const { context, page } = await open('/index.html');
  const covers = await jacketCovers(page, Array.from({ length: 12 }, (_, i) => aspectOf(i)));
  await loadBooklist(page, collageState(await saveBooklist(page), covers, { format: 'bifold' }));
  const { pics, rects, w } = await drawCover(page, { layout: 'classic', shelves: true, stretch: false, header: HEADERS[1] });
  const shelf = rects.filter(q => q.fill === SHELF)[0];
  const [book, , square] = pics;
  const slotW = square.w;
  const step = square.x + slotW / 2 - (pics[1].x + pics[1].w / 2);
  check(out, w === 3000 && near(book.y + book.h, shelf.y) && near(square.y + square.h / 2, book.h / 2) && square.y + square.h < shelf.y - 50 && near(step - slotW, w - square.x - slotW),
    'the bifold keeps equal gutters and centers a square cover above its shelf', JSON.stringify({ book, square, shelf }));
  await context.close();
}

try {
  const jobs = [15, 18].flatMap(n => [false, true].map(shelves => ({ n, shelves, out: [] })));
  const last = [];
  const todo = jobs.map(job => () => run(job)).concat(() => bifold(last));
  await Promise.all([0, 1, 2].map(async () => { while (todo.length) await todo.shift()(); }));
  jobs.forEach(({ out }) => console.log(out.join('\n')));
  const { page } = await openApp(browser, origin);
  await coverSheet(page, [15, 18].flatMap(n => [['', ' unstretched'], [' shelves', ' shelves unstretched']].flatMap(kinds =>
    kinds.flatMap(kind => [...LOOKS, ['no header']].map(([bar]) => `${n}${kind} ${bar}`)).map((label, i) => ({ label, thumb: tiles[label], row: i === 0 })))).filter(t => t.thumb),
  join(TOOL_DIR, 'out', 'review', '7.1-classic.png'));
  check(last, true, 'contact sheet: tools/trifold-check/out/review/7.1-classic.png');
  console.log(last.join('\n'));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `7.1: ${failures} FAILED` : '7.1: all checks pass');
process.exit(failures ? 1 : 0);
