#!/usr/bin/env node
/**
 * Chunk 6.3 acceptance: tri-fold cover header sizes (PLAN.md 6.3, SPEC.md 7;
 * decision A29).
 *
 *   1. the size boxes start at 22 / 17 / 14 pt per line and 20 pt shared on
 *      the tri-fold, 35 / 25 / 20 and 40 on the bifold; a line under them
 *      says whose sizes they are, on the tri-fold only
 *   2. headers of one to four lines, per line and shared, in the default
 *      (condensed) font and a wide one: how many lines they wrap to, the
 *      bar's share of the page and the space beside the text
 *   3. a header styled on the bifold: the tri-fold follows it in
 *      proportion, and coming back gives the same settings and the same
 *      cover, byte for byte
 *   4. a size typed on the tri-fold is its own: the bifold's stays, and the
 *      sizes not typed keep following it; an emptied box follows again
 *   5. those sizes survive undo, redo, a reload, Load, the tour and a visit
 *      to the bifold; Reset goes back to the starting sizes
 *   6. a file from before 6.3 follows; without ?trifold=1 the bifold's sizes
 *      show and draw, and the tri-fold's are saved back unchanged
 */

import {
  HEADER_BAR_PROBE, bookEntry, coverHues, createCover, launchBrowser, loadBooklist, makeSolidCovers, openApp,
  readFrontCover, readHeaderBar, reloadDraft, saveBooklist, serveRepo, setFieldValue, settle, waitForCoverSize,
} from '../lib.mjs';

const AT_ONCE = 3;
const TRIFOLD = '/index.html?trifold=1';
const J = JSON.stringify;
const CLASSIC = { layout: 'classic', shelves: false };
const BOXES = ['cover-font-size', 'line-1-size', 'line-2-size', 'line-3-size']; // shared, lines 1 to 3
const OSWALD = "'Oswald', sans-serif";
const MONTSERRAT = "'Montserrat', sans-serif";
const NONE = { simple: null, lines: [null, null, null] };

let failures = 0;
const queue = [];
/** Queue a section: run(page, base, check, covers), in a page of its own, AT_ONCE at a time. */
const section = (name, run, path = TRIFOLD) => queue.push({ name, run, path, out: [] });

const { server, origin } = await serveRepo(8765);
const browser = await launchBrowser();

async function runSection({ name, run, path, out }) {
  const check = (ok, what, why = '') => {
    if (!ok) failures++;
    out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
  };
  const { context, page, errors } = await openApp(browser, origin, { path, initScript: HEADER_BAR_PROBE });
  try {
    await run(page, await saveBooklist(page), check, await makeSolidCovers(page, coverHues(15)));
    check(!errors.length, `${name}: no page errors`, errors.join(' | '));
  } catch (err) {
    check(false, `${name}: script error`, String(err && err.stack).split('\n').slice(0, 4).join(' | '));
  } finally {
    await context.close();
  }
}

/**
 * 15 starred titles with a header, `sizes` ([shared, line 1, 2, 3]) as the
 * bifold's, `own` as the tri-fold's (undefined: a file from before 6.3).
 */
function listOf(base, covers, { format = 'trifold', header = 'Staff Picks', perLine = true, font = OSWALD, sizes, own = NONE }) {
  const s = JSON.parse(J(base));
  Object.assign(s.ui, { format, showQr: false, showBranding: false, coverTitle: header, coverAdvancedMode: perLine });
  s.books = s.books.map((b, i) => (i < 15 ? bookEntry(i, { title: `T${i + 1}`, cover: covers[i], starred: true }) : b));
  const ct = s.styles.coverTitle;
  [ct.simple, ...ct.lines].forEach((style, i) => { style.font = font; if (sizes) style.sizePt = sizes[i]; });
  ct.trifoldSizesPt = own;
  if (own === undefined) delete ct.trifoldSizesPt;
  return s;
}
const boxes = page => page.evaluate(ids => ids.map(id => Number(document.getElementById(id).value)), BOXES);
const bifoldSizes = state => [state.styles.coverTitle.simple, ...state.styles.coverTitle.lines].map(style => style.sizePt);
const ownSizes = state => J(state.styles.coverTitle.trifoldSizesPt);
const frontSrc = async page => (await readFrontCover(page)).src;
const pick = async (page, format) => {
  await page.locator(`.format-option:has(input[value="${format}"])`).click();
  await settle(page, 300);
};
const toFormat = async (page, format) => { await pick(page, format); await waitForCoverSize(page, format === 'bifold' ? 3000 : 1913, 4800); };
const click = async (page, id, ms = 500) => { await page.evaluate(id => document.getElementById(id).click(), id); await settle(page, ms); };
/** Type a size as a user does: focus (the undo snapshot), type, leave. */
const typeSize = async (page, id, value) => {
  await page.evaluate(() => document.querySelector('[aria-controls="tab-front-cover"]').click());
  await page.focus(`#${id}`);
  await setFieldValue(page, `#${id}`, String(value));
  await page.evaluate(() => document.activeElement.blur());
  await settle(page, 500);
};

