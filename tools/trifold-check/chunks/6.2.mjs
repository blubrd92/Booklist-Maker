#!/usr/bin/env node
/**
 * Chunk 6.2 acceptance: tri-fold cover counts (PLAN.md 6.2, SPEC.md 7;
 * decisions A27, A28).
 *
 *   1. the count buttons are 15 (default) and 18 on the tri-fold, 12, 16
 *      and 20 on the bifold; the hint and the empty box name the count;
 *      the tri-fold has no extra covers section
 *   2. too few covers is refused with the bifold's messages
 *   3. added titles are starred up to the tri-fold's whole count (the
 *      bifold still stops at 12), and the star past it is refused
 *   4. 18 stars titles up to 18 and keeps the ones already picked, 15
 *      unstars past 15; the cover holds exactly that many titles, with no
 *      hole in Classic's grid (3 x 5, 3 x 6)
 *   5. 18 stars and the count survive undo, redo, a reload, Load, the tour
 *      and a visit to the bifold; Reset goes back to 15
 *   6. a bifold list with 20 covers, 8 of them uploaded, comes back from
 *      the tri-fold with its count, extras, stars and cover
 *      Stars given there that take its uploads' places: the switch says
 *      how many are left out, the grid counts what it uses, and changing,
 *      removing or deleting a cover redraws it. 20 picked down to 16 is
 *      left as it was
 *   7. an extra cover still being read when the format changes is kept
 *   8. stars past the bifold's 12 survive there, and it draws the first 12;
 *      removing one of those through its search result redraws it, at 20 too
 *   9. an uploaded front cover stays through 15 and 18 on the tri-fold and
 *      only Create Cover replaces it; the bifold still empties or replaces it
 *  10. without ?trifold=1: a tri-fold list saves its counts and stars back
 *      unchanged, and a file from before 6.2 opens as it always did
 */

import {
  bookEntry, coverHues, createCover, launchBrowser, loadBooklist, makeSolidCovers, openApp, readFrontCover,
  readTitlesOnCover, reloadDraft, saveBooklist, searchFor, serveRepo, settle, stubOpenLibrary, uploadDataUrl, uploadGenerated,
  waitForCoverSize,
} from '../lib.mjs';

const AT_ONCE = 4;
const TRIFOLD = '/index.html?trifold=1';
const J = JSON.stringify;
const HUES = coverHues(20);
const CLASSIC = { layout: 'classic', shelves: false };
const upTo = n => Array.from({ length: n }, (_, i) => i + 1);

let failures = 0;
const queue = [];
/** Queue a section: run(page, base, check, covers), in a page of its own, AT_ONCE at a time. */
const section = (name, run, path = TRIFOLD) => queue.push({ name, run, path, out: [] });

const { server, origin } = await serveRepo(8764);
const browser = await launchBrowser();

async function runSection({ name, run, path, out }) {
  const check = (ok, what, why = '') => {
    if (!ok) failures++;
    out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
  };
  const { context, page, errors } = await openApp(browser, origin, { path });
  try {
    await run(page, await saveBooklist(page), check, await makeSolidCovers(page, HUES));
    check(!errors.length, `${name}: no page errors`, errors.join(' | '));
  } catch (err) {
    check(false, `${name}: script error`, String(err && err.stack).split('\n').slice(0, 4).join(' | '));
  } finally {
    await context.close();
  }
}

/** A list of `titles` titles T1..Tn, the given ones (1-based) starred. */
function listOf(base, covers, { format, starred, titles = 20, bifold = 12, trifold = 15, extras = [] }) {
  const s = JSON.parse(J(base));
  Object.assign(s.ui, { format, collageCoverCount: bifold, collageCoverCountTrifold: trifold, showQr: false, showBranding: false });
  s.books = Array.from({ length: 20 }, (_, i) => (i < titles
    ? bookEntry(i, { title: `T${i + 1}`, cover: covers[i], starred: starred.includes(i + 1) })
    : { ...base.books[i] }));
  s.extraCollageCovers = extras.map((coverData, i) => ({ id: `extra-${i}`, coverData }));
  return s;
}
const starsOf = state => state.books.map((b, i) => (b.includeInCollage ? i + 1 : 0)).filter(Boolean);
/** What a switch must not lose: both counts, the stars, the extra covers, the cover. */
const kept = state => J({
  counts: [state.ui.collageCoverCount, state.ui.collageCoverCountTrifold], stars: starsOf(state),
  extras: state.extraCollageCovers, cover: state.images.frontCover,
});
const brief = state => J({ counts: [state.ui.collageCoverCount, state.ui.collageCoverCountTrifold], stars: starsOf(state), extras: state.extraCollageCovers.length });

