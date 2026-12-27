#!/usr/bin/env node
/**
 * Checkpoint G, change 6 (decision A74): the tri-fold logo is found, not
 * declared, and can be deleted.
 *   1. library-config.js (the real one, on stubbed Firebase modules) finds
 *      logo-trifold.png beside the library's logo.png, on a public and on a
 *      signed-in library, whatever an old document says
 *   2. no such file, a page answered in its place, or no answer: the tool
 *      still opens, and the tri-fold shows the bifold logo
 *   3. deleting: the box is empty whichever logo it showed; Use Default
 *      brings the library's back; the user's own bifold logo is never touched
 *   4. the public tool: the bifold's upload can be deleted from the tri-fold
 *      alone, stays deleted over a draft reload, and undo brings it back
 *   5. the admin form has no tri-fold checkbox and writes no path
 */

import { launchBrowser, openAdminConsole, openApp, readLogo, readSetDocCalls, reloadDraft, routeFirebaseStubs, saveBooklist, serveRepo, settle, uploadGenerated } from '../lib.mjs';

const J = JSON.stringify;
const LOGO = 'assets/img/libraries/test/logo.png';
const TRI = 'assets/img/libraries/test/logo-trifold.png';
const LIB = { displayName: 'Test Library', brandingImagePath: LOGO };
let failures = 0;
const check = (ok, what, why = '') => { if (ok) console.log(`ok   ${what}`); else { failures++; console.log(`FAIL ${what}: ${why}`); } };
/* The logo shown is this file, as a path or a full address. */
const isFile = (l, path) => (l.src || '').endsWith(path);
const show = l => `${(l.src || '').slice(-60)} hasImage ${l.hasImage} fallback ${l.fallback}`;

const { server, origin } = await serveRepo(8876);
const browser = await launchBrowser();

