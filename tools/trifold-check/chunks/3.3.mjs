#!/usr/bin/env node
/**
 * Chunk 3.3 acceptance: two logos on branded instances (docs/trifold/SPEC.md
 * section 6, branded part; PLAN.md 3.3).
 *
 * Branded sign-in cannot run here (Firebase hosts are not reachable), so
 * the tool gets its library config the way library-config.js hands it
 * over: window.LIBRARY_CONFIG plus the library-config-ready event. A real
 * branded sign-in was NOT run.
 *
 *   - assets/img/libraries/test/logo-trifold.png exists at 1900 x 900
 *   - with brandingImagePath and brandingImagePathTrifold, each format
 *     shows its own library logo (whichever format is on screen when the
 *     config lands, and when it lands before init), both flagged as the
 *     library default on Save, and the draft still counts as empty
 *   - with no brandingImagePathTrifold, the tri-fold shows the bifold
 *     library logo as its fallback
 *   - Use Default restores the current format's library logo: the
 *     tri-fold's over its fallback (the button sits clear of the hint and
 *     print mode hides it), the bifold's in an empty box, and the bifold's
 *     where the library has no tri-fold logo
 *   - a draft saved with no tri-fold logo reloads with the library's
 *     tri-fold logo once the config arrives
 *   - admin console (real admin.js, stubbed Firebase modules): the "Has a
 *     tri-fold logo" checkbox round-trips brandingImagePathTrifold through
 *     the whole-document setDoc: checked writes the derived path, unchecked
 *     leaves the field off, other fields are kept, and create mode starts
 *     unchecked
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  REPO_ROOT, dispatchLibraryConfig, launchBrowser, openAdminConsole, openApp, readLogo, readSetDocCalls,
  reloadDraft, saveBooklist, serveRepo, settle,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const TOL = 0.5;
const near = (a, b) => Math.abs(a - b) <= TOL;

const BIFOLD_PATH = 'assets/img/libraries/test/logo.png';
const TRIFOLD_PATH = 'assets/img/libraries/test/logo-trifold.png';
const BOTH = { displayName: 'Test Library', brandingImagePath: BIFOLD_PATH, brandingImagePathTrifold: TRIFOLD_PATH };
const BIFOLD_ONLY = { displayName: 'Test Library', brandingImagePath: BIFOLD_PATH };
const isBifoldLogo = src => /libraries\/test\/logo\.png$/.test(src || '');
const isTrifoldLogo = src => /libraries\/test\/logo-trifold\.png$/.test(src || '');

const switchTo = async (page, format) => {
  await page.evaluate(f => document.querySelector(`input[name="booklist-format"][value="${f}"]`).click(), format);
  await settle(page, 300);
};
const clickDelete = async page => {
  await page.evaluate(() => document.querySelector('#branding-uploader .branding-delete-btn').click());
  await settle(page, 300);
};
const clickUseDefault = async page => {
  await page.evaluate(() => document.querySelector('#branding-uploader .branding-default-btn').click());
  await settle(page, 400);
};
/** Use Default's display and its box in sheet px, read with print mode on or off. */
const readUseDefault = (page, printMode = false) => page.evaluate(printMode => {
  const area = document.getElementById('preview-area');
  if (printMode) area.classList.add('print-mode');
  const btn = document.querySelector('#branding-uploader .branding-default-btn');
  const page1 = document.getElementById('print-page-1');
  const scale = page1.offsetWidth / page1.getBoundingClientRect().width;
  const b = btn.getBoundingClientRect();
  const res = { display: window.getComputedStyle(btn).display, x: b.left * scale, y: b.top * scale, w: b.width * scale, h: b.height * scale };
  if (printMode) area.classList.remove('print-mode');
  return res;
}, printMode);
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a, box) => a.x >= box.x - TOL && a.y >= box.y - TOL
  && a.x + a.w <= box.x + box.w + TOL && a.y + a.h <= box.y + box.h + TOL;

/* ------------------------------------------------------------------ */
/* The test library's tri-fold logo file                               */
/* ------------------------------------------------------------------ */
const png = readFileSync(join(REPO_ROOT, TRIFOLD_PATH));
const pngW = png.readUInt32BE(16), pngH = png.readUInt32BE(20);
check(png.toString('latin1', 1, 4) === 'PNG' && pngW === 1900 && pngH === 900,
  `${TRIFOLD_PATH} is a 1900 x 900 PNG`, `${pngW} x ${pngH}`);

