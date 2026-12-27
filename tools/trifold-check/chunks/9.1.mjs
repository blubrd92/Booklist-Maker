#!/usr/bin/env node
/**
 * Chunk 9.1 acceptance: the type study (PLAN.md 9.1; decision A44).
 *
 * Measures the candidates and builds their sheets with
 * tools/trifold-check/type-study.mjs, into out/9.1-check/ (the owner's copy,
 * out/review/9.1/, is left alone):
 *
 *   - at most four sheets, today's type first, every face one the tool
 *     offers, no description under 10 pt
 *   - each candidate's numbers, pinned so a change to the title blocks shows:
 *     the description length that leaves 10 px between four titles (random
 *     panels, A18's list, real titles), the gaps at the drafter's 295
 *     characters and in A18's worst case, author lines and titles that fit on
 *     one line, characters per line, how tall and wide the letters are
 *   - what sheet 3's author line is chosen from (Oswald at 12, 11 and 10 pt),
 *     what a missing Calibri costs, and how many whole lists fit
 *   - the same numbers for sheets 3B and 3C, sheet 3 with 12 pt titles, regular
 *     and bold (O23), and 3D, 11 pt bold titles over a 10 pt author line
 *     (O27). 3D is the type the tri-fold starts with, and its sheet goes
 *     through every check below too
 *   - every sheet at its own description length: no panel too full (the
 *     tool's own fit warning), 10 px or more between titles in every full
 *     panel as the PDF draws it, whole blurbs no longer than the length
 *   - every sheet is a real Generate PDF download: two Letter landscape
 *     pages, the same 18 titles, a generated QR code, named on both sides
 *     inside one panel, 1/6 in or more from the paper's edge and below the
 *     titles, with a tick on every fold that lines up front to back
 *   - the PDF is drawn in the faces the sheet names (Georgia as Gelasio and
 *     Calibri as Carlito, the same letter widths), not in a fallback
 */

import { join } from 'node:path';
import { SAMPLE_TITLES, TOOL_DIR, countPdfPages, launchBrowser, openApp, pdfMediaBoxes, serveRepo } from '../lib.mjs';
import { QR_URL } from '../print-kit.mjs';
import { FLOOR, MAX_DRAFT, POOL_SIZE, REAL_SIZE, SHEETS, SHEET_3B, SHEET_3C, SHEET_3D, SHEET_TITLES, buildSheets, familyOf, measureCandidates, otherNamed } from '../type-study.mjs';
import { DESCRIPTIONS, fitDescription } from '../type-study-text.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};
const J = v => JSON.stringify(v);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/**
 * Measured 2026-12-25, what A44 and the recommendation rest on. Lengths:
 * allowed in random panels, in A18's list, on the sheet, with real titles.
 * Then one-line author lines and titles of 60, characters per line beside /
 * under the cover, the gap at 295 characters (tightest 5% / typical), A18's
 * least gap, small-letter heights (author / description / title, pt), author line
 * width against today's, and the 20 real titles' one-line author lines
 * and gap at 295. The last rows are sheets 3B, 3C and 3D.
 */
