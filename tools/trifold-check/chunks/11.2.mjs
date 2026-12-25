#!/usr/bin/env node
/**
 * Chunk 11.2: the Booklister Helper's First buttons for both formats.
 * Drives the extension's real popup (openHelperPopup in lib.mjs).
 *   1. two labeled groups with SPEC.md 4's title limits
 *   2. the three control rows fit the popup, in a normal and a wide font,
 *      with the longest count, and take no room from the list
 *   3. each button picks the first N of what is shown, and that is what
 *      gets captured
 */

import { launchBrowser, openHelperPopup, serveRepo } from '../lib.mjs';

const J = JSON.stringify;
let failures = 0;
const check = (ok, what, why = '') => {
  if (!ok) failures++;
  console.log(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
};
const { server, origin } = await serveRepo(8850);
const browser = await launchBrowser();

/* n titles whose alphabetical order is the reverse of the page's. */
const listOf = n => Array.from({ length: n }, (_, i) => ({
  bibId: `b${i}`, title: `Title ${String(n - i).padStart(3, '0')}`, subTitle: '', author: `Writer, Ann ${i}`, callNumber: `FIC ${i}`, coverUrl: '',
}));
const LIMITS = { Bifold: [13, 14, 15], 'Tri-fold': [18, 19, 20] };
const first = (page, group, n) => page.getByRole('group', { name: group, exact: true }).getByRole('button', { name: `Select first ${n} titles` });
const picked = page => page.evaluate(() => ({
  rows: [...document.querySelectorAll('#list input')].flatMap((cb, i) => (cb.checked ? [i] : [])),
  count: document.getElementById('selected-count').textContent,
  button: document.getElementById('capture-list-btn').textContent,
}));
const upTo = n => J(Array.from({ length: n }, (_, i) => i));

try {
  // 1. The groups, as a sighted reader and a screen reader get them.
  {
    const { page, errors } = await openHelperPopup(browser, origin, { bibs: listOf(50) });
    const groups = await page.evaluate(() => [...document.querySelectorAll('.first-n-group')].map(g => g.innerText.split(/\s+/)));
    const want = Object.entries(LIMITS).map(([name, counts]) => [name, ...counts.map(String)]);
    check(J(groups) === J(want), 'the groups read Bifold 13 14 15 and Tri-fold 18 19 20', J(groups));

    // 3. Every button, twice: a second press still picks after a change by hand.
    for (const [group, counts] of Object.entries(LIMITS)) {
      const wrong = [];
      for (const n of counts) {
        await first(page, group, n).click();
        const once = await picked(page);
        await page.locator('#list input').first().click();
        await first(page, group, n).click();
        for (const got of [once, await picked(page)]) {
          if (J(got.rows) !== upTo(n) || got.count !== `${n} of 50 selected` || got.button !== `Capture ${n} titles`) wrong.push([n, got]);
        }
      }
      check(!wrong.length, `${group}: ${counts.join(', ')} each pick the first that many titles of 50`, J(wrong));
    }

    await page.click('#select-none');
    const none = await picked(page);
    await page.click('#select-all');
    const all = await picked(page);
    check(none.rows.length === 0 && all.rows.length === 50, 'All and None work as before', J([none.count, all.count]));

    await page.selectOption('#sort-select', 'title');
    await first(page, 'Tri-fold', 18).click();
    await page.click('#capture-list-btn');
    const { sent, closed } = await page.evaluate(() => ({ sent: window.__sent.at(-1), closed: window.__closed }));
    const lastFirst = Array.from({ length: 18 }, (_, i) => `b${49 - i}`);
    check(closed && sent.type === 'capture-selected-bibs' && J(sent.bibIds) === J(lastFirst), 'sorted by title, First 18 captures the first 18 shown, in that order', J(sent));

    await page.focus('#sort-select');
    const tabbed = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      tabbed.push(await page.evaluate(() => document.activeElement.textContent));
    }
    check(J(tabbed) === J(['All', 'None', '13', '14', '15', '18', '19', '20']), 'Tab goes through the buttons in reading order', J(tabbed));
    check(!errors.length, 'no page errors', J(errors));
    await page.close();
  }

  // A list shorter than the button's number: everything on it.
  {
    const { page } = await openHelperPopup(browser, origin, { bibs: listOf(14) });
    await page.click('#select-none');
    await first(page, 'Tri-fold', 18).click();
    const got = await picked(page);
    check(J(got.rows) === upTo(14) && got.count === '14 of 14 selected', 'First 18 on a list of 14 picks all 14', J(got));
    await page.close();
  }

  // 2. The rows. DejaVu Sans runs wider than any system font the popup asks for.
  for (const font of ['Inter', 'DejaVu Sans']) {
    const { page } = await openHelperPopup(browser, origin, { bibs: listOf(100), font });
    const m = await page.evaluate(() => {
      const box = el => el.getBoundingClientRect();
      const bars = [...document.querySelectorAll('.toolbar')];
      return {
        rows: bars.map(bar => {
          const parts = [...bar.querySelectorAll('button, select, .toolbar-label, .first-n-format, .selected-count')].map(box);
          const mid = parts.map(r => (r.top + r.bottom) / 2);
          return { spare: box(bar).right - 16 - Math.max(...parts.map(r => r.right)), offLine: Math.max(...mid) - Math.min(...mid), tallest: Math.max(...parts.map(r => r.height)) };
        }),
        sideways: document.documentElement.scrollWidth - 440,
        height: document.body.offsetHeight,
        list: document.getElementById('list').clientHeight,
        row: document.querySelector('.row').offsetHeight,
      };
    });
    const bad = m.rows.filter(r => r.spare < -0.5 || r.offLine > 1.5 || r.tallest > 31);
    check(m.rows.length === 3 && !bad.length && m.sideways <= 0, `${font}: three rows of controls, each on one line inside the popup (spare ${m.rows.map(r => r.spare.toFixed(0)).join(' / ')} px)`, J(m));
    // Browsers cut a popup off at 600 px. 317 px is the list's height before this chunk.
    check(m.height <= 600 && m.list >= 317, `${font}: the popup is ${m.height} px tall and the list keeps its height (${m.list} px, ${(m.list / m.row).toFixed(1)} titles)`, J(m));
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `11.2: ${failures} FAILED` : '11.2: all checks pass');
process.exit(failures ? 1 : 0);
