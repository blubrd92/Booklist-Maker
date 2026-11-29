#!/usr/bin/env node
/**
 * Chunk 1.2 acceptance: the format setting and its control
 * (docs/trifold/SPEC.md section 8, PLAN.md 1.2).
 *
 *   - the switch is absent without ?trifold=1 and present with it
 *   - switching flips #preview-area[data-format]
 *   - Save writes ui.format; Load reopens the list in the same format
 *   - a file without ui.format opens as bifold
 *   - where the tri-fold is unavailable, a 'trifold' file shows as bifold
 *     and is saved back as 'trifold'
 *   - undo, the autosaved draft and the tour all respect the format
 */

import {
  buildFixture, launchBrowser, loadBooklist, openApp, saveBooklist, serveRepo, settle,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';

const marker = page => page.evaluate(() => document.querySelector('#preview-area').dataset.format);
const controlShown = page => page.evaluate(() => {
  const c = document.querySelector('#format-control');
  return !!c && !c.hidden && window.getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 0;
});
const checkedRadio = page => page.evaluate(() => document.querySelector('input[name="booklist-format"]:checked')?.value);
const pick = (page, value) => page.click(`.format-option:has(input[value="${value}"])`);

const { server, origin } = await serveRepo(8733);
const browser = await launchBrowser();

try {
  // 1. Without the parameter: no switch, bifold marker.
  {
    const { context, page, errors } = await openApp(browser, origin);
    check(!(await controlShown(page)), 'switch absent without ?trifold=1');
    check(await marker(page) === 'bifold', 'marker is bifold without ?trifold=1', `got ${await marker(page)}`);
    check(!errors.length, 'no page errors (no parameter)', errors.join('; '));
    await context.close();
  }

  // 2. With it: the switch, switching, Save, undo, the tour, the draft.
  let savedTrifold;
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    check(await controlShown(page), 'switch present with ?trifold=1');
    check(await marker(page) === 'bifold' && await checkedRadio(page) === 'bifold',
      'a new list starts as bifold', `marker ${await marker(page)}, radio ${await checkedRadio(page)}`);

    await buildFixture(page, { titles: 4, qr: false, branding: false });
    await pick(page, 'trifold');
    await settle(page, 300);
    check(await marker(page) === 'trifold', 'switching to Tri-fold flips the marker', `got ${await marker(page)}`);

    savedTrifold = await saveBooklist(page);
    check(savedTrifold.ui?.format === 'trifold', 'Save writes ui.format "trifold"', `got ${savedTrifold.ui?.format}`);

    // Past the undo coalescing window (1s), so switching back is its own step.
    await page.waitForTimeout(1200);
    await pick(page, 'bifold');
    await settle(page, 300);
    check(await marker(page) === 'bifold', 'switching back flips the marker', `got ${await marker(page)}`);
    const savedBifold = await saveBooklist(page);
    check(savedBifold.ui?.format === 'bifold', 'Save writes ui.format "bifold"', `got ${savedBifold.ui?.format}`);

    // Undo the switch back: tri-fold again.
    await page.click('#btn-undo');
    await settle(page, 300);
    check(await marker(page) === 'trifold' && await checkedRadio(page) === 'trifold',
      'undo restores the previous format', `marker ${await marker(page)}, radio ${await checkedRadio(page)}`);

    // The tour runs in the bifold and gives the format back.
    const during = await page.evaluate(async () => {
      await BooklistApp.enterTourMode();
      return {
        marker: document.querySelector('#preview-area').dataset.format,
        disabled: Array.from(document.querySelectorAll('input[name="booklist-format"]')).every(r => r.disabled),
      };
    });
    check(during.marker === 'bifold', 'the tour runs in the bifold', `got ${during.marker}`);
    check(during.disabled, 'the switch is locked during the tour');
    const after = await page.evaluate(async () => {
      await BooklistApp.exitTourMode();
      return {
        marker: document.querySelector('#preview-area').dataset.format,
        enabled: Array.from(document.querySelectorAll('input[name="booklist-format"]')).every(r => !r.disabled),
      };
    });
    check(after.marker === 'trifold' && after.enabled, 'leaving the tour restores the format and unlocks the switch',
      `marker ${after.marker}, enabled ${after.enabled}`);

    // The autosaved draft keeps the format across a reload.
    await settle(page, 1200);
    await page.reload();
    await page.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
    await page.waitForFunction(() => document.querySelector('#preview-area').dataset.format === 'trifold', null, { timeout: 5000 })
      .catch(() => {});
    check(await marker(page) === 'trifold', 'the autosaved draft reopens as a tri-fold', `got ${await marker(page)}`);

    check(!errors.length, 'no page errors (?trifold=1)', errors.join('; '));
    await context.close();
  }

  // 3. Load the saved file in a fresh tri-fold page: same format.
  {
    const { context, page } = await openApp(browser, origin, { path: TRIFOLD });
    await loadBooklist(page, savedTrifold);
    check(await marker(page) === 'trifold' && await checkedRadio(page) === 'trifold',
      'a saved tri-fold .booklist reloads as a tri-fold', `marker ${await marker(page)}, radio ${await checkedRadio(page)}`);

    // An older file, from before the format existed, opens as bifold.
    const older = JSON.parse(JSON.stringify(savedTrifold));
    delete older.ui.format;
    await loadBooklist(page, older, 'older.booklist');
    check(await marker(page) === 'bifold' && await checkedRadio(page) === 'bifold',
      'a file without ui.format opens as bifold', `marker ${await marker(page)}, radio ${await checkedRadio(page)}`);
    const resaved = await saveBooklist(page);
    check(resaved.ui?.format === 'bifold', 'and is saved with ui.format "bifold"', `got ${resaved.ui?.format}`);
    await context.close();
  }

  // 4. Where the tri-fold is unavailable: shown as bifold, saved back unchanged.
  {
    const { context, page } = await openApp(browser, origin);
    await loadBooklist(page, savedTrifold);
    check(await marker(page) === 'bifold', 'a tri-fold file renders as bifold without ?trifold=1', `got ${await marker(page)}`);
    check(!(await controlShown(page)), 'and the switch stays absent');
    const back = await saveBooklist(page);
    check(back.ui?.format === 'trifold', 'and is saved back as "trifold"', `got ${back.ui?.format}`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `chunk 1.2: ${failures} FAIL` : 'chunk 1.2: all checks pass');
process.exit(failures ? 1 : 0);