const pick = async (page, format) => {
  await page.locator(`.format-option:has(input[value="${format}"])`).click();
  await settle(page, 300);
};
// A real press on the label: the undo snapshot is taken on mousedown.
const pickCount = async (page, n) => {
  await page.evaluate(() => document.querySelector('[aria-controls="tab-front-cover"]').click());
  await page.locator(`.collage-cover-count-option:has(input[value="${n}"])`).click();
  await settle(page, 200);
};
const click = async (page, id, ms = 700) => { await page.evaluate(id => document.getElementById(id).click(), id); await settle(page, ms); };
const idle = page => page.waitForFunction(() => !document.getElementById('generate-cover-button').disabled);
const star = (page, n) => page.evaluate(n => Array.from(document.querySelectorAll('.list-item'))
  .find(el => el.querySelector('.title-field').innerText.trim() === `T${n}`).querySelector('.star-button').click(), n);
const controls = page => page.evaluate(() => {
  const radios = Array.from(document.querySelectorAll('.collage-cover-count-group input[name="collage-cover-count"]'));
  return {
    counts: radios.map(r => Number(r.value)), labels: radios.map(r => Number(r.parentElement.textContent)),
    checked: radios.filter(r => r.checked).map(r => Number(r.value)),
    hint: document.getElementById('collage-cover-hint').textContent,
    box: document.querySelector('#front-cover-uploader .placeholder-text').innerText.replace(/\s+/g, ' ').trim(),
    extras: window.getComputedStyle(document.getElementById('extra-covers-section')).display !== 'none',
    slots: document.querySelectorAll('#extra-covers-grid .extra-cover-slot').length,
  };
});
const said = page => page.evaluate(() => document.getElementById('notification-area').textContent.trim());
const pressCreate = async page => {
  await page.evaluate(() => { document.getElementById('notification-area').textContent = ''; document.getElementById('generate-cover-button').click(); });
  await settle(page, 200);
  return said(page);
};

section('controls', async (page, base, check) => {
  const bifoldFirst = await controls(page);
  await pick(page, 'trifold');
  let c = await controls(page);
  check(J(c.counts) === '[15,18]' && J(c.labels) === '[15,18]' && J(c.checked) === '[15]', 'tri-fold: the count buttons are 15 and 18, 15 picked', J(c));
  check(c.hint === 'Star 15 titles to include in the collage' && c.box.endsWith('(Star 15 titles to include in the collage)') && !c.extras && !c.slots,
    'tri-fold: the hint and the empty box say 15, no extra covers section', J(c));
  await pickCount(page, 18);
  c = await controls(page);
  check(J(c.checked) === '[18]' && c.hint.startsWith('Star 18 titles') && c.box.includes('Star 18 titles') && !c.extras && !c.slots, 'tri-fold: at 18 they say 18, still no extra covers', J(c));
  await click(page, 'btn-undo');
  c = await controls(page);
  check(J(c.checked) === '[15]' && c.hint.startsWith('Star 15'), 'one undo takes the count back to 15', J(c));
  await pick(page, 'bifold');
  c = await controls(page);
  check(J(c) === J(bifoldFirst) && J(c.counts) === '[12,16,20]' && J(c.checked) === '[12]', 'bifold: 12, 16 and 20, and everything as before the switch', J(c));
  await pickCount(page, 16);
  c = await controls(page);
  check(c.extras && c.slots === 4 && c.hint === 'Add covers 13-16 below to create collage', 'bifold: 16 still opens its four extra covers', J(c));
  await click(page, 'btn-undo');
  await click(page, 'btn-undo');
  c = await controls(page);
  check(J(c.counts) === '[15,18]' && J(c.checked) === '[15]' && !c.extras, 'undoing the switch brings the tri-fold\'s buttons back', J(c));
  // The rebuilt buttons work from the keyboard.
  await page.locator('input[name="collage-cover-count"][value="15"]').focus();
  await page.keyboard.press('ArrowRight');
  await settle(page, 200);
  check(J((await controls(page)).checked) === '[18]' && (await saveBooklist(page)).ui.collageCoverCountTrifold === 18, 'an arrow key picks 18 and it is saved', J(await controls(page)));
});