/** The tool as library `test`, through its real loader. `answer` replaces what the site says about the tri-fold logo. */
async function openLibrary({ docs, user = null, answer = null }) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1400 } });
  await context.addInitScript(({ docs, user }) => { window.__fsStore = docs; window.__fsUser = user; }, { docs, user });
  await routeFirebaseStubs(context);
  const asked = [];
  await context.route(`**/${TRI}`, route => { asked.push(route.request().method()); return answer ? answer(route) : route.continue(); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const from = Date.now();
  await page.goto(`${origin}/index.html?trifold=1&library=test`);
  await page.waitForFunction(() => window.LIBRARY_CONFIG && !document.documentElement.classList.contains('awaiting-library-config'), null, { timeout: 15000 });
  const took = Date.now() - from;
  await settle(page, 400);
  await to(page, 'trifold');
  return { context, page, errors, asked, took };
}
const to = async (page, f) => { await page.evaluate(f => document.querySelector(`input[name="booklist-format"][value="${f}"]`).click(), f); await settle(page, 300); };
const press = async (page, which) => {
  if (which === 'delete') await page.hover('#branding-uploader');
  await page.click(`#branding-uploader .branding-${which}-btn`);
  await page.mouse.move(0, 0);
  await settle(page, 300);
};
const useDefaultShown = page => page.isVisible('#branding-uploader .branding-default-btn');
const own = page => uploadGenerated(page, '#branding-uploader input[type="file"]', { width: 3000, height: 900, label: 'mine', color: '#7a1f1f' }).then(() => settle(page, 600));

async function found() {
  const opened = await Promise.all([
    openLibrary({ docs: { 'libraries-public/test': { ...LIB, brandingImagePathTrifold: 'assets/img/gone.png' } } }),
    openLibrary({ docs: { 'libraries/test': LIB }, user: { uid: 'staff', email: 'staff@example.org' } }),
  ]);
  for (const [i, { context, page, errors, asked }] of opened.entries()) {
    const kind = i ? 'signed-in library' : 'public library, an old wrong path in its document';
    let l = await readLogo(page);
    check(isFile(l, TRI) && l.imgShown && !l.fallback && l.img.naturalW === 1900, `${kind}: the tri-fold logo is found and shown`, show(l));
    check(asked[0] === 'HEAD', `${kind}: it asks before it downloads`, J(asked));
    await press(page, 'delete');
    l = await readLogo(page);
    check(!l.hasImage && await useDefaultShown(page), `${kind}: deleting empties the box and offers Use Default`, show(l));
    await press(page, 'default');
    l = await readLogo(page);
    check(isFile(l, TRI) && !l.fallback, `${kind}: Use Default brings it back`, show(l));
    await to(page, 'bifold');
    l = await readLogo(page);
    check(isFile(l, LOGO), `${kind}: the bifold's logo was never touched`, show(l));
    check(!errors.length, `${kind}: no page errors`, errors.join(' | '));
    await context.close();
  }
}

async function missing() {
  const cases = {
    'no such file': route => route.fulfill({ status: 404, contentType: 'text/html', body: '<p>Not found' }),
    'a page in its place': route => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Home' }),
    'no answer': () => {},
  };
  await Promise.all(Object.entries(cases).map(async ([name, answer]) => {
    const { context, page, errors, took } = await openLibrary({ docs: { 'libraries-public/test': LIB }, answer });
    let l = await readLogo(page);
    check(isFile(l, LOGO) && l.fallback && l.hintShown, `${name}: the tri-fold shows the bifold logo`, show(l));
    if (name === 'no answer') check(took < 9000, 'no answer: the tool still opens, after about 3 seconds', `${took} ms`);
    await press(page, 'delete');
    l = await readLogo(page);
    check(!l.hasImage && await useDefaultShown(page), `${name}: that can be deleted, and Use Default is offered`, show(l));
    await press(page, 'default');
    l = await readLogo(page);
    check(isFile(l, LOGO) && l.fallback, `${name}: Use Default shows it again`, show(l));
    check(!errors.length, `${name}: no page errors`, errors.join(' | '));
    await context.close();
  }));
}

async function ownLogo() {
  const { context, page, errors } = await openLibrary({ docs: { 'libraries-public/test': LIB }, answer: route => route.fulfill({ status: 404, body: '' }) });
  await to(page, 'bifold');
  await own(page);
  const mine = (await readLogo(page)).src;
  await to(page, 'trifold');
  await press(page, 'delete');
  await press(page, 'default');
  const l = await readLogo(page);
  const s = (await saveBooklist(page)).images;
  check(mine.startsWith('data:') && l.src === mine && l.fallback && s.branding === mine, 'Use Default in the tri-fold never replaces the user\'s own bifold logo', show(l));
  check(!errors.length, 'own logo: no page errors', errors.join(' | '));
  await context.close();
}

async function publicTool() {
  const { context, page, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1' });
  await to(page, 'bifold');
  await own(page);
  const mine = (await readLogo(page)).src;
  await to(page, 'trifold');
  let l = await readLogo(page);
  check(l.src === mine && l.fallback && l.deleteDisplay !== 'none', 'public tool: the bifold\'s logo in the tri-fold has a delete button', show(l));
  await press(page, 'delete');
  l = await readLogo(page);
  check(!l.hasImage && l.placeholderShown && !(await useDefaultShown(page)), 'public tool: deleting it empties the box, with no Use Default', show(l));
  await to(page, 'bifold');
  check((await readLogo(page)).src === mine, 'public tool: the bifold keeps its logo');
  await to(page, 'trifold');
  await reloadDraft(page, { format: 'trifold' });
  l = await readLogo(page);
  check(!l.hasImage && (await saveBooklist(page)).images.branding === mine, 'public tool: still deleted after a reload, the bifold\'s still there', show(l));
  await own(page);
  l = await readLogo(page);
  check(l.hasImage && !l.fallback, 'public tool: a new upload fills the box', show(l));
  await page.waitForTimeout(1100); // logo changes within a second are one undo step
  await press(page, 'delete');
  await page.click('#btn-undo');
  await settle(page, 500);
  l = await readLogo(page);
  check(l.hasImage && !l.fallback, 'public tool: undo brings a deleted logo back', show(l));
  check(!errors.length, 'public tool: no page errors', errors.join(' | '));
  await context.close();
}

async function admin() {
  const { context, page, errors } = await openAdminConsole(browser, origin, { docs: { 'libraries-public/test': { ...LIB, brandingImagePathTrifold: TRI, disableAutodrafter: true, requireSourceText: false } } });
  await page.click('#admin-libraries-tbody .admin-row-btn');
  await page.waitForFunction(() => !document.getElementById('admin-library-modal').hidden);
  const form = await page.evaluate(() => ({ boxes: document.querySelectorAll('[id*="trifold"]').length, hint: document.querySelector('#admin-field-branding-path').parentElement.textContent.includes('logo-trifold.png') }));
  check(form.boxes === 0 && form.hint, 'admin: no tri-fold checkbox; the logo\'s hint names logo-trifold.png', J(form));
  await page.click('#admin-library-save-btn');
  await page.waitForFunction(() => window.__setDocCalls.length > 0);
  const [call] = await readSetDocCalls(page);
  check(!('brandingImagePathTrifold' in call.data) && call.data.brandingImagePath === LOGO && call.data.displayName === 'Test Library', 'admin: saving writes no tri-fold path and keeps the rest', J(call));
  check(!errors.length, 'admin: no page errors', errors.join(' | '));
  await context.close();
}

try {
  await Promise.all([found(), missing(), ownLogo(), publicTool(), admin()]);
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-G.6: ${failures} FAILED` : 'CP-G.6: all checks pass');
process.exit(failures ? 1 : 0);
