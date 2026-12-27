#!/usr/bin/env node
/**
 * Chunk 11.1: Booklister Helper on lists longer than the 20 titles a
 * BiblioCommons page starts with. Drives the real popup and the real content
 * script on a stub list page whose own button adds the cards
 * (openHelperOnList in lib.mjs). How a card is read is tested on a saved
 * page in tests/extension-list.test.js, with the timing of the presses.
 *   1. a list of 90: nothing loads unasked; each press, presets, sort and
 *      what gets captured
 *   2. titles arriving while someone picks by hand, scrolls or tabs
 *   3. where focus goes, and what a screen reader is told
 *   4. a load that fails, and trying again; a page that hides its button
 *   5. the popup closed during a load; the longest texts in the line under the list
 *   6. a list of 20, as before
 */

import { launchBrowser, measureHelperPopup, openHelperOnList, readHelperList } from '../lib.mjs';

const J = JSON.stringify;
/* n titles in the reverse of alphabetical order, so sorting by title puts
   every arrival above the ones already there. */
const listOf = (n, webLinks = []) => Array.from({ length: n }, (_, i) => (webLinks.includes(i) ? null : {
  bibId: `S1C${i}`, title: `Title ${String(n - i).padStart(3, '0')}`, subTitle: 'a Novel', author: `Writer${i}, Ann, 1950-`, callNumber: `FIC ${i}`,
}));
const upTo = n => Array.from({ length: n }, (_, i) => i);
const until = (popup, id, text, timeout = 30000) => popup.waitForFunction(([id, text]) => {
  const el = document.getElementById(id);
  return (el.offsetWidth ? el.textContent : '') === text;
}, [id, text], { timeout });
const press = (popup, name) => popup.getByRole('button', { name, exact: true }).click();
const presses = list => list.evaluate(() => window.__presses.length);

const load = popup => popup.click('#load-more');