section('refusal', async (page, base, check, covers) => {
  for (const [format, n] of [['bifold', 12], ['trifold', 15]]) {
    await loadBooklist(page, listOf(base, covers, { format, starred: upTo(n - 1) }));
    let msg = await pressCreate(page);
    check(msg === `Need ${n} covers. Currently ${n - 1} selected.`, `${format}: ${n - 1} stars are refused, "${msg}"`, msg);
    const s = listOf(base, covers, { format, starred: upTo(n) });
    s.books[2].customCoverData = null;
    await loadBooklist(page, s);
    msg = await pressCreate(page);
    check(msg === `Need ${n} covers with images. ${n - 1} have covers.`, `${format}: a starred title without a cover is refused, "${msg}"`, msg);
    check(!(await readFrontCover(page)).hasImage, `${format}: and no cover is made`);
  }
  // Extra covers are the bifold's: they do not fill a tri-fold cover.
  await loadBooklist(page, listOf(base, covers, { format: 'trifold', starred: upTo(12), bifold: 20, trifold: 18, extras: covers.slice(12) }));
  const msg = await pressCreate(page);
  check(msg === 'Need 18 covers. Currently 12 selected.', 'the bifold\'s 8 extra covers do not count on the tri-fold', msg);
});

section('auto-starring', async (page, base, check) => {
  const paste = async (format, counts, rows) => {
    const s = JSON.parse(J(base));
    Object.assign(s.ui, { format, showQr: false, showBranding: false, collageCoverCount: counts[0], collageCoverCountTrifold: counts[1] });
    await loadBooklist(page, s);
    await page.click('#quickAddBtn');
    await page.click('#quick-add-tab-multi');
    await page.evaluate(() => new Promise(ok => setTimeout(ok, 0)));
    await page.fill('#quick-add-multi-text', upTo(rows).map(n => `T${n}\tA B\tF`).join('\n'));
    await page.click('#quick-add-submit-btn');
    await settle(page, 300);
    return starsOf(await saveBooklist(page));
  };
  for (const [format, counts, rows, want] of [['trifold', [12, 15], 20, 15], ['trifold', [12, 18], 20, 18], ['bifold', [12, 18], 15, 12], ['bifold', [16, 18], 15, 12]]) {
    const got = await paste(format, counts, rows);
    check(J(got) === J(upTo(want)), `${format} at ${counts[format === 'bifold' ? 0 : 1]}: a paste of ${rows} stars the first ${want}`, J(got));
  }
  await paste('trifold', [12, 15], 20);
  const sixteenth = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('.list-item')).find(el => el.querySelector('.title-field').innerText.trim() === 'T16').querySelector('.star-button');
    return { disabled: b.disabled, title: b.title };
  });
  check(sixteenth.disabled && sixteenth.title === '15 covers already selected', 'the 16th star is refused at 15 covers', J(sixteenth));
});

section('15 and 18', async (page, base, check, covers) => {
  // Titles 6 to 20 picked by hand: 18 adds three, and drops none of them.
  const mine = upTo(20).slice(5);
  await loadBooklist(page, listOf(base, covers, { format: 'trifold', starred: mine }));
  await createCover(page, CLASSIC);
  let on = await readTitlesOnCover(page, HUES);
  check(J(on) === J(mine), 'at 15 the cover shows the 15 starred titles', J(on));
  await pickCount(page, 18);
  await waitForCoverSize(page, 1913, 4800);
  let stars = starsOf(await saveBooklist(page));
  on = await readTitlesOnCover(page, HUES);
  check(J(stars) === J([1, 2, 3, ...mine]) && J(on) === J(stars), '18 stars three more from the top, keeps the picked ones, and redraws with all 18', J([stars, on]));
  for (const shelves of [true, false]) {
    await createCover(page, { layout: 'classic', shelves });
    const holes = await gridHoles(page, 6);
    check(!holes.length, `Classic${shelves ? ' with shelves' : ''}: 18 covers fill a 3 x 6 grid`, J(holes));
  }
  await pickCount(page, 15);
  await settle(page, 300);
  await idle(page);
  await settle(page, 500);
  stars = starsOf(await saveBooklist(page));
  on = await readTitlesOnCover(page, HUES);
  check(J(stars) === J([1, 2, 3, ...mine].slice(0, 15)) && J(on) === J(stars), '15 unstars the ones past 15 and redraws with 15', J([stars, on]));
  for (const shelves of [true, false]) {
    await createCover(page, { layout: 'classic', shelves });
    const holes = await gridHoles(page, 5);
    check(!holes.length, `Classic${shelves ? ' with shelves' : ''}: 15 covers fill a 3 x 5 grid`, J(holes));
  }
  await click(page, 'btn-undo', 900);
  await page.evaluate(() => document.querySelector('.cover-delete-btn').click());
  await settle(page, 300);
  await loadBooklist(page, listOf(base, covers, { format: 'trifold', starred: upTo(15), titles: 15 }));
  await createCover(page, CLASSIC);
  const src = (await readFrontCover(page)).src;
  await pickCount(page, 18);
  await settle(page, 600);
  const c = await readFrontCover(page);
  check(!c.hasImage && c.text.includes('Star 18 titles'), '18 with only 15 covers in the list empties the box and says what it needs, as a higher count does on the bifold', J([c.hasImage, c.text]));
  await click(page, 'btn-undo', 900);
  check((await readFrontCover(page)).src === src && J((await controls(page)).checked) === '[15]', 'and one undo brings back 15 and its cover');
});

