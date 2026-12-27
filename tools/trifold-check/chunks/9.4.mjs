#!/usr/bin/env node
/**
 * Chunk 9.4 acceptance, as changed by CP-G.2: one description per press,
 * sized for the format on screen (decision O25). A gated library whose
 * drafter answers from this script, with a text of the length it was asked
 * for. What the Apps Script itself does is tested outside the repo.
 *
 *   1. what a request holds: on the bifold, character for character what it
 *      held before the tri-fold; on the tri-fold, other word numbers only
 *   2. a switch changes no description, either way, drafts included; nor do
 *      its undo, a saved file or a reload
 *   3. a format switched while a draft is on its way, or during a run
 *   4. failed drafts put back what was there
 *   5. lists a preview saved with both lengths open with the one that shows
 *   6. the Ctrl+Alt+D window shows the format's numbers, and its own win
 */

import { bookEntry, dispatchLibraryConfig, launchBrowser, loadBooklist, reloadDraft, runSections, saveBooklist, serveRepo, settle } from '../lib.mjs';

const J = JSON.stringify;
const LONG = 'The long one: a ferry pilot’s daughter finds a stranger asleep in the wheelhouse, with a map of a town that does not exist.';
const SHORT = 'The short one: a pilot’s daughter finds a stranger in the wheelhouse.';
const BIFOLD = { TARGET_WORDS_MIN: 42, TARGET_WORDS_MAX: 45, DRAFT_COUNT: 3, MAX_RETRIES: 2 };
const TRIFOLD = { ...BIFOLD, TARGET_WORDS_MIN: 40, TARGET_WORDS_MAX: 42 };

/** A list signed in to a gated library. `drafter(body)` answers a request, now or when its promise does. Returns the bodies as sent. */
async function gated(page, state, drafter = sized) {
  const sent = [];
  await page.context().route(/script\.google\.com/, async route => {
    sent.push(route.request().postData());
    await route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: J(await drafter(JSON.parse(sent.at(-1)))) });
  });
  await signIn(page);
  await loadBooklist(page, state);
  return sent;
}
/** As the script does: fewer words asked for, a shorter text. */
const sized = body => ({ description: body.configOverrides.TARGET_WORDS_MAX < 45 ? SHORT : LONG });
const configs = sent => sent.map(body => JSON.parse(body).configOverrides);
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
const saved = async page => (await saveBooklist(page)).books.slice(0, 4).map(b => b.description);
const is = (check, got, want, what) => check(J(got) === J(want), what, `${J(got)}, not ${J(want)}`);

