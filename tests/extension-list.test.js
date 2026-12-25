// Tests for how the extension reads a BiblioCommons list page and loads the
// rest of a long one. They run the real content script (extension/content.js)
// against a stubbed browser API, and ask it what the popup asks.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path) => readFileSync(resolve(__dirname, path), 'utf8');
const savedPage = read('fixtures/bibliocommons-long-list.html');

let onMessage;
let onConnect;
beforeAll(() => {
  globalThis.browser = {
    runtime: {
      onMessage: { addListener: (fn) => { onMessage = fn; } },
      onConnect: { addListener: (fn) => { onConnect = fn; } },
    },
    storage: { local: { get: async (d) => d, remove: async () => {} }, sync: { get: async (d) => d } },
  };
  (0, eval)(read('../extension/content.js'));
});

const readPage = () => {
  let reply;
  onMessage({ type: 'list-page-bibs' }, null, (r) => { reply = r; });
  return reply;
};
const stateNode = () => document.querySelector('[data-iso-key="_0"]');
const editState = (edit) => {
  const state = JSON.parse(stateNode().textContent);
  edit(state.list);
  stateNode().textContent = JSON.stringify(state);
};

describe('extension: titles on a saved list page', () => {
  beforeEach(() => { document.body.innerHTML = savedPage; });

  it('reads the embedded 20 first, then the cards after them', () => {
    const { bibs, ...page } = readPage();
    expect(page).toEqual({ ok: true, firstPage: 20, loaded: 24, total: 100, more: true });
    expect(bibs.slice(0, 2).map((b) => b.title)).toEqual(['My Brilliant Friend', 'The Warmth of Other Suns']);
    expect(bibs.slice(20)).toEqual([
      {
        bibId: 'S113C2165910', title: 'Evicted', subTitle: 'Poverty and Profit in the American City',
        author: 'Desmond, Matthew', callNumber: '339.4 Desmond',
        coverUrl: 'https://www.syndetics.com/index.aspx?isbn=9780000000021&issn=/LC.JPG&client=mnetp&type=xw12',
      },
      // An e-book: the card has a publisher and no call number.
      expect.objectContaining({ title: 'The Years', subTitle: '', author: 'Ernaux, Annie', callNumber: '' }),
      // No cover on the page.
      expect.objectContaining({ title: 'Middlesex', callNumber: 'Fiction Eugenides', coverUrl: '' }),
      expect.objectContaining({ title: 'Heavy', subTitle: 'An American Memoir', callNumber: 'Bio Laymon, K' }),
    ]);
  });

  it('reads the same from a card as from the embedded data, for every title that has both', () => {
    const embedded = readPage().bibs.slice(0, 20);
    editState((list) => { list.items = []; });
    expect(readPage().bibs.slice(0, 20)).toEqual(embedded);
  });

  it('takes a number off a title only on a ranked list', () => {
    editState((list) => { list.items = []; list.list.isRanked = false; });
    expect(readPage().bibs[5].title).toBe('6. 2666');
    editState((list) => { list.list.isRanked = true; });
    expect(readPage().bibs[5].title).toBe('2666');
  });

  it('counts web links but does not offer them, and keeps the order around them', () => {
    const cards = document.querySelectorAll('li.item');
    cards[20].querySelector('.item__title-link').href = 'https://example.org/v2/record/S1C1';
    editState((list) => { Object.assign(list.items[3], { metadataId: null, type: 'web' }); });
    const { bibs, loaded, firstPage } = readPage();
    expect([loaded, bibs.length, firstPage]).toEqual([24, 22, 19]);
    expect(bibs.slice(17).map((b) => b.title)).toEqual(['Say Nothing', 'Erasure', 'The Years', 'Middlesex', 'Heavy']);
  });

  it('offers a title that is on the list twice once, and counts it twice', () => {
    const cards = document.querySelectorAll('li.item');
    cards[22].querySelector('.item__title-link').href = '/v2/record/S113C1931672';
    const { bibs, loaded } = readPage();
    expect([loaded, bibs.length]).toEqual([24, 23]);
  });

  it('says so when a card has no author', () => {
    document.querySelectorAll('li.item')[20].querySelector('.author-link').remove();
    expect(readPage().bibs[20].author).toBe('No author listed');
  });

  it('has nothing to load on a list of 20 or fewer', () => {
    document.querySelector('.pagination').remove();
    [...document.querySelectorAll('li.item')].slice(20).forEach((card) => card.remove());
    editState((list) => { list.pagination = { count: 20, limit: 20, pages: 1, page: 1 }; });
    const { bibs, total, more } = readPage();
    expect([bibs.length, total, more]).toEqual([20, 0, false]);
  });
});

