/**
 * Shared helpers for driving the real Booklister app in Chromium.
 *
 * Built for the tri-fold work (docs/trifold/PLAN.md) so every chunk reuses
 * one tested harness instead of writing throwaway Playwright scripts.
 * check.mjs (the bifold regression check) is the first consumer; a chunk's
 * own acceptance script can import the same helpers:
 *
 *   import { openApp, buildFixture, captureScreen, capturePdf } from './lib.mjs';
 *
 * Like tools/og-image, nothing here is a project dependency. Chromium and
 * Playwright come from the machine: `playwright-core` if installed,
 * otherwise the globally installed `playwright` (the Claude Code cloud
 * image has one, found through NODE_PATH).
 *
 * Callbacks passed to page.evaluate() run in the browser. The tools/ ESLint
 * block only knows a handful of browser globals, so these callbacks reach
 * everything else through `window.` on purpose.
 */

import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

export const TOOL_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(TOOL_DIR, '..', '..');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.txt': 'text/plain',
};

/** config.js's text with CONFIG.TRIFOLD_ENABLED set to `launched`. */
export function configWithFlag(text, launched) {
  const flag = /TRIFOLD_ENABLED: (true|false)/;
  if (!flag.test(text)) throw new Error('config.js: TRIFOLD_ENABLED not found');
  return text.replace(flag, `TRIFOLD_ENABLED: ${launched}`);
}

/**
 * Serve the repo root on 127.0.0.1. Resolves to { server, origin }.
 * CHECK_PORT moves check:bifold off 8732, so two checkouts can run it at once.
 *
 * config.js is served with CONFIG.TRIFOLD_ENABLED off, whatever the file
 * says, because the chunk scripts check both what `?trifold=1` turns on and
 * that nothing shows without it: launching must not break them.
 * `launched: true` or `false` fixes it (8.1.mjs needs both), `null` serves
 * it as committed (check:bifold). The environment variable CHECK_LAUNCHED=1
 * (or 0) decides for every script that did not fix it, to rehearse a launch.
 */
export function serveRepo(port = Number(process.env.CHECK_PORT) || 8732, { launched } = {}) {
  const rehearsal = process.env.CHECK_LAUNCHED;
  const flag = typeof launched === 'boolean' ? launched : rehearsal ? rehearsal === '1' : launched === undefined ? false : null;
  const server = createServer((req, res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = join(REPO_ROOT, rel);
    if (!file.startsWith(REPO_ROOT) || !existsSync(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    const asIs = flag === null || relative(REPO_ROOT, file) !== join('assets', 'js', 'config.js');
    res.end(asIs ? readFileSync(file) : configWithFlag(readFileSync(file, 'utf8'), flag));
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => ok({ server, origin: `http://127.0.0.1:${port}` }));
  });
}

/** Launch Chromium. Exits with instructions if Playwright is missing. */
export async function launchBrowser() {
  let chromium;
  try {
    ({ chromium } = await import('playwright-core'));
  } catch {
    try {
      ({ chromium } = createRequire(import.meta.url)('playwright'));
    } catch {
      console.error(
        '\nPlaywright is not available. It is intentionally not a project\n' +
        'dependency; install it just for this run:\n\n' +
        '  npm install --no-save playwright-core\n' +
        '  npx playwright install chromium\n');
      process.exit(1);
    }
  }
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM
    || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  return chromium.launch(executablePath ? { executablePath } : {});
}

/**
 * Open the tool in a fresh context (empty IndexedDB and localStorage, so
 * no draft restores and Folio stays hidden). Fixed viewport so the
 * preview's fit-to-width zoom, and therefore every screenshot, is stable.
 */
export async function openApp(browser, origin, { path = '/index.html', viewport = { width: 1600, height: 1200 }, initScript = null } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true });
  // Runs before any page script on every load of this context, reloads included.
  if (initScript) await context.addInitScript(initScript);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin + path);
  // BooklistApp is a top-level const: a global name, but not a window property.
  await page.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
  // Toasts and the preview-host chip sit over the preview and would land in
  // element screenshots. Hiding them changes nothing on the print pages.
  await page.addStyleTag({ content: '#notification-area, .preview-helper-chip { display: none !important; }' });
  await page.waitForTimeout(300);
  return { context, page, errors };
}

/**
 * An `initScript` for openApp that keeps the function app.js hands to
 * window.folio.setContextProvider, so readFolioContext can read what
 * Folio would see. folio.js exposes no getter; this wraps the setter as
 * window.folio is assigned and changes nothing else.
 */
export function FOLIO_CONTEXT_PROBE() {
  let folio;
  Object.defineProperty(window, 'folio', {
    configurable: true,
    get: () => folio,
    set: value => {
      folio = value;
      if (value && typeof value.setContextProvider === 'function') {
        const set = value.setContextProvider;
        value.setContextProvider = fn => { window.__folioContextProvider = fn; return set(fn); };
      }
    },
  });
}

/** Folio's live context ({ bookCount, maxBooks, ... }); needs FOLIO_CONTEXT_PROBE. */
export async function readFolioContext(page) {
  return page.evaluate(() => (window.__folioContextProvider ? window.__folioContextProvider() : null));
}

/* ------------------------------------------------------------------------ */
/* Fixtures                                                                 */
/* ------------------------------------------------------------------------ */

/** Invented titles; no real books. Authors are "Last, First" as catalogs give them. */
export const SAMPLE_TITLES = [
  ['The Salt Orchard', 'Etxeberria, Marisol', 'FIC ETXEBERRIA'],
  ['Night Shift at the Lantern Hotel', 'Oduya, Kwame', 'FIC ODUYA'],
  ['Small Weathers', 'Park-Delgado, Ines', '811.6 PARK'],
  ["The Cartographer's Daughter", 'Abramsky, Lior', 'FIC ABRAMSKY'],
  ['Feeding Twelve: Recipes for a Crowded Table', 'Tamayo, Rosa', '641.5 TAMAYO'],
  ['Iron Kite', 'Malhotra, Dev', 'SF MALHOTRA'],
  ['What the River Keeps', 'Lightfoot, Amara', 'FIC LIGHTFOOT'],
  ['Patron Saint of Lost Keys', 'Bell, Teodoro', 'FIC BELL'],
  ['Quiet Machines', 'Sato, Hana', '609 SATO'],
  ['The Last Good Summer', 'Achebe-Ross, Jordan', 'FIC ACHEBE-ROSS'],
  ['Bone Garden', 'Navarro, Celeste', 'MYS NAVARRO'],
  ['Letters to the Next Librarian', 'Okonkwo, Mabel', '020 OKONKWO'],
  ['Glass Tigers', 'Mehta-Collins, Arjun', 'GN MEHTA'],
  ['A Map of Unsent Things', 'Haddad, Yusra', 'FIC HADDAD'],
  ['Low Tide Choir', 'Whitaker, Fen', 'FIC WHITAKER'],
  ['The Patient Garden', 'Adeyemi, Oluwaseun', '635 ADEYEMI'],
  ['Sunday at the Laundromat', 'Ortega, Paz', 'FIC ORTEGA'],
  ['Northbound', 'Reyes, Callum', 'FIC REYES'],
  ['Thread and Bone', 'Rahman, Ayesha', 'FAN RAHMAN'],
  ['The Weight of Light', 'Moreau, Ellis', 'FIC MOREAU'],
];

/**
 * Descriptions of deliberately mixed length. Index 3 is about as long as the
 * Magic button ever writes (~293 characters) and ends in descenders, so it
 * exercises the bottom-padding buffer wherever it lands.
 */
export const SAMPLE_DESCRIPTIONS = [
  'A widowed beekeeper inherits a failing orchard on the Basque coast, along with a feud older than the trees.',
  'A desk clerk at a crumbling Accra hotel starts logging the strange requests of guests who check in after midnight. Each note brings him closer to the one room nobody is allowed to book.',
  'Poems about rain on bus windows, a grandmother’s kitchen radio, and the quiet weather that lives inside a family.',
  'A ferry pilot’s daughter finds a stranger asleep in the wheelhouse, carrying a letter for her mother and a map of a town that does not exist. Following it north means leaving everything she knows, gripping hope, judging nothing, and quietly jumping toward a joyful, giggly, puppy-happy August.',
  'A home cook raising a blended family of ten shares the recipes, budgets, and small rituals that keep everyone fed.',
  'On a tidally locked moon, a teenage glider pilot races the storm line that divides endless day from endless night. Winning means a seat off-world.',
];

/**
 * The text SPEC.md section 3's measured fit (~15 px between blocks with
 * every description at the Magic button's ceiling) was measured with: the
 * mockup's longest description (docs/trifold/mockup.html, LONGEST), 285
 * characters of ordinary words. SAMPLE_DESCRIPTIONS[3] is longer (293) and
 * ends in long words, so it takes a line more in a narrow column.
 */
export const SPEC_LONGEST_DESCRIPTION = 'On the night the river freezes for the first time in a century, a ferry pilot’s daughter finds a stranger asleep in the wheelhouse, carrying a letter for her mother and a map of a town that does not exist. Following it north means leaving everything she knows, and trusting him anyway.';

/**
 * Width/height of each sample cover, cycling. Mostly books (2:3), plus the
 * shapes catalogs really hold: square (music, many audiobooks), wide
 * picture books, DVD cases.
 */
export const SAMPLE_COVER_ASPECTS = [2 / 3, 2 / 3, 1, 2 / 3, 4 / 3, 2 / 3, 0.71, 2 / 3];

/** Draw deterministic abstract covers in the page; returns PNG data URLs. */
async function makeCovers(page, count) {
  return page.evaluate(({ count, aspects }) => {
    const rand = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const out = [];
    for (let i = 0; i < count; i++) {
      const a = aspects[i % aspects.length];
      const W = 300, H = Math.round(300 / a);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'); const r = rand(i * 7919 + 17);
      const hue = Math.floor(r() * 360), hue2 = (hue + 140) % 360;
      x.fillStyle = `hsl(${hue} 45% 32%)`; x.fillRect(0, 0, W, H);
      x.fillStyle = `hsl(${hue2} 60% 60%)`;
      if (i % 3 === 0) { x.beginPath(); x.arc(W / 2, H * 0.6, W * 0.3, 0, Math.PI * 2); x.fill(); }
      else if (i % 3 === 1) { for (let k = 0; k < 6; k++) x.fillRect(0, H * 0.35 + k * H * 0.08, W, H * 0.04); }
      else { x.beginPath(); x.moveTo(0, H * 0.9); x.lineTo(W / 2, H * 0.4); x.lineTo(W, H * 0.9); x.fill(); }
      x.fillStyle = 'rgba(255,255,255,0.9)';
      x.fillRect(W * 0.2, H * 0.08, W * 0.6, H * 0.05);
      out.push(c.toDataURL('image/png'));
    }
    return out;
  }, { count, aspects: SAMPLE_COVER_ASPECTS });
}

/**
 * Plain covers in the given CSS colors (one per entry), as PNG data URLs.
 * For checks that need to tell which titles reached the generated cover.
 */
export async function makeSolidCovers(page, colors, { width = 300, height = 450 } = {}) {
  return page.evaluate(({ colors, width, height }) => colors.map(color => {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, width, height);
    return c.toDataURL('image/png');
  }), { colors, width, height });
}

/** `n` (up to 20) solid cover colors, one per title, far enough apart to tell on a finished cover. */
export const coverHues = n => Array.from({ length: n }, (_, i) => `hsl(${i * 18} 100% ${i % 2 ? 30 : 60}%)`);

/** Which of these colors (coverHues) are on the front cover, as title numbers (1-based). */
export const readTitlesOnCover = (page, hues) => page.evaluate(hues => {
  const probe = document.createElement('canvas'); probe.width = probe.height = 1;
  const px = probe.getContext('2d');
  const rgb = hues.map(h => { px.fillStyle = h; px.fillRect(0, 0, 1, 1); return Array.from(px.getImageData(0, 0, 1, 1).data); });
  const img = document.querySelector('#front-cover-uploader img');
  const c = document.createElement('canvas'); c.width = 200; c.height = 480;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, 200, 480);
  const d = x.getImageData(0, 0, 200, 480).data;
  const counts = hues.map(() => 0);
  for (let i = 0; i < d.length; i += 4) {
    rgb.forEach((h, k) => { if (Math.abs(d[i] - h[0]) + Math.abs(d[i + 1] - h[1]) + Math.abs(d[i + 2] - h[2]) < 24) counts[k]++; });
  }
  return counts.map((n, k) => (n > 60 ? k + 1 : 0)).filter(Boolean);
}, hues);

/**
 * A title as a saved state carries it (serializeState's book shape), for
 * building .booklist fixtures by hand. `cover` is a data URL or null.
 */
export function bookEntry(i, { title, author, callNumber, cover = null, starred = false } = {}) {
  const [t, a, c] = SAMPLE_TITLES[i % SAMPLE_TITLES.length];
  const call = callNumber ?? c;
  return {
    key: `fixture-${i}-${Math.random().toString(36).slice(2, 8)}`,
    isBlank: false,
    title: title ?? t,
    author: author ?? a,
    callNumber: call,
    authorDisplay: `By ${author ?? a} - ${call}`,
    description: SAMPLE_DESCRIPTIONS[i % SAMPLE_DESCRIPTIONS.length],
    cover_ids: [],
    currentCoverIndex: 0,
    customCoverData: cover,
    includeInCollage: starred,
  };
}

/* ------------------------------------------------------------------------ */
/* Fit fixtures (chunks 4.2 and 4.3)                                        */
/* ------------------------------------------------------------------------ */

/** The longest of SAMPLE_DESCRIPTIONS (293 characters, ending in descenders). */
export const LONG_DESCRIPTION = SAMPLE_DESCRIPTIONS.reduce((a, b) => (b.length > a.length ? b : a));

/** "Etxeberria, Marisol" -> "By Marisol Etxeberria": one line, as the mockup's authors. */
export const plainByline = i => `By ${SAMPLE_TITLES[i % SAMPLE_TITLES.length][1].split(', ').reverse().join(' ')}`;

/** "By Marisol Etxeberria - FIC ETXEBERRIA": the line search-add and Quick Add write (app.js). */
export const appByline = i => `${plainByline(i)} - ${SAMPLE_TITLES[i % SAMPLE_TITLES.length][2]}`;

/** Cover shapes `shapedCovers` returns, in order. */
export const COVER_SHAPES = ['book', 'square', 'wide'];

/** A book (2:3), a square and a wide (4:3) cover, as data URLs (COVER_SHAPES order). */
export async function shapedCovers(page) {
  const book = (await makeSolidCovers(page, ['#7a1f1f'], { width: 300, height: 450 }))[0];
  const square = (await makeSolidCovers(page, ['#6b3fa0'], { width: 400, height: 400 }))[0];
  const wide = (await makeSolidCovers(page, ['#2f7f7f'], { width: 480, height: 360 }))[0];
  return [book, square, wide];
}

