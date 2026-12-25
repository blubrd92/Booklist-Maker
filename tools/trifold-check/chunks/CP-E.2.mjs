#!/usr/bin/env node
/**
 * Checkpoint E, change 2 (PLAN.md CP-E.2; decision A39): Quick Add keeps
 * the rows it could not add.
 *   1. 18 pasted into a bifold, window closed, Tri-fold picked, window
 *      opened: the last 5 are there, and Add completes the list in order
 *   2. a full list, freed slot, reopened: the rows are there
 *   3. a new paste or typing replaces them; deleting them, a full add, a
 *      Load and "Clear content" let them go; unsubmitted text is cleared
 *   4. the same without ?trifold=1, and on a phone
 * Saves the reopened window: tools/trifold-check/out/review/CP-E.2-reopened.png.
 */

import { TOOL_DIR, launchBrowser, loadBooklist, openApp, saveBooklist, serveRepo, settle } from '../lib.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const REVIEW = join(TOOL_DIR, 'out', 'review');
mkdirSync(REVIEW, { recursive: true });
let failures = 0;
const check = (ok, what, why = '') => {
  if (!ok) failures++;
  console.log(ok ? `ok   ${what}` : `FAIL ${what}: ${JSON.stringify(why)}`);
};
const upTo = n => Array.from({ length: n }, (_, i) => i + 1);
const rows = (n, name = 'Title') => upTo(n).map(i => `${name} ${i}\tAuthor ${i}\tFIC`).join('\n');
const box = page => page.evaluate(() => {
  const t = document.getElementById('quick-add-multi-text');
  return {
    lines: t.value.split('\n').filter(l => l.trim()).map(l => l.split('\t')[0]),
    says: document.getElementById('quick-add-paste-status').textContent,
    selected: t.value.length > 0 && t.selectionStart === 0 && t.selectionEnd === t.value.length,
    focused: document.activeElement === t,
    canAdd: !document.getElementById('quick-add-submit-btn').disabled,
    titleCase: document.getElementById('quick-add-multi-titlecase').checked,
  };
});
const open = async page => { await page.evaluate(() => document.getElementById('quickAddBtn').click()); await page.waitForTimeout(120); return box(page); };
const add = async page => { await page.evaluate(() => document.getElementById('quick-add-submit-btn').click()); await page.waitForTimeout(150); };
const close = page => page.keyboard.press('Escape');
const paste = async (page, text) => { await open(page); await page.fill('#quick-add-multi-text', text); await add(page); };
const titles = async page => (await saveBooklist(page)).books.filter(b => !b.isBlank).map(b => b.title);
const LAST5 = '5 rows from last time are still here.';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const { server, origin } = await serveRepo(8787);
const browser = await launchBrowser();
const run = async (name, opts, body) => {
  const { context, page, errors } = await openApp(browser, origin, opts);
  try { await body(page); check(!errors.length, `${name}: no page errors`, errors); } catch (err) { check(false, `${name} ran to the end`, err.stack); }
  await context.close();
};
const PHONE = { width: 390, height: 844 };
try {
  await Promise.all([
    ...[['computer', undefined], ['phone', PHONE]].map(([name, viewport]) => run(name, { path: '/index.html?trifold=1', ...(viewport && { viewport }) }, async page => {
      await open(page);
      await page.evaluate(() => { document.getElementById('quick-add-multi-titlecase').checked = false; });
      await page.fill('#quick-add-multi-text', rows(18, 'the title of'));
      await add(page);
      await close(page);
      if (viewport) await page.click('#mobile-view-switch button >> nth=1');
      await page.click('.format-option:has(input[value="trifold"])');
      await settle(page);
      const b = await open(page);
      check(same(b.lines, [14, 15, 16, 17, 18].map(i => `the title of ${i}`)) && b.says === LAST5 && b.selected && b.focused && b.canAdd && !b.titleCase,
        `${name}: 18 into a bifold, switch, reopen: the last 5 wait, selected, Title Case still off`, b);
      if (!viewport) await page.screenshot({ path: join(REVIEW, 'CP-E.2-reopened.png') });
      await add(page);
      const list = await titles(page);
      check(same(list, upTo(18).map(i => `the title of ${i}`)), `${name}: Add completes the list, 18 titles in order, none twice`, list);
      const after = await open(page);
      check(!after.lines.length && !after.says && !after.canAdd && after.titleCase, `${name}: then the window opens empty`, after);
    })),
    run('booklister.org', { path: '/index.html' }, async page => {
      const blank = await saveBooklist(page);
      await paste(page, rows(18));
      let b = await box(page);
      check(b.lines.length === 5 && !b.says, 'right after the add the 5 rows are in the box', b);
      await close(page);
      b = await open(page);
      check(b.lines.length === 5 && b.says === LAST5, 'closed and reopened: still there', b);
      await add(page);
      await close(page);
      await page.evaluate(() => document.querySelector('.delete-button').click());
      b = await open(page);
      check(b.lines.length === 5, 'a full list refused them: still there', b);
      await add(page);
      b = await box(page);
      check(same(b.lines, ['Title 15', 'Title 16', 'Title 17', 'Title 18']) && !b.says, 'one slot freed: one goes in, four stay, and the old count is gone', b);
      await close(page);
      await open(page);
      await page.keyboard.insertText('Other\tSomeone\tFIC');
      b = await box(page);
      check(same(b.lines, ['Other']), 'a new paste replaces them', b);
      await page.fill('#quick-add-multi-text', '');
      await close(page);
      b = await open(page);
      check(!b.lines.length && !b.says, 'deleted: gone', b);
      await page.fill('#quick-add-multi-text', 'Half\tTyped');
      await close(page);
      b = await open(page);
      check(!b.lines.length, 'text never submitted is cleared, as before', b);
      await close(page);
      await loadBooklist(page, blank);
      await paste(page, 'No Author\n' + rows(2));
      await close(page);
      b = await open(page);
      check(same(b.lines, ['No Author']) && b.says === '1 row from last time is still here.', 'a row without an author waits to be fixed', b);
      await close(page);
      await loadBooklist(page, blank);
      b = await open(page);
      check(!b.lines.length, 'loading another list lets them go', b);
      await page.fill('#quick-add-multi-text', rows(18));
      await add(page);
      await close(page);
      await page.click('#reset-blank-button');
      await page.click('#reset-clear-content-btn');
      b = await open(page);
      check(!b.lines.length, '"Clear content" lets them go', b);
    }),
  ]);
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-E.2: ${failures} FAILED` : 'CP-E.2: all checks passed');
process.exit(failures ? 1 : 0);