/** Cells of a 3-column Classic grid with no cover in their middle, [row, column], reading the rows off the image. */
const gridHoles = (page, rows) => page.evaluate(rows => {
  const img = document.querySelector('#front-cover-uploader img');
  const c = document.createElement('canvas'); c.width = 190; c.height = 480;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, 190, 480);
  const colored = (px, py) => { const [r, g, b] = x.getImageData(px, py, 1, 1).data; return Math.max(r, g, b) - Math.min(r, g, b) > 60; };
  // Down the middle of each column, count the runs of cover.
  return [0, 1, 2].flatMap(col => {
    let runs = 0; let last = null;
    for (let y = 0; y < 480; y++) {
      const d = x.getImageData(Math.round(190 * (col + 0.5) / 3), y, 1, 1).data;
      const key = colored(Math.round(190 * (col + 0.5) / 3), y) ? `${d[0] >> 4},${d[1] >> 4},${d[2] >> 4}` : null;
      if (key && key !== last && y + 6 < 480 && colored(Math.round(190 * (col + 0.5) / 3), y + 6)) {
        const e = x.getImageData(Math.round(190 * (col + 0.5) / 3), y + 6, 1, 1).data;
        if (`${e[0] >> 4},${e[1] >> 4},${e[2] >> 4}` === key) runs++;
      }
      last = key;
    }
    return runs === rows ? [] : [[col, runs]];
  });
}, rows);

section('18 survives', async (page, base, check, covers) => {
  const list = listOf(base, covers, { format: 'trifold', starred: upTo(18), trifold: 18 });
  await loadBooklist(page, list);
  await createCover(page, CLASSIC);
  await settle(page, 1200);
  const want = kept(await saveBooklist(page));
  const still = async what => {
    const s = await saveBooklist(page);
    const c = await controls(page);
    const shown = await page.evaluate(() => document.querySelectorAll('#preview-area .star-button.active').length);
    check(kept(s) === want && J(c.checked) === '[18]' && shown === 18, `18 stars, 18 covers and the same cover ${what}`, `${brief(s)} ${J(c.checked)} ${shown}`);
  };
  await still('after Load');
  await page.evaluate(() => document.querySelector('#toggle-qr-code').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })));
  await page.evaluate(() => document.querySelector('#toggle-qr-code').click());
  await settle(page, 300);
  await click(page, 'btn-undo');
  check(!(await saveBooklist(page)).ui.showQr, 'something else is undone');
  await still('after undoing something else');
  await click(page, 'btn-redo');
  await click(page, 'btn-undo');
  await still('after redo and undo');
  await reloadDraft(page, { format: 'trifold' });
  await still('after a reload');
  await loadBooklist(page, await saveBooklist(page));
  await still('after saving and loading the file');
  await page.evaluate(() => BooklistApp.enterTourMode());
  const tour = await controls(page);
  check(J(tour.counts) === '[15,18]' && J(tour.checked) === '[15]', 'the tour starts from the tri-fold\'s 15, not the list\'s 18', J(tour));
  await page.evaluate(() => BooklistApp.exitTourMode());
  await settle(page, 400);
  await still('after the tour');
  await pick(page, 'bifold');
  await waitForCoverSize(page, 3000, 4800);
  const there = await controls(page);
  await reloadDraft(page);
  await pick(page, 'trifold');
  await waitForCoverSize(page, 1913, 4800);
  await still('after a visit to the bifold and a reload there');
  check(J(there.checked) === '[12]', 'the bifold kept its own 12 meanwhile', J(there));
  await click(page, 'reset-clear-content-btn');
  let s = await saveBooklist(page);
  check(s.books.every(b => b.isBlank) && s.ui.collageCoverCountTrifold === 18, 'clearing the content keeps the count, a setting', brief(s));
  await settle(page, 600);
  await page.evaluate(() => { window.__old = true; });
  await page.evaluate(() => document.getElementById('reset-everything-btn').click());
  await page.waitForFunction(() => !window.__old && typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
  await settle(page, 500);
  s = await saveBooklist(page);
  await pick(page, 'trifold');
  check(J([s.ui.collageCoverCount, s.ui.collageCoverCountTrifold]) === '[12,15]' && J((await controls(page)).checked) === '[15]', 'resetting everything goes back to 12 and 15', brief(s));
});

