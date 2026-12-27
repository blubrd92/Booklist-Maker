// The extension shares no code with the tool, so its First buttons carry
// their own copy of how many titles a booklist holds. These tests are what
// keeps that copy, and the release notes, in step.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path) => readFileSync(resolve(__dirname, '..', path), 'utf8');
// Load config into globalThis (mirrors tests/setup.js behavior)
beforeAll(() => (0, eval)(read('assets/js/config.js')));

const popup = new DOMParser().parseFromString(read('extension/popup/popup.html'), 'text/html');

describe('extension popup: First buttons', () => {
  const groups = [...popup.querySelectorAll('.preset-group')].map((group) => ({
    label: group.getAttribute('aria-label'),
    shown: group.querySelector('.toolbar-label').textContent,
    counts: [...group.querySelectorAll('.first-n-btn')].map((b) => Number(b.dataset.n)),
  }));

  it.each([['Bifold', 'bifold'], ['Tri-fold', 'trifold']])('%s offers what the format holds', (label, format) => {
    const group = groups.find((g) => g.label === label);
    // maxBooks runs from no back elements to two; the buttons run upward.
    expect(group.counts).toEqual([...CONFIG.FORMATS[format].maxBooks].reverse());
    expect(group.shown).toBe(label);
  });

  it('has one group per format', () => {
    expect(groups).toHaveLength(Object.keys(CONFIG.FORMATS).length);
  });

  it('shows and announces the number it selects', () => {
    for (const b of popup.querySelectorAll('.first-n-btn')) {
      expect(b.textContent).toBe(b.dataset.n);
      expect(b.getAttribute('aria-label')).toBe(`Select first ${b.dataset.n} titles`);
      expect(b.title).toBe(b.getAttribute('aria-label'));
    }
  });
});

describe('extension release notes', () => {
  it('has an entry for the version in manifest.json', () => {
    const { version } = JSON.parse(read('extension/manifest.json'));
    expect(read('extension/STORE_LISTING.md')).toContain(`### ${version} (current)`);
  });
});
