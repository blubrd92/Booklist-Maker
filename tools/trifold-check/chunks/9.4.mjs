#!/usr/bin/env node
/**
 * Chunk 9.4 acceptance: drafts in two lengths (PLAN.md 9.4; decision A47).
 * A gated library whose drafter answers from this script, in both shapes the
 * Apps Script has: with a short description, and without (the older script).
 * What the script itself does is tested outside the repo.
 *
 *   1. what a request holds, with and without the tri-fold
 *   2. both lengths kept, shown per format, swapped both ways and by undo;
 *      text that is not exactly the draft never changes
 *   3. a saved file and the browser's draft keep both; so does a tri-fold
 *      file opened and saved where the tri-fold is unavailable
 *      (by-hand text and the hidden slots 16 to 20 included)
 *   4. a format switched while a draft is on its way, or not switched
 *   5. the older script, and answers that are not a pair
 */

import { bookEntry, dispatchLibraryConfig, launchBrowser, loadBooklist, reloadDraft, runSections, saveBooklist, serveRepo, settle } from '../lib.mjs';

const J = JSON.stringify;
const LONG = 'The long one: a ferry pilot’s daughter finds a stranger asleep in the wheelhouse, with a map of a town that does not exist.';
const SHORT = 'The short one: a pilot’s daughter finds a stranger in the wheelhouse.';
const PAIR = { long: LONG, short: SHORT };

/** A list signed in to a gated library. `drafter(body)` answers a request, now or when its promise does. */
async function gated(page, state, drafter) {
  const requests = [];
  await page.context().route(/script\.google\.com/, async route => {
    const body = JSON.parse(route.request().postData());
    requests.push(body);
    await route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: J(await drafter(body)) });
  });
  await signIn(page);
  await loadBooklist(page, state);
  return requests;
}
async function signIn(page) {
  await page.evaluate(() => {
    window.LIBRARY_REQUIRES_AUTH = true;
    window.firebaseAuth = { currentUser: { getIdToken: async () => 'test-token' } };
  });
  await dispatchLibraryConfig(page, { displayName: 'Test Library' });
}
const listOf = (base, format, n = 4) => ({
  ...base,
  books: base.books.map((b, i) => (i < n ? { ...bookEntry(i), description: `Typed text ${i}.` } : b)),
  ui: { ...base.ui, format },
});
const shown = page => page.evaluate(() => ['inside-left-panel', 'inside-middle-panel']
  .flatMap(id => [...document.querySelectorAll(`#${id} .list-item .description-field`)]).slice(0, 4).map(f => f.innerText));
const press = (page, i) => page.evaluate(i => document.querySelectorAll('#inside-left-panel .magic-button')[i].click(), i);
const draft = async (page, i) => {
  await press(page, i);
  await page.waitForFunction(i => !document.querySelectorAll('#inside-left-panel .description-field')[i].innerText.includes('Drafting'), i);
};
const switchTo = async (page, format) => {
  // A real press: the undo step is taken from the pointer, before the change.
  await page.click(`label:has(> input[name="booklist-format"][value="${format}"])`);
  await page.waitForFunction(f => document.querySelector('#preview-area').dataset.format === f, format);
};
const type = (page, i, text) => page.evaluate(([i, text]) => {
  const field = document.querySelectorAll('#inside-left-panel .description-field')[i];
  field.focus();
  field.innerText = text;
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  field.blur();
}, [i, text]);
const both = () => ({ description: LONG, shortDescription: SHORT });
const is = (check, got, want, what) => check(J(got) === J(want), what, `${J(got)}, not ${J(want)}`);

