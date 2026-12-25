#!/usr/bin/env node
/**
 * Bifold regression check (`npm run check:bifold`).
 *
 * The tri-fold build (docs/trifold/PLAN.md) changes shared code: the title
 * blocks, the panels, the back cover, the collage canvas. The bifold must
 * come out of every chunk exactly as it went in. This script builds two
 * realistic bifold lists in the real app and compares, pixel for pixel,
 * against images committed in baseline/:
 *
 *   - both print pages as the editor shows them           (screen)
 *   - both print pages with print-mode on                 (print)
 *   - both 600 DPI page images the PDF export produces    (pdf, shrunk 4x)
 *   - the front cover drawn in each of the 7 collage looks (cover, 500x800)
 *
 * Usage:
 *   node tools/trifold-check/check.mjs              compare; exit 1 on any difference
 *   node tools/trifold-check/check.mjs --update     rewrite baseline/ (only on purpose!)
 *   node tools/trifold-check/check.mjs --only=pdf   run captures whose name contains "pdf"
 *                                                   (exit 1 when no name does)
 *
 * Differences are written to out/ (gitignored): the new image and a diff
 * with every changed pixel in red. Each run clears the previous run's
 * images there and leaves out/'s folders (the print kit) alone. Output is one line per capture so an
 * agent can read the result cheaply.
 *
 * Baselines are tied to the machine that drew them (Chromium version and
 * the fonts it can reach). See README.md before regenerating.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  REPO_ROOT, TOOL_DIR, COLLAGE_VARIANTS, buildFixture, capturePdf, capturePrintMode,
  captureScreen, comparePng, createCover, frontCoverPng, launchBrowser, openApp, serveRepo,
} from './lib.mjs';

const BASE_DIR = join(TOOL_DIR, 'baseline');
const OUT_DIR = join(TOOL_DIR, 'out');
const args = process.argv.slice(2);
const UPDATE = args.includes('--update');
const ONLY = (args.find(a => a.startsWith('--only=')) || '').slice(7);

/** Two lists that between them reach every bifold back-cover arrangement. */
const FIXTURES = [
  // QR code and logo on: 13 titles, the default arrangement.
  { name: 'full13', titles: 13, qr: true, branding: true, covers: true },
  // Both off: 15 titles, the last one at the bottom of the back cover (27 px buffer).
  { name: 'allbooks15', titles: 15, qr: false, branding: false, covers: false },
];

const wanted = name => !ONLY || name.includes(ONLY);
/** Every capture a fixture makes, by name. */
const captureNames = fx => ['screen', 'print', 'pdf'].flatMap(k => [`${fx.name}-${k}-p1`, `${fx.name}-${k}-p2`])
  .concat(fx.covers ? COLLAGE_VARIANTS.map(v => `${fx.name}-cover-${v.name}`) : []);
/** A pair of page images is taken together, so wanting either page takes both. */
const wantedPages = (fx, kind) => wanted(`${fx.name}-${kind}-p1`) || wanted(`${fx.name}-${kind}-p2`);

