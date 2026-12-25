#!/usr/bin/env node
/**
 * Checkpoint E, change 1 (PLAN.md CP-E.1; decision A38): two messages.
 *   1. A paste too long for the bifold says how many a tri-fold holds, when
 *      some rows fit and when none do, and stays up long enough to read
 *   2. A tri-fold's PDF message says how to fold it; the bifold's does not
 *   3. Without ?trifold=1 both messages are what they always were
 * Saves the paste message on a computer and a phone:
 * tools/trifold-check/out/review/CP-E.1-paste.png and CP-E.1-paste-phone.png.
 */

import { TOOL_DIR, capturePdf, launchBrowser, openApp, serveRepo, settle } from '../lib.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const REVIEW = join(TOOL_DIR, 'out', 'review');
mkdirSync(REVIEW, { recursive: true });
const ROOM = ' A tri-fold holds up to 20.';
const FOLD = ' Fold the front cover in last, so it ends on top.';
const DONE = 'PDF download started. Print at Default or Actual Size scaling for best quality.';
const FULL = 'No empty title slots. Remove a title first or turn off the QR / branding toggles.';

let failures = 0;
const check = (ok, what, why = '') => {
  if (!ok) failures++;
  console.log(ok ? `ok   ${what}` : `FAIL ${what}: ${why}`);
};

// openApp hides messages to keep them out of screenshots; here they are the subject.
const showMessages = page => page.addStyleTag({ content: 'body #notification-area { display: flex !important; }' });
/** Whether the message is in front, on screen, and its text inside its bar. */
const readable = async page => {
  await page.waitForTimeout(600);
  return page.evaluate(() => {
    const el = document.getElementById('notification-area');
    const bar = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const front = document.elementFromPoint(bar.left + bar.width / 2, bar.top + bar.height / 2) === el;
    const vw = document.documentElement.clientWidth;
    return { ok: front && text.height > 0 && text.top >= bar.top && text.bottom <= bar.bottom && text.left >= 0 && text.right <= vw, front, bar: bar.height, text: text.height };
  });
};
const rows = n => Array.from({ length: n }, (_, i) => `Title ${i + 1}\tAuthor ${i + 1}\tFIC`).join('\n');
const note = page => page.evaluate(() => {
  const el = document.getElementById('notification-area');
  return { text: el.textContent, shown: el.classList.contains('show') };
});
/** Paste n rows into Quick Add and submit; the notice, or the error in the window. */
async function paste(page, n) {
  await page.evaluate(() => document.getElementById('quickAddBtn').click());
  await page.fill('#quick-add-multi-text', rows(n));
  await page.evaluate(() => document.getElementById('quick-add-submit-btn').click());
  await page.waitForTimeout(150);
  return { ...await note(page), error: await page.evaluate(() => { const e = document.getElementById('quick-add-multi-error'); return e.hidden ? '' : e.textContent; }) };
}
const closeQuickAdd = page => page.keyboard.press('Escape');
const pdfMessage = async page => {
  await closeQuickAdd(page);
  await capturePdf(page, { shrink: 16 });
  await page.waitForFunction(() => !document.getElementById('export-pdf-button').disabled);
  return (await note(page)).text;
};
const added = (n, left, room) => `Added ${n} titles. ${left} didn’t fit (no more empty slots).${room} The rows that weren’t added are still in the box.`;

const { server, origin } = await serveRepo(8785);
const browser = await launchBrowser();
try {
  await Promise.all([
    (async () => {
      const { context, page, errors } = await openApp(browser, origin, { path: '/index.html?trifold=1' });
      const max = 13;
      await showMessages(page);
      let got = await paste(page, 18);
      check(got.text === added(max, 18 - max, ROOM), `bifold, 18 pasted: "${got.text}"`, JSON.stringify(got));
      let seen = await readable(page);
      check(seen.ok, 'it is readable, in front of the Quick Add window', JSON.stringify(seen));
      await page.screenshot({ path: join(REVIEW, 'CP-E.1-paste.png') });
      await page.waitForTimeout(6000);
      check((await note(page)).shown, 'the message is still up six seconds later');
      got = await paste(page, 3);
      check(got.error === FULL + ROOM, `a full bifold, 3 more pasted: "${got.error}"`, JSON.stringify(got));
      const bifold = await pdfMessage(page);
      check(bifold === DONE, 'the bifold\'s PDF message is as it was', bifold);
      await page.click('.format-option:has(input[value="trifold"])');
      await settle(page);
      got = await paste(page, 22);
      check(/didn’t fit \(no more empty slots\)\. The rows/.test(got.text), `tri-fold, too many pasted: "${got.text}"`, JSON.stringify(got));
      const tri = await pdfMessage(page);
      check(tri.startsWith(DONE + FOLD), `the tri-fold's PDF message: "${tri}"`, tri);
      const worst = `${DONE}${FOLD} Check the inside left, inside middle and inside right panels before you print. Their text is very tight.`;
      for (const [text, what] of [[tri, 'the PDF message'], [worst, 'the longest PDF message']]) {
        for (const width of [1280, 1024, 800]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(t => BooklistApp.showNotification(t, 'success', true, 9000), text);
          seen = await readable(page);
          check(seen.ok, `${what} fits its bar at ${width} px`, JSON.stringify(seen));
        }
      }
      check(!errors.length, 'no page errors', errors.join(' | '));
      await context.close();
    })(),
    (async () => {
      const { context, page, errors } = await openApp(browser, origin, { path: '/index.html' });
      let got = await paste(page, 18);
      check(/^Added 1[345] titles\. \d didn’t fit \(no more empty slots\)\. The rows that weren’t added are still in the box\.$/.test(got.text), 'without ?trifold=1 the paste message is as it was', got.text);
      got = await paste(page, 3);
      check(got.error === FULL, 'and so is the one for a full list', got.error);
      const done = await pdfMessage(page);
      check(done === DONE, 'and the PDF one', done);
      check(!errors.length, 'no page errors without ?trifold=1', errors.join(' | '));
      await context.close();
    })(),
    (async () => {
      const { context, page } = await openApp(browser, origin, { path: '/index.html?trifold=1', viewport: { width: 390, height: 844 } });
      await showMessages(page);
      const got = await paste(page, 18);
      const seen = await readable(page);
      check(got.text.includes(ROOM) && seen.ok, 'phone: the whole message is readable', JSON.stringify(seen));
      await page.screenshot({ path: join(REVIEW, 'CP-E.1-paste-phone.png') });
      await context.close();
    })(),
  ].map(p => p.catch(err => check(false, 'ran to the end', err.stack))));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `CP-E.1: ${failures} FAILED` : 'CP-E.1: all checks passed');
process.exit(failures ? 1 : 0);
