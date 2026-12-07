#!/usr/bin/env node
/**
 * Chunk 3.1 acceptance: back panel parity (docs/trifold/SPEC.md sections 2
 * and 5, PLAN.md 3.1).
 *
 *   - the tri-fold back holds its titles, then the QR block, then the logo,
 *     spread evenly: equal gaps between every pair of pieces, the first at
 *     the top padding and the last at the bottom padding
 *   - QR block 306 x 144 with a 120 px code (and its image 120 px, centred),
 *     the blurb ~172 px; logo box 306 x 144
 *   - bottom padding 24 when the QR block or logo is last, 27 when a title
 *     is, for all four QR / logo combinations, on screen and in print mode,
 *     and when the toggles are flipped live
 *   - nothing overflows with every description at the Magic button's
 *     ~293-character ceiling: no piece overlaps the next or is squeezed,
 *     no title's text runs past its block, the last piece ends inside the
 *     bottom padding, the QR block and logo stay inside the content width
 *     and the blurb's text fits. Until 4.2 sizes the tri-fold title block
 *     this holds only with the QR block or logo shown (two or three
 *     titles, wrapping on since 4.1); the four-title case is pinned as
 *     "does not fit yet" (A10)
 *   - the empty blurb's hint fits its box (8 pt on the tri-fold, A11)
 *   - the bifold back keeps its 480 x 144 block, 144 px code, 480 x 144
 *     logo and 24 / 27 padding, also after a switch back from the tri-fold
 */

import {
  SAMPLE_DESCRIPTIONS, bookEntry, launchBrowser, loadBooklist, makeSolidCovers, measureBackPanel,
  openApp, saveBooklist, serveRepo, settle,
} from '../lib.mjs';

let failures = 0;
const check = (ok, what, why = '') => {
  if (ok) console.log(`ok   ${what}`);
  else { failures++; console.log(`FAIL ${what}: ${why}`); }
};

const TRIFOLD = '/index.html?trifold=1';
const LIST_SLOTS = 20;
const TOL = 0.5;
const near = (a, b) => Math.abs(a - b) <= TOL;
// scrollHeight is a whole number of px, so a block 154.98 tall can read
// as text running 1 px past it.
const TOL_TEXT = 1.5;

// SPEC.md sections 2 and 5 (the bifold's are today's).
const SPEC = {
  trifold: { panelWidth: 354, qrBlock: [306, 144], code: 120, blurb: 172, logo: [306, 144], backSlots: 4 },
  bifold: { panelWidth: 528, qrBlock: [480, 144], code: 144, blurb: 322, logo: [480, 144], backSlots: 5 },
};
const PAD = 24;
const PAD_TITLE_LAST = 27;

// The longest sample description: about as long as the Magic button
// writes (its ceiling is ~293 characters), ending in descenders.
const MAX_DESCRIPTION = SAMPLE_DESCRIPTIONS.reduce((a, b) => (b.length > a.length ? b : a));
const BLURB = 'Scan to find every title on this list in the catalog and place a hold.';

const COMBOS = [
  { qr: true, logo: true, label: 'QR and logo' },
  { qr: true, logo: false, label: 'QR only' },
  { qr: false, logo: true, label: 'logo only' },
  { qr: false, logo: false, label: 'neither' },
];
const backElements = combo => (combo.qr ? 1 : 0) + (combo.logo ? 1 : 0);

// A10: the tri-fold block before 4.x (the bifold's 110 px cover beside a
// ~186 px column, no wrapping) was ~213 px tall with a maximum
// description, so three or four of them could not fit the back. 4.1's
// wrapping made three fit (QR only / logo only: ~11 px spare), so those
// are hard checks now; four (neither) is still short (~52 px) with the
// 110 x 132 box, and 4.2's 95 x 114 box turns it into a hard check
// (NOTES.md, "For 4.x").
const PENDING_4X = (run, combo) => run.format === 'trifold' && run.maxDescriptions && backElements(combo) === 0;

const { server, origin } = await serveRepo(8745);
const browser = await launchBrowser();

