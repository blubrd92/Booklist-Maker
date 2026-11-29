#!/usr/bin/env node
/**
 * Chunk 2.2 acceptance: titles into the panels (docs/trifold/SPEC.md
 * sections 4 and 5, PLAN.md 2.2).
 *
 *   - the tri-fold places 4 titles per panel, inside spread first: inside
 *     left 1-4, inside middle 5-8, inside right 9-12, flap 13-16, back 17+
 *   - the back holds 4 - (QR and logo shown) titles, then the QR block,
 *     then the logo; the limits are 18 / 19 / 20
 *   - position numbers (and the position box's max) follow list order
 *     across all five panels
 *   - toggling the QR block on hides title 20 without deleting it
 *   - arrow keys follow the tri-fold's list order across a panel break
 *   - the bifold still places 5 / 5 / 3-5 with limits 13 / 14 / 15
 */

import { bookEntry, launchBrowser, loadBooklist, openApp, saveBooklist, serveRepo, settle } from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const LIST_SLOTS = 20;
const TRIFOLD_ORDER = ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'];
const BIFOLD_ORDER = ['inside-left-panel', 'inside-right-panel', 'back-cover-panel'];

/** Every panel's shown title blocks, plus the back panel's child order. */
const readPanels = page => page.evaluate(order => {
  const shown = el => window.getComputedStyle(el).display !== 'none';
  const panels = {};
  for (const id of ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel']) {
    const panel = document.getElementById(id);
    panels[id] = Array.from(panel.querySelectorAll(':scope > .list-item')).filter(shown).map(item => ({
      title: item.querySelector('.title-field')?.innerText.trim(),
      number: Number(item.querySelector('.item-number')?.value),
      max: Number(item.querySelector('.item-number')?.max),
    }));
  }
  const back = document.getElementById('back-cover-panel');
  const backOrder = Array.from(back.children).filter(shown).map(el =>
    (el.classList.contains('list-item') ? 'title' : el.id));
  const blocks = order.flatMap(id => panels[id]);
  return { panels, backOrder, blocks };
}, TRIFOLD_ORDER);

const names = n => Array.from({ length: n }, (_, i) => `T${i + 1}`);
const titlesOf = list => list.map(b => b.title);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A tri-fold (or bifold) list with `count` titles T1..Tcount. */
function listState(base, { count, qr, logo, format = 'trifold' }) {
  const state = JSON.parse(JSON.stringify(base));
  state.ui.format = format;
  state.ui.showQr = qr;
  state.ui.showBranding = logo;
  state.books = Array.from({ length: LIST_SLOTS }, (_, i) => (i < count
    ? bookEntry(i, { title: `T${i + 1}` })
    : { ...base.books[i] }));
  return state;
}

const { server, origin } = await serveRepo(8742);
const browser = await launchBrowser();