section('bifold 20 there and back', async (page, base, check, covers) => {
  const extras = covers.slice(12);
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(12), titles: 12, bifold: 20, extras }));
  await createCover(page, CLASSIC);
  await settle(page, 1200);
  const want = kept(await saveBooklist(page));
  const same = async what => {
    const s = await saveBooklist(page);
    const c = await controls(page);
    check(kept(s) === want && s.extraCollageCovers.length === 8 && J(c.checked) === '[20]' && c.extras && c.slots === 8,
      `bifold 20: its count, 8 extra covers, stars and cover ${what}`, `${brief(s)} ${J(c)}`);
  };
  await same('to begin with');
  await pick(page, 'trifold');
  let s = await saveBooklist(page);
  const c = await controls(page);
  check(kept(s) === want && !c.extras && !c.slots && J(c.checked) === '[15]', 'on the tri-fold they are kept out of sight', `${brief(s)} ${J(c)}`);
  await pick(page, 'bifold');
  await same('after there and back');
  await pick(page, 'trifold');
  await reloadDraft(page, { format: 'trifold' });
  await pickCount(page, 18); // the tri-fold's own; 12 titles, so nothing to star
  await reloadDraft(page, { format: 'trifold' });
  s = await saveBooklist(page);
  check(J([s.ui.collageCoverCount, s.ui.collageCoverCountTrifold]) === '[20,18]' && s.extraCollageCovers.length === 8, 'with 18 picked and a reload, both counts and the extras are there', brief(s));
  await pick(page, 'bifold');
  s = await saveBooklist(page);
  check(s.ui.collageCoverCount === 20 && s.extraCollageCovers.length === 8 && J(starsOf(s)) === J(upTo(12)) && (await controls(page)).slots === 8, 'and back on the bifold it is a 20 with 8 extras again', brief(s));
});

/** The extra covers grid and the line over it. */
const grid = page => page.evaluate(() => ({
  hint: document.querySelector('.extra-covers-hint').textContent.trim(),
  fromList: document.querySelectorAll('#extra-covers-grid .from-list').length,
  added: document.querySelectorAll('#extra-covers-grid .draggable-extra').length,
}));
/** Wait for the front cover to change from `src` and settle. */
const redrawn = async (page, src) => {
  const ok = await page.waitForFunction(src => document.querySelector('#front-cover-uploader img').src !== src
    && !document.getElementById('generate-cover-button').disabled, src, { timeout: 15000 }).then(() => true, () => false);
  await settle(page, 300);
  return ok;
};
const PLAIN = n => `${n} of ${n} extra cover slots filled`;
const WITH = (n, used, added) => `${PLAIN(n)}, with ${used} of your ${added} added covers. Unstar titles to use the rest.`;