/** Whether everything on the back fits; `why` lists what does not. */
function fit(m, s) {
  const problems = [];
  const bottomEdge = m.height - m.padding.bottom;
  const last = m.pieces[m.pieces.length - 1];
  m.gaps.forEach((g, i) => { if (g < -TOL) problems.push(`piece ${i + 2} overlaps the one above by ${-g} px`); });
  if (m.pieces[0].top < m.padding.top - TOL) problems.push(`first piece starts at ${m.pieces[0].top}`);
  if (last.bottom > bottomEdge + TOL) problems.push(`last piece ends at ${last.bottom} of ${bottomEdge}`);
  m.pieces.forEach((p, i) => {
    if (p.kind === 'title' && p.contentBottom > p.bottom + TOL_TEXT) problems.push(`title ${i + 1}'s text runs ${(p.contentBottom - p.bottom).toFixed(1)} px past its block`);
    if (p.kind === 'qr' && p.height < s.qrBlock[1] - TOL) problems.push(`QR block squeezed to ${p.height}`);
    if (p.kind === 'logo' && p.height < s.logo[1] - TOL) problems.push(`logo squeezed to ${p.height}`);
    if (p.kind !== 'title' && (p.left < m.padding.left - TOL || p.right > m.width - m.padding.right + TOL)) problems.push(`${p.kind} spills sideways (${p.left}-${p.right})`);
  });
  if (m.qr && m.qr.blurbOverflows) problems.push('QR blurb text overflows');
  // What the pieces need at their natural heights, against what there is.
  const need = m.pieces.reduce((sum, p) => sum + (p.kind === 'title' ? Math.max(p.bottom, p.contentBottom) - p.top
    : p.kind === 'qr' ? s.qrBlock[1] : s.logo[1]), 0);
  const room = bottomEdge - m.padding.top;
  return { ok: !problems.length, why: problems.join('; '), spare: Math.round((room - need) * 10) / 10 };
}