const EXPECT = [
  { lengths: [255, 270, 255, 245], bylines: 21, titles: 38, per: [31, 50], gap: [-7.3, 4.9], a18: -1.5, x: [6.0, 5.3, 6.5], width: 1, realBylines: 6, realGap: [-14.2, 2.4] },
  { lengths: [295, 305, 295, 270], bylines: 58, titles: 38, per: [31, 50], gap: [13.7, 21.0], a18: 9.3, x: [5.8, 5.3, 6.5], width: 0.73, realBylines: 15, realGap: [-4.4, 14.2] },
  { lengths: [290, 295, 290, 265], bylines: 49, titles: 53, per: [31, 48], gap: [8.3, 20.0], a18: 8.3, x: [6.4, 5.5, 7.5], width: 0.81, realBylines: 12, realGap: [1.0, 13.7] },
  { lengths: [250, 260, 250, 225], bylines: 58, titles: 53, per: [28, 44], gap: [-17.6, -6.9], a18: -12.7, x: [5.8, 6.0, 7.5], width: 0.73, realBylines: 15, realGap: [-29.3, -15.7] },
  { lengths: [305, 310, 290, 265], bylines: 49, titles: 57, per: [31, 48], gap: [16.1, 27.3], a18: 10.7, x: [6.4, 5.5, 6.9], width: 0.81, realBylines: 12, realGap: [4.4, 16.1] },
  { lengths: [295, 310, 290, 265], bylines: 49, titles: 50, per: [31, 48], gap: [10.2, 22.0], a18: 10.7, x: [6.4, 5.5, 6.9], width: 0.81, realBylines: 12, realGap: [3.9, 15.6] },
  { lengths: [315, 315, 290, 295], bylines: 58, titles: 56, per: [31, 48], gap: [21.0, 31.3], a18: 10.2, x: [5.8, 5.5, 6.4], width: 0.73, realBylines: 15, realGap: [10.2, 21.5] },
];
/** What sheet 3's author line is chosen against, and what a missing Calibri costs: length allowed, the same with real titles, one-line author lines of 60. */
const ALSO = [
  ["Today's type on a computer without Calibri (Arial steps in)", 225, 215, 7],
  ['Sheet 2 on a computer without Calibri (Arial steps in)', 265, 240, 58],
  ['Sheet 2 with author 12 bold', 255, 245, 24],
  ['Sheet 3 with author 12 bold', 265, 255, 24],
  ['Sheet 3 with author 12', 270, 255, 39],
  ['Sheet 3 with author 10', 300, 270, 58],
  // Two other ways to set 12 pt titles off from the author line.
  ['Sheet 3B with author 10', 305, 290, 58],
  ['Sheet 3B with Source Sans 3 authors, 11', 300, 265, 36],
];
/** Whole 18-title lists with 10 px in every full panel, sheets 2, 3, 3B, 3C and 3D: at 265 and 295 characters, invented then real titles (what 9.4 rests on). */
const LISTS = { 2: [1, 0.85, 0.86, 0.05], 3: [1, 0.72, 0.90, 0.10], '3B': [1, 0.98, 0.92, 0.34], '3C': [1, 0.90, 0.89, 0.23], '3D': [1, 1, 1, 0.83] };
/** What each family is drawn with on this machine. */
const DRAWN_AS = { Georgia: 'Gelasio', Calibri: 'Carlito' };

// Whole blurbs at any length: no doubled spaces or stranded commas.
{
  const bad = DESCRIPTIONS.flatMap((d, i) => [180, 215, 250, 295, Infinity].map(L => fitDescription(d, L))
    .filter(t => !t || / {2}|[[\]]| [,.:;]|[,.]{2}|\ba [aeiou]/.test(t) || !/[.!?]$/.test(t)).map(t => `${i}: ${t || '(empty)'}`));
  check(!bad.length, 'every description reads whole at every length used', bad.slice(0, 3).join(' | '));
}

