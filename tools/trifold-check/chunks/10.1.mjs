#!/usr/bin/env node
/**
 * Chunk 10.1 acceptance: Quick Add drafts every title it adds (PLAN.md 10.1;
 * decisions A48, A49, A54). A gated library whose drafter answers when this
 * script says so.
 *
 *   1. the box: where it shows, off at every opening, what it says it costs
 *   2. a whole tri-fold run: 3 at a time, in order, each request the Magic
 *      button's own; the line moves nothing; a PDF and the tour wait
 *   3. Stop; the daily limit half way; titles that fail
 *   4. typing, deleting, moving, undo and redo, Load and a reload meanwhile
 *   5. the line at four window widths, clear of what floats beside it
 */

import { bookEntry, dispatchLibraryConfig, launchBrowser, loadBooklist, reloadDraft, runSections, saveBooklist, serveRepo, settle } from '../lib.mjs';

const J = JSON.stringify;
const PROMPT = '[Enter a brief description here...]';
const is = (check, got, want, what) => check(J(got) === J(want), what, `${J(got)}, not ${J(want)}`);
const name = i => `Title ${i} of Many`;
const rows = (n, from = 1) => Array.from({ length: n }, (_, i) => `Title ${i + from} of many\tWriter, Ann${i + from}\tFIC WRI`).join('\n');
const LONG = title => `The long one about ${title}: a pilot finds a stranger asleep in the wheelhouse, with a map of a town.`;
const SHORT = title => `The short one about ${title}.`;

/** Signed in to a gated library; `drafter` holds every request until it is answered. */
async function gated(page, config = {}) {
  const asked = [];
  const open = new Map();
  let most = 0;
  await page.context().route(/script\.google\.com/, async route => {
    const body = JSON.parse(route.request().postData());
    asked.push(body);
    const reply = await new Promise(ok => { open.set(body.title, ok); most = Math.max(most, open.size); });
    open.delete(body.title);
    await route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: J(reply) }).catch(() => {});
  });
  await signIn(page, config);
  const until = async (what, want) => {
    for (let i = 0; i < 200 && !want(); i++) await page.waitForTimeout(10);
    if (!want()) throw new Error(`waiting for ${what}: asked ${asked.map(b => b.title).join(', ')}`);
  };
  const drafter = {
    asked,
    most: () => most,
    waitFor: n => until(`request ${n}`, () => asked.length >= n),
    /** Unless told otherwise, in the length asked for (9.4.mjs has more on that). */
    async answer(i, reply = null) {
      await until(`a request for title ${i}`, () => open.has(name(i)));
      const wide = asked.findLast(b => b.title === name(i)).configOverrides.TARGET_WORDS_MAX === 45;
      open.get(name(i))(reply || { description: (wide ? LONG : SHORT)(name(i)) });
      await page.waitForTimeout(60);
    },
  };
  return drafter;
}
async function signIn(page, config = {}, isGated = true) {
  await page.evaluate(gated => {
    window.LIBRARY_REQUIRES_AUTH = gated;
    window.firebaseAuth = { currentUser: { getIdToken: async () => 'test-token' } };
  }, isGated);
  await dispatchLibraryConfig(page, { displayName: 'Test Library', ...config });
}
/** An empty list with room for every slot of the format. */
const empty = (page, base, format = 'trifold') =>
  loadBooklist(page, { ...base, books: [], ui: { ...base.ui, format, showQr: false, showBranding: false } });
const openWindow = async page => {
  await page.evaluate(() => document.querySelector('#quickAddBtn').click());
  await page.waitForTimeout(30);
};
/** Paste rows into Quick Add, tick the box, press Add. */
async function add(page, text, { tick = true } = {}) {
  await openWindow(page);
  await page.fill('#quick-add-multi-text', text);
  if (tick) await page.check('#quick-add-draft');
  await page.click('#quick-add-submit-btn');
  await page.waitForTimeout(60);
}
/** Every title's description in list order, as D(rafting), P(rompt), L(ong), S(hort), U(navailable) or its text. */
const list = async page => (await saveBooklist(page)).books.filter(b => !b.isBlank).map(b => (
  b.description.startsWith('Drafting') ? 'D' : b.description === PROMPT ? 'P' : b.description === LONG(b.title) ? 'L'
    : b.description === SHORT(b.title) ? 'S' : b.description === '[Description unavailable]' ? 'U' : b.description)).join('');