section('stars take the uploads\' places', async (page, base, check, covers) => {
  // T1 to T12 have colors 1 to 12, the uploads 13 to 20, the new titles grays.
  const grays = await makeSolidCovers(page, ['#333333', '#777777', '#bbbbbb', '#ffffff']);
  const paste = async (rows) => {
    await page.evaluate(() => document.getElementById('quickAddBtn').click()); // its tab may be hidden
    await page.click('#quick-add-tab-multi');
    await page.evaluate(() => new Promise(ok => setTimeout(ok, 0)));
    await page.fill('#quick-add-multi-text', rows.map(([n, cover]) => `T${n}\tA B\tF\t${cover}`).join('\n'));
    await page.click('#quick-add-submit-btn');
    await settle(page, 300);
  };
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(12), titles: 12, bifold: 20, extras: covers.slice(12) }));
  await createCover(page, CLASSIC);
  let g = await grid(page);
  check(g.hint === PLAIN(8) && g.added === 8, 'bifold 20 with 8 uploads: the grid says 8 of 8', J(g));
  await pick(page, 'trifold');
  await paste([[13, grays[0]], [14, grays[1]], [15, grays[2]]]);
  check(J(starsOf(await saveBooklist(page))) === J(upTo(15)), 'three titles added on the tri-fold are starred');
  await pick(page, 'bifold');
  let msg = await said(page);
  check(msg === '3 of your added covers don\'t fit beside 15 starred titles. They\'re kept: unstar titles to use them.', 'back on the bifold the notice says 3 uploads have no place', msg);
  await waitForCoverSize(page, 3000, 4800);
  g = await grid(page);
  let on = await readTitlesOnCover(page, HUES);
  check(g.hint === WITH(8, 5, 8) && g.fromList === 3 && g.added === 5, 'the grid says 5 of the 8 uploads are used, and shows 5', J(g));
  check(J(on) === J(upTo(17)) && (await saveBooklist(page)).extraCollageCovers.length === 8, 'the cover has the first 5 uploads, and all 8 are kept', J(on));
  await page.evaluate(() => document.getElementById('extra-cover-search-btn').click());
  const modal = await page.evaluate(() => document.getElementById('modal-cover-count').textContent);
  check(modal === '8 of 8 slots filled (3 from list, 5 of your 8 added)', 'the search window\'s count says the same', modal);
  await page.evaluate(() => document.querySelector('#extra-cover-search-modal .modal-close').click());
  await settle(page, 900);
  await reloadDraft(page);
  check(J(await grid(page)) === J(g), 'and so it does after a reload', J(await grid(page)));

  let src = (await readFrontCover(page)).src;
  await uploadDataUrl(page, '#inside-left-panel .list-item .cover-uploader input[type="file"]', grays[3]);
  let changed = await redrawn(page, src);
  on = await readTitlesOnCover(page, HUES);
  check(changed && J(on) === J(upTo(17).slice(1)), 'a new cover for title 1 redraws the front cover', J([changed, on]));
  src = (await readFrontCover(page)).src;
  await page.evaluate(() => document.querySelector('#extra-covers-grid .draggable-extra .remove-btn').click());
  changed = await redrawn(page, src);
  on = await readTitlesOnCover(page, HUES);
  g = await grid(page);
  check(changed && J(on) === J([...upTo(12).slice(1), 14, 15, 16, 17, 18]) && g.hint === WITH(8, 5, 7) && g.added === 5, 'removing an upload brings in the next one, in the grid and on the cover', J([changed, on, g]));
  src = (await readFrontCover(page)).src;
  await page.evaluate(() => Array.from(document.querySelectorAll('.list-item')).find(el => el.querySelector('.title-field').innerText.trim() === 'T15').querySelector('.delete-button').click());
  changed = await redrawn(page, src);
  on = await readTitlesOnCover(page, HUES);
  g = await grid(page);
  check(changed && on.at(-1) === 19 && g.hint === WITH(8, 6, 7) && g.fromList === 2 && g.added === 6, 'so does deleting a starred title', J([changed, on, g]));
  src = (await readFrontCover(page)).src;
  await star(page, 14);
  changed = await redrawn(page, src);
  on = await readTitlesOnCover(page, HUES);
  g = await grid(page);
  check(changed && on.at(-1) === 20 && g.hint === PLAIN(8) && g.added === 7, 'and unstarring one: every upload has its place again, and the line says only 8 of 8', J([changed, on, g]));
  await pick(page, 'trifold');
  await pick(page, 'bifold');
  msg = await said(page);
  check(!msg.includes('added covers'), 'then there and back says nothing about them', msg);

  // 20 picked down to 16: as before the tri-fold, in every part.
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(12), titles: 12, bifold: 20, extras: covers.slice(12) }));
  await createCover(page, CLASSIC);
  await pickCount(page, 16);
  await idle(page);
  await settle(page, 400);
  g = await grid(page);
  check(g.hint === PLAIN(4) && g.added === 4, '20 picked down to 16 still says 4 of 4', J(g));
  await pick(page, 'trifold');
  await pick(page, 'bifold');
  msg = await said(page);
  check(!msg.includes('added covers') && (await grid(page)).hint === PLAIN(4), 'and a look at the tri-fold adds nothing to that', msg);
  await pick(page, 'trifold');
  await paste([[13, grays[0]], [14, grays[1]], [15, grays[2]]]);
  await pick(page, 'bifold');
  msg = await said(page);
  check(msg === '7 of your added covers don\'t fit beside 15 starred titles. They\'re kept: unstar titles to use more of them.', 'at 16 with 8 uploads the notice counts all 7 left out', msg);
  check((await grid(page)).hint === PLAIN(4), 'and the line stays as 20 picked down to 16 has it', J(await grid(page)));
});