/**
 * A list state built from `base` (a saveBooklist() result) holding
 * `count` titles T1..Tn in `format`. `description(i)` and `byline(i)`
 * pick each title's text (no byline: bookEntry's unflipped
 * "By Last, First - CALL"); covers cycle through `covers`.
 */
export function listState(base, covers, { format = 'trifold', count, qr = false, logo = false, wrap = true, description, byline, slots = 20 }) {
  const state = JSON.parse(JSON.stringify(base));
  state.ui.format = format;
  state.ui.showQr = qr;
  state.ui.showBranding = logo;
  state.ui.descriptionWrap = { bifold: false, trifold: wrap };
  state.books = Array.from({ length: slots }, (_, i) => {
    if (i >= count) return { ...base.books[i] };
    const entry = { ...bookEntry(i, { title: `T${i + 1}`, cover: covers[i % covers.length] }), description: description(i) };
    if (byline) entry.authorDisplay = byline(i);
    return entry;
  });
  return state;
}

/**
 * listState with every one of the 20 slots filled and real titles
 * (SAMPLE_TITLES), for fit checks: their lengths are what makes a title
 * one line or two. 4.2's cases: (a) SPEC_LONGEST_DESCRIPTION +
 * plainByline, (b) the same + appByline, (c) LONG_DESCRIPTION +
 * appByline, (c2) LONG_DESCRIPTION with no byline (overfull, withEarlierType).
 */
export function fitState(base, covers, { description, byline, ...rest }) {
  const state = listState(base, covers, { count: 20, description, byline, ...rest });
  state.books.forEach((b, i) => { b.title = SAMPLE_TITLES[i % SAMPLE_TITLES.length][0]; });
  return state;
}

/**
 * The list text the tri-fold started with until chunk 9.3 (the bifold's:
 * Georgia 13, Calibri bold 12, Calibri 11), set on the tri-fold itself.
 * Checks of what happens when a panel is too full use it: the numbers they
 * pin were measured in it, and stay whatever type the tool starts with.
 */
export function withEarlierType(state) {
  const type = (font, sizePt, bold) => ({ font, sizePt, bold });
  const calibri = "'Calibri', sans-serif";
  state.styles.trifoldListStyles = { title: type("'Georgia', serif", 13, false), author: type(calibri, 12, true), desc: type(calibri, 11, false) };
  return state;
}

/**
 * One panel's fit from measureTitleBlocks' blocks (one panel's, in
 * order): the gaps between its blocks, and its spare room (the content
 * height less what every block needs: its box or its text, whichever
 * reaches lower). Negative spare is how far it is short. `overflow` are
 * the blocks whose text passes their bottom, `runInto` how far any
 * title's text reaches past the next block's top (the panel's content
 * bottom for the last); negative is room left.
 */
export function panelFit(bs, { tol = 0.5 } = {}) {
  const gaps = bs.slice(1).map((b, i) => b.block.top - bs[i].block.bottom);
  const need = bs.reduce((sum, b) => sum + Math.max(b.block.bottom, b.textBottom) - b.block.top, 0);
  const spare = bs[0].panelContent.height - need;
  const overflow = bs.filter(b => b.textBottom > b.block.bottom + tol);
  const runInto = Math.max(...bs.map((b, i) => b.textBottom - (i + 1 < bs.length ? bs[i + 1].block.top : b.panelContent.bottom)));
  return { gaps, minGap: gaps.length ? Math.min(...gaps) : Infinity, spare, overflow, runInto };
}

/**
 * Answer Open Library from the test instead of the network: every search
 * returns `docs` (Open Library's search.json doc shape: key, title,
 * author_name, cover_i), and every other openlibrary.org request (the
 * carousel's editions lookup, cover images) an empty answer. Call before
 * searching; run a search with `searchFor`.
 */
export async function stubOpenLibrary(page, docs) {
  await page.route(/openlibrary\.org\//, route => {
    const url = route.request().url();
    if (url.includes('/search.json')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ numFound: docs.length, docs }) });
    }
    if (url.includes('covers.openlibrary.org')) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ entries: [], size: 0 }) });
  });
}

/** Run a keyword search from the Search tab and wait for its result cards. */
export async function searchFor(page, keyword) {
  await setFieldValue(page, '#keywordInput', keyword);
  await page.evaluate(() => document.querySelector('#search-form').requestSubmit());
  await page.waitForSelector('#results-container .add-to-list-button');
}

/** Upload a generated image to a file input inside `selector`. */
/**
 * Upload a generated image (a block of `color`, a yellow square and
 * `label`) through a file input, as a user picking a file would.
 */
export async function uploadGenerated(page, inputSelector, { width, height, label, color = '#1f3a5f' }) {
  await page.evaluate(async ({ inputSelector, width, height, label, color }) => {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const x = c.getContext('2d');
    x.fillStyle = color; x.fillRect(0, 0, width, height);
    x.fillStyle = '#f2c14e'; x.fillRect(height * 0.15, height * 0.15, height * 0.7, height * 0.7);
    x.fillStyle = '#ffffff'; x.font = `bold ${Math.round(height * 0.3)}px sans-serif`;
    x.textBaseline = 'middle'; x.fillText(label, height * 1.05, height / 2);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
    const dt = new window.DataTransfer();
    dt.items.add(new window.File([blob], 'generated.png', { type: 'image/png' }));
    const input = document.querySelector(inputSelector);
    input.files = dt.files;
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  }, { inputSelector, width, height, label, color });
}

/**
 * Upload an image the test drew itself (a data URL) through a file input,
 * as a user picking a file would. Added for the print kit (chunk 5.1).
 */
export async function uploadDataUrl(page, inputSelector, dataUrl, name = 'upload.png') {
  await page.evaluate(async ({ inputSelector, dataUrl, name }) => {
    const blob = await (await window.fetch(dataUrl)).blob();
    const dt = new window.DataTransfer();
    dt.items.add(new window.File([blob], name, { type: blob.type || 'image/png' }));
    const input = document.querySelector(inputSelector);
    input.files = dt.files;
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  }, { inputSelector, dataUrl, name });
}

/**
 * How much of each region of an image is ink: for every `{ name, x, y, w,
 * h }` (in the image's own px), the share of its pixels whose average
 * channel is under `threshold` (0 to 1). Added for the print kit (5.1),
 * to prove no panel of an exported page came out blank.
 */
export async function inkByRegion(page, png, regions, { threshold = 235 } = {}) {
  return page.evaluate(async ({ b64, regions, threshold }) => {
    const img = new Image();
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = 'data:image/png;base64,' + b64; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const out = {};
    for (const r of regions) {
      const w = Math.max(1, Math.round(r.w)), h = Math.max(1, Math.round(r.h));
      const d = x.getImageData(Math.round(r.x), Math.round(r.y), w, h).data;
      let ink = 0;
      for (let i = 0; i < d.length; i += 4) if ((d[i] + d[i + 1] + d[i + 2]) / 3 < threshold) ink++;
      out[r.name] = ink / (w * h);
    }
    return { width: img.width, height: img.height, ink: out };
  }, { b64: png.toString('base64'), regions, threshold });
}

/**
 * Set a form field that may sit in a sidebar tab that isn't open (Playwright
 * won't type into hidden fields), firing the input event a keystroke would.
 */
export async function setFieldValue(page, selector, value) {
  await page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector);
    el.value = value;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
  }, { selector, value });
}

/** List-item blocks in list order (inside left, inside right, back), as app.js orders them. */
async function setDescriptions(page, texts) {
  await page.evaluate(texts => {
    const blocks = ['#inside-left-panel', '#inside-right-panel', '#back-cover-panel']
      .flatMap(sel => Array.from(document.querySelectorAll(`${sel} > .list-item`)))
      .filter(b => b.style.display !== 'none');
    blocks.forEach((b, i) => {
      const d = b.querySelector('.description-field');
      if (!d || !b.querySelector('.title-field').innerText.trim() || b.querySelector('.title-field').innerText.includes('[')) return;
      d.focus(); d.innerText = texts[i % texts.length];
      d.dispatchEvent(new window.Event('input', { bubbles: true })); d.blur();
    });
  }, texts);
}

/**
 * Build a list the way a librarian would: Quick Add paste (covers included),
 * descriptions typed in, header text, QR code and branding.
 *
 *   titles:   how many titles to add (Quick Add auto-stars the first 12)
 *   qr:       keep the QR code on and generate one (false switches it off)
 *   branding: keep the logo on and upload a generated one (false: off)
 */
export async function buildFixture(page, { titles = 13, qr = true, branding = true } = {}) {
  // Toggle the back-cover elements first, so the title limit is right when
  // the paste lands.
  for (const [id, want] of [['#toggle-qr-code', qr], ['#toggle-branding', branding]]) {
    if (await page.isChecked(id) !== want) await page.evaluate(sel => document.querySelector(sel).click(), id);
  }
  const covers = await makeCovers(page, titles);
  const tsv = SAMPLE_TITLES.slice(0, titles).map(([t, a, c], i) => [t, a, c, covers[i]].join('\t')).join('\n');
  await page.click('#quickAddBtn');
  await page.click('#quick-add-tab-multi');
  await page.fill('#quick-add-multi-text', tsv);
  await page.click('#quick-add-submit-btn');
  await page.waitForFunction(n => {
    const filled = Array.from(document.querySelectorAll('.list-item .title-field'))
      .filter(f => f.innerText.trim() && !f.innerText.includes('['));
    return filled.length >= n;
  }, titles);
  await setDescriptions(page, SAMPLE_DESCRIPTIONS);
  await page.fill('#list-name-input', 'Staff Picks');
  await setFieldValue(page, '#cover-title-input', 'Staff Picks\nWinter Reads');
  if (qr) {
    await page.evaluate(() => {
      const t = document.querySelector('#qr-code-text');
      t.focus(); t.innerText = 'Scan to find every title on this list in the catalog and place a hold.';
      t.dispatchEvent(new window.Event('input', { bubbles: true })); t.blur();
    });
    await setFieldValue(page, '#qr-url-input', 'https://example.org/lists/staff-picks');
    await page.evaluate(() => document.querySelector('#generate-qr-button').click());
  }
  if (branding) {
    await uploadGenerated(page, '#branding-uploader input[type="file"]', { width: 3000, height: 900, label: 'LIBRARY' });
    await page.waitForFunction(() => {
      const img = document.querySelector('#branding-uploader img');
      return img && img.src.startsWith('data:') && img.getAttribute('data-is-placeholder') !== 'true' && img.complete;
    });
  }
  await settle(page);
}

/**
 * The back panel's logo box as shown: the image's src, whether it is the
 * tri-fold's fallback (the bifold logo shown because the tri-fold has
 * none) and its hint, the empty box's size hint, the delete button's
 * display while the box is hovered, and the box and image sizes in sheet
 * px (zoom-independent) with the image's natural size. `printMode` reads
 * it with print mode on.
 */
export async function readLogo(page, { printMode = false } = {}) {
  const box = await page.$('#branding-uploader');
  // Hovering reveals the delete button where the box has its own image.
  await box.hover({ force: true }).catch(() => {});
  const out = await page.evaluate(printMode => {
    const area = document.getElementById('preview-area');
    if (printMode) area.classList.add('print-mode');
    const up = document.getElementById('branding-uploader');
    const img = up.querySelector('img');
    const hint = up.querySelector('.branding-fallback-hint');
    const del = up.querySelector('.branding-delete-btn');
    const page1 = document.getElementById('print-page-1');
    // Sheet px: the page's layout width over its on-screen width.
    const scale = page1.offsetWidth / page1.getBoundingClientRect().width;
    const r = el => { const b = el.getBoundingClientRect(); return { w: b.width * scale, h: b.height * scale, x: b.left * scale, y: b.top * scale }; };
    const shown = el => !!el && !el.hidden && window.getComputedStyle(el).display !== 'none' && window.getComputedStyle(el).visibility !== 'hidden';
    const res = {
      src: img.getAttribute('src'),
      hasImage: up.classList.contains('has-image'),
      imgShown: shown(img) && up.classList.contains('has-image'),
      fallback: up.classList.contains('is-fallback'),
      hintShown: shown(hint),
      hintText: hint ? hint.textContent.replace(/\s+/g, ' ').trim() : '',
      placeholderHint: (up.querySelector('.placeholder-text .logo-size-hint') || {}).textContent || '',
      placeholderShown: shown(up.querySelector('.placeholder-text')),
      deleteDisplay: window.getComputedStyle(del).display,
      box: r(up),
      img: { ...r(img), naturalW: img.naturalWidth, naturalH: img.naturalHeight },
      hint: hint && shown(hint) ? r(hint) : null,
    };
    if (printMode) area.classList.remove('print-mode');
    return res;
  }, printMode);
  await page.mouse.move(0, 0);
  return out;
}

/* ------------------------------------------------------------------------ */
/* Save and Load                                                            */
/* ------------------------------------------------------------------------ */

/** Press Save and return the downloaded .booklist, parsed. */
export async function saveBooklist(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => document.querySelector('#save-list-button').click()),
  ]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Load a state through the real Load button's file input; resolves once applied. */
export async function loadBooklist(page, state, name = 'fixture.booklist') {
  await page.setInputFiles('#load-list-input', {
    name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)),
  });
  // The handler clears the input once the file is applied.
  await page.waitForFunction(() => !document.querySelector('#load-list-input').files.length);
  await settle(page, 300);
}

/**
 * Let the autosave land, reload the page and wait for the IndexedDB draft
 * to be restored. `format` is the format the draft should reopen in: the
 * restore is async, and the preview's format marker changing to it is the
 * sign applyState has run. Resolves even if it never does, so the caller's
 * check reports the mismatch.
 */
export async function reloadDraft(page, { format } = {}) {
  await settle(page, 1200);
  await page.reload();
  await page.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
  if (format) {
    await page.waitForFunction(f => document.querySelector('#preview-area').dataset.format === f, format, { timeout: 5000 })
      .catch(() => {});
  }
  await page.addStyleTag({ content: '#notification-area, .preview-helper-chip { display: none !important; }' });
  await settle(page, 300);
}

/** Wait out debounced saves, cover regeneration, web fonts and image decoding. */
export async function settle(page, ms = 900) {
  await page.waitForTimeout(ms);
  await page.evaluate(async () => {
    // Until the fonts' stylesheet is in, document.fonts.ready waits for nothing.
    const sheet = document.getElementById('google-fonts-css');
    for (let i = 0; i < 100 && sheet && sheet.media === 'print'; i++) await new Promise(ok => window.setTimeout(ok, 50));
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map(i => (i.decode ? i.decode().catch(() => {}) : null)));
  });
}

/* ------------------------------------------------------------------------ */
/* Title blocks and reordering                                              */
/* ------------------------------------------------------------------------ */

