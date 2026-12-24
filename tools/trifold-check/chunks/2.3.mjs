#!/usr/bin/env node
/**
 * Chunk 2.3 acceptance: reordering across panels (docs/trifold/SPEC.md
 * sections 3 and 4, PLAN.md 2.3).
 *
 *   - pointer drags cross every panel boundary of the tri-fold's title
 *     order (inside left | middle | inside right | flap | back) in both
 *     directions, and each title lands where the placeholder's live
 *     number said, in the panel the placeholder was in
 *   - mid-drag, every block's number already reads 1..N in list order
 *   - the controls sit on the right only on the inside right (the last
 *     panel of its page), on the placeholder too
 *   - after every move each panel holds 4 titles again (the back 2, with
 *     QR code and logo) and the numbers run 1-18
 *   - undo restores the order before each move; a drop back in place
 *     (or one that crosses a panel break but keeps the order) pushes no
 *     undo step
 *   - arrow keys, the position box (Enter and Tab) and the phone sheet's
 *     Up / Down cross the same boundaries, with the tri-fold's limit
 *   - the bifold still drags across its three panels the same way
 */

import {
  bookEntry, dragTitle, launchBrowser, loadBooklist, openApp, readTitlePanels, saveBooklist,
  serveRepo, settle, TITLE_PANEL_IDS,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const LIST_SLOTS = 20;
const COUNT = 18; // QR code and logo shown: the tri-fold's limit
const BIFOLD_ORDER = ['inside-left-panel', 'inside-right-panel', 'back-cover-panel'];
const SHORT = { 'inside-left-panel': 'inside left', 'inside-middle-panel': 'middle', 'inside-right-panel': 'inside right', 'flap-panel': 'flap', 'back-cover-panel': 'back' };

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const names = n => Array.from({ length: n }, (_, i) => `T${i + 1}`);

function listState(base, { count, format = 'trifold' }) {
  const state = JSON.parse(JSON.stringify(base));
  state.ui.format = format;
  state.ui.showQr = true;
  state.ui.showBranding = true;
  state.books = Array.from({ length: LIST_SLOTS }, (_, i) => (i < count
    ? bookEntry(i, { title: `T${i + 1}` })
    : { ...base.books[i] }));
  return state;
}

/** Titles in list order, with each one's panel, from the shown blocks. */
async function readOrder(page, order = TITLE_PANEL_IDS) {
  const panels = await readTitlePanels(page);
  const blocks = order.flatMap(id => panels[id].map(b => ({ ...b, panel: id })));
  return { panels, blocks, titles: blocks.map(b => b.title) };
}

const undoDisabled = page => page.evaluate(() => document.getElementById('btn-undo').disabled);
async function undo(page) {
  await page.evaluate(() => document.getElementById('btn-undo').click());
  await settle(page, 500);
}

/** The block at 1-based list position `n` of a panel, as a selector. */
const blockSel = (panel, n) => `#${panel} > .list-item:nth-child(${n})`;

const { server, origin } = await serveRepo(8743);
const browser = await launchBrowser();

try {
  // Tall enough that both printed pages are on screen at once, so a drag
  // between page 1 (flap, back) and page 2 needs no scrolling.
  const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
  const base = await saveBooklist(page);
  await loadBooklist(page, listState(base, { count: COUNT }), 'trifold-18.booklist');
  const start = await readOrder(page);
  check(same(start.titles, names(COUNT)), 'the 18-title tri-fold opens in order', JSON.stringify(start.titles));

  // 1. Controls side: right only on the inside right.
  {
    const sides = Object.fromEntries(TITLE_PANEL_IDS.map(id => [id, [...new Set(start.panels[id].map(b => b.controlsRight))]]));
    check(same(sides['inside-right-panel'], [true]), 'inside right titles carry their controls on the right', JSON.stringify(sides));
    check(['inside-left-panel', 'inside-middle-panel', 'flap-panel', 'back-cover-panel'].every(id => same(sides[id], [false])),
      'inside left, middle, flap and back carry them on the left', JSON.stringify(sides));
    // The controls (38 px, 4 px off the block) stay in the 48 px of padding
    // between two panels' content boxes. The tri-fold has two left-controls
    // panels sitting right of a neighbor: the middle (next to the inside
    // left, page 2) and the back (next to the flap, page 1). This measures
    // against the neighbor's content box (its right edge less its padding),
    // NOT its blocks: tri-fold blocks still overflow that box until 4.x
    // narrows them, so today the controls do sit over the neighbor's
    // overflowing blocks. 4.x adds the check against the blocks' real rects
    // (NOTES.md, For 4.x).
    const clearance = await page.evaluate(() => {
      const r = sel => document.querySelector(sel).getBoundingClientRect();
      const measure = (panel, neighbor) => {
        const ctrl = r(`#${panel} > .list-item .list-item-controls`);
        const n = r(`#${neighbor}`);
        const padRight = parseFloat(window.getComputedStyle(document.getElementById(neighbor)).paddingRight);
        return Math.round((ctrl.left - (n.right - padRight)) * 100) / 100;
      };
      return {
        middle: measure('inside-middle-panel', 'inside-left-panel'),
        back: measure('back-cover-panel', 'flap-panel'),
      };
    });
    check(clearance.middle >= 0, 'a middle title\'s left controls clear the inside left panel\'s content box (not its overflowing blocks; 4.x)', `${clearance.middle} px`);
    check(clearance.back >= 0, 'a back title\'s left controls clear the flap panel\'s content box (not its overflowing blocks; 4.x)', `${clearance.back} px`);
  }

  // 2. Undo is empty after the Load; a drop back in place pushes nothing.
  {
    check(await undoDisabled(page), 'undo starts empty after the Load');
    const mid = await dragTitle(page, blockSel('inside-middle-panel', 2), blockSel('inside-middle-panel', 2), { at: { dx: 0.15, dy: 0.5 } });
    const after = await readOrder(page);
    check(mid.ghost?.number === 6, 'a title dragged onto itself shows its own number', JSON.stringify(mid.ghost));
    check(same(after.titles, names(COUNT)), 'a drop back in place keeps the order', JSON.stringify(after.titles));
    check(await undoDisabled(page), 'a drop back in place pushes no undo step');
  }

  // 2b. Title 16 dropped at the top of the back is still position 16: the
  // order is unchanged, so (as on the bifold) no undo step, and the
  // re-render puts it back at the foot of the flap, where 16 lives.
  {
    const mid = await dragTitle(page, blockSel('flap-panel', 4), blockSel('back-cover-panel', 1), { at: { dx: 0.15, dy: 0.2 } });
    const after = await readOrder(page);
    check(mid.ghost?.panel === 'back-cover-panel' && mid.ghost?.number === 16,
      'title 16 over the top of the back shows 16 there', JSON.stringify(mid.ghost));
    check(same(after.titles, names(COUNT)) && after.panels['flap-panel'][3]?.title === 'T16',
      'dropped, it stays 16 at the foot of the flap', JSON.stringify(after.panels['flap-panel'].map(b => b.title)));
    check(same(TITLE_PANEL_IDS.map(id => after.panels[id].length), [4, 4, 4, 4, 2]), 'and every panel holds its titles again');
    check(await undoDisabled(page), 'a cross-panel drop that keeps the order pushes no undo step');
  }

  // 3. Pointer drags across every boundary, both directions.
  //    [from panel, from block, to panel, to block, where on it]
  const drags = [
    ['inside-left-panel', 4, 'inside-middle-panel', 2],
    ['inside-middle-panel', 2, 'inside-left-panel', 2],
    ['inside-middle-panel', 4, 'inside-right-panel', 2],
    ['inside-right-panel', 1, 'inside-middle-panel', 3],
    ['inside-right-panel', 4, 'flap-panel', 2],
    ['flap-panel', 1, 'inside-right-panel', 3],
    ['flap-panel', 4, 'back-cover-panel', 2],
    ['back-cover-panel', 2, 'flap-panel', 2],
    // Across the whole sheet: page 2's first title to the back, and back.
    ['inside-left-panel', 1, 'back-cover-panel', 2],
    ['back-cover-panel', 1, 'inside-left-panel', 1],
  ];
  for (const [fromPanel, fromN, toPanel, toN] of drags) {
    const before = await readOrder(page);
    const moved = before.panels[fromPanel][fromN - 1].title;
    const label = `drag ${moved} (${SHORT[fromPanel]}) to the ${SHORT[toPanel]}`;
    const mid = await dragTitle(page, blockSel(fromPanel, fromN), blockSel(toPanel, toN));
    const after = await readOrder(page);
    const landed = after.blocks.findIndex(b => b.title === moved);
    check(mid.ghost && mid.ghost.panel === toPanel, `${label}: the placeholder crosses into the ${SHORT[toPanel]}`,
      JSON.stringify(mid.ghost));
    check(same(mid.numbers, names(mid.numbers.length).map((_, i) => i + 1)), `${label}: live numbers run 1-${mid.numbers.length} mid-drag`,
      JSON.stringify(mid.numbers));
    check(mid.ghost && landed + 1 === mid.ghost.number, `${label}: lands at the number the placeholder showed (${mid.ghost?.number})`,
      `landed at ${landed + 1}`);
    check(mid.ghost && after.blocks[landed]?.panel === mid.ghost.panel, `${label}: lands in the panel the placeholder was in`,
      `${after.blocks[landed]?.panel}`);
    check(mid.ghost && mid.ghost.controlsRight === (toPanel === 'inside-right-panel'),
      `${label}: the placeholder's controls take the ${SHORT[toPanel]}'s side`, JSON.stringify(mid.ghost));
    const expected = before.titles.filter(t => t !== moved);
    expected.splice(landed, 0, moved);
    check(same(after.titles, expected), `${label}: the rest keep their order`, JSON.stringify(after.titles));
    const counts = TITLE_PANEL_IDS.map(id => after.panels[id].length);
    check(same(counts, [4, 4, 4, 4, 2]), `${label}: panels hold 4 / 4 / 4 / 4 / 2 again`, JSON.stringify(counts));
    check(same(after.blocks.map(b => b.number), names(COUNT).map((_, i) => i + 1)), `${label}: numbers run 1-18 after the drop`,
      JSON.stringify(after.blocks.map(b => b.number)));
    check(!(await undoDisabled(page)), `${label}: one undo step`);
    await undo(page);
    const undone = await readOrder(page);
    check(same(undone.titles, before.titles), `${label}: undo restores the order`, JSON.stringify(undone.titles));
  }
  check(same((await readOrder(page)).titles, names(COUNT)), 'after every undo the list is back in its first order');

  // 4. Arrow keys across the flap's two boundaries.
  const keyMoves = [
    ['flap-panel', 1, 'ArrowUp', 'T13', 12, 'inside-right-panel'],
    ['flap-panel', 4, 'ArrowDown', 'T16', 17, 'back-cover-panel'],
    ['back-cover-panel', 1, 'ArrowUp', 'T17', 16, 'flap-panel'],
    ['inside-middle-panel', 1, 'ArrowLeft', 'T5', 4, 'inside-left-panel'],
  ];
  for (const [panel, n, key, title, to, toPanel] of keyMoves) {
    await page.focus(`${blockSel(panel, n)} .drag-handle`);
    await page.keyboard.press(key);
    await settle(page, 300);
    const after = await readOrder(page);
    const landed = after.blocks.findIndex(b => b.title === title);
    check(landed + 1 === to && after.blocks[landed].panel === toPanel, `${key} on ${title} moves it to ${to}, the ${SHORT[toPanel]}`,
      `at ${landed + 1}, ${after.blocks[landed]?.panel}`);
    const focused = await page.evaluate(() => document.activeElement?.closest('.list-item')?.querySelector('.title-field')?.innerText.trim());
    check(focused === title, `${key}: focus follows ${title}`, `focus on ${focused}`);
    await undo(page);
    check(same((await readOrder(page)).titles, names(COUNT)), `${key} on ${title}: undo restores the order`);
  }
  {
    await page.focus(`${blockSel('back-cover-panel', 2)} .drag-handle`);
    await page.keyboard.press('ArrowDown');
    await settle(page, 300);
    const status = await page.waitForFunction(() => document.querySelector('#reorder-status').textContent, null, { timeout: 2000 })
      .then(h => h.jsonValue()).catch(() => '');
    check(status === 'Already at the bottom.', 'ArrowDown on title 18 stops at the tri-fold limit', `"${status}"`);
    check(same((await readOrder(page)).titles, names(COUNT)), 'and moves nothing');
  }

  // 5. The position box, by Enter and by Tab.
  {
    const item = blockSel('inside-left-panel', 2);
    await page.click(`${item} .item-number`);
    await page.keyboard.type('17');
    await page.keyboard.press('Enter');
    await settle(page, 300);
    let after = await readOrder(page);
    let landed = after.blocks.findIndex(b => b.title === 'T2');
    check(landed === 16 && after.blocks[landed].panel === 'back-cover-panel', 'typing 17 in title 2\'s box moves it to the back, position 17',
      `at ${landed + 1}, ${after.blocks[landed]?.panel}`);
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      return el?.classList.contains('item-number') ? `${el.closest('.list-item').parentElement.id} ${el.value}` : null;
    });
    check(focused === 'back-cover-panel 17', 'Enter keeps the keyboard on title 2\'s box', `focus on ${focused}`);
    await undo(page);
    check(same((await readOrder(page)).titles, names(COUNT)), 'undo restores the order after the position box');

    await page.click(`${blockSel('back-cover-panel', 2)} .item-number`);
    await page.keyboard.type('9');
    await page.keyboard.press('Tab');
    await settle(page, 300);
    after = await readOrder(page);
    landed = after.blocks.findIndex(b => b.title === 'T18');
    check(landed === 8 && after.blocks[landed].panel === 'inside-right-panel', 'typing 9 in title 18\'s box and tabbing away moves it to the inside right, position 9',
      `at ${landed + 1}, ${after.blocks[landed]?.panel}`);
    await undo(page);

    await page.click(`${blockSel('inside-left-panel', 1)} .item-number`);
    await page.keyboard.type('19');
    await page.keyboard.press('Enter');
    await settle(page, 300);
    const status = await page.evaluate(() => document.querySelector('#reorder-status').textContent);
    check(status === 'Choose a position from 1 to 18.' && same((await readOrder(page)).titles, names(COUNT)),
      'position 19 is refused against the limit of 18', `"${status}"`);
  }

  // 6. The phone sheet's Down and Up cross a panel break.
  {
    await page.evaluate(() => BooklistApp.openBookEditSheetAt(3));
    await settle(page, 200);
    await page.evaluate(() => document.getElementById('book-edit-down-btn').click());
    await settle(page, 300);
    let after = await readOrder(page);
    let pos = await page.evaluate(() => document.getElementById('book-edit-position').textContent);
    check(after.panels['inside-middle-panel'][0]?.title === 'T4' && pos === '5 of 18', 'the sheet\'s Down moves title 4 to 5, opening the middle',
      `${after.panels['inside-middle-panel'][0]?.title}, "${pos}"`);
    await page.evaluate(() => document.getElementById('book-edit-up-btn').click());
    await settle(page, 300);
    after = await readOrder(page);
    pos = await page.evaluate(() => document.getElementById('book-edit-position').textContent);
    check(same(after.titles, names(COUNT)) && pos === '4 of 18', 'and Up moves it back', `"${pos}"`);
    await page.evaluate(() => BooklistApp.closeBookEditSheet());
  }

  // 7. The bifold still drags across its three panels.
  {
    await loadBooklist(page, listState(base, { count: 13, format: 'bifold' }), 'bifold-13.booklist');
    const before = await readOrder(page, BIFOLD_ORDER);
    check(same(before.titles, names(13)), 'the 13-title bifold opens in order', JSON.stringify(before.titles));
    const panels = await readTitlePanels(page);
    check(panels['inside-right-panel'].every(b => b.controlsRight)
      && [...panels['inside-left-panel'], ...panels['back-cover-panel']].every(b => !b.controlsRight),
    'bifold: controls on the right on the inside right only, as before');
    for (const [fromPanel, fromN, toPanel, toN] of [
      ['inside-left-panel', 5, 'inside-right-panel', 2],
      ['inside-right-panel', 5, 'back-cover-panel', 2],
      ['back-cover-panel', 1, 'inside-left-panel', 3],
    ]) {
      const b = await readOrder(page, BIFOLD_ORDER);
      const moved = b.panels[fromPanel][fromN - 1].title;
      const mid = await dragTitle(page, blockSel(fromPanel, fromN), blockSel(toPanel, toN));
      const after = await readOrder(page, BIFOLD_ORDER);
      const landed = after.blocks.findIndex(x => x.title === moved);
      check(mid.ghost?.panel === toPanel && landed + 1 === mid.ghost.number && after.blocks[landed].panel === toPanel,
        `bifold: drag ${moved} (${SHORT[fromPanel]}) to the ${SHORT[toPanel]} lands at the placeholder's ${mid.ghost?.number}`,
        `ghost ${JSON.stringify(mid.ghost)}, landed at ${landed + 1} in ${after.blocks[landed]?.panel}`);
      const counts = BIFOLD_ORDER.map(id => after.panels[id].length);
      check(same(counts, [5, 5, 3]), `bifold: panels hold 5 / 5 / 3 after dragging ${moved}`, JSON.stringify(counts));
      await undo(page);
      check(same((await readOrder(page, BIFOLD_ORDER)).titles, b.titles), `bifold: undo restores the order after dragging ${moved}`);
    }

    // The flap and middle carry Sortables on the bifold too, hidden and
    // empty. A hidden panel's box is 0 x 0 at the window's top-left corner,
    // and Sortable offers an empty list within 5 px of its box as a drop
    // position whether it shows or not, so the corner must never take a title.
    const hiddenItems = () => page.evaluate(() => document.querySelectorAll('#flap-panel .list-item, #inside-middle-panel .list-item').length);
    const corner = { x: 2, y: 2 };
    check(await undoDisabled(page), 'bifold: undo is empty before the corner drags');
    {
      const b = await readOrder(page, BIFOLD_ORDER);
      const moved = b.panels['inside-left-panel'][2].title;
      const mid = await dragTitle(page, blockSel('inside-left-panel', 3), blockSel('inside-right-panel', 2), { via: [corner] });
      const after = await readOrder(page, BIFOLD_ORDER);
      const landed = after.blocks.findIndex(x => x.title === moved);
      check(mid.ghost?.panel === 'inside-right-panel' && landed + 1 === mid.ghost.number && after.blocks[landed]?.panel === 'inside-right-panel',
        `bifold: a drag of ${moved} through the window's corner still lands at the placeholder's ${mid.ghost?.number} on the inside right`,
        `ghost ${JSON.stringify(mid.ghost)}, landed at ${landed + 1} in ${after.blocks[landed]?.panel}`);
      check(same(BIFOLD_ORDER.map(id => after.panels[id].length), [5, 5, 3]), 'bifold: panels hold 5 / 5 / 3 after it',
        JSON.stringify(BIFOLD_ORDER.map(id => after.panels[id].length)));
      check(await hiddenItems() === 0, 'bifold: the hidden flap and middle hold no title after it', `${await hiddenItems()}`);
      await undo(page);
      check(same((await readOrder(page, BIFOLD_ORDER)).titles, b.titles), 'bifold: undo restores the order after the corner drag');
      check(await undoDisabled(page), 'bifold: and leaves undo empty again');
    }
    {
      const b = await readOrder(page, BIFOLD_ORDER);
      // Straight out to the empty margin beside the sheet, then to the
      // corner, so the pointer crosses no other title. On the direct line it
      // brushed title 2's controls for about 40 ms: when Sortable's 50 ms
      // poll fell inside that, title 3 rightly moved up the page (as its
      // number showed) before it reached the corner, one run in five.
      const margin = await page.evaluate(sel => {
        const h = document.querySelector(`${sel} .drag-handle`).getBoundingClientRect();
        const sheet = document.getElementById('print-page-2').getBoundingClientRect();
        return { x: sheet.left / 2, y: h.top + h.height / 2 };
      }, blockSel('inside-left-panel', 3));
      const mid = await dragTitle(page, blockSel('inside-left-panel', 3), corner, { via: [margin] });
      const after = await readOrder(page, BIFOLD_ORDER);
      check(!['flap-panel', 'inside-middle-panel'].includes(mid.ghost?.panel),
        'bifold: a title held at the window\'s corner never moves into a hidden panel', JSON.stringify(mid.ghost));
      check(mid.ghost?.panel === 'inside-left-panel' && mid.ghost?.number === 3,
        'bifold: its placeholder stays where the title was, showing 3', JSON.stringify(mid.ghost));
      check(same(after.titles, b.titles), 'bifold: dropped at the corner, the order is unchanged', JSON.stringify(after.titles));
      check(same(BIFOLD_ORDER.map(id => after.panels[id].length), [5, 5, 3]), 'bifold: and the panels still hold 5 / 5 / 3',
        JSON.stringify(BIFOLD_ORDER.map(id => after.panels[id].length)));
      check(await hiddenItems() === 0, 'bifold: and the hidden flap and middle hold no title', `${await hiddenItems()}`);
      check(await undoDisabled(page), 'bifold: and no undo step is pushed');
    }
  }

  check(errors.length === 0, 'no page errors', errors.join(' | '));
  await context.close();
} finally {
  await browser.close();
  server.close();
}

process.exit(failures ? 1 : 0);