async function run() {
  // A mistyped --only must not read as "0/0 identical, all good".
  const names = FIXTURES.flatMap(captureNames);
  if (!names.some(wanted)) {
    console.log(`bifold check: FAILED, no capture's name contains "${ONLY}". Names: ${names.join(', ')}`);
    return 1;
  }
  const { server, origin } = await serveRepo(undefined, { launched: null });
  const browser = await launchBrowser();
  const chromiumVersion = browser.version();
  const captures = {};          // name -> PNG buffer
  const pageErrors = [];

  try {
    for (const fx of FIXTURES) {
      if (!captureNames(fx).some(wanted)) continue;

      const { context, page, errors } = await openApp(browser, origin);
      await buildFixture(page, fx);
      await createCover(page, COLLAGE_VARIANTS[0]);

      if (wantedPages(fx, 'screen')) {
        const s = await captureScreen(page);
        captures[`${fx.name}-screen-p1`] = s['print-page-1'];
        captures[`${fx.name}-screen-p2`] = s['print-page-2'];
      }
      if (wantedPages(fx, 'print')) {
        const s = await capturePrintMode(page);
        captures[`${fx.name}-print-p1`] = s['print-page-1'];
        captures[`${fx.name}-print-p2`] = s['print-page-2'];
      }
      if (wantedPages(fx, 'pdf')) {
        const { pages, pdfBytes } = await capturePdf(page);
        if (pdfBytes.subarray(0, 5).toString() !== '%PDF-' || pdfBytes.length < 100000) {
          throw new Error(`${fx.name}: the exported PDF looks wrong (${pdfBytes.length} bytes)`);
        }
        captures[`${fx.name}-pdf-p1`] = pages['print-page-1'];
        captures[`${fx.name}-pdf-p2`] = pages['print-page-2'];
      }
      if (fx.covers) {
        for (const v of COLLAGE_VARIANTS) {
          const name = `${fx.name}-cover-${v.name}`;
          if (!wanted(name)) continue;
          if (v !== COLLAGE_VARIANTS[0]) await createCover(page, v);
          captures[name] = await frontCoverPng(page);
        }
      }
      pageErrors.push(...errors.map(e => `${fx.name}: ${e}`));
      await context.close();
    }

    if (UPDATE) {
      mkdirSync(BASE_DIR, { recursive: true });
      const manifestPath = join(BASE_DIR, 'manifest.json');
      const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { captures: {} };
      for (const [name, png] of Object.entries(captures)) {
        writeFileSync(join(BASE_DIR, name + '.png'), png);
        manifest.captures[name] = true;
      }
      manifest.chromium = chromiumVersion;
      manifest.note = 'Drawn by tools/trifold-check/check.mjs --update. Do not edit by hand.';
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
      console.log(`baseline: wrote ${Object.keys(captures).length} images to ${relative(REPO_ROOT, BASE_DIR)}/ (Chromium ${chromiumVersion})`);
      if (pageErrors.length) console.log('page errors:\n  ' + pageErrors.join('\n  '));
      return pageErrors.length ? 1 : 0;
    }

    // Compare.
    const manifestPath = join(BASE_DIR, 'manifest.json');
    if (!existsSync(manifestPath)) { console.error('No baseline yet. Run with --update on a known-good bifold.'); return 1; }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (manifest.chromium !== chromiumVersion) {
      console.log(`warning: baseline drawn on Chromium ${manifest.chromium}, this is ${chromiumVersion}. Differences may be the browser, not the code. See README.md.`);
    }
    // Clear only the last run's comparison images (top-level PNGs). The
    // folders beside them (out/print-kit/, chunk scripts' output) are left.
    if (existsSync(OUT_DIR)) {
      for (const e of readdirSync(OUT_DIR, { withFileTypes: true })) {
        if (e.isFile() && e.name.endsWith('.png')) rmSync(join(OUT_DIR, e.name), { force: true });
      }
    }
    const { context, page } = await openApp(browser, origin);
    let failed = 0;
    for (const [name, png] of Object.entries(captures)) {
      const basePath = join(BASE_DIR, name + '.png');
      if (!existsSync(basePath)) { console.log(`NEW  ${name}: no baseline image`); failed++; continue; }
      const r = await comparePng(page, readFileSync(basePath), png);
      if (r.same) { console.log(`ok   ${name}`); continue; }
      failed++;
      mkdirSync(OUT_DIR, { recursive: true });
      writeFileSync(join(OUT_DIR, name + '.png'), png);
      if (r.diffPng) writeFileSync(join(OUT_DIR, name + '.diff.png'), r.diffPng);
      const what = r.sizeMismatch ? `size changed (${r.sizeMismatch})` : `${r.diffPixels} px differ, max delta ${r.maxDelta}`;
      console.log(`DIFF ${name}: ${what} -> ${relative(REPO_ROOT, join(OUT_DIR, name + (r.diffPng ? '.diff.png' : '.png')))}`);
    }
    await context.close();
    const total = Object.keys(captures).length;
    if (pageErrors.length) console.log('page errors (these fail the check too):\n  ' + pageErrors.join('\n  '));
    const ok = total > 0 && !failed && !pageErrors.length;
    console.log(ok ? `bifold check: ${total}/${total} identical` : `bifold check: FAILED, ${total - failed}/${total} identical${pageErrors.length ? `, ${pageErrors.length} page error(s)` : ''}`);
    return ok ? 0 : 1;
  } finally {
    await browser.close();
    server.close();
  }
}

run().then(code => process.exit(code), err => { console.error(err); process.exit(1); });