/** Every panel that holds titles in some format, tri-fold title order. */
export const TITLE_PANEL_IDS = ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'];

/**
 * The shown title blocks of every title panel, in DOM order:
 * { '<panel id>': [{ title, number, controlsRight }] }. `title` is the
 * title field's text, `number` the position box's value.
 */
export async function readTitlePanels(page) {
  return page.evaluate(ids => {
    const shown = el => window.getComputedStyle(el).display !== 'none';
    const out = {};
    for (const id of ids) {
      const panel = document.getElementById(id);
      out[id] = Array.from(panel.querySelectorAll(':scope > .list-item')).filter(shown).map(item => ({
        title: item.querySelector('.title-field')?.innerText.trim(),
        number: Number(item.querySelector('.item-number')?.value),
        controlsRight: !!item.querySelector('.list-item-controls')?.classList.contains('controls-right'),
      }));
    }
    return out;
  }, TITLE_PANEL_IDS);
}

/** The centre of an element in viewport pixels (null when it is missing). */
async function centreOf(page, selector, { dx = 0.5, dy = 0.5 } = {}) {
  return page.evaluate(({ selector, dx, dy }) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * dx, y: r.top + r.height * dy };
  }, { selector, dx, dy });
}

/**
 * Drag a title block by its drag handle with the real pointer (Sortable's
 * pointer mode, as in the app) and drop it at a point over another block.
 *
 *   from:   selector of the block to drag (a `.list-item`)
 *   to:     selector of the element to drop over, or a viewport point
 *           { x, y } to drop at
 *   at:     where on `to`, as fractions of its box ({ dx, dy }); the
 *           default is the middle of a block's cover box side
 *   via:    viewport points ({ x, y }) the pointer passes through, and
 *           rests on briefly, on its way to `to`
 *
 * Reads the page just before the drop and returns
 * { ghost: { panel, number, controlsRight }, numbers: [...], copy }: the
 * placeholder's panel, its live position number and controls side,
 * every shown block's live number in list order (TITLE_PANEL_IDS order
 * filtered to the panels that show), and the cover box of the copy that
 * follows the pointer ({ boxW, boxH } in layout px, or null).
 */
export async function dragTitle(page, from, to, { at = { dx: 0.15, dy: 0.5 }, steps = 24, via = [] } = {}) {
  const handle = await centreOf(page, `${from} .drag-handle`);
  if (!handle) throw new Error(`dragTitle: no drag handle in ${from}`);
  await page.mouse.move(handle.x, handle.y);
  await page.waitForTimeout(80);
  await page.mouse.down();
  // A first small move starts Sortable's pointer drag.
  await page.mouse.move(handle.x + 4, handle.y + 4, { steps: 2 });
  await page.waitForTimeout(80);
  for (const p of via) {
    await page.mouse.move(p.x, p.y, { steps });
    await page.waitForTimeout(200);
    await page.mouse.move(p.x + 1, p.y + 1, { steps: 2 });
    await page.waitForTimeout(200);
  }
  const target = typeof to === 'string' ? await centreOf(page, to, at) : to;
  if (!target) { await page.mouse.up(); throw new Error(`dragTitle: no drop target ${to}`); }
  await page.mouse.move(target.x, target.y, { steps });
  await page.waitForTimeout(250);
  // A last nudge on the spot lets Sortable settle the placeholder.
  await page.mouse.move(target.x + 1, target.y + 1, { steps: 2 });
  await page.waitForTimeout(300);
  const mid = await page.evaluate(ids => {
    const ghost = document.querySelector('.list-item.sortable-ghost');
    const shown = el => window.getComputedStyle(el).display !== 'none';
    const numbers = ids.map(id => document.getElementById(id)).filter(shown)
      .flatMap(p => Array.from(p.querySelectorAll(':scope > .list-item')))
      .map(item => Number(item.querySelector('.item-number')?.value));
    return {
      ghost: ghost ? {
        panel: ghost.parentElement?.id,
        number: Number(ghost.querySelector('.item-number')?.value),
        controlsRight: !!ghost.querySelector('.list-item-controls')?.classList.contains('controls-right'),
      } : null,
      numbers,
      copy: (() => {
        const box = document.querySelector('body > .list-item.sortable-fallback > .cover-uploader');
        return box ? { boxW: box.offsetWidth, boxH: box.offsetHeight } : null;
      })(),
    };
  }, TITLE_PANEL_IDS);
  await page.mouse.up();
  // Park the pointer only after the drop: a pointer near the window's
  // top-left corner mid-drag is itself a test case (a hidden, empty panel
  // sits there at 0 x 0; see chunks/2.3.mjs).
  await page.mouse.move(0, 0);
  await settle(page, 400);
  return mid;
}

/* ------------------------------------------------------------------------ */
/* Cover collage                                                            */
/* ------------------------------------------------------------------------ */

/** The collage variants the bifold offers: six layouts, Classic with and without shelves. */
export const COLLAGE_VARIANTS = [
  { name: 'classic', layout: 'classic', shelves: false },
  { name: 'bookshelf', layout: 'classic', shelves: true },
  { name: 'honeycomb', layout: 'honeycomb', shelves: false },
  { name: 'jigsaw', layout: 'jigsaw', shelves: false },
  { name: 'masonry', layout: 'masonry', shelves: false },
  { name: 'staggered', layout: 'staggered', shelves: false },
  { name: 'tilted', layout: 'tilted', shelves: false },
];

/** Select a layout and press Create Cover; resolves when the new cover is in place. */
export async function createCover(page, { layout, shelves }) {
  const before = await page.evaluate(() => document.querySelector('#front-cover-uploader img').src);
  await page.evaluate(({ layout, shelves }) => {
    document.querySelector(`.layout-option[data-layout="${layout}"]`).click();
    const t = document.querySelector('#show-shelves-toggle');
    if (t && t.checked !== shelves) t.click();
    document.querySelector('#generate-cover-button').click();
  }, { layout, shelves });
  await page.waitForFunction(prev => {
    const img = document.querySelector('#front-cover-uploader img');
    const btn = document.querySelector('#generate-cover-button');
    return img.src.startsWith('data:') && img.src !== prev && img.complete && !btn.disabled;
  }, before, { timeout: 60000 });
  await settle(page, 400);
}

/** The Title, Author and Description boxes: { title, author, desc }, each { font, sizePt (null: emptied), color, bold, italic }. */
export const readListStyleBoxes = page => page.evaluate(() => Object.fromEntries(['title', 'author', 'desc'].map(key => {
  const box = document.querySelector(`[data-style-group="${key}"]`);
  const on = kind => box.querySelector(`.${kind}-toggle`).classList.contains('active');
  return [key, {
    font: box.querySelector('.font-select').value,
    sizePt: parseFloat(box.querySelector('.font-size-input').value) || null,
    color: box.querySelector('.color-picker').value,
    bold: on('bold'),
    italic: on('italic'),
  }];
})));

/**
 * An `initScript` for openApp that notes every text line and filled box
 * drawn on a cover-sized canvas, so readHeaderBar can tell how the title
 * bar came out. Changes nothing that is drawn.
 */
export function HEADER_BAR_PROBE() {
  const ops = window.__coverOps = [];
  const P = window.CanvasRenderingContext2D.prototype;
  const { fillText, fillRect } = P;
  const isCover = ctx => ctx.canvas.height === 4800;
  P.fillRect = function(x, y, w, h) {
    if (isCover(this)) ops.push({ rect: true, y, h, w, canvasW: this.canvas.width });
    return fillRect.apply(this, arguments);
  };
  P.fillText = function(text) {
    if (isCover(this)) ops.push({ text, font: this.font, w: this.measureText(text).width });
    return fillText.apply(this, arguments);
  };
}

/**
 * The title bar of the last cover drawn (needs HEADER_BAR_PROBE): its lines
 * as wrapped, each with its size in points, its height as a share of the
 * page, and the narrowest space beside a line in points.
 */
export const readHeaderBar = page => page.evaluate(() => {
  const ops = window.__coverOps;
  let last = ops.length - 1;
  while (last >= 0 && !ops[last].text) last--;
  let first = last;
  while (first > 0 && ops[first - 1].text) first--;
  const bar = ops[first - 1];
  const lines = ops.slice(first, last + 1);
  const PT = 600 / 72;
  return {
    lines: lines.map(l => l.text),
    sizes: lines.map(l => Math.round(parseFloat(l.font.match(/([\d.]+)px/)[1]) / PT * 10) / 10),
    share: bar.h / 4800,
    sideMarginPt: Math.min(...lines.map(l => (bar.w - l.w) / 2)) / PT,
    canvasW: bar.canvasW,
  };
});

/**
 * Invented book jackets in these shapes (width / height), as JPEG data
 * URLs: a colored ground, a simple picture and the title in large type, so
 * a contact sheet reads like a real cover. Four designs, cycling.
 */
export async function jacketCovers(page, aspects) {
  return page.evaluate(({ aspects, titles }) => aspects.map((a, i) => {
    const W = a >= 1 ? 900 : Math.round(900 * a), H = Math.round(W / a);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    const hue = (i * 47 + 8) % 360, light = i % 3 === 1;
    const u = Math.min(W, H * 0.67);
    const ink = light ? `hsl(${hue} 55% 22%)` : '#fff';
    x.fillStyle = light ? `hsl(${hue} 42% 84%)` : `hsl(${hue} 48% 30%)`; x.fillRect(0, 0, W, H);
    x.fillStyle = `hsl(${(hue + 150) % 360} 62% ${light ? 45 : 62}%)`;
    if (i % 4 === 0) { x.beginPath(); x.arc(W / 2, H * 0.62, u * 0.27, 0, 7); x.fill(); }
    else if (i % 4 === 1) { x.beginPath(); x.moveTo(0, H); x.lineTo(W * 0.35, H * 0.5); x.lineTo(W * 0.6, H * 0.74); x.lineTo(W * 0.8, H * 0.58); x.lineTo(W, H * 0.8); x.lineTo(W, H); x.fill(); }
    else if (i % 4 === 2) { for (let k = 0; k < 5; k++) x.fillRect(W * (0.14 + k * 0.155), H * (0.52 + (k % 2) * 0.06), W * 0.09, H * 0.3); }
    else { x.fillRect(W * 0.1, H * 0.5, W * 0.8, H * 0.34); }
    x.fillStyle = ink; x.textAlign = 'center';
    const words = titles[i % titles.length][0].split(':')[0].split(' ');
    const lines = words.reduce((out, w) => {
      const last = out[out.length - 1];
      if (last && (last + ' ' + w).length <= 11) out[out.length - 1] = last + ' ' + w; else out.push(w);
      return out;
    }, []);
    x.font = `bold ${Math.round(u * 0.135)}px Georgia, serif`;
    lines.slice(0, 3).forEach((line, k) => x.fillText(line, W / 2, H * 0.05 + u * 0.15 * (k + 1), W * 0.92));
    x.font = `${Math.round(u * 0.07)}px Arial, sans-serif`;
    x.fillText(titles[i % titles.length][1].split(',')[0].toUpperCase(), W / 2, H * 0.95);
    return c.toDataURL('image/jpeg', 0.9);
  }), { aspects, titles: SAMPLE_TITLES });
}

/** A list whose first `covers.length` titles are starred with those covers, for drawing collages. */
export function collageState(base, covers, { format = 'trifold' } = {}) {
  const s = JSON.parse(JSON.stringify(base));
  const n = covers.length;
  Object.assign(s.ui, { format, showQr: false, showBranding: false, coverAdvancedMode: true });
  s.ui[format === 'trifold' ? 'collageCoverCountTrifold' : 'collageCoverCount'] = n;
  s.books = s.books.map((b, i) => (i < n ? bookEntry(i, { title: `T${i + 1}`, cover: covers[i], starred: true }) : b));
  return s;
}

/**
 * An `initScript` for openApp that notes where every picture lands on a
 * cover-sized canvas (`from`: the cover it shows, 0-based in list order),
 * and every filled box, so a script can check a layout's geometry without
 * reading pixels. Honeycomb's cells are stamped from small canvases; each
 * keeps the cover it was drawn from. Changes nothing that is drawn.
 */
export function COVER_DRAW_PROBE() {
  const P = window.CanvasRenderingContext2D.prototype;
  const { drawImage, fillRect } = P;
  const log = window.__coverDraws = { pics: [], rects: [] };
  const coverOf = src => {
    if (src instanceof window.HTMLCanvasElement) return src.__cover;
    const book = src.closest && src.closest('.list-item');
    if (!book) return undefined;
    const starred = Array.from(document.querySelectorAll('#preview-area .list-item'))
      .filter(b => b.querySelector('.star-button.active'));
    return starred.map(b => Number(b.querySelector('.title-field').innerText.trim().slice(1)) - 1).sort((p, q) => p - q)
      .indexOf(Number(book.querySelector('.title-field').innerText.trim().slice(1)) - 1);
  };
  P.drawImage = function(src, x, y, w, h) {
    const from = coverOf(src);
    if (this.canvas.height === 4800) log.pics.push({ from, x, y, w: w ?? src.width, h: h ?? src.height });
    else if (from !== undefined && !(src instanceof window.HTMLCanvasElement)) this.canvas.__cover = from;
    return drawImage.apply(this, arguments);
  };
  P.fillRect = function(x, y, w, h) {
    if (this.canvas.height === 4800) log.rects.push({ x, y, w, h, fill: this.fillStyle });
    return fillRect.apply(this, arguments);
  };
}

/**
 * Set the cover's controls and draw it, straight through the app's own
 * generateCoverCollage, without waiting out the edit debounce: fast enough
 * to draw dozens in one script. Settings left out go back to their
 * defaults. Resolves to the cover's size, what COVER_DRAW_PROBE noted, and
 * with `thumb` (a width) a small picture for coverSheet.
 */
export async function drawCover(page, { layout, header, bar = 'classic', coverSize = 100, backdrop = 'soft', shelves = false, stretch = true, thumb = 0, controls = {} }) {
  return page.evaluate(async o => {
    const set = (id, v) => { const el = document.getElementById(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; };
    document.querySelectorAll('.layout-option').forEach(el => el.classList.toggle('selected', el.dataset.layout === o.layout));
    if (o.header !== undefined) set('cover-title-input', o.header);
    set('title-bar-position', o.bar);
    set('honeycomb-cover-size', o.coverSize);
    set('honeycomb-backdrop', o.backdrop);
    set('show-shelves-toggle', o.shelves);
    set('stretch-covers-toggle', o.stretch);
    Object.entries(o.controls).forEach(([id, v]) => set(id, v));
    const log = window.__coverDraws;
    if (log) { log.pics = []; log.rects = []; }
    const img = document.querySelector('#front-cover-uploader img');
    const before = img.src;
    await BooklistApp.generateCoverCollage();
    await img.decode();
    const out = { w: img.naturalWidth, h: img.naturalHeight, drawn: img.src.startsWith('data:'), changed: img.src !== before };
    if (log) Object.assign(out, { pics: log.pics, rects: log.rects });
    if (o.thumb) {
      const c = document.createElement('canvas');
      c.width = o.thumb; c.height = Math.round(o.thumb * img.naturalHeight / img.naturalWidth);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, c.width, c.height);
      out.thumb = c.toDataURL('image/jpeg', 0.92);
    }
    return out;
  }, { layout, header, bar, coverSize, backdrop, shelves, stretch, thumb, controls });
}

