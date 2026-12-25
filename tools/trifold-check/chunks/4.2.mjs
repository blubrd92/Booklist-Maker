#!/usr/bin/env node
/**
 * Chunk 4.2 acceptance: tri-fold block sizing (docs/trifold/SPEC.md
 * section 3, PLAN.md 4.2).
 *
 *   - every tri-fold block's cover box is 95 x 114 (the bifold keeps
 *     110 x 132), wrap on and off, on screen and in print mode
 *   - a book (2:3), a square and a wide (4:3) cover are each fitted whole
 *     and centred in the box: natural proportions, inside the box, centred
 *     both ways, filling it one way
 *   - blocks are at least 114 tall, and a block with little text is
 *     exactly 114 (blank slots too); blocks span the panel's content width
 *     (306, or 300 in the 348 px flap and inside right)
 *   - the text column fills the panel: with wrapping off the fields run
 *     from the box's right edge plus 10 px to the panel's content edge
 *     (201 / 195 px); with it on title and author do, and the description
 *     reaches the content edge
 *   - fit at the Magic button's ceiling in the tool's own type, three
 *     cases (A18, re-measured in 9.3 and CP-F.1), screen and print mode: (a) the
 *     mockup's 285-character text with one-line author lines, (b) the same
 *     with the app's "By Name - CALL" lines, (c) the 293-character text
 *     with those lines. Nothing overflows; the least gap between blocks is
 *     pinned, over PLAN 4.2's 10 px floor in all three (since CP-F.1)
 *   - A8 rechecked with the 95 px box, wrapping on and off: the middle's
 *     and the back's left-side controls clear the neighbouring panel's
 *     blocks
 *   - 2.3's placeholder rechecked with the narrower blocks: a title
 *     dragged onto the text side of a block in each panel lands its
 *     placeholder there, with that panel's controls side, and the copy
 *     that follows the pointer carries the format's cover box
 *   - switching back to the bifold restores its 110 x 132 box, 132 px
 *     minimum, 480 px block and 360 px column
 */

