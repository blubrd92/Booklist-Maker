#!/usr/bin/env node
/**
 * Checkpoint D, change 1 (PLAN.md CP-D.1; decision A40): switching to the
 * tri-fold stars the next titles its cover needs.
 *   1. 12 starred: 13 to 15 are starred, the notice says so, the cover is
 *      redrawn with all 15; back on the bifold its cover is byte for byte
 *      what it was; a second trip stars nothing; one undo takes back the
 *      switch and its stars
 *   2. picked 18 there: up to 18; 13 titles: the one there is, and how many
 *      are missing; a title unstarred on purpose stays unstarred
 *   3. nothing is starred with fewer than 12, with added covers, or under
 *      an uploaded front cover, nor by a Load or a draft restore
 */

import {
  bookEntry, coverHues, createCover, launchBrowser, loadBooklist, makeSolidCovers, openApp, readFrontCover,
  readTitlesOnCover, reloadDraft, saveBooklist, serveRepo, settle, uploadGenerated, waitForCoverSize,
} from '../lib.mjs';

const J = JSON.stringify;
const HUES = coverHues(20);
const upTo = n => Array.from({ length: n }, (_, i) => i + 1);
let failures = 0;
const { server, origin } = await serveRepo(8768);
const browser = await launchBrowser();

function listOf(base, covers, { starred, titles = 18, format = 'bifold', trifold = 15, extras = [] }) {
  const s = JSON.parse(J(base));
  Object.assign(s.ui, { format, collageCoverCount: extras.length ? 16 : 12, collageCoverCountTrifold: trifold, showQr: false, showBranding: false });
  s.books = Array.from({ length: 20 }, (_, i) => (i < titles
    ? bookEntry(i, { title: `T${i + 1}`, cover: covers[i], starred: starred.includes(i + 1) }) : { ...base.books[i] }));
  s.extraCollageCovers = extras.map((coverData, i) => ({ id: `extra-${i}`, coverData }));
  return s;
}
const stars = async page => (await saveBooklist(page)).books.map((b, i) => (!b.isBlank && b.includeInCollage ? i + 1 : 0)).filter(Boolean);
const pick = async (page, format) => { await page.locator(`.format-option:has(input[value="${format}"])`).click(); await settle(page, 300); };
const quiet = page => page.evaluate(() => { document.getElementById('notification-area').textContent = ''; });
const said = page => page.evaluate(() => document.getElementById('notification-area').textContent);
const STARRED = n => `Starred the next ${n} titles for the tri-fold's front cover.`;

const sections = {
  'there and back': async (page, base, check, covers) => {
    await loadBooklist(page, listOf(base, covers, { starred: upTo(12) }));
    await createCover(page, { layout: 'classic', shelves: false });
    const home = (await readFrontCover(page)).src;
    await quiet(page);
    await pick(page, 'trifold');
    await waitForCoverSize(page, 1913, 4800);
    let text = await said(page);
    check(text === STARRED(3) && J(await stars(page)) === J(upTo(15)), `12 starred: 13 to 15 join them, and it says "${text}"`, J([text, await stars(page)]));
    const drawn = await readTitlesOnCover(page, HUES);
    check(J([...new Set(drawn)].sort((a, b) => a - b)) === J(upTo(15)), 'the tri-fold\'s cover is drawn with all 15', J(drawn));
    await quiet(page);
    await pick(page, 'bifold');
    await waitForCoverSize(page, 3000, 4800);
    await settle(page, 400);
    const back = await readFrontCover(page);
    check(back.src === home, 'back on the bifold: exactly the cover it had');
    await quiet(page);
    await pick(page, 'trifold');
    await waitForCoverSize(page, 1913, 4800);
    text = await said(page);
    check(text === '' && J(await stars(page)) === J(upTo(15)), 'the second time there is nothing to star or say', J([text, await stars(page)]));
  },
  undo: async (page, base, check, covers) => {
    await loadBooklist(page, listOf(base, covers, { starred: upTo(12) }));
    await pick(page, 'trifold');
    const during = await stars(page);
    await page.evaluate(() => { document.activeElement.blur(); document.getElementById('btn-undo').click(); });
    await settle(page, 700);
    const after = await saveBooklist(page);
    check(J(during) === J(upTo(15)) && after.ui.format === 'bifold' && J(await stars(page)) === J(upTo(12)), 'one undo takes back the switch and its three stars', J([during, after.ui.format, await stars(page)]));
    await page.evaluate(() => document.getElementById('btn-redo').click());
    await settle(page, 700);
    check(J(await stars(page)) === J(upTo(15)), 'and redo brings both back', J(await stars(page)));
  },
  'how many': async (page, base, check, covers) => {
    for (const [state, want, notice, what] of [
      [{ starred: upTo(12), trifold: 18 }, upTo(18), STARRED(6), 'with 18 picked there, 13 to 18'],
      [{ starred: upTo(12), titles: 13 }, upTo(13), 'Starred the next title for the tri-fold\'s front cover.', '13 titles: the one there is'],
      [{ starred: [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13], titles: 15 }, [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], STARRED(2), 'title 5 was unstarred on purpose, and stays so'],
      [{ starred: upTo(11) }, upTo(11), '', '11 starred: none, its cover was not full yet'],
      [{ starred: upTo(12), extras: covers.slice(16, 20) }, upTo(12), '', 'with added covers: none, they would lose their places'],
    ]) {
      await loadBooklist(page, listOf(base, covers, state));
      await quiet(page);
      await pick(page, 'trifold');
      const [text, got] = [await said(page), await stars(page)];
      check(J(got) === J(want) && text === notice, what, J([text, got]));
    }
    await loadBooklist(page, listOf(base, covers, { starred: upTo(12), titles: 13 }));
    await createCover(page, { layout: 'classic', shelves: false });
    await quiet(page);
    await pick(page, 'trifold');
    const text = await said(page);
    check(text.startsWith('Starred the next title') && text.includes('the tri-fold has 13 of the 15 covers a new one needs'), `short all the same: "${text}"`, text);
  },
  'left alone': async (page, base, check, covers) => {
    await loadBooklist(page, listOf(base, covers, { starred: upTo(12) }));
    await uploadGenerated(page, '#front-cover-uploader input[type=file]', { width: 600, height: 960, label: 'MINE' });
    await quiet(page);
    await pick(page, 'trifold');
    const text = await said(page);
    check(J(await stars(page)) === J(upTo(12)) && text === '', 'an uploaded front cover: no title is starred', J([await stars(page), text]));
    await loadBooklist(page, listOf(base, covers, { starred: upTo(12), format: 'trifold' }));
    check(J(await stars(page)) === J(upTo(12)), 'loading a tri-fold list with 12 stars leaves them', J(await stars(page)));
    await reloadDraft(page, { format: 'trifold' });
    check(J(await stars(page)) === J(upTo(12)), 'and so does restoring its draft', J(await stars(page)));
  },
};

try {
  await Promise.all(Object.entries(sections).map(async ([name, run]) => {
    const out = [];
    const check = (ok, what, why = '') => { if (!ok) failures++; out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`); };
    const { context, page, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1' });
    try {
      await run(page, await saveBooklist(page), check, await makeSolidCovers(page, HUES));
      check(!errors.length, `${name}: no page errors`, errors.join(' | '));
    } catch (err) { check(false, `${name}: script error`, String(err && err.stack).split('\n').slice(0, 5).join(' | ')); }
    await context.close();
    console.log(out.join('\n'));
  }));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-D.1: ${failures} FAILED` : 'CP-D.1: all checks passed');
process.exit(failures ? 1 : 0);
