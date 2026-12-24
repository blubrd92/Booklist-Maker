#!/usr/bin/env node
/**
 * Chunk CP-B.4 acceptance: a title pulled straight up or down by its handle
 * follows the pointer (fixed on main, December 24, 2026).
 *
 * The handle sits beside the block, where Sortable 1.15.0 reads the pointer
 * as "insert first" or "insert last"; keepDragInTitleColumn() in app.js
 * keeps it in the column. Checked on every title panel of both formats, with
 * the pointer staying on the handle's own line the whole way:
 *
 *   - each title pulled over every other title of its panel lands there, and
 *     the number shown mid-drag says so
 *   - released over a greyed-out star, the drag still ends
 *
 * Tri-fold panels sit side by side, so the middle and back panels' handles
 * hang over the neighbour to their left: the pull must not leave its panel.
 */

import {
  bookEntry, dragTitle, launchBrowser, loadBooklist, openApp, readTitlePanels, saveBooklist,
  serveRepo, settle,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const FORMATS = {
  bifold: { path: '/index.html', count: 13, order: ['inside-left-panel', 'inside-right-panel', 'back-cover-panel'] },
  trifold: {
    path: '/index.html?trifold=1', count: 18,
    order: ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'],
  },
};

const blockSel = (panel, n) => `#${panel} > .list-item:nth-child(${n})`;
const titles = async (page, order) => {
  const panels = await readTitlePanels(page);
  return order.flatMap(id => panels[id].map(b => b.title));
};

/** Viewport point on `from`'s handle line, level with the middle of `to`. */
const levelWith = (page, from, to) => page.evaluate(([a, b]) => {
  const h = document.querySelector(`${a} .drag-handle`).getBoundingClientRect();
  const t = document.querySelector(b).getBoundingClientRect();
  return { x: h.left + h.width / 2, y: t.top + t.height / 2 };
}, [from, to]);

/** One page per job, so the panels are pulled side by side. */
const JOBS = [
  ['bifold', ['inside-left-panel', 'back-cover-panel']],
  ['bifold', ['inside-right-panel']],
  ['trifold', ['inside-left-panel', 'inside-middle-panel', 'back-cover-panel']],
  ['trifold', ['inside-right-panel', 'flap-panel']],
];

async function run(browser, origin, format, mine) {
  const { path, count, order } = FORMATS[format];
  const { context, page, errors } = await openApp(browser, origin, { path, viewport: { width: 1600, height: 2000 } });
  const state = await saveBooklist(page);
  state.ui.format = format;
  state.books = Array.from({ length: 20 }, (_, i) => (i < count
    ? { ...bookEntry(i), title: `T${i + 1}`, includeInCollage: i < 12 }
    : state.books[i]));
  await loadBooklist(page, state, `${format}.booklist`);
  const start = await titles(page, order);
  check(start.length === count, `${format}: ${count} titles open`, JSON.stringify(start));

  const panels = await readTitlePanels(page);
  let before = 0;
  for (const panel of order) {
    const size = panels[panel].length;
    if (!mine.includes(panel)) { before += size; continue; }
    const wrong = [];
    let pulls = 0;
    for (let a = 1; a <= size; a++) {
      for (let b = 1; b <= size; b++) {
        if (a === b) continue;
        pulls++;
        const from = blockSel(panel, a);
        const mid = await dragTitle(page, from, await levelWith(page, from, blockSel(panel, b)));
        const want = start.filter(t => t !== `T${before + a}`);
        want.splice(before + b - 1, 0, `T${before + a}`);
        const now = await titles(page, order);
        if (mid.ghost?.panel !== panel || mid.ghost.number !== before + b || now.join() !== want.join()) {
          wrong.push(`${before + a} over ${before + b}: shown ${mid.ghost?.number} in ${mid.ghost?.panel}, landed ${now.indexOf(`T${before + a}`) + 1}`);
        }
        if (now.join() !== start.join()) {
          await page.evaluate(() => document.getElementById('btn-undo').click());
          await settle(page, 150);
        }
      }
    }
    check(wrong.length === 0, `${format}: ${pulls} straight pulls in ${panel} land under the pointer`, wrong.join(' | '));
    before += size;
  }
  check((await titles(page, order)).join() === start.join(), `${format}: undo restored the order after every pull`);

  if (format === 'bifold' && mine.includes('back-cover-panel')) {
    const greyed = blockSel('back-cover-panel', 3);
    const at = await page.evaluate(sel => {
      const s = document.querySelector(`${sel} .star-button`);
      const r = s.getBoundingClientRect();
      return { disabled: s.disabled, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, greyed);
    check(at.disabled, 'bifold: title 13\'s star is greyed out with 12 covers starred');
    await dragTitle(page, greyed, { x: at.x - 1, y: at.y - 1 });
    await settle(page, 150);
    const stuck = await page.evaluate(() => document.body.classList.contains('is-dragging-title'));
    check(!stuck, 'bifold: released over a greyed-out star, the drag ends', 'the title is still attached to the pointer');
  }

  check(errors.length === 0, `${format}: no page errors`, errors.join(' | '));
  await context.close();
}

const { server, origin } = await serveRepo(8762);
const browser = await launchBrowser();
try {
  await Promise.all(JOBS.map(([f, mine]) => run(browser, origin, f, mine).catch(err => check(false, `${f} ran to the end`, err.stack))));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-B.4: ${failures} checks failed` : 'CP-B.4: all checks passed');
process.exit(failures ? 1 : 0);