try {
  const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
  const base = await saveBooklist(page);

  // 1. The three tri-fold limits, each with its back panel.
  const cases = [
    { count: 18, qr: true, logo: true, back: ['title', 'title', 'qr-code-area', 'branding-uploader'], label: '18 titles with QR code and logo' },
    { count: 19, qr: true, logo: false, back: ['title', 'title', 'title', 'qr-code-area'], label: '19 titles with the QR code only' },
    { count: 19, qr: false, logo: true, back: ['title', 'title', 'title', 'branding-uploader'], label: '19 titles with the logo only' },
    { count: 20, qr: false, logo: false, back: ['title', 'title', 'title', 'title'], label: '20 titles with neither' },
  ];
  for (const c of cases) {
    await loadBooklist(page, listState(base, c), `trifold-${c.count}.booklist`);
    const { panels, backOrder, blocks } = await readPanels(page);
    const want = names(c.count);
    check(same(titlesOf(panels['inside-left-panel']), want.slice(0, 4)), `${c.label}: inside left shows 1-4`,
      JSON.stringify(titlesOf(panels['inside-left-panel'])));
    check(same(titlesOf(panels['inside-middle-panel']), want.slice(4, 8)), `${c.label}: inside middle shows 5-8`,
      JSON.stringify(titlesOf(panels['inside-middle-panel'])));
    check(same(titlesOf(panels['inside-right-panel']), want.slice(8, 12)), `${c.label}: inside right shows 9-12`,
      JSON.stringify(titlesOf(panels['inside-right-panel'])));
    check(same(titlesOf(panels['flap-panel']), want.slice(12, 16)), `${c.label}: flap shows 13-16`,
      JSON.stringify(titlesOf(panels['flap-panel'])));
    check(same(titlesOf(panels['back-cover-panel']), want.slice(16)), `${c.label}: back shows 17-${c.count}`,
      JSON.stringify(titlesOf(panels['back-cover-panel'])));
    check(same(backOrder, c.back), `${c.label}: back reads titles, then QR, then logo`, JSON.stringify(backOrder));
    check(same(blocks.map(b => b.number), want.map((_, i) => i + 1)), `${c.label}: position numbers run 1-${c.count} in list order`,
      JSON.stringify(blocks.map(b => b.number)));
    check(blocks.every(b => b.max === c.count), `${c.label}: the position box allows 1-${c.count}`,
      JSON.stringify([...new Set(blocks.map(b => b.max))]));
    check(blocks.length === c.count, `${c.label}: ${c.count} blocks show`, `got ${blocks.length}`);
  }

  // 2. Turning the QR block on with 20 titles hides title 20 and keeps it.
  {
    await page.evaluate(() => document.querySelector('#toggle-qr-code').click());
    await settle(page, 300);
    const { panels, backOrder, blocks } = await readPanels(page);
    check(same(titlesOf(panels['back-cover-panel']), ['T17', 'T18', 'T19']), 'QR on: the back shows 17-19',
      JSON.stringify(titlesOf(panels['back-cover-panel'])));
    check(same(backOrder, ['title', 'title', 'title', 'qr-code-area']), 'QR on: the QR block takes the fourth place',
      JSON.stringify(backOrder));
    check(blocks.length === 19, 'QR on: 19 blocks show', `got ${blocks.length}`);
    const saved = await saveBooklist(page);
    check(saved.books[19]?.title === 'T20', 'title 20 is hidden, not deleted', `slot 20 is ${saved.books[19]?.title}`);
    await page.evaluate(() => document.querySelector('#toggle-qr-code').click());
    await settle(page, 300);
    check((await readPanels(page)).blocks.length === 20, 'QR off again: all 20 show');
  }

  // 3. Arrow keys follow the tri-fold's order across a panel break.
  {
    await loadBooklist(page, listState(base, { count: 18, qr: true, logo: true }), 'trifold-18.booklist');
    await page.focus('#inside-middle-panel > .list-item:nth-child(4) .drag-handle');
    await page.keyboard.press('ArrowDown');
    await settle(page, 300);
    const { panels } = await readPanels(page);
    check(same(titlesOf(panels['inside-middle-panel']), ['T5', 'T6', 'T7', 'T9']), 'title 8 moved down: the middle now ends with title 9',
      JSON.stringify(titlesOf(panels['inside-middle-panel'])));
    check(same(titlesOf(panels['inside-right-panel']), ['T8', 'T10', 'T11', 'T12']), 'and title 8 opens the inside right',
      JSON.stringify(titlesOf(panels['inside-right-panel'])));
    const focused = await page.evaluate(() => {
      const item = document.activeElement?.closest('.list-item');
      return item ? `${item.parentElement.id} ${item.querySelector('.title-field').innerText.trim()} ${item.querySelector('.item-number').value}` : null;
    });
    check(focused === 'inside-right-panel T8 9', 'focus follows the title to position 9', `focus on ${focused}`);
    const status = await page.waitForFunction(() => document.querySelector('#reorder-status').textContent, null, { timeout: 2000 })
      .then(h => h.jsonValue()).catch(() => '');
    check(status === 'Moved to position 9 of 18.', 'the move is announced against the tri-fold limit', `"${status}"`);
  }

  // 4. The switch to the bifold clears the tri-fold's panels; the bifold
  // is placed as before.
  {
    await page.evaluate(() => document.querySelector('input[name="booklist-format"][value="bifold"]').click());
    await settle(page, 300);
    const leftovers = await page.evaluate(() => document.querySelectorAll('#flap-panel .list-item, #inside-middle-panel .list-item').length);
    check(leftovers === 0, 'switching to the bifold leaves no blocks in the flap or middle', `${leftovers} left`);
    const { blocks } = await readPanels(page);
    check(blocks.length === 13 && blocks.every(b => b.max === 13), 'the switched list shows 13 with QR code and logo, limit 13',
      `${blocks.length} shown, max ${[...new Set(blocks.map(b => b.max))]}`);
    const bifoldCases = [
      { count: 13, qr: true, logo: true, back: ['title', 'title', 'title', 'qr-code-area', 'branding-uploader'] },
      { count: 14, qr: true, logo: false, back: ['title', 'title', 'title', 'title', 'qr-code-area'] },
      { count: 15, qr: false, logo: false, back: ['title', 'title', 'title', 'title', 'title'] },
    ];
    for (const c of bifoldCases) {
      await loadBooklist(page, listState(base, { ...c, format: 'bifold' }), `bifold-${c.count}.booklist`);
      const { panels, backOrder } = await readPanels(page);
      const want = names(c.count);
      const order = BIFOLD_ORDER.flatMap(id => panels[id]);
      check(same(titlesOf(panels['inside-left-panel']), want.slice(0, 5))
        && same(titlesOf(panels['inside-right-panel']), want.slice(5, 10))
        && same(titlesOf(panels['back-cover-panel']), want.slice(10)),
      `bifold, ${c.count} titles: 1-5 / 6-10 / 11-${c.count}`, JSON.stringify(Object.values(panels).map(titlesOf)));
      check(panels['inside-middle-panel'].length === 0 && panels['flap-panel'].length === 0,
        `bifold, ${c.count} titles: no blocks in the tri-fold's panels`);
      check(same(backOrder, c.back), `bifold, ${c.count} titles: back order unchanged`, JSON.stringify(backOrder));
      check(same(order.map(b => b.number), want.map((_, i) => i + 1)) && order.every(b => b.max === c.count),
        `bifold, ${c.count} titles: numbers 1-${c.count}, limit ${c.count}`, JSON.stringify(order.map(b => [b.number, b.max])));
    }
  }

  check(errors.length === 0, 'no page errors', errors.join(' | '));
  await context.close();
} finally {
  await browser.close();
  server.close();
}

process.exit(failures ? 1 : 0);