section('an uploaded front cover', async (page, base, check, covers) => {
  const upload = async () => {
    const before = (await readFrontCover(page)).src;
    await uploadGenerated(page, '#front-cover-uploader input[type="file"]', { width: 950, height: 2400, label: 'mine' });
    await redrawn(page, before);
    await settle(page, 900);
    return (await readFrontCover(page)).src;
  };
  const same = async (src, what) => {
    await settle(page, 1200);
    await idle(page);
    const c = await readFrontCover(page);
    check(c.hasImage && !c.generated && c.src === src, `tri-fold: ${what} leaves an uploaded cover alone`, J([c.hasImage, c.generated]));
  };
  for (const titles of [20, 15]) {
    await loadBooklist(page, listOf(base, covers, { format: 'trifold', starred: upTo(15), titles }));
    const src = await upload();
    await pickCount(page, 18);
    await same(src, `18 with ${titles} titles`);
    check(starsOf(await saveBooklist(page)).length === Math.min(18, titles), 'and still stars titles up to 18');
    if (titles === 20) { await star(page, 18); await star(page, 18); } // nor does a star taken and given back
    await pickCount(page, 15);
    await same(src, `15 again with ${titles} titles`);
    await click(page, 'btn-undo', 900);
    await same(src, 'undoing the count');
    await reloadDraft(page, { format: 'trifold' });
    await same(src, 'a reload');
  }
  await loadBooklist(page, listOf(base, covers, { format: 'trifold', starred: upTo(15) }));
  await upload();
  await pickCount(page, 18);
  await createCover(page, CLASSIC);
  let c = await readFrontCover(page);
  check(c.generated && (await readTitlesOnCover(page, HUES)).length === 18, 'Create Cover then replaces it, with 18 titles', J(c.generated));
  // Pressed again over an upload, and the count changed while it draws.
  await upload();
  await page.evaluate(() => { document.getElementById('generate-cover-button').click(); });
  await pickCount(page, 15);
  await waitForCoverSize(page, 1913, 4800);
  c = await readFrontCover(page);
  const on = await readTitlesOnCover(page, HUES);
  check(c.generated && on.length === 15, 'a count picked while Create Cover is drawing over an upload is the one drawn', J([c.generated, on]));

  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(12), titles: 12 }));
  await upload();
  await pickCount(page, 16);
  await settle(page, 600);
  c = await readFrontCover(page);
  check(!c.hasImage, 'bifold: 16 empties the box, as it always has');
  await click(page, 'btn-undo', 900);
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(12), titles: 12, bifold: 16 }));
  await upload();
  await pickCount(page, 12);
  await waitForCoverSize(page, 3000, 4800);
  check((await readFrontCover(page)).generated, 'bifold: 12 again draws a new one, as it always has');
});

section('late extra cover', async (page, base, check, covers) => {
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(12), titles: 12, bifold: 16 }));
  // Switch in the same event the file arrives in, before it can be read.
  await page.evaluate(() => {
    const input = document.querySelector('#extra-covers-grid input[type="file"]');
    input.addEventListener('change', () => document.querySelector('input[name="booklist-format"][value="trifold"]').click(), { once: true });
  });
  await uploadDataUrl(page, '#extra-covers-grid input[type="file"]', covers[15]);
  await settle(page, 900);
  const there = await saveBooklist(page);
  await pick(page, 'bifold');
  const slots = await page.evaluate(() => document.querySelectorAll('#extra-covers-grid .draggable-extra').length);
  check(there.ui.format === 'trifold' && there.extraCollageCovers.length === 1 && slots === 1, 'an extra cover still being read when the format changes waits on the bifold', `${there.ui.format} ${brief(there)} ${slots}`);
});

section('stars past 12 on the bifold', async (page, base, check, covers) => {
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(12) }));
  await pick(page, 'trifold'); // the switch stars 13 to 15 (A40)
  await pick(page, 'bifold');
  await createCover(page, CLASSIC);
  await reloadDraft(page);
  await click(page, 'btn-undo'); // nothing to undo after a reload
  const s = await saveBooklist(page);
  const on = await readTitlesOnCover(page, HUES);
  check(J(starsOf(s)) === J(upTo(15)) && J(on) === J(upTo(12)), 'the three stars the tri-fold added survive a reload on the bifold, whose cover shows the first 12', J([starsOf(s), on]));
  const src = (await readFrontCover(page)).src;
  const [white] = await makeSolidCovers(page, ['#ffffff']);
  await uploadDataUrl(page, '#inside-left-panel .list-item .cover-uploader input[type="file"]', white);
  await page.waitForFunction(src => document.querySelector('#front-cover-uploader img').src !== src, src, { timeout: 15000 }).catch(() => {});
  await settle(page, 300);
  const now = await readTitlesOnCover(page, HUES);
  check(J(now) === J(upTo(12).slice(1)), 'and a new cover for title 1 redraws it', J(now));
  await pick(page, 'trifold');
  await waitForCoverSize(page, 1913, 4800);
  check((await readTitlesOnCover(page, HUES)).length === 14, 'the tri-fold then draws its 15 again (title 1 is white now)', J(await readTitlesOnCover(page, HUES)));
});