const sections = [
  { name: 'a list of 90', async run(browser, check) {
    // Two web links among 90 items, one before the 20th and one after.
    const titles = listOf(90, [7, 44]);
    const { context, list, openPopup, gateway, errors } = await openHelperOnList(browser, { titles, delay: 700 });
    const names = titles.filter(Boolean).map(t => `${t.title}: a Novel`);
    const popup = await openPopup();
    await popup.waitForTimeout(4000);
    const start = await readHelperList(popup);
    check(start.titles.length === 19 && start.count === '19 of 19 selected' && start.status === 'Showing 20 of 90' && start.button === 'Load next 20' && await presses(list) === 0,
      'it opens with the first titles, all checked, "Showing 20 of 90" and "Load next 20", and after 4 seconds has loaded nothing', J([start, await presses(list)]));

    await load(popup);
    const busy = await readHelperList(popup);
    await popup.evaluate(() => document.getElementById('load-more').click());
    await until(popup, 'load-status', 'Showing 40 of 90');
    const second = await readHelperList(popup);
    check(busy.button === 'Loading…' && busy.status === 'Showing 20 of 90' && await presses(list) === 1, 'the button says "Loading…" meanwhile, and a second click then does nothing', J([busy.button, await presses(list)]));
    check(second.titles.length === 39 && J(second.picked) === J(upTo(19)) && second.count === '19 of 39 selected' && second.button === 'Load next 20',
      '20 more items came in unchecked, and it waits to be asked again', J([second.count, second.picked, second.button]));

    // Presets work on what is there when pressed.
    await popup.selectOption('#sort-select', 'title');
    await press(popup, 'Select first 18 titles');
    const chosen = await popup.evaluate(() => [...document.querySelectorAll('#list .row')].filter(r => r.querySelector('input').checked).map(r => r.querySelector('.title').textContent));
    await load(popup);
    await until(popup, 'load-status', 'Showing 60 of 90');
    const kept = await popup.evaluate(() => [...document.querySelectorAll('#list .row')].filter(r => r.querySelector('input').checked).map(r => r.querySelector('.title').textContent));
    check(chosen.length === 18 && J(kept) === J(chosen), 'First 18 by title keeps those 18 when titles arrive above them', J([chosen, kept]));
    await press(popup, 'Select first 18 titles');
    check(J((await readHelperList(popup)).picked) === J(upTo(18)), 'pressed again, it picks the first 18 of all that is loaded');
    await press(popup, 'All');
    await load(popup);
    await until(popup, 'load-more', 'Load last 10');
    const third = await readHelperList(popup);
    check(third.count === '58 of 78 selected' && third.status === 'Showing 80 of 90', 'after All, the next titles still come in unchecked; with 10 left the button says "Load last 10"', J([third.count, third.status]));
    await load(popup);
    await until(popup, 'load-status', '');
    const end = await readHelperList(popup);
    check(J(end.titles) === J([...names].sort()) && end.count === '58 of 88 selected' && !end.button && await presses(list) === 4,
      'four presses in all: 88 titles in title order, and count and button are gone', J([end.count, end.status, end.button, end.titles.length, await presses(list)]));
    await popup.selectOption('#sort-select', 'list');
    const order = (await readHelperList(popup)).titles;
    check(J(order) === J(names), 'List order is the list’s, web links left out');
    await press(popup, 'Select first 20 titles');
    check(J((await readHelperList(popup)).picked) === J(upTo(20)), 'First 20 picks the list’s first 20');

    // Capture titles from both sides of the 20th, in the order shown.
    await popup.selectOption('#sort-select', 'title');
    await press(popup, 'None');
    for (const n of [0, 30, 87]) await popup.locator('#list input').nth(n).click();
    await popup.click('#capture-list-btn');
    await list.waitForFunction(() => window.__copied);
    const { copied, covers } = await list.evaluate(() => ({ copied: window.__copied, covers: window.__covers }));
    const want = [89, 59, 0].map(i => [`Title ${String(90 - i).padStart(3, '0')}: a Novel`, `Writer${i}, Ann`, `HELD S1C${i}`]);
    check(J(copied.split('\n').map(r => r.split('\t').slice(0, 3))) === J(want) && copied.split('\n').every(r => r.split('\t')[3].startsWith('data:image/')),
      'captured rows have title, author, the holdings’ call number and a cover, in the order shown', copied);
    check(covers.length === 3 && covers.every(u => u.endsWith('/LC.JPG')), 'covers are asked for in the large size', J(covers));
    check(J([...gateway.asked].sort()) === J(['S1C0', 'S1C59', 'S1C89']), 'holdings are asked for the picked titles only', J(gateway.asked));
    check(!errors.length, 'no page errors', J(errors));
    await popup.close();

    // Opened on a page already loaded, by hand or by an earlier opening.
    const again = await readHelperList(await openPopup());
    check(again.count === '19 of 88 selected' && J(again.picked) === J(upTo(19)) && !again.status && !again.button, 'opened again on the loaded page, it shows every title, the first page checked', J([again.count, again.status, again.button]));
    await context.close();
  } },

  { name: 'titles arriving', async run(browser, check) {
    const { context, list, openPopup, gateway } = await openHelperOnList(browser, { titles: listOf(60), delay: 700 });
    const popup = await openPopup();
    await popup.locator('#list input').nth(3).click();
    await popup.selectOption('#sort-select', 'title');
    await load(popup);
    const before = await popup.evaluate(() => {
      const box = document.getElementById('list');
      box.scrollTop = 500;
      const row = box.querySelectorAll('.row')[8];
      row.querySelector('input').focus({ preventScroll: true });
      window.__row = row;
      return row.getBoundingClientRect().top;
    });
    await until(popup, 'load-status', 'Showing 40 of 60');
    const after = await popup.evaluate(() => ({
      top: window.__row.getBoundingClientRect().top,
      index: [...document.querySelectorAll('#list .row')].indexOf(window.__row),
      focused: window.__row.contains(document.activeElement),
    }));
    check(after.index === 28 && Math.abs(after.top - before) < 1 && after.focused, '20 titles arriving above leave the list where it was scrolled and the focus where it was', J([before, after]));
    await popup.selectOption('#sort-select', 'list');
    const hand = await readHelperList(popup);
    check(J(hand.picked) === J(upTo(20).filter(i => i !== 3)), 'the 19 picked by hand stay those 19', J(hand.picked));
    await load(popup);
    await until(popup, 'load-status', '');
    await press(popup, 'All');
    await popup.click('#capture-list-btn');
    await list.waitForFunction(() => window.__copied);
    check(gateway.asked.length === 60 && gateway.atOnce <= 6, `60 titles captured, at most 6 holdings requests at once (${gateway.atOnce})`, J([gateway.asked.length, gateway.atOnce]));
    await context.close();
  } },

  { name: 'keyboard and screen reader', async run(browser, check) {
    const { context, openPopup } = await openHelperOnList(browser, { titles: listOf(60) });
    const popup = await openPopup();
    const focused = () => popup.evaluate(() => document.activeElement.id);
    const reach = () => popup.getByRole('status').filter({ hasText: 'Showing' }).textContent();
    await popup.locator('#list input').last().focus();
    await popup.keyboard.press('Tab');
    const first = await focused();
    await popup.keyboard.press('Enter');
    const during = [await focused(), await popup.getAttribute('#load-more', 'aria-disabled')];
    await until(popup, 'load-status', 'Showing 40 of 60');
    check(first === 'load-more' && J(during) === J(['load-more', 'true']) && await focused() === 'load-more' && await reach() === 'Showing 40 of 60',
      'the button is the next stop after the last title, keeps the focus through a load, and the new count is a status message', J([first, during, await focused()]));
    await popup.keyboard.press('Enter');
    await until(popup, 'load-status', '');
    check(await focused() === 'sort-select', 'when the last titles are in and the button goes, focus moves to Sort', await focused());
    await context.close();
  } },

  { name: 'a failed load', async run(browser, check) {
    const { context, list, openPopup } = await openHelperOnList(browser, { titles: listOf(60) });
    await list.evaluate(() => { const works = window.__answer; window.__answer = add => (window.__presses.length <= 2 ? null : works(add)); });
    const popup = await openPopup();
    await load(popup);
    await until(popup, 'load-more', 'Try again');
    const stopped = await readHelperList(popup);
    check(stopped.status === 'Stopped at 20 of 60' && stopped.count === '20 of 20 selected' && stopped.capture === 'Capture 20 titles', 'after 15 seconds without an answer: "Stopped at 20 of 60", Try again', J(stopped));
    await popup.evaluate(() => {
      window.__said = [];
      new window.MutationObserver(() => window.__said.push(document.getElementById('load-status').textContent)).observe(document.getElementById('load-status'), { childList: true });
    });
    await load(popup);
    const retry = await readHelperList(popup);
    await until(popup, 'load-more', 'Try again');
    const said = await popup.evaluate(() => window.__said);
    check(retry.status === 'Showing 20 of 60' && retry.button === 'Loading…' && J(said) === J(['Showing 20 of 60', 'Stopped at 20 of 60']), 'while trying again it says "Showing 20 of 60", so a second failure is announced again', J([retry.status, retry.button, said]));
    await load(popup);
    await until(popup, 'load-status', 'Showing 40 of 60');
    const done = await readHelperList(popup);
    check(done.count === '20 of 40 selected' && done.button === 'Load next 20' && await presses(list) === 3, 'Try again loads the next 20, and only those', J(done));
    await context.close();

    // The list page goes away while the popup is open.
    const other = await openHelperOnList(browser, { titles: listOf(60), delay: 5000 });
    const orphan = await other.openPopup();
    await load(orphan);
    await other.list.waitForFunction(() => window.__presses.length);
    await other.list.close();
    await until(orphan, 'load-status', 'Stopped at 20 of 60');
    check((await readHelperList(orphan)).button === 'Try again', 'leaving the page ends the loading too');
    await other.context.close();
  } },

  { name: 'a hidden button', async run(browser, check) {
    // The page takes its button away while it loads, and the user pressed it
    // just before opening the popup.
    const { context, list, openPopup } = await openHelperOnList(browser, { titles: listOf(60) });
    await list.evaluate(() => {
      const button = document.querySelector('button');
      window.__answer = add => {
        button.remove();
        setTimeout(() => { document.querySelector('.pagination').append(button); add(); }, 2500);
      };
      button.click();
    });
    const popup = await openPopup();
    const start = await readHelperList(popup);
    await load(popup);
    await until(popup, 'load-status', 'Showing 40 of 60');
    check(start.button === 'Load next 20' && await presses(list) === 1, 'asked while the page is still answering the user’s own press, with its button gone, the popup waits for that answer and does not press again', J([start.button, await presses(list)]));
    await context.close();

    // A failed load that takes the button with it.
    const broken = await openHelperOnList(browser, { titles: listOf(60) });
    await broken.list.evaluate(() => { window.__answer = () => document.querySelector('button').remove(); });
    const stuck = await broken.openPopup();
    await load(stuck);
    await until(stuck, 'load-status', 'Stopped at 20 of 60. Reload page.');
    check(!(await readHelperList(stuck)).button, 'when a press brings nothing and takes the button away, it says to reload the page');
    await broken.context.close();

    // A page that ends one short of what it says, having answered every press.
    const short = await openHelperOnList(browser, { titles: listOf(39), claims: 40 });
    await short.list.evaluate(() => { const works = window.__answer; window.__answer = add => works(() => { add(); document.querySelector('button').remove(); }); });
    let ended = await short.openPopup();
    await load(ended);
    await until(ended, 'load-status', 'Showing 39 of 40');
    const last = [(await readHelperList(ended)).button];
    await ended.close();
    ended = await short.openPopup();
    const reopened = await readHelperList(ended);
    check(J([...last, reopened.button, reopened.status]) === J(['', '', 'Showing 39 of 40']), 'a list that ends one short says "Showing 39 of 40" without a button, also when opened again', J([last, reopened.button, reopened.status]));
    await short.context.close();
  } },

  { name: 'closing, and long texts', async run(browser, check) {
    const { context, list, openPopup } = await openHelperOnList(browser, { titles: listOf(700), claims: 1000, delay: 800 });
    let popup = await openPopup();
    await load(popup);
    await list.waitForFunction(() => window.__presses.length);
    await popup.close();
    await list.waitForTimeout(4000);
    popup = await openPopup();
    const got = await readHelperList(popup);
    check(await presses(list) === 1 && got.count === '20 of 40 selected' && got.status === 'Showing 40 of 1000', 'closed during a load, nothing further is pressed, and the next opening shows what came', J([await presses(list), got.count, got.status]));
    // The most this row ever holds, in a normal font and in a wide one.
    for (const font of ['Inter', 'DejaVu Sans']) {
      await popup.addStyleTag({ content: `body { font-family: "${font}", sans-serif !important; }` });
      const lefts = [], sorts = new Set();
      for (const [status, button] of [['Showing 220 of 1000', 'Load next 20'], ['Showing 220 of 1000', 'Loading…'], ['Stopped at 220 of 1000', 'Try again'], ['Stopped at 220 of 1000. Reload page.', '']]) {
        await popup.evaluate(([status, button]) => {
          document.getElementById('load-status').textContent = status;
          document.getElementById('load-more').textContent = button;
          document.getElementById('load-more').setAttribute('aria-disabled', String(button === 'Loading…'));
          document.getElementById('load-more').classList.toggle('hidden', !button);
        }, [status, button]);
        const m = await measureHelperPopup(popup);
        const bad = m.rows.filter(r => m.rows.length !== 3 || r.spare < -0.5 || r.offLine > 1.5 || r.tallest > 31);
        lefts.push(await popup.evaluate(() => document.getElementById('load-status').getBoundingClientRect().left));
        sorts.add(m.select);
        check(!bad.length && m.sideways <= 0 && m.height <= 600 && m.list >= 317, `${font}: "${status}" ${button} fits on its line under the list and the popup stays ${m.height} px`, J(m));
      }
      if (font === 'Inter') check(Math.abs(lefts[0] - lefts[1]) < 3 && sorts.size === 1, 'nothing shifts while titles load', J([lefts, [...sorts]]));
    }
    await context.close();
  } },

  { name: 'a list of 20', async run(browser, check) {
    const twice = listOf(45);
    twice[9] = twice[4];
    const dup = await openHelperOnList(browser, { titles: twice });
    const both = await readHelperList(await dup.openPopup());
    check(both.picked.length === 20 && both.count === '20 of 20 selected' && both.capture === 'Capture 20 titles', 'a title listed twice in the first 20 counts for both its rows', J([both.count, both.picked.length]));
    await dup.context.close();

    const { context, list, openPopup, errors } = await openHelperOnList(browser, { titles: listOf(20), ranked: false });
    const popup = await openPopup();
    await popup.waitForTimeout(1000);
    const got = await readHelperList(popup);
    const sent = await popup.evaluate(() => window.__sent.map(m => m.msg?.type || m.kind));
    const m = await measureHelperPopup(popup);
    check(got.titles.length === 20 && got.count === '20 of 20 selected' && !got.status && !got.button && m.rows.length === 2 && m.list >= 350, 'a list of 20 shows no loading line and the list gets its room', J([got, m]));
    check(J(sent) === J(['list-page-bibs']) && await presses(list) === 0 && !errors.length, 'and nothing is asked of the page beyond its titles', J([sent, errors]));
    await context.close();
  } },
];

const browser = await launchBrowser();
let failures = 0;
const outs = await Promise.all(sections.map(async ({ name, run }) => {
  const out = [];
  const check = (ok, what, why = '') => { if (!ok) failures++; out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`); };
  try {
    await run(browser, check);
  } catch (err) {
    check(false, `${name}: script error`, String(err && err.stack).split('\n').slice(0, 4).join(' | '));
  }
  return out;
}));
outs.forEach(out => console.log(out.join('\n')));
await browser.close();
console.log(failures ? `11.1: ${failures} FAILED` : '11.1: all checks pass');
process.exit(failures ? 1 : 0);
