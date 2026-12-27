#!/usr/bin/env node
/**
 * The tri-fold type study (docs/trifold/PLAN.md, chunk 9.1): which faces and
 * sizes suit a 201 px text column, and how long a description each allows.
 *
 *   node tools/trifold-check/type-study.mjs              writes out/review/9.1/
 *   node tools/trifold-check/type-study.mjs --out=<dir>  writes there instead
 *   node tools/trifold-check/type-study.mjs --numbers    results-numbers.md only, no sheets
 *   node tools/trifold-check/type-study.mjs --sheet=3C   sheet 3C (or 3B) alone, into out/review/CP-F.1/
 *
 * The script writes results-numbers.md. The page for the owner, results.md, is
 * written by hand from it: after a re-run, check its figures and recommendation.
 *
 * Four candidates (SHEETS) go to paper: the same 18 titles, QR code and logo,
 * exported by the real Generate PDF, each candidate's descriptions as long as
 * it allows. OTHERS are measured only, so the choice can be read off a curve.
 *
 * Three lengths, all at FLOOR px between a panel's four titles (PLAN 9.1):
 *   allows        in 95 of 100 random panels drawn from POOL, 60 invented
 *                 titles with the app's own "By Name - CALL" lines
 *   sampleAllows  in every panel of SAMPLE_TITLES, the list A18 was measured with
 *   sheetLength   what a printed sheet is set to: the least of those two and
 *                 the drafter's own ceiling (MAX_DRAFT)
 *
 * Georgia and Calibri are not on this machine. Georgia is drawn with Gelasio
 * under Georgia's name (useGeorgiaWidths) and Calibri with Carlito, the fonts
 * made to their exact letter widths, so every line breaks where it will on a
 * computer that has the real ones. Nothing in the app changes.
 *
 * chunks/9.1.mjs imports measureCandidates and buildSheets and checks them.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  LONG_DESCRIPTION, SAMPLE_TITLES, TOOL_DIR, appByline, contactSheet, createCover, fitState, launchBrowser, loadBooklist,
  measureTitleBlocks, openApp, panelFit, plainByline, saveBooklist, serveRepo, setFieldValue, settle, shapedCovers,
} from './lib.mjs';
import { LIST1_ASPECTS, QR_TEXT, QR_URL, drawCovers, exportItem, generateQr, uploadLogo } from './print-kit.mjs';
import { DESCRIPTIONS, MORE_TITLES, REAL_TITLES, fitDescription } from './type-study-text.mjs';

export const STUDY_DIR = join(TOOL_DIR, 'out', 'review', '9.1');
/** Px between two titles below which a panel reads as crowded (PLAN 4.2). */
export const FLOOR = 10;
/** The longest description the drafter writes (CLAUDE.md, "Description drafter"). */
export const MAX_DRAFT = 295;
export const SHEET_TITLES = 18;
const VIEW = { width: 1600, height: 2000 };
const LENGTHS = Array.from({ length: 39 }, (_, i) => 180 + i * 5);
const TEXTS_PER_LENGTH = 3;
const RANDOM_PANELS = 4000;
const RANDOM_LISTS = 4000;
/** Lengths at which whole lists are counted (listsThatFit). */
const LIST_LENGTHS = [250, 265, 280, 295];
const SURE = 0.95;

const GEORGIA = "'Georgia', serif", CALIBRI = "'Calibri', sans-serif", OSWALD = "'Oswald', sans-serif", SOURCE = "'Source Sans 3', sans-serif";
const face = (font, sizePt, bold = false) => ({ font, sizePt, bold });

/** The printed candidates. "Today's" is the bifold's type, and the tri-fold's until chunk 9.3. */
export const SHEETS = [
  { id: 1, name: "Today's type", title: face(GEORGIA, 13), author: face(CALIBRI, 12, true), desc: face(CALIBRI, 11) },
  { id: 2, name: 'Narrow author line', title: face(GEORGIA, 13), author: face(OSWALD, 10), desc: face(CALIBRI, 11) },
  { id: 3, name: 'Narrow titles too', title: face(OSWALD, 13), author: face(OSWALD, 11), desc: face(SOURCE, 11) },
  { id: 4, name: 'Larger descriptions', title: face(OSWALD, 13), author: face(OSWALD, 10), desc: face(SOURCE, 12) },
];

/**
 * Sheet 3 again with other titles: 12 pt (3B), 12 pt bold (3C, O23), and 11 pt
 * bold over a 10 pt author line (3D), which the owner chose after printing 3C
 * and the tri-fold starts with (O27). Printed one at a time
 * (--sheet=), so the first four stay as the owner has them, and at sheet 3's
 * own description length, so only the titles (and 3D's author line) differ.
 */
