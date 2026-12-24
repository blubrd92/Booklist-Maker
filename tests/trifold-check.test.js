// The tri-fold check scripts' own guards, the parts that need no browser.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

describe('check:bifold --only', () => {
  it('fails, and says why, when no capture has that name', () => {
    // Answers before it starts a server or a browser, so this is quick.
    const r = spawnSync(process.execPath, ['tools/trifold-check/check.mjs', '--only=no-such-capture'], {
      encoding: 'utf8', timeout: 20000,
    });
    // The message too: a crash, or Playwright missing, also exits 1.
    expect(r.stdout).toContain('no capture\'s name contains "no-such-capture"');
    expect(r.stdout).not.toContain('identical');
    expect(r.status).toBe(1);
  }, 25000);
});
