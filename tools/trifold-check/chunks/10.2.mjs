#!/usr/bin/env node
/**
 * Chunk 10.2 acceptance: the tour runs in the format the user is in (PLAN.md
 * stage 10). The full tour by its Next button, in both formats, at 1440 and
 * 390 px, from a list that has everything of its own:
 *
 *   1. every step in the user's format, the switch off, its panel inside the
 *      window and its spotlight on screen
 *   2. every number right (12 and 12 / 16 / 20, or 15 and 15 / 18), the
 *      sample list whole (13 titles or 18) and fitting its panels, the
 *      cover drawn at the format's size
 *   3. afterwards the list saves exactly as it was, Undo included
 *   4. leaving half way, and starting at one section, in the tri-fold
 *
 * Saves out/review/10.2-*.png.
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  TOOL_DIR, launchBrowser, listDifferences, loadFullList, openApp, readFitWarning, readTitlePanels, savedList, serveRepo, settle,
  stubTourLookups, takeTour, waitForCoverSize,
} from '../lib.mjs';

const REVIEW = join(TOOL_DIR, 'out', 'review');
mkdirSync(REVIEW, { recursive: true });
const J = JSON.stringify;
const FORMATS = {
  bifold: { titles: 13, covers: 12, counts: '12, 16, or 20', coverW: 3000, header: ['35', '25', '20'], type: ['Georgia 13', 'Calibri 12', 'Calibri 11'], panels: [5, 5, 3] },
  trifold: { titles: 18, covers: 15, counts: '15 or 18', coverW: 1913, header: ['22', '17', '14'], type: ['Oswald 13', 'Oswald 11', 'Source Sans 3 11'], panels: [4, 4, 4, 4, 2] },
};
const { server, origin } = await serveRepo(8808);
const browser = await launchBrowser();
let failures = 0;
const jobs = [];
const section = (name, viewport, format, run) => jobs.push(async () => {
  const out = [];
  const check = (ok, what, why = '') => { if (!ok) failures++; out.push(ok ? `ok   ${name}: ${what}` : `FAIL ${name}: ${what}: ${why}`); };
  const { context, page, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1', viewport });
  try {
    await stubTourLookups(page);
    await loadFullList(page, format);
    await run(page, check, await savedList(page));
    check(!errors.length, 'no page errors', errors.join(' | '));
  } catch (e) { check(false, 'script error', String(e && e.stack).split('\n').slice(0, 5).join(' | ')); }
  await context.close();
  console.log(out.join('\n'));
});
const firstAuthor = page => page.evaluate(() => document.querySelector('#inside-left-panel .author-field').innerText.slice(0, 4));
const switchState = page => page.evaluate(() => [document.getElementById('preview-area').dataset.format, document.querySelector('input[name="booklist-format"]').disabled]);
/** The boxes the tour resets: header sizes, list type and the cover count. */
const boxes = page => page.evaluate(() => ({
  header: [1, 2, 3].map(n => document.getElementById(`line-${n}-size`).value),
  type: ['title', 'author', 'desc'].map(k => {
    const g = document.querySelector(`.export-controls [data-style-group="${k}"]`);
    return `${g.querySelector('.font-select').value.split("'")[1]} ${g.querySelector('.font-size-input').value}`;
  }),
  covers: Number(document.querySelector('input[name="collage-cover-count"]:checked').value),
}));
async function comesBack(page, check, before, format, when) {
  await settle(page, 1200);
  const now = await switchState(page);
  const diff = listDifferences(before, await savedList(page));
  check(!diff.length && J(now) === J([format, false]), `${when} the list saves exactly as before and the switch is on again`, `${J(now)} ${diff.slice(0, 6).join(' | ')}`);
}

