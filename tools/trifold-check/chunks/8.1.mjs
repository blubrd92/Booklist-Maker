#!/usr/bin/env node
/**
 * Chunk 8.1 acceptance: ready to launch (PLAN.md stage 8). Everything here
 * runs with CONFIG.TRIFOLD_ENABLED on (served, not committed) and no
 * `?trifold=1`, as booklister.org will be, except where it says otherwise.
 *
 *   1. launching shows exactly the page the chunk scripts test: the same
 *      markup as the unlaunched `?trifold=1`; without either, no switch
 *   2. the whole tour, on a computer and a phone, from a tri-fold list that
 *      has everything of its own: every step in the bifold, its target on
 *      screen, its panel inside the window; the tri-fold sentences only
 *      where the switch shows; afterwards the list saves exactly as it was,
 *      Undo included; also when the page is reloaded in the middle
 *   3. a phone at 390 and 360 px, Quick Add to PDF: the switch, 18 titles,
 *      the edit sheet, the fit warning, cover counts, header sizes, all six
 *      layouts, and nothing wider than the screen on the way
 *   4. every control the format added has a name for a screen reader and
 *      works from the keyboard
 *
 * Classic without a header is in 7.1.mjs. Saves out/review/8.1-*.png.
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  LONG_DESCRIPTION, SAMPLE_TITLES, TOOL_DIR, appByline, capturePdf, countPdfPages, jacketCovers, launchBrowser, listState,
  loadBooklist, makeSolidCovers, measurePreviewFit, openApp, readFrontCover, readTitlePanels, saveBooklist, serveRepo, settle,
  waitForCoverSize,
} from '../lib.mjs';

const REVIEW = join(TOOL_DIR, 'out', 'review');
mkdirSync(REVIEW, { recursive: true });
const PLAIN = '/index.html';
const W = 1913, H = 4800;
const NOTES = [/Format switch .* up to 20 titles; it is off during the tour\./, /A tri-fold cover needs 15\./, /A tri-fold cover needs 15 starred titles\./, /On a tri-fold the choices are 15 and 18,/];

const on = await serveRepo(8781, { launched: true });
const off = await serveRepo(8780, { launched: false });
const browser = await launchBrowser();
let failures = 0;
const jobs = [];
const section = (name, run) => jobs.push(async () => {
  const out = [];
  const check = (ok, what, why = '') => { if (!ok) failures++; out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`); };
  try { await run(check); } catch (e) { check(false, `${name}: script error`, String(e && e.stack).split('\n').slice(0, 5).join(' | ')); }
  console.log(out.join('\n'));
});
const J = JSON.stringify;
const formatOf = page => page.evaluate(() => document.getElementById('preview-area').dataset.format);

/* ---------------------------------------------------------------- 1 */
section('launching', async check => {
  const markup = async (served, path) => {
    const { context, page, errors } = await openApp(browser, served.origin, { path });
    const r = await page.evaluate(() => ({
      html: document.body.innerHTML.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'ID').replace(/blank-[\w-]+/g, 'ID'),
      hidden: document.getElementById('format-control').hidden,
      format: document.getElementById('preview-area').dataset.format,
    }));
    await context.close();
    return { ...r, errors };
  };
  const [launched, tried, plain] = [await markup(on, PLAIN), await markup(off, `${PLAIN}?trifold=1`), await markup(off, PLAIN)];
  let at = 0;
  while (at < launched.html.length && launched.html[at] === tried.html[at]) at++;
  check(launched.html === tried.html, 'with the flag on the page is the one ?trifold=1 shows, markup for markup', `${launched.html.slice(at - 60, at + 60)} | ${tried.html.slice(at - 60, at + 60)}`);
  check(!launched.hidden && launched.format === 'bifold', 'a new visitor sees the switch and starts in the bifold', J([launched.hidden, launched.format]));
  check(plain.hidden, 'with the flag off and no ?trifold=1 there is no switch');
  check(![launched, tried, plain].some(r => r.errors.length), 'no page errors on load');
});