const { server, origin } = await serveRepo(8796);
const browser = await launchBrowser();
try {
  const { page, context } = await openApp(browser, origin, { path: '/index.html?trifold=1' });
  const [bifold, trifold] = await page.evaluate(() => [window.CONFIG.FORMATS.bifold.listStyles, window.CONFIG.FORMATS.trifold.listStyles]);
  const offered = await page.evaluate(() => window.CONFIG.FONTS.map(f => f.value));
  await context.close();
  check(SHEETS.length <= 4, `at most four sheets (${SHEETS.length})`);
  const typeOf = s => J(['title', 'author', 'desc'].map(k => [s[k].font, s[k].sizePt, s[k].bold]));
  check(typeOf(SHEETS[0]) === typeOf(bifold), "sheet 1 is the bifold's starting type, which the tri-fold had until 9.3", `${typeOf(SHEETS[0])}, tool ${typeOf(bifold)}`);
  const inUse = [...SHEETS, SHEET_3B, SHEET_3C, SHEET_3D].find(s => typeOf(s) === typeOf(trifold));
  check(inUse, `the tri-fold starts with the type of a sheet measured here (sheet ${inUse?.id}), so its numbers are below`, `tool ${typeOf(trifold)}`);
  const faces = [...SHEETS, SHEET_3B, SHEET_3C, SHEET_3D].flatMap(s => [s.title.font, s.author.font, s.desc.font]);
  check(faces.every(f => offered.includes(f)), 'every face is one the tool offers', J(faces.filter(f => !offered.includes(f))));
  check(SHEETS.every(s => s.desc.sizePt >= 10), 'no description under 10 pt');

  const all = await measureCandidates(browser, origin, [...ALSO.map(([name]) => otherNamed(name)), ...SHEETS, SHEET_3B, SHEET_3C, SHEET_3D], { atOnce: 5 });
  const also = all.slice(0, ALSO.length), measured = all.slice(ALSO.length);
  measured.forEach((m, i) => {
    const e = EXPECT[i];
    const got = {
      lengths: [m.allows, m.sampleAllows, m.sheetLength, m.real.allows], bylines: m.bylines, titles: m.titles, per: [m.charsPerLine.beside, m.charsPerLine.under],
      gap: [m.gapAtMax.tight, m.gapAtMax.typical], a18: m.a18, x: [m.looks.author.x, m.looks.desc.x, m.looks.title.x], width: m.authorWidth, realBylines: m.real.bylines,
      realGap: [m.real.gapAtMax.tight, m.real.gapAtMax.typical],
    };
    const TOLERANCE = { lengths: 5, bylines: 1, titles: 1, per: 1, gap: 1.5, a18: 1.5, x: 0.1, width: 0.01, realBylines: 1, realGap: 1.5 };
    const off = Object.keys(TOLERANCE).filter(k => ![e[k]].flat().every((v, j) => near([got[k]].flat()[j], v, TOLERANCE[k])));
    const n1 = v => v.toFixed(1);
    check(!off.length, `sheet ${m.id}, ${m.name}: ${m.allows} characters (${m.sampleAllows} in A18's list, ${m.real.allows} with real titles), printed at ${m.sheetLength}`, off.map(k => `${k} ${J(got[k])}, expected ${J(e[k])}`).join('; '));
    console.log(`     of ${POOL_SIZE}, ${m.bylines} author lines and ${m.titles} titles on one line (${m.real.bylines} author lines of ${REAL_SIZE} real ones, ${got.realGap.map(n1).join(' / ')} px at ${MAX_DRAFT}); at ${MAX_DRAFT} characters ${got.gap.map(n1).join(' / ')} px, A18's worst ${n1(m.a18)}; small letters ${got.x.map(n1).join(' / ')} pt; author line ${Math.round(m.authorWidth * 100)}% as wide as today's`);
  });
  also.forEach((m, i) => {
    const [name, allows, real, bylines] = ALSO[i];
    check(near(m.allows, allows, 5) && near(m.real.allows, real, 5) && near(m.bylines, bylines, 1),
      `${name}: ${m.allows} characters (${m.real.allows} with real titles), ${m.bylines} author lines of ${POOL_SIZE} on one line`, `expected ${allows}, ${real} and ${bylines}`);
  });
  for (const [id, want] of Object.entries(LISTS)) {
    const { invented, real } = measured.find(m => String(m.id) === id).lists;
    const got = [invented[265], invented[295], real[265], real[295]].map(l => l.roomy);
    check(got.every((v, i) => near(v, want[i], 0.05)), `sheet ${id}: whole lists with ${FLOOR} px in every full panel at 265 / 295 characters: ${got.map(v => `${Math.round(v * 100)}%`).join(' / ')} (invented, then real titles)`, J(want));
  }
  check(measured.every(m => near(m.columns.beside, 201, 0.5) && near(m.columns.under, 306, 0.5) && near(m.panelHeight, 765, 0.5)),
    "measured in the tool's own blocks: 201 px beside the cover, 306 under it, 765 down the panel", J(measured.map(m => [m.columns, m.panelHeight])));
  check(measured[0].plainBylines === POOL_SIZE, 'without its call number every author line fits on one line today', `${measured[0].plainBylines}`);

  // They are sheet 3 with other titles and nothing else: same words, same length.
  const three = SHEETS[2];
  for (const [again, bold] of [[SHEET_3B, false], [SHEET_3C, true]]) {
    check(J([again.author, again.desc, again.printAt]) === J([three.author, three.desc, measured[2].sheetLength]) && J(again.title) === J({ ...three.title, sizePt: 12, bold }),
      `sheet ${again.id} is sheet 3 with 12 pt ${bold ? 'bold ' : ''}titles, printed at the same description length`, J([again, measured[2].sheetLength]));
  }

  check(J([SHEET_3D.desc, SHEET_3D.printAt]) === J([three.desc, measured[2].sheetLength]) && J([SHEET_3D.title, SHEET_3D.author]) === J([{ ...three.title, sizePt: 11, bold: true }, { ...three.author, sizePt: 10 }]),
    'sheet 3D is sheet 3 with 11 pt bold titles and 10 pt author lines, printed at the same description length', J(SHEET_3D));

  const sheets = await buildSheets(browser, origin, measured.filter(m => ![SHEET_3B.id, SHEET_3C.id].includes(m.id)), { outDir: join(TOOL_DIR, 'out', '9.1-check'), atOnce: 4 });
  const names = SAMPLE_TITLES.slice(0, SHEET_TITLES).map(([t]) => t);
  for (const s of sheets) {
    const n = `sheet ${s.id}`;
    check(!s.errors.length, `${n}: no page errors`, s.errors.join(' | '));
    check(countPdfPages(s.pdfBytes) === 2 && pdfMediaBoxes(s.pdfBytes).every(([w, h]) => near(w, 792, 0.5) && near(h, 612, 0.5)),
      `${n}: a two-page Letter landscape PDF`, J(pdfMediaBoxes(s.pdfBytes)));
    check(J(s.facts.titles) === J(names) && s.facts.format === 'trifold', `${n}: the same ${SHEET_TITLES} titles on a tri-fold`, J(s.facts.titles));
    check(s.facts.qrState.generated && s.facts.qrState.encodes === QR_URL && !s.facts.logo.fallback && s.facts.frontCover.generated, `${n}: a generated QR code, the logo and a front cover`, J(s.facts.qrState));
    const longest = Math.max(...s.facts.descriptions);
    check(longest <= s.sheetLength && longest > s.sheetLength - 6 && s.sheetLength <= MAX_DRAFT, `${n}: descriptions up to its own length (${longest} of ${s.sheetLength})`, J(s.facts.descriptions));
    check(!s.facts.fit.flagged.length, `${n}: no panel too full`, J(s.facts.fit.overPx));
    const gaps = Object.fromEntries(Object.entries(s.fits).map(([id, f]) => [id, Number(f.minGap.toFixed(1))]));
    check(Object.keys(gaps).length === 4 && Object.values(s.fits).every(f => f.minGap >= FLOOR && !f.overflow.length),
      `${n}: ${FLOOR} px or more between titles in all four full panels (least ${Math.min(...Object.values(gaps))})`, J(gaps));

    const labels = s.marks.filter(m => m.kind === 'study-label'), ticks = s.marks.filter(m => m.kind === 'study-tick');
    const textEnd = Math.max(...s.blocks.map(b => b.textBottom));
    check(labels.length === 2 && labels.every(l => l.left >= 16 && l.right <= l.folds[0] - 16 && l.bottom <= 800.5 && l.top >= textEnd),
      `${n}: named on both sides, clear of the edge, the fold and the text`, J({ labels, textEnd }));
    const at = side => [...new Set(ticks.filter(t => t.page === side).map(t => (t.left + t.right) / 2))].sort((a, b) => a - b);
    const [out, inside] = [at('print-page-1'), at('print-page-2')];
    check(out.length === 2 && inside.length === 2 && ticks.length === 8 && near(out[0], 348, 0.6) && near(out[1], 702, 0.6)
      && out.every((x, i) => near(1056 - x, inside[1 - i], 1.1)), `${n}: ticks on the folds, front and back in line`, J([out, inside]));

    const wanted = ['title', 'author', 'desc'].map(k => familyOf(s[k].font));
    check(J(['title', 'author', 'desc'].map(k => s.fonts.files[k][0])) === J(wanted.map(f => DRAWN_AS[f] || f)), `${n}: the page uses ${wanted.join(', ')}`, J(s.fonts.files));
    const used = [...new Set(wanted)].map(f => ({ f, drawn: s.fonts.drawn.filter(d => d.family === f) }));
    check(used.every(({ drawn }) => drawn.length && drawn.every(d => near(d.width, d.own, 0.1) && Math.abs(d.own - d.fallback) > d.own * 0.01)),
      `${n}: and so does the PDF (${used.map(({ f, drawn }) => `${f}: ${drawn.reduce((sum, d) => sum + d.words, 0)} words`).join(', ')})`, J(s.fonts.drawn));
  }
} catch (err) {
  check(false, 'script error', String(err && err.stack).split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `9.1: ${failures} failed` : '9.1: all checks passed');
process.exit(failures ? 1 : 0);
