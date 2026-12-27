#!/usr/bin/env node
/**
 * Chunk 9.3 acceptance: the chosen type as the tri-fold's defaults (PLAN.md
 * 9.3; decision A46; titles 11 pt bold over 10 pt author lines since CP-F.2, A72). What fits in it is measured in 4.2.mjs (A18's cases)
 * and 9.1.mjs (the study); that a list keeps what it saved, in 9.2.mjs. Here
 * the type itself (PICK, as drawn), and:
 *
 *   1. a first visit whose web fonts arrive after the list has rendered:
 *      the fit warning and every block settle, by themselves, on what a
 *      page that had the fonts all along shows. Both ways round (a warning
 *      that clears, one that appears), with the stylesheet late and with
 *      only the font files late
 *   2. Generate PDF pressed before the fonts are in waits for them: the PDF
 *      is drawn in them and its message names no panel that was too full
 *      only in the stand-in font. Where the fonts' stylesheet has already
 *      failed it does not wait
 *   3. titles added through Quick Add on the tri-fold are set in its type
 */

import {
  LONG_DESCRIPTION, appByline, capturePdf, compareShrunk, fitState, launchBrowser, loadBooklist, measureTitleBlocks,
  openApp, readFitWarning, saveBooklist, serveRepo, setFieldValue, settle, shapedCovers,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};