/** Lay pictures (`{ label, thumb }`, a new row at each `row: true`) out on one labeled sheet, written as a PNG. */
export async function coverSheet(page, tiles, file) {
  const b64 = await page.evaluate(async tiles => {
    const imgs = await Promise.all(tiles.map(async t => { const i = new window.Image(); i.src = t.thumb; await i.decode(); return i; }));
    const rows = [];
    tiles.forEach((t, i) => { if (t.row || !rows.length) rows.push([]); rows[rows.length - 1].push(i); });
    const GAP = 14, LABEL = 20;
    const heights = rows.map(r => Math.max(...r.map(i => imgs[i].height)) + LABEL + GAP);
    const c = document.createElement('canvas');
    c.width = Math.max(...rows.map(r => r.reduce((s, i) => s + imgs[i].width + GAP, GAP)));
    c.height = heights.reduce((s, h) => s + h, GAP);
    const x = c.getContext('2d');
    x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#000'; x.font = 'bold 13px Arial, sans-serif';
    let y = GAP;
    rows.forEach((r, k) => {
      let left = GAP;
      r.forEach(i => { x.fillText(tiles[i].label, left, y + 13, imgs[i].width + GAP - 4); x.drawImage(imgs[i], left, y + LABEL); left += imgs[i].width + GAP; });
      y += heights[k];
    });
    return c.toDataURL('image/png').split(',')[1];
  }, tiles);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(b64, 'base64'));
}

/** Mixed cover shapes (width / height), square and landscape picture books among them, for covers of a real children's list. */
export const MIXED_ASPECTS = [0.667, 0.75, 1, 0.66, 1.28, 0.6, 0.8, 0.667, 1, 0.66, 1.33, 0.7, 0.65, 1, 0.78, 0.66, 1.25, 0.62];

/** Covers with SAMPLE_TITLES set on them, one per aspect, as JPEG data URLs: for looking at a collage. */
export const makeLegibleCovers = (page, aspects) => page.evaluate(([aspects, titles]) => aspects.map((aspect, i) => {
  const W = 600, H = Math.round(W / aspect);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const hue = (i * 47) % 360, light = [24, 34, 86, 40, 30, 78][i % 6], pale = light > 70;
  x.fillStyle = `hsl(${hue} ${pale ? 35 : 45}% ${light}%)`; x.fillRect(0, 0, W, H);
  x.fillStyle = `hsl(${(hue + 150) % 360} 60% ${pale ? 45 : 62}%)`;
  if (i % 4 === 0) { x.beginPath(); x.arc(W / 2, H * 0.64, W * 0.25, 0, 7); x.fill(); }
  else if (i % 4 === 1) for (let k = 0; k < 7; k++) x.fillRect(0, H * (0.45 + k * 0.07), W * (0.4 + ((i * 7 + k * 5) % 10) / 20), H * 0.03);
  else if (i % 4 === 2) { x.beginPath(); x.moveTo(0, H); x.lineTo(W * 0.4, H * 0.5); x.lineTo(W * 0.65, H * 0.7); x.lineTo(W, H * 0.45); x.lineTo(W, H); x.fill(); }
  else x.fillRect(W * 0.14, H * 0.48, W * 0.72, H * 0.38);
  x.fillStyle = pale ? '#222' : '#fff'; x.textAlign = 'center'; x.font = 'bold 74px Georgia, serif';
  const lines = titles[i].split(' ').reduce((out, word) => {
    const longer = out.length ? `${out[out.length - 1]} ${word}` : word;
    if (out.length && x.measureText(longer).width <= W * 0.84) out[out.length - 1] = longer; else out.push(word);
    return out;
  }, []);
  lines.forEach((line, k) => x.fillText(line, W / 2, H * 0.06 + 75 * (k + 1), W * 0.9));
  x.font = '36px Georgia, serif'; x.fillText(`AUTHOR ${i + 1}`, W / 2, H * 0.965);
  return c.toDataURL('image/jpeg', 0.9);
}), [aspects, SAMPLE_TITLES.map(t => t[0])]);

/**
 * An `initScript` for openApp that notes every cover drawn on a collage
 * canvas (its box, and the clip it was drawn through when that is a plain
 * rectangle) and the title bar, for readDrawnCover. Changes nothing drawn.
 */
export function DRAWN_COVER_PROBE() {
  const P = window.CanvasRenderingContext2D.prototype;
  const { drawImage, fillRect, fillText, rect, clip, save, restore } = P;
  let on = null;
  const start = ctx => {
    if (ctx.canvas.height !== 4800) return null;
    if (!on || on.ctx !== ctx) { on = { ctx, clips: [null], images: [], fill: null, bar: null, canvasW: ctx.canvas.width }; window.__drawnCover = on; }
    return on;
  };
  P.save = function() { const s = start(this); if (s) s.clips.push(s.clips[s.clips.length - 1]); return save.apply(this, arguments); };
  P.restore = function() { const s = start(this); if (s && s.clips.length > 1) s.clips.pop(); return restore.apply(this, arguments); };
  P.rect = function(x, y, w, h) { const s = start(this); if (s) s.rect = { x, y, w, h }; return rect.apply(this, arguments); };
  P.clip = function() { const s = start(this); if (s) s.clips[s.clips.length - 1] = s.rect; return clip.apply(this, arguments); };
  P.fillRect = function(x, y, w, h) { const s = start(this); if (s) s.fill = { x, y, w, h }; return fillRect.apply(this, arguments); };
  P.fillText = function() { const s = start(this); if (s) s.bar = s.fill; return fillText.apply(this, arguments); };
  P.drawImage = function(img, x, y, w, h) {
    const s = start(this);
    if (s && arguments.length === 5) s.images.push({ src: img.src, aspect: img.naturalWidth / img.naturalHeight, x, y, w, h, clip: s.clips[s.clips.length - 1] });
    return drawImage.apply(this, arguments);
  };
}

/**
 * The last collage drawn (needs DRAWN_COVER_PROBE): the title bar's box and
 * every cover with its title number (by its place in `covers`, 1-based),
 * its box, what shows of it (x0, x1, y0, y1) once the page edges, its clip
 * and the bar are taken off, and whether that is all of it.
 */
export async function readDrawnCover(page, covers) {
  const d = await page.evaluate(() => {
    const { images, bar, canvasW } = window.__drawnCover;
    return { images, bar, canvasW };
  });
  const out = d.images.map(m => {
    const c = m.clip || { x: 0, y: 0, w: d.canvasW, h: 4800 };
    const v = {
      t: covers.indexOf(m.src) + 1, aspect: m.aspect, x: m.x, y: m.y, w: m.w, h: m.h,
      x0: Math.max(0, c.x, m.x), x1: Math.min(d.canvasW, c.x + c.w, m.x + m.w),
      y0: Math.max(0, c.y, m.y), y1: Math.min(4800, c.y + c.h, m.y + m.h),
    };
    v.whole = Math.abs(v.x1 - v.x0 - v.w) < 1 && Math.abs(v.y1 - v.y0 - v.h) < 1 && !(d.bar && v.y0 < d.bar.y + d.bar.h && v.y1 > d.bar.y);
    return v;
  }).filter(v => v.x1 - v.x0 > 1 && v.y1 - v.y0 > 1);
  return { bar: d.bar, canvasW: d.canvasW, covers: out };
}

/** The titles of a readDrawnCover that show whole nowhere, and the ones that sit next to themselves (within `gap` px, corners included). */
export function coverFaults({ covers }, count, gap) {
  const missing = Array.from({ length: count }, (_, i) => i + 1).filter(t => !covers.some(c => c.t === t && c.whole));
  const beside = covers.filter((a, i) => covers.slice(i + 1).some(b => b.t === a.t
    && Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1) < gap)).map(c => c.t);
  return { missing, beside };
}

/** Cover headers of one to four lines, for trying a layout with every height of title bar. */
export const COVER_HEADERS = ['Staff Picks', 'Winter Reading\nStaff Picks for Cold Nights', "Women's History Month\nBiographies and Memoirs\nMarch 2027",
  'Novelas en español\npara el verano\nBiblioteca Pública\nJunio y julio'];

/** The title bar menu's places, top to bottom. */
export const BAR_PLACES = ['top', 'classic', 'center', 'lower', 'bottom'];

/** A saved state of `n` starred titles with these covers, `n` being the format's cover count too. */
export function starredState(base, covers, n, format = 'trifold') {
  const s = JSON.parse(JSON.stringify(base));
  Object.assign(s.ui, { format, showQr: false, showBranding: false, [format === 'bifold' ? 'collageCoverCount' : 'collageCoverCountTrifold']: n });
  s.books = s.books.map((b, i) => (i < n ? bookEntry(i, { title: `T${i + 1}`, cover: covers[i], starred: true }) : b));
  return s;
}

/** Make a cover with this header, title bar place and Stretch setting, and read it back (openApp with DRAWN_COVER_PROBE). */
export async function drawPlannedCover(page, covers, { layout, header, place, stretch = true }) {
  await page.evaluate(([header, place, stretch]) => {
    document.getElementById('cover-title-input').value = header;
    document.getElementById('title-bar-position').value = place;
    document.getElementById('stretch-covers-toggle').checked = stretch;
  }, [header, place, stretch]);
  await createCover(page, { layout, shelves: false });
  return readDrawnCover(page, covers);
}

/**
 * Run [{ name, run(page, base, check) }] side by side, each in a page of
 * its own, and print their checks in order. Resolves to how many failed.
 */
