#!/usr/bin/env node
/**
 * Chunk CP-B.2 acceptance: the test gaps the December review found
 * (docs/trifold/PLAN.md, CP-B.2). The app was right in each case; no check
 * would have noticed if it stopped being right. Each check here was proven
 * by planting its fault once, with one exception: taking the save out of
 * setFormat changes nothing, because renderBooklist, which it calls, saves
 * too. The switch's autosave check catches only the loss of both.
 *
 *   - a full bifold (13, 14 and 15 titles) refuses one more from Quick
 *     Add's Single tab and from search-add, and puts nothing in a slot it
 *     hides
 *   - the tri-fold takes titles 16 to 20 from a spreadsheet paste and from
 *     search-add, up to its limit (18 or 20), and refuses the next one
 *   - on a branded instance, logos the user uploaded survive the library
 *     config arriving, in both formats and whichever is on screen
 *   - a format switch alone, and the wrap choice alone, are autosaved
 *   - titles the bifold hides keep their stars on a load with 12 shown
 *     titles starred
 *   - the extra covers grid is rebuilt on a switch
 *   - a logo still uploading during a switch lands in the format it
 *     started in
 *   - a `javascript:` tri-fold logo in a file is dropped
 *   - the preview chip's Tri-fold switch on a *.pages.dev host (served from
 *     this checkout through context.route): on, off, kept across a library
 *     switch, ?trifold= dropped from the address, gone once
 *     CONFIG.TRIFOLD_ENABLED is true
 *
 * `check:bifold -- --only=<name>` matching nothing is a unit test
 * (tests/trifold-check.test.js). Messages are checked for being there, not
 * for their wording, which belongs to the chunks that write them.
 */