import {
  COVER_SHAPES, LONG_DESCRIPTION, SAMPLE_DESCRIPTIONS, SPEC_LONGEST_DESCRIPTION, appByline, dragTitle, fitState,
  launchBrowser, listState, loadBooklist, measureTitleBlocks, openApp, panelFit, plainByline, saveBooklist,
  serveRepo, shapedCovers,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const LIST_SLOTS = 20;
const DESKTOP = { width: 1600, height: 2000 };
const TOL = 0.5;
const near = (a, b, tol = TOL) => Math.abs(a - b) <= tol;

// SPEC.md section 3 and the bifold's own values.
const SPEC = {
  trifold: { box: [95, 114], minHeight: 114, gap: 10, column: { 354: 201, 348: 195 }, content: { 354: 306, 348: 300 } },
  bifold: { box: [110, 132], minHeight: 132, gap: 10, column: { 528: 360 }, content: { 528: 480 } },
};
// PLAN.md 4.2: at least 10 px between blocks. The least gap of each case in
// the type the tool starts with (A57); a new type changes these numbers.
const MIN_GAP = 10;
const LEAST_GAP = { a: 26.8, b: 21.5, c: 10.7 };
const TITLE_PANELS = ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'];
const SHORT = { 'inside-left-panel': 'inside left', 'inside-middle-panel': 'middle', 'inside-right-panel': 'inside right', 'flap-panel': 'flap', 'back-cover-panel': 'back' };
const SHORT_DESCRIPTION = 'Short.';
const byPanel = blocks => {
  const out = {};
  for (const b of blocks) (out[b.panel] ||= []).push(b);
  return out;
};

/** Sizes, covers, minimum height and the text column of every shown block. */
function checkBlocks(blocks, { format, wrapOn, label, shortTitles = [] }) {
  const s = SPEC[format];
  const bad = { box: [], width: [], min: [], column: [], short: [] };
  for (const b of blocks) {
    const panelW = Math.round(b.panelContent.width + 48);
    if (!near(b.box.width, s.box[0]) || !near(b.box.height, s.box[1])) bad.box.push(`${b.title} ${b.box.width} x ${b.box.height}`);
    if (!near(b.block.left, b.panelContent.left) || !near(b.block.width, s.content[panelW])) {
      bad.width.push(`${b.title} (${SHORT[b.panel]}) ${b.block.left}+${b.block.width}, content ${b.panelContent.left}+${b.panelContent.width}`);
    }
    if (b.block.height < s.minHeight - TOL) bad.min.push(`${b.title} ${b.block.height}`);
    if (shortTitles.includes(b.title) && !near(b.block.height, s.minHeight)) bad.short.push(`${b.title} ${b.block.height}`);
    const col = b.box.right + s.gap;
    const fields = wrapOn ? [['title', b.titleBox], ['author', b.authorBox]] : [['title', b.titleBox], ['author', b.authorBox], ['description', b.descBox]];
    for (const [name, f] of fields) {
      if (!near(f.left, col) || !near(f.right, b.block.right) || !near(f.width, s.column[panelW])) {
        bad.column.push(`${b.title} ${name} ${f.left}-${f.right} (${f.width}), want ${col}-${b.block.right} (${s.column[panelW]})`);
      }
    }
    if (wrapOn && !near(b.descBox.right, b.block.right)) bad.column.push(`${b.title} description field ends at ${b.descBox.right}, not ${b.block.right}`);
  }
  check(!bad.box.length, `${label}: every cover box ${s.box[0]} x ${s.box[1]} (${blocks.length} blocks)`, bad.box.slice(0, 4).join('; '));
  check(!bad.width.length, `${label}: every block spans its panel's content width (${Object.values(s.content).join(' / ')} px)`, bad.width.slice(0, 4).join('; '));
  check(!bad.min.length, `${label}: every block at least ${s.minHeight} px tall`, bad.min.slice(0, 4).join('; '));
  if (shortTitles.length) check(!bad.short.length, `${label}: a block with little text is exactly ${s.minHeight} px (${shortTitles.length} blocks)`, bad.short.join('; '));
  check(!bad.column.length, `${label}: the text column fills the panel (${Object.values(s.column).join(' / ')} px beside the box${wrapOn ? ', the description to the content edge' : ''})`,
    bad.column.slice(0, 4).join('; '));
}

/** Every cover fitted whole and centred in its box, natural proportions kept. */
function checkCovers(blocks, { label, shapes }) {
  const bad = [];
  const seen = new Set();
  for (const b of blocks) {
    const shape = shapes[Number(b.title.slice(1)) - 1];
    if (!shape || !b.img || !b.img.naturalW) continue;
    seen.add(shape);
    const inner = b.boxInner;
    const i = b.img;
    const natural = i.naturalW / i.naturalH;
    const shown = i.width / i.height;
    const why = [];
    if (Math.abs(shown / natural - 1) > 0.02) why.push(`aspect ${shown.toFixed(3)}, natural ${natural.toFixed(3)}`);
    if (i.left < inner.left - TOL || i.right > inner.right + TOL || i.top < inner.top - TOL || i.bottom > inner.bottom + TOL) why.push('outside the box');
    if (!near((i.left + i.right) / 2, (inner.left + inner.right) / 2) || !near((i.top + i.bottom) / 2, (inner.top + inner.bottom) / 2)) why.push('off centre');
    if (!near(i.width, inner.width) && !near(i.height, inner.height)) why.push(`fills neither way (${i.width} x ${i.height} in ${inner.width} x ${inner.height})`);
    if (why.length) bad.push(`${b.title} (${shape}): ${why.join(', ')}`);
  }
  check(!bad.length && seen.size === 3, `${label}: book, square and wide covers each fitted whole and centred (${[...seen].join(', ')})`, bad.slice(0, 4).join('; '));
}

const { server, origin } = await serveRepo(8750);
const browser = await launchBrowser();

try {
  const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: DESKTOP });
  await page.evaluate(() => BooklistApp.resetZoom());
  const base = await saveBooklist(page);
  const covers = await shapedCovers(page);
  const shapes = Array.from({ length: LIST_SLOTS }, (_, i) => COVER_SHAPES[i % COVER_SHAPES.length]);

  // -------------------------------------------------------------------
  // Sizes, covers, minimum height, column: 16 titles (blank slots 17-20
  // show on the back), every third title with little text.
  // -------------------------------------------------------------------
  const isShort = i => i % 3 === 1;
  const shortTitles = Array.from({ length: 16 }, (_, i) => i).filter(isShort).map(i => `T${i + 1}`);
  for (const wrap of [true, false]) {
    await loadBooklist(page, listState(base, covers, {
      count: 16, wrap,
      description: i => (isShort(i) ? SHORT_DESCRIPTION : LONG_DESCRIPTION),
      byline: i => (isShort(i) ? `By ${i}` : plainByline(i)),
    }), `sizes-${wrap}.booklist`);
    for (const printMode of [false, true]) {
      const label = `tri-fold, wrap ${wrap ? 'on' : 'off'}, ${printMode ? 'print mode' : 'screen'}`;
      const blocks = await measureTitleBlocks(page, { printMode });
      const panels = [...new Set(blocks.map(b => b.panel))];
      check(panels.length === 5 && blocks.length === 20, `${label}: 20 blocks across the five title panels`, `${blocks.length} in ${panels.join(', ')}`);
      checkBlocks(blocks, { format: 'trifold', wrapOn: wrap, label, shortTitles });
      checkCovers(blocks, { label, shapes });
      const blanks = blocks.filter(b => !/^T\d+$/.test(b.title));
      check(blanks.length === 4 && blanks.every(b => near(b.block.height, SPEC.trifold.minHeight)),
        `${label}: the 4 blank slots are ${SPEC.trifold.minHeight} px tall`, blanks.map(b => b.block.height).join(', '));
    }

    // A8 (NOTES.md, For 4.x): the left-side controls clear the
    // neighbouring panel's blocks, with this chunk's 95 px box.
    const blocks = await measureTitleBlocks(page);
    for (const [mine, neighbour] of [['inside-middle-panel', 'inside-left-panel'], ['back-cover-panel', 'flap-panel']]) {
      const reach = Math.max(...blocks.filter(b => b.panel === neighbour).map(b => b.block.right));
      const clear = Math.min(...blocks.filter(b => b.panel === mine).map(b => b.controls.left));
      check(clear >= reach, `wrap ${wrap ? 'on' : 'off'}: ${SHORT[mine]}'s left controls clear the ${SHORT[neighbour]}'s blocks (${(clear - reach).toFixed(1)} px)`,
        `controls from ${clear}, blocks to ${reach}`);
    }
  }

  // -------------------------------------------------------------------
  // Fit at the Magic button's ceiling: A18's three cases. (b) and (c)
  // carry the author lines real lists have; (c) is the headline.
  // -------------------------------------------------------------------
  const fitCases = [
    { id: 'a', what: `${SPEC_LONGEST_DESCRIPTION.length} chars, one-line bylines (the mockup's)`, description: () => SPEC_LONGEST_DESCRIPTION, byline: plainByline },
    { id: 'b', what: `${SPEC_LONGEST_DESCRIPTION.length} chars, "By Name - CALL" bylines (the app's)`, description: () => SPEC_LONGEST_DESCRIPTION, byline: appByline },
    { id: 'c', what: `${LONG_DESCRIPTION.length} chars, "By Name - CALL" bylines (the app's)`, description: () => LONG_DESCRIPTION, byline: appByline },
  ];
  for (const fc of fitCases) {
    await loadBooklist(page, fitState(base, covers, fc), `fit-${fc.id}.booklist`);
    for (const printMode of [false, true]) {
      const panels = byPanel(await measureTitleBlocks(page, { printMode }));
      const label = `(${fc.id}) ${fc.what}, ${printMode ? 'print mode' : 'screen'}`;
      check(TITLE_PANELS.every(id => (panels[id] || []).length === 4), `${label}: 4 titles in each title panel`, TITLE_PANELS.map(id => (panels[id] || []).length).join(', '));
      const fits = TITLE_PANELS.map(id => ({ id, ...panelFit(panels[id] || []) }));
      const table = fits.map(f => `${SHORT[f.id]} ${f.minGap.toFixed(1)}`).join(', ');
      const least = Math.min(...fits.map(f => f.minGap));
      check(near(least, LEAST_GAP[fc.id], 1) && least >= MIN_GAP, `${label}: at least ${least.toFixed(1)} px between blocks, over the ${MIN_GAP} px floor (${table})`, `expected ${LEAST_GAP[fc.id]}, and ${MIN_GAP} or more`);
      const spilled = fits.filter(f => f.overflow.length || f.spare < -TOL || f.runInto > TOL);
      check(!spilled.length, `${label}: no title's text runs past its block, every panel fits (least spare ${Math.min(...fits.map(f => f.spare)).toFixed(1)} px)`,
        spilled.map(f => `${SHORT[f.id]} spare ${f.spare.toFixed(1)}`).join(', '));
    }
  }

  // -------------------------------------------------------------------
  // 2.3's placeholder with the narrower blocks (NOTES.md, For 4.x).
  // -------------------------------------------------------------------
  await loadBooklist(page, listState(base, covers, { count: 18, qr: true, logo: true, description: i => SAMPLE_DESCRIPTIONS[i % SAMPLE_DESCRIPTIONS.length], byline: plainByline }), 'drag.booklist');
  const blockSel = (panel, n) => `#${panel} > .list-item:nth-child(${n})`;
  const drags = [
    ['inside-left-panel', 1, 'inside-middle-panel', 2],
    ['inside-middle-panel', 3, 'inside-left-panel', 2],
    ['inside-middle-panel', 1, 'inside-right-panel', 2],
    ['inside-right-panel', 2, 'flap-panel', 2],
    ['flap-panel', 3, 'back-cover-panel', 1],
    ['back-cover-panel', 2, 'inside-right-panel', 3],
  ];
  for (const [from, n, to, m] of drags) {
    // The text side of the target block: inside its own panel now that
    // blocks no longer overflow into the next one.
    const mid = await dragTitle(page, blockSel(from, n), blockSel(to, m), { at: { dx: 0.8, dy: 0.5 } });
    const label = `drag ${SHORT[from]} ${n} onto the text of ${SHORT[to]} ${m}`;
    check(mid.ghost && mid.ghost.panel === to, `${label}: the placeholder sits in the ${SHORT[to]}`, JSON.stringify(mid.ghost));
    check(mid.ghost && mid.ghost.controlsRight === (to === 'inside-right-panel'), `${label}: its controls take the ${SHORT[to]}'s side`, JSON.stringify(mid.ghost));
    check(mid.copy && mid.copy.boxW === SPEC.trifold.box[0] && mid.copy.boxH === SPEC.trifold.box[1],
      `${label}: the copy under the pointer has a ${SPEC.trifold.box.join(' x ')} cover box`, JSON.stringify(mid.copy));
  }

  // -------------------------------------------------------------------
  // The bifold after the tri-fold.
  // -------------------------------------------------------------------
  await loadBooklist(page, listState(base, covers, {
    format: 'bifold', count: 15, wrap: true,
    description: i => (isShort(i) ? SHORT_DESCRIPTION : SAMPLE_DESCRIPTIONS[i % SAMPLE_DESCRIPTIONS.length]),
    byline: i => (isShort(i) ? `By ${i}` : plainByline(i)),
  }), 'bifold.booklist');
  for (const printMode of [false, true]) {
    const label = `bifold after the tri-fold, ${printMode ? 'print mode' : 'screen'}`;
    const blocks = await measureTitleBlocks(page, { printMode });
    checkBlocks(blocks, { format: 'bifold', wrapOn: false, label, shortTitles: shortTitles.filter(t => Number(t.slice(1)) <= 15) });
  }
  const bifoldDrag = await dragTitle(page, blockSel('inside-left-panel', 1), blockSel('inside-right-panel', 2));
  check(bifoldDrag.copy && bifoldDrag.copy.boxW === SPEC.bifold.box[0] && bifoldDrag.copy.boxH === SPEC.bifold.box[1],
    `bifold drag: the copy under the pointer has a ${SPEC.bifold.box.join(' x ')} cover box`, JSON.stringify(bifoldDrag.copy));

  check(errors.length === 0, 'no page errors', errors.join(' | '));
  await context.close();
} catch (err) {
  failures++;
  console.log(`FAIL script error: ${err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : err}`);
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `4.2: ${failures} check(s) failed` : '4.2: all checks passed');
process.exit(failures ? 1 : 0);
