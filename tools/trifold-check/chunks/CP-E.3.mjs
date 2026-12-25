#!/usr/bin/env node
/**
 * Checkpoint E, change 3 (PLAN.md CP-E.3; decision A41): the page holds
 * still.
 *   1. text pasted into a title's description, first and last in a panel,
 *      both formats: the sheet does not move on screen
 *   2. a first visit with the drag and QR libraries slow to arrive: the
 *      empty title boxes are there at once, and nothing moves or changes
 *      size when app.js draws the real ones
 */

import {
  LONG_DESCRIPTION, SAMPLE_DESCRIPTIONS, appByline, launchBrowser, listState, loadBooklist, openApp, saveBooklist, serveRepo, settle, shapedCovers,
} from '../lib.mjs';

const J = JSON.stringify;
let failures = 0;
const check = (ok, what, why = '') => {
  if (!ok) failures++;
  console.log(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
};
const { server, origin } = await serveRepo(8794);
const browser = await launchBrowser();

/** Every place the two pages were at, in paint order, from now on. */
const watchSheet = page => page.evaluate(() => {
  const seen = window.__sheet = [];
  const top = id => Math.round(document.getElementById(id).getBoundingClientRect().top);
  const look = () => {
    const now = `${top('print-page-1')},${top('print-page-2')}`;
    if (seen[seen.length - 1] !== now) seen.push(now);
    if (window.__sheet === seen) window.requestAnimationFrame(look);
  };
  look();
});

async function pasting(format, count) {
  const { page, context, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1', viewport: { width: 1440, height: 900 } });
  const base = await saveBooklist(page);
  // On the bifold a box has room for any one description, so it is given one twice as long.
  const text = format === 'bifold' ? `${LONG_DESCRIPTION} ${LONG_DESCRIPTION} ${LONG_DESCRIPTION}` : LONG_DESCRIPTION;
  await loadBooklist(page, listState(base, await shapedCovers(page), { format, count, description: i => SAMPLE_DESCRIPTIONS[i % 2], byline: appByline }));
  await settle(page);
  const last = format === 'bifold' ? 4 : 3;
  for (const n of [0, 1, last]) {
    const field = page.locator('#inside-left-panel .list-item .description-field').nth(n);
    await field.scrollIntoViewIfNeeded();
    await field.click();
    await page.keyboard.press('Control+a');
    await page.waitForTimeout(200);
    const height = () => field.evaluate(el => el.closest('.list-item').offsetHeight);
    const before = await height();
    await watchSheet(page);
    await page.evaluate(t => {
      const data = new window.DataTransfer();
      data.setData('text/plain', t);
      document.activeElement.dispatchEvent(new window.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, text);
    await page.waitForTimeout(900); // past the text-fit check
    const places = await page.evaluate(() => { const s = window.__sheet; window.__sheet = null; return s; });
    const grew = await height() - before;
    check(places.length === 1, `${format}, ${count ? 'full' : 'empty'}: title ${n + 1} grows ${grew} px, the sheet stays put`, J(places));
  }
  check(!errors.length, `${format}, ${count ? 'full' : 'empty'}: no page errors`, errors.join(' | '));
  await context.close();
}

async function arriving(viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(/cdnjs\.cloudflare\.com.*(Sortable|qrcode)/, async route => { await held; await route.continue().catch(() => {}); });
  const layout = () => page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); };
    const shown = el => el.offsetParent && el.offsetHeight;
    return {
      sheet: ['qr-code-area', 'branding-uploader', 'front-cover-uploader', 'print-page-1', 'print-page-2'].map(id => box(document.getElementById(id))),
      boxes: Array.from(document.querySelectorAll('.list-item, .slot-outline')).filter(shown).map(el => ['.list-item-controls', '.cover-uploader', '.title-field', '.author-field', '.description-field']
        .map(s => box(el.querySelector(s)) + (s.endsWith('field') ? el.querySelector(s).innerText : ''))),
      real: document.querySelectorAll('.list-item').length,
      outlines: document.querySelectorAll('.slot-outline').length,
    };
  });
  page.goto(`${origin}/index.html`).catch(() => {});
  await page.waitForFunction(() => document.querySelector('.site-footer') && document.readyState !== 'loading');
  await page.waitForTimeout(400);
  const early = await layout();
  release();
  await page.waitForFunction(() => document.querySelector('.list-item'), null, { timeout: 30000 });
  await page.waitForTimeout(700);
  const late = await layout();
  const at = `${viewport.width} px`;
  check(early.real === 0 && early.boxes.length === 13 && late.real === 15 && late.outlines === 0, `${at}: 13 empty boxes wait for the real ones, which replace them`, J([early.real, early.boxes.length, late.real, late.outlines]));
  check(J(early.sheet) === J(late.sheet), `${at}: the QR block, logo, front cover and pages do not move`, J([early.sheet, late.sheet]));
  const moved = early.boxes.filter((b, i) => J(b) !== J(late.boxes[i]));
  check(!moved.length, `${at}: nor does any title box, and it reads the same`, J([moved[0], late.boxes[early.boxes.indexOf(moved[0])]]));
  await context.close();
}

try {
  await Promise.all([
    pasting('trifold', 20), pasting('trifold', 0), pasting('bifold', 20),
    (async () => { await arriving({ width: 1440, height: 900 }); await arriving({ width: 1000, height: 800 }); })(),
  ].map(p => p.catch(err => check(false, 'ran to the end', err.stack))));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-E.3: ${failures} FAILED` : 'CP-E.3: all checks passed');
process.exit(failures ? 1 : 0);