import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { URL } from 'node:url';
import {
  REPO_ROOT, bookEntry, dispatchLibraryConfig, launchBrowser, loadBooklist, makeSolidCovers,
  openApp, readLogo, reloadDraft, saveBooklist, searchFor, serveRepo, settle, stubOpenLibrary,
  uploadGenerated,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const LOGO_INPUT = '#branding-uploader input[type="file"]';
const FORMAT_RADIO = f => `input[name="booklist-format"][value="${f}"]`;

/** A list of `n` titles T1..Tn from a saved state. `book(i)` adds to each entry. */
const listOf = (base, n, { format = 'bifold', qr = false, logo = false, count = null, book = () => ({}) } = {}) => {
  const s = JSON.parse(JSON.stringify(base));
  s.books = Array.from({ length: n }, (_, i) => bookEntry(i, { title: `T${i + 1}`, ...book(i) }));
  s.ui.format = format;
  s.ui.showQr = qr;
  s.ui.showBranding = logo;
  if (count) s.ui.collageCoverCount = count;
  return s;
};
const titles = state => state.books.map(b => (b.isBlank ? null : b.title));
const numbered = n => Array.from({ length: n }, (_, i) => `T${i + 1}`);
/** 20 slots: these titles, then blanks. */
const slots = list => JSON.stringify([...list, ...Array(20 - list.length).fill(null)]);

const switchTo = async (page, format) => {
  await page.evaluate(sel => document.querySelector(sel).click(), FORMAT_RADIO(format));
  await settle(page, 300);
};

/** Submit one title through Quick Add's Single tab; reports whether it was refused with a message. */
async function quickAddSingle(page, title) {
  await page.click('#quickAddBtn');
  await page.click('#quick-add-tab-single');
  // The modal focuses its fields from zero-delay timers; let them run, or
  // one can steal the focus from under fill().
  await page.evaluate(() => new Promise(ok => setTimeout(ok, 0)));
  await page.fill('#quick-add-title', title);
  await page.fill('#quick-add-author', 'A B');
  await page.click('#quick-add-submit-btn');
  await settle(page, 200);
  const said = await page.evaluate(() => {
    const e = document.querySelector('#quick-add-error');
    return e.offsetParent !== null && !e.hidden ? e.textContent.trim() : '';
  });
  if (said) await page.keyboard.press('Escape');
  return said;
}

/** Press the Add button of search result `i`; returns what the app then said, if anything. */
async function searchAdd(page, i) {
  await page.evaluate(i => {
    document.querySelector('#notification-area').innerHTML = '';
    document.querySelectorAll('#results-container .add-to-list-button')[i].click();
  }, i);
  await settle(page, 200);
  return page.evaluate(() => document.querySelector('#notification-area').textContent.trim());
}
const searchDocs = names => names.map((title, i) => ({ key: `/works/OL${i + 1}W`, title, author_name: ['A B'] }));

const { server, origin } = await serveRepo(8760);
const browser = await launchBrowser();

/** Run `fn` in a fresh context; page errors fail the section. */
async function section(name, fn, path = TRIFOLD) {
  const { context, page, errors } = await openApp(browser, origin, { path });
  try {
    await fn(page, await saveBooklist(page));
    check(!errors.length, `no page errors (${name})`, errors.join(' | '));
  } catch (e) {
    check(false, name, `stopped: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
}

/* ------------------------------------------------------------------------ */
/* The preview chip                                                         */
/* ------------------------------------------------------------------------ */

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
};
const PREVIEW = 'https://abc123.test-project.pages.dev/';

/**
 * A context where *.pages.dev is this checkout and Firestore lists one
 * public library. config.js is served with TRIFOLD_ENABLED set to
 * `launched`, whatever this checkout has, so launch day doesn't break the
 * checks of the unlaunched chip.
 */
async function previewContext({ launched = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await context.route(/^https:\/\/[^/]+\.pages\.dev\//, route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const file = join(REPO_ROOT, path === '/' ? 'index.html' : path);
    if (!file.startsWith(REPO_ROOT) || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
    let body = readFileSync(file);
    if (path.endsWith('/config.js')) {
      const flag = /TRIFOLD_ENABLED: (true|false)/;
      const text = body.toString('utf8');
      if (!flag.test(text)) throw new Error('config.js: TRIFOLD_ENABLED not found');
      body = text.replace(flag, `TRIFOLD_ENABLED: ${launched}`);
    }
    return route.fulfill({ status: 200, contentType: TYPES[extname(file)] || 'application/octet-stream', body });
  });
  await context.route(/firestore\.googleapis\.com/, route => route.fulfill({
    contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify({ documents: [{
      name: 'projects/x/databases/(default)/documents/libraries-public/testlib',
      fields: { displayName: { stringValue: 'Test Library' } },
    }] }),
  }));
  // Firebase itself is not reachable here: in library mode the page stays
  // behind its loading screen, chip and format control included in the DOM.
  await context.route(/gstatic\.com|openlibrary\.org|placehold\.co/, route => route.abort());
  const page = await context.newPage();
  page.on('dialog', d => d.accept());
  return { context, page };
}
const chipReady = async page => {
  await page.waitForSelector('.preview-helper-chip');
  await page.waitForTimeout(300);
};
const openPreview = async (page, url) => { await page.goto(url, { waitUntil: 'load' }); await chipReady(page); };
/** Open the chip's panel with the library list in, and read its Tri-fold switch and the page behind it. */
async function readChip(page) {
  await page.click('.preview-helper-chip');
  await page.waitForSelector('.preview-helper-option:has-text("Test Library")');
  return page.evaluate(() => {
    const sw = document.querySelector('.preview-helper-switch');
    return {
      offered: !!sw,
      on: sw ? sw.checked : null,
      formatShown: !document.getElementById('format-control').hidden,
      url: window.location.href,
    };
  });
}
/** Click something in the open panel that loads the page again. */
async function clickAndLoad(page, selector) {
  await Promise.all([page.waitForEvent('load'), page.click(selector)]);
  await chipReady(page);
}
const shows = (s, on) => s.offered && s.on === on && s.formatShown === on;

try {
  // 1. A full bifold refuses one more.
  for (const { n, qr, logo } of [{ n: 13, qr: true, logo: true }, { n: 14, qr: false, logo: true }, { n: 15, qr: false, logo: false }]) {
    await section(`full bifold, ${n} titles`, async (page, base) => {
      await stubOpenLibrary(page, searchDocs(['One More']));
      await loadBooklist(page, listOf(base, n, { qr, logo }));
      const quickSaid = await quickAddSingle(page, 'One More');
      let now = titles(await saveBooklist(page));
      check(quickSaid && JSON.stringify(now) === slots(numbered(n)),
        `bifold with ${n} titles: Quick Add (Single) refuses another, says so, and fills no hidden slot`,
        `said "${quickSaid}"; ${JSON.stringify(now)}`);
      await loadBooklist(page, listOf(base, n, { qr, logo }));
      await searchFor(page, 'more');
      const searchSaid = await searchAdd(page, 0);
      now = titles(await saveBooklist(page));
      check(searchSaid && JSON.stringify(now) === slots(numbered(n)),
        `bifold with ${n} titles: search-add refuses another, says so, and fills no hidden slot`,
        `said "${searchSaid}"; ${JSON.stringify(now)}`);
    });
  }

  // 2. The tri-fold takes titles 16 to 20.
  await section('tri-fold, spreadsheet paste', async (page, base) => {
    for (const { limit, back } of [{ limit: 20, back: false }, { limit: 18, back: true }]) {
      await loadBooklist(page, listOf(base, 0, { format: 'trifold', qr: back, logo: back }));
      await page.click('#quickAddBtn');
      await page.click('#quick-add-tab-multi');
      await page.fill('#quick-add-multi-text', Array.from({ length: limit + 1 }, (_, i) => `T${i + 1}\tA B\tF`).join('\n'));
      await page.click('#quick-add-submit-btn');
      await settle(page, 300);
      const left = (await page.inputValue('#quick-add-multi-text')).trim();
      await page.keyboard.press('Escape');
      const now = titles(await saveBooklist(page));
      check(JSON.stringify(now) === slots(numbered(limit)) && left.startsWith(`T${limit + 1}\t`) && !left.includes('\n'),
        `a ${limit + 1}-row paste fills the tri-fold's ${limit} slots in order and leaves the last row in the box`,
        `${JSON.stringify(now)}; left "${left}"`);
    }
  });
  for (const { from, limit, back } of [{ from: 15, limit: 20, back: false }, { from: 17, limit: 18, back: true }]) {
    await section(`tri-fold, search-add to ${limit}`, async (page, base) => {
      const added = Array.from({ length: limit - from }, (_, i) => `Found ${i + 1}`);
      await stubOpenLibrary(page, searchDocs([...added, 'One More']));
      await loadBooklist(page, listOf(base, from, { format: 'trifold', qr: back, logo: back }));
      await searchFor(page, 'found');
      for (let i = 0; i < added.length; i++) await searchAdd(page, i);
      const full = [...numbered(from), ...added];
      let now = titles(await saveBooklist(page));
      check(JSON.stringify(now) === slots(full),
        `search-add takes the tri-fold from ${from} titles to its limit of ${limit}`, JSON.stringify(now));
      const searchSaid = await searchAdd(page, added.length);
      const quickSaid = await quickAddSingle(page, 'One More');
      now = titles(await saveBooklist(page));
      check(searchSaid && quickSaid && JSON.stringify(now) === slots(full),
        `with ${limit} there, search-add and Quick Add (Single) both refuse another and say so`,
        `search "${searchSaid}", Quick Add "${quickSaid}"; ${JSON.stringify(now)}`);
    });
  }

  // 3. Uploaded logos survive the library config.
  for (const shown of ['bifold', 'trifold']) {
    await section(`uploaded logos, config arriving on the ${shown}`, async page => {
      const other = shown === 'bifold' ? 'trifold' : 'bifold';
      for (const f of [other, shown]) {
        await switchTo(page, f);
        await uploadGenerated(page, LOGO_INPUT, { width: 1900, height: 900, label: f, color: f === 'bifold' ? '#1f3a5f' : '#7a1f1f' });
        await settle(page, 600);
      }
      const mine = (await saveBooklist(page)).images;
      await dispatchLibraryConfig(page, {
        displayName: 'Test Library',
        brandingImagePath: 'assets/img/libraries/test/logo.png',
        brandingImagePathTrifold: 'assets/img/libraries/test/logo-trifold.png',
      });
      const applied = await page.evaluate(() => ['has-library-branding', 'has-library-branding-trifold']
        .filter(c => document.body.classList.contains(c)));
      check(applied.length === 2, `the library config was applied, both logos (${shown} on screen)`, `body classes: ${applied.join(', ') || 'neither'}`);
      const after = (await saveBooklist(page)).images;
      const isUpload = s => typeof s === 'string' && s.startsWith('data:image/');
      check(isUpload(mine.branding) && isUpload(mine.brandingTrifold) && mine.branding !== mine.brandingTrifold,
        `both formats hold their own uploaded logo (${shown} on screen)`);
      check(after.branding === mine.branding, `the uploaded bifold logo survives the library config (${shown} on screen)`,
        String(after.branding).slice(0, 60));
      check(after.brandingTrifold === mine.brandingTrifold, `the uploaded tri-fold logo survives the library config (${shown} on screen)`,
        String(after.brandingTrifold).slice(0, 60));
      const onScreen = (await readLogo(page)).src;
      check(onScreen === (shown === 'bifold' ? mine.branding : mine.brandingTrifold),
        `and the ${shown}'s upload is still the one on screen`, String(onScreen).slice(0, 60));
    });
  }

  // 4. One choice and nothing else is autosaved. Each waits out the Load's
  //    own autosave first, so only the choice's can carry it.
  await section('autosave of the format switch', async (page, base) => {
    await loadBooklist(page, listOf(base, 4));
    await settle(page, 1200);
    await switchTo(page, 'trifold');
    await reloadDraft(page, { format: 'trifold' });
    const s = await saveBooklist(page);
    check(s.ui.format === 'trifold' && s.books[3].title === 'T4', 'switching format and nothing else survives a reload', s.ui.format);
  });
  await section('autosave of the wrap choice', async (page, base) => {
    await loadBooklist(page, listOf(base, 4, { format: 'trifold' }));
    await settle(page, 1200);
    await page.evaluate(() => document.querySelector('#description-wrap-toggle').click());
    await reloadDraft(page, { format: 'trifold' });
    const s = await saveBooklist(page);
    check(s.ui.descriptionWrap.trifold === false && s.ui.descriptionWrap.bifold === false && s.books[3].title === 'T4',
      'the wrap choice and nothing else survives a reload', JSON.stringify(s.ui.descriptionWrap));
  });

  // 5. Stars and the extra covers grid.
  await section('hidden stars', async (page, base) => {
    const starred = i => i < 12 || i >= 15;
    await loadBooklist(page, listOf(base, 20, { book: i => ({ starred: starred(i) }) }));
    const got = (await saveBooklist(page)).books.map(b => b.includeInCollage);
    check(got.every((s, i) => s === starred(i)),
      'a bifold load with 12 shown titles starred leaves the 5 hidden titles their stars', JSON.stringify(got.map(Number)));
  });
  await section('extra covers grid', async (page, base) => {
    // 16 stars, 14 of them on titles the bifold shows. When 6.2 drops the
    // tri-fold's extras grid (SPEC.md, P5), this becomes "gone, then back".
    const covers = await makeSolidCovers(page, Array.from({ length: 17 }, (_, i) => `rgb(${i * 10}, 80, 90)`));
    await loadBooklist(page, listOf(base, 17, { count: 16, book: i => ({ cover: covers[i], starred: i !== 14 }) }));
    const fromList = () => page.evaluate(() => document.querySelectorAll('#extra-covers-grid .from-list').length);
    const seen = [await fromList()];
    await switchTo(page, 'trifold');
    seen.push(await fromList());
    await switchTo(page, 'bifold');
    seen.push(await fromList());
    check(JSON.stringify(seen) === '[2,4,2]', 'the extra covers grid is rebuilt on a switch, both ways (2, 4, 2 covers from the list)', JSON.stringify(seen));
  });

  // 6. Logos: an upload that a switch overtakes, and a script URL in a file.
  for (const start of ['trifold', 'bifold']) {
    await section(`upload overtaken by a switch, from the ${start}`, async page => {
      const other = start === 'bifold' ? 'trifold' : 'bifold';
      await switchTo(page, start);
      // Switch in the same event the file arrives in, before it can be read.
      await page.evaluate(({ input, radio }) => {
        document.querySelector(input).addEventListener('change', () => document.querySelector(radio).click(), { once: true });
      }, { input: LOGO_INPUT, radio: FORMAT_RADIO(other) });
      await uploadGenerated(page, LOGO_INPUT, { width: 1900, height: 900, label: 'LATE' });
      await settle(page, 900);
      const s = await saveBooklist(page);
      const own = { bifold: s.images.branding, trifold: s.images.brandingTrifold };
      check(s.ui.format === other && String(own[start]).startsWith('data:image/') && !own[other],
        `a logo still uploading when the ${start} is switched away lands in the ${start} only`,
        `on ${s.ui.format}; bifold ${String(own.bifold).slice(0, 20)}, tri-fold ${String(own.trifold).slice(0, 20)}`);
    });
  }
  await section('javascript: logo', async (page, base) => {
    const bad = listOf(base, 2, { format: 'trifold', logo: true });
    bad.images.brandingTrifold = 'javascript:alert(1)';
    await loadBooklist(page, bad);
    const state = await saveBooklist(page);
    // A Load that throws is rolled back to the list before it, which has no
    // logo either: only the file's titles prove this one was applied.
    check(state.ui.format === 'trifold' && JSON.stringify(titles(state)) === slots(numbered(2)),
      'the file with the javascript: logo loads, titles and format', `${state.ui.format}; ${JSON.stringify(titles(state))}`);
    const saved = state.images.brandingTrifold;
    const src = (await readLogo(page)).src;
    check(!saved && !/^javascript:/i.test(src || ''), 'a javascript: tri-fold logo in a file is dropped, not shown or saved back',
      `saved ${saved}, shown ${src}`);
  });

  // 7. The preview chip's Tri-fold switch.
  try {
    const { context, page } = await previewContext();
    await openPreview(page, PREVIEW);
    let s = await readChip(page);
    check(shows(s, false), 'preview chip: the Tri-fold switch starts off, and the page has no format switch', JSON.stringify(s));
    await clickAndLoad(page, '.preview-helper-toggle');
    s = await readChip(page);
    check(shows(s, true) && !s.url.includes('trifold='), 'preview chip: turned on, it reads on and the page has the format switch', JSON.stringify(s));
    await clickAndLoad(page, '.preview-helper-option:has-text("Test Library")');
    s = await readChip(page);
    check(shows(s, true) && s.url.includes('library=testlib'), 'preview chip: it stays on across a library switch', JSON.stringify(s));
    await clickAndLoad(page, '.preview-helper-toggle');
    s = await readChip(page);
    check(shows(s, false) && s.url.includes('library=testlib'), 'preview chip: turned off, it reads off, the format switch is gone and the library stays', JSON.stringify(s));

    // An address with ?trifold= wins for its load; using the switch drops it.
    await openPreview(page, `${PREVIEW}?trifold=1`);
    s = await readChip(page);
    check(shows(s, true), 'preview chip: ?trifold=1 beats a remembered off', JSON.stringify(s));
    await clickAndLoad(page, '.preview-helper-toggle');
    s = await readChip(page);
    check(shows(s, false) && !s.url.includes('trifold='), 'preview chip: turned off there, ?trifold=1 leaves the address and it stays off', JSON.stringify(s));
    await openPreview(page, `${PREVIEW}?trifold=0`);
    await page.click('.preview-helper-chip');
    await clickAndLoad(page, '.preview-helper-toggle');
    s = await readChip(page);
    check(shows(s, true) && !s.url.includes('trifold='), 'preview chip: turned on from ?trifold=0, the address is dropped and it stays on', JSON.stringify(s));
    await context.close();

    const after = await previewContext({ launched: true });
    await openPreview(after.page, PREVIEW);
    s = await readChip(after.page);
    check(!s.offered && s.formatShown, 'preview chip: once TRIFOLD_ENABLED is true the page has the format switch and the chip offers no Tri-fold switch', JSON.stringify(s));
    await after.context.close();
  } catch (e) {
    check(false, 'preview chip', `stopped: ${e.message.split('\n')[0]}`);
  }
} finally {
  await browser.close();
  server.close();
}

if (failures) {
  console.log(`\nCP-B.2: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nCP-B.2: all checks passed');