/* ---------------------------------------------------------------- 2 */
/** A tri-fold list with everything of its own, its cover drawn, and one step to undo. */
async function fullTrifold(page) {
  const base = await saveBooklist(page);
  const covers = await jacketCovers(page, Array.from({ length: 18 }, (_, i) => [2 / 3, 1, 0.71][i % 3]));
  const [logo, logo3, extra] = await makeSolidCovers(page, ['#246', '#a40', '#383']);
  const s = listState(base, covers, { count: 18, qr: true, logo: true, wrap: false, description: () => 'A short description.', byline: appByline });
  s.ui.descriptionWrap = { bifold: true, trifold: false };
  Object.assign(s.ui, { collageCoverCount: 16, collageCoverCountTrifold: 18, coverTitle: 'Winter\nReads', collageLayout: 'masonry', qrCodeUrl: 'https://example.org/list', qrCodeText: 'Scan me' });
  s.meta.listName = 'My tri-fold';
  s.styles.coverTitle.trifoldSizesPt = { simple: null, lines: [26, null, null] };
  s.images.branding = logo;
  s.images.brandingTrifold = logo3;
  s.extraCollageCovers = [{ id: 'extra-one', coverData: extra }];
  s.books.forEach((b, i) => { b.includeInCollage = i < 18; });
  await loadBooklist(page, s);
  await page.evaluate(() => BooklistApp.generateCoverCollage());
  await waitForCoverSize(page, W, H);
  // One undo step: "By" becomes "Por" on every author line.
  await page.evaluate(() => { document.getElementById('byline-prefix-select').value = 'Por'; document.getElementById('apply-byline-prefix-btn').click(); });
  await settle(page, 700);
}
const savedList = async page => {
  const s = await saveBooklist(page);
  delete s.savedAt;
  return s;
};
const differences = (a, b, at = '') => {
  if (J(a) === J(b)) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [`${at}: ${String(J(a)).slice(0, 60)} -> ${String(J(b)).slice(0, 60)}`];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => differences(a[k], b[k], `${at}.${k}`));
};
/** Take the full tour by its Next button; what every step showed. */
async function takeTour(page, { until = Infinity } = {}) {
  await page.evaluate(() => document.getElementById('tour-button').click());
  await page.waitForFunction(() => document.querySelector('.tour-full-btn'));
  await page.evaluate(() => document.querySelector('.tour-full-btn').click());
  const steps = [];
  let last = '';
  while (steps.length < until) {
    const state = await page.waitForFunction(last => {
      const panel = document.querySelector('.tour-panel');
      if (!document.body.classList.contains('tour-active')) return { done: true };
      const text = panel && panel.querySelector('.tour-panel-message').textContent;
      if (!panel || !panel.classList.contains('visible') || panel.classList.contains('tour-panel-loading') || !text || text === last) return false;
      return { text };
    }, last, { timeout: 30000 }).then(h => h.jsonValue());
    if (state.done) break;
    last = state.text;
    await page.waitForTimeout(450); // the panel's and spotlight's own move
    steps.push(await page.evaluate(() => {
      const rect = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
      const spot = document.querySelector('.tour-spotlight');
      const switchBox = document.querySelector('.format-group');
      return {
        counter: document.querySelector('.tour-step-counter').textContent,
        text: document.querySelector('.tour-panel-message').textContent,
        format: document.getElementById('preview-area').dataset.format,
        switchOff: Array.from(document.querySelectorAll('input[name="booklist-format"]')).every(r => r.disabled),
        panel: rect(document.querySelector('.tour-panel')),
        spot: spot.classList.contains('no-target') ? null : rect(spot),
        switchBox: switchBox.getClientRects().length ? rect(switchBox) : null,
        win: [window.innerWidth, window.innerHeight],
      };
    }));
    if (/Format switch/.test(last)) await page.screenshot({ path: join(REVIEW, `8.1-tour-${(await page.viewportSize()).width}.png`) });
    if (steps.length < until) await page.evaluate(() => document.querySelector('.tour-next-btn').click());
  }
  return steps;
}
async function stubOutside(page) {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route(/openlibrary\.org\//, route => (route.request().url().includes('covers.')
    ? route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png })
    : route.fulfill({ contentType: 'application/json', body: J({ numFound: 2, docs: [1, 2].map(n => ({ key: `/works/OL${n}W`, title: `Discworld ${n}`, author_name: ['Terry Pratchett'], cover_i: n })) }) })));
}