section('starting sizes', async (page, base, check, covers) => {
  const hint = () => page.evaluate(() => {
    document.querySelector('[aria-controls="tab-front-cover"]').click();
    const el = document.getElementById('cover-header-size-hint');
    return el.getClientRects().length ? el.textContent.trim() : '';
  });
  check(J(await boxes(page)) === '[40,35,25,20]' && await hint() === '', 'bifold: 40 pt shared, 35 / 25 / 20 per line, as before, and no hint', J(await boxes(page)));
  await pick(page, 'trifold');
  check(J(await boxes(page)) === '[20,22,17,14]', 'tri-fold: 20 pt shared, 22 / 17 / 14 per line', J(await boxes(page)));
  check(/tri-fold's.*bifold keeps its own/.test(await hint()), 'tri-fold: a line under the sizes says the bifold keeps its own', await hint());
  await loadBooklist(page, listOf(base, covers, { header: 'One\nTwo\nThree\nFour' }));
  await createCover(page, CLASSIC);
  let bar = await readHeaderBar(page);
  check(J(bar.sizes) === '[22,17,14,14]' && bar.canvasW === 1913, 'they are the sizes drawn, line 4 with line 3\'s', J(bar));
  await toFormat(page, 'bifold');
  bar = await readHeaderBar(page);
  check(J(bar.sizes) === '[35,25,20,20]' && bar.canvasW === 3000, 'and the bifold draws its own', J(bar));
});

// [header, per line?, font, most lines, largest share of the page].
const WOMEN = "Women's History Month\nBiographies and Memoirs\nMarch 2027";
const NOVELAS = 'Novelas en español\npara el verano\nBiblioteca Pública\nJunio y julio';
const HEADERS = [
  ['Staff Picks', true, OSWALD, 1, 0.08], ['Winter Reading', true, OSWALD, 1, 0.08],
  ["Women's History Month", true, OSWALD, 1, 0.08], ['Novelas en español para el verano', true, OSWALD, 2, 0.12],
  ['Winter Reading\nStaff Picks for Cold Nights', true, OSWALD, 2, 0.12], [WOMEN, true, OSWALD, 3, 0.15], [NOVELAS, true, OSWALD, 4, 0.18],
  ['Winter Reading', true, MONTSERRAT, 1, 0.08], ['Novelas en español para el verano', true, MONTSERRAT, 2, 0.12],
  [WOMEN, true, MONTSERRAT, 4, 0.18], [NOVELAS, true, MONTSERRAT, 4, 0.18],
  ['Staff Picks', false, OSWALD, 1, 0.08], ['Winter Reading\nStaff Picks for Cold Nights', false, OSWALD, 2, 0.13],
  [WOMEN, false, OSWALD, 3, 0.17], [NOVELAS, false, OSWALD, 4, 0.22], [WOMEN, false, MONTSERRAT, 5, 0.25],
];
for (const half of [0, 1]) {
  section(`headers ${half + 1}`, async (page, base, check, covers) => {
    for (const [header, perLine, font, most, share] of HEADERS.filter((_, i) => i % 2 === half)) {
      await loadBooklist(page, listOf(base, covers, { header, perLine, font }));
      await createCover(page, CLASSIC);
      const bar = await readHeaderBar(page);
      check(bar.lines.length <= most && bar.share <= share && bar.sideMarginPt >= 3,
        `${J(header)} ${perLine ? 'per line' : 'shared'}, ${font.split("'")[1]}: ${bar.lines.length} lines, ${(bar.share * 100).toFixed(1)}% of the page, ${bar.sideMarginPt.toFixed(0)} pt beside the text`,
        `want at most ${most} lines, ${share * 100}%, at least 3 pt: ${J(bar)}`);
    }
  });
}

section('styled on the bifold', async (page, base, check, covers) => {
  await loadBooklist(page, listOf(base, covers, { format: 'bifold', header: WOMEN, sizes: [60, 50, 30, 18] }));
  await createCover(page, CLASSIC);
  const styles = J((await saveBooklist(page)).styles);
  const src = await frontSrc(page);
  await toFormat(page, 'trifold');
  check(J(await boxes(page)) === '[30,31,20,13]', 'the tri-fold follows 60 and 50 / 30 / 18 in proportion: 30 and 31 / 20 / 13', J(await boxes(page)));
  const s = await saveBooklist(page);
  check(J(bifoldSizes(s)) === '[60,50,30,18]' && ownSizes(s) === J(NONE), 'and saves the bifold\'s, with nothing of its own', J(s.styles.coverTitle));
  await toFormat(page, 'bifold');
  check(J((await saveBooklist(page)).styles) === styles, 'coming back: every header setting is as it was');
  check(await frontSrc(page) === src, 'coming back: the cover is the same, byte for byte');
  await toFormat(page, 'trifold');
  await click(page, 'btn-undo');
  await waitForCoverSize(page, 3000, 4800);
  check(J(await boxes(page)) === '[60,50,30,18]' && await frontSrc(page) === src, 'undoing the switch brings both back too', J(await boxes(page)));
});

section('typed on the tri-fold', async (page, base, check, covers) => {
  await loadBooklist(page, listOf(base, covers, { header: WOMEN }));
  await createCover(page, CLASSIC);
  await typeSize(page, 'line-1-size', 28);
  await page.waitForFunction(() => !document.getElementById('generate-cover-button').disabled);
  await settle(page, 900);
  const bar = await readHeaderBar(page);
  check(bar.sizes[0] === 28 && bar.sizes.includes(17), 'line 1 typed as 28 is drawn at 28, line 2 still at 17', J(bar));
  const own = J({ simple: null, lines: [28, null, null] });
  const still = async (what, want = '[20,28,17,14]') => {
    const s = await saveBooklist(page);
    check(J(await boxes(page)) === want && ownSizes(s) === own && J(bifoldSizes(s)) === '[40,35,25,20]',
      `28 is the tri-fold's own and the bifold's 35 stays, ${what}`, `${J(await boxes(page))} ${ownSizes(s)} ${J(bifoldSizes(s))}`);
  };
  await still('as typed');
  await click(page, 'btn-undo');
  check(J(await boxes(page)) === '[20,22,17,14]' && ownSizes(await saveBooklist(page)) === J(NONE), 'one undo takes it back to 22', J(await boxes(page)));
  await click(page, 'btn-redo');
  await still('after undo and redo');
  await settle(page, 900);
  await reloadDraft(page, { format: 'trifold' });
  await still('after a reload');
  await loadBooklist(page, await saveBooklist(page));
  await still('after saving and loading the file');
  await page.evaluate(() => BooklistApp.enterTourMode());
  check(J(await boxes(page)) === '[20,22,17,14]', 'the tour runs with the tri-fold\'s starting sizes', J(await boxes(page)));
  await page.evaluate(() => BooklistApp.exitTourMode());
  await settle(page, 400);
  await still('after the tour');
  await toFormat(page, 'bifold');
  await still('on the bifold', '[40,35,25,20]');
  await reloadDraft(page);
  await typeSize(page, 'line-1-size', 50);
  await typeSize(page, 'line-2-size', 50);
  await toFormat(page, 'trifold');
  check(J(await boxes(page)) === '[20,28,34,14]', 'bifold lines 1 and 2 at 50: the tri-fold\'s 28 stays and its line 2 follows to 34', J(await boxes(page)));
  await typeSize(page, 'line-1-size', '');
  check(J(await boxes(page)) === '[20,31,34,14]' && ownSizes(await saveBooklist(page)) === J(NONE), 'emptying line 1 makes it follow the bifold again: 31', J(await boxes(page)));
  await typeSize(page, 'line-3-size', 12);
  await click(page, 'reset-clear-content-btn');
  check(J(await boxes(page)) === '[20,31,34,12]', 'clearing the content keeps the sizes', J(await boxes(page)));
  await settle(page, 600);
  await page.evaluate(() => { window.__old = true; });
  await page.evaluate(() => document.getElementById('reset-everything-btn').click());
  await page.waitForFunction(() => !window.__old && typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
  await settle(page, 500);
  const s = await saveBooklist(page);
  await pick(page, 'trifold');
  check(J(bifoldSizes(s)) === '[40,35,25,20]' && ownSizes(s) === J(NONE) && J(await boxes(page)) === '[20,22,17,14]', 'resetting everything goes back to the starting sizes', J(await boxes(page)));
});

section('a file from before 6.3', async (page, base, check, covers) => {
  await loadBooklist(page, listOf(base, covers, { sizes: [40, 50, 25, 20], own: { simple: 33, lines: [33, 33, 33] } }));
  await loadBooklist(page, listOf(base, covers, { sizes: [40, 50, 25, 20], own: undefined }));
  check(J(await boxes(page)) === '[20,31,17,14]', 'follows the bifold\'s sizes, and takes none from the list open before it', J(await boxes(page)));
});

section('without the tri-fold', async (page, base, check, covers) => {
  const own = { simple: 30, lines: [28, null, 12] };
  await loadBooklist(page, listOf(base, covers, { header: 'Staff Picks\nWinter 2027', sizes: [44, 36, 26, 21], own }));
  await reloadDraft(page);
  await createCover(page, CLASSIC);
  const bar = await readHeaderBar(page);
  const s = await saveBooklist(page);
  check(J(await boxes(page)) === '[44,36,26,21]' && J(bar.sizes) === '[36,26]' && bar.canvasW === 3000, 'no ?trifold=1: the bifold\'s sizes show and draw', `${J(await boxes(page))} ${J(bar)}`);
  check(ownSizes(s) === J(own) && J(bifoldSizes(s)) === '[44,36,26,21]', 'and the tri-fold\'s are saved back unchanged', J(s.styles.coverTitle));
  check(await page.evaluate(() => document.getElementById('cover-header-size-hint').hidden), 'and there is no word of the tri-fold by the sizes');
}, '/index.html');

try {
  const todo = queue.slice();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (todo.length) await runSection(todo.shift()); }));
  queue.forEach(({ out }) => console.log(out.join('\n')));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `6.3: ${failures} FAILED` : '6.3: all checks pass');
process.exit(failures ? 1 : 0);