export async function runSections(browser, origin, sections, { path = '/index.html?trifold=1', initScript = null, atOnce = 5 } = {}) {
  let failures = 0;
  const outs = sections.map(() => []);
  const todo = sections.map((s, i) => ({ ...s, out: outs[i] }));
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (todo.length) {
      const { name, run, out } = todo.shift();
      const check = (ok, what, why = '') => { if (!ok) failures++; out.push(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`); };
      const { context, page, errors } = await openApp(browser, origin, { path, initScript });
      try {
        await run(page, await saveBooklist(page), check);
        check(!errors.length, `${name}: no page errors`, errors.join(' | '));
      } catch (err) {
        check(false, `${name}: script error`, String(err && err.stack).split('\n').slice(0, 4).join(' | '));
      } finally {
        await context.close();
      }
    }
  }));
  outs.forEach(out => console.log(out.join('\n')));
  return failures;
}

/** Labelled images side by side (`perRow` to a row, each `width` px wide), as a PNG buffer. */
export async function contactSheet(browser, items, { perRow, width, title }) {
  const page = await browser.newPage({ viewport: { width: perRow * (width + 16) + 16, height: 600 } });
  await page.setContent(`<style>body{margin:0;padding:8px;background:#888;font:13px Arial}h1{font:bold 17px Arial;margin:4px 8px 6px}
    main{display:grid;grid-template-columns:repeat(${perRow},${width}px);gap:12px 16px;padding:0 8px 8px}figure{margin:0}img{width:100%;display:block;margin-top:3px}</style>
    <h1></h1><main></main>`);
  await page.evaluate(async ([items, title]) => {
    document.querySelector('h1').textContent = title;
    for (const { label, src } of items) {
      const f = document.createElement('figure'), img = document.createElement('img');
      img.src = src;
      f.append(label, img);
      document.querySelector('main').append(f);
      await img.decode();
    }
  }, [items, title]);
  const png = await page.screenshot({ fullPage: true });
  await page.close();
  return png;
}

/** Wait for a front cover of this size to be in place and nothing being drawn (a format switch redraws it by itself). */
export async function waitForCoverSize(page, width, height) {
  await page.waitForFunction(([w, h]) => {
    const img = document.querySelector('#front-cover-uploader.has-image img');
    return !!img && img.complete && img.naturalWidth === w && img.naturalHeight === h
      && !document.querySelector('#generate-cover-button').disabled;
  }, [width, height], { timeout: 60000 });
  await settle(page, 400);
}

/**
 * The front cover box and what it holds, in sheet px: the box, the
 * front panel's content box, the image's place and natural size, whether
 * the app made it, and the empty box's text. Pass { printMode: true } to
 * measure as the PDF export draws it.
 */
export async function readFrontCover(page, { printMode = false } = {}) {
  if (printMode) await page.evaluate(() => document.getElementById('preview-area').classList.add('print-mode'));
  const out = await page.evaluate(() => {
    const pr = document.getElementById('print-page-1').getBoundingClientRect();
    const k = 1056 / pr.width;
    const r1 = v => Math.round(v * 10) / 10;
    const rect = el => {
      const r = el.getBoundingClientRect();
      return { x: r1((r.left - pr.left) * k), y: r1((r.top - pr.top) * k), w: r1(r.width * k), h: r1(r.height * k) };
    };
    const panel = document.getElementById('front-cover-panel');
    const cs = window.getComputedStyle(panel);
    const p = rect(panel);
    const pad = side => parseFloat(cs[`padding${side}`]);
    const box = document.getElementById('front-cover-uploader');
    const img = box.querySelector('img');
    const text = box.querySelector('.placeholder-text');
    return {
      box: rect(box),
      content: { x: r1(p.x + pad('Left')), y: r1(p.y + pad('Top')), w: r1(p.w - pad('Left') - pad('Right')), h: r1(p.h - pad('Top') - pad('Bottom')) },
      hasImage: box.classList.contains('has-image'),
      generated: img.dataset.isAutoGenerated === 'true',
      img: box.classList.contains('has-image') ? { ...rect(img), naturalW: img.naturalWidth, naturalH: img.naturalHeight } : null,
      src: img.src,
      text: text.innerText.replace(/\s+/g, ' ').trim(),
      textBox: window.getComputedStyle(text).display === 'none' ? null : rect(text),
    };
  });
  if (printMode) await page.evaluate(() => document.getElementById('preview-area').classList.remove('print-mode'));
  return out;
}

/** The current front cover image, downscaled to width x height, as a PNG buffer. */
export async function frontCoverPng(page, width = 500, height = 800) {
  const b64 = await page.evaluate(({ width, height }) => {
    const img = document.querySelector('#front-cover-uploader img');
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    c.getContext('2d').drawImage(img, 0, 0, width, height);
    return c.toDataURL('image/png').split(',')[1];
  }, { width, height });
  return Buffer.from(b64, 'base64');
}

/* ------------------------------------------------------------------------ */
/* Page layout                                                              */
/* ------------------------------------------------------------------------ */

/**
 * Measure both print pages in sheet pixels (1056 x 816), whatever the
 * preview's zoom: every panel in page order with whether it shows, its
 * left edge, width, padding and content width; the fold lines drawn
 * (.fold-line) with their x and whether they show; and whether the
 * centre .page-divider shows. Pass { printMode: true } to measure with
 * print-mode on, the state the PDF export captures.
 */
export async function measurePageLayout(page, { printMode = false } = {}) {
  if (printMode) {
    await page.evaluate(() => document.getElementById('preview-area').classList.add('print-mode'));
    await settle(page, 200);
  }
  const out = await page.evaluate(ids => {
    const shows = el => window.getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
    const res = {};
    for (const id of ids) {
      const pageEl = document.getElementById(id);
      const pr = pageEl.getBoundingClientRect();
      const k = 1056 / pr.width;
      const px = v => Math.round(v * k * 100) / 100;
      const panels = Array.from(pageEl.querySelectorAll(':scope > .panel')).map(el => {
        const r = el.getBoundingClientRect();
        const cs = window.getComputedStyle(el);
        const pad = { top: parseFloat(cs.paddingTop), right: parseFloat(cs.paddingRight),
          bottom: parseFloat(cs.paddingBottom), left: parseFloat(cs.paddingLeft) };
        return {
          id: el.id, shown: shows(el), left: px(r.left - pr.left), width: px(r.width), padding: pad,
          contentWidth: Math.round((px(r.width) - pad.left - pad.right) * 100) / 100,
        };
      });
      const folds = Array.from(pageEl.querySelectorAll(':scope > .fold-line')).map(el => {
        const r = el.getBoundingClientRect();
        return { x: px(r.left + r.width / 2 - pr.left), shown: shows(el) };
      });
      const divider = pageEl.querySelector(':scope > .page-divider');
      res[id] = { width: px(pr.width), panels, folds, divider: !!divider && shows(divider) };
    }
    return res;
  }, PAGE_IDS);
  if (printMode) {
    await page.evaluate(() => document.getElementById('preview-area').classList.remove('print-mode'));
    await settle(page, 200);
  }
  return out;
}

/**
 * The back panel (#back-cover-panel) in sheet pixels, whatever the zoom:
 * its width and padding, then every shown piece top to bottom (`kind`
 * 'title' | 'qr' | 'logo', with top / bottom / left / right measured
 * from the panel's border box; a title also has `contentBottom`, where
 * its text ends, which passes `bottom` when the panel squeezes it), the gaps between consecutive pieces, the
 * space left above the first and below the last inside the padding, and
 * the QR block's insides: the code box (#qr-code-canvas) and the image in
 * it, the blurb's width and whether its text overflows. Pass
 * { printMode: true } to measure the state the PDF export captures.
 */
export async function measureBackPanel(page, { printMode = false } = {}) {
  if (printMode) {
    await page.evaluate(() => document.getElementById('preview-area').classList.add('print-mode'));
    await settle(page, 200);
  }
  const out = await page.evaluate(() => {
    const panel = document.getElementById('back-cover-panel');
    const pr = panel.getBoundingClientRect();
    const k = 1056 / document.getElementById('print-page-1').getBoundingClientRect().width;
    const px = v => Math.round(v * k * 100) / 100;
    const shown = el => window.getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
    const box = el => {
      const r = el.getBoundingClientRect();
      return { top: px(r.top - pr.top), bottom: px(r.bottom - pr.top), left: px(r.left - pr.left),
        right: px(r.right - pr.left), width: px(r.width), height: px(r.height) };
    };
    const cs = window.getComputedStyle(panel);
    const padding = { top: parseFloat(cs.paddingTop), right: parseFloat(cs.paddingRight),
      bottom: parseFloat(cs.paddingBottom), left: parseFloat(cs.paddingLeft) };
    const height = px(pr.height);
    // A title's text can run past its block when the panel squeezes it
    // (the block's min-height lets it shrink below its text). contentBottom
    // is where its text fields end, not their glyphs, so a descender
    // reaching into the padding is not counted (that is what the 27 px
    // bottom padding is for).
    const textBottom = el => px(Math.max(...Array.from(el.querySelectorAll('.editable-field'), f => f.getBoundingClientRect().bottom)) - pr.top);
    const pieces = Array.from(panel.children).filter(shown).map(el => {
      const kind = el.classList.contains('list-item') ? 'title' : el.id === 'qr-code-area' ? 'qr' : el.id === 'branding-uploader' ? 'logo' : el.id;
      return { kind, ...box(el), ...(kind === 'title' ? { contentBottom: textBottom(el) } : {}) };
    });
    const gaps = pieces.slice(1).map((p, i) => Math.round((p.top - pieces[i].bottom) * 100) / 100);
    const qrArea = document.getElementById('qr-code-area');
    let qr = null;
    if (shown(qrArea)) {
      const codeImg = Array.from(document.querySelectorAll('#qr-code-canvas img, #qr-code-canvas canvas')).find(shown);
      const blurb = document.getElementById('qr-code-text');
      qr = {
        codeBox: box(document.getElementById('qr-code-canvas')),
        codeImage: codeImg ? box(codeImg) : null,
        blurb: box(blurb),
        blurbOverflows: blurb.scrollHeight > blurb.clientHeight + 1 || blurb.scrollWidth > blurb.clientWidth + 1,
      };
    }
    return {
      width: px(pr.width), height, padding, pieces, gaps,
      above: pieces.length ? Math.round((pieces[0].top - padding.top) * 100) / 100 : null,
      below: pieces.length ? Math.round((height - padding.bottom - pieces[pieces.length - 1].bottom) * 100) / 100 : null,
      qr,
    };
  });
  if (printMode) {
    await page.evaluate(() => document.getElementById('preview-area').classList.remove('print-mode'));
    await settle(page, 200);
  }
  return out;
}

/**
 * Every shown title block's geometry in sheet pixels (zoom-independent),
 * in title order (TITLE_PANEL_IDS filtered to the panels that show), each
 * measured from its page's top-left corner: `{ panel, title, wraps,
 * block, box, titleBox, authorBox, lines, controls }`. `block` is the block's
 * border box, `box` the cover box, `titleBox` / `authorBox` the two
 * fields; `lines` are the description's text lines, top to bottom, each
 * `{ top, bottom, left, right }` from its text's client rects (so where
 * the words are, not the field's box); `controls` the floating controls'
 * box. `wraps` is whether the block carries .wraps-description. Also
 * (added in 4.2): `descBox` the description field's box, `boxInner` the
 * cover box inside its border, `img` the cover image's box with its
 * natural size (`naturalW`, `naturalH`), `textBottom` the lowest bottom
 * edge of the title, author and description fields, and `panelContent` the
 * panel's content box (inside its padding). Pass { printMode: true } to
 * measure the state the PDF export captures.
 */
export async function measureTitleBlocks(page, { printMode = false } = {}) {
  if (printMode) {
    await page.evaluate(() => document.getElementById('preview-area').classList.add('print-mode'));
    await settle(page, 200);
  }
  const out = await page.evaluate(ids => {
    const shown = el => window.getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
    const res = [];
    for (const id of ids) {
      const panel = document.getElementById(id);
      if (!shown(panel)) continue;
      const pageEl = panel.closest('.page');
      const pr = pageEl.getBoundingClientRect();
      const k = 1056 / pr.width;
      const px = v => Math.round(v * k * 100) / 100;
      const rect = r => ({ top: px(r.top - pr.top), bottom: px(r.bottom - pr.top), left: px(r.left - pr.left),
        right: px(r.right - pr.left), width: px(r.width), height: px(r.height) });
      // A box inset by an element's border or padding widths (layout px,
      // scaled like the rect).
      const inset = (el, kind) => {
        const cs = window.getComputedStyle(el);
        const b = el.getBoundingClientRect();
        const s = b.width / (el.offsetWidth || b.width || 1);
        const side = n => parseFloat(cs[kind === 'border' ? `border${n}Width` : `padding${n}`]) * s;
        return rect({ top: b.top + side('Top'), bottom: b.bottom - side('Bottom'), left: b.left + side('Left'),
          right: b.right - side('Right'), width: b.width - side('Left') - side('Right'), height: b.height - side('Top') - side('Bottom') });
      };
      const panelContent = inset(panel, 'padding');
      for (const item of panel.querySelectorAll(':scope > .list-item')) {
        if (!shown(item)) continue;
        const desc = item.querySelector('.description-field');
        // One entry per line: merge the text's client rects by their top.
        const range = document.createRange();
        range.selectNodeContents(desc);
        const byLine = [];
        for (const r of Array.from(range.getClientRects())) {
          if (!r.width || !r.height) continue;
          const line = byLine.find(l => Math.abs(l.top - r.top) < 2);
          if (line) { line.left = Math.min(line.left, r.left); line.right = Math.max(line.right, r.right); line.bottom = Math.max(line.bottom, r.bottom); }
          else byLine.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
        }
        byLine.sort((a, b) => a.top - b.top);
        // The fields' boxes, not their glyphs: a glyph's box reaches past
        // its 1.1 line height, so the last line's would read as text
        // running past a block that holds it.
        const fieldBottom = Math.max(...['.title-field', '.author-field', '.description-field']
          .map(sel => item.querySelector(sel).getBoundingClientRect().bottom));
        const coverBox = item.querySelector('.cover-uploader');
        const img = coverBox.querySelector('img');
        res.push({
          panel: id,
          title: item.querySelector('.title-field').innerText.trim(),
          wraps: item.classList.contains('wraps-description'),
          block: rect(item.getBoundingClientRect()),
          box: rect(item.querySelector('.cover-uploader').getBoundingClientRect()),
          titleBox: rect(item.querySelector('.title-field').getBoundingClientRect()),
          authorBox: rect(item.querySelector('.author-field').getBoundingClientRect()),
          lines: byLine.map(l => ({ top: px(l.top - pr.top), bottom: px(l.bottom - pr.top), left: px(l.left - pr.left), right: px(l.right - pr.left) })),
          controls: rect(item.querySelector('.list-item-controls').getBoundingClientRect()),
          descBox: rect(desc.getBoundingClientRect()),
          boxInner: inset(coverBox, 'border'),
          img: img ? { ...rect(img.getBoundingClientRect()), naturalW: img.naturalWidth, naturalH: img.naturalHeight } : null,
          textBottom: px(fieldBottom - pr.top),
          panelContent,
        });
      }
    }
    return res;
  }, TITLE_PANEL_IDS);
  if (printMode) {
    await page.evaluate(() => document.getElementById('preview-area').classList.remove('print-mode'));
    await settle(page, 200);
  }
  return out;
}

/**
 * The fit warning (chunk 4.3) as shown: `flagged` the ids of the panels
 * marked too full (.is-overfull), `overPx` each one's measured excess
 * (data-fit-over-px), `outline` whether each flagged panel's outline
 * (::after) draws, `shown` whether #fit-warning is displayed, its
 * `text`, `hintShown` whether the toolbar hint still shows,
 * `status` the screen-reader announcement (#fit-status), `title` the
 * warning's title attribute, `box` / `hintBox` the two boxes ({ top,
 * height, width } in screen px; the hint keeps its box while hidden),
 * `oneLine` whether the warning's text sits on one line, `lines` how
 * many lines of it show, `cut` whether it is cut with an ellipsis, `full` / `fullShown` the phone's
 * whole-sentence span (#fit-warning-full) and whether it is displayed,
 * `uncut` for each of `names` whether its every character lies inside
 * the line's visible box and, when the line is cut, ends before the
 * ellipsis (measured in the line's font) begins (false when the ellipsis
 * covers any of it or it is missing), and `sheetTop` #print-page-1's top in the scroll area's
 * content (independent of its scroll). Waits out the check's delay
 * (CONFIG.FIT_CHECK_DELAY_MS) and two frames first.
 */
export async function readFitWarning(page, names = []) {
  await page.evaluate(() => new Promise(r => window.setTimeout(r, (window.CONFIG.FIT_CHECK_DELAY_MS || 0) + 50)));
  await page.evaluate(() => new Promise(r => window.requestAnimationFrame(() => window.requestAnimationFrame(r))));
  return page.evaluate(names => {
    // The hint stays in the layout under a shown warning, only invisible.
    const shows = el => !!el && window.getComputedStyle(el).display !== 'none'
      && window.getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0;
    const flagged = Array.from(document.querySelectorAll('.panel.is-overfull')).map(p => p.id);
    const overPx = {};
    const outline = {};
    for (const id of flagged) {
      const p = document.getElementById(id);
      overPx[id] = p.dataset.fitOverPx == null ? null : Number(p.dataset.fitOverPx);
      const after = window.getComputedStyle(p, '::after');
      outline[id] = after.display !== 'none' && after.content !== 'none' && after.boxShadow !== 'none';
    }
    const warning = document.getElementById('fit-warning');
    return {
      flagged, overPx, outline,
      shown: shows(warning),
      text: document.getElementById('fit-warning-text').textContent,
      hintShown: shows(document.querySelector('.toolbar-hint')),
      status: document.getElementById('fit-status').textContent,
      title: warning.title,
      box: (r => ({ top: r.top, height: r.height, width: r.width }))(warning.getBoundingClientRect()),
      hintBox: (r => ({ top: r.top, height: r.height, width: r.width }))(document.querySelector('.toolbar-hint').getBoundingClientRect()),
      oneLine: (() => {
        const r = document.createRange();
        r.selectNodeContents(document.getElementById('fit-warning-text'));
        return new Set(Array.from(r.getClientRects()).map(x => Math.round(x.top))).size <= 1;
      })(),
      // Lines shown: glyph lines that start inside the span's box (a
      // line-clamped line warning lays the rest out below, clipped).
      lines: (() => {
        const t = document.getElementById('fit-warning-text');
        const box = t.getBoundingClientRect();
        const r = document.createRange();
        r.selectNodeContents(t);
        return new Set(Array.from(r.getClientRects()).filter(x => x.top < box.bottom - 0.5).map(x => Math.round(x.top))).size;
      })(),
      cut: (t => t.scrollWidth > t.clientWidth || t.scrollHeight > t.clientHeight + 0.5)(document.getElementById('fit-warning-text')),
      full: document.getElementById('fit-warning-full').textContent,
      fullShown: shows(document.getElementById('fit-warning-full')),
      uncut: (() => {
        const t = document.getElementById('fit-warning-text');
        const node = t.firstChild;
        const box = t.getBoundingClientRect();
        const all = document.createRange();
        all.selectNodeContents(t);
        const shownTops = Array.from(all.getClientRects()).filter(x => x.top < box.bottom - 0.5).map(x => x.top);
        const lastTop = shownTops.length ? Math.max(...shownTops) : -Infinity;
        // With an ellipsis (text-overflow, or a line clamp's last line)
        // the glyph rects still run to the box's edge, but the "…" is
        // painted over the last stretch of the last shown line: a name
        // ending there is cut. Measure the ellipsis in the span's own
        // font and require such a name to end before it.
        let ellipsis = 0;
        if (t.scrollWidth > t.clientWidth || t.scrollHeight > t.clientHeight + 0.5) {
          const probe = document.createElement('span');
          probe.textContent = '\u2026';
          probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:inherit;letter-spacing:inherit;';
          t.appendChild(probe);
          ellipsis = probe.getBoundingClientRect().width;
          probe.remove();
        }
        const out = {};
        for (const name of names) {
          const at = node ? node.textContent.indexOf(name) : -1;
          if (at < 0 || !box.width) { out[name] = false; continue; }
          const r = document.createRange();
          r.setStart(node, at); r.setEnd(node, at + name.length);
          const rects = Array.from(r.getClientRects());
          out[name] = rects.length > 0 && rects.every(x => x.left >= box.left - 0.5 && x.top >= box.top - 0.5
            && x.bottom <= box.bottom + 0.5
            && x.right <= box.right - (Math.abs(x.top - lastTop) < 1 ? ellipsis : 0) + 0.5);
        }
        return out;
      })(),
      sheetTop: (() => {
        const area = document.querySelector('.main-content');
        return document.getElementById('print-page-1').getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
      })(),
    };
  }, names);
}

/**
 * The preview toolbar's layout: the left, right and top (screen px,
 * rounded to 0.1) of the list name, the format switch and the hint
 * (which keeps its box under a shown fit warning). With `asBefore`, as
 * it was before chunk 4.3 wrapped the hint in .toolbar-status (the
 * wrapper made display: contents for the reading, warning hidden), for
 * checking the wrapper moves nothing.
 */
export async function toolbarBoxes(page, { asBefore = false } = {}) {
  return page.evaluate(asBefore => {
    let tag = null;
    let wasHidden = null;
    const warning = document.getElementById('fit-warning');
    if (asBefore) {
      tag = document.createElement('style');
      tag.textContent = '.toolbar-status { display: contents !important; }';
      document.head.appendChild(tag);
      wasHidden = warning.hidden;
      warning.hidden = true;
    }
    const r1 = n => Math.round(n * 10) / 10;
    const box = sel => (r => ({ left: r1(r.left), right: r1(r.right), top: r1(r.top) }))(document.querySelector(sel).getBoundingClientRect());
    const out = { name: box('.toolbar-list-name'), format: box('.toolbar-format'), hint: box('.toolbar-hint') };
    if (asBefore) { tag.remove(); warning.hidden = wasHidden; }
    return out;
  }, asBefore);
}

/**
 * Every line of text in the shown title blocks, as the page lays it out
 * now, in sheet px relative to its print page: one entry per line of
 * each title, author and description field ({ page, panel, block, title,
 * field, line, top, bottom, left, right }), with the block's `box` (the
 * cover box) and `blockLeft` / `blockRight`, and `wraps` (the block's
 * description wraps under the box). Call it with the page as the PDF
 * captures it (capturePdf's `beforeCapture`) to compare like with like.
 */
export async function measureTextLines(page) {
  return page.evaluate(ids => {
    const shown = el => window.getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
    const out = [];
    for (const id of ids) {
      const panel = document.getElementById(id);
      if (!shown(panel)) continue;
      const pageEl = panel.closest('.page');
      const pr = pageEl.getBoundingClientRect();
      const k = 1056 / pr.width;
      const px = v => Math.round(v * k * 100) / 100;
      let block = 0;
      for (const item of panel.querySelectorAll(':scope > .list-item')) {
        if (!shown(item)) continue;
        const ir = item.getBoundingClientRect();
        const br = item.querySelector('.cover-uploader').getBoundingClientRect();
        for (const field of ['title', 'author', 'description']) {
          const el = item.querySelector(`.${field}-field`);
          const lineHeight = parseFloat(window.getComputedStyle(el).lineHeight);
          const range = document.createRange();
          range.selectNodeContents(el);
          const byLine = [];
          for (const r of Array.from(range.getClientRects())) {
            if (!r.width || !r.height) continue;
            const l = byLine.find(x => Math.abs(x.top - r.top) < 2);
            if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); l.bottom = Math.max(l.bottom, r.bottom); }
            else byLine.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
          }
          // Glyph boxes are taller than the line in some faces and overlap;
          // the line's own box is lineHeight about the same middle.
          const mid = l => px((l.top + l.bottom) / 2 - pr.top);
          byLine.sort((a, b) => a.top - b.top).forEach((l, i) => out.push({
            page: pageEl.id, panel: id, block, title: item.querySelector('.title-field').innerText.trim(), field, line: i,
            top: mid(l) - lineHeight / 2, bottom: mid(l) + lineHeight / 2, left: px(l.left - pr.left), right: px(l.right - pr.left),
            box: { top: px(br.top - pr.top), bottom: px(br.bottom - pr.top), left: px(br.left - pr.left), right: px(br.right - pr.left) },
            blockLeft: px(ir.left - pr.left), blockRight: px(ir.right - pr.left),
            wraps: item.classList.contains('wraps-description'),
          }));
        }
        block++;
      }
    }
    return out;
  }, TITLE_PANEL_IDS);
}

/**
 * Where the ink of each line in `lines` (measureTextLines, sheet px) sits
 * in `png`, an image of the whole print page at any scale (sheet px =
 * image px x 1056 / width). Per line: `left` / `right`, the outermost
 * dark pixels (luminance under 140) in the line box less 2 px at the top
 * (the PDF draws the line above ~1 px low) and 1 px at the bottom,
 * searched 6 px either side of the line box; `cy`, the darkness-weighted mean row within 8 px of the middle; `ink`,
 * how many dark pixels that band holds; `mass`, the line's total
 * darkness (sheet px of full black) from 1 px above the line box to 2 px
 * below it, which a sub-pixel shift barely changes (a dropped word does;
 * `ink` swings ~15% with the antialiasing). All in sheet px; `left` is
 * null where the band holds no ink.
 */
export async function inkLines(page, png, lines) {
  return page.evaluate(async ({ src, lines }) => {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const s = img.width / 1056;
    const lum = (px, py) => { const i = (py * c.width + px) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    const clampX = v => Math.max(0, Math.min(c.width - 1, v));
    const clampY = v => Math.max(0, Math.min(c.height - 1, v));
    return lines.map(l => {
      const mid = (l.top + l.bottom) / 2;
      const x0 = clampX(Math.floor((l.left - 6) * s)), x1 = clampX(Math.ceil((l.right + 6) * s));
      const y0 = clampY(Math.floor((l.top + 2) * s)), y1 = clampY(Math.ceil((l.bottom - 1) * s));
      let left = null, right = null, ink = 0;
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          if (lum(px, py) < 140) { ink++; if (left === null || px < left) left = px; if (right === null || px > right) right = px; }
        }
      }
      const cx0 = clampX(Math.floor(l.left * s)), cx1 = clampX(Math.ceil(l.right * s));
      const cy0 = clampY(Math.floor((mid - 8) * s)), cy1 = clampY(Math.ceil((mid + 8) * s));
      let wsum = 0, ysum = 0;
      for (let py = cy0; py <= cy1; py++) {
        for (let px = cx0; px <= cx1; px++) { const w = 255 - lum(px, py); if (w > 40) { wsum += w; ysum += w * (py + 0.5); } }
      }
      const my0 = clampY(Math.floor((l.top - 1) * s)), my1 = clampY(Math.ceil((l.bottom + 2) * s));
      let mass = 0;
      for (let py = my0; py <= my1; py++) {
        for (let px = x0; px <= x1; px++) mass += 255 - lum(px, py);
      }
      return {
        left: left === null ? null : left / s, right: right === null ? null : (right + 1) / s,
        cy: wsum ? ysum / wsum / s : null, ink, mass: mass / 255 / s / s,
      };
    });
  }, { src: 'data:image/png;base64,' + png.toString('base64'), lines });
}

/**
 * Compare two images of the same page after shrinking both to `width`
 * px (high-quality smoothing), so glyph-level antialiasing averages out
 * and only where the text and pictures sit remains. Returns the largest
 * channel difference (`maxDelta`), the mean (`meanDelta`), and how many
 * pixels differ by more than `over` (`overCount`).
 */
export async function compareShrunk(page, a, b, { width = 264, over = 64 } = {}) {
  return page.evaluate(async ({ a, b, width, over }) => {
    const load = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
    const [ia, ib] = await Promise.all([load('data:image/png;base64,' + a), load('data:image/png;base64,' + b)]);
    const h = Math.round(width * ia.height / ia.width);
    const draw = im => {
      const c = document.createElement('canvas'); c.width = width; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, width, h);
      return x.getImageData(0, 0, width, h).data;
    };
    const da = draw(ia), db = draw(ib);
    let max = 0, sum = 0, n = 0;
    for (let i = 0; i < da.length; i += 4) {
      const v = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      if (v > max) max = v;
      if (v > over) n++;
      sum += v;
    }
    return { width, height: h, maxDelta: max, meanDelta: sum / (da.length / 4), overCount: n };
  }, { a: a.toString('base64'), b: b.toString('base64'), width, over });
}

/**
 * Plant a fault in an image of a whole print page (`png`, any scale;
 * coordinates in sheet px as for inkLines): each op is either
 * `{ shift: { x, y, w, h }, dy }` (move that rectangle down `dy` sheet
 * px, leaving the rows it uncovers as they were) or
 * `{ fill: { x, y, w, h }, color }` (paint it over, e.g. to drop a word).
 * Ops apply in order. Returns the edited PNG as a Buffer.
 */
export async function editPng(page, png, ops) {
  const out = await page.evaluate(async ({ src, ops }) => {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const s = img.width / 1056;
    const rect = r => [Math.floor(r.x * s), Math.floor(r.y * s), Math.ceil(r.w * s), Math.ceil(r.h * s)];
    for (const op of ops) {
      if (op.shift) {
        const [rx, ry, rw, rh] = rect(op.shift);
        x.putImageData(x.getImageData(rx, ry, rw, rh), rx, ry + Math.round(op.dy * s));
      } else if (op.fill) {
        x.fillStyle = op.color; x.fillRect(...rect(op.fill));
      }
    }
    return c.toDataURL('image/png').split(',')[1];
  }, { src: 'data:image/png;base64,' + png.toString('base64'), ops });
  return Buffer.from(out, 'base64');
}

/**
 * How the preview sits in its scroll area (.main-content), in screen
 * pixels: the area's visible and scroll widths, the zoom, each print
 * page's left and right edge, and every shown element inside the preview
 * that reaches past the area's right edge (`id.class left-right`), with
 * the elements inside an id'd ancestor in `skip` left out.
 */
export async function measurePreviewFit(page, { skip = [] } = {}) {
  return page.evaluate(({ skip, ids }) => {
    const area = document.querySelector('.main-content');
    const ar = area.getBoundingClientRect();
    const preview = document.getElementById('preview-area');
    const pages = ids.map(id => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { id, left: r.left - ar.left, right: r.right - ar.left };
    });
    const skipped = el => skip.some(id => el.closest(`#${id}`));
    const overflow = Array.from(preview.querySelectorAll('*')).filter(el => {
      if (skipped(el)) return false;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const cs = window.getComputedStyle(el);
      return cs.visibility !== 'hidden' && r.right > ar.right + 0.5;
    }).map(el => {
      const r = el.getBoundingClientRect();
      return `${el.id || el.tagName.toLowerCase()}.${Array.from(el.classList).join('.')} ${Math.round(r.left - ar.left)}-${Math.round(r.right - ar.left)}`;
    });
    return {
      clientWidth: area.clientWidth, scrollWidth: area.scrollWidth,
      zoom: Number(window.getComputedStyle(preview).zoom) || 1, pages, overflow,
    };
  }, { skip, ids: PAGE_IDS });
}

/**
 * Open the browser extension's real popup on a stubbed list page: only
 * the webextension polyfill is replaced, with one that answers browser.*
 * from `bibs` ([{ bibId, title, subTitle, author, callNumber }, ...]) and
 * keeps what the popup sends in window.__sent. window.close() only sets
 * window.__closed. `font` stands in for the system font, which decides how
 * wide the rows run.
 */
export async function openHelperPopup(browser, origin, { bibs, font = 'Inter' }) {
  const page = await browser.newPage({ viewport: { width: 440, height: 600 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/vendor/browser-polyfill.min.js', r => r.fulfill({
    contentType: 'text/javascript',
    body: `window.__sent = [];
      window.close = () => { window.__closed = true; };
      window.browser = {
        tabs: {
          query: async () => [{ id: 1, url: 'https://example.bibliocommons.com/v2/list/display/1/2' }],
          sendMessage: async (_id, msg) => { window.__sent.push(msg); return { ok: true, bibs: ${JSON.stringify(bibs)} }; },
        },
        storage: {
          sync: { get: async d => d, set: async () => {} },
          local: { get: async d => d, set: async () => {} },
          onChanged: { addListener() {} },
        },
      };`,
  }));
  await page.goto(`${origin}/extension/popup/popup.html`);
  await page.addStyleTag({ content: `body { font-family: "${font}", sans-serif !important; }` });
  await page.waitForSelector('#capture-list:not(.hidden)');
  return { page, errors };
}

/* Runs in the page: browser.* for the popup and the content script, joined
   by a BroadcastChannel the way the browser joins them. Everything that
   crosses it is kept in window.__sent. window.close() ends its ports, as a
   popup closing does, and sets window.__closed. */
function HELPER_BRIDGE(side) {
  const wire = new window.BroadcastChannel('helper');
  const handlers = {}, listeners = { message: [], connect: [] }, ports = {}, waiting = {};
  let next = 0;
  const event = list => ({ addListener: fn => list.push(fn) });
  const post = m => { window.__sent.push(m); wire.postMessage({ from: side, ...m }); };
  const makePort = (id, name) => {
    const port = ports[id] = { name, message: [], closed: [], open: true };
    port.api = {
      name, onMessage: event(port.message), onDisconnect: event(port.closed),
      postMessage: msg => { if (!port.open) throw new Error('disconnected port'); post({ kind: 'port', id, msg }); },
      disconnect: () => { if (port.open) { port.open = false; post({ kind: 'end', id }); } },
    };
    return port;
  };
  handlers.ask = m => listeners.message.forEach(fn => fn(m.msg, {}, reply => post({ kind: 'answer', id: m.id, msg: reply })));
  handlers.answer = m => { waiting[m.id]?.(m.msg); delete waiting[m.id]; };
  handlers.connect = m => listeners.connect.forEach(fn => fn(makePort(m.id, m.name).api));
  handlers.port = m => { if (ports[m.id]?.open) ports[m.id].message.forEach(fn => fn(m.msg)); };
  handlers.end = m => { const p = ports[m.id]; if (p?.open) { p.open = false; p.closed.forEach(fn => fn()); } };
  wire.onmessage = ({ data }) => { if (data.from !== side) handlers[data.kind](data); };
  const endPorts = () => Object.values(ports).forEach(p => p.api.disconnect());
  window.__sent = [];
  window.close = () => { window.__closed = true; endPorts(); };
  window.addEventListener('pagehide', endPorts);
  const get = async d => d, set = async () => {};
  window.browser = {
    tabs: {
      query: async () => [{ id: 1, url: 'https://example.bibliocommons.com/v2/list/display/1/2' }],
      sendMessage: (_tab, msg) => new Promise(done => { const id = `${side}${next++}`; waiting[id] = done; post({ kind: 'ask', id, msg }); }),
      connect: (_tab, { name }) => { const id = `${side}${next++}`; const port = makePort(id, name); post({ kind: 'connect', id, name }); return port.api; },
    },
    runtime: {
      onMessage: event(listeners.message), onConnect: event(listeners.connect),
      // The background script's one job here: covers as data URLs.
      sendMessage: async msg => { (window.__covers ??= []).push(msg.url); return { ok: true, dataUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }; },
    },
    storage: { sync: { get, set }, local: { get, set, remove: set }, onChanged: event([]) },
  };
}

/**
 * The extension's real content script on a stub BiblioCommons list page,
 * and its real popup beside it. `titles`: [{ bibId, title, subTitle, author,
 * callNumber }], a null standing for a web link; the page holds the first 20
 * in its embedded data and as cards, and its button adds 20 cards at a time.
 * `claims` is the number of items it says it has. What a press does is
 * window.__answer(addCards) on the page: `delay` ms and then the cards,
 * unless a test replaces it. window.__presses has the time of each press,
 * window.__copied what reached the clipboard, and `gateway` counts holdings
 * requests ({ asked, atOnce }). openPopup({ font }) can be called again.
 */
export async function openHelperOnList(browser, { titles, claims = titles.length, ranked = true, delay = 300 }) {
  // Every request is answered below; the dead proxy keeps Chromium's own early
  // connections from reaching the real site.
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, proxy: { server: 'http://127.0.0.1:9' } });
  const site = 'https://example.bibliocommons.com';
  const errors = [];
  context.on('weberror', e => errors.push(e.error().message));
  const gateway = { asked: [], atOnce: 0 };
  let open = 0;
  const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const card = (t, i) => `<li class="item" data-key="item${i}"><h2 class="item__title"><a class="item__title-link" href="${t ? `/v2/record/${t.bibId}` : 'https://example.org/reading'}">${ranked ? `${i + 1}. ` : ''}${xml(t ? t.title : 'A web page')}</a></h2>${t ? `<p class="item__subtitle">${xml(t.subTitle || '')}</p><a class="author-link">${xml(t.author)}</a><span class="item__additional-print-info">Somewhere : A Press, 2020 — ${xml(t.callNumber)}</span><img class="cp-jacket-cover" alt="" src="https://covers.test/index.aspx?isbn=${t.bibId}&amp;issn=/MC.GIF">` : ''}</li>`;
  const first = titles.slice(0, 20);
  const state = { list: {
    items: first.map((t, i) => ({ itemId: `item${i}`, metadataId: t ? t.bibId : null, type: t ? 'bib' : 'web' })),
    bibsByMetadataId: Object.fromEntries(first.filter(Boolean).map(t => [t.bibId, { title: t.title, subtitle: t.subTitle || '', authors: [t.author], callNumber: t.callNumber, imageUrl: `https://covers.test/index.aspx?isbn=${t.bibId}&issn=/LC.JPG` }])),
    pagination: { count: claims, limit: 20, pages: Math.ceil(claims / 20), page: 1 },
    list: { isRanked: ranked },
  } };
  // As on the site, but with words in another language: only data-key counts.
  const listPage = `<!DOCTYPE html><title>List</title><script type="application/json" data-iso-key="_0">${JSON.stringify(state).replace(/</g, '\\u003c')}</script>
    <ol class="items">${first.map(card).join('')}</ol><div class="pagination">${claims > 20 ? '<p>20/' + claims + '</p><button data-key="load-more">Mostrar 20 más</button>' : ''}</div>
    <script>{
      const later = ${JSON.stringify(titles.slice(20).map((t, i) => card(t, i + 20))).replace(/</g, '\\u003c')};
      const list = document.querySelector('.items'), button = document.querySelector('button');
      window.__presses = [];
      window.__answer = add => setTimeout(add, ${delay});
      const add = () => { list.insertAdjacentHTML('beforeend', later.splice(0, 20).join('')); if (list.children.length >= ${claims}) button.remove(); };
      button?.addEventListener('click', () => { window.__presses.push(Date.now()); window.__answer(add); });
    }</script>`;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'gateway.bibliocommons.com') {
      const bibId = url.pathname.split('/')[5];
      gateway.asked.push(bibId);
      gateway.atOnce = Math.max(gateway.atOnce, ++open);
      await new Promise(done => setTimeout(done, 60));
      open--;
      return route.fulfill({ json: { entities: { bibItems: { a: { callNumber: `HELD ${bibId}`, local: true, availability: { statusType: 'AVAILABLE' } } } } }, headers: { 'Access-Control-Allow-Origin': site, 'Access-Control-Allow-Credentials': 'true' } });
    }
    if (url.origin !== site) return route.fulfill({ status: 404, body: '' });
    if (url.pathname.startsWith('/v2/list/')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: listPage });
    if (url.pathname.endsWith('browser-polyfill.min.js')) return route.fulfill({ contentType: 'text/javascript', body: `(${HELPER_BRIDGE})('popup')` });
    const file = join(REPO_ROOT, 'extension', url.pathname);
    return existsSync(file) ? route.fulfill({ contentType: `${MIME[extname(file)]}; charset=utf-8`, body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' });
  });

  const list = await context.newPage();
  await list.goto(`${site}/v2/list/display/1/2`);
  await list.evaluate(() => { window.navigator.clipboard.writeText = async text => { window.__copied = text; }; });
  await list.addScriptTag({ content: `(${HELPER_BRIDGE})('page')` });
  await list.addScriptTag({ path: join(REPO_ROOT, 'extension', 'content.js') });
  const openPopup = async ({ font = 'Inter' } = {}) => {
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 440, height: 600 });
    await popup.goto(`${site}/popup/popup.html`);
    await popup.addStyleTag({ content: `body { font-family: "${font}", sans-serif !important; }` });
    await popup.waitForSelector('#capture-list:not(.hidden)');
    return popup;
  };
  return { context, list, openPopup, gateway, errors };
}

