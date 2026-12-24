#!/usr/bin/env node
/**
 * Chunk 6.1 acceptance: the front cover follows the format (PLAN.md 6.1,
 * SPEC.md 7; decisions A25, A26).
 *
 *   1. the box: 306 x 768 px in the tri-fold's front panel (480 x 768 in
 *      the bifold), filling its content box on screen and in print mode,
 *      with the format's upload sizes in the empty box's text, which stays
 *      inside it at every cover count
 *   2. Create Cover draws 1913 x 4800 in the tri-fold and 3000 x 4800 in
 *      the bifold, every layout, filling the box
 *   3. a switch redraws a cover the app made, from the titles the new
 *      format shows; one undo brings back both the format and the very
 *      same cover, one redo both again; the draft reopens with it
 *   4. nothing newer than the switch is overwritten by its redraw: an
 *      upload, a deleted cover, a loaded list, the tour, also when a
 *      setting changed during it has started it over; an undo or a second
 *      edit during it ends in the right shape
 *   5. an uploaded cover is never replaced: the same image, fitted whole
 *      and centered in the other box, in the PDF too
 *   6. with too few covers in the new format the old cover stays and one
 *      notice says so, naming the format the cover really is in, and not
 *      at all when it is the shown one's; starring enough redraws it; a
 *      first cover dropped for want of covers is not dropped in silence
 *   7. a PDF asked for during a redraw waits for it, or for the one a
 *      setting started since, and none starts between the two pages; a
 *      redraw that throws does not leave the page locked
 *   8. a state holding an app-made cover in the other format's shape is
 *      redrawn when loaded; not an uploaded one, not an old bifold size,
 *      and nothing at all without ?trifold=1
 *   9. the Looks previews (dark) take the format's shape
 *  10. a collage started in the tour is gone when the tour ends: a switch
 *      made while its covers are still loading draws nothing for it
 *  11. a device that gives no canvas: Create Cover and a switch both say so
 *      and leave the button working
 *
 * The sections run side by side, AT_ONCE at a time, each in a page of its
 * own; their lines are printed in the order they are written here.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import {
  COLLAGE_VARIANTS, bookEntry, capturePdf, createCover, inkByRegion, launchBrowser, loadBooklist, makeSolidCovers,
  readFrontCover, reloadDraft, saveBooklist, serveRepo, setFieldValue, settle, uploadDataUrl, waitForCoverSize,
} from '../lib.mjs';

const AT_ONCE = 6;
let failures = 0;
const lines = new AsyncLocalStorage(); // the running section's output
const fail = text => { failures++; lines.getStore().push(`FAIL ${text}`); };
const check = (ok, what, why = '') => {
  if (ok) lines.getStore().push(`ok   ${what}`);
  else fail(`${what}: ${why}`);
};
const J = JSON.stringify;
const near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;

const TRIFOLD = '/index.html?trifold=1';
// SPEC.md 7, and the bifold as it is today.
const SPEC = {
  trifold: { box: [306, 768], cover: [1913, 4800], hint: '(950 × 2400 px works, 1900 × 4800 px ideal)' },
  bifold: { box: [480, 768], cover: [3000, 4800], hint: '(1500 × 2400 px works, 3000 × 4800 px ideal)' },
};
const CLASSIC = COLLAGE_VARIANTS.find(v => v.name === 'classic');

const { server, origin } = await serveRepo(8762);
const browser = await launchBrowser();

/**
 * Runs before the page's scripts: while window.__holdCovers is set, a
 * front cover (a canvas 4800 px tall) finishes encoding only when it is
 * cleared, so a check can act while a redraw is under way.
 */
function holdableCovers() {
  const real = window.HTMLCanvasElement.prototype.toBlob;
  window.__holdCovers = false;
  window.__heldCovers = 0;
  window.HTMLCanvasElement.prototype.toBlob = function(cb, ...rest) {
    if (this.height !== 4800) { real.call(this, cb, ...rest); return; }
    real.call(this, blob => {
      if (!window.__holdCovers) { cb(blob); return; }
      window.__heldCovers++;
      const t = window.setInterval(() => {
        if (window.__holdCovers) return;
        window.clearInterval(t);
        cb(blob);
      }, 20);
    }, ...rest);
  };
}
const hold = page => page.evaluate(() => { window.__heldCovers = 0; window.__holdCovers = true; });
/** Resolves once a cover is drawn and waiting at the hold. */
const held = page => page.waitForFunction(() => window.__heldCovers > 0, null, { timeout: 30000 });
const release = async page => {
  await page.evaluate(() => { window.__holdCovers = false; });
  await page.waitForFunction(() => !document.querySelector('#generate-cover-button').disabled, null, { timeout: 30000 });
  await settle(page, 700);
};
const click = (page, id) => page.evaluate(id => document.getElementById(id).click(), id);
const pick = async (page, format) => {
  // The label, with a real mouse press: the undo snapshot is taken on mousedown.
  await page.locator(`.format-option:has(input[value="${format}"])`).click();
};
const format = page => page.evaluate(() => document.getElementById('preview-area').dataset.format);
const notice = page => page.evaluate(() => {
  const n = document.getElementById('notification-area');
  return n.classList.contains('show') ? n.textContent : '';
});
const isCover = (c, f) => c.hasImage && c.generated && c.img.naturalW === SPEC[f].cover[0] && c.img.naturalH === SPEC[f].cover[1];
const brief = c => J({ box: c.box, generated: c.generated, img: c.img });

