#!/usr/bin/env node
/**
 * Chunk 8.1 acceptance: ready to launch (PLAN.md stage 8). Everything here
 * runs with CONFIG.TRIFOLD_ENABLED on (served, not committed) and no
 * `?trifold=1`, as booklister.org will be, except where it says otherwise.
 *
 *   1. launching shows exactly the page the chunk scripts test: the same
 *      markup as the unlaunched `?trifold=1`; without either, no switch
 *   2. the tour reloaded in the middle brings a tri-fold list back exactly;
 *      where the tri-fold is not offered, the tour never mentions it (every
 *      step in both formats is 10.2.mjs)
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
  LONG_DESCRIPTION, SAMPLE_TITLES, TOOL_DIR, appByline, capturePdf, countPdfPages, jacketCovers, launchBrowser, listDifferences,
  listState, loadBooklist, loadFullList, makeSolidCovers, measurePreviewFit, openApp, readFrontCover, readTitlePanels, saveBooklist,
  savedList, serveRepo, settle, stubTourLookups, takeTour,
} from '../lib.mjs';

const REVIEW = join(TOOL_DIR, 'out', 'review');
mkdirSync(REVIEW, { recursive: true });
const PLAIN = '/index.html';
const W = 1913, H = 4800;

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
section('tour, reloaded in the middle', async check => {
  const { context, page, errors } = await openApp(browser, on.origin, { path: PLAIN });
  await stubTourLookups(page);
  await loadFullList(page);
  const before = await savedList(page);
  await takeTour(page, { until: 14 });
  page.on('dialog', d => d.accept());
  await page.reload();
  await page.waitForFunction(() => document.getElementById('preview-area').dataset.format === 'trifold', null, { timeout: 10000 }).catch(() => {});
  await settle(page, 1500);
  const diff = listDifferences(before, await savedList(page));
  check(await formatOf(page) === 'trifold' && !diff.length, 'a reload in the middle of the tour brings the tri-fold list back exactly', `${await formatOf(page)} ${diff.slice(0, 5).join(' | ')}`);
  check(!errors.length, 'reload: no page errors', errors.join(' | '));
  await context.close();
});

section('tour, not launched', async check => {
  const { context, page } = await openApp(browser, off.origin, { path: PLAIN });
  await stubTourLookups(page);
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