const J = JSON.stringify;
/** The type the tri-fold starts with (A46, A72): [font, pt, weight]. */
const PICK = { title: ['Oswald', 11, 700], author: ['Oswald', 10, 400], description: ['Source Sans 3', 11, 400] };
const drawnType = page => page.evaluate(keys => Object.fromEntries(keys.map(k => {
  const cs = window.getComputedStyle(document.querySelector(`#inside-left-panel .list-item .${k}-field`));
  return [k, [cs.fontFamily.split(',')[0].replace(/["']/g, ''), Math.round(parseFloat(cs.fontSize) * 7.5) / 10, Number(cs.fontWeight)]];
})), Object.keys(PICK));
const { server, origin } = await serveRepo(8804);
const browser = await launchBrowser();
const TRIFOLD = '/index.html?trifold=1';
// Largest difference of two shrunk pages (compareShrunk) set in the same font:
// two exports of one list land up to 15 apart, a fraction of a pixel; a page
// drawn in the stand-in font measured 251.
const PDF_SAME = 40;
const SHEET = /fonts\.googleapis\.com/, FILES = /fonts\.gstatic\.com/;

/** A page on which requests matching `held` wait for release(); with `blocked` they fail. */
async function pageHolding(held, { blocked = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 2000 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(held, async route => {
    if (blocked) { await route.abort(); return; }
    await gate;
    await route.continue().catch(() => {});
  });
  await page.goto(origin + TRIFOLD, { waitUntil: 'commit' });
  await page.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
  await page.evaluate(() => BooklistApp.resetZoom());
  return { page, context, release };
}
/** Load a list without lib.mjs's settle, which would wait for the fonts. */
async function loadNow(page, state) {
  await page.setInputFiles('#load-list-input', { name: 'l.booklist', mimeType: 'application/json', buffer: Buffer.from(J(state)) });
  await page.waitForFunction(() => !document.querySelector('#load-list-input').files.length);
  await page.waitForTimeout(700);
}
/** Wait until `n` panels are marked too full (a busy machine takes its time); the check after it reports what is there. */
const untilFlagged = (page, n) => page.waitForFunction(n => document.querySelectorAll('.panel.is-overfull').length === n, n, { timeout: 15000 }).catch(() => {});
const flagged = page => page.evaluate(() => [...document.querySelectorAll('.panel.is-overfull')].map(p => p.id));
const lastNote = page => page.evaluate(() => document.getElementById('notification-area').innerText);
const heights = async page => (await measureTitleBlocks(page)).map(b => [b.title, b.block.top, b.block.height, b.lines.length]);

try {
  const { page: ready, context } = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
  await ready.evaluate(() => BooklistApp.resetZoom());
  const base = await saveBooklist(ready);
  const covers = await shapedCovers(ready);
  const worst = fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: appByline });
  await loadBooklist(ready, worst);
  check(J(await drawnType(ready)) === J(PICK), 'a tri-fold list starts in Oswald 11 bold, Oswald 10 not bold and Source Sans 3 11', J(await drawnType(ready)));
  // The other way round: descriptions in a font wider than its stand-in.
  const wide = JSON.parse(J(worst));
  wide.styles.trifoldListStyles = { title: {}, author: {}, desc: { font: "'Montserrat', sans-serif", sizePt: 10.5 } };
  const lists = { clears: worst, appears: wide };
  const want = {};
  for (const [name, state] of Object.entries(lists)) {
    await loadBooklist(ready, state);
    want[name] = { fit: await readFitWarning(ready), at: await heights(ready) };
  }
  check(!want.clears.fit.flagged.length && want.appears.fit.flagged.length > 0, `with the fonts there: A18's worst list has room, the same in Montserrat 10.5 does not (${want.appears.fit.flagged.length} panels)`, J([want.clears.fit.flagged, want.appears.fit.flagged]));

  // 1. Fonts after the list.
  await Promise.all([['stylesheet', SHEET, 'clears'], ['font files', FILES, 'clears'], ['stylesheet', SHEET, 'appears']].map(async ([what, held, name]) => {
    const { page, context, release } = await pageHolding(held);
    await loadNow(page, lists[name]);
    await untilFlagged(page, name === 'clears' ? 1 : 0);
    const before = await flagged(page);
    release();
    const label = `${what} late, ${name === 'clears' ? 'tool\'s type' : 'Montserrat'}`;
    const arrived = await page.waitForFunction(font => [...document.fonts].some(f => f.status === 'loaded' && f.family.includes(font)),
      name === 'clears' ? 'Source Sans 3' : 'Montserrat', { timeout: 45000 }).then(() => true, () => false);
    await untilFlagged(page, want[name].fit.flagged.length);
    await page.waitForTimeout(600);
    const after = await flagged(page);
    check(arrived && J(before) !== J(after) && J(after) === J(want[name].fit.flagged), `${label}: the warning goes from ${before.length} panels to ${after.length} by itself, as with the fonts there first`, J({ arrived, before, after }));
    const at = await heights(page);
    check(J(at) === J(want[name].at), `${label}: and every title sits where it does there`, J(at.filter((b, i) => J(b) !== J(want[name].at[i])).slice(0, 3)));
    await context.close();
  }));

  // 2. Generate PDF before the fonts are in.
  await loadBooklist(ready, worst);
  const good = await capturePdf(ready);
  {
    const { page, context, release } = await pageHolding(SHEET);
    await loadNow(page, worst);
    await untilFlagged(page, 1);
    const before = await flagged(page);
    // The PDF tools first, so the press itself meets the missing stylesheet; it comes a second later.
    await page.hover('#export-pdf-button');
    await page.waitForFunction(() => window.html2canvas && window.jspdf, null, { timeout: 60000 });
    let atPress = '';
    await page.exposeFunction('__pressed', media => { atPress = media; setTimeout(release, 1000); });
    await page.evaluate(() => document.getElementById('export-pdf-button').addEventListener('click',
      () => window.__pressed(document.getElementById('google-fonts-css').media), { capture: true, once: true }));
    const early = await capturePdf(page);
    check(atPress === 'print', 'Generate PDF pressed while the stylesheet was still on its way', atPress);
    const note = await lastNote(page);
    for (const id of ['print-page-1', 'print-page-2']) {
      const r = await compareShrunk(page, good.pages[id], early.pages[id]);
      check(r.maxDelta <= PDF_SAME, `PDF pressed before the fonts came: #${id} is the one drawn with them (largest difference ${r.maxDelta}, limit ${PDF_SAME})`);
    }
    check(before.length > 0 && /PDF download started/.test(note) && !/tight/.test(note), `and its message calls no panel tight (${before.length} looked too full before)`, J({ before, note }));
    await context.close();
  }
  {
    const { page, context } = await pageHolding(/fonts\.(googleapis|gstatic)\.com/, { blocked: true });
    await loadNow(page, worst);
    await page.waitForFunction(() => document.readyState === 'complete');
    // Waiting means listening for the stylesheet to load.
    await page.evaluate(() => {
      const link = document.getElementById('google-fonts-css');
      window.__waits = 0;
      const listen = link.addEventListener.bind(link);
      link.addEventListener = (...args) => { window.__waits++; listen(...args); };
    });
    const pdf = await capturePdf(page);
    const waits = await page.evaluate(() => window.__waits);
    check(pdf.pdfBytes.length > 0 && waits === 0, 'PDF where the stylesheet has already failed: finishes without waiting for it', J({ bytes: pdf.pdfBytes.length, waits }));
    await context.close();
  }

  // 3. Quick Add.
  await loadBooklist(ready, { ...base, ui: { ...base.ui, format: 'trifold' } });
  await ready.click('#quickAddBtn');
  await ready.click('#quick-add-tab-multi');
  await setFieldValue(ready, '#quick-add-multi-text', 'Tide Tables\tOkafor, Ngozi\tFIC OKAFOR\nPaper Boats\tLind, Sara\tFIC LIND');
  await ready.click('#quick-add-submit-btn');
  await settle(ready, 600);
  const added = await ready.evaluate(() => {
    const type = window.CONFIG.FORMATS.trifold.listStyles;
    const plain = font => font.replace(/["']/g, '');
    return [...document.querySelectorAll('#inside-left-panel .list-item')].slice(0, 2).map(b => ({
      title: b.querySelector('.title-field').innerText,
      inType: Object.entries({ title: '.title-field', author: '.author-field', desc: '.description-field' }).every(([k, sel]) => {
        const cs = window.getComputedStyle(b.querySelector(sel));
        return plain(cs.fontFamily) === plain(type[k].font) && Math.abs(parseFloat(cs.fontSize) * 0.75 - type[k].sizePt) < 0.05;
      }),
    }));
  });
  check(J(added) === J([{ title: 'Tide Tables', inType: true }, { title: 'Paper Boats', inType: true }]), "Quick Add on the tri-fold: the new titles are in its type", J(added));
  await context.close();
} catch (err) {
  check(false, 'script error', String(err && err.stack).split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `9.3: ${failures} FAILED` : '9.3: all checks passed');
process.exit(failures ? 1 : 0);