for (const [format, f] of Object.entries(FORMATS)) for (const [where, viewport] of [['1440', { width: 1440, height: 900 }], ['390', { width: 390, height: 844 }]]) {
  section(`${format} ${where}`, viewport, format, async (page, check, before) => {
    const seen = {};
    const own = await boxes(page);
    const steps = await takeTour(page, { onStep: async (page, step) => {
      const shot = name => page.screenshot({ path: join(REVIEW, `10.2-${format}-${where}-${name}.png`) });
      if (/Format switch/.test(step.text)) {
        await shot('switch');
        seen.start = await boxes(page);
      }
      if (/load a sample/.test(step.text)) {
        await settle(page, 700);
        await shot('list');
        seen.panels = Object.values(await readTitlePanels(page)).map(p => p.length).filter(Boolean);
        seen.stars = await page.evaluate(() => document.querySelectorAll('.star-button.active').length);
        seen.warning = await readFitWarning(page);
        seen.bare = await page.evaluate(() => Array.from(document.querySelectorAll('#preview-area .list-item[data-is-blank="false"] img')).filter(i => /placehold/.test(i.src)).length);
      }
      if (/This is Classic|here's Tilted/.test(step.text)) {
        await waitForCoverSize(page, f.coverW, 4800);
        await settle(page, 200);
        await shot(/Classic/.test(step.text) ? 'classic' : 'tilted');
        seen.covers = (seen.covers || 0) + 1;
      }
      if (/back cover blurb/.test(step.text)) {
        await settle(page, 300);
        await shot('back');
        seen.blurb = await page.evaluate(() => { const q = document.getElementById('qr-code-text'); return [q.scrollHeight, q.clientHeight]; });
      }
    } });
    const text = steps.map(s => s.text).join('\n');
    const total = steps.length;
    check(total === 36 && steps.every((s, i) => s.counter === `${i + 1} / ${total}`), 'the full tour runs to its end, 36 steps counted without a gap', J(steps.map(s => s.counter)));
    check(steps.every(s => s.format === format && s.switchOff), 'every step is in the user\'s format with the switch off', J(steps.filter(s => s.format !== format || !s.switchOff).map(s => s.counter)));
    const out = steps.filter(s => s.panel[0] < 0 || s.panel[1] < 0 || s.panel[2] > s.win[0] || s.panel[3] > s.win[1]);
    check(!out.length, 'every step\'s panel is inside the window', J(out.map(s => [s.counter, s.panel])));
    const lost = steps.filter(s => s.spot && (s.spot[2] <= 8 || s.spot[3] <= 8 || s.spot[0] >= s.win[0] - 8 || s.spot[1] >= s.win[1] - 8 || s.spot[2] - s.spot[0] < 20 || s.spot[3] - s.spot[1] < 20));
    const none = steps.filter(s => !s.spot).length;
    check(!lost.length && none === (where === '390' ? 2 : 0), 'every spotlight is on screen', `${J(lost.map(s => [s.counter, s.spot]))} ${none} without`);
    const standIns = steps.filter(s => /stand-ins/.test(s.text));
    check(standIns.length <= (format === 'trifold' ? 1 : 0) && standIns.every(s => /This is Classic/.test(s.text)), 'stand-in covers are explained where they first show, on the Classic cover', J(standIns));
    const says = (re, n) => steps.filter(s => re.test(s.text)).length === n;
    check(says(new RegExp(`at least ${f.covers} .*already has ${f.covers} starred`, 'i'), 1) && says(new RegExp(`at least ${f.covers} starred books`), 1) && says(new RegExp(`Pick ${f.counts} covers`), 1),
      `the texts say ${f.covers} stars and ${f.counts} covers`, J(steps.map(s => s.text).filter(t => /at least|Pick /.test(t))));
    check(says(/up to 15 titles.* up to 20\./, 1), 'one step explains the format switch, with 15 and 20 titles');
    const tri = steps.filter(s => /tri-fold|the flap|middle panel|fold the right panel/i.test(s.text)).length;
    check(format === 'trifold' ? tri === 6 && !/12|16 |extra cover/.test(text) : tri === 1, format === 'trifold' ? 'panels, wrapping, the logo and folding are the tri-fold\'s, and nothing says 12, 16 or extra covers' : 'only that step mentions the tri-fold', `${tri}`);
    check(!/[{}—]|undefined/.test(text), 'no unfilled number and no em dash', text.match(/.{20}([{}—]|undefined).{20}/)?.[0]);
    const here = steps.find(s => /Format switch/.test(s.text));
    check(here && here.switchBox && here.spot[0] <= here.switchBox[0] && here.spot[2] >= here.switchBox[2] && (here.panel[3] <= here.switchBox[1] || here.panel[1] >= here.switchBox[3] || here.panel[0] >= here.switchBox[2] || here.panel[2] <= here.switchBox[0]),
      'its spotlight is on the switch and the panel does not cover it', J(here && [here.spot, here.panel, here.switchBox]));
    check(J(seen.panels) === J(f.panels) && seen.stars === f.covers && seen.bare === 0, `the sample list has ${f.titles} titles, ${f.covers} starred, none without a cover`, J(seen));
    check(!seen.warning.shown, 'it fits its panels: no fit warning', J(seen.warning));
    const start = { header: f.header, type: f.type, covers: f.covers };
    check(Object.keys(start).every(k => J(own[k]) !== J(start[k])) && J(seen.start) === J(start),
      `before it, the page starts from the ${format}'s own defaults, not the list's (header ${f.header.join(' / ')}, ${f.type.join(', ')}, ${f.covers} covers)`, `${J(own)} -> ${J(seen.start)}`);
    check(seen.covers === 2, `both covers are drawn, ${f.coverW} x 4800`);
    check(seen.blurb && seen.blurb[0] <= seen.blurb[1] + 1, 'the blurb fits beside the QR code', J(seen.blurb));
    await comesBack(page, check, before, format, 'afterwards');
    const kept = await firstAuthor(page);
    await page.evaluate(() => document.getElementById('btn-undo').click());
    await settle(page, 500);
    const undone = await firstAuthor(page);
    check(kept === 'Por ' && /^By/.test(undone), 'Undo still undoes the last change made before the tour', `${kept} -> ${undone}`);
  });
}

section('tri-fold, in part', { width: 1440, height: 900 }, 'trifold', async (page, check, before) => {
  await takeTour(page, { until: 22 }); // a cover is being drawn
  await page.evaluate(() => document.querySelector('.tour-nav-exit').click());
  await comesBack(page, check, before, 'trifold', 'leaving half way,');
  const steps = await takeTour(page, { section: 'Export & Finish', until: 1 });
  await waitForCoverSize(page, 1913, 4800);
  const panels = Object.values(await readTitlePanels(page)).map(p => p.length);
  check(steps[0].counter === '1 / 4' && J(panels) === '[4,4,4,4,2]', 'started at its last section, the tour has the 18 titles and draws their cover', `${steps[0].counter} ${J(panels)}`);
  await page.keyboard.press('Escape');
  await comesBack(page, check, before, 'trifold', 'left with Escape,');
});

try {
  await Promise.all([0, 1, 2, 3, 4].map(async () => { while (jobs.length) await jobs.shift()(); }));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `10.2: ${failures} FAILED` : '10.2: all checks pass');
process.exit(failures ? 1 : 0);