export const SHEET_3B = { id: '3B', name: 'Titles 12 pt', title: face(OSWALD, 12), author: face(OSWALD, 11), desc: face(SOURCE, 11), printAt: 290 };
export const SHEET_3C = { ...SHEET_3B, id: '3C', name: 'Titles 12 pt bold', title: face(OSWALD, 12, true) };
export const SHEET_3D = { ...SHEET_3B, id: '3D', name: 'Titles 11 pt bold, authors 10', title: face(OSWALD, 11, true), author: face(OSWALD, 10) };
const AGAIN = [SHEET_3B, SHEET_3C, SHEET_3D];
export const AGAIN_DIR = join(TOOL_DIR, 'out', 'review', 'CP-F.1');

/** Measured beside them, not printed. The first is sheet 1 where Calibri is missing and the browser falls back to Arial. */
const ARIAL = "'Liberation Sans', sans-serif";
const NO_CALIBRI = { name: "Today's type on a computer without Calibri (Arial steps in)", title: face(GEORGIA, 13), author: face(ARIAL, 12, true), desc: face(ARIAL, 11) };
const GARAMOND = "'EB Garamond', serif";
/** Sheet 2 with another description face, at the whole point size whose small letters come nearest Calibri 11's 5.3 pt. */
const descriptionsIn = (family, generic, sizePt) => ({ name: `Descriptions in ${family}`, title: face(GEORGIA, 13), author: face(OSWALD, 10), desc: face(`'${family}', ${generic}`, sizePt) });
export const OTHERS = [
  NO_CALIBRI,
  { name: 'Same faces, author not bold', title: face(GEORGIA, 13), author: face(CALIBRI, 12), desc: face(CALIBRI, 11) },
  { name: 'Same faces, author 11', title: face(GEORGIA, 13), author: face(CALIBRI, 11, true), desc: face(CALIBRI, 11) },
  { name: 'Same faces, author 10', title: face(GEORGIA, 13), author: face(CALIBRI, 10, true), desc: face(CALIBRI, 11) },
  { name: 'Same faces, description 10', title: face(GEORGIA, 13), author: face(CALIBRI, 12, true), desc: face(CALIBRI, 10) },
  { name: 'Sheet 2 on a computer without Calibri (Arial steps in)', title: face(GEORGIA, 13), author: face(OSWALD, 10), desc: face(ARIAL, 11) },
  // The narrower face at today's size first, then smaller (PLAN 9.1).
  { name: 'Sheet 2 with author 12 bold', title: face(GEORGIA, 13), author: face(OSWALD, 12, true), desc: face(CALIBRI, 11) },
  { name: 'Sheet 2 with author 12', title: face(GEORGIA, 13), author: face(OSWALD, 12), desc: face(CALIBRI, 11) },
  { name: 'Sheet 2 with author 11', title: face(GEORGIA, 13), author: face(OSWALD, 11), desc: face(CALIBRI, 11) },
  { name: 'Sheet 3 with author 12 bold', title: face(OSWALD, 13), author: face(OSWALD, 12, true), desc: face(SOURCE, 11) },
  { name: 'Sheet 3 with author 12', title: face(OSWALD, 13), author: face(OSWALD, 12), desc: face(SOURCE, 11) },
  { name: 'Sheet 3 with author 11 bold', title: face(OSWALD, 13), author: face(OSWALD, 11, true), desc: face(SOURCE, 11) },
  { name: 'Sheet 3 with author 10', title: face(OSWALD, 13), author: face(OSWALD, 10), desc: face(SOURCE, 11) },
  { name: 'Sheet 3 with Calibri descriptions', title: face(OSWALD, 13), author: face(OSWALD, 11), desc: face(CALIBRI, 11) },
  { name: 'Sheet 3 with bold titles', title: face(OSWALD, 13, true), author: face(OSWALD, 11), desc: face(SOURCE, 11) },
  { name: 'Sheet 3 with Source Sans 3 authors, 11', title: face(OSWALD, 13), author: face(SOURCE, 11), desc: face(SOURCE, 11) },
  { name: 'Sheet 3 with Garamond titles, 14 bold', title: face(GARAMOND, 14, true), author: face(OSWALD, 11), desc: face(SOURCE, 11) },
  { name: 'Sheet 3B with author 10', title: face(OSWALD, 12), author: face(OSWALD, 10), desc: face(SOURCE, 11) },
  { name: 'Sheet 3B with Source Sans 3 authors, 11', title: face(OSWALD, 12), author: face(SOURCE, 11), desc: face(SOURCE, 11) },
  { name: 'Sheet 4 with author 11', title: face(OSWALD, 13), author: face(OSWALD, 11), desc: face(SOURCE, 12) },
  { name: 'EB Garamond throughout, 14 / 12 / 12', title: face(GARAMOND, 14, true), author: face(GARAMOND, 12), desc: face(GARAMOND, 12) },
  { name: 'Sheet 2 with description 12', title: face(GEORGIA, 13), author: face(OSWALD, 10), desc: face(CALIBRI, 12) },
  descriptionsIn('Source Sans 3', 'sans-serif', 11),
  descriptionsIn('Roboto', 'sans-serif', 10),
  descriptionsIn('Lato', 'sans-serif', 10),
  descriptionsIn('Times New Roman', 'serif', 11),
  descriptionsIn('Crimson Text', 'serif', 12),
  descriptionsIn('EB Garamond', 'serif', 13),
  descriptionsIn('Cormorant Garamond', 'serif', 14),
];
/** One of OTHERS by name. */
export const otherNamed = name => OTHERS.find(c => c.name === name);