for (const [where, viewport] of [['computer', { width: 1600, height: 1000 }], ['phone', { width: 390, height: 844 }]]) {
  section(`tour, ${where}`, async check => {
    const { context, page, errors } = await openApp(browser, on.origin, { path: PLAIN, viewport });
    await stubOutside(page);
    await fullTrifold(page);
    const before = await savedList(page);
    const firstAuthor = () => page.evaluate(() => document.querySelector('#inside-left-panel .author-field').innerText.slice(0, 4));
    const steps = await takeTour(page);
    check(steps.length >= 30, `${where}: the full tour runs to its end (${steps.length} steps)`, J(steps.map(s => s.counter)));
    check(steps.every(s => s.format === 'bifold' && s.switchOff), `${where}: every step is in the bifold with the switch off`, J(steps.filter(s => s.format !== 'bifold' || !s.switchOff).map(s => s.counter)));
    const out = steps.filter(s => s.panel[0] < 0 || s.panel[1] < 0 || s.panel[2] > s.win[0] || s.panel[3] > s.win[1]);
    check(!out.length, `${where}: every step's panel is inside the window`, J(out.map(s => [s.counter, s.panel])));
    const lost = steps.filter(s => s.spot && (s.spot[2] <= 0 || s.spot[3] <= 0 || s.spot[0] >= s.win[0] || s.spot[1] >= s.win[1] || s.spot[2] - s.spot[0] < 8 || s.spot[3] - s.spot[1] < 8));
    check(!lost.length, `${where}: every spotlight is on screen`, J(lost.map(s => [s.counter, s.spot])));
    check(NOTES.every(n => steps.filter(s => n.test(s.text)).length === 1), `${where}: the four tri-fold sentences each appear once`, J(steps.map(s => s.text).filter(t => /tri-fold/i.test(t))));
    const here = steps.find(s => NOTES[0].test(s.text));
    check(here && here.switchBox && (here.panel[2] <= here.switchBox[0] || here.panel[0] >= here.switchBox[2] || here.panel[3] <= here.switchBox[1] || here.panel[1] >= here.switchBox[3]),
      `${where}: the step about the switch leaves it in view`, J(here && [here.panel, here.switchBox]));
    check(!steps.some(s => /—/.test(s.text)), `${where}: no em dashes`);
    await settle(page, 1200);
    check(await formatOf(page) === 'trifold' && await page.evaluate(() => !document.querySelector('input[name="booklist-format"]').disabled), `${where}: back in the tri-fold, the switch on again`);
    const diff = differences(before, await savedList(page));
    check(!diff.length, `${where}: the list saves exactly as before the tour (titles, stars, both logos, sizes, counts, cover)`, diff.slice(0, 6).join(' | '));
    const kept = await firstAuthor();
    await page.evaluate(() => document.getElementById('btn-undo').click());
    await settle(page, 500);
    const undone = await firstAuthor();
    check(kept === 'Por ' && /^By/.test(undone) && await formatOf(page) === 'trifold', `${where}: Undo still undoes the last change made before the tour`, `${kept} -> ${undone}`);
    check(!errors.length, `${where}: no page errors`, errors.join(' | '));
    await context.close();
  });
}

section('tour, reloaded in the middle', async check => {
  const { context, page, errors } = await openApp(browser, on.origin, { path: PLAIN });
  await stubOutside(page);
  await fullTrifold(page);
  const before = await savedList(page);
  await takeTour(page, { until: 14 });
  page.on('dialog', d => d.accept());
  await page.reload();
  await page.waitForFunction(() => document.getElementById('preview-area').dataset.format === 'trifold', null, { timeout: 10000 }).catch(() => {});
  await settle(page, 1500);
  const diff = differences(before, await savedList(page));
  check(await formatOf(page) === 'trifold' && !diff.length, 'a reload in the middle of the tour brings the tri-fold list back exactly', `${await formatOf(page)} ${diff.slice(0, 5).join(' | ')}`);
  check(!errors.length, 'reload: no page errors', errors.join(' | '));
  await context.close();
});