const line = page => page.evaluate(() => {
  const box = document.querySelector('#draft-run');
  return box.hidden ? '' : `${document.querySelector('#draft-run-text').textContent}${document.querySelector('#draft-run-stop').hidden ? '' : ' [Stop]'}`;
});
const notice = page => page.evaluate(() => document.querySelector('#notification-area').textContent);
const field = (page, title) => page.locator(`.list-item:has(.title-field:text-is("${title}")) .description-field`);
const undo = async (page, id = '#btn-undo') => { await page.click(id); await settle(page, 300); };

const sections = [
  { name: 'the box', async run(page, base, check) {
    const box = () => page.evaluate(() => [document.querySelector('#quick-add-draft-row').hidden || !document.querySelector('#quick-add-draft').offsetHeight,
      document.querySelector('#quick-add-draft').checked]);
    const where = async (config, isGated) => { await signIn(page, config, isGated); await openWindow(page); return (await box())[0]; };
    await openWindow(page);
    is(check, await box(), [true, false], 'the public tool shows no drafting box');
    is(check, await page.evaluate(() => [...document.querySelectorAll('#draft-run, #quick-add-draft-row')].map(el => el.getClientRects().length)), [0, 0], '...nor anything else of it');
    is(check, [await where({}, false), await where({ requireSourceText: true }, true), await where({ disableAutodrafter: true }, true)], [true, true, true],
      'nor does a public library, one that wants source text, or one without the drafter');
    is(check, await where({}, true), false, 'a gated library shows it');
    await empty(page, base);
    const cost = () => page.evaluate(() => (document.querySelector('#quick-add-draft-cost').hidden ? '' : document.querySelector('#quick-add-draft-cost').textContent));
    is(check, [(await box())[1], await cost()], [false, ''], '...off, with nothing said');
    await page.check('#quick-add-draft');
    is(check, await cost(), 'Uses one of your drafts for today per title. The usual limit is 100 a day.', 'ticked with no rows, it says what a title costs');
    await page.fill('#quick-add-multi-text', `Title\tAuthor\tCall Number\n${rows(18)}\nNo author`);
    is(check, await cost(), 'Uses 18 of your drafts for today. The usual limit is 100 a day.', '...with 18 good rows, 18');
    await page.fill('#quick-add-multi-text', rows(25));
    is(check, await cost(), 'Uses 20 of your drafts for today. The usual limit is 100 a day.', '...with more rows than slots, the 20 that fit');
    await page.click('#quick-add-cancel-btn');
    await signIn(page, { drafterDailyLimitPerPerson: 40 });
    await openWindow(page);
    is(check, (await box())[1], false, 'off again at the next opening');
    await page.check('#quick-add-draft');
    check((await cost()).endsWith('usual limit is 40 a day.'), 'a library’s own daily number is the one shown', await cost());
    await page.fill('#quick-add-multi-text', rows(1));
    await page.uncheck('#quick-add-draft');
    let asked = 0;
    await page.context().route(/script\.google\.com/, route => { asked++; return route.abort(); });
    await page.evaluate(() => window.localStorage.setItem('booklister.autoDraftDescriptions', 'true'));
    await page.click('#quick-add-submit-btn');
    await settle(page, 300);
    is(check, [await notice(page), asked, await list(page), await line(page)], ['Added 1 title.', 0, 'P', ''], 'unticked, Add drafts nothing, whatever the Search tab’s setting');
  } },

  { name: 'a whole run', async run(page, base, check) {
    const drafter = await gated(page);
    await empty(page, base);
    const sheet = () => page.evaluate(() => { const r = document.querySelector('#print-page-1').getBoundingClientRect(); return [r.x, r.y, r.width, r.height, document.querySelector('.main-content').scrollHeight]; });
    const before = await sheet();
    await add(page, rows(18));
    await drafter.waitFor(3);
    is(check, [await notice(page), await list(page), await line(page)], ['Added 18 titles. Drafting their descriptions.', 'D'.repeat(18), 'Drafting 1 of 18 [Stop]'], 'every title shows "Drafting...", and the line says 1 of 18');
    is(check, await page.evaluate(() => [document.querySelector('#quick-add-modal').style.display, document.activeElement.id]), ['none', 'draft-run'], 'the window closes and focus goes to the line');
    await page.keyboard.press('Tab');
    is(check, await page.evaluate(() => document.activeElement.id), 'draft-run-stop', '...with Stop the next Tab away');
    is(check, await sheet(), before, 'the sheet has not moved or grown');
    is(check, await page.evaluate(() => [...document.querySelectorAll('.magic-button')].filter(b => b.disabled).length), 18, 'every wand is off while its title waits');

    await page.evaluate(() => document.querySelector('#export-pdf-button').click());
    const pdf = [await notice(page), await page.evaluate(() => !!document.querySelector('.print-mode'))];
    is(check, pdf, ['Descriptions are still being drafted. Generate the PDF when they finish, or press Stop.', false], 'Generate PDF waits, and says why');
    is(check, await page.evaluate(() => BooklistApp.enterTourMode()), false, 'so does the tour');

    for (let i = 1; i <= 3; i++) await drafter.answer(i);
    is(check, [await line(page), await list(page)], ['Drafting 4 of 18 [Stop]', 'SSS' + 'D'.repeat(15)], 'three in: 4 of 18, in the tri-fold’s short length');
    is(check, await page.evaluate(() => [...document.querySelectorAll('.magic-button')].filter(b => b.disabled).length), 15, '...and their wands work again');
    for (let i = 4; i <= 9; i++) await drafter.answer(i);
    is(check, await page.evaluate(() => document.querySelector('#draft-run-status').textContent), 'Drafting 10 of 18', 'a screen reader hears one line, half way');
    for (let i = 10; i <= 18; i++) await drafter.answer(i);
    is(check, await page.evaluate(() => document.querySelector('#draft-run-status').textContent), 'Drafting 10 of 18', '...and no other');
    is(check, [await notice(page), await line(page), await list(page)], ['Drafted 18 descriptions. Read them before you print.', '', 'S'.repeat(18)], 'all in: the line goes and the result is said');
    is(check, [drafter.most(), drafter.asked.map(b => b.title)], [3, Array.from({ length: 18 }, (_, i) => name(i + 1))], 'never more than 3 at a time, in list order');
    check(await page.evaluate(() => document.activeElement !== document.body), 'focus was on Stop, and is not lost', 'it is on the body');
    await page.click('label:has(> input[name="booklist-format"][value="bifold"])');
    await settle(page, 300);
    is(check, await list(page), 'S'.repeat(18), 'the switch to the bifold changes none of them');
    await page.click('label:has(> input[name="booklist-format"][value="trifold"])');
    await settle(page, 300);
    await page.evaluate(() => document.querySelector('#inside-left-panel .magic-button').click());
    await drafter.waitFor(19);
    const [byRun, byHand] = [drafter.asked[0], drafter.asked[18]];
    is(check, byRun, byHand, 'a run asks exactly as the Magic button does');
    await drafter.answer(1);
    check(byRun.author === 'Ann1 Writer', '...the author without "By" and the call number', byRun.author);
  } },

  { name: 'stop, limit, failure', async run(page, base, check) {
    const drafter = await gated(page);
    await empty(page, base, 'bifold');
    await add(page, rows(8));
    await drafter.answer(1);
    await drafter.answer(2);
    await drafter.waitFor(5);
    await page.click('#draft-run-stop');
    is(check, [await list(page), await line(page)], ['LLDDDPPP', 'Finishing the last 3'], 'Stop: titles not asked for get their prompt back at once');
    is(check, await page.evaluate(() => [...document.querySelectorAll('.magic-button')].filter(b => b.disabled).length), 3, '...and their wands');
    is(check, await page.evaluate(() => [document.activeElement.id, document.querySelector('#draft-run-status').textContent]), ['draft-run', 'Stopped. Finishing the last 3.'], '...a screen reader hears it, and focus stays by');
    const prompt = await field(page, name(7)).evaluate(el => { const grey = el.style.color; el.focus(); const text = el.innerText; el.blur(); return [grey !== '', text.trim(), el.innerText]; });
    is(check, prompt, [true, '', PROMPT], '...a grey prompt that clears when clicked, as ever');
    for (let i = 3; i <= 5; i++) await drafter.answer(i);
    is(check, [await notice(page), await list(page), await line(page), drafter.asked.length], ['Stopped. Drafted 5 of 8 descriptions. Read them before you print.', 'LLLLLPPP', '', 5], '...the three on their way still land, and no other is asked for');

    await empty(page, base, 'bifold');
    await add(page, rows(9));
    for (let i = 1; i <= 2; i++) await drafter.answer(i);
    const limit = { error: 'You have used all your drafts for today.', errorCode: 'limit' };
    await drafter.answer(4, limit);
    is(check, [await list(page), await line(page)], ['LLDPDPPPP', 'Finishing the last 2'], 'the daily limit: nothing more is asked for');
    await drafter.answer(3);
    await drafter.answer(5, limit);
    is(check, [await notice(page), await list(page), await line(page), drafter.asked.length], ['You have used all your drafts for today. Drafted 3 of 9 descriptions. Read them before you print.', 'LLLPPPPPP', '', 10], '...the rest keep their prompts, and one message says so');

    await empty(page, base, 'bifold');
    await add(page, rows(4));
    await drafter.answer(1, { error: 'No answer' });
    await drafter.answer(2);
    await drafter.answer(3);
    await drafter.answer(4);
    is(check, [await notice(page), await list(page)], ['Drafted 3 of 4 descriptions. 1 could not be drafted. Read them before you print.', 'ULLL'], 'one that fails does not stop the rest');

    for (const errorCode of ['signin', 'not-allowed', 'busy']) {
      const n = drafter.asked.length;
      await empty(page, base, 'bifold');
      await add(page, rows(5));
      await drafter.answer(1, { error: `Refused: ${errorCode}.`, errorCode });
      await drafter.answer(2);
      await drafter.answer(3);
      is(check, [await notice(page), await list(page), drafter.asked.length - n], [`Refused: ${errorCode}. Drafted 2 of 5 descriptions. Read them before you print.`, 'PLLPP', 3], `"${errorCode}" stops the rest too`);
    }

    // The other way round: Add while a PDF is being made, its libraries held back.
    await empty(page, base, 'bifold');
    const n = drafter.asked.length;
    let release;
    const held = new Promise(ok => { release = ok; });
    await page.context().route(/jspdf|html2canvas/, async route => { await held; await route.fallback(); });
    await page.evaluate(() => document.querySelector('#export-pdf-button').click());
    await add(page, rows(4));
    release();
    await page.waitForFunction(() => document.querySelector('#notification-area').textContent.startsWith('Descriptions are still'), null, { timeout: 15000 }).catch(() => {});
    is(check, [await notice(page), await page.evaluate(() => !!document.querySelector('.print-mode'))], ['Descriptions are still being drafted. Generate the PDF when they finish, or press Stop.', false], 'a run started while the PDF tools load holds the PDF back');
    await page.click('#draft-run-stop');
    for (const i of [1, 2, 3]) await drafter.answer(i);
    await openWindow(page);
    await page.fill('#quick-add-multi-text', rows(2, 5));
    await page.check('#quick-add-draft');
    await page.evaluate(() => {
      document.querySelector('#export-pdf-button').click();
      return new Promise(ok => {
        const wait = () => (document.querySelector('#load-list-button').disabled ? ok() : setTimeout(wait, 5));
        wait();
      }).then(() => document.querySelector('#quick-add-submit-btn').click());
    });
    is(check, [await notice(page), await line(page), drafter.asked.length - n], ['Added 2 titles. No descriptions drafted, because a PDF is being generated.', '', 3], 'titles added while a PDF is made are not drafted, and it says so');
    await page.waitForFunction(() => !document.querySelector('#load-list-button').disabled, null, { timeout: 60000 });

    await empty(page, base, 'bifold');
    await add(page, `${rows(17)}\nNo author`);
    const kept = await page.evaluate(() => [document.querySelector('#quick-add-modal').style.display, document.querySelector('#quick-add-multi-text').value.split('\n').length, document.querySelector('#quick-add-draft').checked]);
    is(check, kept, ['flex', 3, true], 'more rows than slots: the window stays with the ones left');
    check((await notice(page)).startsWith('Added 15 titles. Drafting their descriptions. 2 didn’t fit'), '...and says the rest are being drafted', await notice(page));
    await page.click('#quick-add-cancel-btn');
    await openWindow(page);
    is(check, await page.evaluate(() => [document.querySelector('#quick-add-draft').checked, document.querySelector('#quick-add-multi-text').value !== '']), [false, true], '...reopened with them, the box is off');
    await page.click('#quick-add-cancel-btn');
    await page.click('#draft-run-stop');
  } },

  { name: 'meanwhile', async run(page, base, check) {
    const drafter = await gated(page);
    await empty(page, base);
    await add(page, rows(8));
    await drafter.waitFor(3);
    const type = (title, text) => field(page, title).evaluate((el, text) => {
      el.focus(); el.innerText = text; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.blur();
    }, text);
    const remove = title => page.evaluate(title => [...document.querySelectorAll('.list-item')].find(el => el.querySelector('.title-field').innerText === title).querySelector('.delete-button').click(), title);
    await type(name(2), 'Mine, asked for.');
    const wand = title => page.evaluate(title => ![...document.querySelectorAll('.list-item')].find(el => el.querySelector('.title-field').innerText === title).querySelector('.magic-button').disabled, title);
    await type(name(6), 'Mine, waiting.');
    is(check, [await wand(name(5)), await wand(name(6))], [false, true], 'typing over a waiting title gives it its wand back');
    await remove(name(3));
    await page.waitForTimeout(1100); // past the undo grouping
    await remove(name(7));
    is(check, await line(page), 'Drafting 1 of 4 [Stop]', 'two typed over and two deleted: four left to draft');
    await page.evaluate(() => document.querySelectorAll('#inside-left-panel .drag-handle')[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    await settle(page, 300);
    for (const i of [1, 2, 3]) await drafter.answer(i);
    is(check, await list(page), 'Mine, asked for.SDDMine, waiting.D', 'a moved title gets its draft; typed text stays');
    await undo(page); // the move
    is(check, await list(page), 'SMine, asked for.DDMine, waiting.D', 'undoing the move keeps the draft that came since');
    await undo(page); // deleting 7
    is(check, [await list(page), await line(page)], ['SMine, asked for.DDMine, waiting.PD', 'Drafting 2 of 4 [Stop]'], 'a deleted title whose turn passed comes back with its prompt');
    await undo(page); // deleting 3, whose answer came while it was gone
    is(check, await list(page), 'SMine, asked for.SDDMine, waiting.PD', '...one whose draft came while it was gone comes back with it');
    for (const i of [4, 5, 8]) await drafter.answer(i);
    is(check, [await list(page), drafter.asked.length, await line(page)], ['SMine, asked for.SSSMine, waiting.PS', 6, ''], 'the run ends; neither typed nor deleted titles were asked for');

    // Its wand now: what a draft that fails puts back is the typed text.
    const press = title => page.evaluate(title => [...document.querySelectorAll('.list-item')].find(el => el.querySelector('.title-field').innerText === title).querySelector('.magic-button').click(), title);
    for (const [reply, how] of [[{ error: 'Used up.', errorCode: 'limit' }, 'refused'], [{ error: 'No answer' }, 'that fails']]) {
      const n = drafter.asked.length;
      await press(name(6));
      await drafter.waitFor(n + 1);
      await drafter.answer(6, reply);
      is(check, await list(page), 'SMine, asked for.SSSMine, waiting.PS', `a draft ${how} afterwards leaves the text typed during the run`);
    }

    await empty(page, base);
    await add(page, rows(5));
    await drafter.waitFor(11);
    await type(name(5), 'Mine.');
    await press(name(5));
    await drafter.waitFor(12);
    for (const i of [1, 2, 3]) await drafter.answer(i);
    await drafter.waitFor(13);
    await drafter.answer(5);
    await drafter.answer(4);
    is(check, [await list(page), drafter.asked.length], ['SSSSS', 13], 'a waiting title drafted by hand is not asked for again by the run');

    await empty(page, base);
    await add(page, rows(5));
    await drafter.waitFor(16);
    await page.click('#reset-blank-button');
    await page.click('#reset-clear-content-btn');
    for (const i of [1, 2, 3]) await drafter.answer(i);
    is(check, [await notice(page), await list(page), await line(page), drafter.asked.length], ['Content cleared, styles kept. Undo brings it back.', '', '', 16], 'clearing the content ends the run quietly');
    await undo(page);
    is(check, await list(page), 'SSSPP', '...and undoing that brings back the drafts that came');

    await empty(page, base);
    await add(page, rows(6));
    await drafter.waitFor(19);
    await undo(page);
    is(check, [await list(page), await line(page)], ['', ''], 'undoing the add ends the run');
    await undo(page, '#btn-redo');
    await drafter.answer(1);
    is(check, await list(page), 'SDDPPP', '...redo brings the titles back; only what was on its way lands');
    await drafter.answer(2);
    await drafter.answer(3);
    is(check, [await list(page), drafter.asked.length], ['SSSPPP', 19], '...and nothing more is asked for');

    await empty(page, base);
    await add(page, rows(5));
    await drafter.waitFor(22);
    const mid = await saveBooklist(page);
    await loadBooklist(page, { ...base, books: [bookEntry(0)], ui: { ...base.ui, format: 'trifold' } });
    is(check, await line(page), '', 'loading another list ends the run');
    for (const i of [1, 2, 3]) await drafter.answer(i);
    is(check, [(await saveBooklist(page)).books[0].title, drafter.asked.length], [bookEntry(0).title, 22], '...and touches nothing in it');
    await loadBooklist(page, mid);
    is(check, await list(page), 'SSSPP', 'a file saved half way opens without "Drafting...", with what came since');
    await add(page, rows(2, 6));
    await drafter.waitFor(24);
    await reloadDraft(page, { format: 'trifold' });
    is(check, [await list(page), await line(page)], ['SSSPPPP', ''], 'reloading the page during a run leaves prompts, nothing stuck');
  } },
];

sections.push({ name: 'phone sheet', async run(page, base, check) {
  await page.setViewportSize({ width: 390, height: 844 });
  const drafter = await gated(page);
  await empty(page, base, 'bifold');
  await add(page, rows(2));
  const sheet = () => page.evaluate(() => [document.querySelector('#book-edit-description').value, document.querySelector('#book-edit-draft-btn').disabled]);
  await page.evaluate(() => { document.querySelector('.mobile-view-btn[data-view="preview"]').click(); BooklistApp.openBookEditSheetAt(0); });
  const during = await sheet();
  await drafter.answer(1);
  is(check, [during[0].startsWith('Drafting'), during[1], ...await sheet()], [true, true, LONG(name(1)), false], 'a phone’s sheet left open on a title shows the draft that arrives');
  await page.fill('#book-edit-author', 'By Someone Else');
  await page.click('#book-edit-save-btn');
  await drafter.answer(2);
  is(check, await list(page), 'LL', '...and saving another field there keeps it');
  await add(page, rows(5, 3));
  await drafter.waitFor(5);
  await page.evaluate(() => BooklistApp.openBookEditSheetAt(6));
  is(check, (await sheet())[1], true, 'Draft is off for a title that waits its turn');
  await page.click('#book-edit-cancel-btn');
  await page.focus('#draft-run-stop');
  for (const i of [3, 4, 5, 6, 7]) await drafter.answer(i);
  is(check, await page.evaluate(() => document.activeElement.className), 'main-content', 'the run over, focus goes to the preview where the Edit view is covered');
} });

sections.push({ name: 'the line’s place', async run(page, base, check) {
  await gated(page);
  await empty(page, base);
  await add(page, rows(18));
  for (const [width, height] of [[1440, 900], [1100, 800], [800, 900], [390, 844]]) {
    const phone = width < 769;
    await page.setViewportSize({ width, height });
    for (const view of phone ? ['edit', 'preview'] : ['']) {
      if (view) await page.click(`.mobile-view-btn[data-view="${view}"]`);
      for (const zoomOpen of width > 1100 || view === 'edit' ? [null] : [false, true]) {
        await page.evaluate(open => {
          if (open !== null && document.querySelector('.zoom-controls').classList.contains('collapsed') === open) document.querySelector('#zoom-controls-toggle').click();
        }, zoomOpen);
        await page.waitForTimeout(350);
        const { tall, ...seen } = await page.evaluate(phone => {
          const box = document.querySelector('#draft-run').getBoundingClientRect();
          const hit = sel => {
            const r = document.querySelector(sel).getBoundingClientRect();
            return r.width && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
          };
          const stop = document.querySelector('#draft-run-stop');
          const r = stop.getBoundingClientRect();
          return { inside: box.left >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight,
            hits: ['.zoom-controls', '.site-footer', '#mobile-view-switch'].concat(phone ? [] : ['#folio #body', '#folio #head-group']).filter(hit), // no Folio on phones
            onTop: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === stop, tall: Math.round(r.height) };
        }, phone);
        const where = `${width} px${view && `, ${view}`}${zoomOpen ? ', zoom bar open' : ''}`;
        is(check, seen, { inside: true, hits: [], onTop: true }, `${where}: on screen, clear of the zoom controls, footer${phone ? '' : ' and Folio'}, Stop in reach`);
        if (phone) check(tall >= 44, `...and Stop is 44 px tall`, `${tall}`);
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/run-${where.replace(/\W+/g, '-')}.png` });
      }
    }
  }
} });

const { server, origin } = await serveRepo(8806);
const browser = await launchBrowser();
const failures = await runSections(browser, origin, sections);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