/** What the extension's popup shows on a list page. `picked` holds row numbers from 0. */
export const readHelperList = popup => popup.evaluate(() => {
  const shown = id => { const el = document.getElementById(id); return el.offsetWidth ? el.textContent : ''; };
  const rows = [...document.querySelectorAll('#list .row')];
  return {
    titles: rows.map(r => r.querySelector('.title').textContent),
    picked: rows.flatMap((r, i) => (r.querySelector('input').checked ? [i] : [])),
    status: shown('load-status'), button: shown('load-more'),
    count: shown('selected-count'), capture: shown('capture-list-btn'),
  };
});

/**
 * How the popup's control rows sit: per row the px to spare inside the
 * popup, how far its parts are off one line, and the tallest part; then how
 * far the page scrolls sideways, the popup's and the list's height, and one
 * title's.
 */
export const measureHelperPopup = popup => popup.evaluate(() => {
  const box = el => el.getBoundingClientRect();
  return {
    rows: [...document.querySelectorAll('.toolbar')].map(bar => {
      const parts = [...bar.querySelectorAll('button, select, .toolbar-label, .first-n-format, .selected-count, .load-status')].filter(el => el.offsetWidth).map(box);
      const mid = parts.map(r => (r.top + r.bottom) / 2);
      return { spare: box(bar).right - 16 - Math.max(...parts.map(r => r.right)), offLine: Math.max(...mid) - Math.min(...mid), tallest: Math.max(...parts.map(r => r.height)) };
    }),
    select: box(document.getElementById('sort-select')).width,
    sideways: document.documentElement.scrollWidth - 440,
    height: document.body.offsetHeight,
    list: document.getElementById('list').clientHeight,
    row: document.querySelector('.row').offsetHeight,
  };
});