section('removed through its search result', async (page, base, check, covers) => {
  const WORK = '/works/OL5W';
  await stubOpenLibrary(page, [{ key: WORK, title: 'T5', author_name: ['A B'], cover_i: 0 }]);
  const without5 = n => upTo(n).filter(t => t !== 5);
  for (const [bifold, want] of [[12, without5(13)], [20, without5(18)]]) {
    const list = listOf(base, covers, { format: 'bifold', starred: upTo(15), titles: 15, bifold, extras: bifold === 20 ? covers.slice(12) : [] });
    list.books[4].key = WORK;
    await loadBooklist(page, list);
    await createCover(page, CLASSIC);
    await searchFor(page, 'five');
    const { src } = await readFrontCover(page);
    const removes = await page.evaluate(() => {
      const button = document.querySelector('#results-container .add-to-list-button');
      const added = button.classList.contains('added');
      button.click();
      return added && !button.classList.contains('added');
    });
    const changed = await redrawn(page, src);
    const on = await readTitlesOnCover(page, HUES);
    const g = await grid(page);
    check(removes && changed && J(on) === J(want), `bifold ${bifold} with 15 stars: removing title 5 through its search result redraws the cover with the next one`, J([removes, changed, on]));
    if (bifold === 20) check(g.hint === WITH(8, 6, 8) && g.fromList === 2 && g.added === 6, 'and the grid and its line follow', J(g));
    await click(page, 'btn-undo', 900);
    check(J(starsOf(await saveBooklist(page))) === J(upTo(15)) && (await readFrontCover(page)).src === src, `bifold ${bifold}: one undo brings back the title and its cover`);
  }
});

section('without the tri-fold', async (page, base, check, covers) => {
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', starred: upTo(15), titles: 15, bifold: 20, extras: covers.slice(12) }));
  check((await grid(page)).hint === PLAIN(8), 'the grid\'s line is as it was, even with stars in the uploads\' places', J(await grid(page)));
  await loadBooklist(page, base);
  const c = await controls(page);
  check(J(c.counts) === '[12,16,20]' && J(c.checked) === '[12]' && c.hint === 'Star 12 titles to include in the collage', 'no ?trifold=1: 12, 16 and 20', J(c));
  for (const bifold of [12, 20]) {
    const list = listOf(base, covers, { format: 'trifold', starred: upTo(18), bifold, trifold: 18, extras: covers.slice(12) });
    await loadBooklist(page, list);
    await reloadDraft(page);
    const s = await saveBooklist(page);
    check(kept(s) === kept(list) && s.ui.format === 'trifold' && J((await controls(page)).checked) === J([bifold]),
      `a tri-fold list opens with the bifold's ${bifold} and saves 18, its 18 stars and 8 extras back unchanged`, brief(s));
  }
  // Files from before 6.2 carry one count, and older ones may star every title.
  const older = (ui, stars) => {
    const s = listOf(base, covers, { format: 'bifold', starred: upTo(stars), titles: 15 });
    delete s.ui.collageCoverCountTrifold; delete s.ui.collageCoverCount;
    Object.assign(s.ui, ui);
    return s;
  };
  for (const [ui, count, stars] of [[{ collageCoverCount: 12 }, 12, 12], [{ collageCoverCount: 16 }, 16, 15], [{ extendedCollageMode: true }, 20, 15], [{}, 12, 12]]) {
    await loadBooklist(page, older(ui, 15));
    const s = await saveBooklist(page);
    check(s.ui.collageCoverCount === count && starsOf(s).length === stars && s.ui.collageCoverCountTrifold === 15,
      `an older file (${J(ui)}) with 15 stars opens as it did: ${count} covers, ${stars} stars`, brief(s));
  }
}, '/index.html');

try {
  const todo = queue.slice();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (todo.length) await runSection(todo.shift()); }));
  queue.forEach(({ out }) => console.log(out.join('\n')));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `6.2: ${failures} FAILED` : '6.2: all checks pass');
process.exit(failures ? 1 : 0);