section('tour, not launched', async check => {
  const { context, page } = await openApp(browser, off.origin, { path: PLAIN });
  await stubOutside(page);
  const steps = await takeTour(page);
  check(steps.length >= 30 && !steps.some(s => /tri-?fold|Format switch/i.test(s.text)), 'with the flag off the tour never mentions the tri-fold', J(steps.map(s => s.text).filter(t => /tri-?fold|Format/i.test(t))));
  await context.close();
});

/* ---------------------------------------------------------------- 3 */
for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
  section(`phone ${viewport.width}`, async check => {
    const at = `${viewport.width} px`;
    const { context, page, errors } = await openApp(browser, on.origin, { path: PLAIN, viewport });
    const view = async v => { await page.click(`.mobile-view-btn[data-view="${v}"]`); await settle(page, 300); };
    const tab = async id => { await page.click(`.tab-btn[aria-controls="${id}"]`); await settle(page, 200); };
    const shot = name => page.screenshot({ path: join(REVIEW, `8.1-phone-${viewport.width}-${name}.png`) });
    /** Shown elements reaching past the right edge of the screen, and controls cut off by their box. */
    const wide = () => page.evaluate(() => {
      const w = window.innerWidth;
      const found = document.documentElement.scrollWidth > w ? [`page ${document.documentElement.scrollWidth}`] : [];
      const roots = [document.querySelector('.toolbar'), document.querySelector('.tab-content.active'), document.querySelector('.modal-overlay:not([style*="none"]) .modal-content')].filter(r => r && r.getClientRects().length);
      roots.forEach(root => root.querySelectorAll('button, input:not([type="file"]), select, textarea, label, .field-hint, .layout-option, .toolbar-fit-warning, p, strong').forEach(el => {
        const r = el.getBoundingClientRect();
        const cs = window.getComputedStyle(el);
        if (r.width < 2 || cs.visibility === 'hidden' || cs.opacity === '0') return;
        if (r.right > w + 0.5 || r.left < -0.5) found.push(`${el.tagName.toLowerCase()}#${el.id || el.className} ${Math.round(r.left)}-${Math.round(r.right)}`);
      }));
      return [...new Set(found)].slice(0, 5);
    });
    const spots = [];
    const fits = async what => { const f = await wide(); if (f.length) spots.push(`${what}: ${f.join(', ')}`); };

    // The switch, then 18 titles by Quick Add.
    await view('preview');
    await fits('Preview');
    await page.click('.format-option:has(input[value="trifold"])');
    await settle(page, 300);
    check(await formatOf(page) === 'trifold', `${at}: tapping Tri-fold switches the sheet`);
    await view('edit');
    await page.click('#quickAddBtn');
    await page.click('#quick-add-tab-multi');
    await fits('Quick Add');
    const covers = await jacketCovers(page, Array.from({ length: 18 }, (_, i) => [2 / 3, 1, 0.71, 4 / 3][i % 4]));
    await page.evaluate(rows => { const t = document.getElementById('quick-add-multi-text'); t.value = rows; t.dispatchEvent(new window.Event('input', { bubbles: true })); },
      covers.map((c, i) => [...SAMPLE_TITLES[i % SAMPLE_TITLES.length], c].join('\t')).join('\n'));
    await page.click('#quick-add-submit-btn');
    await settle(page, 1500);
    const counts = Object.values(await readTitlePanels(page)).map(p => p.length);
    const badge = await page.evaluate(() => document.querySelector('.mobile-view-btn[data-view="preview"]').getAttribute('aria-label'));
    check(J(counts) === '[4,4,4,4,2]' && /18 titles/.test(badge), `${at}: 18 pasted titles fill the five panels, and the Preview button counts them`, `${J(counts)} ${badge}`);

    // The sheet, and a panel made too full with it.
    await view('preview');
    const fit = await measurePreviewFit(page);
    check(fit.scrollWidth === fit.clientWidth && !fit.overflow.length, `${at}: both pages fit the screen, no sideways scroll`, J([fit.scrollWidth, fit.clientWidth, fit.overflow.slice(0, 3)]));
    await shot('preview');
    for (let i = 0; i < 4; i++) {
      await page.locator('#inside-middle-panel .list-item').nth(i).locator('.list-item-details').click();
      await settle(page, 150);
      if (!i) {
        const s = await page.evaluate(() => [document.getElementById('book-edit-position').textContent, document.getElementById('book-edit-star-btn').textContent.trim()]);
        check(s[0] === '5 of 18', `${at}: the middle panel's first title opens the sheet at "5 of 18"`, J(s));
        await fits('edit sheet');
        await shot('sheet');
      }
      await page.evaluate(t => { const f = document.getElementById('book-edit-description'); f.value = t; f.dispatchEvent(new window.Event('input', { bubbles: true })); }, `${LONG_DESCRIPTION} ${LONG_DESCRIPTION}`);
      await page.click('#book-edit-save-btn');
      await settle(page, 200);
    }
    await settle(page, 700);
    const warning = await page.evaluate(() => { const w = document.getElementById('fit-warning'); return w.hidden ? '' : w.innerText.trim(); });
    check(/inside middle/.test(warning), `${at}: a panel made too full is named in a full sentence ("${warning}")`, warning);
    await fits('fit warning');
    await shot('warning');

    // The cover: sizes, counts, all six layouts.
    await view('edit');
    await tab('tab-front-cover');
    await page.fill('#cover-title-input', "Women's History Month\nStaff Picks");
    await settle(page, 300);
    const sizes = await page.evaluate(() => ({ v: [1, 2, 3].map(n => document.getElementById(`line-${n}-size`).value), hint: document.getElementById('cover-header-size-hint').innerText }));
    check(J(sizes.v) === '["22","17","14"]' && /tri-fold/.test(sizes.hint), `${at}: the header sizes are the tri-fold's 22 / 17 / 14, and say so`, J(sizes));
    await fits('Front Cover tab');
    const radios = await page.evaluate(() => Array.from(document.querySelectorAll('input[name="collage-cover-count"]')).map(r => `${r.value}${r.checked ? '*' : ''}`));
    check(J(radios) === '["15*","18"]', `${at}: 15 and 18 covers are offered, 15 chosen`, J(radios));
    const drawn = [];
    let src = '';
    for (const layout of ['classic', 'honeycomb', 'jigsaw', 'masonry', 'staggered', 'tilted']) {
      await page.click(`.layout-option[data-layout="${layout}"]`);
      if (layout === 'masonry') { await page.click('.collage-cover-count-option:has(input[value="18"])'); await settle(page, 300); }
      await page.click('#generate-cover-button');
      await page.waitForFunction(src => { const i = document.querySelector('#front-cover-uploader img'); return i.src !== src && i.src.startsWith('data:image/jpeg') && i.naturalWidth === 1913; }, src, { timeout: 20000 });
      await settle(page, 700);
      const c = await readFrontCover(page);
      src = c.src;
      drawn.push(c.generated && c.img && c.img.naturalW === W && c.img.naturalH === H ? layout : `${layout} FAILED`);
      await fits(`${layout} settings`);
    }
    const stars = (await saveBooklist(page)).books.filter(b => b.includeInCollage).length;
    check(!drawn.some(d => /FAILED/.test(d)) && stars === 18, `${at}: Create Cover draws all six layouts, three at 15 covers and three at 18`, `${J(drawn)} ${stars} stars`);
    await shot('cover-tab');
    for (const id of ['tab-search', 'tab-text-styling', 'tab-back-cover']) { await tab(id); await fits(id); }
    check(!spots.length, `${at}: nothing is wider than the screen in either view, any tab, Quick Add, the sheet or the warning`, spots.join(' | '));

    // The PDF.
    const { pdfBytes, pages } = await capturePdf(page);
    check(countPdfPages(pdfBytes) === 2 && Object.keys(pages).length === 2, `${at}: Generate PDF saves a two-page tri-fold`, `${countPdfPages(pdfBytes)}`);
    check(!errors.length, `${at}: no page errors`, errors.join(' | '));
    await context.close();
  });
}