describe('extension: loading the rest of a long list', () => {
  let presses;
  let answer; // what the page does when its button is pressed
  const addCards = (n) => {
    const list = document.querySelector('.items');
    for (let i = 0; i < n; i++) {
      const id = list.children.length;
      list.insertAdjacentHTML('beforeend', `<li class="item" data-key="i${id}"><a class="item__title-link" href="/v2/record/S1C${id}">T${id}</a></li>`);
    }
  };
  const listOf = (total, shown = 20) => {
    document.body.innerHTML = '<script type="application/json" data-iso-key="_0"></script><ol class="items"></ol><button data-key="load-more"></button>';
    addCards(shown);
    stateNode().textContent = JSON.stringify({ list: { items: [], bibsByMetadataId: {}, pagination: { count: total, limit: 20, pages: Math.ceil(total / 20), page: 1 } } });
    presses = [];
    answer = () => setTimeout(() => {
      const left = total - document.querySelectorAll('li.item').length;
      addCards(Math.min(20, left));
      if (left <= 20) document.querySelector('button').remove();
    }, 500);
    document.querySelector('button').addEventListener('click', () => { presses.push(Date.now()); answer(); });
  };
  const connect = () => {
    const reports = [];
    let close;
    onConnect({
      name: 'load-list',
      postMessage: (msg) => reports.push(msg),
      onDisconnect: { addListener: (fn) => { close = fn; } },
      disconnect: () => {},
    });
    return { reports, close: () => close() };
  };
  const last = (port) => { const { state, loaded, total } = port.reports.at(-1); return `${state} ${loaded}/${total}`; };

  // Each test starts well after the last one's presses, which the script remembers.
  let clock = Date.now();
  beforeEach(() => vi.useFakeTimers({ now: (clock += 3600000) }));
  afterEach(() => vi.useRealTimers());

  it('presses until every title is there, one press at a time with a pause', async () => {
    listOf(90);
    const port = connect();
    await vi.advanceTimersByTimeAsync(20000);
    expect(last(port)).toBe('done 90/90');
    expect(port.reports.at(-1).bibs.map((b) => b.title)).toEqual(Array.from({ length: 90 }, (_, i) => `T${i}`));
    expect(presses).toHaveLength(4);
    // Half a second for the page's answer, then a second's rest.
    for (let i = 1; i < presses.length; i++) expect(presses[i] - presses[i - 1]).toBeGreaterThanOrEqual(1500);
  });

  it('carries on from what the user already loaded', async () => {
    listOf(100, 60);
    const port = connect();
    await vi.advanceTimersByTimeAsync(20000);
    expect([last(port), presses.length]).toEqual(['done 100/100', 2]);
  });

  it('stops after 10 presses until asked again', async () => {
    listOf(500);
    const port = connect();
    await vi.advanceTimersByTimeAsync(60000);
    expect([last(port), presses.length]).toEqual(['paused 220/500', 10]);
    const again = connect();
    await vi.advanceTimersByTimeAsync(60000);
    expect([last(again), presses.length]).toEqual(['paused 420/500', 20]);
  });

  it('gives up on a press after 15 seconds, and tries again when asked', async () => {
    listOf(60);
    const works = answer;
    answer = () => {};
    const port = connect();
    await vi.advanceTimersByTimeAsync(14000);
    expect(last(port)).toBe('loading 20/60');
    await vi.advanceTimersByTimeAsync(2000);
    expect([last(port), presses.length]).toEqual(['failed 20/60', 1]);
    answer = works;
    const again = connect();
    await vi.advanceTimersByTimeAsync(10000);
    expect(last(again)).toBe('done 60/60');
  });

  it('stops when the popup closes, and does not press twice for one answer', async () => {
    listOf(100);
    const first = connect();
    await vi.advanceTimersByTimeAsync(100);
    first.close();
    const second = connect();
    await vi.advanceTimersByTimeAsync(300);
    expect(presses).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(300);
    second.close();
    await vi.advanceTimersByTimeAsync(20000);
    expect([presses.length, document.querySelectorAll('li.item').length]).toEqual([1, 40]);
  });

  it('waits for a press the user made on the page just before', async () => {
    listOf(60);
    document.querySelector('button').click();
    await vi.advanceTimersByTimeAsync(100);
    const port = connect();
    await vi.advanceTimersByTimeAsync(300);
    expect(presses).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10000);
    expect([last(port), presses.length]).toEqual(['done 60/60', 2]);
  });

  it('does not take empty cards for an answer', async () => {
    listOf(40);
    answer = () => {
      const list = document.querySelector('.items');
      list.insertAdjacentHTML('beforeend', '<li class="item"></li>'.repeat(20));
      setTimeout(() => {
        list.querySelectorAll('li:empty').forEach((card) => card.remove());
        addCards(20);
        document.querySelector('button').remove();
      }, 5000);
    };
    const port = connect();
    await vi.advanceTimersByTimeAsync(4000);
    expect([last(port), presses.length]).toEqual(['loading 20/40', 1]);
    await vi.advanceTimersByTimeAsync(5000);
    expect([last(port), port.reports.at(-1).bibs.length]).toEqual(['done 40/40', 40]);
  });

  it('gives a missing button time after the last press of a go, too', async () => {
    listOf(500);
    const works = answer;
    const button = document.querySelector('button');
    answer = () => {
      works();
      if (presses.length === 10) { button.remove(); setTimeout(() => document.body.append(button), 3000); }
    };
    const port = connect();
    await vi.advanceTimersByTimeAsync(60000);
    expect(last(port)).toBe('paused 220/500');
  });

  it('says it is stuck when a press takes the button away and brings nothing', async () => {
    listOf(60);
    answer = () => document.querySelector('button').remove();
    const port = connect();
    await vi.advanceTimersByTimeAsync(20000);
    expect(last(port)).toBe('failed 20/60');
    const again = connect();
    await vi.advanceTimersByTimeAsync(2000);
    expect(last(again)).toBe('loading 20/60');
    await vi.advanceTimersByTimeAsync(2000);
    expect(last(again)).toBe('stuck 20/60');
  });

  it('takes a last batch of items without titles for an answer', async () => {
    // Two items of 43 have cards without a title link, one has no card.
    listOf(43, 40);
    answer = () => setTimeout(() => {
      document.querySelector('.items').insertAdjacentHTML('beforeend', '<li class="item">A web page</li>'.repeat(2));
      document.querySelector('button').remove();
    }, 500);
    const port = connect();
    await vi.advanceTimersByTimeAsync(25000);
    expect([last(port), presses.length]).toEqual(['done 42/43', 1]);
  });

  it('is patient when the button goes away during a load, and ends when it stays away', async () => {
    listOf(60);
    const button = document.querySelector('button');
    answer = () => {
      button.remove();
      setTimeout(() => addCards(20), 800);
      if (presses.length === 1) setTimeout(() => document.body.append(button), 3000);
    };
    editState((list) => { list.pagination.count = 61; });
    const port = connect();
    await vi.advanceTimersByTimeAsync(20000);
    expect([last(port), presses.length]).toEqual(['done 60/61', 2]);
  });
});