/** "'Oswald', sans-serif" -> "Oswald". */
export const familyOf = font => font.split(',')[0].replace(/['"]/g, '').trim();
const faceText = f => `${familyOf(f.font)} ${f.sizePt}${f.bold ? ' bold' : ''}`;

/** The 60 titles the numbers are drawn from: [title, "By Name - CALL", "By Name"]. */
const POOL = [
  ...SAMPLE_TITLES.map(([t], i) => [t, appByline(i), plainByline(i)]),
  ...MORE_TITLES.map(([t, a, call]) => [t, `By ${a} - ${call}`, `By ${a}`]),
];
export const POOL_SIZE = POOL.length;
export const REAL_SIZE = REAL_TITLES.length;
/** What is put through the blocks: POOL, then the real titles (reported on their own, not part of "allows"). */
const MEASURED = [...POOL, ...REAL_TITLES.map(([t, a, call]) => [t, `By ${a} - ${call}`, `By ${a}`])];

/* ------------------------------------------------------------------------ */
/* Fonts                                                                    */
/* ------------------------------------------------------------------------ */

/**
 * Give this page a face called Georgia: Gelasio, Google's font drawn to
 * Georgia's exact letter widths. Without it Chromium here falls back to
 * Liberation Serif, a Times: 9% narrower, so titles wrap less than they will
 * for people.
 */
async function useGeorgiaWidths(page) {
  const faces = await page.evaluate(async () => {
    const css = await (await window.fetch('https://fonts.googleapis.com/css2?family=Gelasio:ital,wght@0,400;0,700&display=swap')).text();
    const tag = document.createElement('style');
    tag.textContent = css.replaceAll("'Gelasio'", "'Georgia'");
    document.head.append(tag);
    return Promise.all(['400', '700'].map(async w => (await document.fonts.load(`${w} 20px 'Georgia'`, 'A')).length));
  });
  if (faces.some(n => !n)) throw new Error('Gelasio did not load from Google Fonts, so Georgia cannot be measured here');
}

/** Load the faces a candidate uses; a web font that will not load is an error, not a silent fallback. */
async function loadFaces(page, c) {
  const missing = await page.evaluate(async faces => {
    const link = document.getElementById('google-fonts-css');
    for (let i = 0; i < 100 && link.media === 'print'; i++) await new Promise(r => window.setTimeout(r, 100));
    const bad = [];
    for (const { font, bold } of faces) {
      const family = font.split(',')[0].replace(/['"]/g, '').trim();
      const isWeb = Array.from(document.fonts).some(f => f.family.replace(/['"]/g, '') === family);
      const got = await document.fonts.load(`${bold ? 700 : 400} 20px '${family}'`, 'Aé’');
      if (isWeb ? !got.length : !['Calibri', 'Liberation Sans', 'Times New Roman'].includes(family)) bad.push(family);
    }
    return bad;
  }, [c.title, c.author, c.desc]);
  if (missing.length) throw new Error(`not loaded: ${missing.join(', ')}`);
}

/* ------------------------------------------------------------------------ */
/* Measuring                                                                */
/* ------------------------------------------------------------------------ */

/** Description number `k` cut to at most `length` characters at a word (measuring only; the sheets use whole blurbs). */
const FULL = DESCRIPTIONS.map(d => fitDescription(d, Infinity));
function proseOf(k, length) {
  let s = '';
  for (let i = 0; s.length < length + 40; i++) s += `${s ? ' ' : ''}${FULL[(k + i) % FULL.length]}`;
  s = s.slice(0, length);
  return `${s.slice(0, s.lastIndexOf(' ')).replace(/[,;:. ]+$/, '')}.`;
}

/** The app's page with a full tri-fold in it, at zoom 1. */
async function openStudyPage(browser, origin) {
  const { page, context, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1', viewport: VIEW });
  const base = await saveBooklist(page);
  await loadBooklist(page, fitState(base, await shapedCovers(page), { description: () => 'x', byline: appByline, wrap: true }));
  await page.evaluate(() => BooklistApp.resetZoom());
  await useGeorgiaWidths(page);
  return { page, context, errors };
}

/**
 * One candidate's numbers, from the app's own title blocks: every title of
 * MEASURED is put through a 306 px panel (inside left) and a 300 px one (inside
 * right) at every length in LENGTHS, and the heights are then added up four
 * at a time.
 */
async function measureCandidate(page, c) {
  await loadFaces(page, c);
  const texts = LENGTHS.map(L => Array.from({ length: TEXTS_PER_LENGTH }, (_, v) => MEASURED.map((_, i) => proseOf((i * 7 + v * 5) % FULL.length, L))));
  // One more row, not a length: A18's worst real case, its 293 characters of long words on every title.
  texts.push([MEASURED.map(() => LONG_DESCRIPTION)]);
  const raw = await page.evaluate(({ c, today, titles, texts, prose }) => {
    const area = document.getElementById('preview-area');
    for (const key of ['title', 'author', 'desc']) {
      area.style.setProperty(`--${key}-font`, c[key].font);
      area.style.setProperty(`--${key}-font-size`, `${c[key].sizePt}pt`);
      area.style.setProperty(`--${key}-font-weight`, c[key].bold ? 'bold' : 'normal');
      area.style.setProperty(`--${key}-font-style`, 'normal');
    }
    const panels = ['inside-left-panel', 'inside-right-panel'].map(id => document.getElementById(id));
    panels.forEach(p => p.classList.add('fit-measuring'));
    const blocks = panels.map(p => Array.from(p.querySelectorAll('.list-item')).map(el => ({
      el, title: el.querySelector('.title-field'), author: el.querySelector('.author-field'), desc: el.querySelector('.description-field'),
    })));
    const lines = f => Math.round(f.getBoundingClientRect().height / parseFloat(window.getComputedStyle(f).lineHeight));
    const need = b => { const r = b.el.getBoundingClientRect(); return Math.max(r.bottom, b.desc.getBoundingClientRect().bottom) - r.top; };
    const each = fn => { for (let q = 0; q < 4; q++) blocks.forEach((bs, w) => fn(bs[q], q, w)); };
    const out = { title: [], byline: [], plain: [], heights: texts.map(vs => vs.map(() => [])) };
    for (let g = 0; g < titles.length; g += 4) {
      each((b, q) => { b.title.textContent = titles[g + q][0]; b.author.textContent = titles[g + q][2]; });
      each((b, q, w) => { if (!w) out.plain[g + q] = lines(b.author); });
      each((b, q) => { b.author.textContent = titles[g + q][1]; });
      each((b, q, w) => { if (!w) { out.byline[g + q] = lines(b.author); out.title[g + q] = lines(b.title); } });
      texts.forEach((vs, l) => vs.forEach((t, v) => {
        each((b, q) => { b.desc.textContent = t[g + q]; });
        each((b, q, w) => { (out.heights[l][v][g + q] ||= [])[w] = need(b); });
      }));
    }
    // Characters a full line holds, beside the cover box and under it.
    const column = window.document.createElement('div');
    const cs = window.getComputedStyle(blocks[0][0].desc);
    column.style.cssText = `position:absolute;visibility:hidden;font:${cs.font};word-break:break-word`;
    column.textContent = prose;
    area.append(column);
    const perLine = width => {
      column.style.width = `${width}px`;
      return prose.length / (column.getBoundingClientRect().height / parseFloat(cs.lineHeight));
    };
    const full = blocks[0][0].el.getBoundingClientRect().width;
    const beside = blocks[0][0].title.getBoundingClientRect().width;
    out.charsPerLine = { beside: perLine(beside), under: perLine(full) };
    out.columns = { beside, under: full };
    column.remove();
    // How big each face looks: heights of x and H, in points at its size.
    const x = document.createElement('canvas').getContext('2d');
    out.looks = Object.fromEntries(['title', 'author', 'desc'].map(key => {
      x.font = `${c[key].bold ? 700 : 400} 1000px ${c[key].font}`;
      const h = ch => x.measureText(ch).actualBoundingBoxAscent / 1000 * c[key].sizePt;
      return [key, { x: h('x'), cap: h('H') }];
    }));
    // The same author lines set on one line: how wide against today's author type.
    const across = f => { x.font = `${f.bold ? 700 : 400} ${f.sizePt * 10}px ${f.font}`; return titles.reduce((sum, t) => sum + x.measureText(t[1]).width, 0); };
    out.authorWidth = across(c.author) / across(today);
    const p = window.getComputedStyle(panels[0]);
    out.panelHeight = panels[0].clientHeight - parseFloat(p.paddingTop) - parseFloat(p.paddingBottom);
    panels.forEach(q => q.classList.remove('fit-measuring'));
    return out;
  }, { c, today: SHEETS[0].author, titles: MEASURED, texts, prose: FULL.join(' ') });

  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const randomPanels = (from, size) => Array.from({ length: RANDOM_PANELS }, () => {
    const four = new Set();
    while (four.size < 4) four.add(from + Math.floor(random() * size));
    return { four: [...four], v: Math.floor(random() * TEXTS_PER_LENGTH), w: random() < 0.5 ? 0 : 1 };
  });
  const gapOf = (l, { four, v, w }) => (raw.panelHeight - four.reduce((sum, i) => sum + raw.heights[l][v][i][w], 0)) / 3;
  const sortedGaps = panels => LENGTHS.map((_, l) => panels.map(p => gapOf(l, p)).sort((a, b) => a - b));
  const gapsAt = sortedGaps(randomPanels(0, POOL_SIZE)), realGapsAt = sortedGaps(randomPanels(POOL_SIZE, REAL_SIZE));
  /** The longest length that passes with every shorter one passing too. */
  const longest = pass => { const bad = LENGTHS.findIndex((_, l) => !pass(l)); return bad < 0 ? LENGTHS.at(-1) : (LENGTHS[bad - 1] ?? 0); };
  const allowed = gaps => longest(l => gaps[l].filter(g => g >= FLOOR).length >= SURE * RANDOM_PANELS);
  const allows = allowed(gapsAt);
  // SAMPLE_TITLES as A18 lays them out: inside left, middle, inside right, flap, back (four each).
  const sample = [0, 0, 1, 1, 0].map((w, p) => ({ four: [0, 1, 2, 3].map(q => p * 4 + q), w }));
  const sampleAllows = longest(l => sample.every(p => Array.from({ length: TEXTS_PER_LENGTH }, (_, v) => gapOf(l, { ...p, v })).every(g => g >= FLOOR)));
  const a18 = Math.min(...sample.map(p => gapOf(LENGTHS.length, { ...p, v: 0 })));
  /** The gap that 5% of random panels fall below, and the median, with every description at the drafter's ceiling. */
  const atMax = gaps => { const g = gaps[LENGTHS.indexOf(MAX_DRAFT)]; return { tight: g[RANDOM_PANELS * 0.05], typical: g[RANDOM_PANELS * 0.5] }; };
  /**
   * Share of whole lists that fit: SHEET_TITLES titles drawn from a pool in a
   * random order fill the inside pages and the flap, four each; the two on
   * the back, beside the QR code, are not counted. A list fits when all four panels keep `floor` px.
   */
  const listsThatFit = (from, size, L, floor) => {
    let fit = 0;
    for (let n = 0; n < RANDOM_LISTS; n++) {
      const order = new Set();
      while (order.size < SHEET_TITLES) order.add(from + Math.floor(random() * size));
      const ids = [...order], v = Math.floor(random() * TEXTS_PER_LENGTH);
      if ([0, 0, 1, 1].every((w, p) => gapOf(LENGTHS.indexOf(L), { four: ids.slice(p * 4, p * 4 + 4), v, w }) >= floor)) fit++;
    }
    return fit / RANDOM_LISTS;
  };
  const listShares = (from, size) => Object.fromEntries(LIST_LENGTHS.map(L => [L, { roomy: listsThatFit(from, size, L, FLOOR), clear: listsThatFit(from, size, L, 0) }]));
  const oneLine = xs => xs.filter(n => n <= 1).length;
  return {
    ...c, allows, sampleAllows, a18, sheetLength: c.printAt ?? Math.min(allows, sampleAllows, MAX_DRAFT),
    gapAtMax: atMax(gapsAt),
    bylines: oneLine(raw.byline.slice(0, POOL_SIZE)), plainBylines: oneLine(raw.plain.slice(0, POOL_SIZE)), titles: oneLine(raw.title.slice(0, POOL_SIZE)),
    real: { allows: allowed(realGapsAt), gapAtMax: atMax(realGapsAt), bylines: oneLine(raw.byline.slice(POOL_SIZE)), titles: oneLine(raw.title.slice(POOL_SIZE)) },
    lists: { invented: listShares(0, POOL_SIZE), real: listShares(POOL_SIZE, REAL_SIZE) },
    authorWidth: raw.authorWidth,
    charsPerLine: raw.charsPerLine, columns: raw.columns, looks: raw.looks, panelHeight: raw.panelHeight,
  };
}

/** Measure `candidates`, `atOnce` pages at a time; same order back. */
export async function measureCandidates(browser, origin, candidates, { atOnce = 4 } = {}) {
  const out = [];
  const todo = candidates.map((c, i) => [c, i]);
  await Promise.all(Array.from({ length: Math.min(atOnce, candidates.length) }, async () => {
    const { page, context } = await openStudyPage(browser, origin);
    while (todo.length) { const [c, i] = todo.shift(); out[i] = await measureCandidate(page, c); }
    await context.close();
  }));
  return out;
}

/* ------------------------------------------------------------------------ */
/* The sheets                                                               */
/* ------------------------------------------------------------------------ */

export const sheetFile = c => `sheet-${c.id}-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
const sheetLabel = c => `Sheet ${c.id}${typeof c.id === 'number' ? ` of ${SHEETS.length}` : ''}: ${faceText(c.title)} / ${faceText(c.author)} / ${faceText(c.desc)}, to ${c.sheetLength} characters`;

/**
 * Name the sheet on both sides and tick its folds, in the panels' own 24 px
 * margin and 16 px (1/6 in, what office printers can reach) from the edge.
 * The ticks sit on the folds of both sides, so held to a window they show how
 * far the two sides are off. Only on the study's sheets; the app has neither.
 */
async function markSheet(page, text) {
  await page.evaluate(text => {
    for (const pageEl of document.querySelectorAll('#print-page-1, #print-page-2')) {
      const label = document.createElement('div');
      label.className = 'study-label';
      label.textContent = text;
      label.style.cssText = 'position:absolute;left:24px;bottom:16px;font:8px/9px Arial,sans-serif;color:#555;white-space:nowrap';
      pageEl.append(label);
      const left = pageEl.getBoundingClientRect().left;
      const shown = Array.from(pageEl.querySelectorAll('.panel')).filter(p => p.offsetWidth).map(p => p.getBoundingClientRect().left - left).sort((a, b) => a - b);
      for (const x of shown.slice(1)) {
        for (const edge of ['top', 'bottom']) {
          const tick = document.createElement('div');
          tick.className = 'study-tick';
          tick.style.cssText = `position:absolute;left:${x - 0.5}px;${edge}:16px;width:1px;height:8px;background:#999`;
          pageEl.append(tick);
        }
      }
    }
  }, text);
}

/** Note every distinct font the export's canvas draws text with, and how wide each word came out in it. */
async function watchCanvasFonts(page) {
  await page.evaluate(() => {
    window.__drawnFonts = {};
    const draw = window.CanvasRenderingContext2D.prototype.fillText;
    window.CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      if (text.trim().length > 2) (window.__drawnFonts[this.font] ||= []).push([text, this.measureText(text).width]);
      return draw.call(this, text, ...rest);
    };
  });
}

/**
 * For each font the export drew with (`drawn`): its family, how many words,
 * and their total width as drawn, as that family alone draws them (`own`) and
 * as the fallback would (`fallback`). `files`: the font file behind each
 * field on the page, as the browser reports it.
 */
async function readFontsUsed(page) {
  const drawn = await page.evaluate(() => {
    const x = document.createElement('canvas').getContext('2d');
    return Object.entries(window.__drawnFonts).map(([font, words]) => {
      const [, before, list] = /^(.*?px )(.*)$/.exec(font);
      const [family, ...rest] = list.split(',').map(s => s.trim());
      const as = f => { x.font = before + f; return words.reduce((sum, [w]) => sum + x.measureText(w).width, 0); };
      return { family: family.replace(/["']/g, ''), font, words: words.length, width: words.reduce((sum, [, w]) => sum + w, 0), own: as(family), fallback: as(rest.at(-1) || 'monospace') };
    });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const files = {};
  for (const [key, sel] of [['title', '.title-field'], ['author', '.author-field'], ['desc', '.description-field']]) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `#inside-left-panel ${sel}` });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    // A variable font is named after its lightest weight whatever weight is drawn ("Source Sans 3 ExtraLight").
    files[key] = fonts.sort((a, b) => b.glyphCount - a.glyphCount).map(f => f.familyName.replace(/ (ExtraLight|Light)$/, ''));
  }
  await cdp.detach();
  return { drawn, files };
}

/** Build one candidate's sheet: PDF, .booklist and previews in `outDir`, and what was on the page as it was captured. */
async function buildSheet(browser, origin, c, outDir, log) {
  const { page, context, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1', viewport: VIEW });
  await useGeorgiaWidths(page);
  await loadFaces(page, c);
  const base = await saveBooklist(page);
  const covers = await page.evaluate(drawCovers, { aspects: LIST1_ASPECTS, names: SAMPLE_TITLES.map(([t]) => t.replace(/^(The|A) /, '').split(':')[0]) });
  const state = fitState(base, covers, {
    description: i => fitDescription(DESCRIPTIONS[i], c.sheetLength), byline: appByline, qr: true, logo: true, wrap: true,
  });
  state.books = state.books.map((b, i) => (i < SHEET_TITLES ? { ...b, includeInCollage: true } : { ...base.books[i] }));
  Object.assign(state.ui, { qrCodeUrl: QR_URL, qrCodeText: QR_TEXT });
  for (const key of ['title', 'author', 'desc']) state.styles.trifoldListStyles[key] = c[key];
  await loadBooklist(page, state, `${sheetFile(c)}.booklist`);
  await page.fill('#list-name-input', `Type sheet ${c.id}, ${c.name}`);
  await setFieldValue(page, '#cover-title-input', `Sheet ${c.id}\n${c.name}`);
  await settle(page, 1000); // the header edit's cover rebuild lapses while the box is empty
  await generateQr(page);
  await uploadLogo(page, { width: 1900, height: 900 });
  await createCover(page, { layout: 'classic', shelves: false });
  await markSheet(page, sheetLabel(c));
  await watchCanvasFonts(page);
  let captured;
  const item = await exportItem(page, outDir, sheetFile(c), log, {
    beforeCapture: async id => {
      if (id !== 'print-page-1') return;
      captured = { blocks: await measureTitleBlocks(page), marks: await readMarks(page) };
    },
  });
  const gaps = {};
  for (const b of captured.blocks) (gaps[b.panel] ||= []).push(b);
  const fits = Object.fromEntries(Object.entries(gaps).filter(([, bs]) => bs.length === 4).map(([id, bs]) => [id, panelFit(bs)]));
  const fonts = await readFontsUsed(page);
  await context.close();
  return { ...item, ...c, ...captured, fits, fonts, errors, label: sheetLabel(c) };
}

/** Where the label and the fold ticks sit, in sheet px, and the panels they must keep clear of. */
const readMarks = page => page.evaluate(() => Array.from(document.querySelectorAll('.study-label, .study-tick')).map(el => {
  const pr = el.closest('.page').getBoundingClientRect(), r = el.getBoundingClientRect(), k = 1056 / pr.width;
  const panels = Array.from(el.closest('.page').querySelectorAll('.panel')).filter(p => p.offsetWidth).map(p => (p.getBoundingClientRect().left - pr.left) * k);
  return { kind: el.className, page: el.closest('.page').id, left: (r.left - pr.left) * k, right: (r.right - pr.left) * k,
    top: (r.top - pr.top) * k, bottom: (r.bottom - pr.top) * k, folds: panels.sort((a, b) => a - b).slice(1) };
}));

export async function buildSheets(browser, origin, measured, { outDir = STUDY_DIR, atOnce = 2, log = () => {} } = {}) {
  mkdirSync(outDir, { recursive: true });
  const out = [];
  const todo = measured.map((c, i) => [c, i]);
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (todo.length) { const [c, i] = todo.shift(); out[i] = await buildSheet(browser, origin, c, outDir, log); }
  }));
  return out;
}

/** The inside pages and the inside left panels, side by side. */
async function sideBySide(browser, sheets, outDir) {
  const src = png => `data:image/png;base64,${png.toString('base64')}`;
  const label = s => `${s.id}. ${s.name}: ${faceText(s.title)} / ${faceText(s.author)} / ${faceText(s.desc)}, up to ${s.sheetLength} characters`;
  const insides = sheets.map(s => ({ label: label(s), src: src(s.pages['print-page-2']) }));
  writeFileSync(join(outDir, 'side-by-side-inside.png'), await contactSheet(browser, insides, { perRow: 2, width: 1056, title: 'The inside of each sheet, same titles' }));
  const page = await browser.newPage();
  const crops = await page.evaluate(async srcs => Promise.all(srcs.map(async s => {
    const img = new Image(); img.src = s; await img.decode();
    const c = document.createElement('canvas'); c.width = 700; c.height = img.height; // the 354 px panel at the previews' 2x, less its fold ticks
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  })), insides.map(i => i.src));
  await page.close();
  writeFileSync(join(outDir, 'side-by-side-panel.png'), await contactSheet(browser,
    sheets.map((s, i) => ({ label: `${s.id}. ${s.name}, up to ${s.sheetLength} characters`, src: crops[i] })), { perRow: 4, width: 700, title: 'The inside left panel of each sheet, twice actual size' }));
}

/* ------------------------------------------------------------------------ */
/* results.md                                                               */
/* ------------------------------------------------------------------------ */

const n0 = v => String(Math.round(v)), n1 = v => (Math.round(v * 10) / 10).toFixed(1);
const row = cells => `| ${cells.join(' | ')} |`;
/** A length measured at every LENGTHS step: past either end it is only a bound. */
const length = v => (v >= LENGTHS.at(-1) ? `${v} or more` : v < LENGTHS[0] ? `under ${LENGTHS[0]}` : n0(v));
function numbersTable(cs) {
  const head = ['', 'Title / author / description', 'Description it allows', 'The same in the first sample list', `Author lines on one line, of ${POOL_SIZE}`, `Titles on one line, of ${POOL_SIZE}`, 'Characters per line, beside / under the cover',
    `Gap at ${MAX_DRAFT} characters, tightest 5% / typical`, `Least gap there with ${LONG_DESCRIPTION.length} long characters`, 'Height of a small x: author / description', 'Author line width against today\'s', `${REAL_SIZE} real titles: allows / gap at ${MAX_DRAFT}, tightest 5% / typical / author lines / titles on one line`];
  return [row(head), row(head.map(() => '---')), ...cs.map(c => row([
    c.id ? `**Sheet ${c.id}: ${c.name}**` : c.name,
    [c.title, c.author, c.desc].map(faceText).join(' / '),
    length(c.allows), length(c.sampleAllows), c.bylines, c.titles,
    `${n0(c.charsPerLine.beside)} / ${n0(c.charsPerLine.under)}`, `${n1(c.gapAtMax.tight)} / ${n1(c.gapAtMax.typical)} px`, `${n1(c.a18)} px`,
    `${n1(c.looks.author.x)} / ${n1(c.looks.desc.x)} pt`, `${n0(c.authorWidth * 100)}%`, `${length(c.real.allows)} / ${n1(c.real.gapAtMax.tight)} / ${n1(c.real.gapAtMax.typical)} px / ${c.real.bylines} / ${c.real.titles}`,
  ]))].join('\n');
}

/** How many whole 18-title lists fit, in every full panel. */
function listsTable(cs) {
  const pct = v => `${n0(v * 100)}%`;
  const cell = share => `${pct(share.roomy)} / ${pct(share.clear)}`;
  return [row(['', 'Titles', ...LIST_LENGTHS.map(L => `${L} characters`)]), row(Array(2 + LIST_LENGTHS.length).fill('---')),
    ...cs.flatMap(c => [['ordinary', c.lists.invented], ['real', c.lists.real]].map(([kind, by]) => row([c.id ? `Sheet ${c.id}` : c.name, kind, ...LIST_LENGTHS.map(L => cell(by[L]))])))].join('\n');
}

export function resultsMarkdown(printed, others, sheets) {
  const gaps = s => ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel'].map(id => n1(s.fits[id].minGap)).join(' / ');
  return `# Chunk 9.1: the type study's numbers

Made by \`node tools/trifold-check/type-study.mjs\`. The titles, authors and descriptions are invented, except
where it says real. Gaps are in px, 96 to the inch: ${FLOOR} px is about a tenth of an inch.

- "Description it allows": the longest at which four titles in a panel keep ${FLOOR} px between them in 95 of 100 random
  panels, drawn from ${POOL_SIZE} titles with the tool's own "By Name - CALL" author lines, in steps of 5 characters.
- "The first sample list" is the twenty sample titles the tri-fold was first measured with (SAMPLE_TITLES, decision A18).
  "The same" asks for ${FLOOR} px in every one of its panels. "Least gap" gives all twenty the same ${LONG_DESCRIPTION.length} characters of long
  words, the hardest case measured on it.
- A printed sheet is set to the smallest of those two lengths and ${MAX_DRAFT}. The Magic button writes 230 to ${MAX_DRAFT} characters.
- A negative gap means the panel is short of room and text runs into the next title.

## The four sheets

${numbersTable(printed)}

${sheets ? `As printed (${SHEET_TITLES} titles, QR code and logo; every sheet at its own length, never past ${MAX_DRAFT}):

${[row(['Sheet', 'File', 'Longest description on it', 'Gap between titles, px: inside left / middle / right / flap', 'Panels too full', 'Fonts the PDF was drawn with']), row(Array(6).fill('---')),
    ...sheets.map(s => row([s.id, `${sheetFile(s)}.pdf`, Math.max(...s.facts.descriptions), gaps(s), s.facts.fit.flagged.length,
      ['title', 'author', 'desc'].map(k => s.fonts.files[k][0]).join(' / ')]))].join('\n')}
` : ''}
## Whole lists

Share of ${RANDOM_LISTS} random ${SHEET_TITLES}-title lists in which all four full panels keep ${FLOOR} px between titles / in which no
text runs into the next title. Every description is as long as the column says. "Ordinary" titles are drawn from the
${POOL_SIZE} invented ones, "real" from the ${REAL_SIZE} real ones, so real lists share most of their titles.

${listsTable([...printed, ...others.filter(c => c.id || ['Sheet 3 with author 10', 'Descriptions in Lato', 'Descriptions in Roboto'].includes(c.name))])}

## Also measured, not printed

${numbersTable(others)}
`;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = process.argv.find(a => a.startsWith('--out='));
  const again = process.argv.find(a => a.startsWith('--sheet='));
  const one = again && AGAIN.find(c => c.id === again.slice(8).toUpperCase());
  if (again && !one) throw new Error(`--sheet takes ${AGAIN.map(c => c.id).join(' or ')}`);
  const outDir = arg ? resolve(arg.slice(6)) : one ? AGAIN_DIR : STUDY_DIR;
  mkdirSync(outDir, { recursive: true });
  const { server, origin } = await serveRepo(8902);
  const browser = await launchBrowser();
  try {
    if (one) {
      const measured = await measureCandidates(browser, origin, [one]);
      await buildSheets(browser, origin, measured, { outDir, log: m => console.log(m) });
    } else {
      const all = await measureCandidates(browser, origin, [...SHEETS, ...AGAIN, ...OTHERS]);
      const printed = all.slice(0, SHEETS.length);
      const sheets = process.argv.includes('--numbers') ? null : await buildSheets(browser, origin, printed, { outDir, log: m => console.log(m) });
      if (sheets) await sideBySide(browser, sheets, outDir);
      const md = resultsMarkdown(printed, all.slice(SHEETS.length), sheets);
      writeFileSync(join(outDir, 'results-numbers.md'), md);
      console.log(md);
    }
  } finally {
    await browser.close();
    server.close();
  }
}