/* ---------------------------------------------------------------- 4 */
section('names and keyboard', async check => {
  const { context, page, errors } = await openApp(browser, on.origin, { path: PLAIN });
  const focused = () => page.evaluate(() => { const e = document.activeElement; return e.value || e.id; });
  await page.focus('#list-name-input');
  await page.keyboard.press('Tab');
  check(await focused() === 'bifold', 'Tab goes from the list name to the format switch', await focused());
  await page.keyboard.press('ArrowRight');
  await settle(page, 300);
  const ring = await page.evaluate(() => { const c = window.getComputedStyle(document.activeElement.nextElementSibling); return `${c.outlineStyle} ${c.outlineWidth} ${c.outlineOffset}`; });
  check(await formatOf(page) === 'trifold' && await focused() === 'trifold' && ring === 'solid 2px -4px', 'the arrow key switches to the tri-fold, keeps focus there and shows a ring inside the button', `${await focused()} ${ring}`);

  const base = await saveBooklist(page);
  const covers = await jacketCovers(page, [2 / 3, 1]);
  const [logo] = await makeSolidCovers(page, ['#246']);
  const s = listState(base, covers, { count: 18, qr: true, logo: true, description: () => 'Short.', byline: appByline });
  s.images.branding = logo;
  await loadBooklist(page, s);
  await page.evaluate(() => document.querySelector('.tab-btn[aria-controls="tab-front-cover"]').click());
  const has = async (role, name, within = page) => within.getByRole(role, { name, exact: true }).count();
  const group = page.getByRole('radiogroup', { name: 'Format:' });
  check(await has('radio', 'Bifold', group) === 1 && await has('radio', 'Tri-fold', group) === 1, 'the switch is a "Format" group of two radio buttons, Bifold and Tri-fold');
  check(await has('radio', '15') === 1 && await has('radio', '18') === 1, 'the cover count buttons are radio buttons named 15 and 18');
  for (const name of ['Flap titles', 'Back cover titles', 'Inside left panel titles', 'Inside middle panel titles', 'Inside right panel titles']) check(await has('list', name) === 1, `the list "${name}" has its name`);
  const logoBox = await page.evaluate(() => {
    const u = document.getElementById('branding-uploader');
    const d = document.getElementById(u.getAttribute('aria-describedby'));
    return { name: u.getAttribute('aria-label'), described: d ? d.innerText.replace(/\s+/g, ' ') : null };
  });
  check(/Upload library branding image/.test(logoBox.name) && /Showing the bifold logo\. Click to upload a tri-fold one/.test(logoBox.described), 'the logo box says it is showing the bifold logo', J(logoBox));
  await page.evaluate(() => document.querySelector('.tab-btn[aria-controls="tab-text-styling"]').click());
  const wrap = page.getByRole('checkbox', { name: 'Wrap under the cover' });
  const was = await wrap.isChecked();
  await wrap.focus();
  await page.keyboard.press('Space');
  check(was && !(await wrap.isChecked()) && await page.locator('.list-item.wraps-description').count() === 0, '"Wrap under the cover" is a named checkbox and Space turns it off');
  await page.click('.format-option:has(input[value="bifold"])');
  check(await page.evaluate(() => !document.getElementById('branding-uploader').hasAttribute('aria-describedby')), 'the bifold\'s logo box carries no such description');
  const said = await page.evaluate(() => ['fit-status', 'reorder-status'].map(id => document.getElementById(id).getAttribute('aria-live')));
  check(said.every(v => v === 'polite'), 'the fit warning and a moved title are announced', J(said));
  check(!errors.length, 'names and keyboard: no page errors', errors.join(' | '));
  await context.close();
});

try {
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
} finally {
  await browser.close();
  on.server.close();
  off.server.close();
}
console.log(failures ? `8.1: ${failures} FAILED` : '8.1: all checks pass');
process.exit(failures ? 1 : 0);
