#!/usr/bin/env node
/**
 * The tri-fold print kit (docs/trifold/PLAN.md, chunk 5.1; decisions A21,
 * A22): the PDFs the owner prints, folds and scans at Checkpoint C, and a
 * one-page checklist.
 *
 *   node tools/trifold-check/print-kit.mjs              writes out/print-kit/
 *   node tools/trifold-check/print-kit.mjs --out=<dir>  writes there instead
 *
 * Every PDF is the real Generate PDF button's download, from a list built
 * in the real app (`?trifold=1`):
 *
 *   1  tri-fold, 18 titles, QR code and logo (the everyday list)
 *   2  tri-fold, 20 titles, book / square / wide covers, every description
 *      at the Magic button's ceiling with "By Name - CALL" author lines
 *      (4.2's case (c), the A18 question)
 *   3  list 1 switched to the bifold, for comparison (its first 13 titles,
 *      the bifold logo and a Classic collage cover)
 *
 * Beside each PDF: the list as a .booklist (Load it on a preview and
 * export it in your own browser, with the real fonts) and PNG previews of
 * both pages. checklist.pdf (one Letter page) and checklist.md hold the
 * same text. kit.json records what was measured just before each export.
 *
 * The tri-fold front cover is not built yet (stage 6; today's uploader
 * overhangs the narrow panel, A9), so lists 1 and 2 carry a stand-in cover
 * drawn here, shown in a box sized by a kit-only style to SPEC.md section
 * 7's 306 x 768 px (A22). Titles, covers, descriptions and the library
 * are invented.
 *
 * chunks/5.1.mjs imports buildPrintKit and checks what it returns.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  LONG_DESCRIPTION, SAMPLE_TITLES, TOOL_DIR, appByline, capturePdf, createCover, fitState,
  launchBrowser, loadBooklist, measureBackPanel, measurePageLayout, readFitWarning, readLogo, readTitlePanels,
  saveBooklist, serveRepo, setFieldValue, settle, uploadDataUrl,
} from './lib.mjs';

export const KIT_DIR = join(TOOL_DIR, 'out', 'print-kit');
const VIEW = { width: 1600, height: 2000 };
const LIST1_COUNT = 18;
const LIST_NAME = 'Winter Reads';
const COVER_HEADER = 'Winter Reads\nStaff Picks';
/** Where the kit's QR codes point: a real page, so a scan visibly works. */
export const QR_URL = 'https://booklister.org/';
const QR_TEXT = 'Scan to see every title on this list in the catalog and place a hold.';
const LIBRARY = ['Cedar Hollow', 'Public Library'];

export const FILES = {
  list1: '1-trifold-18-titles-qr-logo',
  list2: '2-trifold-longest-descriptions-mixed-covers',
  list3: '3-bifold-same-list-as-1',
  checklist: 'checklist',
};

/** 18 invented descriptions, 150 to 280 characters, as staff write them. */
const DESCRIPTIONS = [
  'A widowed beekeeper inherits a failing orchard on the Basque coast, along with a feud older than the trees. When the first frost arrives early, she must choose between selling up and trusting the neighbor who set the fire.',
  'A night clerk at a crumbling hotel starts logging the odd requests of guests who check in after midnight. Each note brings him closer to the one room nobody is allowed to book, and to the reason he was hired.',
  'Poems about rain on bus windows, a grandmother’s kitchen radio, and the quiet weather that lives inside a family. Short, plainspoken, and easy to read aloud.',
  'A ferry pilot’s daughter finds a stranger asleep in the wheelhouse, carrying a letter for her mother and a map of a town that does not exist. Following it north means leaving everything she knows, and trusting him anyway.',
  'A home cook raising a blended family of ten shares the recipes, budgets, and small rituals that keep everyone fed. Over sixty dishes, most under an hour, many with a note on how to stretch the leftovers into a second night.',
  'On a tidally locked moon, a teenage glider pilot races the storm line that divides endless day from endless night. Winning means a seat off-world. Losing means staying with the family that needs her most.',
  'Three sisters return to the river town they swore never to see again, to scatter their mother’s ashes and settle her debts. What the river keeps, the town has been waiting to say for thirty years.',
  'A locksmith with a gift for finding what people have lost is hired to locate one thing she has spent a lifetime avoiding. A warm, funny novel about keys, grief and the neighbors who turn up with casseroles.',
  'An engineer’s clear and surprising tour of the quiet machines inside every home, from the refrigerator to the doorbell, and the ingenious people who first thought of them.',
  'The summer before college, four friends repair a derelict boat and sail it down the coast. Told in alternating voices, this is a story of loyalty, jealousy and the one summer that was truly theirs.',
  'A retired coroner is pulled back to a small town where every garden has a body in it, though nobody will say whose. A slow-burning mystery with a sharp ear for gossip and an unforgettable detective.',
  'Fifty letters from working librarians to the person who will one day have their desk, full of practical advice, private jokes and the hard-won knowledge of what a community actually needs.',
  'In a city where every window is made of glass tigers, a young apprentice learns to read the cracks. A lavishly illustrated graphic novel about craft, fear and finding the courage to break something beautiful.',
  'A cartographer sets out to map the places people meant to go and never did. Part travelogue, part memoir, this gentle book treats a lost afternoon as seriously as any mountain range.',
  'A fishing family on a failing coast forms a choir to keep the village together. Their songs, collected by a young researcher, may be the only record of a way of life the tide is about to take.',
  'A patient guide to growing food in small spaces: balconies, windowsills and borrowed corners. Seasonal plans, honest troubleshooting and the quiet satisfaction of eating something you raised yourself.',
  'A laundromat attendant notices the same stranger folding the same blue shirt every Sunday. What begins as idle curiosity becomes a tender, unexpected story of two lonely people and a machine that never quits.',
  'A courier crosses a frozen country with a package she is forbidden to open and a pursuer she cannot shake. Spare, tense and surprisingly tender, it turns one long road into a story about trust.',
];