/** Number of pages in a PDF file's bytes (page objects, not the /Pages tree). */
export function countPdfPages(pdfBytes) {
  return (pdfBytes.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
}

/**
 * Every /MediaBox in a PDF as [width, height] in points (72 per inch), in
 * file order. Letter landscape is [792, 612]. Added for the print kit (5.1).
 */
export function pdfMediaBoxes(pdfBytes) {
  const re = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/g;
  return Array.from(pdfBytes.toString('latin1').matchAll(re), m => [Number(m[3]) - Number(m[1]), Number(m[4]) - Number(m[2])]);
}

/* ------------------------------------------------------------------------ */
/* Page captures                                                            */
/* ------------------------------------------------------------------------ */

const PAGE_IDS = ['print-page-1', 'print-page-2'];

/** Screenshots of both print pages as the editor shows them. */
export async function captureScreen(page) {
  // Park the pointer off the preview: hovering a title reveals its controls,
  // so wherever the last click left it would leak into the image.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  const out = {};
  for (const id of PAGE_IDS) out[id] = await (await page.$('#' + id)).screenshot();
  return out;
}

/** Screenshots with print-mode on, the state the PDF export captures from. */
export async function capturePrintMode(page) {
  await page.evaluate(() => document.getElementById('preview-area').classList.add('print-mode'));
  await settle(page, 200);
  const out = await captureScreen(page);
  await page.evaluate(() => document.getElementById('preview-area').classList.remove('print-mode'));
  return out;
}

/**
 * Run the real Generate PDF button and keep the page images html2canvas
 * produced (600 DPI), downscaled by `shrink` (6.25, CONFIG.PDF_CANVAS_SCALE,
 * gives sheet px: 1056 x 816). Also returns the PDF's size.
 *
 * `beforeCapture(id)`, when given, runs in Node just before html2canvas
 * captures each page, with the page exactly as the export leaves it
 * (print mode, zoom 1, blank titles and the placeholder front cover
 * hidden): screenshot or measure it there to compare like with like.
 * `smoothing` sets the shrink's imageSmoothingQuality ('high' averages
 * the 600 DPI pixels; the default, unset, is what the bifold baseline
 * was drawn with, so check.mjs must keep it).
 */
export async function capturePdf(page, { shrink = 4, beforeCapture = null, smoothing = null } = {}) {
  await page.hover('#export-pdf-button');
  await page.waitForFunction(() => window.html2canvas && window.jspdf, null, { timeout: 60000 });
  if (beforeCapture) {
    // exposeFunction can be registered once per page; later calls swap the callback.
    if (!page.__trifoldBeforeCapture) await page.exposeFunction('__trifoldBeforeCaptureNode', id => page.__trifoldBeforeCapture(id));
    page.__trifoldBeforeCapture = beforeCapture;
  }
  await page.evaluate(({ shrink, hook, smoothing }) => {
    window.__trifoldShrink = shrink;
    window.__trifoldHook = hook;
    window.__trifoldSmoothing = smoothing;
    if (window.__trifoldWrapped) { window.__trifoldCaps = {}; return; }
    const orig = window.html2canvas;
    window.__trifoldCaps = {};
    window.html2canvas = async (el, opts) => {
      if (window.__trifoldHook && window.__trifoldBeforeCaptureNode) await window.__trifoldBeforeCaptureNode(el.id);
      const c = await orig(el, opts);
      const s = document.createElement('canvas');
      s.width = Math.round(c.width / window.__trifoldShrink); s.height = Math.round(c.height / window.__trifoldShrink);
      const sx = s.getContext('2d');
      if (window.__trifoldSmoothing) sx.imageSmoothingQuality = window.__trifoldSmoothing;
      sx.drawImage(c, 0, 0, s.width, s.height);
      window.__trifoldCaps[el.id] = s.toDataURL('image/png').split(',')[1];
      return c;
    };
    window.__trifoldWrapped = true;
  }, { shrink, hook: !!beforeCapture, smoothing });
  const download = page.waitForEvent('download', { timeout: 180000 });
  await page.click('#export-pdf-button');
  const d = await download;
  const pdfPath = await d.path();
  const pdfBytes = pdfPath ? readFileSync(pdfPath) : Buffer.alloc(0);
  const caps = await page.evaluate(() => window.__trifoldCaps);
  const out = {};
  for (const id of PAGE_IDS) {
    if (!caps[id]) throw new Error(`PDF export did not capture #${id}`);
    out[id] = Buffer.from(caps[id], 'base64');
  }
  return { pages: out, pdfBytes };
}

/* ------------------------------------------------------------------------ */
/* Pixel comparison                                                         */
/* ------------------------------------------------------------------------ */

/**
 * Compare two PNG buffers pixel by pixel in the browser. Returns
 * { same, width, height, diffPixels, maxDelta, diffPng } where diffPng marks
 * every differing pixel red over a faded copy of the expected image.
 */
export async function comparePng(page, expected, actual) {
  const r = await page.evaluate(async ({ a, b }) => {
    const load = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
    const [ia, ib] = await Promise.all([load('data:image/png;base64,' + a), load('data:image/png;base64,' + b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) {
      return { same: false, width: ib.width, height: ib.height, sizeMismatch: `${ia.width}x${ia.height} expected, ${ib.width}x${ib.height} got`, diffPixels: -1, maxDelta: 255 };
    }
    const w = ia.width, h = ia.height;
    const ca = document.createElement('canvas'); ca.width = w; ca.height = h;
    const cb = document.createElement('canvas'); cb.width = w; cb.height = h;
    const xa = ca.getContext('2d'); xa.drawImage(ia, 0, 0);
    const xb = cb.getContext('2d'); xb.drawImage(ib, 0, 0);
    const da = xa.getImageData(0, 0, w, h).data, db = xb.getImageData(0, 0, w, h).data;
    const diff = xa.createImageData(w, h); const dd = diff.data;
    let n = 0, max = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]), Math.abs(da[i + 3] - db[i + 3]));
      if (d > 0) { n++; if (d > max) max = d; dd[i] = 255; dd[i + 1] = 0; dd[i + 2] = 0; dd[i + 3] = 255; }
      else { dd[i] = 255 - (255 - da[i]) * 0.25; dd[i + 1] = 255 - (255 - da[i + 1]) * 0.25; dd[i + 2] = 255 - (255 - da[i + 2]) * 0.25; dd[i + 3] = 255; }
    }
    let diffPng = null;
    if (n) { xa.putImageData(diff, 0, 0); diffPng = ca.toDataURL('image/png').split(',')[1]; }
    return { same: n === 0, width: w, height: h, diffPixels: n, maxDelta: max, diffPng };
  }, { a: expected.toString('base64'), b: actual.toString('base64') });
  if (r.diffPng) r.diffPng = Buffer.from(r.diffPng, 'base64');
  return r;
}

