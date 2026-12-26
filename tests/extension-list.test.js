// Tests for how the extension reads a BiblioCommons list page and loads the
// next titles of a long one. They run the real content script (extension/content.js)
// against a stubbed browser API, and ask it what the popup asks.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path) => readFileSync(resolve(__dirname, path), 'utf8');
const savedPage = read('fixtures/bibliocommons-long-list.html');

let onMessage;
beforeAll(() => {
  globalThis.browser = {
    runtime: { onMessage: { addListener: (fn) => { onMessage = fn; } } },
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
    expect(page).toEqual({ ok: true, firstPage: 20, loaded: 24, total: 100, batch: 20, state: 'more' });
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

  it('asks Content Cafe for the large cover, whatever size the card shows', () => {
    const base = 'https://contentcafe2.btol.com/ContentCafe/Jacket.aspx?userID=X&password=X&Value=9780000000002';
    const cover = (src) => {
      document.querySelectorAll('li.item')[20].querySelector('img.cp-jacket-cover').src = src;
      return readPage().bibs[20].coverUrl;
    };
    expect(cover(`${base}&content=M&Return=1&Type=M`)).toBe(`${base}&content=L&Return=1&Type=L`);
    expect(cover(`${base}&content=L&Return=1&Type=S`)).toBe(`${base}&content=L&Return=1&Type=L`);
    expect(cover(`${base}&content=L&Return=1&Type=L`)).toBe(`${base}&content=L&Return=1&Type=L`);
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
    const { bibs, total, state } = readPage();
    expect([bibs.length, total, state]).toEqual([20, 0, 'done']);
  });
});

describe('extension: loading the next titles of a long list', () => {
  let presses;
  let answer; // what the page does when its button is pressed
  const button = () => document.querySelector('button');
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
    presses = 0;
    answer = () => setTimeout(() => {
      const left = total - document.querySelectorAll('li.item').length;
      addCards(Math.min(20, left));
      if (left <= 20) button().remove();
    }, 500);
    button().addEventListener('click', () => { presses++; answer(); });
  };
  const brief = ({ state, loaded, total }) => `${state} ${loaded}/${total}`;
  // What the popup's button asks. `now()` is 'waiting' until the reply is in.
  const askForNext = (shown = readPage().loaded) => {
    let reply = null;
    onMessage({ type: 'load-next-titles', shown }, null, (r) => { reply = r; });
    return { now: () => (reply ? brief(reply) : 'waiting'), bibs: () => reply.bibs };
  };
  const wait = (ms) => vi.advanceTimersByTimeAsync(ms);

  // Each test starts well after the last one's presses, which the script remembers.
  let clock = Date.now();
  beforeEach(() => vi.useFakeTimers({ now: (clock += 3600000) }));
  afterEach(() => vi.useRealTimers());

  it('presses once for each request, and never by itself', async () => {
    listOf(50);
    expect(brief(readPage())).toBe('more 20/50');
    await wait(20000);
    expect(presses).toBe(0);
    const first = askForNext();
    await wait(1400);
    expect(first.now()).toBe('waiting'); // its covers get a second
    await wait(300);
    expect(first.now()).toBe('more 40/50');
    await wait(20000);
    expect(presses).toBe(1);
    const second = askForNext();
    await wait(2000);
    expect([second.now(), presses]).toEqual(['done 50/50', 2]);
    expect(second.bibs().map((b) => b.title)).toEqual(Array.from({ length: 50 }, (_, i) => `T${i}`));
    expect(brief(readPage())).toBe('done 50/50');
  });

  it('carries on from what the user already loaded', async () => {
    listOf(100, 60);
    expect(brief(readPage())).toBe('more 60/100');
    const next = askForNext();
    await wait(2000);
    expect([next.now(), presses]).toEqual(['more 80/100', 1]);
  });

  it('gives up on a press after 15 seconds, and tries again when asked', async () => {
    listOf(60);
    const works = answer;
    answer = () => {};
    const first = askForNext();
    await wait(14000);
    expect(first.now()).toBe('waiting');
    await wait(1200);
    expect([first.now(), presses]).toEqual(['failed 20/60', 1]);
    answer = works;
    const again = askForNext();
    await wait(2000);
    expect([again.now(), presses]).toEqual(['more 40/60', 2]);
  });

  it('does not press twice for one answer when the popup is closed and opened again', async () => {
    listOf(100);
    askForNext();
    await wait(100);
    expect(brief(readPage())).toBe('more 20/100');
    const second = askForNext();
    await wait(2000);
    expect([second.now(), presses]).toEqual(['more 40/100', 1]);
  });

  it('waits for a press the user made on the page just before, its button gone meanwhile', async () => {
    listOf(60);
    const works = answer;
    const gone = button();
    answer = () => { gone.remove(); setTimeout(() => { document.body.append(gone); works(); }, 2000); };
    gone.click();
    await wait(100);
    expect(brief(readPage())).toBe('more 20/60');
    const next = askForNext();
    await wait(4000);
    expect([next.now(), presses]).toEqual(['more 40/60', 1]);
  });

  it('hands over titles that came after the 15 seconds without pressing again', async () => {
    listOf(100);
    const works = answer;
    answer = () => setTimeout(works, 16500);
    const first = askForNext();
    await wait(18000);
    expect([first.now(), document.querySelectorAll('li.item').length]).toEqual(['failed 20/100', 40]);
    const again = askForNext(20);
    await wait(1500);
    expect([again.now(), presses]).toEqual(['more 40/100', 1]);
    // From there a press is a press.
    answer = works;
    const next = askForNext(40);
    await wait(2000);
    expect([next.now(), presses]).toEqual(['more 60/100', 2]);
  });

  it('still has more to offer while the titles are in but the button is not back', async () => {
    listOf(100);
    const back = button();
    answer = () => { back.remove(); setTimeout(() => addCards(20), 1000); setTimeout(() => document.body.append(back), 3000); };
    back.click();
    await wait(1500);
    expect(brief(readPage())).toBe('more 40/100');
    const next = askForNext();
    await wait(6000);
    expect([next.now(), presses]).toEqual(['more 60/100', 2]);
  });

  it('presses once when asked twice while the button is missing', async () => {
    listOf(60, 19); // no earlier test pressed at 19
    const late = button();
    late.remove();
    expect(brief(readPage())).toBe('more 19/60');
    const asked = [askForNext(), askForNext()];
    await wait(1000);
    document.body.append(late);
    await wait(3000);
    expect([...asked.map((a) => a.now()), presses]).toEqual(['more 39/60', 'more 39/60', 1]);
  });

  it('offers another try when a button that was never pressed does not come', async () => {
    listOf(60, 18); // see above
    button().remove();
    const next = askForNext();
    await wait(2000);
    expect(next.now()).toBe('waiting');
    await wait(2000);
    expect(next.now()).toBe('failed 18/60');
  });

  it('does not take empty cards for an answer', async () => {
    listOf(40);
    answer = () => {
      const list = document.querySelector('.items');
      list.insertAdjacentHTML('beforeend', '<li class="item"></li>'.repeat(20));
      setTimeout(() => {
        list.querySelectorAll('li:empty').forEach((card) => card.remove());
        addCards(20);
        button().remove();
      }, 5000);
    };
    const next = askForNext();
    await wait(4900);
    expect(next.now()).toBe('waiting');
    await wait(1500);
    expect([next.now(), next.bibs().length, presses]).toEqual(['done 40/40', 40, 1]);
  });

  it('says it is stuck only when a press takes the button away and brings nothing', async () => {
    listOf(60);
    answer = () => button().remove();
    const next = askForNext();
    await wait(14000);
    expect(next.now()).toBe('waiting');
    await wait(1200);
    expect(next.now()).toBe('stuck 20/60');
    expect(brief(readPage())).toBe('stuck 20/60');
  });

  it('takes a last batch of items without titles for an answer', async () => {
    // Two items of 43 have cards without a title link, one has no card.
    listOf(43, 40);
    answer = () => setTimeout(() => {
      document.querySelector('.items').insertAdjacentHTML('beforeend', '<li class="item">A web page</li>'.repeat(2));
      button().remove();
    }, 500);
    const next = askForNext();
    await wait(20000);
    expect([next.now(), presses]).toEqual(['done 42/43', 1]);
  });

  it('waits for a button that comes back after its titles, and ends when it stays away', async () => {
    listOf(60);
    const back = button();
    answer = () => {
      back.remove();
      setTimeout(() => addCards(20), 800);
      if (presses === 1) setTimeout(() => document.body.append(back), 3000);
    };
    editState((list) => { list.pagination.count = 61; });
    const first = askForNext();
    await wait(3500);
    expect(first.now()).toBe('more 40/61');
    const second = askForNext();
    await wait(4000);
    expect(second.now()).toBe('waiting');
    await wait(1500);
    expect([second.now(), presses]).toEqual(['done 60/61', 2]);
    expect(brief(readPage())).toBe('done 60/61');
  });
});