/** List 1's cover shapes (width / height): mostly books, a few squares, wides and DVD cases. */
const LIST1_ASPECTS = [2 / 3, 1, 2 / 3, 4 / 3, 2 / 3, 0.71, 2 / 3, 2 / 3, 1, 2 / 3, 0.77, 2 / 3, 3 / 2, 2 / 3, 1, 2 / 3, 0.71, 2 / 3];
/** List 2's: book, square, wide, cycling, the shapes of lib.mjs's COVER_SHAPES (4.2's case (c)). */
export const LIST2_ASPECTS = [2 / 3, 1, 4 / 3];

/* ------------------------------------------------------------------------ */
/* Drawn images (run in the page)                                           */
/* ------------------------------------------------------------------------ */

/** Abstract covers carrying a short title, one per aspect; PNG data URLs. */
function drawCovers({ aspects, names }) {
  const rand = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  return aspects.map((a, i) => {
    const W = 600, H = Math.round(600 / a);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); const r = rand(i * 7919 + 31);
    const hue = Math.floor(r() * 360), hue2 = (hue + 150) % 360;
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${hue} 50% 32%)`); g.addColorStop(1, `hsl(${hue} 55% 18%)`);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = `hsl(${hue2} 65% 62%)`;
    if (i % 3 === 0) { x.beginPath(); x.arc(W / 2, H * 0.62, Math.min(W, H) * 0.26, 0, Math.PI * 2); x.fill(); }
    else if (i % 3 === 1) { for (let k = 0; k < 6; k++) x.fillRect(0, H * 0.45 + k * H * 0.07, W, H * 0.035); }
    else { x.beginPath(); x.moveTo(0, H * 0.92); x.lineTo(W / 2, H * 0.45); x.lineTo(W, H * 0.92); x.fill(); }
    x.fillStyle = 'rgba(255,255,255,0.95)'; x.textAlign = 'center'; x.textBaseline = 'top';
    const fs = Math.round(Math.min(W, H * 0.8) * 0.12); x.font = `bold ${fs}px Georgia, serif`;
    const lines = []; let cur = '';
    for (const w of names[i % names.length].split(' ')) {
      const t = cur ? `${cur} ${w}` : w;
      if (x.measureText(t).width > W * 0.86 && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    lines.push(cur);
    lines.forEach((l, k) => x.fillText(l, W / 2, H * 0.07 + k * fs * 1.15));
    return c.toDataURL('image/png');
  });
}

/** The invented library's logo at width x height: a mark, then two lines of name. */
function drawLogo({ width, height, name }) {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, width, height);
  const mark = height * 0.78, m = (height - mark) / 2;
  x.fillStyle = '#1f4d3a'; x.beginPath(); x.arc(m + mark / 2, height / 2, mark / 2, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#f2c14e'; x.beginPath();
  x.moveTo(m + mark * 0.5, m + mark * 0.16); x.lineTo(m + mark * 0.8, m + mark * 0.78); x.lineTo(m + mark * 0.2, m + mark * 0.78);
  x.closePath(); x.fill();
  const left = m * 2 + mark, room = width - left - m;
  x.fillStyle = '#1f4d3a'; x.textBaseline = 'alphabetic';
  let size = height * 0.36;
  x.font = `bold ${size}px Georgia, serif`;
  const widest = () => Math.max(...name.map(l => x.measureText(l).width));
  while (widest() > room && size > 10) { size -= 2; x.font = `bold ${size}px Georgia, serif`; }
  x.fillText(name[0], left, height / 2 - size * 0.12);
  x.fillStyle = '#4a6b5d';
  x.fillText(name[1], left, height / 2 + size * 0.98);
  return c.toDataURL('image/png');
}

/**
 * The stand-in tri-fold front cover, 1913 x 4800 (SPEC.md 7: the front
 * panel's 306 x 768 content box at 600 DPI): a 3 x 5 grid of the starred
 * titles' covers under a header bar, and a line saying what it is.
 */
async function drawStandInCover({ covers, header }) {
  const W = 1913, H = 4800;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#f4efe6'; x.fillRect(0, 0, W, H);
  const imgs = await Promise.all(covers.map(src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = src; })));
  const barTop = 1640, barH = 900;
  const cols = 3, gap = 60, cellW = (W - gap * (cols + 1)) / cols;
  const rowsAbove = 2, rowsBelow = 3;
  const cellHAbove = (barTop - gap * (rowsAbove + 1)) / rowsAbove;
  const belowTop = barTop + barH;
  const cellHBelow = (H - belowTop - 160 - gap * (rowsBelow + 1)) / rowsBelow;
  const place = (img, cx, cy, cw, ch) => {
    const s = Math.min(cw / img.width, ch / img.height);
    const w = img.width * s, h = img.height * s;
    x.drawImage(img, cx + (cw - w) / 2, cy + (ch - h) / 2, w, h);
  };
  let k = 0;
  for (let r = 0; r < rowsAbove; r++) for (let col = 0; col < cols; col++, k++) {
    place(imgs[k % imgs.length], gap + col * (cellW + gap), gap + r * (cellHAbove + gap), cellW, cellHAbove);
  }
  for (let r = 0; r < rowsBelow; r++) for (let col = 0; col < cols; col++, k++) {
    place(imgs[k % imgs.length], gap + col * (cellW + gap), belowTop + gap + r * (cellHBelow + gap), cellW, cellHBelow);
  }
  x.fillStyle = '#1c2430'; x.fillRect(0, barTop, W, barH);
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const [l1, l2] = header.split('\n');
  const fit = (text, size, weight) => {
    for (; size > 40; size -= 10) { x.font = `${weight} ${size}px sans-serif`; if (x.measureText(text).width <= W * 0.86) break; }
  };
  fit(l1, 300, 'bold'); x.fillText(l1, W / 2, barTop + barH * 0.38);
  fit(l2, 190, 'normal'); x.fillText(l2, W / 2, barTop + barH * 0.74);
  x.fillStyle = '#6b6257'; x.font = 'italic 70px sans-serif';
  x.fillText('Stand-in front cover: tri-fold covers come in stage 6', W / 2, H - 90);
  return c.toDataURL('image/jpeg', 0.92);
}

/* ------------------------------------------------------------------------ */
/* Building the lists                                                       */
/* ------------------------------------------------------------------------ */

/** The kit-only style that sizes the front cover box to SPEC.md 7 (A22). */
const STAND_IN_STYLE = '#preview-area[data-format="trifold"] #front-cover-uploader { width: 306px !important; height: 768px !important; }';

async function uploadLogo(page, { width, height }) {
  const before = await page.evaluate(() => document.querySelector('#branding-uploader img').getAttribute('src'));
  const logo = await page.evaluate(drawLogo, { width, height, name: LIBRARY });
  await uploadDataUrl(page, '#branding-uploader input[type="file"]', logo, 'logo.png');
  await page.waitForFunction(prev => {
    const up = document.querySelector('#branding-uploader');
    const img = up.querySelector('img');
    return img.getAttribute('src') !== prev && img.src.startsWith('data:') && !up.classList.contains('is-fallback') && img.complete;
  }, before, { timeout: 30000 });
}

async function uploadStandInCover(page, covers) {
  const before = await page.evaluate(() => document.querySelector('#front-cover-uploader img').getAttribute('src'));
  const cover = await page.evaluate(drawStandInCover, { covers, header: COVER_HEADER });
  await uploadDataUrl(page, '#front-cover-uploader input[type="file"]', cover, 'stand-in-cover.jpg');
  // Wait for this upload's image itself, not just any loaded image.
  await page.waitForFunction(prev => {
    const img = document.querySelector('#front-cover-uploader img');
    return img.getAttribute('src') !== prev && img.src.startsWith('data:') && img.complete && img.naturalWidth === 1913;
  }, before, { timeout: 30000 });
}

/**
 * The QR code as generated, read in the page: QRCode.js sets the box's
 * `title` to the text it encoded, and the app marks the uploader
 * `has-generated-qr` only when generation succeeded. The placeholder
 * image has neither, though it has the same size on the sheet.
 */
function readQrState() {
  const canvas = document.getElementById('qr-code-canvas');
  const img = canvas.querySelector('img');
  return {
    generated: document.getElementById('qr-code-uploader').classList.contains('has-generated-qr'),
    encodes: canvas.getAttribute('title'),
    imgNatural: img && img.src.startsWith('data:image/png') ? [img.naturalWidth, img.naturalHeight] : null,
  };
}

async function generateQr(page) {
  await setFieldValue(page, '#qr-url-input', QR_URL);
  // Loading the list already drew a code for its saved URL; clear the
  // title so the wait below is satisfied only by this button press.
  await page.evaluate(() => document.getElementById('qr-code-canvas').removeAttribute('title'));
  await page.evaluate(() => document.querySelector('#generate-qr-button').click());
  await page.waitForFunction(url => {
    const canvas = document.getElementById('qr-code-canvas');
    const img = canvas.querySelector('img');
    return document.getElementById('qr-code-uploader').classList.contains('has-generated-qr')
      && canvas.getAttribute('title') === url && img && img.src.startsWith('data:image/png') && img.naturalWidth > 0;
  }, QR_URL, { timeout: 15000 });
}

/** List 1: 18 titles, wrap on, QR code and logo, varied descriptions. */
function list1State(base, covers) {
  const state = fitState(base, covers, {
    description: i => DESCRIPTIONS[i % DESCRIPTIONS.length], byline: appByline, qr: true, logo: true, wrap: true,
  });
  state.books = state.books.map((b, i) => (i < LIST1_COUNT ? { ...b, includeInCollage: i < 12 } : { ...base.books[i] }));
  state.ui.qrCodeUrl = QR_URL;
  state.ui.qrCodeText = QR_TEXT;
  return state;
}

/** List 2: 4.2's case (c): 20 titles, 293-character descriptions, "By Name - CALL", no QR code or logo. */
function list2State(base, covers) {
  const state = fitState(base, covers, { description: () => LONG_DESCRIPTION, byline: appByline, wrap: true });
  state.books.forEach((b, i) => { b.includeInCollage = i < 12; });
  return state;
}

/* ------------------------------------------------------------------------ */
/* Measuring what is exported                                               */
/* ------------------------------------------------------------------------ */

/** What the export is about to draw, in sheet px (print mode where it matters). */
async function readFacts(page) {
  const panels = await readTitlePanels(page);
  const titles = Object.values(panels).flat().sort((a, b) => a.number - b.number).map(t => t.title);
  const perPanel = Object.fromEntries(Object.entries(panels).map(([id, ts]) => [id, ts.length]));
  const layout = await measurePageLayout(page, { printMode: true });
  const back = await measureBackPanel(page, { printMode: true });
  const logo = await readLogo(page, { printMode: true });
  const fit = await readFitWarning(page);
  const qrState = await page.evaluate(readQrState);
  const ui = await page.evaluate(() => {
    const area = document.getElementById('preview-area');
    area.classList.add('print-mode');
    const page1 = document.getElementById('print-page-1');
    const pr = page1.getBoundingClientRect();
    const k = 1056 / pr.width;
    const panel = document.getElementById('front-cover-panel');
    const cs = window.getComputedStyle(panel);
    const p = panel.getBoundingClientRect();
    const up = document.getElementById('front-cover-uploader');
    const img = up.querySelector('img');
    const ir = img.getBoundingClientRect();
    const r2 = v => Math.round(v * k * 100) / 100;
    const out = {
      format: area.dataset.format,
      qrOn: document.getElementById('toggle-qr-code').checked,
      logoOn: document.getElementById('toggle-branding').checked,
      wrapOn: Array.from(document.querySelectorAll('.list-item.wraps-description'))
        .filter(el => window.getComputedStyle(el).display !== 'none').length,
      descriptions: Array.from(document.querySelectorAll('.list-item'))
        .filter(el => window.getComputedStyle(el).display !== 'none')
        .map(el => el.querySelector('.description-field').innerText.trim().length),
      // Each shown title's cover, as width / height of the image itself.
      coverAspects: Array.from(document.querySelectorAll('.list-item'))
        .filter(el => window.getComputedStyle(el).display !== 'none')
        .map(el => el.querySelector('.cover-uploader img'))
        .map(img => (img && img.naturalHeight ? Math.round(img.naturalWidth / img.naturalHeight * 1000) / 1000 : null)),
      frontCover: {
        hasImage: up.classList.contains('has-image'),
        content: { left: r2(p.left - pr.left) + parseFloat(cs.paddingLeft), top: r2(p.top - pr.top) + parseFloat(cs.paddingTop),
          width: r2(p.width) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
          height: r2(p.height) - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) },
        img: { left: r2(ir.left - pr.left), top: r2(ir.top - pr.top), width: r2(ir.width), height: r2(ir.height),
          naturalW: img.naturalWidth, naturalH: img.naturalHeight },
      },
    };
    area.classList.remove('print-mode');
    return out;
  });
  return {
    ...ui, titles, perPanel, layout, qrState,
    qrCode: back.qr && back.qr.codeImage ? { width: back.qr.codeImage.width, height: back.qr.codeImage.height } : null,
    logo: { fallback: logo.fallback, imgShown: logo.imgShown, naturalW: logo.img.naturalW, naturalH: logo.img.naturalH, box: { w: logo.box.w, h: logo.box.h } },
    fit: { flagged: fit.flagged, overPx: fit.overPx },
  };
}

async function exportItem(page, outDir, name, log) {
  await settle(page, 1200);
  const facts = await readFacts(page);
  const booklist = await saveBooklist(page);
  writeFileSync(join(outDir, `${name}.booklist`), JSON.stringify(booklist));
  // 2x the sheet (2112 x 1632), averaged, for previews and ink checks.
  const { pages, pdfBytes } = await capturePdf(page, { shrink: 3.125, smoothing: 'high' });
  writeFileSync(join(outDir, `${name}.pdf`), pdfBytes);
  mkdirSync(join(outDir, 'previews'), { recursive: true });
  writeFileSync(join(outDir, 'previews', `${name}-side-1-outside.png`), pages['print-page-1']);
  writeFileSync(join(outDir, 'previews', `${name}-side-2-inside.png`), pages['print-page-2']);
  log(`wrote ${name}.pdf (${(pdfBytes.length / 1048576).toFixed(1)} MB)`);
  return { name, pdf: join(outDir, `${name}.pdf`), pdfBytes, pages, facts, booklist };
}

/* ------------------------------------------------------------------------ */
/* The checklist                                                            */
/* ------------------------------------------------------------------------ */

const fmtPx = v => (Math.round(v * 10) / 10).toFixed(1);
const SHEET_DPI = 96; // the sheet is 1056 x 816 px for 11 x 8.5 in
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** Sheet px as inches to the nearest 1/32, written as a fraction: 348 -> "3 5/8 in". */
export function inchFraction(px) {
  const n = Math.round(px / SHEET_DPI * 32);
  const whole = Math.floor(n / 32), rest = n % 32, g = gcd(rest, 32);
  return `${rest ? `${whole ? `${whole} ` : ''}${rest / g}/${32 / g}` : whole} in`;
}
/** Sheet px as decimal inches, at most two places: 120 -> "1.25", 144 -> "1.5". */
const inchDecimal = px => String(Math.round(px / SHEET_DPI * 100) / 100);
const mm = px => `${Math.round(px / SHEET_DPI * 25.4)} mm`;
/** Where the folds fall on one side, from its left edge: the left edge of every shown panel after the first. */
const foldsOf = side => side.panels.filter(p => p.shown).slice(1).map(p => `${inchFraction(p.left)} (${mm(p.left)})`);
/** The padding on each side of every fold, as "1/4 in" (or a range when they differ). */
function foldMargin(layout) {
  const pads = [];
  for (const side of Object.values(layout)) {
    const shown = side.panels.filter(p => p.shown);
    shown.slice(1).forEach((p, i) => pads.push(shown[i].padding.right, p.padding.left));
  }
  const lo = Math.min(...pads), hi = Math.max(...pads);
  return lo === hi ? inchFraction(lo) : `${inchFraction(lo).replace(' in', '')} to ${inchFraction(hi)}`;
}
const qrSize = f => (f.qrCode ? `${inchDecimal(f.qrCode.width)} in` : 'no QR code');

/** The checklist as structured text: rendered to checklist.md and checklist.pdf. */
export function checklistSections(items) {
  const [l1, l2, l3] = items;
  const names = { 'inside-left-panel': 'inside left', 'inside-middle-panel': 'inside middle', 'inside-right-panel': 'inside right', 'flap-panel': 'flap', 'back-cover-panel': 'back' };
  const flagged = l2.facts.fit.flagged.map(id => `${names[id] || id} by ${fmtPx(Number(l2.facts.fit.overPx[id]))} px`);
  const L = l1.facts.layout;
  const st = l1.booklist.styles;
  const flaggedText = flagged.length ? `it marks ${flagged.length === 1 ? 'one panel' : `${flagged.length} panels`} too full: ${flagged.join(', ')}` : 'it marks no panel too full';
  return {
    title: 'Tri-fold print test (Checkpoint C)',
    intro: 'Print, fold and scan the three PDFs, then send back what you find. Each finding becomes a change (a narrower flap is one number). All titles, covers, descriptions and the library are invented.',
    kit: [
      `**${FILES.list1}.pdf**: ${l1.facts.titles.length} titles, QR code and logo. The everyday list.`,
      `**${FILES.list2}.pdf**: 20 titles with book, square and wide covers, every description at the Magic button's ceiling (293 characters) and "By Name - CALL" author lines. The worst case: the tool's fit warning (${flaggedText}).`,
      `**${FILES.list3}.pdf**: list 1 as a bifold, for comparison (its first ${l3.facts.titles.length} titles, the same QR code at ${qrSize(l3.facts)} instead of ${qrSize(l1.facts)}, the bifold logo, a Classic collage).`,
      'Lists 1 and 2 carry a **stand-in front cover**: the real tri-fold covers come in stage 6.',
      'The PDFs were made on a machine without Georgia or Calibri. Titles print in Liberation Serif, which is narrower than Georgia, so with real Georgia a title may take one more line and list 2 may be fuller than it looks here. Other text prints in Carlito, which has the same widths as Calibri. Before deciding on sizes, also open the `trifold` preview on your own computer, Load the matching `.booklist` from the kit and Generate PDF there (its front cover still overhangs until stage 6).',
    ],
    print: [
      'Letter paper, **landscape, double-sided, flip on short edge**, **Actual Size** (or Default) scaling, never Fit to Page: exactly how the bifold is printed. Use the paper and printer you use for bifolds.',
      'Side 1 (the outside) is flap | back | front cover; side 2 (the inside) is inside left | inside middle | inside right. The flap and the inside right are the two faces of the narrow panel.',
    ],
    fold: [
      'Lay the sheet inside up (titles 1 to 4 on the left panel).',
      '**Flap in first**: fold the right panel (inside right, the narrow one) over the middle panel.',
      'Then fold the left panel over it. The front cover ends up on top, the back panel underneath.',
    ],
    checks: [
      `**Folds meet the panel edges.** Outside, the folds fall ${foldsOf(L['print-page-1']).join(' and ')} from the left edge; inside, ${foldsOf(L['print-page-2']).join(' and ')}. The white margin beside each fold looks even (${foldMargin(L)} to the text on each side) and nothing crosses a fold.`,
      '**The two sides line up.** Hold the opened sheet to a window: the panel edges on side 1 and side 2 agree. Note how far off they are (printer drift).',
      '**The flap closes flat.** Folded, the flap tucks inside without buckling at its fold, and the front cover lies flat over it. Note any bowing or catching.',
      `**The QR code scans** on two or three phones, including an older one: the back panel of list 1 (a ${qrSize(l1.facts)} code), camera app, 6 to 12 in away, room light. It opens ${QR_URL}. Try list 3's ${qrSize(l3.facts)} code too. Note each phone's model and any failure.`,
      `**Type reads well**: title ${st.title.sizePt} pt, author ${st.author.sizePt} pt, description ${st.desc.sizePt} pt, in the narrower tri-fold column; compare with list 3.`,
      `**The logo reads well**: the ${inchDecimal(l1.facts.logo.box.w)} x ${inchDecimal(l1.facts.logo.box.h)} in logo box at the foot of list 1's back panel.`,
      '**The longest descriptions (list 2)**: do four titles a panel look crowded on paper, and does any text touch the next title? This settles A18: keep four titles a panel and rely on the warning, or move one size (call number placement, description size, cover box, titles per panel).',
    ],
    send: 'Photos or scans of both sides flat and of the folded brochure, the printer model, the phones tried, and a line per check.',
  };
}

