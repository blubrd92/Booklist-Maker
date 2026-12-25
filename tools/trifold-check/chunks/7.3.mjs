#!/usr/bin/env node
/**
 * Chunk 7.3 acceptance: Staggered on the tri-fold cover (PLAN.md stage 7,
 * SPEC.md 7; decision A33).
 *
 *   1. 15 and 18 covers, book-shaped (Stretch on, the default) and very
 *      mixed (Stretch off and on), at every title bar place with headers of
 *      one to four lines: a 1913 x 4800 cover, every title whole at least
 *      once, none beside itself; five or six rows for books and stretched
 *      covers, up to seven for mixed ones at their own proportions
 *   2. rows of one height run off both sides of the page, no gap lines up
 *      with one in the row beside it, and the bar takes the place the menu
 *      gives it: before the first row, after one, halfway, before the last,
 *      after them all
 *   3. an emptied header leaves no gap; the finished image has every title
 *   4. the bifold keeps its four rows, with ?trifold=1 too
 *
 * Saves every cover on one sheet: tools/trifold-check/out/7.3-staggered.png.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BAR_PLACES, COVER_HEADERS, DRAWN_COVER_PROBE, MIXED_ASPECTS, TOOL_DIR, contactSheet, coverFaults, coverHues, drawPlannedCover, frontCoverPng,
  launchBrowser, loadBooklist, makeLegibleCovers, makeSolidCovers, readFrontCover, readTitlesOnCover, runSections, serveRepo, starredState,
} from '../lib.mjs';

const J = JSON.stringify;
const GUTTER = 50;
const BESIDE = 59;            // a title closer to itself than this (px) is beside itself

const { server, origin } = await serveRepo(8773);
const browser = await launchBrowser();
const draw = (page, covers, header, place, stretch) => drawPlannedCover(page, covers, { layout: 'staggered', header, place, stretch });

/** The covers row by row, top to bottom, each row left to right. */
const rowsOf = ({ covers }) => [...new Set(covers.map(c => Math.round(c.y)))].sort((a, b) => a - b)
  .map(y => covers.filter(c => Math.round(c.y) === y).sort((a, b) => a.x0 - b.x0));
/** Rows with white at a side, or a gap wider than the gutter. */
const openRows = rows => rows.filter(r => r[0].x0 > GUTTER + 1 || r[r.length - 1].x1 < 1912 - GUTTER || r.some((c, i) => i && c.x0 - r[i - 1].x1 > GUTTER + 1)).length;
/** The least distance between gaps of neighbouring rows, as a share of a stretched cover and its gutter. */
const leastOffset = rows => Math.min(...rows.slice(1).flatMap((r, i) => r.filter(c => c.x > GUTTER)
  .map(c => Math.min(...rows[i].map(o => Math.abs(o.x - c.x))) / (c.w + GUTTER))));

const sheets = [];
const sections = [];
[15, 18].forEach(n => [['books', true], ['mixed', false], ['mixed', true]].forEach(([shape, stretch], k) => {
  const name = `${n} ${shape}, Stretch ${stretch ? 'on' : 'off'}`;
  const pictures = [];
  sheets.push(pictures);
  sections.push({
    name,
    run: async (page, base, check) => {
      const covers = await makeLegibleCovers(page, shape === 'books' ? Array(n).fill(2 / 3) : MIXED_ASPECTS.slice(0, n));
      await loadBooklist(page, starredState(base, covers, n));
      for (const [i, place] of BAR_PLACES.entries()) {
        for (const lines of [0, 2].map(d => (i + k + d + (n === 18 ? 2 : 0)) % 4 + 1)) {
          const d = await draw(page, covers, COVER_HEADERS[lines - 1], place, stretch);
          const { img } = await readFrontCover(page);
          const { missing, beside } = coverFaults(d, n, BESIDE);
          const rows = rowsOf(d);
          const above = rows.filter(r => r[0].y < d.bar.y).length;
          const heights = Math.max(...d.covers.map(c => c.h)) - Math.min(...d.covers.map(c => c.h));
          const bent = d.covers.filter(c => Math.abs(c.w / c.h / (stretch ? 2 / 3 : c.aspect) - 1) > 0.01).length;
          const offset = stretch ? leastOffset(rows) : 1;
          check(img && img.naturalW === 1913 && img.naturalH === 4800 && !missing.length && !beside.length && !bent && heights < 1 && !openRows(rows)
            && rows.length >= (n === 15 ? 5 : 6) && rows.length <= (stretch ? 6 : 7) && offset > 0.2
            && above === { top: 0, classic: 1, center: Math.floor(rows.length / 2), lower: rows.length - 1, bottom: rows.length }[place],
          `${name}, bar ${place}, ${lines}-line header: ${rows.length} rows of ${(d.covers[0].h / 600).toFixed(2)} in, ${above} above the bar, every title whole${stretch ? `, gaps ${(offset * 100).toFixed(0)}% apart` : ''}`,
          J({ missing, beside, bent, heights, open: openRows(rows), rows: rows.length, above, offset, img }));
          pictures.push({ label: `${n} ${shape}${stretch && shape === 'mixed' ? ', stretched' : ''}, ${place}, ${lines}-line`, src: `data:image/png;base64,${(await frontCoverPng(page, 306, 768)).toString('base64')}` });
        }
      }
    },
  });
}));

sections.push({
  name: 'no header, finished image, bifold',
  run: async (page, base, check) => {
    const hues = coverHues(18);
    const covers = await makeSolidCovers(page, hues);
    await loadBooklist(page, starredState(base, covers, 18));
    for (const place of BAR_PLACES) {
      await draw(page, covers, COVER_HEADERS[1], place);
      const on = await readTitlesOnCover(page, hues);
      check(on.length === 18, `18 books, bar ${place}: the finished image shows all 18`, J(on));
    }
    const d = await draw(page, covers, '', 'classic');
    const { missing, beside } = coverFaults(d, 18, BESIDE);
    const rows = rowsOf(d);
    const holes = rows.filter((r, i) => i && r[0].y - rows[i - 1][0].y - r[0].h > GUTTER + 1).length;
    check(!missing.length && !beside.length && !holes && !d.bar && rows[0][0].y < 1 && Math.abs(rows[rows.length - 1][0].y1 - 4800) < 1,
      'no header: the rows run the whole page, with no gap where the bar was', J({ missing, beside, holes, bar: d.bar }));

    await loadBooklist(page, starredState(base, covers, 12, 'bifold'));
    const b = await draw(page, covers, COVER_HEADERS[0], 'classic');
    check(b.canvasW === 3000 && rowsOf(b).length === 4, 'the bifold keeps four rows', J([b.canvasW, rowsOf(b).length]));
  },
});

let failures;
try {
  failures = await runSections(browser, origin, sections, { initScript: DRAWN_COVER_PROBE });
  mkdirSync(join(TOOL_DIR, 'out'), { recursive: true });
  writeFileSync(join(TOOL_DIR, 'out', '7.3-staggered.png'), await contactSheet(browser, sheets.flat(),
    { perRow: 10, width: 230, title: 'Staggered on the tri-fold: 15 and 18 covers, every title bar place, headers of one to four lines, Stretch on and off' }));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `7.3: ${failures} FAILED` : '7.3: all checks pass');
process.exit(failures ? 1 : 0);