const sections = [
  { name: 'request and swap', async run(page, base, check) {
    const requests = await gated(page, listOf(base, 'bifold'), both);
    for (const i of [0, 1, 2]) await draft(page, i);
    const { configOverrides, ...rest } = requests[0];
    is(check, Object.keys(rest).sort(), ['author', 'idToken', 'language', 'title'], 'a request holds the title, author, language and token as before');
    is(check, configOverrides, { TARGET_WORDS_MIN: 42, TARGET_WORDS_MAX: 45, DRAFT_COUNT: 3, MAX_RETRIES: 2, SHORT_TARGET_WORDS_MIN: 38, SHORT_TARGET_WORDS_MAX: 42 },
      '...and the tuning numbers as before, plus the short word target (38 to 42)');
    is(check, await shown(page), [LONG, LONG, LONG, 'Typed text 3.'], 'the bifold shows the long description');

    await type(page, 1, `${LONG} Edited.`);
    await type(page, 2, 'Pasted from the catalog.');
    const kept = [`${LONG} Edited.`, 'Pasted from the catalog.', 'Typed text 3.'];
    await page.waitForTimeout(1100); // past the undo grouping
    await switchTo(page, 'trifold');
    is(check, await shown(page), [SHORT, ...kept], 'the tri-fold shows the short one; edited, pasted and typed text does not change');
    await page.evaluate(() => document.querySelector('#btn-undo').click());
    await page.waitForFunction(() => document.querySelector('#preview-area').dataset.format === 'bifold');
    is(check, await shown(page), [LONG, ...kept], 'undoing the switch brings the long one back');
    await page.evaluate(() => document.querySelector('#btn-redo').click());
    await page.waitForFunction(() => document.querySelector('#preview-area').dataset.format === 'trifold');
    is(check, await shown(page), [SHORT, ...kept], '...and redo the short one');
    await type(page, 0, `${SHORT} More.`);
    await switchTo(page, 'bifold');
    is(check, await shown(page), [`${SHORT} More.`, ...kept], 'the short one, edited, stays on the bifold');
    check(requests.length === 3, 'no switch asked for a draft', `${requests.length} requests`);
  } },

  { name: 'saving', async run(page, base, check) {
    await gated(page, listOf(base, 'trifold'), both);
    await draft(page, 0);
    is(check, await shown(page), [SHORT, 'Typed text 1.', 'Typed text 2.', 'Typed text 3.'], 'drafted on the tri-fold: the short one shows');
    const file = await saveBooklist(page);
    is(check, [file.books[0].description, file.books[0].drafts, file.books[1].drafts], [SHORT, PAIR, null], 'the file holds what shows, and both lengths');
    await loadBooklist(page, listOf(base, 'bifold'));
    await loadBooklist(page, file);
    await switchTo(page, 'bifold');
    is(check, (await shown(page))[0], LONG, '...and opened again still has the long one');
    await switchTo(page, 'trifold');
    await reloadDraft(page, { format: 'trifold' });
    is(check, (await shown(page))[0], SHORT, 'a reload restores the short one');
    await switchTo(page, 'bifold');
    is(check, (await shown(page))[0], LONG, '...and the long one with it');

    // The long one put back by hand on the tri-fold is the user's choice.
    const byHand = { ...file, books: file.books.map((b, i) => (i ? b : { ...b, description: LONG })) };
    await loadBooklist(page, byHand);
    is(check, (await shown(page))[0], LONG, 'a file whose tri-fold title holds the long one keeps it');
    const broken = [{ long: 5, short: SHORT }, 'x', { long: SHORT, short: LONG }, { long: LONG }];
    await loadBooklist(page, { ...file, books: file.books.map((b, i) => (i < 4 ? { ...b, description: SHORT, drafts: broken[i] } : b)) });
    is(check, (await saveBooklist(page)).books.slice(0, 4).map(b => b.drafts), [null, null, null, null], 'malformed pairs in a file are dropped');

    // Where the tri-fold is unavailable: the bifold and its length.
    const plain = await page.context().newPage();
    await plain.goto(page.url().replace('?trifold=1', ''));
    await plain.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
    await settle(plain, 600);
    await loadBooklist(plain, file);
    is(check, (await shown(plain))[0], LONG, 'without the tri-fold a tri-fold file shows the long one');
    const again = await saveBooklist(plain);
    is(check, [again.ui.format, again.books], ['trifold', file.books], '...and is saved with every title as it came');
    // Swapped back on saving: only what was swapped on opening.
    await loadBooklist(plain, byHand);
    is(check, [(await shown(plain))[0], (await saveBooklist(plain)).books[0].description], [LONG, LONG], '...the long one put there by hand included');
    const moved = { ...file, books: [file.books[0], byHand.books[0], ...file.books.slice(2)].map((b, i) => ({ ...b, key: `moved-${i}` })) };
    await loadBooklist(plain, moved);
    await plain.evaluate(() => document.querySelectorAll('#inside-left-panel .drag-handle')[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    await settle(plain, 500);
    const pairs = async () => (await saveBooklist(plain)).books.slice(0, 2).map(b => [b.key, b.description]);
    is(check, await pairs(), [['moved-1', LONG], ['moved-0', SHORT]], '...and each with its own title after a move');
    await plain.click('#btn-undo');
    await settle(plain, 300);
    is(check, await pairs(), [['moved-0', SHORT], ['moved-1', LONG]], '...after undoing it');
    await plain.click('#btn-redo');
    await settle(plain, 300);
    is(check, await pairs(), [['moved-1', LONG], ['moved-0', SHORT]], '...and after redo');
    await reloadDraft(plain);
    is(check, await pairs(), [['moved-1', LONG], ['moved-0', SHORT]], '...and after a reload');
    const asked = [];
    await plain.context().unroute(/script\.google\.com/);
    await plain.context().route(/script\.google\.com/, route => {
      asked.push(JSON.parse(route.request().postData()).configOverrides);
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: J({ description: LONG }) });
    });
    await signIn(plain);
    await loadBooklist(plain, listOf(base, 'bifold'));
    await draft(plain, 0);
    is(check, asked, [{ TARGET_WORDS_MIN: 42, TARGET_WORDS_MAX: 45, DRAFT_COUNT: 3, MAX_RETRIES: 2 }], '...and a draft there is asked for exactly as before');
  } },

  { name: 'switch meanwhile', async run(page, base, check) {
    let answer;
    let next = new Promise(ok => { answer = ok; });
    await gated(page, listOf(base, 'bifold'), () => next);
    await press(page, 0);
    await switchTo(page, 'trifold');
    answer(both());
    await page.waitForFunction(s => document.querySelector('#inside-left-panel .description-field').innerText === s, SHORT, { timeout: 5000 }).catch(() => {});
    is(check, (await shown(page))[0], SHORT, 'switched to the tri-fold while drafting: the short one lands');
    // The same title drafted again, and this time it fails.
    next = new Promise(ok => { answer = ok; });
    await press(page, 0);
    await switchTo(page, 'bifold');
    answer({ error: 'Limit reached.', errorCode: 'limit' });
    await page.waitForFunction(() => !document.querySelector('#inside-left-panel .description-field').innerText.includes('Drafting'));
    is(check, (await shown(page))[0], LONG, 'a second draft refused after a switch: the earlier one comes back in the format\'s length');
  } },

  { name: 'hidden slots', async run(page, base, check) {
    // Slot 17: on the tri-fold's back, hidden on the bifold.
    const state = listOf(base, 'trifold', 18);
    Object.assign(state.books[16], { description: SHORT, drafts: PAIR });
    state.ui.showQr = state.ui.showBranding = false;
    await loadBooklist(page, state);
    const slots = async () => (await saveBooklist(page)).books.slice(15, 18).map(b => b.description);
    is(check, await slots(), ['Typed text 15.', SHORT, 'Typed text 17.'], 'a drafted title in slot 17 of a tri-fold');
    await switchTo(page, 'bifold');
    is(check, await slots(), ['Typed text 15.', LONG, 'Typed text 17.'], '...is saved with the long one on the bifold, which hides it');
    await switchTo(page, 'trifold');
    is(check, await slots(), ['Typed text 15.', SHORT, 'Typed text 17.'], '...and with the short one again on the tri-fold');
    const back = await page.evaluate(() => [...document.querySelectorAll('#back-cover-panel .description-field')].map(f => f.innerText));
    check(back.includes(SHORT), '...where it shows', J(back));
  } },

  { name: 'refused, no switch', async run(page, base, check) {
    const state = listOf(base, 'trifold');
    Object.assign(state.books[0], { description: LONG, drafts: PAIR });
    await gated(page, state, () => ({ error: 'Limit reached.', errorCode: 'limit' }));
    await draft(page, 0);
    is(check, (await shown(page))[0], LONG, 'refused without a switch: the long one put on the tri-fold by hand comes back');
  } },

  { name: 'older script', async run(page, base, check) {
    const answers = [both(), { description: LONG }, { description: LONG, shortDescription: LONG }, { description: LONG, shortDescription: 7 }];
    await gated(page, listOf(base, 'trifold'), () => answers.shift());
    await draft(page, 0);
    await draft(page, 0);
    is(check, (await shown(page))[0], LONG, 'an answer without a short one: the description shows on the tri-fold, as today');
    await draft(page, 1);
    await draft(page, 2);
    is(check, (await shown(page)).slice(0, 3), [LONG, LONG, LONG], '...as when one text serves both, or the short one is malformed');
    is(check, (await saveBooklist(page)).books.slice(0, 3).map(b => b.drafts), [null, null, null], '...and nothing is kept to swap, the earlier pair included');
    await switchTo(page, 'bifold');
    is(check, (await shown(page)).slice(0, 3), [LONG, LONG, LONG], '...so a switch changes nothing');
  } },
];

const { server, origin } = await serveRepo(8805);
const browser = await launchBrowser();
const failures = await runSections(browser, origin, sections);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