export function checklistMarkdown(s) {
  const list = (xs, ordered) => xs.map((x, i) => `${ordered ? `${i + 1}.` : '-'} ${x}`).join('\n');
  return `# ${s.title}\n\n${s.intro}\n\n## In the kit\n\n${list(s.kit)}\n\n## Print\n\n${list(s.print)}\n\n## Fold\n\n${list(s.fold, true)}\n\n## Check\n\n${s.checks.map(c => `- [ ] ${c}`).join('\n')}\n\n## Send back\n\n${s.send}\n`;
}

function checklistHtml(s) {
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
  const ul = xs => `<ul>${xs.map(x => `<li>${md(x)}</li>`).join('')}</ul>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: letter portrait; margin: 0.55in 0.65in; }
    body { font-family: Carlito, Calibri, sans-serif; font-size: 10.5pt; line-height: 1.32; color: #1a1a1a; margin: 0; }
    h1 { font-size: 17pt; margin: 0 0 4pt; } h2 { font-size: 11.5pt; margin: 9pt 0 3pt; color: #1f4d3a; }
    p { margin: 0 0 3pt; } ul, ol { margin: 0; padding-left: 16pt; } li { margin: 0 0 2.5pt; }
    ul.checks { list-style: none; padding-left: 0; } ul.checks li { padding-left: 20pt; text-indent: -20pt; }
    .box { display: inline-block; width: 9pt; height: 9pt; border: 1px solid #333; margin-right: 8pt; vertical-align: -1pt; text-indent: 0; }
    code { font-size: 9.5pt; }
  </style></head><body>
    <h1>${esc(s.title)}</h1><p>${md(s.intro)}</p>
    <h2>In the kit</h2>${ul(s.kit)}
    <h2>Print</h2>${ul(s.print)}
    <h2>Fold</h2><ol>${s.fold.map(x => `<li>${md(x)}</li>`).join('')}</ol>
    <h2>Check</h2><ul class="checks">${s.checks.map(c => `<li><span class="box"></span>${md(c)}</li>`).join('')}</ul>
    <h2>Send back</h2><p>${md(s.send)}</p>
  </body></html>`;
}

