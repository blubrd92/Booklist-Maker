#!/usr/bin/env node
/**
 * Chunk 7.2 acceptance: Masonry on the tri-fold cover (PLAN.md stage 7,
 * SPEC.md 7; decision A32).
 *
 *   1. 15 and 18 covers, book-shaped and very mixed, at every title bar
 *      place with headers of one to four lines: a 1913 x 4800 cover, every
 *      title whole at least once, none beside itself, each at its own
 *      proportions, in as few columns as the plan allows (four for books,
 *      three or four for mixed shapes: 0.73 or 1 in wide, not 0.46)
 *   2. the bar is where the menu says, within 4% of the page
 *   3. an emptied header leaves no gap; the finished image has every title
 *   4. the bifold keeps its five columns, with ?trifold=1 too
 *
 * Saves every cover on one sheet: tools/trifold-check/out/7.2-masonry.png.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BAR_PLACES, COVER_HEADERS, DRAWN_COVER_PROBE, MIXED_ASPECTS, TOOL_DIR, contactSheet, coverFaults, coverHues, drawPlannedCover, frontCoverPng,
  launchBrowser, loadBooklist, makeLegibleCovers, makeSolidCovers, readFrontCover, readTitlesOnCover, runSections, serveRepo, starredState,
} from '../lib.mjs';

const J = JSON.stringify;
const PLACE = { top: 0, classic: 0.22, center: 0.5, lower: 0.75, bottom: 1 }; // of the page left over
const BESIDE = 59;            // a title closer to itself than this (px; the gutter is 50) is beside itself

const { server, origin } = await serveRepo(8772);
const browser = await launchBrowser();
const columnsOf = covers => new Set(covers.map(c => Math.round(c.x))).size;
const draw = (page, covers, header, place) => drawPlannedCover(page, covers, { layout: 'masonry', header, place });

const sheets = [];
const sections = [];
[15, 18].forEach(n => ['books', 'mixed'].forEach((shape, k) => {
  const pictures = [];
  sheets.push(pictures);
  sections.push({
    name: `${n} ${shape}`,
    run: async (page, base, check) => {
      const covers = await makeLegibleCovers(page, shape === 'books' ? Array(n).fill(2 / 3) : MIXED_ASPECTS.slice(0, n));
      await loadBooklist(page, starredState(base, covers, n));
      for (const [i, place] of BAR_PLACES.entries()) {
        for (const lines of [0, 2].map(d => (i + k + d + (n === 18 ? 2 : 0)) % 4 + 1)) {
          const d = await draw(page, covers, COVER_HEADERS[lines - 1], place);
          const { img } = await readFrontCover(page);
          const { missing, beside } = coverFaults(d, n, BESIDE);
          const columns = columnsOf(d.covers);
          const off = (d.bar.y - (4800 - d.bar.h) * PLACE[place]) / 4800;
          const bent = d.covers.filter(c => Math.abs(c.w / c.h / c.aspect - 1) > 0.01).length;
          check(img && img.naturalW === 1913 && img.naturalH === 4800 && !missing.length && !beside.length && !bent
            && (columns === 4 || (shape === 'mixed' && columns === 3))
            && Math.abs(off) <= (place === 'top' || place === 'bottom' ? 0.0001 : 0.0401),
          `${n} ${shape}, bar ${place}, ${lines}-line header: ${columns} columns of ${(d.covers[0].w / 600).toFixed(2)} in, every title whole, bar ${(off * 100).toFixed(1)}% off its place`,
          J({ missing, beside, bent, columns, off, img }));
          pictures.push({ label: `${n} ${shape}, ${place}, ${lines}-line`, src: `data:image/png;base64,${(await frontCoverPng(page, 306, 768)).toString('base64')}` });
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
    for (const place of ['classic', 'lower']) {
      await draw(page, covers, COVER_HEADERS[1], place);
      const on = await readTitlesOnCover(page, hues);
      check(on.length === 18, `18 books, bar ${place}: the finished image shows all 18`, J(on));
    }
    const d = await draw(page, covers, '', 'classic');
    const { missing, beside } = coverFaults(d, 18, BESIDE);
    const holes = [...new Set(d.covers.map(c => c.x))].filter(x => {
      const col = d.covers.filter(c => c.x === x).sort((a, b) => a.y0 - b.y0);
      return col[0].y0 > 51 || col[col.length - 1].y1 < 4749 || col.some((c, i) => i && c.y0 - col[i - 1].y1 > 51);
    });
    check(!missing.length && !beside.length && !holes.length && !d.bar, 'no header: the columns run the whole page, with no gap where the bar was', J({ missing, beside, holes, bar: d.bar }));

    await loadBooklist(page, starredState(base, covers, 12, 'bifold'));
    const b = await draw(page, covers, COVER_HEADERS[0], 'classic');
    check(b.canvasW === 3000 && columnsOf(b.covers) === 5 && b.covers.every((c, i) => c.t === i % 12 + 1), 'the bifold keeps five columns, its titles in list order', J([b.canvasW, columnsOf(b.covers)]));
  },
});

let failures;
try {
  failures = await runSections(browser, origin, sections, { initScript: DRAWN_COVER_PROBE });
  mkdirSync(join(TOOL_DIR, 'out'), { recursive: true });
  writeFileSync(join(TOOL_DIR, 'out', '7.2-masonry.png'), await contactSheet(browser, sheets.flat(),
    { perRow: 10, width: 230, title: 'Masonry on the tri-fold: 15 and 18 covers, every title bar place, headers of one to four lines' }));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `7.2: ${failures} FAILED` : '7.2: all checks pass');
process.exit(failures ? 1 : 0);