/* ------------------------------------------------------------------------ */
/* Branded instances (stubbed; Firebase hosts are not reachable here)       */
/* ------------------------------------------------------------------------ */

/**
 * Hand the running tool a library config the way library-config.js does:
 * set window.LIBRARY_CONFIG / LIBRARY_ID and dispatch library-config-ready.
 * applyLibraryConfig runs once per page load.
 */
export async function dispatchLibraryConfig(page, config, id = 'test') {
  await page.evaluate(({ config, id }) => {
    window.LIBRARY_CONFIG = config;
    window.LIBRARY_ID = id;
    window.dispatchEvent(new window.CustomEvent('library-config-ready', { detail: { config } }));
  }, { config, id });
  await settle(page, 600);
}

/*
 * Stand-ins for the three Firebase modules admin/admin.js imports from
 * gstatic, served through page.route. Auth signs in one user at once;
 * Firestore reads and writes an in-page map, window.__fsStore, keyed by
 * document path ('libraries-public/test'), and every setDoc (and batch
 * set) is logged to window.__setDocCalls as { path, data }.
 */
const FIREBASE_STUBS = {
  'firebase-app.js': `
    export function initializeApp() { return {}; }
    export async function deleteApp() {}`,
  'firebase-auth.js': `
    export function getAuth() { return {}; }
    export class GoogleAuthProvider { setCustomParameters() {} }
    export async function signInWithPopup() {}
    export async function signInWithEmailAndPassword() {}
    export async function signOut() {}
    export async function setPersistence() {}
    export const browserLocalPersistence = {};
    export async function createUserWithEmailAndPassword() { throw new Error('stub'); }
    export async function sendPasswordResetEmail() {}
    export function onAuthStateChanged(auth, cb) {
      setTimeout(() => cb(window.__fsUser || null), 0);
      return () => {};
    }`,
  'firebase-firestore.js': `
    const store = () => (window.__fsStore = window.__fsStore || {});
    const log = (path, data) => (window.__setDocCalls = window.__setDocCalls || []).push({ path, data: JSON.parse(JSON.stringify(data)) });
    const snap = (path) => {
      const d = store()[path];
      return { id: path.split('/').pop(), exists: () => d !== undefined, data: () => (d === undefined ? undefined : JSON.parse(JSON.stringify(d))) };
    };
    export function getFirestore() { return {}; }
    export function doc(db, ...segs) { return { path: segs.join('/') }; }
    export function collection(db, name) { return { path: name }; }
    export function query(ref) { return ref; }
    export function where() { return {}; }
    export function deleteField() { return undefined; }
    export async function getDoc(ref) { return snap(ref.path); }
    export async function getDocs(ref) {
      const docs = Object.keys(store())
        .filter(p => p.startsWith(ref.path + '/') && p.split('/').length === ref.path.split('/').length + 1)
        .map(snap);
      return { docs, size: docs.length, forEach: fn => docs.forEach(fn) };
    }
    export async function setDoc(ref, data) { log(ref.path, data); store()[ref.path] = JSON.parse(JSON.stringify(data)); }
    export async function updateDoc(ref, data) { store()[ref.path] = { ...(store()[ref.path] || {}), ...data }; }
    export async function deleteDoc(ref) { delete store()[ref.path]; }
    export function writeBatch() {
      const ops = [];
      return {
        set: (ref, data) => ops.push(() => setDoc(ref, data)),
        delete: ref => ops.push(() => deleteDoc(ref)),
        commit: async () => { for (const op of ops) await op(); },
      };
    }`,
};

/**
 * Open the admin console (admin/index.html) signed in as a super-admin,
 * against stubbed Firebase modules and the documents in `docs`
 * ({ 'libraries-public/test': {...} }). Resolves once the libraries table
 * has rendered. Read what the console saved with readSetDocCalls.
 */
export async function openAdminConsole(browser, origin, { docs = {}, viewport = { width: 1400, height: 1000 } } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(store => {
    window.__fsUser = { uid: 'stub-admin', email: 'admin@example.org' };
    window.__fsStore = { 'admins/stub-admin': {}, ...store };
    window.__setDocCalls = [];
  }, docs);
  await context.route('https://www.gstatic.com/firebasejs/**', route => {
    const name = route.request().url().split('/').pop().split('?')[0];
    const body = FIREBASE_STUBS[name];
    if (!body) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin + '/admin/index.html');
  await page.waitForFunction(() => !document.getElementById('admin-app').hidden
    && document.getElementById('admin-libraries-loading').hidden, null, { timeout: 10000 });
  return { context, page, errors };
}

/** Every setDoc the stubbed admin console made, in order: [{ path, data }]. */
export function readSetDocCalls(page) {
  return page.evaluate(() => window.__setDocCalls || []);
}

/* ------------------------------------------------------------------------ */
/* What a generated cover shows (chunk 7.4)                                 */
/* ------------------------------------------------------------------------ */

/**
 * An `initScript` for openApp that notes every image and filled box drawn
 * straight onto a cover-sized canvas, for readDrawnCovers. Changes nothing
 * that is drawn.
 */
export function TILTED_DRAW_PROBE() {
  const ops = window.__coverDraws = [];
  const P = window.CanvasRenderingContext2D.prototype;
  const { drawImage, fillRect } = P;
  const isCover = ctx => ctx.canvas.height === 4800;
  P.fillRect = function(x, y, w, h) {
    if (isCover(this)) ops.push({ fill: String(this.fillStyle), y, w, h });
    return fillRect.apply(this, arguments);
  };
  P.drawImage = function(img, x, y, w, h) {
    if (isCover(this)) {
      const m = this.getTransform();
      ops.push({ src: img.src, W: this.canvas.width, m: [m.a, m.b, m.c, m.d, m.e, m.f], x, y, w, h });
    }
    return drawImage.apply(this, arguments);
  };
}

/**
 * The covers of the last collage drawn (needs TILTED_DRAW_PROBE) and the
 * strip its title bar hides: { W, H, zoneTop, zoneBottom, tilt, cells },
 * cells being { t (index into `covers`), cx, cy, w, h }. For layouts that
 * draw each cover whole and the bar on top (Tilted).
 */
export const readDrawnCovers = (page, covers) => page.evaluate(covers => {
  const ops = window.__coverDraws;
  const isImage = o => o.src !== undefined;
  const last = ops.findLastIndex(isImage);
  let first = last;
  while (first > 0 && isImage(ops[first - 1])) first--;
  const strip = ops[last + 1];
  const [a, b] = ops[last].m;
  return {
    W: ops[last].W, H: 4800, tilt: Math.atan2(b, a) * 180 / Math.PI,
    zoneTop: strip ? Math.max(0, strip.y) : 0, zoneBottom: strip ? Math.min(4800, strip.y + strip.h) : 0,
    cells: ops.slice(first, last + 1).map(o => {
      const mx = o.x + o.w / 2, my = o.y + o.h / 2, m = o.m;
      return { t: covers.indexOf(o.src), cx: m[0] * mx + m[2] * my + m[4], cy: m[1] * mx + m[3] * my + m[5], w: o.w, h: o.h };
    }),
  };
}, covers);

/**
 * How well a drawn cover (readDrawnCovers) shows `count` titles: `shown`,
 * each title's most visible copy (0 to 1, its largest piece on the page and
 * clear of the title bar), the `missing` titles (under 3 %), the `least`
 * share, how many are `whole`, `beside` (pairs of copies of one title with
 * no more than a gutter and a half between them) and `apart` (the closest
 * two copies, centre to centre, in cover heights).
 */
export function coverShowing({ W, H, zoneTop, zoneBottom, tilt, cells }, count, gutter = 50) {
  const rad = tilt * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const within = (c, top, bottom) => {
    if (bottom <= top) return 0;
    let pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const x = i * c.w / 2, y = j * c.h / 2;
      return [c.cx + x * cos - y * sin, c.cy + x * sin + y * cos];
    });
    for (const [axis, at, side] of [[0, 0, 1], [0, W, -1], [1, top, 1], [1, bottom, -1]]) {
      pts = pts.flatMap((p, i) => {
        const q = pts[(i + 1) % pts.length];
        const dp = (p[axis] - at) * side, dq = (q[axis] - at) * side;
        const out = dp >= 0 ? [p] : [];
        if ((dp >= 0) !== (dq >= 0)) out.push([0, 1].map(k => p[k] + dp / (dp - dq) * (q[k] - p[k])));
        return out;
      });
    }
    return Math.abs(pts.reduce((sum, p, i) => sum + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0)) / 2 / (c.w * c.h);
  };
  const shown = new Array(count).fill(0), seen = [];
  for (const c of cells) {
    const share = Math.max(within(c, 0, zoneTop), within(c, zoneBottom, H));
    shown[c.t] = Math.max(shown[c.t], share);
    if (share > 0.03) seen.push(c);
  }
  let beside = 0, apart = Infinity;
  seen.forEach((a, i) => seen.slice(0, i).forEach(b => {
    if (a.t !== b.t) return;
    const dx = a.cx - b.cx, dy = a.cy - b.cy;
    const gapX = Math.abs(dx * cos + dy * sin) - (a.w + b.w) / 2, gapY = Math.abs(dy * cos - dx * sin) - (a.h + b.h) / 2;
    if (Math.max(gapX, gapY) < 1.5 * gutter) beside++;
    apart = Math.min(apart, Math.hypot(dx, dy) / ((a.h + b.h) / 2));
  }));
  return { shown, missing: shown.filter(v => v < 0.03).length, least: Math.min(...shown), whole: shown.filter(v => v > 0.995).length, beside, apart };
}

/**
 * Load a list with everything of its own, with its cover drawn and one step
 * to undo ("By" became "Por"): 18 titles in the tri-fold or 13 in the
 * bifold, both logos, both formats' counts, wrap, header sizes and list
 * type (none of them a default), and a description with both its drafts.
 */
export async function loadFullList(page, format = 'trifold') {
  const base = await saveBooklist(page);
  const covers = await jacketCovers(page, Array.from({ length: 18 }, (_, i) => [2 / 3, 1, 0.71][i % 3]));
  const [logo, logo3, extra] = await makeSolidCovers(page, ['#246', '#a40', '#383']);
  const s = listState(base, covers, { format, count: format === 'trifold' ? 18 : 13, qr: true, logo: true, wrap: false, description: () => 'A short description.', byline: appByline });
  s.ui.descriptionWrap = { bifold: true, trifold: false };
  Object.assign(s.ui, { collageCoverCount: 16, collageCoverCountTrifold: 18, coverTitle: 'Winter\nReads', collageLayout: 'masonry', qrCodeUrl: 'https://example.org/list', qrCodeText: 'Scan me' });
  s.meta.listName = 'My own list';
  s.styles.coverTitle.lines[0].sizePt = 44;
  s.styles.title.sizePt = 17;
  s.styles.coverTitle.trifoldSizesPt = { simple: null, lines: [26, null, null] };
  s.styles.trifoldListStyles = { title: { sizePt: 14 }, author: {}, desc: { font: "'Georgia', serif", italic: true } };
  s.books[0].drafts = { long: 'The long draft of the two, for the bifold.', short: 'The short draft.' };
  s.books[0].description = s.books[0].drafts[format === 'trifold' ? 'short' : 'long'];
  s.images.branding = logo;
  s.images.brandingTrifold = logo3;
  // Three, so 13 bifold titles fill its 16 covers.
  s.extraCollageCovers = [1, 2, 3].map(n => ({ id: `extra-${n}`, coverData: extra }));
  s.books.forEach((b, i) => { b.includeInCollage = i < 18 && !b.isBlank; });
  await loadBooklist(page, s);
  await page.evaluate(() => BooklistApp.generateCoverCollage());
  await waitForCoverSize(page, format === 'trifold' ? 1913 : 3000, 4800);
  await page.evaluate(() => { document.getElementById('byline-prefix-select').value = 'Por'; document.getElementById('apply-byline-prefix-btn').click(); });
  await settle(page, 700);
}

/** The saved list without its time of saving, to compare before and after. */
export const savedList = async page => {
  const s = await saveBooklist(page);
  delete s.savedAt;
  return s;
};

/** Where two saved lists differ, as "path: before -> after". */
export const listDifferences = (a, b, at = '') => {
  const [x, y] = [a, b].map(v => String(JSON.stringify(v)));
  if (x === y) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [`${at}: ${x.slice(0, 60)} -> ${y.slice(0, 60)}`];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => listDifferences(a[k], b[k], `${at}.${k}`));
};

/** Answer Open Library for the tour: one small cover for every ID, two search results. */
export async function stubTourLookups(page) {
  const [png] = await makeSolidCovers(page, ['#357']);
  const body = Buffer.from(png.split(',')[1], 'base64');
  await page.route(/openlibrary\.org\//, route => (route.request().url().includes('covers.')
    ? route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body })
    : route.fulfill({ contentType: 'application/json', body: JSON.stringify({ numFound: 2, docs: [1, 2].map(n => ({ key: `/works/OL${n}W`, title: `Discworld ${n}`, author_name: ['Terry Pratchett'], cover_i: n })) }) })));
}

/**
 * Take the tour by its buttons, the full one or a `section` (its title), and
 * return what every step showed. `until` stops after that many steps with
 * the tour still open; `onStep(page, step)` runs on each.
 */
export async function takeTour(page, { section = null, until = Infinity, onStep = null } = {}) {
  await page.addStyleTag({ content: '.tour-spotlight, .tour-panel { transition: none !important; }' });
  await page.evaluate(() => document.getElementById('tour-button').click());
  await page.waitForFunction(() => document.querySelector('.tour-full-btn'));
  await page.evaluate(section => (section
    ? Array.from(document.querySelectorAll('.tour-section-card')).find(c => c.querySelector('h3').textContent === section)
    : document.querySelector('.tour-full-btn')).click(), section);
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
    await page.waitForTimeout(60);
    const step = await page.evaluate(() => {
      const rect = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
      const spot = document.querySelector('.tour-spotlight');
      const switchBox = document.querySelector('.format-group');
      return {
        section: document.querySelector('.tour-panel-section').textContent,
        counter: document.querySelector('.tour-step-counter').textContent,
        text: document.querySelector('.tour-panel-message').textContent,
        format: document.getElementById('preview-area').dataset.format,
        switchOff: Array.from(document.querySelectorAll('input[name="booklist-format"]')).every(r => r.disabled),
        panel: rect(document.querySelector('.tour-panel')),
        spot: spot.classList.contains('no-target') ? null : rect(spot),
        switchBox: switchBox.getClientRects().length ? rect(switchBox) : null,
        win: [window.innerWidth, window.innerHeight],
      };
    });
    if (onStep) await onStep(page, step);
    steps.push(step);
    if (steps.length < until) await page.evaluate(() => document.querySelector('.tour-next-btn').click());
  }
  return steps;
}
