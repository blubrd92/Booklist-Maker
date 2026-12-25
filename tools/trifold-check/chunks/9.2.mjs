#!/usr/bin/env node
/**
 * Chunk 9.2 acceptance: each format keeps its own list text styles (PLAN.md
 * 9.2; decision A45). "Boxes" are the Title, Author and Description boxes of
 * the Text & Styling tab; every check of them also reads the type the list
 * itself is set in.
 *
 *   1. the boxes start at each format's CONFIG.FORMATS listStyles (bifold
 *      Georgia 13, Calibri bold 12, Calibri 11); a line under them says
 *      whose they are, on the tri-fold only
 *   2. changed on the bifold: font, color, bold and italic carry to the
 *      tri-fold, sizes do not, and coming back gives the same settings
 *   3. changed on the tri-fold: the bifold keeps its own, and the change
 *      survives undo, redo, a reload, Save and Load, the tour, a visit to
 *      the bifold and "Clear content"; Reset drops it
 *   4. an emptied size or a value set back follows again; a value set there
 *      stays when the bifold comes to match it
 *   5. a file from before 9.2 opens as the bifold's, in either format
 *   6. without ?trifold=1 the bifold's show, and the tri-fold's are saved
 *      back unchanged
 *   7. the tri-fold's bold titles (O23): an untouched bifold's stay regular;
 *      turned off there, they stay off through a switch, undo, a reload, Save
 *      and Load, whatever the bifold's do
 *   8. other starting styles (a new pick of type) need only CONFIG
 */

import {
  bookEntry, launchBrowser, loadBooklist, readListStyleBoxes, reloadDraft, runSections, saveBooklist, serveRepo, setFieldValue, settle,
} from '../lib.mjs';

const J = JSON.stringify;
const type = (font, sizePt, bold = false, more = {}) => ({ font, sizePt, color: '#000000', bold, italic: false, ...more });
const GEORGIA = "'Georgia', serif", CALIBRI = "'Calibri', sans-serif", OSWALD = "'Oswald', sans-serif";
const LATO = "'Lato', sans-serif", ROBOTO = "'Roboto', sans-serif";
const BIFOLD = { title: type(GEORGIA, 13), author: type(CALIBRI, 12, true), desc: type(CALIBRI, 11) };
const KEYS = Object.keys(BIFOLD);
const FIELDS = { title: '.title-field', author: '.author-field', desc: '.description-field' };
const NONE = { title: {}, author: {}, desc: {} };
/** `styles` with some changed: { title: { sizePt: 20 } }. */
const withStyles = (styles, changes) => Object.fromEntries(KEYS.map(k => [k, { ...styles[k], ...changes[k] }]));

const { server, origin } = await serveRepo(8803);
const browser = await launchBrowser();

