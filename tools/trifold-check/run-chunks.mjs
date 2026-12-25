#!/usr/bin/env node
/**
 * Run every tri-fold chunk acceptance script (`npm run check:trifold`).
 *
 * Each finished chunk in docs/trifold/PLAN.md leaves a script at
 * chunks/<id>.mjs that checks what it built (2.3.mjs, or CP-B.2.mjs for a
 * checkpoint's change row, which runs after that checkpoint's stage). Running all
 * of them after every chunk means later work can't quietly break earlier
 * work.
 *
 *   node tools/trifold-check/run-chunks.mjs            all chunks, in order
 *   node tools/trifold-check/run-chunks.mjs --only=2.3 one chunk
 *
 * Prints one line per script (the script's last line of output), then a
 * summary. Full output of a failing script is printed so it can be read
 * without a second run.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { TOOL_DIR } from './lib.mjs';

const CHUNK_DIR = join(TOOL_DIR, 'chunks');
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);

// 2.3 sorts as 2, 3. A checkpoint's fix chunk (CP-B.1) runs after the
// stage its checkpoint closes (docs/trifold/PLAN.md): B after stage 4.
const CHECKPOINT_STAGE = { A: 2, B: 4, C: 5, D: 7, E: 8, F: 9, G: 11 };
const sortKey = file => {
  const cp = /^CP-([A-G])\.(\d+)\.mjs$/.exec(file);
  if (cp) return [CHECKPOINT_STAGE[cp[1]], 1000 + Number(cp[2])];
  return file.replace(/\.mjs$/, '').split('.').map(Number);
};
const byId = (a, b) => {
  const [pa, pb] = [sortKey(a), sortKey(b)];
  return (pa[0] - pb[0]) || (pa[1] - pb[1]);
};

const scripts = existsSync(CHUNK_DIR)
  ? readdirSync(CHUNK_DIR).filter(f => /^(\d+|CP-[A-G])\.\d+\.mjs$/.test(f)).sort(byId)
  : [];
const selected = scripts.filter(f => !ONLY || f === `${ONLY}.mjs`);

if (!selected.length) {
  console.log(ONLY ? `trifold check: no script for chunk ${ONLY}` : 'trifold check: no chunk scripts yet (0 checks)');
  process.exit(ONLY ? 1 : 0);
}

let failed = 0;
for (const file of selected) {
  const r = spawnSync(process.execPath, [join(CHUNK_DIR, file)], { encoding: 'utf8', timeout: 600000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim();
  const last = out.split('\n').pop() || '(no output)';
  const id = file.replace(/\.mjs$/, '');
  if (r.status === 0) {
    console.log(`PASS ${id}: ${last}`);
  } else {
    failed++;
    console.log(`FAIL ${id} (exit ${r.status ?? r.signal}):\n${out.split('\n').map(l => '  ' + l).join('\n')}`);
  }
}
console.log(failed ? `trifold check: FAILED, ${selected.length - failed}/${selected.length} chunk scripts pass` : `trifold check: ${selected.length}/${selected.length} chunk scripts pass`);
process.exit(failed ? 1 : 0);
