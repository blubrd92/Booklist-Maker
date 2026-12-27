#!/usr/bin/env node
/**
 * Checkpoint G, change 3 (decision A69): "Reset everything" keeps the
 * format the user is in, and only that.
 *   1. from a full, restyled tri-fold: a blank tri-fold, the same as a new
 *      page switched to it, with no "Draft restored" message; still there
 *      after a refresh, and what is typed next is saved as usual
 *   2. from a bifold: the bifold, and nothing left in the store
 *   3. where the tri-fold is not offered: the bifold
 *   4. on a library's page the library's logos come back
 */

import { dispatchLibraryConfig, launchBrowser, listDifferences, loadFullList, readTitlePanels, runSections, saveBooklist, savedList, serveRepo, settle } from '../lib.mjs';

const J = JSON.stringify;
const pick = async (page, format) => { await page.locator(`.format-option:has(input[value="${format}"])`).click(); await settle(page, 300); };
const ready = page => page.waitForFunction(() => !window.__old && typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
const reset = async page => {
  // Every message of the next page, from its first moment.
  await page.addInitScript(() => {
    window.__notes = [];
    document.addEventListener('DOMContentLoaded', () => {
      const area = document.getElementById('notification-area');
      new window.MutationObserver(() => window.__notes.push(area.textContent)).observe(area, { childList: true });
    });
  });
  await settle(page, 600);
  await page.evaluate(() => { window.__old = true; document.getElementById('reset-everything-btn').click(); });
  await ready(page);
  await settle(page, 900);
};
const refresh = async page => {
  await page.evaluate(() => { window.__old = true; });
  await page.reload();
  await ready(page);
  await settle(page, 900);
};
const view = page => page.evaluate(() => ({
  shown: document.getElementById('preview-area').dataset.format,
  picked: document.querySelector('.format-option input:checked')?.value,
  titles: Array.from(document.querySelectorAll('#preview-area .list-item')).filter(i => i.dataset.isBlank !== 'true').length,
  unsaved: document.getElementById('save-list-button').classList.contains('has-unsaved') || document.querySelector('.unsaved-indicator.visible') !== null,
  undo: !document.getElementById('btn-undo').disabled,
  notes: window.__notes || [],
}));
const kept = page => page.evaluate(() => new Promise((ok, fail) => {
  const open = window.indexedDB.open('booklist-undo-images', 1);
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const req = open.result.transaction('images').objectStore('images').getAllKeys();
    req.onsuccess = () => { open.result.close(); ok(req.result); };
  };
}));
/* Everything a new, untouched page shows after a switch to the tri-fold. */
const blankKeys = s => { const c = JSON.parse(J(s)); c.books.forEach(b => { delete b.key; }); return c; };

const sections = [
  { name: 'from a tri-fold', async run(page, base, check) {
    await pick(page, 'trifold');
    const fresh = blankKeys(await savedList(page));
    await loadFullList(page, 'trifold');
    await reset(page);
    const v = await view(page);
    check(v.shown === 'trifold' && v.picked === 'trifold' && v.titles === 0, 'Reset everything on a full tri-fold gives a blank list, still a tri-fold', J(v));
    const diff = listDifferences(fresh, blankKeys(await savedList(page)));
    check(!diff.length, 'and nothing else of the old list: it saves the same as a new page switched to the tri-fold', diff.slice(0, 6).join(' | '));
    check(!v.notes.length && !v.undo, 'with no message and nothing to undo', J(v));
    await refresh(page);
    const again = await view(page);
    check(again.shown === 'trifold' && again.titles === 0 && !again.notes.length, 'a refresh keeps it so, without "Draft restored"', J(again));
    const panels = await readTitlePanels(page);
    check(Object.values(panels).flat().length === 18, 'its 18 empty slots are there', J(Object.values(panels).map(p => p.length)));

    await page.locator('#inside-left-panel .title-field').first().click();
    await page.keyboard.type('Typed after the reset');
    await settle(page, 1200);
    await refresh(page);
    const s = await saveBooklist(page);
    check(s.books[0].title === 'Typed after the reset' && s.ui.format === 'trifold' && s.ui.showQr && s.ui.showBranding, 'what is typed next is saved and restored as usual', J([s.books[0].title, s.ui.format]));
    await pick(page, 'bifold');
    await settle(page, 1200);
    await refresh(page);
    check((await view(page)).shown === 'bifold', 'and so is a later switch to the bifold');
  } },
  { name: 'from a bifold', async run(page, base, check) {
    await loadFullList(page, 'bifold');
    await reset(page);
    const v = await view(page);
    const left = await kept(page);
    check(v.shown === 'bifold' && v.picked === 'bifold' && v.titles === 0 && !v.notes.length, 'Reset everything on a bifold gives a blank bifold', J(v));
    check(!left.some(k => String(k).startsWith('__draftimg')), 'with no image left in the store', J(left));
    const diff = listDifferences(blankKeys(base), blankKeys(await saveBooklist(page))).filter(d => !d.startsWith('.savedAt'));
    check(!diff.length, 'the same as a new page', diff.slice(0, 6).join(' | '));
  } },
  { name: 'tri-fold taken away', async run(page, base, check) {
    await loadFullList(page, 'trifold');
    await reset(page);
    await page.goto(page.url().replace('?trifold=1', ''));
    await ready(page);
    await settle(page, 900);
    const v = await view(page);
    check(v.shown === 'bifold' && v.titles === 0 && !v.notes.length, 'where the tri-fold is not offered, the blank list is a bifold', J(v));
  } },
  { name: 'a library', async run(page, base, check) {
    const config = { displayName: 'Test Library', brandingImagePath: 'assets/img/branding-default.png' };
    await dispatchLibraryConfig(page, config);
    await loadFullList(page, 'trifold');
    await reset(page);
    await dispatchLibraryConfig(page, config);
    const s = await saveBooklist(page);
    check(s.ui.format === 'trifold' && String(s.images.branding).includes('branding-default') && s.images.brandingIsLibraryDefault, 'after a reset the library\'s own logo is back, on a tri-fold', J([s.ui.format, String(s.images.branding).slice(0, 60)]));
  } },
];

const { server, origin } = await serveRepo(8866);
const browser = await launchBrowser();
let failures;
try {
  failures = await runSections(browser, origin, sections, { atOnce: 4 });
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-G.3: ${failures} FAILED` : 'CP-G.3: all checks pass');
process.exit(failures ? 1 : 0);
