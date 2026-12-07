#!/usr/bin/env node
/**
 * Chunk 3.2 acceptance: two logos in the tool (docs/trifold/SPEC.md
 * section 6, public tool; PLAN.md 3.2).
 *
 *   - the empty logo box names each format's shape: 1500 x 450 / 3000 x 900
 *     on the bifold, 950 x 450 / 1900 x 900 on the tri-fold
 *   - a logo uploaded in one format shows only there; switching formats
 *     swaps the logos with no upload
 *   - a tri-fold with no logo of its own shows the bifold's fitted
 *     (contained) in its 306 x 144 box, with a hint suggesting a tri-fold
 *     upload that print mode hides, and no delete button
 *   - Save writes images.branding and images.brandingTrifold (with their
 *     library-default flags); a reload (IndexedDB draft) and Load bring
 *     both back; a file from before the tri-fold opens with its one logo
 *     as the bifold's; a file that fails mid-Load rolls back to both
 *   - delete removes only the current format's logo, and undo brings it
 *     back
 *   - where the tri-fold is unavailable, a tri-fold file shows its bifold
 *     logo and Save keeps the tri-fold one
 *   - the tour blanks the box in the bifold and its exit restores the
 *     format, both logos and the fallback, even after the tour wrote its
 *     sample logo straight into the uploader
 *   - branded (stubbed library config): the library logo is the bifold's,
 *     flagged on Save, deletable, restored by Use Default, and the
 *     tri-fold's fallback
 */