/** 18 hues, one per title, far enough apart to tell on a finished cover. */
const HUES = Array.from({ length: 18 }, (_, i) => `hsl(${i * 20} 100% ${i % 2 ? 30 : 60}%)`);
/** Which titles' colors are on the front cover (1-based). */
const titlesOnCover = page => page.evaluate(hues => {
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
}, HUES);

/** An 18-title list in `fmt` with the given titles (1-based) starred. */
function listOf(base, covers, fmt, starred) {
  const state = JSON.parse(J(base));
  state.ui.format = fmt;
  state.books = Array.from({ length: 20 }, (_, i) => (i < 18
    ? bookEntry(i, { title: `T${i + 1}`, cover: covers[i], starred: starred.includes(i + 1) })
    : { ...base.books[i] }));
  return state;
}
const FIRST12 = Array.from({ length: 12 }, (_, i) => i + 1);

/**
 * Setting changes that start a redraw over: Stretch draws at once, the
 * header text half a second or so after the typing. Run in the page.
 */
const CHANGES = {
  Stretch: () => document.getElementById('stretch-covers-toggle').click(),
  'header text': () => {
    const t = document.getElementById('cover-title-input');
    t.focus(); t.value += ' x'; t.dispatchEvent(new window.Event('input', { bubbles: true }));
  },
};
/**
 * Switch to the tri-fold and change a setting, with covers held back.
 * 'at once': in one go, before the switch's redraw has begun to draw, so
 * that one ends early with nothing landed. 'mid-draw': with it held at its
 * last step. Returns `wait` ms after the change, with a cover held.
 */
async function switchThenChange(page, what, when, wait) {
  await hold(page);
  if (when === 'at once') {
    await page.evaluate(`document.querySelector('input[name="booklist-format"][value="trifold"]').click(); (${CHANGES[what]})();`);
    await held(page);
  } else {
    await pick(page, 'trifold');
    await held(page);
    await page.evaluate(CHANGES[what]);
  }
  await page.waitForTimeout(wait);
}
const TIMINGS = [
  ['Stretch', 'at once', 700], ['Stretch', 'mid-draw', 700],
  ['header text', 'at once', 700], ['header text', 'mid-draw', 60],
];

/** A bifold list with 12 starred covers and a Classic cover, saved. */
async function loadBifoldCover(page, base, covers) {
  await loadBooklist(page, listOf(base, covers, 'bifold', FIRST12));
  await createCover(page, CLASSIC);
  await settle(page, 1200);
}

/** Press title n's star. */
const star = (page, n) => page.evaluate(n => Array.from(document.querySelectorAll('.list-item'))
  .find(el => el.querySelector('.title-field').innerText.trim() === `T${n}`).querySelector('.star-button').click(), n);

/** A drawn image to upload: a plain block of color with its size written on it. */
const drawUpload = (page, width, height, color) => page.evaluate(({ width, height, color }) => {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, width, height);
  return c.toDataURL('image/png');
}, { width, height, color });
async function uploadCover(page, dataUrl) {
  const before = (await readFrontCover(page)).src;
  await uploadDataUrl(page, '#front-cover-uploader input[type="file"]', dataUrl, 'cover.png');
  await page.waitForFunction(prev => {
    const img = document.querySelector('#front-cover-uploader.has-image img');
    return img && img.src !== prev && img.dataset.isAutoGenerated === 'false' && img.complete && img.naturalWidth > 0;
  }, before, { timeout: 30000 });
}

const sections = [];
const waiting = [];
let running = 0;
/** Queue a section. `after` is a section that has to finish first. */
function section(run, { after = null, ...opts } = {}) {
  const out = [];
  const done = (async () => {
    await after;
    if (running >= AT_ONCE) await new Promise(resolve => waiting.push(resolve));
    else running++;
    await lines.run(out, () => runSection(run, opts));
    const next = waiting.shift(); // takes over this one's place
    if (next) next(); else running--;
  })();
  sections.push({ done, out });
  return done;
}

