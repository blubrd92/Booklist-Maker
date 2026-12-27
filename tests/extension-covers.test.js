// How the extension's background script fetches a cover (extension/background.js),
// against a stubbed browser API and a stubbed network.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path) => readFileSync(resolve(__dirname, '..', path), 'utf8');
const CONTENT_CAFE = 'https://contentcafe2.btol.com/ContentCafe/Jacket.aspx?userID=X&password=X&Value=9780000000002&content=L&Return=1&Type=L';
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];

let onMessage;
beforeAll(() => {
  const event = () => ({ addListener() {} });
  globalThis.browser = {
    runtime: { id: 'us', onStartup: event(), onInstalled: event(), onMessage: { addListener: (fn) => { onMessage = fn; } } },
    storage: { onChanged: event() },
    contextMenus: { onClicked: event() },
  };
  (0, eval)(read('extension/background.js'));
});

const ask = (url) => new Promise((done) => { onMessage({ type: 'fetch-image-as-data-url', url }, { id: 'us' }, done); });
const answer = (bytes, type) => vi.fn(async () => ({
  ok: true, status: 200, headers: new Map(), blob: async () => ({ type, size: bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer }),
}));
const sized = (width, height) => vi.fn(async () => ({ width, height }));

describe('extension: fetching covers', () => {
  beforeEach(() => { globalThis.createImageBitmap = sized(300, 450); });
  afterEach(() => { delete globalThis.fetch; delete globalThis.createImageBitmap; });

  it.each([
    ['Content Cafe', CONTENT_CAFE],
    ['Syndetics', 'https://www.syndetics.com/index.aspx?isbn=9780000000002&issn=/LC.JPG'],
    ['Hoopla', 'https://d2snwnmzyr8jue.cloudfront.hoopladigital.com/x.jpeg'],
  ])('embeds a cover from %s, without cookies', async (_name, url) => {
    globalThis.fetch = answer(JPEG, 'image/jpeg');
    expect(await ask(url)).toEqual({ ok: true, dataUrl: `data:image/jpeg;base64,${btoa(String.fromCharCode(...JPEG))}` });
    expect(fetch).toHaveBeenCalledWith(url, { credentials: 'omit' });
  });

  it('asks no other site, look-alikes included', async () => {
    globalThis.fetch = answer(JPEG, 'image/jpeg');
    for (const url of ['https://example.org/a.jpg', 'https://notbtol.com/a.jpg', 'https://btol.com.example.org/a.jpg', 'https://gateway.bibliocommons.com/a']) {
      expect((await ask(url)).reason).toBe('invalid-url');
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('may fetch from every host it allows', () => {
    const { host_permissions: hosts } = JSON.parse(read('extension/manifest.json'));
    const [, list] = read('extension/background.js').match(/COVER_HOST_SUFFIXES = \[(.*)\]/);
    for (const host of list.match(/[\w.]+/g)) expect(hosts).toContain(`*://*.${host}/*`);
  });

  it('knows an image whose server does not name its type, and still refuses a web page', async () => {
    globalThis.fetch = answer(JPEG, 'text/html');
    expect((await ask(CONTENT_CAFE)).dataUrl).toMatch(/^data:image\/jpeg;/);
    globalThis.fetch = answer([...'<html>'].map((c) => c.charCodeAt(0)), 'text/html');
    expect(await ask(CONTENT_CAFE)).toEqual({ ok: false, reason: 'not-an-image' });
  });

  it('takes a one-pixel image for no cover', async () => {
    globalThis.fetch = answer(JPEG, 'image/jpeg');
    globalThis.createImageBitmap = sized(1, 1);
    expect(await ask(CONTENT_CAFE)).toEqual({ ok: false, reason: 'no-cover' });
  });
});