import {
  launchBrowser, loadBooklist, openApp, readLogo, reloadDraft, saveBooklist, serveRepo, settle,
  uploadGenerated,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const TOL = 0.5;
const near = (a, b) => Math.abs(a - b) <= TOL;

// SPEC.md sections 5 and 6 (the bifold's are today's).
const SPEC = {
  bifold: { box: [480, 144], hint: '(1500 × 450 px works, 3000 × 900 px ideal)' },
  trifold: { box: [306, 144], hint: '(950 × 450 px works, 1900 × 900 px ideal)' },
};
// The logos uploaded: each format's ideal shape.
const LOGO = {
  bifold: { width: 3000, height: 900, label: 'BIFOLD', color: '#7a1f1f' },
  trifold: { width: 1900, height: 900, label: 'TRIFOLD', color: '#1f5a2a' },
};

const switchTo = async (page, format) => {
  await page.evaluate(f => document.querySelector(`input[name="booklist-format"][value="${f}"]`).click(), format);
  await settle(page, 300);
};
const shownFormat = page => page.evaluate(() => document.querySelector('#preview-area').dataset.format);

/** Upload a logo through the box's file input and wait for it to show. */
async function upload(page, which) {
  const before = await page.evaluate(() => document.querySelector('#branding-uploader img').getAttribute('src'));
  await uploadGenerated(page, '#branding-uploader input[type="file"]', LOGO[which]);
  await page.waitForFunction(prev => {
    const img = document.querySelector('#branding-uploader img');
    return img.getAttribute('src') !== prev && img.src.startsWith('data:') && img.complete;
  }, before);
  await settle(page, 300);
}

const clickDelete = async page => {
  await page.evaluate(() => document.querySelector('#branding-uploader .branding-delete-btn').click());
  await settle(page, 300);
};

/** The image sits whole inside the box at its own aspect, touching two opposite sides. */
function fitted(m) {
  const { img, box } = m;
  if (!img.naturalW || !img.naturalH) return { ok: false, why: 'image not decoded' };
  const aspectOk = Math.abs(img.w / img.h - img.naturalW / img.naturalH) < 0.02;
  const inside = img.w <= box.w + TOL && img.h <= box.h + TOL;
  const fills = near(img.w, box.w) || near(img.h, box.h);
  return { ok: aspectOk && inside && fills, why: `image ${img.w.toFixed(1)} x ${img.h.toFixed(1)} (natural ${img.naturalW} x ${img.naturalH}) in box ${box.w.toFixed(1)} x ${box.h.toFixed(1)}` };
}

const { server, origin } = await serveRepo(8746);
const browser = await launchBrowser();
try {
  const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });

  /* ---------------------------------------------------------------- */
  /* Empty boxes: each format's hint, no fallback with no logos       */
  /* ---------------------------------------------------------------- */
  check(await page.isChecked('#toggle-branding'), 'the logo is shown by default');
  for (const format of ['bifold', 'trifold']) {
    await switchTo(page, format);
    const m = await readLogo(page);
    check(m.placeholderShown && m.placeholderHint === SPEC[format].hint,
      `${format}: the empty logo box says "${SPEC[format].hint}"`, `shown ${m.placeholderShown}, "${m.placeholderHint}"`);
    check(near(m.box.w, SPEC[format].box[0]) && near(m.box.h, SPEC[format].box[1]),
      `${format}: logo box ${SPEC[format].box.join(' x ')}`, `${m.box.w} x ${m.box.h}`);
    check(!m.hasImage && !m.fallback && !m.hintShown, `${format}: with no logo in either format the box is empty (no fallback)`,
      `hasImage ${m.hasImage}, fallback ${m.fallback}, hint ${m.hintShown}`);
  }

  /* ---------------------------------------------------------------- */
  /* Upload in the bifold; the tri-fold falls back to it               */
  /* ---------------------------------------------------------------- */
  await switchTo(page, 'bifold');
  await upload(page, 'bifold');
  const bifoldShown = await readLogo(page);
  const A = bifoldShown.src;
  check(A.startsWith('data:image/') && !bifoldShown.fallback && bifoldShown.imgShown,
    'bifold: an uploaded logo shows in the bifold box', `src ${A.slice(0, 30)}, fallback ${bifoldShown.fallback}`);
  check(bifoldShown.deleteDisplay !== 'none', 'bifold: its own logo has a delete button', bifoldShown.deleteDisplay);

  await switchTo(page, 'trifold');
  let m = await readLogo(page);
  check(m.src === A && m.fallback && m.imgShown, 'tri-fold with no logo of its own shows the bifold logo (never blank)',
    `same src ${m.src === A}, fallback ${m.fallback}, shown ${m.imgShown}`);
  const fit = fitted(m);
  check(fit.ok, 'the fallback logo is fitted (contained) in the 306 x 144 box', fit.why);
  check(near(m.img.w, 306) && near(m.img.h, 306 * 900 / 3000), 'a 3000 x 900 bifold logo fits at 306 x 91.8',
    `${m.img.w.toFixed(1)} x ${m.img.h.toFixed(1)}`);
  check(m.hintShown && /tri-fold/.test(m.hintText) && m.hintText.includes(SPEC.trifold.hint),
    'the fallback carries a hint suggesting a tri-fold upload, with the tri-fold sizes', `shown ${m.hintShown}, "${m.hintText}"`);
  check(m.hint && m.hint.x >= m.box.x - TOL && m.hint.x + m.hint.w <= m.box.x + m.box.w + TOL
      && m.hint.y >= m.box.y - TOL && m.hint.y + m.hint.h <= m.box.y + m.box.h + TOL,
    'the hint sits inside the logo box', m.hint ? `hint ${m.hint.w.toFixed(1)} x ${m.hint.h.toFixed(1)}` : 'no hint');
  check(m.deleteDisplay === 'none', 'the fallback has no delete button (it is the bifold\'s logo)', m.deleteDisplay);
  const pm = await readLogo(page, { printMode: true });
  check(!pm.hintShown && pm.imgShown && pm.src === A, 'print mode shows the fallback logo without the hint',
    `hint ${pm.hintShown}, image ${pm.imgShown}`);
  const fallbackState = await saveBooklist(page);
  check(fallbackState.images.branding === A && fallbackState.images.brandingTrifold === null,
    'Save during the fallback writes the bifold logo and no tri-fold one',
    `branding ${String(fallbackState.images.branding).slice(0, 20)}, brandingTrifold ${String(fallbackState.images.brandingTrifold).slice(0, 20)}`);

  /* ---------------------------------------------------------------- */
  /* Upload in the tri-fold: shows only there; switching swaps         */
  /* ---------------------------------------------------------------- */
  await upload(page, 'trifold');
  m = await readLogo(page);
  const B = m.src;
  check(B.startsWith('data:image/') && B !== A && !m.fallback && !m.hintShown,
    'tri-fold: an uploaded logo replaces the fallback, hint gone', `fallback ${m.fallback}, hint ${m.hintShown}`);
  const fitB = fitted(m);
  // 1900 x 900 is a little squarer than 306 x 144, so it fills the height.
  check(fitB.ok && near(m.img.h, 144) && near(m.img.w, 144 * 1900 / 900),
    'a 1900 x 900 tri-fold logo fits its box at 304 x 144', fitB.why);
  check(m.deleteDisplay !== 'none', 'tri-fold: its own logo has a delete button', m.deleteDisplay);

  await switchTo(page, 'bifold');
  m = await readLogo(page);
  check(m.src === A && !m.fallback, 'switching to the bifold shows the bifold logo, no upload', `same ${m.src === A}`);
  await switchTo(page, 'trifold');
  m = await readLogo(page);
  check(m.src === B && !m.fallback, 'switching back to the tri-fold shows the tri-fold logo, no upload', `same ${m.src === B}`);

  const both = await saveBooklist(page);
  check(both.images.branding === A && both.images.brandingTrifold === B,
    'Save writes images.branding (bifold) and images.brandingTrifold (tri-fold)');
  check(both.images.brandingIsLibraryDefault === false && both.images.brandingTrifoldIsLibraryDefault === false,
    'both library-default flags are false on the public tool',
    `${both.images.brandingIsLibraryDefault}, ${both.images.brandingTrifoldIsLibraryDefault}`);

  /* ---------------------------------------------------------------- */
  /* Reload (IndexedDB draft) keeps both                               */
  /* ---------------------------------------------------------------- */
  await reloadDraft(page, { format: 'trifold' });
  m = await readLogo(page);
  check(await shownFormat(page) === 'trifold' && m.src === B && !m.fallback, 'after a reload the tri-fold shows its logo',
    `format ${await shownFormat(page)}, same ${m.src === B}`);
  await switchTo(page, 'bifold');
  m = await readLogo(page);
  check(m.src === A, 'after a reload the bifold shows its logo', `same ${m.src === A}`);
  const reloaded = await saveBooklist(page);
  check(reloaded.images.branding === A && reloaded.images.brandingTrifold === B, 'a reload round-trips both logos byte for byte');
  const draftKeys = await page.evaluate(() => new Promise(resolve => {
    const req = window.indexedDB.open('booklist-undo-images');
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('images')) { resolve(null); return; }
      const get = db.transaction('images').objectStore('images').get('draft');
      get.onsuccess = () => {
        try { const d = JSON.parse(get.result); resolve({ branding: d.images.branding, brandingTrifold: d.images.brandingTrifold }); }
        catch { resolve(null); }
      };
      get.onerror = () => resolve(null);
    };
  }));
  check(!!draftKeys && /^__draftimg:/.test(draftKeys.branding || '') && /^__draftimg:/.test(draftKeys.brandingTrifold || '')
      && draftKeys.branding !== draftKeys.brandingTrifold,
    'the draft stores each logo once, by key, through the image store', JSON.stringify(draftKeys));

  /* ---------------------------------------------------------------- */
  /* Load round trip, legacy file, failed Load rollback                */
  /* ---------------------------------------------------------------- */
  const noLogos = JSON.parse(JSON.stringify(both));
  noLogos.images.branding = null;
  noLogos.images.brandingTrifold = null;
  await loadBooklist(page, noLogos);
  m = await readLogo(page);
  check(!m.hasImage, 'Load of a file with no logos empties the tri-fold box', `hasImage ${m.hasImage}`);
  await loadBooklist(page, both);
  m = await readLogo(page);
  check(await shownFormat(page) === 'trifold' && m.src === B && !m.fallback, 'Load brings the tri-fold logo back');
  await switchTo(page, 'bifold');
  check((await readLogo(page)).src === A, 'Load brings the bifold logo back');
  const loaded = await saveBooklist(page);
  check(loaded.images.branding === A && loaded.images.brandingTrifold === B, 'Load round-trips both logos byte for byte');

  const legacy = JSON.parse(JSON.stringify(both));
  delete legacy.images.brandingTrifold;
  delete legacy.images.brandingTrifoldIsLibraryDefault;
  await loadBooklist(page, legacy);
  m = await readLogo(page);
  check(await shownFormat(page) === 'trifold' && m.src === A && m.fallback && m.hintShown,
    'a file from before the tri-fold opens with its one logo as the bifold\'s (tri-fold shows it as the fallback)',
    `fallback ${m.fallback}, same ${m.src === A}`);
  const legacySaved = await saveBooklist(page);
  check(legacySaved.images.branding === A && legacySaved.images.brandingTrifold === null,
    'and saves it back as the bifold logo only');

  await loadBooklist(page, both);
  const broken = JSON.parse(JSON.stringify(both));
  // The file's logos swapped, and a null title that makes applyState
  // throw after it has applied them.
  broken.images.branding = B;
  broken.images.brandingTrifold = A;
  broken.books = [null];
  await loadBooklist(page, broken);
  m = await readLogo(page);
  check(m.src === B && !m.fallback, 'a file that fails mid-Load rolls back to the tri-fold logo', `same ${m.src === B}, fallback ${m.fallback}`);
  const rolledBack = await saveBooklist(page);
  check(rolledBack.images.branding === A && rolledBack.images.brandingTrifold === B,
    'and keeps both logos as they were before the Load',
    `branding is A ${rolledBack.images.branding === A}, trifold is B ${rolledBack.images.brandingTrifold === B}`);

  /* ---------------------------------------------------------------- */
  /* Delete removes only the current format's logo                     */
  /* ---------------------------------------------------------------- */
  await clickDelete(page);
  m = await readLogo(page);
  check(m.src === A && m.fallback && m.hintShown, 'tri-fold delete removes its logo; the bifold one shows as the fallback',
    `same A ${m.src === A}, fallback ${m.fallback}`);
  await switchTo(page, 'bifold');
  check((await readLogo(page)).src === A, 'tri-fold delete leaves the bifold logo');
  let saved = await saveBooklist(page);
  check(saved.images.branding === A && saved.images.brandingTrifold === null, 'saved: bifold logo kept, tri-fold logo gone');

  await switchTo(page, 'trifold');
  await page.keyboard.press('Control+z');
  await settle(page, 400);
  m = await readLogo(page);
  check(m.src === B && !m.fallback, 'undo brings the deleted tri-fold logo back', `same B ${m.src === B}`);

  await switchTo(page, 'bifold');
  await clickDelete(page);
  m = await readLogo(page);
  check(!m.hasImage, 'bifold delete empties the bifold box', `hasImage ${m.hasImage}`);
  await switchTo(page, 'trifold');
  m = await readLogo(page);
  check(m.src === B && !m.fallback, 'bifold delete leaves the tri-fold logo', `same B ${m.src === B}`);
  saved = await saveBooklist(page);
  check(saved.images.branding === null && saved.images.brandingTrifold === B, 'saved: bifold logo gone, tri-fold logo kept');
  await switchTo(page, 'bifold');
  m = await readLogo(page);
  check(!m.hasImage && !m.fallback, 'the bifold never borrows the tri-fold logo', `hasImage ${m.hasImage}`);

  // A fallback cannot be deleted from the tri-fold (no delete button, and a
  // click that reaches it anyway changes nothing).
  await loadBooklist(page, legacy);
  await clickDelete(page);
  m = await readLogo(page);
  saved = await saveBooklist(page);
  check(m.src === A && m.fallback && saved.images.branding === A,
    'a delete that reaches the fallback leaves the bifold logo alone', `branding is A ${saved.images.branding === A}`);

  /* ---------------------------------------------------------------- */
  /* Tour round trip: blank bifold box, then both logos back           */
  /* ---------------------------------------------------------------- */
  // enterTourMode blanks the logos and the tour writes its sample logo
  // straight into the uploader (tour.js applyTourBranding), behind the
  // per-format logo store; exitTourMode must still restore both.
  for (const [label, state] of [['both logos', both], ['bifold logo only (fallback)', legacy]]) {
    await loadBooklist(page, state);
    await switchTo(page, 'trifold');
    const beforeTri = await readLogo(page);
    await switchTo(page, 'bifold');
    const beforeBi = await readLogo(page);
    await switchTo(page, 'trifold');
    const beforeSaved = await saveBooklist(page);

    const entered = await page.evaluate(() => BooklistApp.enterTourMode());
    await settle(page, 300);
    m = await readLogo(page);
    check(entered && await shownFormat(page) === 'bifold' && !m.hasImage && !m.fallback && !m.hintShown,
      `tour (${label}): entering shows the bifold with an empty logo box`,
      `entered ${entered}, format ${await shownFormat(page)}, hasImage ${m.hasImage}, fallback ${m.fallback}`);
    await page.evaluate(() => {
      const img = document.querySelector('#branding-uploader img');
      img.src = 'assets/img/tour-branding-folio.png';
      img.dataset.isPlaceholder = 'false';
      document.querySelector('#branding-uploader').classList.add('has-image');
    });
    await page.evaluate(() => BooklistApp.exitTourMode());
    await settle(page, 400);

    m = await readLogo(page);
    check(await shownFormat(page) === 'trifold' && m.src === beforeTri.src && m.fallback === beforeTri.fallback
        && m.hintShown === beforeTri.hintShown,
      `tour (${label}): leaving restores the tri-fold box as it was`,
      `format ${await shownFormat(page)}, same src ${m.src === beforeTri.src}, fallback ${m.fallback} (was ${beforeTri.fallback})`);
    await switchTo(page, 'bifold');
    m = await readLogo(page);
    check(m.src === beforeBi.src && !m.fallback, `tour (${label}): leaving restores the bifold logo`, `same src ${m.src === beforeBi.src}`);
    await switchTo(page, 'trifold');
    const afterSaved = await saveBooklist(page);
    check(afterSaved.images.branding === beforeSaved.images.branding
        && afterSaved.images.brandingTrifold === beforeSaved.images.brandingTrifold,
      `tour (${label}): a Save after the tour writes the same branding and brandingTrifold`,
      `branding same ${afterSaved.images.branding === beforeSaved.images.branding}, `
      + `brandingTrifold ${String(afterSaved.images.brandingTrifold).slice(0, 30)} (was ${String(beforeSaved.images.brandingTrifold).slice(0, 30)})`);
  }

  check(errors.length === 0, 'no page errors', errors.join(' | '));
  await context.close();

  /* ---------------------------------------------------------------- */
  /* Tri-fold unavailable: the bifold logo shows, the tri-fold one kept */
  /* ---------------------------------------------------------------- */
  const off = await openApp(browser, origin, { path: '/index.html', viewport: { width: 1600, height: 2000 } });
  await loadBooklist(off.page, both);
  m = await readLogo(off.page);
  check(await shownFormat(off.page) === 'bifold' && m.src === A && !m.fallback,
    'without ?trifold=1 a tri-fold file shows its bifold logo', `format ${await shownFormat(off.page)}, same ${m.src === A}`);
  check(m.placeholderHint === SPEC.bifold.hint, 'and the bifold hint', m.placeholderHint);
  const offSaved = await saveBooklist(off.page);
  check(offSaved.images.branding === A && offSaved.images.brandingTrifold === B,
    'and Save keeps the tri-fold logo it cannot show');
  check(off.errors.length === 0, 'no page errors (tri-fold unavailable)', off.errors.join(' | '));
  await off.context.close();

  /* ---------------------------------------------------------------- */
  /* Branded instance: the library logo is the bifold's                */
  /* ---------------------------------------------------------------- */
  // A stubbed library config, dispatched the way library-config.js does.
  const LIB_LOGO = 'assets/img/libraries/test/logo.png';
  const lib = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
  await switchTo(lib.page, 'bifold');
  await lib.page.evaluate(path => {
    window.LIBRARY_CONFIG = { displayName: 'Test Library', brandingImagePath: path };
    window.LIBRARY_ID = 'test';
    window.dispatchEvent(new window.CustomEvent('library-config-ready', { detail: { config: window.LIBRARY_CONFIG } }));
  }, LIB_LOGO);
  await settle(lib.page, 800);
  m = await readLogo(lib.page);
  check(/libraries\/test\/logo\.png$/.test(m.src || '') && m.imgShown && !m.fallback && m.img.naturalW > 0,
    'branded: the library logo lands in the bifold box', `src ${m.src}, shown ${m.imgShown}, natural ${m.img.naturalW}`);
  let libSaved = await saveBooklist(lib.page);
  check(/libraries\/test\/logo\.png$/.test(libSaved.images.branding || '') && libSaved.images.brandingIsLibraryDefault === true
      && libSaved.images.brandingTrifold === null && libSaved.images.brandingTrifoldIsLibraryDefault === false,
    'branded: Save flags the bifold logo as the library default, no tri-fold logo',
    `branding ${libSaved.images.branding} (${libSaved.images.brandingIsLibraryDefault}), trifold ${libSaved.images.brandingTrifold} (${libSaved.images.brandingTrifoldIsLibraryDefault})`);
  const defaultBtnDisplay = p => p.evaluate(() => window.getComputedStyle(document.querySelector('#branding-uploader .branding-default-btn')).display);
  await clickDelete(lib.page);
  m = await readLogo(lib.page);
  check(!m.hasImage && await defaultBtnDisplay(lib.page) !== 'none', 'branded: delete empties the bifold box and offers Use Default',
    `hasImage ${m.hasImage}, Use Default ${await defaultBtnDisplay(lib.page)}`);
  await lib.page.evaluate(() => document.querySelector('#branding-uploader .branding-default-btn').click());
  await settle(lib.page, 400);
  m = await readLogo(lib.page);
  check(/libraries\/test\/logo\.png$/.test(m.src || '') && m.hasImage, 'branded: Use Default restores the library logo', `src ${m.src}`);
  await switchTo(lib.page, 'trifold');
  m = await readLogo(lib.page);
  check(/libraries\/test\/logo\.png$/.test(m.src || '') && m.fallback && m.hintShown,
    'branded: a library with no tri-fold logo shows its bifold logo in the tri-fold as the fallback', `src ${m.src}, fallback ${m.fallback}`);
  libSaved = await saveBooklist(lib.page);
  check(libSaved.images.brandingIsLibraryDefault === true && libSaved.images.brandingTrifold === null,
    'branded: Save during the fallback keeps the library flag and writes no tri-fold logo');
  check(lib.errors.length === 0, 'no page errors (branded)', lib.errors.join(' | '));
  await lib.context.close();
} finally {
  await browser.close();
  server.close();
}

if (failures) {
  console.log(`\n3.2: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('\n3.2: all checks passed');