/** The type the list's first title is set in, in the boxes' terms, on every panel that shows titles. */
const readPage = page => page.evaluate(fields => {
  const blocks = [...document.querySelectorAll('#preview-area .list-item')].filter(b => b.getClientRects().length && /^T\d/.test(b.querySelector('.title-field').innerText.trim()));
  const read = el => {
    const cs = window.getComputedStyle(el);
    const hex = '#' + cs.color.match(/\d+/g).slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('');
    return { font: cs.fontFamily.replace(/["']/g, ''), sizePt: Math.round(parseFloat(cs.fontSize) * 7.5) / 10, color: hex, bold: Number(cs.fontWeight) >= 600, italic: cs.fontStyle === 'italic' };
  };
  const seen = blocks.map(b => JSON.stringify(Object.fromEntries(Object.entries(fields).map(([k, sel]) => [k, read(b.querySelector(sel))]))));
  return new Set(seen).size === 1 ? JSON.parse(seen[0]) : seen;
}, FIELDS);
/** Whether the boxes and the list both show `want`; the difference if not. */
async function showing(page, want) {
  const boxes = await readListStyleBoxes(page);
  const onPage = await readPage(page);
  const plain = withStyles(want, Object.fromEntries(KEYS.map(k => [k, { font: want[k].font.replace(/["']/g, '') }])));
  return J(boxes) === J(want) && J(onPage) === J(plain) ? '' : `want ${J(want)}, boxes ${J(boxes)}, list ${J(onPage)}`;
}
const shows = async (check, page, want, what) => { const diff = await showing(page, want); check(!diff, what, diff); };
const bifoldOf = state => Object.fromEntries(KEYS.map(k => [k, Object.fromEntries(Object.keys(BIFOLD[k]).map(f => [f, state.styles[k][f]]))]));
const ownOf = state => state.styles.trifoldListStyles;
const startOf = page => page.evaluate(() => window.CONFIG.FORMATS.trifold.listStyles);
const hint = page => page.evaluate(() => {
  document.querySelector('[aria-controls="tab-text-styling"]').click();
  const el = document.getElementById('list-styles-format-hint');
  return el.getClientRects().length ? el.textContent.trim() : '';
});

/** Six titles in a list, with styles changed as the bifold's and as the tri-fold's own (undefined: a file from before 9.2). */
function listOf(base, { format = 'trifold', styles = {}, own = NONE } = {}) {
  const s = JSON.parse(J(base));
  Object.assign(s.ui, { format, showQr: false, showBranding: false });
  s.books = s.books.map((b, i) => (i < 6 ? { ...bookEntry(i, { title: `T${i + 1}` }), description: 'A short description.' } : b));
  KEYS.forEach(k => Object.assign(s.styles[k], styles[k]));
  s.styles.trifoldListStyles = own;
  if (own === undefined) delete s.styles.trifoldListStyles;
  return s;
}
const pick = async (page, format) => {
  await page.locator(`.format-option:has(input[value="${format}"])`).click();
  await settle(page, 250);
};
const click = async (page, id, ms = 300) => { await page.evaluate(id => document.getElementById(id).click(), id); await settle(page, ms); };
/** Work a box's control as a user does: focus it (the undo snapshot), change it, leave. */
const setBox = async (page, key, control, value) => {
  await page.evaluate(() => document.querySelector('[aria-controls="tab-text-styling"]').click());
  const selector = `[data-style-group="${key}"] ${control}`;
  await page.focus(selector);
  await setFieldValue(page, selector, String(value));
  await page.evaluate(() => document.activeElement.blur());
  await settle(page, 100);
};
const press = async (page, key, kind) => {
  await page.evaluate(() => document.querySelector('[aria-controls="tab-text-styling"]').click());
  await page.click(`[data-style-group="${key}"] .${kind}-toggle`);
};
/** Choose a font in the custom dropdown, hovering another on the way (it previews on the list). */
const pickFont = async (page, key, over, font) => {
  await page.evaluate(() => document.querySelector('[aria-controls="tab-text-styling"]').click());
  const box = page.locator(`[data-style-group="${key}"] .custom-font-dropdown`);
  await box.locator('.custom-font-dropdown-trigger').click();
  await box.locator(`[data-value="${over}"]`).first().hover();
  await box.locator(`[data-value="${font}"]`).first().click();
  await settle(page, 100);
};

const sections = [];
const section = (name, run) => sections.push({ name, run });

section('starting styles', async (page, base, check) => {
  const start = await startOf(page);
  await loadBooklist(page, listOf(base, { format: 'bifold' }));
  await shows(check, page, BIFOLD, 'bifold: Georgia 13, Calibri bold 12, Calibri 11, as before');
  check(await hint(page) === '', 'bifold: no line about formats');
  const place = () => page.evaluate(() => ['title', 'author', 'desc'].map(k => document.querySelector(`[data-style-group="${k}"]`).getBoundingClientRect().top));
  const before = await place();
  await pick(page, 'trifold');
  await shows(check, page, start, `tri-fold: its own starting styles (${KEYS.map(k => `${start[k].font.split("'")[1]} ${start[k].sizePt}`).join(', ')})`);
  check(/tri-fold's.*bifold keeps its own/.test(await hint(page)), 'tri-fold: a line under the boxes says the bifold keeps its own', await hint(page));
  check(J(await place()) === J(before), 'and the boxes stay where they were', `${J(before)} ${J(await place())}`);
  const s = await saveBooklist(page);
  check(J(bifoldOf(s)) === J(BIFOLD) && J(ownOf(s)) === J(NONE), 'saved: the bifold\'s, and nothing of the tri-fold\'s own', J(s.styles));
});

section('changed on the bifold', async (page, base, check) => {
  const start = await startOf(page);
  await loadBooklist(page, listOf(base, { format: 'bifold' }));
  await pickFont(page, 'title', LATO, ROBOTO);
  await setBox(page, 'title', '.font-size-input', 18);
  await setBox(page, 'author', '.color-picker', '#aa0000');
  await setBox(page, 'desc', '.font-size-input', 14);
  await press(page, 'desc', 'bold');
  await press(page, 'desc', 'italic');
  const changed = withStyles(BIFOLD, { title: { font: ROBOTO, sizePt: 18 }, author: { color: '#aa0000' }, desc: { sizePt: 14, bold: true, italic: true } });
  await shows(check, page, changed, 'the bifold shows its changes');
  const styles = J((await saveBooklist(page)).styles);
  await pick(page, 'trifold');
  await shows(check, page, withStyles(start, { title: { font: ROBOTO }, author: { color: '#aa0000' }, desc: { bold: true, italic: true } }),
    'the tri-fold takes the font, color, bold and italic, and keeps its own sizes');
  check(J((await saveBooklist(page)).styles) === styles, 'saving there changes no style');
  await pick(page, 'bifold');
  await shows(check, page, changed, 'coming back: the bifold as it was');
  check(J((await saveBooklist(page)).styles) === styles, 'and every saved style too');
  await pick(page, 'trifold');
  await click(page, 'btn-undo');
  await shows(check, page, changed, 'undoing the switch brings them back too');
});

section('changed on the tri-fold', async (page, base, check) => {
  const start = await startOf(page);
  await loadBooklist(page, listOf(base));
  await pickFont(page, 'title', LATO, ROBOTO);
  await setBox(page, 'title', '.font-size-input', 15);
  await setBox(page, 'author', '.font-size-input', 9);
  await setBox(page, 'author', '.color-picker', '#0044cc');
  const beforeItalic = await readListStyleBoxes(page);
  await press(page, 'desc', 'italic');
  const own = { title: { font: ROBOTO, sizePt: 15 }, author: { sizePt: 9, color: '#0044cc' }, desc: { italic: true } };
  const want = withStyles(start, own);
  const still = async (what, shown = want) => {
    await shows(check, page, shown, `the tri-fold's changes, ${what}`);
    const s = await saveBooklist(page);
    check(J(ownOf(s)) === J(own) && J(bifoldOf(s)) === J(BIFOLD), `only they are saved as its own, the bifold's as they were, ${what}`, J(s.styles));
  };
  await still('as made');
  await click(page, 'btn-undo');
  await shows(check, page, beforeItalic, 'one undo takes back the italic only');
  await click(page, 'btn-undo');
  await click(page, 'btn-undo');
  await click(page, 'btn-redo');
  await click(page, 'btn-redo');
  await click(page, 'btn-redo');
  await still('after undo and redo');
  await pick(page, 'bifold');
  await still('on a visit to the bifold', BIFOLD);
  await setBox(page, 'title', '.font-size-input', 20);
  await click(page, 'btn-undo');
  await pick(page, 'trifold');
  await still('back from it');
  await reloadDraft(page, { format: 'trifold' });
  await still('after a reload');
  const file = await saveBooklist(page);
  await loadBooklist(page, listOf(base));
  await shows(check, page, start, 'a list without any takes none of them over');
  await loadBooklist(page, file);
  await still('after saving and loading the file');
  await page.evaluate(() => BooklistApp.enterTourMode());
  check(J(await readListStyleBoxes(page)) === J(start), 'the tour runs with the tri-fold\'s starting styles', J(await readListStyleBoxes(page)));
  await page.evaluate(() => BooklistApp.exitTourMode());
  await settle(page, 400);
  await still('after the tour');
  await click(page, 'reset-clear-content-btn');
  check(J(await readListStyleBoxes(page)) === J(want), 'clearing the content keeps them', J(await readListStyleBoxes(page)));
  await settle(page, 600);
  await page.evaluate(() => { window.__old = true; document.getElementById('reset-everything-btn').click(); });
  await page.waitForFunction(() => !window.__old && typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
  await settle(page, 400);
  await pick(page, 'trifold');
  check(J(await readListStyleBoxes(page)) === J(start), 'resetting everything goes back to the starting styles', J(await readListStyleBoxes(page)));
});

section('bold titles', async (page, base, check) => {
  const start = await startOf(page);
  check(start.title.bold && !BIFOLD.title.bold, 'the tri-fold\'s titles start bold, the bifold\'s regular', J(start.title));
  await loadBooklist(page, listOf(base, { format: 'bifold' }));
  await pick(page, 'trifold');
  await shows(check, page, start, 'a bifold whose title was never touched gives bold titles on the tri-fold');
  await pick(page, 'bifold');
  await shows(check, page, BIFOLD, 'and keeps its own regular');
  await pick(page, 'trifold');
  await press(page, 'title', 'bold');
  const off = withStyles(start, { title: { bold: false } });
  const own = { ...NONE, title: { bold: false } };
  const still = async what => {
    await shows(check, page, off, `bold turned off on the tri-fold ${what}`);
    const s = await saveBooklist(page);
    check(J(ownOf(s)) === J(own) && !s.styles.title.bold, `and is saved as its own, ${what}`, J(s.styles));
  };
  await still('goes off');
  await click(page, 'btn-undo');
  await shows(check, page, start, 'one undo brings it back');
  await click(page, 'btn-redo');
  await still('stays off after a redo');
  await pick(page, 'bifold');
  await shows(check, page, BIFOLD, 'the bifold is unchanged');
  await pick(page, 'trifold');
  await still('stays off after a visit to the bifold');
  await pick(page, 'bifold');
  await click(page, 'btn-undo');
  await still('stays off after undoing a switch');
  await reloadDraft(page, { format: 'trifold' });
  await still('stays off after a reload');
  const file = await saveBooklist(page);
  await loadBooklist(page, listOf(base));
  await shows(check, page, start, 'another list opened meanwhile is bold');
  await loadBooklist(page, file);
  await still('stays off after saving and loading the file');
  await pick(page, 'bifold');
  await press(page, 'title', 'bold');
  await pick(page, 'trifold');
  await shows(check, page, off, 'and stays off when the bifold\'s titles are made bold');
});

section('following again', async (page, base, check) => {
  const start = await startOf(page);
  await loadBooklist(page, listOf(base, { styles: { title: { font: ROBOTO } }, own: { title: { font: LATO, sizePt: 16 }, author: { bold: !start.author.bold }, desc: {} } }));
  const want = withStyles(start, { title: { font: LATO, sizePt: 16 }, author: { bold: !start.author.bold } });
  await shows(check, page, want, 'a font set on the tri-fold beats the one set on the bifold');
  await page.evaluate(() => {
    const box = document.querySelector('[data-style-group="title"] .font-size-input');
    box.value = '';
    box.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const emptied = await readPage(page);
  check(emptied.title.sizePt === start.title.sizePt, 'a size box being emptied prints at the starting size meanwhile', J(emptied.title));
  await setBox(page, 'title', '.font-size-input', '');
  await shows(check, page, withStyles(want, { title: { sizePt: start.title.sizePt } }), 'and shows it once left');
  await press(page, 'author', 'bold');
  await pickFont(page, 'title', OSWALD, ROBOTO);
  const back = withStyles(start, { title: { font: ROBOTO } });
  await shows(check, page, back, 'bold and the font set back');
  check(J(ownOf(await saveBooklist(page))) === J(NONE), 'leave nothing of the tri-fold\'s own', J(ownOf(await saveBooklist(page))));
  await pickFont(page, 'title', OSWALD, LATO);
  await pick(page, 'bifold');
  await pickFont(page, 'title', OSWALD, LATO);
  await pick(page, 'trifold');
  await pick(page, 'bifold');
  await pickFont(page, 'title', LATO, OSWALD);
  await pick(page, 'trifold');
  await shows(check, page, withStyles(start, { title: { font: LATO } }), 'a font set on the tri-fold stays its own after the bifold matched it for a while');
});

section('a file from before 9.2', async (page, base, check) => {
  const start = await startOf(page);
  const styles = { title: { font: ROBOTO, sizePt: 17 }, author: { sizePt: 10, bold: false } };
  const bifold = withStyles(BIFOLD, styles);
  await loadBooklist(page, listOf(base, { own: { title: { sizePt: 30 }, author: { italic: true }, desc: { font: LATO } } }));
  await loadBooklist(page, listOf(base, { format: 'bifold', styles, own: undefined }));
  await shows(check, page, bifold, 'saved on the bifold: opens as it did');
  await pick(page, 'trifold');
  const trifold = withStyles(start, { title: { font: ROBOTO }, author: { bold: false } });
  await shows(check, page, trifold, 'the tri-fold then starts from its own sizes, and takes nothing from the list open before it');
  await loadBooklist(page, listOf(base, { styles, own: undefined }));
  await shows(check, page, trifold, 'saved on the tri-fold: the same');
  const s = await saveBooklist(page);
  check(J(bifoldOf(s)) === J(bifold) && J(ownOf(s)) === J(NONE), 'and its saved styles stay the bifold\'s', J(s.styles));
  // A size box left empty is saved as null, and keeps the size of the list open before it.
  await loadBooklist(page, listOf(base, { own: { ...NONE, title: { sizePt: 30 } } }));
  await loadBooklist(page, listOf(base, { styles: { title: { sizePt: null } }, own: undefined }));
  check(J(bifoldOf(await saveBooklist(page))) === J(BIFOLD), 'a size saved empty falls back to the bifold\'s, never to one of the tri-fold\'s', J(await saveBooklist(page)));
});

section('other starting styles', async (page, base, check) => {
  const chosen = { title: type(LATO, 12), author: type(ROBOTO, 10), desc: type(GEORGIA, 9) };
  await page.evaluate(chosen => { window.CONFIG.FORMATS.trifold.listStyles = chosen; }, chosen);
  await loadBooklist(page, listOf(base, { format: 'bifold' }));
  await shows(check, page, BIFOLD, 'Lato 12, Roboto 10 and Georgia 9 for the tri-fold: the bifold stays');
  await pick(page, 'trifold');
  await shows(check, page, chosen, 'the tri-fold shows them, authors not bold');
  await press(page, 'author', 'bold');
  check(J(ownOf(await saveBooklist(page))) === J({ ...NONE, author: { bold: true } }), 'bold turned on there is its own', J(ownOf(await saveBooklist(page))));
  await loadBooklist(page, listOf(base, { styles: { author: { font: LATO, sizePt: 14 } } }));
  await shows(check, page, withStyles(chosen, { author: { font: LATO } }), 'a font chosen on the bifold still carries, at the tri-fold\'s size and weight');
});

section('the QR text box', async (page, base, check) => {
  const read = () => page.evaluate(() => {
    const q = document.querySelector('[data-style-group="qr"]');
    return JSON.stringify([q.querySelector('.font-select').value, ...[...q.querySelectorAll('.font-size-input')].map(i => i.value), q.querySelector('.align-toggle.active').dataset.align]);
  });
  await loadBooklist(page, listOf(base, { format: 'bifold', styles: {} }));
  await setFieldValue(page, '[data-style-group="qr"] .font-size-input', '10');
  await setFieldValue(page, '#qr-line-spacing', '1.1');
  const set = await read();
  await pick(page, 'trifold');
  check(await read() === set && JSON.parse(set)[1] === '10', 'is one setting for both formats, as before', `${set} ${await read()}`);
});

const without = [{
  name: 'without the tri-fold',
  run: async (page, base, check) => {
    const own = { title: { font: LATO, sizePt: 15 }, author: { bold: false }, desc: { color: '#0044cc' } };
    const styles = { title: { sizePt: 14 } };
    await loadBooklist(page, listOf(base, { styles, own }));
    await reloadDraft(page);
    await shows(check, page, withStyles(BIFOLD, styles), 'no ?trifold=1: the bifold\'s styles show');
    await press(page, 'desc', 'bold');
    const s = await saveBooklist(page);
    check(J(ownOf(s)) === J(own) && J(bifoldOf(s)) === J(withStyles(BIFOLD, { ...styles, desc: { bold: true } })), 'and the tri-fold\'s are saved back unchanged', J(s.styles));
    check(await hint(page) === '' && await page.evaluate(() => document.getElementById('list-styles-format-hint').hidden), 'and there is no word of the tri-fold by the boxes');
  },
}];

let failures = 0;
try {
  failures += (await Promise.all([
    runSections(browser, origin, sections, { atOnce: 4 }),
    runSections(browser, origin, without, { path: '/index.html' }),
  ])).reduce((a, b) => a + b, 0);
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `9.2: ${failures} FAILED` : '9.2: all checks pass');
process.exit(failures ? 1 : 0);
