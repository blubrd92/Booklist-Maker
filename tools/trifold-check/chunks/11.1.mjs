#!/usr/bin/env node
/**
 * Chunk 11.1: Booklister Helper on lists longer than the 20 titles a
 * BiblioCommons page starts with. Drives the real popup and the real content
 * script on a stub list page whose own button adds the cards
 * (openHelperOnList in lib.mjs). How a card is read is tested on a saved
 * page in tests/extension-list.test.js, with the timing of the presses.
 *   1. a slow long list: progress, presets, sort and what gets captured
 *   2. titles arriving while someone picks by hand, scrolls or tabs
 *   3. a load that fails, and trying again; a page that hides its button
 *   4. a page that never finishes, and closing the popup
 *   5. a list of 20, as before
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

const sections = [
  { name: 'a slow list of 90', async run(browser, check) {
    // Two web links among 90 items, one before the 20th and one after.
    const titles = listOf(90, [7, 44]);
    const { context, list, openPopup, gateway, errors } = await openHelperOnList(browser, { titles, delay: 1200 });
    const names = titles.filter(Boolean).map(t => `${t.title}: a Novel`);
    const popup = await openPopup();
    const start = await readHelperList(popup);
    check(start.titles.length === 19 && start.status === 'Loading 20 of 90…' && start.capture === 'Capture 19 titles', 'the first titles are there and checked at once, with "Loading 20 of 90…" beside Sort', J(start));
    await popup.selectOption('#sort-select', 'title');
    await press(popup, 'Select first 18 titles');
    await until(popup, 'load-status', 'Loading 40 of 90…');
    const mid = await readHelperList(popup);
    check(mid.titles.length === 39 && J(mid.picked) === J(upTo(18)), 'First 18 by title picks the first 18 again when titles arrive above them', J([mid.count, mid.picked]));
    await until(popup, 'load-status', '');
    const end = await readHelperList(popup);
    check(J(end.titles) === J([...names].sort()) && J(end.picked) === J(upTo(18)) && end.count === '18 of 88 selected' && !end.button,
      'then all 88 titles are there in title order, 18 picked, and the status is gone', J([end.count, end.picked, end.status, end.button, end.titles.length]));
    await popup.selectOption('#sort-select', 'list');
    const order = (await readHelperList(popup)).titles;
    check(J(order) === J(names), 'List order is the list’s, web links left out');
    await press(popup, 'All');
    check((await readHelperList(popup)).count === '88 of 88 selected', 'All picks the whole list');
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
    check(await presses(list) === 4, 'four presses for 70 more items');
    check(!errors.length, 'no page errors', J(errors));
    await context.close();
  } },

  { name: 'titles arriving', async run(browser, check) {
    const { context, openPopup } = await openHelperOnList(browser, { titles: listOf(60), delay: 1500 });
    let popup = await openPopup();
    // All, then one taken off, is "all but these": arrivals come in checked.
    await press(popup, 'All');
    await popup.locator('#list input').nth(3).click();
    await popup.selectOption('#sort-select', 'title');
    const before = await popup.evaluate(() => {
      const box = document.getElementById('list');
      box.scrollTop = 500;
      const row = box.querySelectorAll('.row')[8];
      row.querySelector('input').focus({ preventScroll: true });
      window.__row = row;
      return row.getBoundingClientRect().top;
    });
    await until(popup, 'load-status', 'Loading 40 of 60…');
    const after = await popup.evaluate(() => ({
      top: window.__row.getBoundingClientRect().top,
      index: [...document.querySelectorAll('#list .row')].indexOf(window.__row),
      focused: window.__row.contains(document.activeElement),
    }));
    check(after.index === 28 && Math.abs(after.top - before) < 1 && after.focused, '20 titles arriving above leave the list where it was scrolled and the focus where it was', J([before, after]));
    const got = await readHelperList(popup);
    check(got.count === '39 of 40 selected' && !got.picked.includes(36), 'after All, arrivals are checked and the one taken off stays off', J(got));
    await until(popup, 'load-status', '');
    await popup.close();
    // The page holds all 60 now, and the popup still starts as it always does.
    popup = await openPopup();
    const reopened = await readHelperList(popup);
    check(reopened.count === '20 of 60 selected' && J(reopened.picked) === J(upTo(20)) && !reopened.status, 'opened on a list already loaded, it starts with the first 20 checked too', J(reopened.count));
    await popup.close();

    // Picks made by hand stay exactly those.
    await context.close();
    const again = await openHelperOnList(browser, { titles: listOf(60), delay: 1500 });
    popup = await again.openPopup();
    await press(popup, 'Select first 13 titles');
    await popup.locator('#list input').nth(2).click();
    await popup.selectOption('#sort-select', 'title');
    await until(popup, 'load-status', '');
    await popup.selectOption('#sort-select', 'list');
    const hand = await readHelperList(popup);
    check(J(hand.picked) === J(upTo(13).filter(i => i !== 2)) && hand.count === '12 of 60 selected', 'First 13 less one taken off by hand stays those 12', J(hand.picked));
    await press(popup, 'All');
    await popup.click('#capture-list-btn');
    await again.list.waitForFunction(() => window.__copied);
    check(again.gateway.asked.length === 60 && again.gateway.atOnce <= 6, `60 titles captured, at most 6 holdings requests at once (${again.gateway.atOnce})`, J([again.gateway.asked.length, again.gateway.atOnce]));
    await again.context.close();
  } },

  { name: 'a failed load', async run(browser, check) {
    const { context, list, openPopup } = await openHelperOnList(browser, { titles: listOf(60) });
    await list.evaluate(() => { const works = window.__answer; window.__answer = add => (window.__presses.length === 2 ? null : works(add)); });
    const popup = await openPopup();
    await until(popup, 'load-more', 'Try again');
    const stopped = await readHelperList(popup);
    check(stopped.status === 'Stopped at 40 of 60' && stopped.count === '20 of 40 selected' && stopped.capture === 'Capture 20 titles', 'after 15 seconds without an answer: "Stopped at 40 of 60", the 20 it started with still checked', J(stopped));
    await popup.click('#load-more');
    await until(popup, 'load-status', '');
    const done = await readHelperList(popup);
    check(done.count === '20 of 60 selected' && !done.button && await presses(list) === 3, 'Try again loads the rest', J(done));
    await popup.close();

    // The list page goes away while the popup is open.
    await context.close();
    const other = await openHelperOnList(browser, { titles: listOf(60), delay: 5000 });
    const orphan = await other.openPopup();
    await until(orphan, 'load-status', 'Loading 20 of 60…');
    await other.list.close();
    await until(orphan, 'load-status', 'Stopped at 20 of 60');
    check(true, 'leaving the page stops the progress too');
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
    await until(popup, 'load-status', '');
    const end = await readHelperList(popup);
    check(start.status === 'Loading 20 of 60…' && end.titles.length === 60 && await presses(list) === 2, 'opened while the page is loading with its button gone, the popup waits and carries on without pressing twice', J([start.status, end.count, await presses(list)]));
    await context.close();

    // A failed load that takes the button with it.
    const broken = await openHelperOnList(browser, { titles: listOf(60) });
    await broken.list.evaluate(() => { window.__answer = () => document.querySelector('button').remove(); });
    const stuck = await broken.openPopup();
    await until(stuck, 'load-more', 'Try again');
    await stuck.click('#load-more');
    await until(stuck, 'load-status', 'Stopped at 20 of 60. Reload page.');
    check(!(await readHelperList(stuck)).button, 'when the button never comes back, it says to reload the page');
    await broken.context.close();

    // A page that ends one short of what it says, having answered every press.
    const short = await openHelperOnList(browser, { titles: listOf(59), claims: 60 });
    await short.list.evaluate(() => { const works = window.__answer; window.__answer = add => works(() => { add(); if (window.__presses.length === 2) document.querySelector('button').remove(); }); });
    const ended = await short.openPopup();
    await until(ended, 'load-status', 'Showing 59 of 60');
    check(!(await readHelperList(ended)).button, 'a list that ends one short after answering every press says "Showing 59 of 60" and nothing more');
    await short.context.close();
  } },

  { name: 'a page that never finishes', async run(browser, check) {
    const { context, list, openPopup } = await openHelperOnList(browser, { titles: listOf(700), claims: 1000, delay: 100 });
    let popup = await openPopup();
    await until(popup, 'load-more', 'Load more');
    const paused = await readHelperList(popup);
    check(paused.status === 'Showing 220 of 1000' && paused.count === '20 of 220 selected' && await presses(list) === 10, 'after 10 presses it waits to be asked: "Showing 220 of 1000", Load more', J([paused.status, paused.count]));
    // The most this row ever holds, in a normal font and in a wide one.
    for (const font of ['Inter', 'DejaVu Sans']) {
      await popup.addStyleTag({ content: `body { font-family: "${font}", sans-serif !important; }` });
      for (const [status, button] of [['Stopped at 220 of 1000', 'Try again'], ['Stopped at 220 of 1000. Reload page.', '']]) {
        await popup.evaluate(([status, button]) => {
          document.getElementById('load-status').textContent = status;
          document.getElementById('load-more').textContent = button;
          document.getElementById('load-more').classList.toggle('hidden', !button);
        }, [status, button]);
        const m = await measureHelperPopup(popup);
        const bad = m.rows.filter(r => r.spare < -0.5 || r.offLine > 1.5 || r.tallest > 31);
        check(!bad.length && m.sideways <= 0 && m.select >= 130 && m.height <= 600 && m.list >= 317, `${font}: "${status}" ${button} fits beside Sort (${m.select.toFixed(0)} px left for it) and the popup stays ${m.height} px`, J(m));
      }
    }
    await popup.evaluate(() => { document.getElementById('load-more').textContent = 'Load more'; document.getElementById('load-more').classList.remove('hidden'); });
    await popup.click('#load-more');
    await until(popup, 'load-status', 'Loading 260 of 1000…');
    await popup.evaluate(() => window.close());
    const at = await presses(list);
    await list.waitForTimeout(3000);
    check(await presses(list) <= at + 1, 'closing the popup ends the loading', `${at}, then ${await presses(list)}`);
    await popup.close();
    const shown = await list.evaluate(() => document.querySelectorAll('li.item').length);
    popup = await openPopup();
    check((await readHelperList(popup)).titles.length === shown, `opened again, it starts from the ${shown} already on the page`);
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
    check(got.titles.length === 20 && got.count === '20 of 20 selected' && !got.status && !got.button && m.select > 350, 'a list of 20 shows no status and the Sort box keeps its width', J([got, m.select]));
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
