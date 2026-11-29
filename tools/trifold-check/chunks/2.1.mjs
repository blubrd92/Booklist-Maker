#!/usr/bin/env node
/**
 * Chunk 2.1 acceptance: twenty slots underneath (docs/trifold/SPEC.md
 * section 4, PLAN.md 2.1).
 *
 *   - every list holds 20 slots; an old 15-slot file opens padded to 20,
 *     with 15 rendered on the bifold (13 / 15 shown by the QR and logo)
 *   - a 20-title list opened on the bifold renders 15 and loses nothing
 *     through Save, reorder or delete; the tri-fold renders all 20
 *   - a 20-row Quick Add paste on the bifold adds 13 and leaves 7 rows
 *   - starring, the collage, the extras grid, the title count and the
 *     title transforms ignore titles the bifold hides, which keep their
 *     stars as saved, until a reload in the tri-fold trims them (pinned
 *     here as current behavior; 6.2 decides it)
 *   - search-adding a work a hidden slot already holds adds a copy under
 *     its own key (DECISIONS.md A7), and the result's button removes it,
 *     survives a re-render, and resets when the copy is deleted
 *   - switching formats (the switch, undo/redo, a load) re-marks every
 *     search result against the format's slots
 */

import {
  SAMPLE_TITLES, bookEntry, createCover, launchBrowser, loadBooklist, makeSolidCovers,
  openApp, reloadDraft, saveBooklist, searchFor, serveRepo, settle, stubOpenLibrary,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const LIST_SLOTS = 20;
const BIFOLD_SLOTS = 15;

/** Title blocks in the bifold's list order: inside left, inside right, back. */
const bifoldBlocks = page => page.evaluate(() => {
  const ids = ['inside-left-panel', 'inside-right-panel', 'back-cover-panel'];
  return ids.flatMap(id => Array.from(document.querySelectorAll(`#${id} > .list-item`)).map(item => ({
    title: item.querySelector('.title-field')?.innerText.trim(),
    shown: window.getComputedStyle(item).display !== 'none',
  })));
});
const renderedCount = page => page.evaluate(() => document.querySelectorAll('#preview-area .list-item').length);
const setToggle = (page, id, want) => page.evaluate(({ id, want }) => {
  const t = document.querySelector(id);
  if (t.checked !== want) t.click();
}, { id, want });
const notification = page => page.evaluate(() => document.querySelector('#notification-area').textContent);
const clearNotifications = page => page.evaluate(() => { document.querySelector('#notification-area').innerHTML = ''; });
const titles = books => books.map(b => (b.isBlank ? null : b.title));

const { server, origin } = await serveRepo(8741);
const browser = await launchBrowser();

try {
  // 1. Old files pad to 20; the bifold renders 15.
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    const base = await saveBooklist(page);
    check(base.books.length === LIST_SLOTS, 'a new list holds 20 slots', `got ${base.books.length}`);
    check(await renderedCount(page) === BIFOLD_SLOTS, 'the bifold renders 15 of them', `got ${await renderedCount(page)}`);

    const old = JSON.parse(JSON.stringify(base));
    delete old.ui.format;
    old.books = Array.from({ length: BIFOLD_SLOTS }, (_, i) => bookEntry(i));
    await loadBooklist(page, old, 'old-15.booklist');
    const resaved = await saveBooklist(page);
    check(resaved.books.length === LIST_SLOTS, 'an old 15-slot file opens with 20 slots', `got ${resaved.books.length}`);
    check(JSON.stringify(titles(resaved.books.slice(0, 15))) === JSON.stringify(old.books.map(b => b.title)),
      'its 15 titles keep their places');
    check(resaved.books.slice(15).every(b => b.isBlank), 'slots 16-20 are blank');
    check(await renderedCount(page) === BIFOLD_SLOTS, 'and 15 are rendered', `got ${await renderedCount(page)}`);

    await setToggle(page, '#toggle-qr-code', true);
    await setToggle(page, '#toggle-branding', true);
    await settle(page, 300);
    let blocks = await bifoldBlocks(page);
    check(blocks.filter(b => b.shown).length === 13, 'with QR code and logo, 13 show', `got ${blocks.filter(b => b.shown).length}`);
    await setToggle(page, '#toggle-qr-code', false);
    await setToggle(page, '#toggle-branding', false);
    await settle(page, 300);
    blocks = await bifoldBlocks(page);
    check(blocks.length === 15 && blocks.every(b => b.shown), 'with neither, all 15 show',
      `${blocks.filter(b => b.shown).length} of ${blocks.length}`);
    check(JSON.stringify(blocks.map(b => b.title)) === JSON.stringify(old.books.map(b => b.title)),
      'in list order');
    check(!errors.length, 'no page errors (old file)', errors.join('; '));
    await context.close();
  }

  // 2. A 20-title list on the bifold: 15 rendered, nothing lost.
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    const base = await saveBooklist(page);
    const full = JSON.parse(JSON.stringify(base));
    full.ui.format = 'bifold';
    full.books = Array.from({ length: LIST_SLOTS }, (_, i) => bookEntry(i));
    const all = full.books.map(b => b.title);
    await loadBooklist(page, full, 'full-20.booklist');
    check(await renderedCount(page) === BIFOLD_SLOTS, 'a 20-title list renders 15 on the bifold', `got ${await renderedCount(page)}`);
    const shownTitles = (await bifoldBlocks(page)).map(b => b.title);
    check(!shownTitles.some(t => all.slice(15).includes(t)), 'titles 16-20 are not in the bifold');
    let saved = await saveBooklist(page);
    check(JSON.stringify(titles(saved.books)) === JSON.stringify(all), 'Save keeps all 20 titles in order');

    // Reorder by keyboard (title 1 down one) and delete title 3: 16-20 stay put.
    await page.focus('#inside-left-panel > .list-item:first-child .drag-handle');
    await page.keyboard.press('ArrowDown');
    await settle(page, 300);
    saved = await saveBooklist(page);
    check(saved.books[0].title === all[1] && saved.books[1].title === all[0],
      'an arrow-key move reorders the shown titles', `${saved.books[0].title} / ${saved.books[1].title}`);
    check(JSON.stringify(titles(saved.books.slice(15))) === JSON.stringify(all.slice(15)),
      'and leaves titles 16-20 in place');
    await page.hover('#inside-left-panel > .list-item:nth-child(3)');
    await page.click('#inside-left-panel > .list-item:nth-child(3) .delete-button');
    await settle(page, 300);
    saved = await saveBooklist(page);
    check(saved.books[2].isBlank && JSON.stringify(titles(saved.books.slice(15))) === JSON.stringify(all.slice(15)),
      'deleting a shown title leaves titles 16-20 in place');

    // The tri-fold renders every slot.
    await page.click('.format-option:has(input[value="trifold"])');
    await settle(page, 300);
    check(await renderedCount(page) === LIST_SLOTS, 'the tri-fold renders all 20 slots', `got ${await renderedCount(page)}`);
    check(!errors.length, 'no page errors (20 titles)', errors.join('; '));
    await context.close();
  }

  // 3. A 20-row Quick Add paste on the bifold (QR code and logo on).
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    await setToggle(page, '#toggle-qr-code', true);
    await setToggle(page, '#toggle-branding', true);
    const tsv = SAMPLE_TITLES.slice(0, 20).map(r => r.join('\t')).join('\n');
    await page.click('#quickAddBtn');
    await page.click('#quick-add-tab-multi');
    await page.fill('#quick-add-multi-text', tsv);
    await page.click('#quick-add-submit-btn');
    await settle(page, 500);
    const saved = await saveBooklist(page);
    const added = saved.books.filter(b => !b.isBlank).map(b => b.title);
    check(added.length === 13, 'a 20-row paste adds 13', `added ${added.length}`);
    check(JSON.stringify(added) === JSON.stringify(SAMPLE_TITLES.slice(0, 13).map(r => r[0])), 'the first 13 rows, in order');
    const left = await page.evaluate(() => document.querySelector('#quick-add-multi-text').value.split('\n').filter(l => l.trim()));
    check(left.length === 7 && left[0].startsWith(SAMPLE_TITLES[13][0]), 'and leaves the other 7 in the textarea',
      `${left.length} left, first "${left[0]}"`);
    check(await page.evaluate(() => document.querySelector('#quick-add-modal').style.display !== 'none'), 'the modal stays open');
    check(!errors.length, 'no page errors (Quick Add)', errors.join('; '));
    await context.close();
  }

  // 4. Starring and the collage ignore titles the bifold hides.
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    const base = await saveBooklist(page);
    const blank = base.books[0];
    // Visible covers in cool colors, hidden ones pure red, so any red on
    // the generated cover means a hidden title reached it.
    const cool = await makeSolidCovers(page, Array.from({ length: 12 }, (_, i) => `hsl(${170 + i * 8} 55% ${35 + (i % 3) * 10}%)`));
    const [red] = await makeSolidCovers(page, ['#ff0000']);
    const state = JSON.parse(JSON.stringify(base));
    state.ui.format = 'bifold';
    state.books = [
      ...Array.from({ length: 11 }, (_, i) => bookEntry(i, { cover: cool[i], starred: true })),
      bookEntry(11, { cover: cool[11], starred: false }),
      ...Array.from({ length: 3 }, () => ({ ...blank, key: `blank-x-${Math.random()}` })),
      ...Array.from({ length: 5 }, (_, i) => bookEntry(15 + i, { title: `hidden title number ${i + 1}`, cover: red, starred: true })),
    ];
    await loadBooklist(page, state, 'hidden-stars.booklist');
    await setToggle(page, '#toggle-qr-code', false);
    await setToggle(page, '#toggle-branding', false);
    await settle(page, 300);

    let saved = await saveBooklist(page);
    check(saved.books.slice(15).every(b => b.includeInCollage), 'hidden titles keep their stars as saved');
    check(saved.books.slice(0, 15).filter(b => b.includeInCollage).length === 11, '11 shown titles are starred',
      `got ${saved.books.slice(0, 15).filter(b => b.includeInCollage).length}`);

    const badge = await page.evaluate(() => document.querySelector('#mobile-view-count').textContent);
    check(badge === '12', 'the title count is 12, not 17', `got ${badge}`);

    await clearNotifications(page);
    await page.evaluate(() => document.querySelector('#generate-cover-button').click());
    await page.waitForFunction(() => document.querySelector('#notification-area').textContent.includes('cover'), null, { timeout: 10000 }).catch(() => {});
    const note = await notification(page);
    check(note.includes('Currently 11 selected'), 'Create Cover counts 11 starred, not 16', `notification "${note}"`);

    // Title 12 is the back cover's second block (list order: inside left
    // 1-5, inside right 6-10, back 11-15).
    const item12 = page.locator('#back-cover-panel > .list-item').nth(1);
    check(await item12.locator('.title-field').innerText() === SAMPLE_TITLES[11][0], 'title 12 is on the back cover');
    const enabled = await item12.locator('.star-button').evaluate(b => !b.disabled && !b.classList.contains('active'));
    check(enabled, 'the 12th star is open (hidden stars do not fill the collage)');
    await item12.hover();
    await item12.locator('.star-button').click();
    await settle(page, 300);
    saved = await saveBooklist(page);
    check(saved.books[11].includeInCollage === true, 'starring title 12 works');
    const star13 = await page.evaluate(() => {
      // Every unstarred shown title is now at the limit.
      const btns = Array.from(document.querySelectorAll('#preview-area .list-item[data-is-blank="false"] .star-button:not(.active)'));
      return btns.length === 0 || btns.every(b => b.disabled);
    });
    check(star13, 'and 12 shown stars fill the collage');

    await createCover(page, { layout: 'classic', shelves: false });
    const redPixels = await page.evaluate(() => {
      const img = document.querySelector('#front-cover-uploader img');
      const c = document.createElement('canvas'); c.width = 300; c.height = 480;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 300, 480);
      const d = x.getImageData(0, 0, 300, 480).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 50 && d[i + 2] < 50) n++;
      return n;
    });
    check(redPixels === 0, 'the generated cover holds no hidden title', `${redPixels} red pixels`);

    // Title case: the hidden lower-case titles are not touched.
    await page.evaluate(() => document.querySelector('#apply-title-case-btn').click());
    await settle(page, 300);
    saved = await saveBooklist(page);
    check(saved.books.slice(15).every((b, i) => b.title === `hidden title number ${i + 1}`),
      'Title Case leaves hidden titles alone', saved.books.slice(15).map(b => b.title).join(' | '));

    // 16 covers: auto-starring and the extras grid's "from list" covers
    // see the 12 shown starred titles only (hidden ones would add 5).
    await page.evaluate(() => document.querySelector('input[name="collage-cover-count"][value="16"]').click());
    await settle(page, 600);
    const grid = await page.evaluate(() => ({
      fromList: document.querySelectorAll('#extra-covers-grid .from-list').length,
      count: document.querySelector('#extra-covers-count')?.textContent,
    }));
    check(grid.fromList === 0 && grid.count === '0', 'the 16-cover extras grid takes no hidden title',
      `${grid.fromList} from list, count ${grid.count}`);
    await page.evaluate(() => document.querySelector('input[name="collage-cover-count"][value="12"]').click());
    await settle(page, 600);
    saved = await saveBooklist(page);
    check(saved.books.slice(15).every(b => b.includeInCollage), 'switching cover counts leaves hidden stars alone');

    // The tri-fold sees them: 20 slots, 17 titles.
    await page.click('.format-option:has(input[value="trifold"])');
    await settle(page, 300);
    const badgeTri = await page.evaluate(() => document.querySelector('#mobile-view-count').textContent);
    check(badgeTri === '17', 'on the tri-fold the title count is 17', `got ${badgeTri}`);
    saved = await saveBooklist(page);
    check(saved.books.filter(b => b.includeInCollage).length === 17, 'the switch itself keeps all 17 stars',
      `got ${saved.books.filter(b => b.includeInCollage).length}`);

    // CURRENT behavior, pinned so 6.2 sees it change (NOTES.md 2.1, 6.2):
    // once the tri-fold shows all 20 slots, the next applyState (here the
    // draft reload) caps stars at the cover count in index order, so the
    // titles in slots 16-20 lose theirs, and switching back to the bifold
    // does not restore them. 6.2's tri-fold caps decide what should happen.
    await reloadDraft(page, { format: 'trifold' });
    saved = await saveBooklist(page);
    const starredAfter = saved.books.map((bk, i) => (bk.includeInCollage ? i + 1 : null)).filter(Boolean);
    check(saved.ui.format === 'trifold' && starredAfter.length === 12 && starredAfter.every(n => n <= 12),
      'today a tri-fold reload trims the stars to the 12-cover cap: titles 1-12 keep theirs, 16-20 lose them',
      `format ${saved.ui.format}, starred ${starredAfter.join(',')}`);
    await page.click('.format-option:has(input[value="bifold"])');
    await settle(page, 300);
    saved = await saveBooklist(page);
    check(saved.books.slice(15).every(bk => !bk.includeInCollage),
      'and switching back to the bifold does not bring the 16-20 stars back');
    check(!errors.length, 'no page errors (stars)', errors.join('; '));
    await context.close();
  }

  // 5. Search-add when a hidden slot already holds the work (A7).
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    const WORK = '/works/OL1W';
    await stubOpenLibrary(page, [{ key: WORK, title: 'Twin Work', author_name: ['A. Author'], cover_i: null }]);
    const base = await saveBooklist(page);
    const state = JSON.parse(JSON.stringify(base));
    state.ui.format = 'bifold';
    state.books = Array.from({ length: LIST_SLOTS }, (_, i) => bookEntry(i));
    state.books[2] = { ...base.books[0], key: 'blank-a' };
    state.books[3] = { ...base.books[0], key: 'blank-b' };
    state.books[16] = { ...state.books[16], key: WORK, title: 'Hidden Twin' };
    await loadBooklist(page, state, 'hidden-twin.booklist');
    await setToggle(page, '#toggle-qr-code', false);
    await setToggle(page, '#toggle-branding', false);
    await settle(page, 300);

    const button = () => page.evaluate(() => {
      const b = document.querySelector('#results-container .add-to-list-button');
      return { added: b.classList.contains('added'), label: b.getAttribute('aria-label'), text: b.textContent };
    });
    const workEntries = books => books.map((b, i) => ({ i, key: b.key, title: b.title }))
      .filter(b => b.key === WORK || b.key.startsWith(WORK + '#'));
    const uniqueKeys = books => new Set(books.map(b => b.key)).size === books.length;
    const clickAdd = async () => {
      await page.evaluate(() => document.querySelector('#results-container .add-to-list-button').click());
      await settle(page, 300);
    };

    await searchFor(page, 'twin');
    let b = await button();
    check(!b.added && b.label.startsWith('Add'), 'a work held only in a hidden slot is offered as Add', JSON.stringify(b));

    await clickAdd();
    let saved = await saveBooklist(page);
    let entries = workEntries(saved.books);
    const copy = entries.find(e => e.i === 2);
    check(copy && copy.key.startsWith(WORK + '#') && entries.length === 2,
      'Add puts a copy in slot 3 under its own key, the hidden one stays', JSON.stringify(entries));
    check(saved.books[16].title === 'Hidden Twin', 'the hidden title is untouched');
    check(uniqueKeys(saved.books), 'every key in the list is unique');
    b = await button();
    check(b.added && b.label.startsWith('Remove'), 'the button shows the checkmark (remove)', JSON.stringify(b));

    // Re-render the results: the copy still reads as added.
    await searchFor(page, 'twin again');
    b = await button();
    check(b.added, 'a fresh search still shows the copy as added', JSON.stringify(b));

    // The checkmark removes the copy, and only the copy.
    await clickAdd();
    saved = await saveBooklist(page);
    entries = workEntries(saved.books);
    check(saved.books[2].isBlank && saved.books[3].isBlank && entries.length === 1 && entries[0].i === 16,
      'the checkmark removes the copy and adds nothing', JSON.stringify(entries));
    b = await button();
    check(!b.added && b.label.startsWith('Add'), 'and the button reads Add again', JSON.stringify(b));

    // Add again, then delete the copy from the list: the button resets.
    await clickAdd();
    saved = await saveBooklist(page);
    check(workEntries(saved.books).length === 2 && uniqueKeys(saved.books), 'adding again makes one copy with a unique key');
    const item3 = page.locator('#inside-left-panel > .list-item').nth(2);
    check(await item3.locator('.title-field').innerText() === 'Twin Work', 'the copy is title 3');
    await item3.hover();
    await item3.locator('.delete-button').click();
    await settle(page, 300);
    saved = await saveBooklist(page);
    entries = workEntries(saved.books);
    check(entries.length === 1 && entries[0].i === 16, 'deleting the copy leaves only the hidden title', JSON.stringify(entries));
    b = await button();
    // The aria-label keeps "Remove ..." after a delete, as on the bifold
    // before the tri-fold (NOTES.md, "Suggested for the owner").
    check(!b.added && b.text === 'Add to List', 'deleting the copy resets the button to Add', JSON.stringify(b));

    check(!errors.length, 'no page errors (hidden twin)', errors.join('; '));
    await context.close();
  }

  // 6. Switching formats re-marks the search results (SPEC section 4:
  // switching never loses a title). Slot 17 holds the work: hidden on the
  // bifold (Add), shown on the tri-fold (checkmark).
  {
    const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD });
    const WORK = '/works/OL2W';
    await stubOpenLibrary(page, [{ key: WORK, title: 'Switch Work', author_name: ['A. Author'], cover_i: null }]);
    const base = await saveBooklist(page);
    const state = JSON.parse(JSON.stringify(base));
    state.ui.format = 'bifold';
    state.books = Array.from({ length: LIST_SLOTS }, (_, i) => bookEntry(i));
    state.books[2] = { ...base.books[0], key: 'blank-a' };
    state.books[16] = { ...state.books[16], key: WORK, title: 'Hidden Switch' };
    await loadBooklist(page, state, 'switch-results.booklist');
    await setToggle(page, '#toggle-qr-code', false);
    await setToggle(page, '#toggle-branding', false);
    await settle(page, 300);

    const pick = async value => {
      await page.click(`.format-option:has(input[value="${value}"])`);
      await settle(page, 300);
    };
    const button = () => page.evaluate(() => {
      const b = document.querySelector('#results-container .add-to-list-button');
      return { added: b.classList.contains('added'), text: b.textContent, label: b.getAttribute('aria-label') };
    });
    const isCheck = b => b.added && b.text === '\u2713' && b.label.startsWith('Remove');
    const isAdd = b => !b.added && b.text === 'Add to List' && b.label.startsWith('Add');
    const workEntries = books => books.map((bk, i) => ({ i, key: bk.key, title: bk.title }))
      .filter(bk => bk.key === WORK || bk.key.startsWith(WORK + '#'));

    await searchFor(page, 'switch');
    let b = await button();
    check(isAdd(b), 'on the bifold a result held only in slot 17 reads Add', JSON.stringify(b));

    await pick('trifold');
    b = await button();
    check(isCheck(b), 'switching to the tri-fold turns it into the checkmark', JSON.stringify(b));

    // Undo and redo cross the switch (past the 1 s undo coalescing window).
    await page.waitForTimeout(1200);
    await page.click('#btn-undo');
    await settle(page, 300);
    b = await button();
    check(isAdd(b), 'undoing the switch turns it back to Add', JSON.stringify(b));
    await page.click('#btn-redo');
    await settle(page, 300);
    b = await button();
    check(isCheck(b), 'redoing the switch turns it back to the checkmark', JSON.stringify(b));

    await page.waitForTimeout(1200);
    await pick('bifold');
    b = await button();
    check(isAdd(b), 'switching back to the bifold turns it back to Add', JSON.stringify(b));

    // Add on the bifold: a copy in slot 3; the title in slot 17 is untouched.
    await page.evaluate(() => document.querySelector('#results-container .add-to-list-button').click());
    await settle(page, 300);
    let saved = await saveBooklist(page);
    let entries = workEntries(saved.books);
    check(entries.length === 2 && entries[0].i === 2 && entries[1].i === 16 && entries[1].title === 'Hidden Switch',
      'Add after switching back adds a copy and keeps slot 17', JSON.stringify(entries));

    // On the tri-fold both copies show: the checkmark removes one at a
    // time and stays until the last one goes.
    await page.waitForTimeout(1200);
    await pick('trifold');
    b = await button();
    check(isCheck(b), 'with both copies shown the result is the checkmark', JSON.stringify(b));
    await page.evaluate(() => document.querySelector('#results-container .add-to-list-button').click());
    await settle(page, 300);
    saved = await saveBooklist(page);
    entries = workEntries(saved.books);
    b = await button();
    check(entries.length === 1 && entries[0].i === 16 && isCheck(b),
      'the checkmark removes the first copy and stays while slot 17 holds the work',
      `${JSON.stringify(entries)} ${JSON.stringify(b)}`);

    // Loading a file in the other format re-marks the results too.
    const triState = JSON.parse(JSON.stringify(state));
    triState.ui.format = 'trifold';
    await page.waitForTimeout(1200);
    await pick('bifold');
    b = await button();
    check(isAdd(b), 'back on the bifold the result reads Add', JSON.stringify(b));
    await loadBooklist(page, triState, 'switch-results-trifold.booklist');
    await settle(page, 300);
    b = await button();
    check(isCheck(b), 'loading a tri-fold file turns it into the checkmark', JSON.stringify(b));

    check(!errors.length, 'no page errors (format switch and results)', errors.join('; '));
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `chunk 2.1: ${failures} FAIL` : 'chunk 2.1: all checks pass');
process.exit(failures ? 1 : 0);