const sections = [
  { name: 'request', async run(page, base, check) {
    const sent = await gated(page, listOf(base, 'bifold'));
    await draft(page, 0);
    const { title, author } = JSON.parse(sent[0]);
    is(check, [title, author], [bookEntry(0).title, bookEntry(0).author], 'a request names the title and author');
    const before = config => J({ title, author, language: 'English', configOverrides: config, idToken: 'test-token' });
    is(check, sent[0], before(BIFOLD), 'on the bifold it is, character for character, what it was before the tri-fold');
    await switchTo(page, 'trifold');
    await draft(page, 0);
    is(check, sent[1], before(TRIFOLD), 'on the tri-fold only the word target differs: 40 to 42');

    // Where the tri-fold is unavailable, a tri-fold file is a bifold.
    const plain = await page.context().newPage();
    await plain.goto(page.url().replace('?trifold=1', ''));
    await plain.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
    await settle(plain, 600);
    await signIn(plain);
    await loadBooklist(plain, listOf(base, 'trifold'));
    await draft(plain, 0);
    is(check, sent[2], before(BIFOLD), 'without the tri-fold, a tri-fold file asks for the bifold length');
    is(check, [(await shown(plain))[0], (await saveBooklist(plain)).ui.format], [LONG, 'trifold'], '...and stays a tri-fold file');
  } },

  { name: 'a switch', async run(page, base, check) {
    const sent = await gated(page, listOf(base, 'bifold'));
    await draft(page, 0);
    await switchTo(page, 'trifold');
    await draft(page, 1);
    const all = [LONG, SHORT, 'Typed text 2.', 'Typed text 3.'];
    is(check, [await shown(page), await saved(page)], [all, all], 'drafted on the bifold and shown on the tri-fold: still the long one; drafted there: the short one');
    await page.waitForTimeout(1100); // past the undo grouping
    await switchTo(page, 'bifold');
    is(check, [await shown(page), await saved(page)], [all, all], 'back on the bifold: the short one stays short');
    await page.click('#btn-undo');
    await page.waitForFunction(() => document.querySelector('#preview-area').dataset.format === 'trifold');
    is(check, await shown(page), all, '...after undoing the switch too');
    await page.click('#btn-redo');
    await page.waitForFunction(() => document.querySelector('#preview-area').dataset.format === 'bifold');
    is(check, await shown(page), all, '...and redoing it');
    const file = await saveBooklist(page);
    is(check, file.books.some(b => 'drafts' in b), false, 'a saved title carries its description and no second one');
    await reloadDraft(page);
    is(check, await saved(page), all, 'a reload brings the same back');
    is(check, configs(sent), [BIFOLD, TRIFOLD], 'and no switch asked for a draft');
  } },

  { name: 'switch meanwhile', async run(page, base, check) {
    for (const [from, to, text] of [['bifold', 'trifold', LONG], ['trifold', 'bifold', SHORT]]) {
      let answer;
      const held = new Promise(ok => { answer = ok; });
      await page.context().unroute(/script\.google\.com/);
      const sent = await gated(page, listOf(base, from), async body => { await held; return sized(body); });
      await press(page, 0);
      await switchTo(page, to);
      answer();
      await page.waitForFunction(() => !document.querySelector('#inside-left-panel .description-field').innerText.includes('Drafting'));
      is(check, [sent.length, await shown(page)], [1, [text, 'Typed text 1.', 'Typed text 2.', 'Typed text 3.']], `pressed on the ${from}, answered on the ${to}: the ${from}’s length, asked for once`);
    }
  } },

  { name: 'a run across a switch', async run(page, base, check) {
    const waiting = [];
    const sent = await gated(page, { ...base, books: [], ui: { ...base.ui, format: 'bifold' } }, async body => { await new Promise(ok => { waiting.push(ok); }); return sized(body); });
    const asked = async n => { for (let i = 0; i < 300 && sent.length < n; i++) await page.waitForTimeout(10); };
    await page.evaluate(() => document.querySelector('#quickAddBtn').click());
    await page.fill('#quick-add-multi-text', [1, 2, 3, 4, 5].map(i => `Title ${i}\tWriter, Ann\tFIC`).join('\n'));
    await page.check('#quick-add-draft');
    await page.click('#quick-add-submit-btn');
    await asked(3);
    await switchTo(page, 'trifold');
    waiting.splice(0).forEach(ok => ok());
    await asked(5);
    waiting.splice(0).forEach(ok => ok());
    await page.waitForFunction(() => document.querySelector('#draft-run').hidden);
    is(check, configs(sent), [BIFOLD, BIFOLD, BIFOLD, TRIFOLD, TRIFOLD], 'five titles, switched after three were asked for: the last two ask for the tri-fold’s length');
    is(check, (await saveBooklist(page)).books.slice(0, 5).map(b => b.description), [LONG, LONG, LONG, SHORT, SHORT], '...and each keeps what it was asked in');
  } },

  { name: 'failed drafts', async run(page, base, check) {
    let reply;
    await gated(page, listOf(base, 'bifold'), body => reply || sized(body));
    await draft(page, 0);
    await switchTo(page, 'trifold');
    const all = [LONG, 'Typed text 1.', 'Typed text 2.', 'Typed text 3.'];
    for (const [answer, how] of [[{ error: 'Limit reached.', errorCode: 'limit' }, 'refused'], [{ error: 'No answer' }, 'that fails']]) {
      reply = answer;
      await draft(page, 0);
      await draft(page, 1);
      is(check, await shown(page), all, `a draft ${how} puts back what was there, the bifold’s draft included`);
    }
    reply = { description: LONG, shortDescription: SHORT };
    await draft(page, 1);
    is(check, (await shown(page))[1], LONG, 'a script that answers with two descriptions: the first is used');
  } },

  { name: 'old pairs', async run(page, base, check) {
    // Only previews ever saved these: a tri-fold file held the short one.
    for (const [format, text] of [['trifold', SHORT], ['bifold', LONG]]) {
      const old = listOf(base, format);
      [{ long: LONG, short: SHORT }, null, { long: 5 }, 'x'].forEach((drafts, i) => { old.books[i].drafts = drafts; });
      old.books[0].description = text;
      const all = [text, 'Typed text 1.', 'Typed text 2.', 'Typed text 3.'];
      await loadBooklist(page, old);
      is(check, await shown(page), all, `a ${format} list saved with both lengths opens with the one it showed`);
      await switchTo(page, format === 'trifold' ? 'bifold' : 'trifold');
      const file = await saveBooklist(page);
      is(check, [await shown(page), file.books.some(b => 'drafts' in b)], [all, false], '...keeps it through a switch, and is saved without the pair');
    }
  } },

  { name: 'settings window', async run(page, base, check) {
    const sent = await gated(page, listOf(base, 'trifold'));
    const open = () => page.evaluate(() => {
      document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'd', code: 'KeyD', ctrlKey: true, altKey: true, bubbles: true }));
      return [...document.querySelectorAll('#drafter-settings-modal input[type="number"]')].map(i => Number(i.value));
    });
    const apply = numbers => page.evaluate(numbers => {
      const box = document.querySelector('#drafter-settings-modal');
      const inputs = box.querySelectorAll('input[type="number"]');
      numbers.forEach((n, i) => { inputs[i].value = n; });
      [...box.querySelectorAll('button')].find(b => b.textContent === 'Apply').click();
    }, numbers);
    is(check, await open(), [40, 42, 3, 2], 'on the tri-fold the Ctrl+Alt+D window opens with 40 and 42');
    await apply([]);
    await draft(page, 0);
    await open();
    await apply([42, 45]);
    await draft(page, 0);
    await open();
    await apply([30, 33]);
    await draft(page, 0);
    await switchTo(page, 'bifold');
    await draft(page, 0);
    is(check, configs(sent), [TRIFOLD, BIFOLD, ...[1, 2].map(() => ({ ...BIFOLD, TARGET_WORDS_MIN: 30, TARGET_WORDS_MAX: 33 }))],
      'left alone it changes nothing; numbers typed there win, the bifold’s own included, in both formats');
    await open();
    await page.evaluate(() => [...document.querySelectorAll('#drafter-settings-modal button')].find(b => b.textContent === 'Reset to Defaults').click());
    is(check, await open(), [42, 45, 3, 2], 'reset, on the bifold: 42 and 45');
    await apply([44]);
    await switchTo(page, 'trifold');
    await draft(page, 0);
    is(check, configs(sent).at(-1), { ...BIFOLD, TARGET_WORDS_MIN: 44 }, 'only Min changed there, to 44: the tri-fold asks for 44 to 45, not 44 to 42');
  } },
];

const { server, origin } = await serveRepo(8805);
const browser = await launchBrowser();
const failures = await runSections(browser, origin, sections);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