/** One section; an error in it fails that section and the rest still run. */
async function runSection(run, { path = TRIFOLD, notes = false, setup = null }) {
  let context = null;
  try {
    context = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1, acceptDownloads: true });
    await context.addInitScript(holdableCovers);
    if (setup) await setup(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${origin}${path}`);
    await page.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
    if (!notes) await page.addStyleTag({ content: '#notification-area { display: none !important; }' });
    await settle(page, 500);
    const base = await saveBooklist(page);
    const covers = await makeSolidCovers(page, HUES);
    await run({ page, base, covers });
    check(errors.length === 0, 'no page errors', errors.join(' | '));
  } catch (err) {
    fail(`script error: ${err && err.stack ? err.stack.split('\n').slice(0, 5).join(' | ') : err}`);
  } finally {
    if (context) await context.close();
  }
}

try {
  // 1. The box and its text; 2. Create Cover in every layout.
  section(async ({ page, base, covers }) => {
    for (const fmt of ['bifold', 'trifold']) {
      const want = SPEC[fmt];
      const blank = JSON.parse(J(base)); // no titles, so no count change draws a cover
      blank.ui.format = fmt;
      await loadBooklist(page, blank);
      for (const printMode of [false, true]) {
        const c = await readFrontCover(page, { printMode });
        check(near(c.box.w, want.box[0]) && near(c.box.h, want.box[1]) && J(c.box) === J(c.content),
          `${fmt}: the front cover box is ${want.box.join(' x ')} px and is the panel's content box${printMode ? ', in print mode' : ''}`, J([c.box, c.content]));
      }
      for (const count of [16, 20, 12]) {
        await page.evaluate(n => document.querySelector(`input[name="collage-cover-count"][value="${n}"]`).click(), count);
        await settle(page, 200);
        const c = await readFrontCover(page);
        const inside = c.textBox && c.textBox.x >= c.box.x && c.textBox.x + c.textBox.w <= c.box.x + c.box.w
          && c.textBox.y >= c.box.y && c.textBox.y + c.textBox.h <= c.box.y + c.box.h;
        check(!c.hasImage && c.text.includes(want.hint) && inside, `${fmt}, ${count} covers: the empty box says ${want.hint}, inside the box`, J([c.text, c.textBox, c.box]));
      }
    }
    await pick(page, 'bifold');
    await settle(page, 200);
    const back = await readFrontCover(page);
    check(back.text.includes(SPEC.bifold.hint) && near(back.box.w, 480), 'after a switch the box and its text are the new format\'s', J([back.text, back.box]));

    await loadBooklist(page, listOf(base, covers, 'trifold', FIRST12));
    await setFieldValue(page, '#cover-title-input', 'Staff Picks\nWinter');
    await settle(page, 700);
    const seen = new Set();
    for (const v of COLLAGE_VARIANTS) {
      await createCover(page, v);
      const c = await readFrontCover(page, { printMode: true });
      seen.add(c.src);
      check(isCover(c, 'trifold') && near(c.img.w, 306) && near(c.img.h, 767.8, 1) && near(c.img.x, c.box.x),
        `tri-fold ${v.name}: a 1913 x 4800 cover filling the 306 x 768 box`, brief(c));
    }
    check(seen.size === COLLAGE_VARIANTS.length, 'tri-fold: every layout draws its own cover', `${seen.size}`);
  });

  // 3. The switch redraws the app's own cover; one undo step.
  section(async ({ page, base, covers }) => {
    // Titles 16 and 17 are on the tri-fold only: 14 stars, the bifold shows 12 of them.
    await loadBooklist(page, listOf(base, covers, 'bifold', [...FIRST12, 16, 17]));
    await createCover(page, CLASSIC);
    const bi = await readFrontCover(page);
    check(isCover(bi, 'bifold') && near(bi.img.w, 480) && near(bi.img.h, 768), 'bifold: a 3000 x 4800 cover filling the 480 x 768 box', brief(bi));
    await settle(page, 1200);
    await pick(page, 'trifold');
    await waitForCoverSize(page, 1913, 4800);
    const tri = await readFrontCover(page);
    check(isCover(tri, 'trifold') && near(tri.img.w, 306), 'switch to the tri-fold: the cover is redrawn 1913 x 4800', brief(tri));
    await click(page, 'btn-undo');
    await settle(page, 900);
    let c = await readFrontCover(page);
    check(await format(page) === 'bifold' && c.src === bi.src && c.generated, 'one undo brings back the bifold and the very same cover', `${await format(page)} ${brief(c)}`);
    await click(page, 'btn-redo');
    await settle(page, 900);
    c = await readFrontCover(page);
    check(await format(page) === 'trifold' && c.src === tri.src && c.generated, 'one redo brings back the tri-fold and its cover', `${await format(page)} ${brief(c)}`);
    await reloadDraft(page, { format: 'trifold' });
    await settle(page, 1200);
    c = await readFrontCover(page);
    check(await format(page) === 'trifold' && c.src === tri.src && c.generated, 'the draft reopens as the tri-fold with that cover', `${await format(page)} ${brief(c)}`);

    // Undo while the redraw is still running.
    await settle(page, 1200);
    await hold(page);
    await pick(page, 'bifold');
    await held(page);
    await click(page, 'btn-undo');
    await release(page);
    c = await readFrontCover(page);
    check(await format(page) === 'trifold' && c.src === tri.src, 'an undo pressed during the redraw brings back the format and its cover too', `${await format(page)} ${brief(c)}`);

    // Another edit during the redraw: its undo step holds the new format
    // with the old cover, which must not come back in the wrong shape.
    await settle(page, 1200);
    await hold(page);
    await pick(page, 'bifold');
    await held(page);
    await page.evaluate(() => document.querySelector('#inside-left-panel .list-item .delete-button').click());
    await release(page);
    await click(page, 'btn-undo');
    await waitForCoverSize(page, 3000, 4800).catch(() => {});
    c = await readFrontCover(page);
    check(await format(page) === 'bifold' && isCover(c, 'bifold'), 'undoing an edit made during the redraw leaves the cover in the bifold\'s shape', `${await format(page)} ${brief(c)}`);
    await click(page, 'btn-undo');
    await settle(page, 900);
    c = await readFrontCover(page);
    check(await format(page) === 'trifold' && isCover(c, 'trifold') && c.src === tri.src, 'and the next undo brings back the tri-fold with its cover', `${await format(page)} ${brief(c)}`);

    // Create Cover pressed just before the switch, with an empty box.
    await click(page, 'btn-undo'); // harmless if there is nothing left
    await loadBooklist(page, listOf(base, covers, 'bifold', FIRST12));
    await hold(page);
    await click(page, 'generate-cover-button');
    await held(page);
    await pick(page, 'trifold');
    await release(page);
    c = await readFrontCover(page);
    check(isCover(c, 'trifold'), 'a first cover being drawn when the format changes arrives in the new shape', brief(c));

    // There and back in one go.
    await settle(page, 1200);
    const start = c.src;
    await hold(page);
    await pick(page, 'bifold');
    await pick(page, 'trifold');
    await release(page);
    c = await readFrontCover(page);
    check(isCover(c, 'trifold') && c.src === start, 'switching there and back at once ends with the tri-fold\'s cover', brief(c));
  });

  // 4. Newer things win; 5. uploaded covers.
  section(async ({ page, base, covers }) => {
    const blue = await drawUpload(page, 3000, 4800, '#1f3a8f');
    const red = await drawUpload(page, 1900, 4800, '#8f1f3a');
    await loadBooklist(page, listOf(base, covers, 'bifold', FIRST12));
    await createCover(page, CLASSIC);
    await settle(page, 1200);

    await hold(page);
    await pick(page, 'trifold');
    await held(page);
    await uploadCover(page, red);
    const uploaded = await readFrontCover(page);
    await release(page);
    let c = await readFrontCover(page);
    check(c.src === uploaded.src && !c.generated && c.img.naturalW === 1900, 'a cover uploaded during the redraw stays', brief(c));
    await pick(page, 'bifold');
    await settle(page, 1500);
    c = await readFrontCover(page, { printMode: true });
    check(c.src === uploaded.src && !c.generated && near(c.img.w, 304) && near(c.img.h, 768) && near(c.img.x - c.box.x, 88),
      'a tri-fold upload in the bifold: the same image, whole, 304 x 768 and centered (88 px each side)', brief(c));
    await click(page, 'btn-undo');
    await settle(page, 900);
    c = await readFrontCover(page);
    check(await format(page) === 'trifold' && c.src === uploaded.src && !c.generated, 'undoing that switch keeps the upload', `${await format(page)} ${brief(c)}`);

    await uploadCover(page, blue);
    const wide = await readFrontCover(page);
    await pick(page, 'bifold');
    await settle(page, 1200);
    await pick(page, 'trifold');
    await settle(page, 1500);
    c = await readFrontCover(page, { printMode: true });
    check(c.src === wide.src && !c.generated && near(c.img.w, 306) && near(c.img.h, 489.6) && near(c.img.y - c.box.y, 139.2),
      'a bifold upload in the tri-fold: the same image, whole, 306 x 490 and centered (139 px above and below)', brief(c));
    const saved = await saveBooklist(page);
    check(saved.images.frontCover === wide.src && saved.images.frontCoverIsAutoGenerated === false, 'and it is saved as the upload it is');
    const k = 2;
    const { pages } = await capturePdf(page, { shrink: 6.25 / k, smoothing: 'high' });
    const region = (name, y, h) => ({ name, x: c.box.x * k, y: y * k, w: c.box.w * k, h: h * k });
    const ink = (await inkByRegion(page, pages['print-page-1'], [
      region('above', c.box.y, 136), region('image', c.img.y + 3, c.img.h - 6), region('below', c.img.y + c.img.h + 3, 136)])).ink;
    check(ink.image > 0.99 && ink.above < 0.001 && ink.below < 0.001, 'the PDF prints it the same way: whole, with white above and below', J(ink));

  });

  // 4b. Delete, Load and the tour during a redraw.
  section(async ({ page, base, covers }) => {
    let c;
    const make = async () => {
      await loadBifoldCover(page, base, covers);
      await hold(page);
      await pick(page, 'trifold');
      await held(page);
    };
    await make();
    await page.evaluate(() => document.querySelector('.cover-delete-btn').click());
    await release(page);
    c = await readFrontCover(page);
    check(!c.hasImage && !c.generated, 'a cover deleted during the redraw stays deleted', brief(c));
    await loadBifoldCover(page, base, covers);
    await switchThenChange(page, 'Stretch', 'at once', 0);
    await release(page);
    await waitForCoverSize(page, 1913, 4800).catch(() => {});
    c = await readFrontCover(page);
    check(isCover(c, 'trifold'), 'with nothing newer, the restarted redraw lands in the tri-fold\'s shape', brief(c));

    await make();
    await loadBooklist(page, listOf(base, covers, 'trifold', []));
    await release(page);
    c = await readFrontCover(page);
    check(!c.hasImage, 'a list loaded during the redraw does not get the old list\'s cover', brief(c));
    await make();
    await page.evaluate(() => BooklistApp.enterTourMode());
    await release(page);
    c = await readFrontCover(page);
    check(await format(page) === 'bifold' && !c.hasImage, 'the tour started during the redraw keeps its empty cover', `${await format(page)} ${brief(c)}`);
    await page.evaluate(() => BooklistApp.exitTourMode());
    await waitForCoverSize(page, 1913, 4800).catch(() => {});
    c = await readFrontCover(page);
    check(await format(page) === 'trifold' && isCover(c, 'trifold'), 'and leaving it finishes the redraw', `${await format(page)} ${brief(c)}`);
  });

  // 4c. A setting changed during the redraw starts it over; it is still the
  // switch's, so an upload or a deletion must win over the newer drawing
  // too: one that is running, and (a moment after typing) one only queued.
  for (const [what, when, wait] of TIMINGS) {
    section(async ({ page, base, covers }) => {
      const name = `switch, ${what} changed ${when}`;
      const red = await drawUpload(page, 1900, 4800, '#8f1f3a');
      await loadBifoldCover(page, base, covers);
      await switchThenChange(page, what, when, wait);
      await uploadCover(page, red);
      const mine = (await readFrontCover(page)).src;
      await release(page);
      await settle(page, 1200);
      let c = await readFrontCover(page);
      check(c.src === mine && !c.generated, `${name}: an uploaded cover stays`, brief(c));
      await loadBifoldCover(page, base, covers);
      await switchThenChange(page, what, when, wait);
      await page.evaluate(() => document.querySelector('.cover-delete-btn').click());
      await release(page);
      await settle(page, 1200);
      c = await readFrontCover(page);
      check(!c.hasImage, `${name}: a deleted cover stays deleted`, brief(c));
    });
  }

  // 6. Too few covers in the format switched to.
  section(async ({ page, base, covers }) => {
    const stars = [...FIRST12.slice(0, 10), 16, 17];
    await loadBooklist(page, listOf(base, covers, 'trifold', stars));
    await createCover(page, CLASSIC);
    const tri = await readFrontCover(page);
    const drawn = await titlesOnCover(page);
    check(J(drawn) === J(stars), 'the tri-fold\'s cover shows its 12 starred titles, 16 and 17 among them', J(drawn));
    await settle(page, 1200);
    await pick(page, 'bifold');
    await settle(page, 1200);
    let c = await readFrontCover(page);
    const KEPT = "The front cover is still the tri-fold's: the bifold has 10 of the 12 covers a new one needs. Star or add more covers to redraw it.";
    let said = await notice(page);
    check(c.src === tri.src && c.generated && near(c.img.w, 306.1) && near(c.img.x - c.box.x, 87), 'the bifold has 10 of the 12 covers: the tri-fold\'s cover stays, whole and centered', brief(c));
    check(said.startsWith('The bifold has room for ') && said.endsWith(` ${KEPT}`), 'one notice says which titles are hidden and that the cover stayed', said);
    await pick(page, 'trifold');
    await waitForCoverSize(page, 1913, 4800);
    c = await readFrontCover(page);
    check(await notice(page) === '' && c.src === tri.src, 'switching back takes the notice down and has the same cover', `${await notice(page)} ${brief(c)}`);
    await settle(page, 1200);
    await pick(page, 'bifold');
    await settle(page, 600);
    await star(page, 11);
    await star(page, 12);
    await waitForCoverSize(page, 3000, 4800).catch(() => {});
    const now = await titlesOnCover(page);
    check(J(now) === J(FIRST12), 'starring two more redraws it for the bifold, without the titles the bifold hides', J(now));
    // No titles hidden, too few covers: the cover's sentence stands alone.
    const small = listOf(base, covers, 'trifold', FIRST12);
    small.books = small.books.map((b, i) => (i < 12 ? b : { ...base.books[i] }));
    await loadBooklist(page, small);
    await createCover(page, CLASSIC);
    await star(page, 1); // off again
    await settle(page, 1200);
    await pick(page, 'bifold');
    await settle(page, 400);
    said = await notice(page);
    check(said === KEPT.replace('10 of', '11 of'), 'with no titles hidden the notice is about the cover alone', said);
    // Back again while still short: the box holds the shown format's own cover.
    const backAndForth = async (home, away, src) => {
      await pick(page, home);
      await settle(page, 400);
      c = await readFrontCover(page);
      said = await notice(page);
      check(said === '' && c.src === src && isCover(c, home), `back on the ${home}, still short of covers: its own cover, and no notice`, `${said} ${brief(c)}`);
      await pick(page, away);
      await pick(page, home);
      await settle(page, 400);
      said = await notice(page);
      check(said === '', `${home}: there and back at once, short of covers, no notice either`, said);
    };
    await backAndForth('trifold', 'bifold', (await readFrontCover(page)).src);
    small.ui.format = 'bifold';
    await loadBooklist(page, small);
    await createCover(page, CLASSIC);
    await star(page, 1);
    await settle(page, 1200);
    const biSrc = (await readFrontCover(page)).src;
    await pick(page, 'trifold');
    await settle(page, 400);
    said = await notice(page);
    check(said === "The front cover is still the bifold's: the tri-fold has 11 of the 12 covers a new one needs. Star or add more covers to redraw it.",
      'the other way round the notice names the bifold', said);
    await backAndForth('bifold', 'trifold', biSrc);

    // There and back while the bifold is short and the tri-fold's redraw runs.
    await loadBooklist(page, listOf(base, covers, 'bifold', [...FIRST12, 16]));
    await createCover(page, CLASSIC);
    const own = (await readFrontCover(page)).src;
    await star(page, 1); // 11 left on the bifold, 12 on the tri-fold
    await settle(page, 1200);
    await hold(page);
    await pick(page, 'trifold');
    await held(page);
    await pick(page, 'bifold');
    await settle(page, 300);
    said = await notice(page);
    await release(page);
    c = await readFrontCover(page);
    check(!said.includes('front cover') && c.src === own, 'back on the bifold during the tri-fold\'s redraw: its own cover, not called the tri-fold\'s', `${said} ${brief(c)}`);

    // A generated cover of an older size is no format's.
    const older = listOf(base, covers, 'bifold', FIRST12.slice(1));
    older.images.frontCover = await drawUpload(page, 1500, 2400, '#235');
    older.images.frontCoverIsAutoGenerated = true;
    await loadBooklist(page, older);
    await settle(page, 600);
    await pick(page, 'trifold');
    await settle(page, 400);
    said = await notice(page);
    check(said.includes('The front cover was not redrawn: the tri-fold has 11 of the 12 covers') && !said.includes("bifold's"),
      'a cover of an older size is not said to be either format\'s', said);

    // A first cover, still being drawn, dropped by a switch to a format short of covers.
    await loadBooklist(page, listOf(base, covers, 'trifold', stars));
    await hold(page);
    await click(page, 'generate-cover-button');
    await held(page);
    await pick(page, 'bifold');
    await settle(page, 300);
    said = await notice(page);
    await release(page);
    c = await readFrontCover(page);
    check(!c.hasImage && said.endsWith('No new front cover was made: the bifold has 10 of the 12 covers a new one needs. Star or add more covers, then press Create Cover.'),
      'a first cover dropped by the switch: the box stays empty and the notice says why', `${said} ${brief(c)}`);
  }, { notes: true });

  // 7. Export during a redraw.
  section(async ({ page, base, covers }) => {
    await loadBooklist(page, listOf(base, covers, 'bifold', FIRST12));
    await createCover(page, CLASSIC);
    await capturePdf(page, { shrink: 16 }); // loads the PDF libraries, so the press below starts at once
    await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
    await settle(page, 1200);
    await hold(page);
    await pick(page, 'trifold');
    await held(page);
    const at = {};
    let released = false;
    const done = capturePdf(page, { shrink: 16, beforeCapture: async id => {
      const c = await readFrontCover(page);
      at[id] = { released, format: await format(page), cover: isCover(c, 'trifold'), src: c.src,
        drawing: await page.evaluate(() => document.getElementById('generate-cover-button').disabled) };
      if (id === 'print-page-1') {
        // A switch that gets past the disabled radios must do nothing either.
        await page.evaluate(() => {
          const r = document.querySelector('input[name="booklist-format"][value="bifold"]');
          r.dispatchEvent(new window.Event('change'));
          r.checked = true; r.dispatchEvent(new window.Event('change'));
          document.querySelector('input[name="booklist-format"][value="trifold"]').checked = true;
        });
        await page.waitForTimeout(600);
      }
    } });
    await page.waitForTimeout(2000);
    const waiting = await page.evaluate(() => ({
      exporting: document.getElementById('export-pdf-button').disabled,
      printMode: document.getElementById('preview-area').classList.contains('print-mode'),
      locked: Array.from(document.querySelectorAll('input[name="booklist-format"]')).every(r => r.disabled),
    }));
    check(waiting.exporting && waiting.locked && !waiting.printMode && !at['print-page-1'],
      'a PDF asked for during the redraw waits for it, the switch locked', J({ waiting, captured: Object.keys(at) }));
    released = true;
    await page.evaluate(() => { window.__holdCovers = false; });
    await done;
    const [p1, p2] = ['print-page-1', 'print-page-2'].map(id => at[id]);
    check([p1, p2].every(p => p.released && p.cover && !p.drawing && p.format === 'trifold') && p1.src === p2.src,
      'both pages are captured with the tri-fold\'s finished cover and nothing being drawn', J([p1, p2].map(p => ({ ...p, src: p.src.length }))));
    await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
    await settle(page, 1200);
    const c = await readFrontCover(page);
    check(await format(page) === 'trifold' && c.src === p1.src, 'afterwards the same cover is still there', brief(c));
    const said = await notice(page);
    check(said.startsWith('PDF download started.') && !said.includes('front cover'), 'and the finishing message has nothing to say about it', said);
  });

  const exportIdle = page => page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);

  // 7b. The same with a setting changed during the redraw, which starts it over.
  for (const [what, when, wait] of TIMINGS) {
    section(async ({ page, base, covers }) => {
      await loadBifoldCover(page, base, covers);
      await switchThenChange(page, what, when, wait);
      const seen = [];
      let released = false;
      const done = capturePdf(page, { shrink: 16, beforeCapture: async () => {
        const c = await readFrontCover(page);
        seen.push({ released, cover: isCover(c, 'trifold'), src: c.src,
          drawing: await page.evaluate(() => document.getElementById('generate-cover-button').disabled) });
      } });
      await page.waitForTimeout(2500);
      const early = seen.length;
      released = true;
      await page.evaluate(() => { window.__holdCovers = false; });
      await done;
      await exportIdle(page);
      check(early === 0 && seen.length === 2 && seen.every(s => s.released && s.cover && !s.drawing) && seen[0].src === seen[1].src,
        `switch, ${what} changed ${when}: the PDF waits for the newer one, on both pages`, J({ early, seen: seen.map(s => ({ ...s, src: s.src.length })) }));
    });
  }

  // 7c. A queued redraw that throws as it starts, while the export waits.
  section(async ({ page, base, covers }) => {
    await loadBifoldCover(page, base, covers);
    await capturePdf(page, { shrink: 16 }); // loads the PDF libraries
    await exportIdle(page);
    await hold(page);
    await pick(page, 'trifold');
    await held(page);
    await page.evaluate(() => {
      const real = document.createElement;
      const t = document.getElementById('cover-title-input');
      t.value += ' y'; t.dispatchEvent(new window.Event('input', { bubbles: true }));
      // The next canvas asked for is the queued redraw's.
      document.createElement = function(tag, ...rest) {
        if (String(tag).toLowerCase() !== 'canvas') return real.call(document, tag, ...rest);
        document.createElement = real;
        window.__threw = true;
        throw new Error('no canvas (made by the check)');
      };
      document.getElementById('export-pdf-button').click();
    });
    const download = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.__holdCovers = false; }); // the switch's own redraw, which this one replaced
    const file = await download;
    await exportIdle(page).catch(() => {});
    await settle(page, 600);
    const after = await page.evaluate(() => ({
      threw: !!window.__threw,
      exporting: document.getElementById('export-pdf-button').disabled,
      locked: Array.from(document.querySelectorAll('input[name="booklist-format"]')).some(r => r.disabled),
    }));
    check(after.threw && !!file && !after.exporting && !after.locked, 'a redraw that throws while the export waits: the PDF still comes and the page is unlocked', J({ ...after, file: !!file }));
    const said = await notice(page);
    check(said.startsWith('PDF download started.') && said.includes(' The front cover could not be redrawn for the tri-fold, so check it before you print.'),
      'and its message says the cover is still the bifold\'s', said);
    const c = await readFrontCover(page);
    check(isCover(c, 'bifold'), 'and the page still shows the cover that was printed', brief(c));
  });

  // 8. States holding a cover in the other shape.
  let mixed = null;
  const saveMixed = section(async ({ page, base, covers }) => {
    await loadBooklist(page, listOf(base, covers, 'bifold', FIRST12));
    await createCover(page, CLASSIC);
    const bi = await saveBooklist(page);
    mixed = JSON.parse(J(bi));
    mixed.ui.format = 'trifold'; // as a tri-fold list saved before its covers had their own shape
    await loadBooklist(page, mixed);
    await waitForCoverSize(page, 1913, 4800).catch(() => {});
    let c = await readFrontCover(page);
    check(isCover(c, 'trifold'), 'loading a tri-fold list with a bifold-shaped cover of the app\'s own redraws it', brief(c));

    const upload = JSON.parse(J(mixed));
    upload.images.frontCoverIsAutoGenerated = false;
    await loadBooklist(page, upload);
    await settle(page, 1500);
    c = await readFrontCover(page);
    check(c.src === upload.images.frontCover && !c.generated, 'the same image as an upload is left alone', brief(c));

    const old = JSON.parse(J(bi));
    old.images.frontCover = await drawUpload(page, 1500, 2400, '#235');
    await loadBooklist(page, old);
    await settle(page, 1500);
    c = await readFrontCover(page);
    check(c.src === old.images.frontCover && c.generated, 'an old generated cover of some other size is left alone', brief(c));

    // A draft caught between the switch and the redraw.
    await loadBooklist(page, bi);
    await settle(page, 1200);
    await hold(page);
    await pick(page, 'trifold');
    await held(page);
    await reloadDraft(page, { format: 'trifold' });
    await waitForCoverSize(page, 1913, 4800).catch(() => {});
    c = await readFrontCover(page);
    check(await format(page) === 'trifold' && isCover(c, 'trifold'), 'a page closed during the redraw finishes it when the draft reopens', `${await format(page)} ${brief(c)}`);
  });
  section(async ({ page }) => {
    await loadBooklist(page, mixed);
    await settle(page, 1500);
    const c = await readFrontCover(page);
    const saved = await saveBooklist(page);
    check(await format(page) === 'bifold' && c.src === mixed.images.frontCover && saved.images.frontCover === mixed.images.frontCover && saved.ui.format === 'trifold',
      'without ?trifold=1 the same file opens and saves with its cover untouched', `${await format(page)} ${brief(c)}`);
    check(near(c.box.w, 480) && near(c.box.h, 768), 'without ?trifold=1 the box is 480 x 768', J(c.box));
  }, { path: '/index.html', after: saveMixed });

  // 9. Looks previews (CONFIG.LOOKS_ENABLED is off; turned on for this page only).
  section(async ({ page }) => {
    const thumb = async () => {
      await click(page, 'browse-looks-button');
      await page.waitForFunction(() => document.querySelector('#looks-grid canvas'), null, { timeout: 30000 });
      const size = await page.evaluate(() => { const c = document.querySelector('#looks-grid canvas'); return [c.width, c.height]; });
      await page.keyboard.press('Escape');
      await page.evaluate(() => { document.getElementById('looks-modal').style.display = 'none'; });
      return size;
    };
    const bi = await thumb();
    await pick(page, 'trifold');
    await settle(page, 300);
    const tri = await thumb();
    check(J(bi) === J([180, 288]) && J(tri) === J([180, 452]), 'Looks previews are drawn 5:8 in the bifold and 1913:4800 in the tri-fold', J([bi, tri]));
  }, {
    setup: context => context.route(/\/assets\/js\/config\.js/, async route => {
      const res = await route.fetch();
      await route.fulfill({ response: res, body: (await res.text()).replace('LOOKS_ENABLED: false', 'LOOKS_ENABLED: true') });
    }),
  });

  // 10. A collage the tour started, its covers still loading when it ends.
  section(async ({ page, base, covers }) => {
    const upload = await drawUpload(page, 3000, 4800, '#1f3a8f');
    // The tour's own collage, held; then out of the tour and a switch.
    const throughTheTour = async list => {
      await loadBooklist(page, list);
      await settle(page, 1200);
      await page.evaluate(() => BooklistApp.enterTourMode());
      await hold(page);
      await page.evaluate(state => {
        BooklistApp.applyState(state, { silent: true });
        BooklistApp.generateCoverCollage();
      }, listOf(base, covers, 'bifold', FIRST12));
      await held(page);
      await page.evaluate(() => BooklistApp.exitTourMode());
      await settle(page, 300);
      await pick(page, 'trifold');
      await settle(page, 300);
      const said = await notice(page);
      await release(page);
      await settle(page, 1500);
      return { c: await readFrontCover(page), said, format: await format(page) };
    };
    const mine = listOf(base, covers, 'bifold', FIRST12);
    mine.images.frontCover = upload;
    mine.images.frontCoverIsAutoGenerated = false;
    let r = await throughTheTour(mine);
    check(r.format === 'trifold' && r.c.src === upload && !r.c.generated, 'a switch just after the tour, its collage unfinished: an uploaded cover stays', `${r.format} ${brief(r.c)}`);
    r = await throughTheTour(listOf(base, covers, 'bifold', FIRST12));
    check(r.format === 'trifold' && !r.c.hasImage, 'the same with an empty box: no cover appears', `${r.format} ${brief(r.c)}`);
    r = await throughTheTour(listOf(base, covers, 'bifold', FIRST12.slice(1)));
    check(!r.c.hasImage && !r.said.includes('front cover'), 'the same short of covers: no notice about a cover nobody asked for', `${r.said} ${brief(r.c)}`);
    // A list with its own cover to redraw after the tour is not left
    // waiting on the tour's collage.
    const other = listOf(base, covers, 'bifold', FIRST12);
    await loadBooklist(page, other);
    await createCover(page, CLASSIC);
    await settle(page, 1200);
    await hold(page);
    await pick(page, 'trifold');
    await held(page);
    await page.evaluate(() => BooklistApp.enterTourMode());
    await hold(page);
    await page.evaluate(state => {
      BooklistApp.applyState(state, { silent: true });
      BooklistApp.generateCoverCollage();
    }, other);
    await held(page);
    await page.evaluate(() => BooklistApp.exitTourMode());
    await page.waitForFunction(() => window.__heldCovers > 1, null, { timeout: 15000 }).catch(() => {});
    await release(page);
    await waitForCoverSize(page, 1913, 4800).catch(() => {});
    const c = await readFrontCover(page);
    check(await format(page) === 'trifold' && isCover(c, 'trifold'), 'a cover the tour interrupted is redrawn after it, whatever the tour was drawing', `${await format(page)} ${brief(c)}`);
  }, { notes: true });

  // 11. A device that gives no canvas for the cover.
  section(async ({ page, base, covers }) => {
    const noCanvas = on => page.evaluate(on => {
      const proto = window.HTMLCanvasElement.prototype;
      window.__realGetContext = window.__realGetContext || proto.getContext;
      proto.getContext = on ? function(...args) { return this.height === 4800 ? null : window.__realGetContext.apply(this, args); } : window.__realGetContext;
    }, on);
    const button = () => page.evaluate(() => { const b = document.getElementById('generate-cover-button'); return { text: b.textContent.trim(), disabled: b.disabled }; });
    const label = await button();
    await loadBifoldCover(page, base, covers);
    const own = (await readFrontCover(page)).src;
    for (const [what, act] of [['Create Cover', () => click(page, 'generate-cover-button')], ['a switch', () => pick(page, 'trifold')]]) {
      await noCanvas(true);
      await act();
      await settle(page, 600);
      const said = await notice(page);
      const c = await readFrontCover(page);
      check(J(await button()) === J(label) && said === 'Could not create cover. Please try again.' && c.src === own,
        `no canvas for the cover, ${what}: it says so, the button works again and the old cover stays`, J([await button(), said, brief(c)]));
      await noCanvas(false);
    }
    await click(page, 'generate-cover-button');
    await waitForCoverSize(page, 1913, 4800).catch(() => {});
    const c = await readFrontCover(page);
    check(isCover(c, 'trifold'), 'and pressing it again draws the cover', brief(c));
  }, { notes: true });

  for (const { done, out } of sections) {
    await done;
    if (out.length) console.log(out.join('\n'));
  }
} finally {
  await browser.close();
  server.close();
}

console.log(failures ? `6.1: ${failures} FAILED` : '6.1: all checks pass');
process.exit(failures ? 1 : 0);