const { server, origin } = await serveRepo(8747);
const browser = await launchBrowser();
try {
  /* ---------------------------------------------------------------- */
  /* Both library logos, config landing while the tri-fold is shown    */
  /* ---------------------------------------------------------------- */
  const a = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
  let page = a.page;
  await switchTo(page, 'trifold');
  await dispatchLibraryConfig(page, BOTH);
  let m = await readLogo(page);
  check(isTrifoldLogo(m.src) && m.imgShown && !m.fallback && !m.hintShown,
    'branded: the tri-fold shows the library\'s tri-fold logo', `src ${m.src}, fallback ${m.fallback}`);
  check(m.img.naturalW === 1900 && m.img.naturalH === 900 && near(m.img.h, 144) && near(m.img.w, 144 * 1900 / 900),
    'the 1900 x 900 library logo fits the 306 x 144 box at 304 x 144',
    `natural ${m.img.naturalW} x ${m.img.naturalH}, shown ${m.img.w.toFixed(1)} x ${m.img.h.toFixed(1)}`);
  await switchTo(page, 'bifold');
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && m.imgShown && !m.fallback, 'branded: the bifold shows the library\'s bifold logo', `src ${m.src}`);
  let saved = await saveBooklist(page);
  check(isBifoldLogo(saved.images.branding) && saved.images.brandingIsLibraryDefault === true
      && isTrifoldLogo(saved.images.brandingTrifold) && saved.images.brandingTrifoldIsLibraryDefault === true,
    'Save writes both library logos, each flagged as the library default',
    `branding ${saved.images.branding} (${saved.images.brandingIsLibraryDefault}), trifold ${saved.images.brandingTrifold} (${saved.images.brandingTrifoldIsLibraryDefault})`);
  check(await page.evaluate(s => window.BookUtils.isDraftStateEffectivelyEmpty(s), saved),
    'a list holding only the two library logos still counts as an empty draft');

  /* Use Default, tri-fold: delete leaves the fallback; Use Default sits clear of the hint */
  await switchTo(page, 'trifold');
  await clickDelete(page);
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && m.fallback && m.hintShown, 'tri-fold delete leaves the bifold library logo as the fallback',
    `src ${m.src}, fallback ${m.fallback}`);
  let ud = await readUseDefault(page);
  check(ud.display !== 'none', 'Use Default is offered over the tri-fold\'s fallback (the library has a tri-fold logo)', ud.display);
  check(inside(ud, m.box) && m.hint && !overlaps(ud, m.hint), 'Use Default sits inside the logo box, clear of the fallback hint',
    `button ${ud.x.toFixed(1)},${ud.y.toFixed(1)} ${ud.w.toFixed(1)} x ${ud.h.toFixed(1)}; hint ${m.hint ? `${m.hint.y.toFixed(1)}+${m.hint.h.toFixed(1)}` : 'none'}`);
  check((await readUseDefault(page, true)).display === 'none', 'print mode hides Use Default');
  await clickUseDefault(page);
  m = await readLogo(page);
  check(isTrifoldLogo(m.src) && !m.fallback && !m.hintShown, 'Use Default in the tri-fold restores the tri-fold library logo', `src ${m.src}`);
  ud = await readUseDefault(page);
  check(ud.display === 'none', 'Use Default goes away once the tri-fold has its logo back', ud.display);
  await switchTo(page, 'bifold');
  check(isBifoldLogo((await readLogo(page)).src), 'and the bifold logo was never touched');

  /* Use Default, bifold: empty box, restores the bifold library logo */
  await clickDelete(page);
  m = await readLogo(page);
  ud = await readUseDefault(page);
  check(!m.hasImage && ud.display !== 'none', 'bifold delete empties the box and offers Use Default', `hasImage ${m.hasImage}, ${ud.display}`);
  await switchTo(page, 'trifold');
  check(isTrifoldLogo((await readLogo(page)).src), 'bifold delete leaves the tri-fold library logo');
  await switchTo(page, 'bifold');
  await clickUseDefault(page);
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && m.hasImage, 'Use Default in the bifold restores the bifold library logo', `src ${m.src}`);

  /* A tri-fold emptied in both formats: Use Default restores the tri-fold's own */
  await clickDelete(page);
  await switchTo(page, 'trifold');
  await clickDelete(page);
  m = await readLogo(page);
  ud = await readUseDefault(page);
  check(!m.hasImage && !m.fallback && ud.display !== 'none', 'with both logos deleted the tri-fold box is empty and offers Use Default',
    `hasImage ${m.hasImage}, fallback ${m.fallback}, ${ud.display}`);
  await clickUseDefault(page);
  m = await readLogo(page);
  check(isTrifoldLogo(m.src) && !m.fallback, 'and Use Default there restores the tri-fold library logo', `src ${m.src}`);
  check(a.errors.length === 0, 'no page errors (both logos)', a.errors.join(' | '));

  /* A draft with no tri-fold logo reloads with the library's */
  await clickDelete(page);
  await switchTo(page, 'bifold');
  await clickUseDefault(page);
  await switchTo(page, 'trifold');
  saved = await saveBooklist(page);
  check(isBifoldLogo(saved.images.branding) && saved.images.brandingTrifold === null,
    'set-up: a draft holding the bifold library logo and no tri-fold logo', `trifold ${saved.images.brandingTrifold}`);
  await reloadDraft(page, { format: 'trifold' });
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && m.fallback, 'after the reload, before the config arrives, the tri-fold shows the fallback', `src ${m.src}`);
  await dispatchLibraryConfig(page, BOTH);
  m = await readLogo(page);
  check(isTrifoldLogo(m.src) && !m.fallback, 'once the config arrives the tri-fold shows the library\'s tri-fold logo', `src ${m.src}`);
  await a.context.close();

  /* ---------------------------------------------------------------- */
  /* Config landing while the bifold is shown, and before init         */
  /* ---------------------------------------------------------------- */
  const b = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
  page = b.page;
  await switchTo(page, 'bifold');
  await dispatchLibraryConfig(page, BOTH);
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && !m.fallback, 'config landing in the bifold: the bifold shows its library logo', `src ${m.src}`);
  await switchTo(page, 'trifold');
  m = await readLogo(page);
  check(isTrifoldLogo(m.src) && !m.fallback, 'config landing in the bifold: the tri-fold shows its own library logo', `src ${m.src}`);
  check(b.errors.length === 0, 'no page errors (config in the bifold)', b.errors.join(' | '));
  await b.context.close();

  const c = await openApp(browser, origin, {
    path: TRIFOLD, viewport: { width: 1600, height: 2000 },
    // Set before app.js runs: the IIFE stashes it and init() applies it.
    initScript: `window.LIBRARY_CONFIG = ${JSON.stringify(BOTH)}; window.LIBRARY_ID = 'test';`,
  });
  page = c.page;
  await settle(page, 300);
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && !m.fallback, 'config set before init: the bifold shows its library logo', `src ${m.src}`);
  await switchTo(page, 'trifold');
  m = await readLogo(page);
  check(isTrifoldLogo(m.src) && !m.fallback, 'config set before init: the tri-fold shows its library logo', `src ${m.src}`);
  check(c.errors.length === 0, 'no page errors (config before init)', c.errors.join(' | '));
  await c.context.close();

  /* ---------------------------------------------------------------- */
  /* No brandingImagePathTrifold: the fallback                         */
  /* ---------------------------------------------------------------- */
  const d = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
  page = d.page;
  await switchTo(page, 'trifold');
  await dispatchLibraryConfig(page, BIFOLD_ONLY);
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && m.fallback && m.hintShown,
    'no brandingImagePathTrifold: the tri-fold shows the bifold library logo, fitted, with the hint', `src ${m.src}, fallback ${m.fallback}`);
  check(near(m.img.w, 306) && near(m.img.h, 306 * 900 / 3000), 'the 3000 x 900 library logo is fitted at 306 x 91.8',
    `${m.img.w.toFixed(1)} x ${m.img.h.toFixed(1)}`);
  ud = await readUseDefault(page);
  check(ud.display === 'none', 'no tri-fold library logo: no Use Default over the fallback (nothing to restore)', ud.display);
  check(!(await page.evaluate(() => document.body.classList.contains('has-library-branding-trifold'))),
    'no tri-fold library logo: body.has-library-branding-trifold is not set');
  saved = await saveBooklist(page);
  check(saved.images.brandingTrifold === null && saved.images.brandingTrifoldIsLibraryDefault === false,
    'Save writes no tri-fold logo', `${saved.images.brandingTrifold}, ${saved.images.brandingTrifoldIsLibraryDefault}`);
  // Bifold deleted: the tri-fold is empty and Use Default brings back the bifold (A13).
  await switchTo(page, 'bifold');
  await clickDelete(page);
  await switchTo(page, 'trifold');
  m = await readLogo(page);
  ud = await readUseDefault(page);
  check(!m.hasImage && ud.display !== 'none', 'with the bifold logo deleted the tri-fold box is empty and offers Use Default',
    `hasImage ${m.hasImage}, ${ud.display}`);
  await clickUseDefault(page);
  m = await readLogo(page);
  check(isBifoldLogo(m.src) && m.fallback, 'Use Default there restores the bifold library logo, shown as the fallback', `src ${m.src}`);
  check(d.errors.length === 0, 'no page errors (bifold logo only)', d.errors.join(' | '));
  await d.context.close();

  /* ---------------------------------------------------------------- */
  /* Admin console: "Has a tri-fold logo" round-trips the field        */
  /* ---------------------------------------------------------------- */
  const adm = await openAdminConsole(browser, origin, {
    docs: { 'libraries-public/test': { displayName: 'Test Library', brandingImagePath: BIFOLD_PATH, autoDraftDescriptionsDefault: true, disableAutodrafter: true, requireSourceText: false } },
  });
  page = adm.page;
  const box = '#admin-field-has-trifold-logo';
  const openEdit = async () => {
    await page.evaluate(() => {
      const row = Array.from(document.querySelectorAll('#admin-libraries-tbody tr'))
        .find(tr => tr.querySelector('.admin-lib-id').textContent === 'test');
      row.querySelector('.admin-row-btn').click();
    });
    await page.waitForFunction(() => !document.getElementById('admin-library-modal').hidden);
  };
  const saveForm = async () => {
    const before = (await readSetDocCalls(page)).length;
    await page.click('#admin-library-save-btn');
    await page.waitForFunction(n => (window.__setDocCalls || []).length > n && document.getElementById('admin-library-modal').hidden, before);
    // loadLibraries re-renders the table after the save.
    await page.waitForFunction(() => document.querySelectorAll('#admin-libraries-tbody tr').length > 0);
    const calls = await readSetDocCalls(page);
    return calls[calls.length - 1];
  };
  const pathHint = () => page.evaluate(() => document.getElementById('admin-trifold-logo-path').textContent);

  await openEdit();
  check(await page.isVisible(box) && !(await page.isChecked(box)),
    'admin: a library without brandingImagePathTrifold opens with "Has a tri-fold logo" unchecked');
  check(await page.evaluate(() => document.querySelector('label:has(#admin-field-has-trifold-logo)').textContent.trim()) === 'Has a tri-fold logo',
    'admin: the checkbox reads "Has a tri-fold logo"');
  check(await pathHint() === TRIFOLD_PATH, `admin: the hint names ${TRIFOLD_PATH}`, await pathHint());
  let call = await saveForm();
  check(call.path === 'libraries-public/test' && !('brandingImagePathTrifold' in call.data) && call.data.brandingImagePath === BIFOLD_PATH,
    'admin: saved unchecked, the document has no brandingImagePathTrifold', JSON.stringify(call));

  await openEdit();
  await page.check(box);
  call = await saveForm();
  check(call.data.brandingImagePathTrifold === TRIFOLD_PATH && call.data.brandingImagePath === BIFOLD_PATH
      && call.data.displayName === 'Test Library' && call.data.disableAutodrafter === true,
    'admin: checked, save writes brandingImagePathTrifold (derived from the ID) and keeps the other fields', JSON.stringify(call.data));

  await openEdit();
  check(await page.isChecked(box), 'admin: reopened, the checkbox reads the saved field as checked');
  call = await saveForm();
  check(call.data.brandingImagePathTrifold === TRIFOLD_PATH,
    'admin: an unrelated re-save (whole-document setDoc) keeps brandingImagePathTrifold', JSON.stringify(call.data));

  await openEdit();
  await page.uncheck(box);
  call = await saveForm();
  check(!('brandingImagePathTrifold' in call.data) && call.data.brandingImagePath === BIFOLD_PATH,
    'admin: unchecked and saved, the field is removed', JSON.stringify(call.data));
  await openEdit();
  check(!(await page.isChecked(box)), 'admin: reopened after that, the checkbox is unchecked');
  await page.click('#admin-library-cancel-btn');

  // Create mode.
  await page.click('#admin-add-library-btn');
  await page.waitForFunction(() => !document.getElementById('admin-library-modal').hidden);
  check(!(await page.isChecked(box)), 'admin: a new library starts with "Has a tri-fold logo" unchecked');
  await page.fill('#admin-field-library-id', 'newlib');
  check(await pathHint() === 'assets/img/libraries/newlib/logo-trifold.png', 'admin: the hint follows the typed library ID', await pathHint());
  await page.fill('#admin-field-display-name', 'New Library');
  await page.check(box);
  call = await saveForm();
  check(call.path === 'libraries-public/newlib' && call.data.brandingImagePathTrifold === 'assets/img/libraries/newlib/logo-trifold.png'
      && call.data.brandingImagePath === 'assets/img/libraries/newlib/logo.png',
    'admin: a new library saved checked gets both derived paths', JSON.stringify(call));
  check(adm.errors.length === 0, 'no page errors (admin console)', adm.errors.join(' | '));
  await adm.context.close();
} finally {
  await browser.close();
  server.close();
}

if (failures) {
  console.log(`\n3.3: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('\n3.3: all checks passed');