/* ------------------------------------------------------------------------ */
/* The kit                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Build the whole kit into `outDir`. Resolves to { items: [list1, list2,
 * list3] (each { name, pdf, pdfBytes, pages, facts, booklist }),
 * checklist: { pdf, md, pdfBytes, sections }, errors } (page errors seen).
 */
export async function buildPrintKit({ outDir = KIT_DIR, port = 8775, log = () => {} } = {}) {
  mkdirSync(outDir, { recursive: true });
  const { server, origin } = await serveRepo(port);
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${origin}/index.html?trifold=1`);
    await page.waitForFunction(() => typeof BooklistApp !== 'undefined' && document.querySelector('#inside-left-panel .list-item'));
    await page.addStyleTag({ content: '#notification-area, .preview-helper-chip { display: none !important; }' });
    await settle(page, 400);
    const base = await saveBooklist(page);
    const shortNames = SAMPLE_TITLES.map(([t]) => t.replace(/^(The|A) /, '').split(':')[0]);
    const covers1 = await page.evaluate(drawCovers, { aspects: LIST1_ASPECTS, names: shortNames });
    const covers2 = await page.evaluate(drawCovers, { aspects: Array.from({ length: 20 }, (_, i) => LIST2_ASPECTS[i % 3]), names: shortNames });
    const standIn = await page.addStyleTag({ content: STAND_IN_STYLE });

    // List 1, tri-fold.
    await loadBooklist(page, list1State(base, covers1), 'kit-1.booklist');
    await page.fill('#list-name-input', LIST_NAME);
    await setFieldValue(page, '#cover-title-input', COVER_HEADER);
    // The header edit armed the 350 ms cover rebuild, which replaces any
    // cover in the box when it fires (NOTES.md 5.1). Let it lapse while
    // the box is still empty, before the stand-in goes in.
    await settle(page, 1000);
    await generateQr(page);
    await uploadLogo(page, { width: 1900, height: 900 });
    await uploadStandInCover(page, covers1.slice(0, 15));
    const list1 = await exportItem(page, outDir, FILES.list1, log);

    // List 3: the same list as a bifold, with its own logo and a real collage.
    await standIn.evaluate(el => el.remove());
    await page.evaluate(() => document.querySelector('input[name="booklist-format"][value="bifold"]').click());
    await settle(page, 600);
    await uploadLogo(page, { width: 3000, height: 900 });
    await createCover(page, { layout: 'classic', shelves: false });
    const list3 = await exportItem(page, outDir, FILES.list3, log);

    // List 2, tri-fold, the longest descriptions. The Load clears list 3's
    // collage (the file has no front cover and does not ask for a rebuild),
    // so the stand-in goes into an empty box.
    await page.addStyleTag({ content: STAND_IN_STYLE });
    await loadBooklist(page, list2State(base, covers2), 'kit-2.booklist');
    await page.fill('#list-name-input', `${LIST_NAME} (longest descriptions)`);
    await setFieldValue(page, '#cover-title-input', COVER_HEADER);
    // The header edit armed the 350 ms cover rebuild; let it lapse while
    // the box is empty (it rebuilds only a box holding an image).
    await settle(page, 1500);
    await uploadStandInCover(page, covers2.slice(0, 15));
    const list2 = await exportItem(page, outDir, FILES.list2, log);

    const items = [list1, list2, list3];
    const sections = checklistSections(items);
    const md = checklistMarkdown(sections);
    writeFileSync(join(outDir, `${FILES.checklist}.md`), md);
    const cl = await context.newPage();
    await cl.setContent(checklistHtml(sections));
    const pdfBytes = await cl.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true });
    writeFileSync(join(outDir, `${FILES.checklist}.pdf`), pdfBytes);
    log(`wrote ${FILES.checklist}.pdf and ${FILES.checklist}.md`);
    writeFileSync(join(outDir, 'kit.json'), JSON.stringify({
      made: new Date().toISOString(), qrUrl: QR_URL,
      items: items.map(it => ({ name: it.name, facts: it.facts })),
    }, null, 2));
    await context.close();
    return {
      items,
      checklist: { pdf: join(outDir, `${FILES.checklist}.pdf`), md: join(outDir, `${FILES.checklist}.md`), pdfBytes, sections },
      errors, outDir,
    };
  } finally {
    await browser.close();
    server.close();
  }
}

/**
 * What would make the kit wrong to hand over, as sentences (none when it
 * is fine): page errors while building, a QR code on lists 1 and 3 that
 * is not a generated code for QR_URL (a failed generation leaves the
 * placeholder, same size), or a front cover that is not the one meant
 * (the stand-in on lists 1 and 2, a 3000 x 4800 collage on 3).
 * chunks/5.1.mjs checks much more; this is the CLI's floor.
 */
export function kitProblems(kit) {
  const out = kit.errors.map(e => `page error: ${e}`);
  const [l1, l2, l3] = kit.items;
  for (const it of [l1, l3]) {
    const q = it.facts.qrState;
    if (!it.facts.qrOn || !q.generated || q.encodes !== QR_URL || !q.imgNatural) {
      out.push(`${it.name}: the QR code is not a generated code for ${QR_URL} (${JSON.stringify(q)})`);
    }
  }
  for (const [it, w, h, what] of [[l1, 1913, 4800, 'the stand-in'], [l2, 1913, 4800, 'the stand-in'], [l3, 3000, 4800, 'a Classic collage']]) {
    const img = it.facts.frontCover.img;
    if (!it.facts.frontCover.hasImage || img.naturalW !== w || img.naturalH !== h) {
      out.push(`${it.name}: front cover is ${img.naturalW} x ${img.naturalH}, not ${what} (${w} x ${h})`);
    }
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = process.argv.find(a => a.startsWith('--out='));
  const outDir = arg ? resolve(arg.slice(6)) : KIT_DIR;
  const kit = await buildPrintKit({ outDir, log: m => console.log(m) });
  const problems = kitProblems(kit);
  for (const p of problems) console.log(`FAIL ${p}`);
  console.log(`print kit: ${kit.outDir}${problems.length ? ' (NOT fit to hand over, see FAIL lines)' : ''}`);
  process.exit(problems.length ? 1 : 0);
}

