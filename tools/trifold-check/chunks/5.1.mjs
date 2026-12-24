#!/usr/bin/env node
/**
 * Chunk 5.1 acceptance: the print kit (PLAN.md 5.1; decisions A21, A22).
 *
 * Builds the kit with tools/trifold-check/print-kit.mjs into
 * out/5.1-kit/ (the published kit, out/print-kit/, is left alone) and
 * checks it:
 *
 *   - three PDFs, each the real Generate PDF download: two pages, every
 *     page Letter landscape (792 x 612 pt), every panel of both page
 *     images inked (nothing came out blank)
 *   - list 1: a tri-fold of 18 titles in SPEC.md's panel widths (348 /
 *     354 / 354 outside, 354 / 354 / 348 inside), 4 / 4 / 4 / 4 / 2 per
 *     panel (inside left, middle, right, flap, back), wrapping on, the QR
 *     code at 120 px (generated for the kit's QR target: the uploader's
 *     has-generated-qr and the code's title, not the same-size
 *     placeholder) and the tri-fold's own 306 x 144 logo (not the
 *     fallback), no panel too full, a generated 1913 x 4800
 *     collage filling the front panel's 306 x 768 content box
 *   - list 2: a tri-fold of 20 titles, 4 per panel, every description at
 *     the Magic button's ceiling (293 characters), book, square and wide
 *     covers, no QR code or logo; the fit warning marks the three inside
 *     panels (4.2's case (c), A18) and the inside left most
 *   - list 3: list 1 as a bifold: its first 13 titles in order, 5 / 5 / 3,
 *     the QR code at 144 px (generated, as for list 1), the bifold's own 480 x 144 logo, a generated
 *     3000 x 4800 collage filling the 480 x 768 front, wrapping off; lists
 *     1 and 3 save the kit's QR target as their QR code's URL
 *   - each list's .booklist reopens in its format with its titles; list
 *     3's carries both logos
 *   - the checklist: one Letter portrait page, its Markdown twin naming
 *     every kit file, the print settings, flap-in-first fold, the fold
 *     positions and margins, the QR and logo sizes, the type sizes, the
 *     QR target and list 2's measured fit warning, all built from the
 *     measured facts (a narrower flap moves the fold positions)
 *   - the CLI's hand-over checks pass (kitProblems), and they bite: a
 *     placeholder QR code or a wrong front cover planted in a copy of the
 *     facts is reported
 *   - no page errors while building
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LONG_DESCRIPTION, SAMPLE_TITLES, TOOL_DIR, countPdfPages, inkByRegion, launchBrowser, pdfMediaBoxes } from '../lib.mjs';
import { FILES, QR_URL, buildPrintKit, checklistSections, kitProblems } from '../print-kit.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};
const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
const J = v => JSON.stringify(v);

const OUT = join(TOOL_DIR, 'out', '5.1-kit');
const kit = await buildPrintKit({ outDir: OUT, port: 8776 });
const [l1, l2, l3] = kit.items;
check(kit.errors.length === 0, 'no page errors while building the kit', kit.errors.join(' | '));
check(kitProblems(kit).length === 0, "the CLI's hand-over checks pass (no page errors, generated QR codes, a collage in each format's shape)", J(kitProblems(kit)));
{
  // Plant each fault in a copy of the facts: the hand-over check must report it.
  const plant = (i, edit) => {
    const items = kit.items.map(it => ({ ...it, facts: JSON.parse(JSON.stringify(it.facts)) }));
    edit(items[i].facts);
    return kitProblems({ ...kit, items });
  };
  const placeholderQr = f => { f.qrState = { generated: false, encodes: null, imgNatural: null }; };
  const wrongCover = f => { f.frontCover.img.naturalW = 3000; };
  for (const [i, edit, what] of [[0, placeholderQr, 'a placeholder QR code on list 1'], [2, placeholderQr, 'a placeholder QR code on list 3'],
    [0, f => { f.qrState.encodes = 'https://example.org/'; }, 'a QR code for another URL on list 1'],
    [1, wrongCover, "a bifold collage on list 2"], [2, f => { f.frontCover.hasImage = false; }, 'no front cover on list 3']]) {
    const got = plant(i, edit);
    check(got.length === 1 && got[0].startsWith(kit.items[i].name), `the hand-over checks report ${what}`, J(got));
  }
}

const TRI_WIDTHS = { 'print-page-1': [348, 354, 354], 'print-page-2': [354, 354, 348] };
const shownPanels = f => Object.fromEntries(Object.entries(f.layout).map(([id, p]) => [id, p.panels.filter(x => x.shown)]));

// Every PDF: two Letter landscape pages, no blank panel.
const browser = await launchBrowser();
const page = await (await browser.newContext()).newPage();
for (const it of kit.items) {
  check(existsSync(it.pdf), `${it.name}: PDF written`, it.pdf);
  check(countPdfPages(it.pdfBytes) === 2, `${it.name}: two pages`, `${countPdfPages(it.pdfBytes)}`);
  const boxes = pdfMediaBoxes(it.pdfBytes);
  check(boxes.length > 0 && boxes.every(([w, h]) => near(w, 792, 0.5) && near(h, 612, 0.5)),
    `${it.name}: every page 11 x 8.5 in landscape (792 x 612 pt)`, J(boxes));
  for (const [id, png] of Object.entries(it.pages)) {
    const panels = shownPanels(it.facts)[id];
    const k = 2; // the kit's page images are 2x the sheet
    const regions = panels.map(p => ({ name: p.id, x: (p.left + p.padding.left) * k, y: 24 * k, w: p.contentWidth * k, h: (816 - 48) * k }));
    const ink = await inkByRegion(page, png, regions);
    check(ink.width === 2112 && ink.height === 1632, `${it.name} ${id}: page image is the sheet at 2x`, `${ink.width} x ${ink.height}`);
    const low = Object.entries(ink.ink).filter(([, v]) => v < 0.02);
    check(low.length === 0, `${it.name} ${id}: every panel inked (${Object.entries(ink.ink).map(([n, v]) => `${n.replace('-panel', '')} ${(v * 100).toFixed(0)}%`).join(', ')})`,
      `blank: ${J(low)}`);
  }
  const previews = ['side-1-outside', 'side-2-inside'].map(s => join(OUT, 'previews', `${it.name}-${s}.png`));
  check(previews.every(existsSync), `${it.name}: previews of both sides written`);
}
await browser.close();

// List 1: the everyday tri-fold.
{
  const f = l1.facts;
  check(f.format === 'trifold', 'list 1 exported as a tri-fold', f.format);
  for (const [id, want] of Object.entries(TRI_WIDTHS)) {
    const got = shownPanels(f)[id].map(p => p.width);
    check(J(got) === J(want), `list 1 ${id}: panels ${want.join(' / ')} px wide in print mode`, J(got));
  }
  const want = SAMPLE_TITLES.slice(0, 18).map(t => t[0]);
  check(J(f.titles) === J(want), 'list 1: 18 titles, in order', J(f.titles));
  const per = ['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel'].map(id => f.perPanel[id]);
  check(J(per) === J([4, 4, 4, 4, 2]), 'list 1: 4 / 4 / 4 / 4 / 2 titles (inside left, middle, right, flap, back)', J(per));
  check(f.wrapOn === 18, 'list 1: every title wraps its description', `${f.wrapOn}`);
  check(f.qrOn && f.qrCode && near(f.qrCode.width, 120) && near(f.qrCode.height, 120), 'list 1: QR code shown at 120 x 120 px', J(f.qrCode));
  check(f.qrState.generated && f.qrState.encodes === QR_URL && J(f.qrState.imgNatural) === J([900, 900]),
    `list 1: the QR code is a generated 900 px code for ${QR_URL}, not the placeholder`, J(f.qrState));
  check(f.logoOn && f.logo.imgShown && !f.logo.fallback && f.logo.naturalW === 1900 && f.logo.naturalH === 900,
    "list 1: the tri-fold's own logo (1900 x 900), not the fallback", J(f.logo));
  check(near(f.logo.box.w, 306) && near(f.logo.box.h, 144), 'list 1: logo box 306 x 144 px', J(f.logo.box));
  check(f.fit.flagged.length === 0, 'list 1: no panel too full', J(f.fit));
  const d = f.descriptions;
  check(d.length === 18 && Math.min(...d) >= 150 && Math.max(...d) <= LONG_DESCRIPTION.length, 'list 1: descriptions 150 to 293 characters', J(d));
  const fc = f.frontCover;
  check(fc.hasImage && fc.generated && fc.img.naturalW === 1913 && fc.img.naturalH === 4800, 'list 1: a generated front cover, 1913 x 4800', J(fc.img));
  check(near(fc.content.width, 306) && near(fc.content.height, 768), "list 1: front panel's content box 306 x 768", J(fc.content));
  check(near(fc.img.left, fc.content.left) && near(fc.img.width, fc.content.width) && fc.img.top >= fc.content.top - 0.5
    && fc.img.top + fc.img.height <= fc.content.top + fc.content.height + 0.5 && fc.img.height >= 767,
  'list 1: the cover fills the front content box and stays inside it', J(fc));
  const saved = l1.booklist;
  check(saved.ui.qrCodeUrl === QR_URL, `list 1 .booklist: saves ${QR_URL} as the QR code's URL`, saved.ui.qrCodeUrl);
  check(saved.ui.format === 'trifold' && saved.books.filter(b => !b.isBlank).length === 18 && !!saved.images.brandingTrifold,
    'list 1 .booklist: tri-fold, 18 titles, tri-fold logo', `${saved.ui.format} ${saved.books.filter(b => !b.isBlank).length}`);
}

// List 2: the longest descriptions, mixed covers.
{
  const f = l2.facts;
  check(f.format === 'trifold', 'list 2 exported as a tri-fold', f.format);
  check(f.titles.length === 20, 'list 2: 20 titles', `${f.titles.length}`);
  check(Object.values(f.perPanel).every(n => n === 4), 'list 2: 4 titles in every panel', J(f.perPanel));
  check(f.descriptions.length === 20 && f.descriptions.every(n => n === LONG_DESCRIPTION.length),
    `list 2: every description ${LONG_DESCRIPTION.length} characters`, J(f.descriptions));
  const shapes = new Set(f.coverAspects.map(a => (a < 0.8 ? 'book' : a <= 1.05 ? 'square' : 'wide')));
  check(f.coverAspects.every(a => a) && J([...shapes].sort()) === J(['book', 'square', 'wide']), 'list 2: book, square and wide covers', J(f.coverAspects));
  check(!f.qrOn && !f.logoOn && !f.qrCode, 'list 2: no QR code or logo', `${f.qrOn} ${f.logoOn}`);
  const flagged = [...f.fit.flagged].sort();
  check(J(flagged) === J(['inside-left-panel', 'inside-middle-panel', 'inside-right-panel']),
    `list 2: the fit warning marks the three inside panels (${flagged.map(id => `${id.replace('-panel', '')} ${f.fit.overPx[id]} px`).join(', ')})`, J(f.fit));
  const over = f.fit.overPx;
  check(Number(over['inside-left-panel']) > Number(over['inside-middle-panel']), 'list 2: the inside left is the most over (A18 case (c))', J(over));
  check(f.frontCover.generated && f.frontCover.img.naturalW === 1913 && near(f.frontCover.img.width, 306), 'list 2: a generated front cover in the 306 px box', J(f.frontCover.img));
  check(l2.booklist.ui.format === 'trifold' && l2.booklist.books.filter(b => !b.isBlank).length === 20, 'list 2 .booklist: tri-fold, 20 titles');
}

// List 3: list 1 as a bifold.
{
  const f = l3.facts;
  check(f.format === 'bifold', 'list 3 exported as a bifold', f.format);
  check(J(f.titles) === J(l1.facts.titles.slice(0, 13)), "list 3: list 1's first 13 titles, in order", J(f.titles));
  const per = ['inside-left-panel', 'inside-right-panel', 'back-cover-panel'].map(id => f.perPanel[id]);
  check(J(per) === J([5, 5, 3]), 'list 3: 5 / 5 / 3 titles (inside left, inside right, back)', J(per));
  const widths = Object.values(shownPanels(f)).flat().map(p => p.width);
  check(widths.length === 4 && widths.every(w => w === 528), 'list 3: four 528 px panels', J(widths));
  check(f.wrapOn === 0, 'list 3: no title wraps (bifold default)', `${f.wrapOn}`);
  check(f.qrCode && near(f.qrCode.width, 144), 'list 3: QR code at 144 px', J(f.qrCode));
  check(f.qrState.generated && f.qrState.encodes === QR_URL && J(f.qrState.imgNatural) === J([900, 900]),
    `list 3: the QR code is a generated 900 px code for ${QR_URL}, not the placeholder`, J(f.qrState));
  check(f.logo.imgShown && !f.logo.fallback && f.logo.naturalW === 3000 && near(f.logo.box.w, 480) && near(f.logo.box.h, 144),
    "list 3: the bifold's own logo (3000 x 900) in its 480 x 144 box", J(f.logo));
  const fc = f.frontCover;
  check(fc.hasImage && fc.img.naturalW === 3000 && fc.img.naturalH === 4800 && near(fc.img.width, 480) && near(fc.img.height, 768),
    'list 3: a generated 3000 x 4800 collage filling the 480 x 768 front', J(fc.img));
  const saved = l3.booklist;
  check(saved.ui.qrCodeUrl === QR_URL, `list 3 .booklist: saves the same QR URL (${QR_URL})`, saved.ui.qrCodeUrl);
  check(saved.ui.format === 'bifold' && !!saved.images.branding && !!saved.images.brandingTrifold,
    'list 3 .booklist: bifold, carrying both logos', `${saved.ui.format} ${!!saved.images.branding} ${!!saved.images.brandingTrifold}`);
}

// The checklist.
{
  const pages = countPdfPages(kit.checklist.pdfBytes);
  check(pages === 1, 'checklist: one page', `${pages}`);
  const boxes = pdfMediaBoxes(kit.checklist.pdfBytes);
  check(boxes.length === 1 && near(boxes[0][0], 612, 1) && near(boxes[0][1], 792, 1), 'checklist: Letter portrait', J(boxes));
  const md = readFileSync(kit.checklist.md, 'utf8');
  const wants = [
    ...[FILES.list1, FILES.list2, FILES.list3].map(n => `${n}.pdf`),
    'double-sided', 'flip on short edge', 'Actual Size', 'Flap in first',
    // SPEC.md 3's panels: outside folds at 348 and 348 + 354 px, inside at
    // 354 and 708 px, 96 px to the inch; 24 px padding; QR 120 / 144 px;
    // logo box 306 x 144 px; title / author / description 13 / 12 / 11 pt.
    'fall 3 5/8 in (92 mm) and 7 5/16 in (186 mm)', 'inside, 3 11/16 in (94 mm) and 7 3/8 in (187 mm)',
    '(1/4 in to the text on each side)', 'a 1.25 in code', "list 3's 1.5 in code", 'QR code at 1.5 in instead of 1.25 in',
    'the 3.19 x 1.5 in logo box', 'title 13 pt, author 12 pt, description 11 pt',
    'older one', QR_URL, '.booklist', '**Create Cover** (Classic, 12 covers)', `inside left by ${Number(l2.facts.fit.overPx['inside-left-panel']).toFixed(1)} px`,
  ];
  const missing = wants.filter(w => !md.includes(w));
  check(missing.length === 0, 'checklist names the files, print settings, fold, fold positions, QR and logo sizes, type sizes, QR target and the fit warning', J(missing));
  // The numbers follow the measurement: a flap 12 px narrower (and the
  // back panel's left edge with it) moves the outside folds in the text.
  const narrow = JSON.parse(JSON.stringify(l1.facts));
  const out = narrow.layout['print-page-1'].panels.filter(p => p.shown);
  out[0].width -= 12; out[1].left -= 12; out[2].left -= 12;
  const moved = checklistSections([{ ...l1, facts: narrow }, l2, l3]).checks[0];
  check(moved.includes('fall 3 1/2 in (89 mm) and 7 3/16 in (183 mm)'), 'checklist fold positions are built from the measured layout (a 12 px narrower flap moves them)', moved);
}

console.log(failures ? `5.1: ${failures} FAILED` : '5.1: all checks pass');
process.exit(failures ? 1 : 0);