try {
  const { context, page, errors } = await openApp(browser, origin, { path: TRIFOLD, viewport: { width: 1600, height: 2000 } });
  const base = await saveBooklist(page);
  const covers = await makeSolidCovers(page, ['#7a3b2e', '#2e5b7a', '#4a7a2e', '#7a6a2e']);
  const logo = (await makeSolidCovers(page, ['#1f3a5f'], { width: 3000, height: 900 }))[0];

  /** A full list (20 titles) in `format` with the QR block and logo as asked. */
  function listState({ format, qr, logo: showLogo, maxDescriptions }) {
    const state = JSON.parse(JSON.stringify(base));
    state.ui.format = format;
    state.ui.showQr = qr;
    state.ui.showBranding = showLogo;
    state.ui.qrCodeUrl = 'https://example.org/lists/staff-picks';
    state.ui.qrCodeText = BLURB;
    state.images.branding = logo;
    state.images.brandingIsLibraryDefault = false;
    state.books = Array.from({ length: LIST_SLOTS }, (_, i) => ({
      ...bookEntry(i, { cover: covers[i % covers.length] }),
      description: maxDescriptions ? MAX_DESCRIPTION : SAMPLE_DESCRIPTIONS[i % SAMPLE_DESCRIPTIONS.length],
    }));
    return state;
  }

  /** Every check for one measured back panel. */
  function checkBack(m, { format, combo, label, pending }) {
    const s = SPEC[format];
    // The QR block and the logo each take one title's place.
    const titles = s.backSlots - backElements(combo);
    const want = [...Array(titles).fill('title'), ...(combo.qr ? ['qr'] : []), ...(combo.logo ? ['logo'] : [])];
    const kinds = m.pieces.map(p => p.kind);
    check(JSON.stringify(kinds) === JSON.stringify(want),
      `${label}: back holds ${titles} titles, then ${combo.qr ? 'the QR block' : 'no QR block'}, then ${combo.logo ? 'the logo' : 'no logo'}`,
      kinds.join(', '));
    check(near(m.width, s.panelWidth), `${label}: back panel ${s.panelWidth} px wide`, `${m.width}`);

    const lastIsTitle = kinds[kinds.length - 1] === 'title';
    const wantBottom = lastIsTitle ? PAD_TITLE_LAST : PAD;
    check(m.padding.top === PAD && m.padding.left === PAD && m.padding.right === PAD && m.padding.bottom === wantBottom,
      `${label}: padding 24 / 24 / ${wantBottom} (${lastIsTitle ? 'a title' : kinds[kinds.length - 1] === 'qr' ? 'the QR block' : 'the logo'} last)`,
      JSON.stringify(m.padding));

    const f = fit(m, s);
    if (pending) {
      check(!f.ok, `${label}: until 4.x, ${titles} maximum-description titles do not fit yet (short by ${-f.spare} px)`,
        `it fits now (${f.spare} px spare): turn this into the hard check (NOTES.md, For 4.x)`);
      return;
    }
    check(f.ok, `${label}: nothing overflows (${f.spare} px spare)`, f.why);

    if (combo.qr) {
      const q = m.pieces.find(p => p.kind === 'qr');
      check(near(q.width, s.qrBlock[0]) && near(q.height, s.qrBlock[1]), `${label}: QR block ${s.qrBlock[0]} x ${s.qrBlock[1]}`, `${q.width} x ${q.height}`);
      const c = m.qr.codeBox;
      const img = m.qr.codeImage;
      check(near(c.width, s.code) && near(c.height, s.code) && img && near(img.width, s.code) && near(img.height, s.code),
        `${label}: QR code ${s.code} px (box and image)`, `box ${c.width} x ${c.height}, image ${img ? `${img.width} x ${img.height}` : 'none'}`);
      check(near(c.top + c.height / 2, q.top + q.height / 2), `${label}: QR code centred in its block`,
        `code middle ${c.top + c.height / 2}, block middle ${q.top + q.height / 2}`);
      // The block keeps a 1 px transparent border each side.
      check(Math.abs(m.qr.blurb.width - s.blurb) <= 2, `${label}: QR blurb about ${s.blurb} px wide (${m.qr.blurb.width})`, `${m.qr.blurb.width}`);
    }
    if (combo.logo) {
      const l = m.pieces.find(p => p.kind === 'logo');
      check(near(l.width, s.logo[0]) && near(l.height, s.logo[1]), `${label}: logo box ${s.logo[0]} x ${s.logo[1]}`, `${l.width} x ${l.height}`);
    }

    const minGap = Math.min(...m.gaps);
    const maxGap = Math.max(...m.gaps);
    check(maxGap - minGap <= TOL, `${label}: equal gaps between all ${m.pieces.length} pieces (${minGap.toFixed(1)} px)`, m.gaps.join(', '));
    check(near(m.above, 0) && near(m.below, 0), `${label}: first piece at the top padding, last at the bottom padding`,
      `above ${m.above}, below ${m.below}`);
  }

  // Measure at 100 % so rects are exact CSS px.
  await page.evaluate(() => BooklistApp.resetZoom());

  const runs = [
    { format: 'trifold', maxDescriptions: false, tag: 'tri-fold' },
    { format: 'trifold', maxDescriptions: true, tag: 'tri-fold, max descriptions' },
    // After the tri-fold loads above, so this is also the switch back.
    { format: 'bifold', maxDescriptions: false, tag: 'bifold' },
    { format: 'bifold', maxDescriptions: true, tag: 'bifold, max descriptions' },
  ];
  for (const run of runs) {
    for (const [i, combo] of COMBOS.entries()) {
      await loadBooklist(page, listState({ format: run.format, qr: combo.qr, logo: combo.logo, maxDescriptions: run.maxDescriptions }), `${run.format}-${i}.booklist`);
      if (combo.qr) {
        await page.waitForFunction(() => document.querySelector('#qr-code-canvas img')?.src.startsWith('data:'), null, { timeout: 5000 }).catch(() => {});
      }
      await settle(page, 300);
      const format = await page.evaluate(() => document.getElementById('preview-area').dataset.format);
      check(format === run.format, `${run.tag}, ${combo.label}: shows the ${run.format}`, format);
      for (const printMode of [false, true]) {
        const m = await measureBackPanel(page, { printMode });
        checkBack(m, { format: run.format, combo, label: `${run.tag}, ${combo.label}, ${printMode ? 'print mode' : 'screen'}`, pending: PENDING_4X(run, combo) });
      }
    }
  }

  // The empty blurb's hint (#qr-code-text::before, editor only) fits its
  // box: the tri-fold sets it at 8 pt (A11), the bifold keeps the blurb's
  // own size. A pseudo-element has no rect, so a copy is measured.
  const measureHint = () => page.evaluate(() => {
    const blurb = document.getElementById('qr-code-text');
    const cs = window.getComputedStyle(blurb, '::before');
    const copy = document.createElement('div');
    for (const prop of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign']) copy.style[prop] = cs[prop];
    Object.assign(copy.style, { position: 'absolute', left: '-9999px', top: '0', width: `${blurb.clientWidth - 8}px`, whiteSpace: 'normal' });
    copy.textContent = cs.content.replace(/^"|"$/g, '');
    document.body.appendChild(copy);
    const out = { empty: blurb.classList.contains('is-empty'), shows: cs.content !== 'none' && cs.content.length > 2,
      fontSize: cs.fontSize, textHeight: copy.offsetHeight, room: blurb.clientHeight - 8 };
    copy.remove();
    return out;
  });
  for (const [format, size] of [['trifold', `${(8 * 96 / 72).toFixed(4).replace(/0+$/, '')}px`], ['bifold', null]]) {
    const state = listState({ format, qr: true, logo: true, maxDescriptions: false });
    state.ui.qrCodeText = '';
    await loadBooklist(page, state, `hint-${format}.booklist`);
    const h = await measureHint();
    const blurbSize = await page.evaluate(() => window.getComputedStyle(document.getElementById('qr-code-text')).fontSize);
    check(h.empty && h.shows && (size ? Math.abs(parseFloat(h.fontSize) - parseFloat(size)) < 0.05 : h.fontSize === blurbSize),
      `${format}: the empty blurb shows its hint at ${size ? '8 pt' : `the blurb's own size (${blurbSize})`}`, JSON.stringify(h));
    check(h.textHeight <= h.room, `${format}: the empty blurb's hint fits its box (${h.textHeight} of ${h.room} px)`, `${h.textHeight} > ${h.room}`);
  }

  // Toggling live (not through Load) moves the padding both ways.
  await loadBooklist(page, listState({ format: 'trifold', qr: true, logo: true, maxDescriptions: false }), 'live.booklist');
  const toggle = sel => page.evaluate(s => document.querySelector(s).click(), sel);
  await toggle('#toggle-qr-code');
  await toggle('#toggle-branding');
  await settle(page, 300);
  for (const printMode of [false, true]) {
    const m = await measureBackPanel(page, { printMode });
    check(m.padding.bottom === PAD_TITLE_LAST && m.pieces.length === 4 && m.pieces.every(p => p.kind === 'title'),
      `tri-fold: switching QR and logo off shows 4 titles with 27 px bottom padding (${printMode ? 'print mode' : 'screen'})`,
      `${m.pieces.map(p => p.kind).join(', ')}, bottom ${m.padding.bottom}`);
  }
  await toggle('#toggle-branding');
  await settle(page, 300);
  for (const printMode of [false, true]) {
    const m = await measureBackPanel(page, { printMode });
    check(m.padding.bottom === PAD && m.pieces.length === 4 && m.pieces[3].kind === 'logo',
      `tri-fold: switching the logo back on ends the back on it with 24 px bottom padding (${printMode ? 'print mode' : 'screen'})`,
      `${m.pieces.map(p => p.kind).join(', ')}, bottom ${m.padding.bottom}`);
  }

  check(errors.length === 0, 'no page errors', errors.join(' | '));
  await context.close();
} finally {
  await browser.close();
  server.close();
}

if (failures) {
  console.log(`\n3.1: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('\n3.1: all checks passed');
