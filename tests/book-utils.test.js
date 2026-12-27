import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';

// Load config and book-utils into globalThis
beforeAll(() => {
  const configCode = readFileSync(resolve('assets/js/config.js'), 'utf-8');
  (0, eval)(configCode);
  const utilsCode = readFileSync(resolve('assets/js/book-utils.js'), 'utf-8');
  (0, eval)(utilsCode);
});

// Helper: create a minimal book object
function makeBook(overrides = {}) {
  return {
    isBlank: false,
    includeInCollage: true,
    cover_ids: [],
    customCoverData: null,
    currentCoverIndex: 0,
    title: 'Test Book',
    ...overrides,
  };
}

describe('BookUtils.hasValidCover', () => {
  it('returns false for null/undefined', () => {
    expect(globalThis.BookUtils.hasValidCover(null)).toBe(false);
    expect(globalThis.BookUtils.hasValidCover(undefined)).toBe(false);
  });

  it('returns false for book with no covers', () => {
    const book = makeBook({ cover_ids: [], customCoverData: null });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(false);
  });

  it('returns false for book with placeholder custom cover', () => {
    const book = makeBook({ customCoverData: 'https://placehold.co/110x132' });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(false);
  });

  it('returns true for book with Open Library cover IDs', () => {
    const book = makeBook({ cover_ids: [12345] });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(true);
  });

  it('returns true for book with valid custom cover data', () => {
    const book = makeBook({ customCoverData: 'data:image/jpeg;base64,abc123' });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(true);
  });

  it('returns true when both Open Library and custom covers exist', () => {
    const book = makeBook({
      cover_ids: [111],
      customCoverData: 'data:image/png;base64,xyz',
    });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(true);
  });
});

describe('BookUtils.getStarredBooks', () => {
  it('returns empty array for empty booklist', () => {
    expect(globalThis.BookUtils.getStarredBooks([])).toEqual([]);
  });

  it('filters out blank books', () => {
    const books = [
      makeBook({ isBlank: true, includeInCollage: true }),
      makeBook({ isBlank: false, includeInCollage: true, title: 'Real' }),
    ];
    const result = globalThis.BookUtils.getStarredBooks(books);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Real');
  });

  it('filters out unstarred books', () => {
    const books = [
      makeBook({ includeInCollage: false, title: 'Unstarred' }),
      makeBook({ includeInCollage: true, title: 'Starred' }),
    ];
    const result = globalThis.BookUtils.getStarredBooks(books);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Starred');
  });
});

describe('BookUtils.getStarredBooksWithCovers', () => {
  it('only returns starred books that have valid covers', () => {
    const books = [
      makeBook({ includeInCollage: true, cover_ids: [1], title: 'Has cover' }),
      makeBook({ includeInCollage: true, cover_ids: [], title: 'No cover' }),
      makeBook({ includeInCollage: false, cover_ids: [2], title: 'Not starred' }),
    ];
    const result = globalThis.BookUtils.getStarredBooksWithCovers(books);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Has cover');
  });
});

describe('BookUtils.isAtCoverLimit', () => {
  it('returns false when under the limit', () => {
    const books = [makeBook(), makeBook()]; // 2 starred
    const extras = [{ coverData: 'data:...' }]; // 1 extra
    expect(globalThis.BookUtils.isAtCoverLimit(books, extras, 20)).toBe(false);
  });

  it('returns true when at the limit', () => {
    const books = Array(18).fill(null).map(() => makeBook());
    const extras = [{ coverData: 'a' }, { coverData: 'b' }];
    expect(globalThis.BookUtils.isAtCoverLimit(books, extras, 20)).toBe(true);
  });

  it('returns true when over the limit', () => {
    const books = Array(20).fill(null).map(() => makeBook());
    const extras = [{ coverData: 'a' }];
    expect(globalThis.BookUtils.isAtCoverLimit(books, extras, 20)).toBe(true);
  });
});

describe('BookUtils.countTotalCovers', () => {
  it('counts only starred books with valid covers', () => {
    const books = [
      makeBook({ cover_ids: [1] }),       // valid
      makeBook({ cover_ids: [] }),         // no cover
      makeBook({ isBlank: true }),         // blank
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, [], false)).toBe(1);
  });

  it('includes extra covers in extended mode', () => {
    const books = [makeBook({ cover_ids: [1] })];
    const extras = [
      { coverData: 'data:image/jpeg;base64,abc' },
      { coverData: 'data:image/jpeg;base64,def' },
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, true)).toBe(3);
  });

  it('ignores extra covers when not in extended mode', () => {
    const books = [makeBook({ cover_ids: [1] })];
    const extras = [{ coverData: 'data:image/jpeg;base64,abc' }];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, false)).toBe(1);
  });

  it('ignores placeholder extra covers', () => {
    const books = [makeBook({ cover_ids: [1] })];
    const extras = [{ coverData: 'https://placehold.co/300x450' }];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, true)).toBe(1);
  });
});

describe('BookUtils.getRequiredCovers', () => {
  it('returns MAX_COVERS_FOR_COLLAGE in extended mode (legacy boolean true)', () => {
    expect(globalThis.BookUtils.getRequiredCovers(true)).toBe(20);
  });

  it('returns MIN_COVERS_FOR_COLLAGE in standard mode (legacy boolean false)', () => {
    expect(globalThis.BookUtils.getRequiredCovers(false)).toBe(12);
  });

  it('returns 12 when passed numeric 12', () => {
    expect(globalThis.BookUtils.getRequiredCovers(12)).toBe(12);
  });

  it('returns 16 when passed numeric 16', () => {
    expect(globalThis.BookUtils.getRequiredCovers(16)).toBe(16);
  });

  it('returns 20 when passed numeric 20', () => {
    expect(globalThis.BookUtils.getRequiredCovers(20)).toBe(20);
  });

  it('falls back to MIN_COVERS_FOR_COLLAGE for unknown numeric values', () => {
    expect(globalThis.BookUtils.getRequiredCovers(0)).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers(14)).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers(99)).toBe(12);
  });

  it('falls back to MIN_COVERS_FOR_COLLAGE for null / undefined / non-numeric', () => {
    expect(globalThis.BookUtils.getRequiredCovers(null)).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers(undefined)).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers('20')).toBe(12);
  });
});

describe('BookUtils.getCoverUrl', () => {
  it('returns placeholder for falsy coverId', () => {
    expect(globalThis.BookUtils.getCoverUrl(null)).toBe(CONFIG.PLACEHOLDER_NO_COVER_URL);
    expect(globalThis.BookUtils.getCoverUrl('')).toBe(CONFIG.PLACEHOLDER_NO_COVER_URL);
  });

  it('returns placeholder for "placehold" coverId', () => {
    expect(globalThis.BookUtils.getCoverUrl('placehold')).toBe(CONFIG.PLACEHOLDER_NO_COVER_URL);
  });

  it('builds medium URL by default', () => {
    expect(globalThis.BookUtils.getCoverUrl(12345)).toBe(
      'https://covers.openlibrary.org/b/id/12345-M.jpg'
    );
  });

  it('builds URL with specified size', () => {
    expect(globalThis.BookUtils.getCoverUrl(12345, 'L')).toBe(
      'https://covers.openlibrary.org/b/id/12345-L.jpg'
    );
    expect(globalThis.BookUtils.getCoverUrl(12345, 'S')).toBe(
      'https://covers.openlibrary.org/b/id/12345-S.jpg'
    );
  });
});

describe('BookUtils.getBookCoverUrl', () => {
  it('prefers custom cover data over Open Library', () => {
    const book = makeBook({
      cover_ids: [999],
      customCoverData: 'data:image/png;base64,custom',
    });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe('data:image/png;base64,custom');
  });

  it('falls back to Open Library cover', () => {
    const book = makeBook({ cover_ids: [42], currentCoverIndex: 0 });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(
      'https://covers.openlibrary.org/b/id/42-M.jpg'
    );
  });

  it('returns placeholder when no cover available', () => {
    const book = makeBook({ cover_ids: [], customCoverData: null });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(CONFIG.PLACEHOLDER_COLLAGE_COVER_URL);
  });

  it('ignores placeholder custom cover data', () => {
    const book = makeBook({
      cover_ids: [42],
      customCoverData: 'https://placehold.co/110x132',
    });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(
      'https://covers.openlibrary.org/b/id/42-M.jpg'
    );
  });
});

describe('BookUtils.hasEnoughCoversForCollage', () => {
  it('returns true when standard mode has 12+ covers', () => {
    const books = Array(12).fill(null).map(() => makeBook({ cover_ids: [1] }));
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, [], false)).toBe(true);
  });

  it('returns false when standard mode has <12 covers', () => {
    const books = Array(11).fill(null).map(() => makeBook({ cover_ids: [1] }));
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, [], false)).toBe(false);
  });

  it('returns true when extended mode has 20+ covers', () => {
    const books = Array(18).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [
      { coverData: 'data:image/jpeg;base64,a' },
      { coverData: 'data:image/jpeg;base64,b' },
    ];
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, extras, true)).toBe(true);
  });

  it('returns false when extended mode has <20 covers', () => {
    const books = Array(15).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [{ coverData: 'data:image/jpeg;base64,a' }];
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, extras, true)).toBe(false);
  });

  it('returns true when 16-count mode has 16+ covers', () => {
    const books = Array(15).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [{ coverData: 'data:image/jpeg;base64,a' }];
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, extras, 16)).toBe(true);
  });

  it('returns false when 16-count mode has <16 covers', () => {
    const books = Array(13).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [{ coverData: 'data:image/jpeg;base64,a' }];
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, extras, 16)).toBe(false);
  });

  it('returns true when 12-count mode has exactly 12 starred books with covers (extras ignored)', () => {
    const books = Array(12).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [{ coverData: 'data:image/jpeg;base64,a' }];
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, extras, 12)).toBe(true);
  });
});

describe('BookUtils.countTotalCovers (numeric mode)', () => {
  it('counts books only when passed numeric 12', () => {
    const books = Array(12).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [
      { coverData: 'data:image/jpeg;base64,a' },
      { coverData: 'data:image/jpeg;base64,b' },
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, 12)).toBe(12);
  });

  it('counts books + extras when passed numeric 16', () => {
    const books = Array(13).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [
      { coverData: 'data:image/jpeg;base64,a' },
      { coverData: 'data:image/jpeg;base64,b' },
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, 16)).toBe(15);
  });

  it('counts books + extras when passed numeric 20', () => {
    const books = Array(15).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = [
      { coverData: 'data:image/jpeg;base64,a' },
      { coverData: 'data:image/jpeg;base64,b' },
      { coverData: 'data:image/jpeg;base64,c' },
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, 20)).toBe(18);
  });
});

// =============================================================================
// EDGE CASE TESTS (added per audit)
// =============================================================================

describe('BookUtils.hasValidCover edge cases', () => {
  it('returns false for empty cover_ids array AND empty-string customCoverData', () => {
    const book = makeBook({ cover_ids: [], customCoverData: '' });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(false);
  });

  it('returns false when cover_ids is null (nullish array)', () => {
    const book = makeBook({ cover_ids: null, customCoverData: null });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(false);
  });

  it('returns false for custom cover URL containing PLACEHOLD.CO in uppercase', () => {
    // Placeholder detection is now case-insensitive.
    const book = makeBook({ customCoverData: 'https://PLACEHOLD.CO/110x132' });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(false);
  });

  it('returns false for whitespace-only customCoverData', () => {
    // Whitespace-only strings are treated the same as empty.
    const book = makeBook({ customCoverData: '   ' });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(false);
  });

  it('returns false for cover_ids: [0] (no truthy IDs)', () => {
    // hasValidCover now requires at least one truthy cover ID.
    const book = makeBook({ cover_ids: [0] });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(false);
  });

  it('returns true for cover_ids containing at least one truthy ID alongside 0', () => {
    const book = makeBook({ cover_ids: [0, 12345] });
    expect(globalThis.BookUtils.hasValidCover(book)).toBe(true);
  });
});

describe('BookUtils.getStarredBooks edge cases', () => {
  it('returns empty array for empty booklist', () => {
    expect(globalThis.BookUtils.getStarredBooks([])).toEqual([]);
  });

  it('treats missing isBlank (undefined) as not blank', () => {
    const book = { includeInCollage: true, title: 'No isBlank prop' };
    expect(globalThis.BookUtils.getStarredBooks([book])).toHaveLength(1);
  });

  it('treats missing includeInCollage (undefined) as unstarred', () => {
    const book = { isBlank: false, title: 'No starred prop' };
    expect(globalThis.BookUtils.getStarredBooks([book])).toHaveLength(0);
  });

  it('handles mixed truthy/falsy includeInCollage values', () => {
    const books = [
      { isBlank: false, includeInCollage: 1, title: 'truthy 1' },
      { isBlank: false, includeInCollage: 0, title: 'falsy 0' },
      { isBlank: false, includeInCollage: 'yes', title: 'truthy str' },
      { isBlank: false, includeInCollage: '', title: 'falsy str' },
      { isBlank: false, includeInCollage: null, title: 'null' },
      { isBlank: false, includeInCollage: true, title: 'true' },
    ];
    const result = globalThis.BookUtils.getStarredBooks(books);
    expect(result).toHaveLength(3);
    expect(result.map((b) => b.title)).toEqual(['truthy 1', 'truthy str', 'true']);
  });
});

describe('BookUtils.getStarredBooksWithCovers edge cases', () => {
  it('excludes starred books with neither cover_ids nor customCoverData', () => {
    const books = [
      makeBook({ includeInCollage: true, cover_ids: [], customCoverData: null, title: 'bare' }),
    ];
    expect(globalThis.BookUtils.getStarredBooksWithCovers(books)).toEqual([]);
  });

  it('handles mix of starred-with-covers, starred-without, and unstarred-with', () => {
    const books = [
      makeBook({ includeInCollage: true, cover_ids: [1], title: 'A' }),
      makeBook({ includeInCollage: true, cover_ids: [], title: 'B' }),
      makeBook({ includeInCollage: false, cover_ids: [2], title: 'C' }),
      makeBook({ includeInCollage: true, customCoverData: 'data:image/png;base64,xx', title: 'D' }),
      makeBook({ includeInCollage: true, isBlank: true, cover_ids: [3], title: 'E' }),
    ];
    const result = globalThis.BookUtils.getStarredBooksWithCovers(books);
    expect(result.map((b) => b.title)).toEqual(['A', 'D']);
  });
});

describe('BookUtils.isAtCoverLimit edge cases', () => {
  it('returns true exactly at the limit (boundary equality)', () => {
    const books = Array(10).fill(null).map(() => makeBook());
    const extras = [{ coverData: 'a' }, { coverData: 'b' }];
    expect(globalThis.BookUtils.isAtCoverLimit(books, extras, 12)).toBe(true);
  });

  it('returns false one below the limit', () => {
    const books = Array(10).fill(null).map(() => makeBook());
    const extras = [{ coverData: 'a' }];
    expect(globalThis.BookUtils.isAtCoverLimit(books, extras, 12)).toBe(false);
  });

  it('returns true one above the limit', () => {
    const books = Array(11).fill(null).map(() => makeBook());
    const extras = [{ coverData: 'a' }, { coverData: 'b' }];
    expect(globalThis.BookUtils.isAtCoverLimit(books, extras, 12)).toBe(true);
  });

  it('returns false when both arrays empty and max > 0', () => {
    expect(globalThis.BookUtils.isAtCoverLimit([], [], 12)).toBe(false);
  });
});

describe('BookUtils.countTotalCovers edge cases', () => {
  it('does not count starred books that lack a valid cover', () => {
    const books = [
      makeBook({ cover_ids: [1] }),
      makeBook({ cover_ids: [] }),
      makeBook({ cover_ids: [], customCoverData: null }),
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, [], false)).toBe(1);
  });

  it('ignores extras in non-extended mode even when they have valid coverData', () => {
    const books = [makeBook({ cover_ids: [1] })];
    const extras = [
      { coverData: 'data:image/jpeg;base64,abc' },
      { coverData: 'data:image/jpeg;base64,def' },
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, false)).toBe(1);
  });

  it('does not count extras whose coverData contains placehold.co (extended mode)', () => {
    const books = [];
    const extras = [
      { coverData: 'https://placehold.co/300x450' },
      { coverData: 'https://placehold.co/110x132/EAEAEA/333333?text=Upload%20Cover' },
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, true)).toBe(0);
  });

  it('does not count extras with empty or null coverData (extended mode)', () => {
    const books = [];
    const extras = [
      { coverData: '' },
      { coverData: null },
      { coverData: undefined },
    ];
    expect(globalThis.BookUtils.countTotalCovers(books, extras, true)).toBe(0);
  });
});

describe('Cover counts per format', () => {
  const book = (starred, cover = true) => ({ isBlank: false, includeInCollage: starred, customCoverData: cover ? 'data:image/png;base64,x' : null, cover_ids: [] });
  const extras = Array.from({ length: 8 }, () => ({ coverData: 'data:image/png;base64,x' }));

  it('the tri-fold requires its own 15 and 18, from the list alone', () => {
    const books = Array.from({ length: 20 }, (_, i) => book(i < 14));
    for (const count of [15, 18]) {
      expect(BookUtils.getRequiredCovers(count)).toBe(count);
      expect(BookUtils.countUsesExtraCovers(count)).toBe(false);
      expect(BookUtils.countTotalCovers(books, extras, count)).toBe(14);
      expect(BookUtils.hasEnoughCoversForCollage(books, extras, count)).toBe(false);
    }
    books[14].includeInCollage = true;
    expect(BookUtils.hasEnoughCoversForCollage(books, [], 15)).toBe(true);
    expect(BookUtils.hasEnoughCoversForCollage(books, extras, 18)).toBe(false);
  });

  it('extra covers belong to 16 and 20 only', () => {
    expect([12, 15, 16, 17, 18, 20, 24].filter(BookUtils.countUsesExtraCovers)).toEqual([16, 20]);
  });

  it('placeExtraCovers gives starred titles past 12 their places first', () => {
    const place = (starred, added, room) => BookUtils.placeExtraCovers({ starred, added, room });
    expect(place(12, 8, 8)).toEqual({ fromList: 0, used: 8, waiting: 0, crowdedOut: 0 });
    expect(place(15, 8, 8)).toEqual({ fromList: 3, used: 5, waiting: 3, crowdedOut: 3 });
    expect(place(15, 5, 8)).toEqual({ fromList: 3, used: 5, waiting: 0, crowdedOut: 0 });
    // 20 picked down to 16: too little room, whatever the stars.
    expect(place(12, 8, 4)).toEqual({ fromList: 0, used: 4, waiting: 4, crowdedOut: 0 });
    expect(place(15, 8, 4)).toEqual({ fromList: 3, used: 1, waiting: 7, crowdedOut: 3 });
    // No grid: nothing is out of place.
    expect(place(18, 8, 0)).toEqual({ fromList: 0, used: 0, waiting: 8, crowdedOut: 0 });
  });

  it('formatCrowdedExtrasNotice counts the covers left out by stars', () => {
    const say = (starred, added, room) => BookUtils.formatCrowdedExtrasNotice({ ...BookUtils.placeExtraCovers({ starred, added, room }), starred });
    expect(say(15, 8, 8)).toBe('3 of your added covers don\'t fit beside 15 starred titles. They\'re kept: unstar titles to use them.');
    expect(say(13, 8, 8)).toBe('1 of your added covers doesn\'t fit beside 13 starred titles. It\'s kept: unstar a title to use it.');
    expect(say(15, 8, 4)).toBe('7 of your added covers don\'t fit beside 15 starred titles. They\'re kept: unstar titles to use more of them.');
    expect(say(12, 8, 4)).toBe('');
    expect(say(15, 8, 0)).toBe('');
  });

  it('readCoverCounts reads each format\'s own count, with defaults', () => {
    expect(BookUtils.readCoverCounts(null)).toEqual({ bifold: 12, trifold: 15 });
    expect(BookUtils.readCoverCounts({ collageCoverCount: 20, collageCoverCountTrifold: 18 })).toEqual({ bifold: 20, trifold: 18 });
    expect(BookUtils.readCoverCounts({ collageCoverCount: 16 })).toEqual({ bifold: 16, trifold: 15 });
    // One format's count is not the other's, and junk is nobody's.
    expect(BookUtils.readCoverCounts({ collageCoverCount: 18, collageCoverCountTrifold: 20 })).toEqual({ bifold: 12, trifold: 15 });
    expect(BookUtils.readCoverCounts({ collageCoverCount: '16', collageCoverCountTrifold: '18' })).toEqual({ bifold: 12, trifold: 15 });
  });

  it('readCoverCounts still reads the older boolean', () => {
    expect(BookUtils.readCoverCounts({ extendedCollageMode: true }).bifold).toBe(20);
    expect(BookUtils.readCoverCounts({ extendedCollageMode: false }).bifold).toBe(12);
    expect(BookUtils.readCoverCounts({ extendedCollageMode: true, collageCoverCount: 16 }).bifold).toBe(16);
  });

  describe('cover header sizes per format', () => {
    const START = [40, 35, 25, 20];
    const NONE = [null, null, null, null];
    const sizes = (bifold, own = NONE, format = 'trifold') => BookUtils.getHeaderSizes(format, bifold, own);

    it('the bifold shows its own sizes, the tri-fold its starting sizes', () => {
      expect(sizes([60, 12, 25.5, 20], [1, 2, 3, 4], 'bifold')).toEqual([60, 12, 25.5, 20]);
      expect(sizes(START)).toEqual([20, 22, 17, 14]);
    });

    it('a size changed on the bifold is followed in proportion', () => {
      expect(sizes([60, 50, 30, 18])).toEqual([30, 31, 20, 13]);
    });

    it('a followed size stops at the boxes\' 8 pt, or at the bifold\'s own if that is smaller', () => {
      expect(sizes([14, 12, 9, 6])).toEqual([8, 8, 8, 6]);
    });

    it('an emptied bifold box counts as its starting size', () => {
      expect(sizes([NaN, 0, null, undefined])).toEqual([20, 22, 17, 14]);
    });

    it('a size typed on the tri-fold is its own, whatever the bifold does', () => {
      expect(sizes([60, 50, 30, 18], [null, 28, null, null])).toEqual([30, 28, 20, 13]);
    });

    it('pickOwnHeaderSizes keeps only what was typed there', () => {
      const pick = (own, shown) => BookUtils.pickOwnHeaderSizes('trifold', START, own, shown);
      expect(pick(NONE, [20, 22, 17, 14])).toEqual(NONE);
      expect(pick(NONE, [20, 28, 17, 4])).toEqual([null, 28, null, 4]);
      expect(pick([null, 28, null, null], [20, NaN, 17, 14])).toEqual(NONE); // emptied
      expect(pick([null, 28, null, null], [20, 22, 17, 14])).toEqual(NONE); // typed back
      expect(pick([null, 22, null, null], [20, 22, 17, 14])).toEqual([null, 22, null, null]); // already its own
    });

    it('readOwnHeaderSizes takes sizes only, and a file without any follows', () => {
      expect(BookUtils.readOwnHeaderSizes(undefined)).toEqual(NONE);
      expect(BookUtils.readOwnHeaderSizes({ simple: 24, lines: [null, 30] })).toEqual([24, null, 30, null]);
      expect(BookUtils.readOwnHeaderSizes({ simple: '24', lines: [0, -3, NaN] })).toEqual(NONE);
      expect(BookUtils.readOwnHeaderSizes({ simple: null, lines: 'x' })).toEqual(NONE);
    });
  });

  describe('list text styles per format', () => {
    const OSWALD = "'Oswald', sans-serif", LATO = "'Lato', sans-serif";
    const NONE = { title: {}, author: {}, desc: {} };
    const start = () => structuredClone(CONFIG.FORMATS.bifold.listStyles);
    /** The bifold's starting styles with some changed. */
    const bifold = (changes = {}) => {
      const styles = start();
      Object.entries(changes).forEach(([key, change]) => Object.assign(styles[key], change));
      return styles;
    };
    const styles = (base, own = NONE, format = 'trifold') => BookUtils.getListStyles(format, base, own);
    const pick = (base, own, shown) => BookUtils.pickOwnListStyles('trifold', base, own, shown);

    it('untouched, each format shows its own starting styles', () => {
      expect(styles(start(), NONE, 'bifold')).toEqual(CONFIG.FORMATS.bifold.listStyles);
      expect(styles(start())).toEqual(CONFIG.FORMATS.trifold.listStyles);
    });

    it('the bifold shows exactly what it is given, the tri-fold\'s never reach it', () => {
      const base = bifold({ title: { font: '', sizePt: NaN, bold: true } });
      expect(styles(base, { ...NONE, title: { sizePt: 20, font: LATO } }, 'bifold')).toEqual(base);
    });

    it('font, color, bold and italic changed on the bifold carry; its size does not', () => {
      const shown = styles(bifold({ author: { font: LATO, sizePt: 15, color: '#aa0000', bold: false, italic: true } }));
      expect(shown.author).toEqual({ font: LATO, sizePt: CONFIG.FORMATS.trifold.listStyles.author.sizePt, color: '#aa0000', bold: false, italic: true });
      expect(shown.title).toEqual(CONFIG.FORMATS.trifold.listStyles.title);
    });

    it('what was set on the tri-fold wins over what carries', () => {
      const own = { ...NONE, title: { font: OSWALD, sizePt: 12 } };
      expect(styles(bifold({ title: { font: LATO, color: '#aa0000' } }), own).title).toMatchObject({ font: OSWALD, sizePt: 12, color: '#aa0000' });
    });

    it('a font the box could not show (an emptied select) does not carry', () => {
      expect(styles(bifold({ title: { font: '' } })).title.font).toBe(CONFIG.FORMATS.trifold.listStyles.title.font);
    });

    it('with starting styles of the tri-fold\'s own, only a change on the bifold replaces them', () => {
      const target = CONFIG.FORMATS.trifold;
      const kept = target.listStyles;
      target.listStyles = { ...start(), author: { font: OSWALD, sizePt: 11, color: '#000000', bold: false, italic: false } };
      try {
        expect(styles(start()).author).toEqual({ font: OSWALD, sizePt: 11, color: '#000000', bold: false, italic: false });
        expect(styles(bifold({ author: { font: LATO, sizePt: 14 } })).author).toMatchObject({ font: LATO, sizePt: 11, bold: false });
        // Bold is the bifold's start here and not the tri-fold's: turned on there, it is the tri-fold's own.
        const shown = styles(start());
        shown.author.bold = true;
        expect(pick(start(), NONE, shown)).toEqual({ ...NONE, author: { bold: true } });
      } finally {
        target.listStyles = kept;
      }
    });

    it('pickOwnListStyles keeps only what was set there', () => {
      const shown = (changes = {}) => {
        const s = structuredClone(CONFIG.FORMATS.trifold.listStyles);
        Object.assign(s.desc, changes);
        return s;
      };
      const own = { ...NONE, desc: { sizePt: 10 } };
      expect(pick(start(), NONE, shown())).toEqual(NONE);
      expect(pick(start(), NONE, shown({ sizePt: 10, italic: true }))).toEqual({ ...NONE, desc: { sizePt: 10, italic: true } });
      expect(pick(start(), own, shown({ sizePt: NaN }))).toEqual(NONE); // emptied
      expect(pick(start(), own, shown())).toEqual(NONE); // set back
    });

    it('pickOwnListStyles keeps a value set there after the bifold comes to match it', () => {
      const own = { ...NONE, title: { font: LATO } };
      const base = bifold({ title: { font: LATO } });
      expect(pick(base, own, styles(base, own))).toEqual(own);
    });

    it('readOwnListStyles takes only what the boxes can show, and a file without any follows', () => {
      const read = BookUtils.readOwnListStyles;
      [undefined, null, 'x', 7, [], { title: null, desc: 'x' }].forEach((v) => expect(read(v)).toEqual(NONE));
      const own = { title: { font: LATO, sizePt: 12.5 }, author: { bold: false }, desc: { color: '#aa0000', italic: true } };
      expect(read(own)).toEqual(own);
      expect(read({ title: { font: "'Nope', serif", sizePt: '12', color: 'red', bold: 1, italic: null, extra: 2 }, desc: { sizePt: 0, color: '#AA00Bb' }, qr: { sizePt: 9 } }))
        .toEqual({ ...NONE, desc: { color: '#aa00bb' } });
    });
  });

  it('getRestoredStarLimit caps states from before the tri-fold count and no others', () => {
    expect(BookUtils.getRestoredStarLimit(undefined)).toBe(12);
    expect(BookUtils.getRestoredStarLimit({ collageCoverCount: 12 })).toBe(12);
    expect(BookUtils.getRestoredStarLimit({ collageCoverCount: 16, format: 'bifold' })).toBe(15);
    expect(BookUtils.getRestoredStarLimit({ extendedCollageMode: true })).toBe(15);
    expect(BookUtils.getRestoredStarLimit({ collageCoverCount: 12, format: 'trifold' })).toBe(Infinity);
    expect(BookUtils.getRestoredStarLimit({ collageCoverCount: 12, collageCoverCountTrifold: 15 })).toBe(Infinity);
  });

  it('pickAutoStars fills up to the limit from the top and keeps the stars there are', () => {
    // 1-5 unstarred (3 without a cover), 6-20 starred.
    const books = Array.from({ length: 20 }, (_, i) => book(i >= 5, i !== 2));
    expect(BookUtils.pickAutoStars(books, 18)).toEqual([books[0], books[1], books[3]]);
    expect(BookUtils.pickAutoStars(books, 15)).toEqual([]);
    expect(BookUtils.pickAutoStars([{ ...book(false), isBlank: true }, book(false, false)], 15)).toEqual([]);
  });

  it('pickSwitchStars stars the next covers after the last star, and never touches the first ones', () => {
    const list = (stars, n = 20, noCover = []) => Array.from({ length: n }, (_, i) => book(stars.includes(i + 1), !noCover.includes(i + 1)));
    const upTo = n => Array.from({ length: n }, (_, i) => i + 1);
    const picked = (books, needed = 15) => BookUtils.pickSwitchStars(books, needed, 12).map(b => books.indexOf(b) + 1);
    expect(picked(list(upTo(12)))).toEqual([13, 14, 15]);
    expect(picked(list(upTo(12)), 18)).toEqual([13, 14, 15, 16, 17, 18]);
    expect(picked(list(upTo(12), 20, [13, 15]))).toEqual([14, 16, 17]);
    expect(picked(list(upTo(12), 13))).toEqual([13]); // as many as there are
    expect(picked(list([1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13], 15))).toEqual([14, 15]); // 5 was unstarred on purpose
    expect(picked(list(upTo(11)))).toEqual([]);
    expect(picked(list(upTo(12), 20, [12]))).toEqual([]); // 11 covers: no full cover yet
    expect(picked(list(upTo(15)))).toEqual([]);
    expect(picked(list(upTo(16)))).toEqual([]);
    const blanks = list(upTo(12)); blanks[12].isBlank = true;
    expect(picked(blanks)).toEqual([14, 15, 16]);
  });

  it('formatSwitchStarsNotice says how many, or nothing', () => {
    expect(BookUtils.formatSwitchStarsNotice('trifold', 3)).toBe('Starred the next 3 titles for the tri-fold\'s front cover.');
    expect(BookUtils.formatSwitchStarsNotice('trifold', 1)).toBe('Starred the next title for the tri-fold\'s front cover.');
    expect(BookUtils.formatSwitchStarsNotice('trifold', 0)).toBe('');
  });

  it('getClassicGrid holds each count exactly (SPEC.md 7: 3 x 5 and 3 x 6); only 18 narrows its sides (A31)', () => {
    expect(BookUtils.getClassicGrid(15)).toEqual({ cols: 3, rows: 5, sideShare: 1 });
    expect(BookUtils.getClassicGrid(18)).toEqual({ cols: 3, rows: 6, sideShare: 0.6 });
    expect(BookUtils.getClassicGrid(12)).toEqual({ cols: 3, rows: 4, sideShare: 1 });
    expect(BookUtils.getClassicGrid(16)).toEqual({ cols: 4, rows: 4, sideShare: 1 });
    expect(BookUtils.getClassicGrid(20)).toEqual({ cols: 4, rows: 5, sideShare: 1 });
    expect(BookUtils.getClassicGrid(7)).toEqual({ cols: 3, rows: 4, sideShare: 1 });
  });
});

describe('BookUtils.getRequiredCovers edge cases', () => {
  // The function now strictly accepts either a boolean (legacy) or a
  // cover count some format offers. Anything else falls
  // back to MIN_COVERS_FOR_COLLAGE so a buggy caller can't accidentally
  // request a 20-cover collage by passing junk.
  it('returns MIN for non-boolean truthy values that are not allowed counts', () => {
    expect(globalThis.BookUtils.getRequiredCovers(1)).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers('yes')).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers({})).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers([])).toBe(12);
  });

  it('returns MIN for falsy non-boolean values', () => {
    expect(globalThis.BookUtils.getRequiredCovers(0)).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers('')).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers(null)).toBe(12);
    expect(globalThis.BookUtils.getRequiredCovers(undefined)).toBe(12);
  });
});

describe('BookUtils.getCoverUrl edge cases', () => {
  it('returns placeholder for coverId === 0 (falsy number, by design)', () => {
    // 0 is falsy so the !coverId branch returns the placeholder.
    // Open Library cover IDs are positive, so this is unlikely in practice.
    expect(globalThis.BookUtils.getCoverUrl(0)).toBe(CONFIG.PLACEHOLDER_NO_COVER_URL);
  });

  it('builds URL when coverId is a numeric string', () => {
    expect(globalThis.BookUtils.getCoverUrl('12345')).toBe(
      'https://covers.openlibrary.org/b/id/12345-M.jpg'
    );
  });

  it('returns placeholder for null coverId', () => {
    expect(globalThis.BookUtils.getCoverUrl(null)).toBe(CONFIG.PLACEHOLDER_NO_COVER_URL);
  });

  it('returns placeholder for undefined coverId', () => {
    expect(globalThis.BookUtils.getCoverUrl(undefined)).toBe(CONFIG.PLACEHOLDER_NO_COVER_URL);
  });

  it('falls back to M for invalid size parameters', () => {
    // Only 'S', 'M', 'L' are valid Open Library cover sizes; anything else
    // defaults to 'M'.
    expect(globalThis.BookUtils.getCoverUrl(12345, 'X')).toBe(
      'https://covers.openlibrary.org/b/id/12345-M.jpg'
    );
    expect(globalThis.BookUtils.getCoverUrl(12345, 's')).toBe(
      'https://covers.openlibrary.org/b/id/12345-M.jpg'
    );
    expect(globalThis.BookUtils.getCoverUrl(12345, null)).toBe(
      'https://covers.openlibrary.org/b/id/12345-M.jpg'
    );
    expect(globalThis.BookUtils.getCoverUrl(12345, 123)).toBe(
      'https://covers.openlibrary.org/b/id/12345-M.jpg'
    );
  });
});

describe('BookUtils.getBookCoverUrl edge cases', () => {
  it('clamps currentCoverIndex beyond cover_ids length to 0', () => {
    // Out-of-range index now falls back to the first cover.
    const book = makeBook({ cover_ids: [42], currentCoverIndex: 5 });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(
      'https://covers.openlibrary.org/b/id/42-M.jpg'
    );
  });

  it('clamps negative currentCoverIndex to 0', () => {
    // Negative index now falls back to the first cover.
    const book = makeBook({ cover_ids: [42], currentCoverIndex: -1 });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(
      'https://covers.openlibrary.org/b/id/42-M.jpg'
    );
  });

  it('uses index 0 when currentCoverIndex is undefined', () => {
    const book = makeBook({ cover_ids: [42], currentCoverIndex: undefined });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(
      'https://covers.openlibrary.org/b/id/42-M.jpg'
    );
  });

  it('falls back to Open Library when custom cover is an uppercase PLACEHOLD.CO URL', () => {
    // Placeholder detection is case-insensitive, so uppercase placeholder URLs
    // are correctly ignored and the Open Library fallback is used.
    const book = makeBook({
      cover_ids: [42],
      customCoverData: 'https://PLACEHOLD.CO/110x132',
    });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(
      'https://covers.openlibrary.org/b/id/42-M.jpg'
    );
  });

  it('falls back to Open Library when custom cover is whitespace only', () => {
    const book = makeBook({
      cover_ids: [42],
      customCoverData: '   ',
    });
    expect(globalThis.BookUtils.getBookCoverUrl(book)).toBe(
      'https://covers.openlibrary.org/b/id/42-M.jpg'
    );
  });
});

describe('BookUtils.hasEnoughCoversForCollage edge cases', () => {
  it('standard mode: exactly 12 starred books with covers is enough', () => {
    const books = Array(12).fill(null).map(() => makeBook({ cover_ids: [1] }));
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, [], false)).toBe(true);
  });

  it('standard mode: 11 starred-with-covers + 1 unstarred-with-cover is not enough', () => {
    const books = [
      ...Array(11).fill(null).map(() => makeBook({ cover_ids: [1] })),
      makeBook({ includeInCollage: false, cover_ids: [2] }),
    ];
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, [], false)).toBe(false);
  });

  it('extended mode: exactly 20 covers via 12 starred + 8 extras is enough', () => {
    const books = Array(12).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = Array(8).fill(null).map((_, i) => ({
      coverData: 'data:image/jpeg;base64,extra' + i,
    }));
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, extras, true)).toBe(true);
  });

  it('extended mode: 12 starred + 7 extras (total 19) is not enough', () => {
    const books = Array(12).fill(null).map(() => makeBook({ cover_ids: [1] }));
    const extras = Array(7).fill(null).map((_, i) => ({
      coverData: 'data:image/jpeg;base64,extra' + i,
    }));
    expect(globalThis.BookUtils.hasEnoughCoversForCollage(books, extras, true)).toBe(false);
  });

  it('zero books and zero extras is not enough in standard mode', () => {
    expect(globalThis.BookUtils.hasEnoughCoversForCollage([], [], false)).toBe(false);
  });

  it('zero books and zero extras is not enough in extended mode', () => {
    expect(globalThis.BookUtils.hasEnoughCoversForCollage([], [], true)).toBe(false);
  });
});

describe('BookUtils.flipAuthorName', () => {
  it('returns empty string for empty/null input', () => {
    expect(globalThis.BookUtils.flipAuthorName('')).toBe('');
    expect(globalThis.BookUtils.flipAuthorName(null)).toBe('');
    expect(globalThis.BookUtils.flipAuthorName(undefined)).toBe('');
  });

  it('returns the trimmed name unchanged when there is no comma', () => {
    expect(globalThis.BookUtils.flipAuthorName('Terry Pratchett')).toBe('Terry Pratchett');
    expect(globalThis.BookUtils.flipAuthorName('  Madonna  ')).toBe('Madonna');
  });

  it('flips "Last, First" to "First Last" on single comma', () => {
    expect(globalThis.BookUtils.flipAuthorName('Pratchett, Terry')).toBe('Terry Pratchett');
  });

  it('flips multi-word first names / initials', () => {
    expect(globalThis.BookUtils.flipAuthorName('Tolkien, J.R.R.')).toBe('J.R.R. Tolkien');
    expect(globalThis.BookUtils.flipAuthorName('Smith, Mary Jane')).toBe('Mary Jane Smith');
  });

  it('leaves multi-comma names alone (multi-author / suffix ambiguity)', () => {
    expect(globalThis.BookUtils.flipAuthorName('Smith, John, and Doe, Jane')).toBe('Smith, John, and Doe, Jane');
    expect(globalThis.BookUtils.flipAuthorName('Smith, John, Jr.')).toBe('Smith, John, Jr.');
  });

  it('returns trimmed input when one half of the comma is empty', () => {
    expect(globalThis.BookUtils.flipAuthorName(', Terry')).toBe(', Terry');
    expect(globalThis.BookUtils.flipAuthorName('Pratchett,')).toBe('Pratchett,');
  });

  it('trims whitespace inside and around the result', () => {
    expect(globalThis.BookUtils.flipAuthorName('  Pratchett ,  Terry  ')).toBe('Terry Pratchett');
  });
});

describe('BookUtils.toTitleCase', () => {
  it('returns empty string for empty/null input', () => {
    expect(globalThis.BookUtils.toTitleCase('')).toBe('');
    expect(globalThis.BookUtils.toTitleCase(null)).toBe('');
    expect(globalThis.BookUtils.toTitleCase(undefined)).toBe('');
  });

  it('capitalizes the first letter of each major word', () => {
    expect(globalThis.BookUtils.toTitleCase('the great gatsby')).toBe('The Great Gatsby');
    expect(globalThis.BookUtils.toTitleCase('a brief history of time')).toBe('A Brief History of Time');
  });

  it('lowercases minor words when not first or last', () => {
    expect(globalThis.BookUtils.toTitleCase('the lord of the rings')).toBe('The Lord of the Rings');
    expect(globalThis.BookUtils.toTitleCase('to kill a mockingbird')).toBe('To Kill a Mockingbird');
  });

  it('always capitalizes the first and last words even if they are minor', () => {
    expect(globalThis.BookUtils.toTitleCase('a tale of two cities')).toBe('A Tale of Two Cities');
    expect(globalThis.BookUtils.toTitleCase('the cat in the hat')).toBe('The Cat in the Hat');
    // Last word is "the" — must still capitalize.
    expect(globalThis.BookUtils.toTitleCase('what comes after the')).toBe('What Comes After The');
  });

  it('preserves all-uppercase acronyms of length 2+', () => {
    expect(globalThis.BookUtils.toTitleCase('the USA today')).toBe('The USA Today');
    expect(globalThis.BookUtils.toTitleCase('NASA history')).toBe('NASA History');
    // Mixed-case stays normalized.
    expect(globalThis.BookUtils.toTitleCase('the NaSa story')).toBe('The Nasa Story');
  });

  it('lowercases the rest of each word so MEAT does not stay shouting', () => {
    expect(globalThis.BookUtils.toTitleCase('the GREAT gatsby')).toBe('The GREAT Gatsby');
    // GREAT is a length 5+ all-caps token; treated as an acronym and preserved.
  });

  it('handles apostrophes correctly', () => {
    expect(globalThis.BookUtils.toTitleCase("don't stop believing")).toBe("Don't Stop Believing");
  });

  it('preserves whitespace shape', () => {
    // Single internal spaces stay single; we don't collapse them.
    expect(globalThis.BookUtils.toTitleCase('hello  world')).toBe('Hello  World');
  });

  it('handles a single-word title', () => {
    expect(globalThis.BookUtils.toTitleCase('mort')).toBe('Mort');
  });

  it('capitalizes the first word of a subtitle after a colon', () => {
    expect(globalThis.BookUtils.toTitleCase('the great gatsby: a novel'))
      .toBe('The Great Gatsby: A Novel');
    // Minor word "of" right after the colon must still capitalize.
    expect(globalThis.BookUtils.toTitleCase('foo: of mice and men'))
      .toBe('Foo: Of Mice and Men');
  });

  it('also treats ? and ! as subtitle breaks', () => {
    expect(globalThis.BookUtils.toTitleCase('what now? a manifesto'))
      .toBe('What Now? A Manifesto');
    expect(globalThis.BookUtils.toTitleCase('stop! a guide'))
      .toBe('Stop! A Guide');
  });

  it('handles multiple colons, capitalizing each subtitle start', () => {
    expect(globalThis.BookUtils.toTitleCase('book: a tale: of two cities'))
      .toBe('Book: A Tale: Of Two Cities');
  });

  it('capitalizes the word after a hyphen', () => {
    expect(globalThis.BookUtils.toTitleCase('spider-man')).toBe('Spider-Man');
    expect(globalThis.BookUtils.toTitleCase('the well-being guide'))
      .toBe('The Well-Being Guide');
    expect(globalThis.BookUtils.toTitleCase('x-ray vision')).toBe('X-Ray Vision');
  });
});

describe('BookUtils.toSentenceCase', () => {
  const sc = (s) => globalThis.BookUtils.toSentenceCase(s);

  it('returns empty string for empty/null input', () => {
    expect(sc('')).toBe('');
    expect(sc(null)).toBe('');
    expect(sc(undefined)).toBe('');
  });

  it('lowercases everything and capitalizes the first word', () => {
    expect(sc('cien años de soledad')).toBe('Cien años de soledad');
    expect(sc('Cien Años De Soledad')).toBe('Cien años de soledad');
    expect(sc('el amor en los tiempos del cólera')).toBe('El amor en los tiempos del cólera');
  });

  it('fixes a title that arrives entirely in capitals', () => {
    expect(sc('LA CASA DE BERNARDA ALBA')).toBe('La casa de bernarda alba');
    expect(sc('THE GREAT GATSBY')).toBe('The great gatsby');
  });

  it('undoes wrongly applied Title Case on a Spanish title', () => {
    const mangled = globalThis.BookUtils.toTitleCase('el amor en los tiempos del cólera');
    expect(mangled).toBe('El Amor En Los Tiempos Del Cólera');
    expect(sc(mangled)).toBe('El amor en los tiempos del cólera');
  });

  it('capitalizes the first word of a subtitle', () => {
    // Deliberately NOT the RAE rule (which wants colon plus lowercase in
    // Spanish): the same rule would lowercase every English subtitle too,
    // and English subtitles are the common case here. A Spanish title
    // that wants the lowercase is one keystroke away.
    expect(sc('García Márquez: Historia de un deicidio'))
      .toBe('García márquez: Historia de un deicidio');
    expect(sc('the great gatsby: a novel')).toBe('The great gatsby: A novel');
  });

  it('also treats ? and ! as sentence breaks', () => {
    // These end a sentence outright, so the capital is right in both
    // languages, not just English.
    expect(sc('what now? a manifesto')).toBe('What now? A manifesto');
    expect(sc('stop! a guide')).toBe('Stop! A guide');
  });

  it('hands the capital past an opening mark to the next word', () => {
    // A title or subtitle that opens with a standalone « or " must not
    // swallow the capital.
    expect(sc('« la ciudad y los perros')).toBe('« La ciudad y los perros');
    expect(sc('un titulo: « la respuesta')).toBe('Un titulo: « La respuesta');
  });

  it('preserves acronyms inside a mixed-case title', () => {
    expect(sc('SPQR: a history of ancient Rome')).toBe('SPQR: A history of ancient rome');
    expect(sc('NASA history')).toBe('NASA history');
    expect(sc('the USA today')).toBe('The USA today');
  });

  it('converts a single-word all-caps title rather than trapping it', () => {
    // A one-word all-caps title is treated as shouting, not as an
    // acronym. Protecting it would mean no button could turn BELOVED
    // back after an UPPERCASE press, and stuck is worse than
    // wrong-and-fixable. SPQR pays for it; nothing happens to SPQR
    // unless the user presses a button and asks.
    expect(sc('BELOVED')).toBe('Beloved');
    expect(sc('SPQR')).toBe('Spqr');
    expect(sc('NW')).toBe('Nw');
  });

  it('flattens a shouting title even though every word looks like an acronym', () => {
    // The exception that makes this function worth having: protecting
    // acronyms here would return the title untouched.
    expect(sc('LA CASA DE BERNARDA ALBA')).toBe('La casa de bernarda alba');
    expect(sc('SPQR: A HISTORY OF ANCIENT ROME')).toBe('Spqr: A history of ancient rome');
  });

  it('capitalizes the first letter, not the first character', () => {
    // Spanish opens questions and exclamations with an inverted mark.
    expect(sc('¿QUIÉN MATÓ A PALOMINO MOLERO?')).toBe('¿Quién mató a palomino molero?');
    expect(sc('¡ay, vida!')).toBe('¡Ay, vida!');
    expect(sc('«la ciudad y los perros»')).toBe('«La ciudad y los perros»');
    expect(sc('"the road"')).toBe('"The road"');
  });

  it('handles accented first letters', () => {
    expect(sc('ÉRASE UNA VEZ')).toBe('Érase una vez');
    expect(sc('ñandutí y otros cuentos')).toBe('Ñandutí y otros cuentos');
  });

  it('does not capitalize across hyphens', () => {
    expect(sc('EL BIEN-ESTAR')).toBe('El bien-estar');
  });

  it('preserves whitespace shape', () => {
    expect(sc('  hola  mundo  ')).toBe('  Hola  mundo  ');
  });

  it('returns input lowercased when it contains no letters', () => {
    expect(sc('123 456')).toBe('123 456');
    expect(sc('   ')).toBe('   ');
  });

  it('is idempotent', () => {
    const once = sc('LA CASA DE BERNARDA ALBA');
    expect(sc(once)).toBe(once);
  });
});


describe('BookUtils.isCaselessTitle', () => {
  const caseless = (s) => globalThis.BookUtils.isCaselessTitle(s);

  it('returns false for empty / non-string input', () => {
    expect(caseless('')).toBe(false);
    expect(caseless(null)).toBe(false);
    expect(caseless(undefined)).toBe(false);
    expect(caseless(42)).toBe(false);
  });

  it('is true for a multi-word all-caps title', () => {
    expect(caseless('EL AMOR EN LOS TIEMPOS DEL CÓLERA')).toBe(true);
    expect(caseless('THE GREAT GATSBY')).toBe(true);
    expect(caseless('PEDRO PÁRAMO')).toBe(true);
  });

  it('is true for a single-word all-caps title', () => {
    // Deliberate: the earlier two-word floor protected SPQR and trapped
    // every one-word title the user had just uppercased.
    expect(caseless('SPQR')).toBe(true);
    expect(caseless('BELOVED')).toBe(true);
    expect(caseless('NW')).toBe(true);
  });

  it('is false when any lowercase letter is present', () => {
    expect(caseless('the USA today')).toBe(false);
    expect(caseless('SPQR: a history of ancient Rome')).toBe(false);
    expect(caseless('The Great Gatsby')).toBe(false);
  });

  it('is false when there are no cased letters at all', () => {
    expect(caseless('1984')).toBe(false);
    expect(caseless('2001 2010')).toBe(false);
    expect(caseless('   ')).toBe(false);
  });

  it('does not care about word count or punctuation', () => {
    expect(caseless('THE GREAT GATSBY: A NOVEL')).toBe(true);
    expect(caseless('X-RAY')).toBe(true);
  });
});
describe('BookUtils.parseQuickAddTsv', () => {
  const parse = (text, opts) => globalThis.BookUtils.parseQuickAddTsv(text, opts);

  it('returns null for null / undefined / non-string input', () => {
    expect(parse(null)).toBeNull();
    expect(parse(undefined)).toBeNull();
    expect(parse(42)).toBeNull();
    expect(parse(['a', 'b'])).toBeNull();
  });

  it('returns null for empty / whitespace-only input', () => {
    expect(parse('')).toBeNull();
    expect(parse('   \n\n  ')).toBeNull();
    // A line containing only tabs trims to empty and counts as no content,
    // even though the tabs technically delimit four cells.
    expect(parse('\t\t\t')).toBeNull();
  });

  it('parses a single row with all three columns', () => {
    const result = parse('Mort\tPratchett, Terry\tPR6066');
    expect(result.rows).toEqual([
      { title: 'Mort', author: 'Pratchett, Terry', callNumber: 'PR6066', coverUrl: '' },
    ]);
    expect(result.headerSkipped).toBe(false);
    expect(result.truncated).toBe(false);
  });

  it('parses multiple rows', () => {
    const result = parse('Mort\tPratchett\tPR1\nGuards\tPratchett\tPR2');
    expect(result.rows.length).toBe(2);
    expect(result.rows[1].title).toBe('Guards');
  });

  it('detects header via first cell "Title"', () => {
    const result = parse('Title\tAuthor\tCall #\nMort\tPratchett\tPR1');
    expect(result.headerSkipped).toBe(true);
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].title).toBe('Mort');
  });

  it('detects header via second cell "Author" (e.g. "Book Title", "Author")', () => {
    const result = parse('Book Title\tAuthor\tCall Number\nMort\tPratchett\tPR1');
    expect(result.headerSkipped).toBe(true);
    expect(result.rows[0].title).toBe('Mort');
  });

  it('detects header via third cell "Call Number"', () => {
    const result = parse('Foo\tBar\tCall Number\nMort\tPratchett\tPR1');
    expect(result.headerSkipped).toBe(true);
    expect(result.rows[0].title).toBe('Mort');
  });

  it('header detection is case-insensitive', () => {
    expect(parse('TITLE\tAuthor\tCN\nM\tP\tC').headerSkipped).toBe(true);
    expect(parse('title\tauthor\tcall#\nM\tP\tC').headerSkipped).toBe(true);
    expect(parse('Title\tAUTHOR\tCN\nM\tP\tC').headerSkipped).toBe(true);
  });

  it('header detection trims surrounding whitespace inside cells', () => {
    const result = parse('  Title  \t  Author  \t  Call #  \nMort\tPratchett\tPR1');
    expect(result.headerSkipped).toBe(true);
    expect(result.rows[0].title).toBe('Mort');
  });

  it('documented false positive: a real row whose author is literally "Author" is treated as header', () => {
    // This pins current behavior so a future change to the rule is loud.
    const result = parse('Some Book\tAuthor\tFIC\nReal Row\tSmith\tFIC SMI');
    expect(result.headerSkipped).toBe(true);
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].title).toBe('Real Row');
  });

  it('handles missing call number column (2 cells per row)', () => {
    const result = parse('Mort\tPratchett');
    expect(result.rows[0].callNumber).toBe('');
  });

  it('handles single-cell rows', () => {
    const result = parse('Just a title');
    expect(result.rows[0]).toEqual({ title: 'Just a title', author: '', callNumber: '', coverUrl: '' });
  });

  it('trims leading/trailing whitespace from each cell', () => {
    const result = parse('  Mort  \t  Pratchett  \t  PR1  ');
    expect(result.rows[0]).toEqual({ title: 'Mort', author: 'Pratchett', callNumber: 'PR1', coverUrl: '' });
  });

  it('handles \\r\\n line endings (Windows / Excel paste)', () => {
    const result = parse('Mort\tPratchett\tPR1\r\nGuards\tPratchett\tPR2');
    expect(result.rows.length).toBe(2);
    expect(result.rows[1].title).toBe('Guards');
  });

  it('handles mixed \\n and \\r\\n line endings', () => {
    const result = parse('A\tB\tC\nD\tE\tF\r\nG\tH\tI');
    expect(result.rows.length).toBe(3);
  });

  it('ignores trailing blank lines', () => {
    const result = parse('Mort\tP\tPR1\n\n\n');
    expect(result.rows.length).toBe(1);
  });

  it('ignores leading blank lines (and does not treat them as header source)', () => {
    const result = parse('\n\nMort\tPratchett\tPR1');
    expect(result.headerSkipped).toBe(false);
    expect(result.rows[0].title).toBe('Mort');
  });

  it('ignores cells beyond the first 4 (cell[3] is the optional coverUrl)', () => {
    // "extra" in cell[3] is not an http(s) URL, so coverUrl drops to ''.
    // Cell[4] ("more") is dropped entirely.
    const result = parse('Mort\tPratchett\tPR1\textra\tmore');
    expect(result.rows[0]).toEqual({ title: 'Mort', author: 'Pratchett', callNumber: 'PR1', coverUrl: '' });
  });

  it('normalizes non-breaking space (U+00A0) to regular space', () => {
    // NBSP inside a cell — Numbers (Apple) and some web sources insert these
    const result = parse('Mort the Boy\tPratchett\tPR1');
    expect(result.rows[0].title).toBe('Mort the Boy');
  });

  it('respects maxRows option, marks truncated', () => {
    const result = parse('A\tA\tA\nB\tB\tB\nC\tC\tC\nD\tD\tD', { maxRows: 2 });
    expect(result.rows.length).toBe(2);
    expect(result.truncated).toBe(true);
    expect(result.truncatedAt).toBe(2);
  });

  it('does not mark truncated when maxRows is not exceeded', () => {
    const result = parse('A\tA\tA\nB\tB\tB', { maxRows: 10 });
    expect(result.truncated).toBe(false);
  });

  it('treats maxRows: 0 (or any falsy) as no cap', () => {
    const result = parse('A\tA\tA\nB\tB\tB', { maxRows: 0 });
    expect(result.rows.length).toBe(2);
    expect(result.truncated).toBe(false);
  });

  it('row with empty title cell is preserved as-is (caller decides to drop)', () => {
    const result = parse('\tJoe Smith\tFIC SMI');
    expect(result.rows[0]).toEqual({ title: '', author: 'Joe Smith', callNumber: 'FIC SMI', coverUrl: '' });
  });

  it('quoted-cell quirk: "Hello\\tWorld"\\tAuthor splits naively (documented limitation)', () => {
    // Spreadsheet TSV doesn't unwrap quotes the way CSV does. This pins
    // current behavior so a future quote-handling change is loud.
    const result = parse('"Hello\tWorld"\tAuthor');
    expect(result.rows[0].title).toBe('"Hello');
    expect(result.rows[0].author).toBe('World"');
    expect(result.rows[0].callNumber).toBe('Author');
  });

  // ---- Optional 4th column: coverUrl (Booklister Helper extension) ----

  it('captures an http URL in the 4th column as coverUrl', () => {
    const result = parse('Mort\tPratchett\tPR1\thttp://example.org/c.jpg');
    expect(result.rows[0].coverUrl).toBe('http://example.org/c.jpg');
  });

  it('captures an https URL in the 4th column as coverUrl', () => {
    const url = 'https://www.syndetics.com/index.aspx?isbn=9780679643524&issn=/LC.JPG&client=mnetp&type=xw12';
    const result = parse(`Darkness\tStyron\tBio Styron\t${url}`);
    expect(result.rows[0].coverUrl).toBe(url);
  });

  it('captures a data:image/* URL in the 4th column as coverUrl', () => {
    // The Booklister Helper extension emits these by default — base64
    // image bytes embedded in the TSV so saved booklists stay self-
    // contained without depending on the cover provider's URLs.
    expect(parse('A\tB\tC\tdata:image/png;base64,iVBOR').rows[0].coverUrl).toBe('data:image/png;base64,iVBOR');
    expect(parse('A\tB\tC\tdata:image/jpeg;base64,/9j/').rows[0].coverUrl).toBe('data:image/jpeg;base64,/9j/');
    expect(parse('A\tB\tC\tdata:image/svg+xml;utf8,<svg/>').rows[0].coverUrl).toBe('data:image/svg+xml;utf8,<svg/>');
  });

  it('drops a 4th-column value that is not http(s) or data:image/*', () => {
    expect(parse('A\tB\tC\tdata:text/html;base64,PHNjcmlwdD4=').rows[0].coverUrl).toBe('');
    expect(parse('A\tB\tC\tdata:application/pdf;base64,JVBE').rows[0].coverUrl).toBe('');
    expect(parse('A\tB\tC\tjavascript:alert(1)').rows[0].coverUrl).toBe('');
    expect(parse('A\tB\tC\tfile:///etc/passwd').rows[0].coverUrl).toBe('');
    expect(parse('A\tB\tC\tnotaurl').rows[0].coverUrl).toBe('');
    expect(parse('A\tB\tC\t').rows[0].coverUrl).toBe('');
  });

  it('coverUrl URL scheme check is case-insensitive', () => {
    expect(parse('A\tB\tC\tHTTP://Example.org/x.jpg').rows[0].coverUrl).toBe('HTTP://Example.org/x.jpg');
    expect(parse('A\tB\tC\tHTTPS://Example.org/x.jpg').rows[0].coverUrl).toBe('HTTPS://Example.org/x.jpg');
  });

  it('trims surrounding whitespace from the coverUrl cell', () => {
    const result = parse('A\tB\tC\t   https://example.org/x.jpg   ');
    expect(result.rows[0].coverUrl).toBe('https://example.org/x.jpg');
  });

  it('detects header via 4th cell "Cover URL"', () => {
    const result = parse('Foo\tBar\tBaz\tCover URL\nMort\tPratchett\tPR1\thttps://e.org/c.jpg');
    expect(result.headerSkipped).toBe(true);
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].title).toBe('Mort');
    expect(result.rows[0].coverUrl).toBe('https://e.org/c.jpg');
  });

  it('detects header via 4th cell "image" and case variants', () => {
    expect(parse('A\tB\tC\tImage\nM\tP\tC\thttps://e.org/x').headerSkipped).toBe(true);
    expect(parse('A\tB\tC\tIMAGE URL\nM\tP\tC\thttps://e.org/x').headerSkipped).toBe(true);
    expect(parse('A\tB\tC\tcover\nM\tP\tC\thttps://e.org/x').headerSkipped).toBe(true);
  });

  it('rows from a plain 3-column paste still have coverUrl: "" (backward-compat)', () => {
    const result = parse('Mort\tPratchett\tPR1\nGuards\tPratchett\tPR2');
    expect(result.rows.every((r) => r.coverUrl === '')).toBe(true);
  });
});

describe('BookUtils.removeQuickAddRows', () => {
  const remove = (text, indices, headerSkipped) =>
    BookUtils.removeQuickAddRows(text, indices, headerSkipped);

  it('removes the given parsed-row indices and keeps the rest', () => {
    const text = 'Mort\tPratchett\nGuards\tPratchett\nJingo\tPratchett';
    expect(remove(text, [0, 2], false)).toBe('Guards\tPratchett');
  });

  it('accepts a Set as well as an array of indices', () => {
    const text = 'A\tB\nC\tD';
    expect(remove(text, new Set([1]), false)).toBe('A\tB');
  });

  it('preserves the header line and treats indices as data-relative when headerSkipped', () => {
    const text = 'Title\tAuthor\nMort\tPratchett\nGuards\tPratchett';
    // Index 0 = "Mort" (the first DATA row), not the header.
    expect(remove(text, [0], true)).toBe('Title\tAuthor\nGuards\tPratchett');
  });

  it('removing no rows keeps every line; removing all data rows leaves only the header', () => {
    const text = 'Title\tAuthor\nMort\tPratchett';
    expect(remove(text, [], true)).toBe(text);
    expect(remove(text, [0], true)).toBe('Title\tAuthor');
    expect(remove('Mort\tPratchett', [0], false)).toBe('');
  });

  it('index alignment matches parseQuickAddTsv across blank and NBSP-only lines', () => {
    // A whitespace-only line and an NBSP-only line are both dropped by
    // the parser before rows are numbered. removeQuickAddRows must drop
    // the same lines so index N means the same row in both functions.
    const text = 'Mort\tPratchett\n   \n\u00A0\u00A0\nGuards\tPratchett\nJingo\tPratchett';
    const parsed = BookUtils.parseQuickAddTsv(text);
    expect(parsed.rows.map((r) => r.title)).toEqual(['Mort', 'Guards', 'Jingo']);
    expect(remove(text, [1], parsed.headerSkipped)).toBe('Mort\tPratchett\nJingo\tPratchett');
  });

  it('handles CRLF line endings', () => {
    const text = 'A\tB\r\nC\tD\r\nE\tF';
    expect(remove(text, [1], false)).toBe('A\tB\nE\tF');
  });

  it('preserves kept lines verbatim (extra cells, internal NBSP)', () => {
    const keptLine = 'Guards\tPratchett\tPR 8\textra\tcells';
    const text = 'Mort\tPratchett\n' + keptLine;
    expect(remove(text, [0], false)).toBe(keptLine);
  });

  it('keeps lines past a truncation cap (indices only cover processed rows)', () => {
    // Simulates maxRows: 2 — only parsed rows 0-1 exist; line 3 was
    // never processed and must survive untouched.
    const text = 'A\tB\nC\tD\nE\tF';
    expect(remove(text, [0, 1], false)).toBe('E\tF');
  });

  it('returns empty string for non-string input', () => {
    expect(remove(null, [0], false)).toBe('');
    expect(remove(undefined, [], false)).toBe('');
    expect(remove(42, [0], false)).toBe('');
  });

  it('tolerates a missing/undefined indices argument', () => {
    expect(remove('A\tB', undefined, false)).toBe('A\tB');
  });
});

describe('BookUtils.splitCoverLines', () => {
  const split = (text) => BookUtils.splitCoverLines(text);

  it('splits a normal multi-line string into its lines', () => {
    expect(split('Summer Reads\nStaff Picks\n2026')).toEqual(['Summer Reads', 'Staff Picks', '2026']);
  });

  it('handles CRLF line endings', () => {
    expect(split('Line One\r\nLine Two')).toEqual(['Line One', 'Line Two']);
  });

  it('drops blank and whitespace-only interior lines', () => {
    expect(split('First\n\nSecond')).toEqual(['First', 'Second']);
    expect(split('First\n   \nSecond')).toEqual(['First', 'Second']);
  });

  it('drops leading and trailing blank lines', () => {
    expect(split('\nFirst\nSecond\n')).toEqual(['First', 'Second']);
    expect(split('\n\nOnly\n\n\n')).toEqual(['Only']);
  });

  it('returns a single-element array for a single line', () => {
    expect(split('Just One Line')).toEqual(['Just One Line']);
  });

  it('trims whitespace from each line', () => {
    expect(split('  padded  \n\ttabbed\t')).toEqual(['padded', 'tabbed']);
  });

  it('returns [] for empty string', () => {
    expect(split('')).toEqual([]);
  });

  it('returns [] for whitespace-only input', () => {
    expect(split('   \n  \n ')).toEqual([]);
  });

  it('returns [] for null, undefined, and non-string input', () => {
    expect(split(null)).toEqual([]);
    expect(split(undefined)).toEqual([]);
    expect(split(42)).toEqual([]);
    expect(split(['a', 'b'])).toEqual([]);
  });
});

describe('BookUtils.transformTextSelection', () => {
  const upper = (s) => s.toUpperCase();
  const title = (s) => BookUtils.toTitleCase(s);
  const sentence = (s) => BookUtils.toSentenceCase(s);
  const run = (text, a, b, fn) => BookUtils.transformTextSelection(text, a, b, fn);
  const text = 'Banned Books Week\nread dangerously\nSeptember 21 to 27';

  it('transforms everything when nothing is highlighted, keeping the caret collapsed', () => {
    expect(run(text, 5, 5, upper)).toEqual({
      text: 'BANNED BOOKS WEEK\nREAD DANGEROUSLY\nSEPTEMBER 21 TO 27', start: 5, end: 5,
    });
  });

  it('transforms only a highlighted line and re-highlights it', () => {
    expect(run(text, 0, 17, upper)).toEqual({
      text: 'BANNED BOOKS WEEK\nread dangerously\nSeptember 21 to 27', start: 0, end: 17,
    });
  });

  it('treats each line as its own title when a highlight spans lines', () => {
    expect(run('the name of the wind\nthe wise man', 0, 33, title).text)
      .toBe('The Name of the Wind\nThe Wise Man');
  });

  it('reads a mid-line highlight in the context of its whole line', () => {
    // "of" is not the first word of the line, so Title Case keeps it low.
    expect(run('banned of books', 7, 15, title).text).toBe('banned of Books');
    // A mid-line word under Sentence case is not a sentence start.
    expect(run('read dangerously now', 5, 16, sentence).text).toBe('read dangerously now');
  });

  it('turns a highlighted all-caps word back, which acronym protection would block', () => {
    expect(run('Read DANGEROUSLY', 5, 16, sentence).text).toBe('Read dangerously');
    expect(run('Read DANGEROUSLY', 5, 16, title).text).toBe('Read Dangerously');
  });

  it('keeps an acronym that sits outside the highlight', () => {
    expect(run('NASA and the moon', 5, 17, title).text).toBe('NASA and the Moon');
  });

  it('touches only the highlighted characters of a partial line', () => {
    expect(run('read dangerously', 5, 16, upper).text).toBe('read DANGEROUSLY');
  });

  it('falls back to the fragment alone when the transform changes length', () => {
    const r = run('Straße und Weg', 0, 6, upper);
    expect(r.text).toBe('STRASSE und Weg');
    expect(r).toMatchObject({ start: 0, end: 7 });
  });

  it('accepts a reversed range', () => {
    expect(run('abc def', 7, 4, upper).text).toBe('abc DEF');
  });

  it('clamps out-of-range offsets and handles empty or non-string input', () => {
    expect(run('abc', -3, 99, upper)).toEqual({ text: 'ABC', start: 0, end: 3 });
    expect(run('', 0, 0, upper)).toEqual({ text: '', start: 0, end: 0 });
    expect(run(null, 0, 0, upper)).toEqual({ text: '', start: 0, end: 0 });
  });

  it('leaves blank lines alone', () => {
    expect(run('a\n\nb', 0, 0, upper).text).toBe('A\n\nB');
  });
});

describe('BookUtils.compactLegacyCoverLineStyles', () => {
  // Style entries tagged so reordering is visible in assertions.
  const s1 = { font: 'Font A', sizePt: 35 };
  const s2 = { font: 'Font B', sizePt: 25 };
  const s3 = { font: 'Font C', sizePt: 20 };
  const compact = (texts, styles) => BookUtils.compactLegacyCoverLineStyles(texts, styles);

  it('keeps gap-free entries in their original order', () => {
    expect(compact(['One', 'Two', 'Three'], [s1, s2, s3])).toEqual([s1, s2, s3]);
  });

  it('shifts styles up past a blank line 1 so they follow their text', () => {
    expect(compact(['', 'Beach Reads', '2026'], [s1, s2, s3])).toEqual([s2, s3, s1]);
  });

  it('shifts a line-3 style up past a blank line 2', () => {
    expect(compact(['Title', '', 'Subtitle'], [s1, s2, s3])).toEqual([s1, s3, s2]);
  });

  it('treats whitespace-only text as blank', () => {
    expect(compact(['   ', 'Only Line', '\t'], [s1, s2, s3])).toEqual([s2, s1, s3]);
  });

  it('keeps original order when all texts are blank', () => {
    expect(compact(['', '', ''], [s1, s2, s3])).toEqual([s1, s2, s3]);
  });

  it('treats non-string and missing text entries as blank', () => {
    expect(compact([null, 'Text', undefined], [s1, s2, s3])).toEqual([s2, s1, s3]);
    expect(compact(['Text'], [s1, s2, s3])).toEqual([s1, s2, s3]);
    expect(compact(undefined, [s1, s2, s3])).toEqual([s1, s2, s3]);
  });

  it('preserves the styles array length', () => {
    expect(compact(['', 'X', ''], [s1, s2, s3])).toHaveLength(3);
  });

  it('returns non-array lineStyles unchanged', () => {
    expect(compact(['A', 'B'], null)).toBeNull();
    expect(compact(['A', 'B'], undefined)).toBeUndefined();
  });
});

describe('BookUtils.buildCanvasFontStyle', () => {
  it('returns the order-sensitive canvas shorthand prefix', () => {
    expect(BookUtils.buildCanvasFontStyle(false, false)).toBe('');
    expect(BookUtils.buildCanvasFontStyle(true, false)).toBe('bold ');
    expect(BookUtils.buildCanvasFontStyle(false, true)).toBe('italic ');
    // italic must precede bold for ctx.font to parse both
    expect(BookUtils.buildCanvasFontStyle(true, true)).toBe('italic bold ');
  });
});

describe('BookUtils.pickFeaturedLooks', () => {
  const L = (id, months) => (months === undefined ? { id } : { id, months });
  const catalog = [
    L('october', [10]),
    L('evergreen-1', []),
    L('summer', [6, 7]),
    L('evergreen-2', []),
    L('december', [12]),
  ];
  const ids = (result) => result.map((l) => l.id);
  const pick = (looks, month, count) => BookUtils.pickFeaturedLooks(looks, month, count);

  it('puts in-season looks first, then year-round, in catalog order', () => {
    expect(ids(pick(catalog, 10, 3))).toEqual(['october', 'evergreen-1', 'evergreen-2']);
    expect(ids(pick(catalog, 6, 3))).toEqual(['summer', 'evergreen-1', 'evergreen-2']);
  });

  it('fills with year-round looks when no look is in season', () => {
    expect(ids(pick(catalog, 3, 3))).toEqual(['evergreen-1', 'evergreen-2', 'october']);
  });

  it('uses out-of-season looks as last-resort filler', () => {
    const small = [L('october', [10]), L('december', [12])];
    expect(ids(pick(small, 3, 2))).toEqual(['october', 'december']);
  });

  it('truncates to count and tolerates count larger than the catalog', () => {
    expect(pick(catalog, 10, 1)).toHaveLength(1);
    expect(pick(catalog, 10, 99)).toHaveLength(catalog.length);
  });

  it('treats a missing months field as year-round', () => {
    expect(ids(pick([L('october', [10]), L('no-months')], 3, 2))).toEqual(['no-months', 'october']);
  });

  it('returns [] for invalid input', () => {
    expect(pick(null, 10, 3)).toEqual([]);
    expect(pick(catalog, 10, 0)).toEqual([]);
    expect(pick(catalog, 10, -1)).toEqual([]);
  });
});

describe('BookUtils.isDraftStateEffectivelyEmpty', () => {
  // A minimal "empty" state matching what serializeState would write
  // for a fresh page load: 15 blank-placeholder books, no extras, no
  // images, no text, default-fallback list name.
  function emptyState(overrides = {}) {
    return {
      schema: 'booklist-v1',
      meta: { listName: 'booklist' },
      books: Array.from({ length: 15 }, () => ({ isBlank: true })),
      extraCollageCovers: [],
      ui: {
        coverTitle: '',
        coverLineTexts: ['', '', ''],
        qrCodeText: '',
        qrCodeUrl: '',
      },
      images: { frontCover: null, branding: null, brandingTrifold: null, customQr: null },
      styles: {},
      ...overrides,
    };
  }

  it('returns true for null / undefined', () => {
    expect(BookUtils.isDraftStateEffectivelyEmpty(null)).toBe(true);
    expect(BookUtils.isDraftStateEffectivelyEmpty(undefined)).toBe(true);
  });

  it('returns true for the canonical empty state', () => {
    expect(BookUtils.isDraftStateEffectivelyEmpty(emptyState())).toBe(true);
  });

  it('returns true when only ui.format is set (a setting, not content)', () => {
    for (const format of ['bifold', 'trifold']) {
      const s = emptyState();
      s.ui.format = format;
      expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
    }
  });

  it('returns true when books array is missing entirely', () => {
    const s = emptyState();
    delete s.books;
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('returns true when meta is missing entirely', () => {
    const s = emptyState();
    delete s.meta;
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('returns true when listName is the default-fallback "booklist" (any case)', () => {
    expect(BookUtils.isDraftStateEffectivelyEmpty(emptyState({ meta: { listName: 'booklist' } }))).toBe(true);
    expect(BookUtils.isDraftStateEffectivelyEmpty(emptyState({ meta: { listName: 'Booklist' } }))).toBe(true);
    expect(BookUtils.isDraftStateEffectivelyEmpty(emptyState({ meta: { listName: '  BOOKLIST  ' } }))).toBe(true);
  });

  it('returns false when at least one book is non-blank', () => {
    const s = emptyState();
    s.books[3].isBlank = false;
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when a blank slot has a user-typed description', () => {
    // Typing into the description field does not clear isBlank (only
    // typing into the title field does), so the empty-check has to
    // look at the description text itself.
    const s = emptyState();
    s.books[2].description = 'A great story about a postman.';
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('still returns true when description equals the placeholder string', () => {
    const s = emptyState();
    s.books[2].description = '[Enter a brief description here...]';
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('returns false when a blank slot has a user-typed authorDisplay', () => {
    const s = emptyState();
    s.books[5].authorDisplay = 'By Terry Pratchett - FIC';
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when extraCollageCovers has any entry', () => {
    const s = emptyState({ extraCollageCovers: [{ id: 'x', coverData: 'data:image/jpeg;base64,/9j/' }] });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when a front cover image is set', () => {
    const s = emptyState({ images: { frontCover: 'data:image/jpeg;base64,/9j/', branding: null, customQr: null } });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when a branding image is set', () => {
    const s = emptyState({ images: { frontCover: null, branding: 'data:image/png;base64,iVBOR', customQr: null } });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns true when the only branding is the library default (brandingIsLibraryDefault)', () => {
    const s = emptyState({
      images: {
        frontCover: null,
        branding: '/assets/img/libraries/sanrafael/logo.png',
        brandingIsLibraryDefault: true,
        customQr: null,
      },
    });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('returns false for a user-uploaded branding image even with the flag absent', () => {
    const s = emptyState({
      images: {
        frontCover: null,
        branding: 'data:image/png;base64,iVBOR',
        brandingIsLibraryDefault: false,
        customQr: null,
      },
    });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when a tri-fold logo is set', () => {
    const s = emptyState({ images: { frontCover: null, branding: null, brandingTrifold: 'data:image/png;base64,iVBOR', customQr: null } });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns true when the only tri-fold logo is the library default (brandingTrifoldIsLibraryDefault)', () => {
    const s = emptyState({
      images: {
        frontCover: null,
        branding: '/assets/img/libraries/sanrafael/logo.png',
        brandingIsLibraryDefault: true,
        brandingTrifold: '/assets/img/libraries/sanrafael/logo-trifold.png',
        brandingTrifoldIsLibraryDefault: true,
        customQr: null,
      },
    });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('returns false for a user-uploaded tri-fold logo beside a library-default bifold one', () => {
    const s = emptyState({
      images: {
        frontCover: null,
        branding: '/assets/img/libraries/sanrafael/logo.png',
        brandingIsLibraryDefault: true,
        brandingTrifold: 'data:image/png;base64,iVBOR',
        brandingTrifoldIsLibraryDefault: false,
        customQr: null,
      },
    });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('a tri-fold library-default flag does not excuse a user-uploaded bifold logo', () => {
    const s = emptyState({
      images: {
        frontCover: null,
        branding: 'data:image/png;base64,iVBOR',
        brandingIsLibraryDefault: false,
        brandingTrifold: '/assets/img/libraries/sanrafael/logo-trifold.png',
        brandingTrifoldIsLibraryDefault: true,
        customQr: null,
      },
    });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('reads a state from before the tri-fold (no brandingTrifold) as before', () => {
    const s = emptyState({ images: { frontCover: null, branding: null, customQr: null } });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('returns false when a custom QR image is set', () => {
    const s = emptyState({ images: { frontCover: null, branding: null, customQr: 'data:image/png;base64,iVBOR' } });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when qrCodeText has user content', () => {
    const s = emptyState();
    s.ui.qrCodeText = 'Scan for the full list!';
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when qrCodeUrl has user content', () => {
    const s = emptyState();
    s.ui.qrCodeUrl = 'https://example.org/list';
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when coverTitle (simple mode) has user content', () => {
    const s = emptyState();
    s.ui.coverTitle = 'Summer Reads';
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when any coverLineTexts entry (advanced mode) has content', () => {
    const s = emptyState();
    s.ui.coverLineTexts = ['', 'Summer 2026', ''];
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(false);
  });

  it('returns false when listName is a real custom name', () => {
    expect(BookUtils.isDraftStateEffectivelyEmpty(emptyState({ meta: { listName: 'Summer Reads' } }))).toBe(false);
  });

  it('treats whitespace-only text fields as empty', () => {
    const s = emptyState();
    s.ui.qrCodeText = '   ';
    s.ui.qrCodeUrl = '\t';
    s.ui.coverTitle = '\n';
    s.ui.coverLineTexts = ['  ', '', '\t'];
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('ignores style customizations (settings, not content)', () => {
    const s = emptyState({ styles: { coverTitle: { font: 'Lora', size: 48, color: '#FF0000' } } });
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('ignores layout / collage settings (settings, not content)', () => {
    const s = emptyState();
    s.ui.collageLayout = 'tilted';
    s.ui.collageCoverCount = 20;
    s.ui.collageCoverCountTrifold = 18;
    s.ui.tiltDegree = 8;
    s.ui.showShelves = true;
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });

  it('ignores visibility toggles (showQr, showBranding)', () => {
    const s = emptyState();
    s.ui.showQr = false;
    s.ui.showBranding = false;
    expect(BookUtils.isDraftStateEffectivelyEmpty(s)).toBe(true);
  });
});

describe('getBylineLanguage', () => {
  it('reads the language from the byline word', () => {
    expect(BookUtils.getBylineLanguage('Por Gabriel García Márquez - FIC GAR')).toBe('Spanish');
    expect(BookUtils.getBylineLanguage('Par Annie Ernaux')).toBe('French');
    expect(BookUtils.getBylineLanguage('Von Daniel Kehlmann')).toBe('German');
  });

  it('gives English for "By"', () => {
    expect(BookUtils.getBylineLanguage('By Toni Morrison - FIC MOR')).toBe('English');
  });

  it('ignores the case of the byline word', () => {
    expect(BookUtils.getBylineLanguage('por Isabel Allende')).toBe('Spanish');
  });

  it('accepts a non-breaking space after the word, as catalog pastes carry', () => {
    expect(BookUtils.getBylineLanguage('Por\u00a0Isabel Allende')).toBe('Spanish');
  });

  it('falls back to English when the line opens with no known word', () => {
    expect(BookUtils.getBylineLanguage('Toni Morrison')).toBe('English');
    expect(BookUtils.getBylineLanguage('Edited by Ann Smith')).toBe('English');
  });

  // A surname that merely starts with a byline word is not one: the
  // whitespace stripBylinePrefix requires after the word rules it out.
  it('does not read a name that starts with a byline word as that word', () => {
    expect(BookUtils.getBylineLanguage('Parker Smith')).toBe('English');
    expect(BookUtils.getBylineLanguage('Diana Gabaldon')).toBe('English');
  });

  it('falls back to English for empty or missing lines', () => {
    expect(BookUtils.getBylineLanguage('')).toBe('English');
    expect(BookUtils.getBylineLanguage(null)).toBe('English');
    expect(BookUtils.getBylineLanguage(undefined)).toBe('English');
  });

  it('honors an explicit list, and falls back when an entry has no language', () => {
    const list = [{ value: 'Ni', language: 'Tagalog' }, { value: 'Av' }];
    expect(BookUtils.getBylineLanguage('Ni Jose Rizal', list)).toBe('Tagalog');
    expect(BookUtils.getBylineLanguage('Av Selma Lagerlöf', list)).toBe('English');
  });
});

describe('stripBylinePrefix', () => {
  it('splits a known word off the front', () => {
    expect(BookUtils.stripBylinePrefix('By Ada Lovelace - 510 LOV'))
      .toEqual({ prefix: 'By ', rest: 'Ada Lovelace - 510 LOV' });
  });

  it('matches case-insensitively', () => {
    expect(BookUtils.stripBylinePrefix('BY Ada Lovelace').prefix).toBe('BY ');
    expect(BookUtils.stripBylinePrefix('por Ada Lovelace').prefix).toBe('por ');
  });

  // Author lines carry U+00A0 from catalog pastes and can hold line
  // breaks, so the gap after the word is \s rather than a literal space.
  it('accepts a non-breaking space or newline after the word', () => {
    expect(BookUtils.stripBylinePrefix('By Ada Lovelace').rest).toBe('Ada Lovelace');
    expect(BookUtils.stripBylinePrefix('By\nAda Lovelace').rest).toBe('Ada Lovelace');
  });

  it('returns a null prefix when the opener is not a known word', () => {
    expect(BookUtils.stripBylinePrefix('Edited by Ada Lovelace'))
      .toEqual({ prefix: null, rest: 'Edited by Ada Lovelace' });
    expect(BookUtils.stripBylinePrefix('Ada Lovelace - 510 LOV').prefix).toBeNull();
  });

  // "Byron" must not read as "By" plus "ron".
  it('requires whitespace after the word, so a name starting with one is safe', () => {
    expect(BookUtils.stripBylinePrefix('Byron Smith - 821 BYR').prefix).toBeNull();
  });

  it('handles null and empty input', () => {
    expect(BookUtils.stripBylinePrefix(null)).toEqual({ prefix: null, rest: '' });
    expect(BookUtils.stripBylinePrefix('')).toEqual({ prefix: null, rest: '' });
  });
});

describe('setBylinePrefix', () => {
  it('replaces a known word', () => {
    expect(BookUtils.setBylinePrefix('By Ada Lovelace - 510 LOV', 'Por'))
      .toBe('Por Ada Lovelace - 510 LOV');
  });

  it('removes the word when the new prefix is empty', () => {
    expect(BookUtils.setBylinePrefix('By Ada Lovelace - 510 LOV', ''))
      .toBe('Ada Lovelace - 510 LOV');
  });

  it('prepends when the user already deleted the word', () => {
    expect(BookUtils.setBylinePrefix('Ada Lovelace - 510 LOV', 'Por'))
      .toBe('Por Ada Lovelace - 510 LOV');
  });

  // A hand-written opener is replaced, not stacked on top of, because
  // its last word is one of the known byline words.
  it('replaces a hand-written opener ending in a known word', () => {
    expect(BookUtils.setBylinePrefix('Edited by Ada Lovelace - 510 LOV', 'Por'))
      .toBe('Por Ada Lovelace - 510 LOV');
    expect(BookUtils.setBylinePrefix('Escrito por Ada Lovelace', 'By'))
      .toBe('By Ada Lovelace');
    expect(BookUtils.setBylinePrefix('Edited by Ada Lovelace', ''))
      .toBe('Ada Lovelace');
  });

  // The scan stops after a few words so a byline word appearing later in
  // the line cannot cut the real author out of it.
  it('ignores a known word that appears past the opener', () => {
    expect(BookUtils.setBylinePrefix('Ada Lovelace, edited by Someone - 510 LOV', 'Por'))
      .toBe('Por Ada Lovelace, edited by Someone - 510 LOV');
  });

  it('works regardless of what book.author holds, including a placeholder', () => {
    // Books typed by hand into the grid never update book.author, which
    // is why this function reads only the line.
    expect(BookUtils.setBylinePrefix('Juan Rulfo - FIC RULFO', 'Por'))
      .toBe('Por Juan Rulfo - FIC RULFO');
  });

  it('returns null when nothing would change', () => {
    expect(BookUtils.setBylinePrefix('By Ada Lovelace', 'By')).toBeNull();
    expect(BookUtils.setBylinePrefix('Ada Lovelace', '')).toBeNull();
  });

  it('skips empty lines', () => {
    expect(BookUtils.setBylinePrefix('', 'Por')).toBeNull();
    expect(BookUtils.setBylinePrefix('   ', 'Por')).toBeNull();
  });

  it('collapses the gap left behind, including a non-breaking space', () => {
    expect(BookUtils.setBylinePrefix('By\u00a0Ada Lovelace - 510 LOV', 'Por'))
      .toBe('Por Ada Lovelace - 510 LOV');
  });

  // The opener scan is limited to the `opener: true` subset precisely so
  // a word that doubles as a surname particle cannot eat a first name.
  // Without the split, "Ludwig von Beethoven" scans as opener "Ludwig
  // von" plus author "Beethoven" and the applied line loses "Ludwig".
  describe('surname particles in the word list', () => {
    const withParticles = [
      { value: 'By', label: 'By', opener: true },
      { value: 'Por', label: 'Por', opener: true },
      { value: 'Von', label: 'Von' },
      { value: 'Di', label: 'Di' },
    ];

    it('never treats an unflagged word as an opener', () => {
      expect(BookUtils.setBylinePrefix('Ludwig von Beethoven - 780 BEE', 'Por', withParticles))
        .toBe('Por Ludwig von Beethoven - 780 BEE');
      expect(BookUtils.setBylinePrefix('Leonardo di Caprio - FIC CAP', 'Por', withParticles))
        .toBe('Por Leonardo di Caprio - FIC CAP');
    });

    it('still replaces a compound opener built on a flagged word', () => {
      expect(BookUtils.setBylinePrefix('Edited by Isabel Allende - FIC', 'Por', withParticles))
        .toBe('Por Isabel Allende - FIC');
    });

    it('can still WRITE an unflagged word', () => {
      expect(BookUtils.setBylinePrefix('By Umberto Eco - FIC ECO', 'Di', withParticles))
        .toBe('Di Umberto Eco - FIC ECO');
    });

    // A line already starting with an unflagged word is replaced, because
    // stripBylinePrefix checks position zero against every known word and
    // a word at position zero cannot be a surname particle.
    it('replaces an unflagged word sitting at the very start', () => {
      expect(BookUtils.setBylinePrefix('Di Umberto Eco - FIC ECO', 'By', withParticles))
        .toBe('By Umberto Eco - FIC ECO');
    });

    // Di and Von both SHIP in CONFIG.BYLINE_PREFIXES, so run the two
    // real-world names through the production list rather than only the
    // override above. These are the lines that would have lost a first
    // name before the opener flag existed.
    it('protects shipped particles using the production word list', () => {
      expect(BookUtils.setBylinePrefix('Ludwig von Beethoven - 780 BEE', 'Por'))
        .toBe('Por Ludwig von Beethoven - 780 BEE');
      expect(BookUtils.setBylinePrefix('Leonardo di Caprio - FIC CAP', 'Von'))
        .toBe('Von Leonardo di Caprio - FIC CAP');
    });
  });
});

describe('getBylineOpenerWords', () => {
  it('returns only the flagged words, lowercased', () => {
    expect(BookUtils.getBylineOpenerWords([
      { value: 'By', opener: true }, { value: 'Di' }, { value: 'Por', opener: true },
    ])).toEqual(['by', 'por']);
  });

  it('is a subset of the writable words', () => {
    const all = BookUtils.getBylinePrefixWords();
    BookUtils.getBylineOpenerWords().forEach((w) => expect(all).toContain(w));
  });

  it('ignores plain-string entries, which carry no flag', () => {
    expect(BookUtils.getBylineOpenerWords(['By', 'Por'])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Collage geometry: Tilted by cover count (the tri-fold's)
// ---------------------------------------------------------------------------
describe('BookUtils.planTilted', () => {
  const W = 1913, H = 4800, GUTTER = 50;
  const SHAPES = [2 / 3, 0.64, 1, 2 / 3, 4 / 3, 0.7, 2 / 3, 0.62];   // Stretch off: the covers' own
  const ANGLES = [-45, -25, 0, 10, 45];
  const at = { top: 0, classic: 0.25, center: 0.5, lower: 0.75, bottom: 1 };
  const zone = (pos, bar = 560) => (pos === 'none' ? { zoneTop: 0, zoneBottom: 0 } : {
    zoneTop: pos === 'top' ? 0 : (H - bar) * at[pos] - 67,
    zoneBottom: pos === 'bottom' ? H : (H - bar) * at[pos] + bar + 67,
  });
  const plan = (n, pos, more = {}) => globalThis.BookUtils.planTilted({
    width: W, height: H, ...zone(pos), tiltDegree: -25, offsetDirection: 'vertical', scale: 1, gutter: GUTTER,
    share: globalThis.CONFIG.FORMATS.trifold.tiltedCoverShare, aspects: new Array(n).fill(2 / 3), ...more,
  });
  // The most any copy of each title shows.
  const shown = ({ cells }, n) => Array.from({ length: n }, (_, t) => Math.max(0, ...cells.filter((c) => c.t === t).map((c) => c.vis)));
  /** Pairs of visible copies of one title with no more than 1.5 gutters between them. */
  const beside = ({ cells }, deg) => {
    const rad = deg * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    const seen = cells.filter((c) => c.vis > 0.03);
    return seen.flatMap((a, i) => seen.slice(0, i).filter((b) => {
      const dx = a.cx - b.cx, dy = a.cy - b.cy;
      return a.t === b.t && Math.max(Math.abs(dx * cos + dy * sin) - (a.w + b.w) / 2, Math.abs(dy * cos - dx * sin) - (a.h + b.h) / 2) < 1.5 * GUTTER;
    })).length;
  };
  const places = ['top', 'classic', 'center', 'lower', 'bottom', 'none'];

  for (const n of [15, 18]) {
    for (const offsetDirection of ['vertical', 'horizontal']) {
      it(`${n} covers, ${offsetDirection} offset: every title shows, never beside itself, at any bar position and tilt`, () => {
        places.forEach((pos, p) => ANGLES.forEach((tiltDegree, a) => {
          // Alternate one shape and the covers' own, so both meet every bar position and tilt.
          const aspects = Array.from({ length: n }, (_, i) => ((p + a) % 2 ? SHAPES[i % SHAPES.length] : 2 / 3));
          const what = `${pos}, ${tiltDegree}`;
          const made = plan(n, pos, { tiltDegree, offsetDirection, aspects });
          expect(Math.min(...shown(made, n)), what).toBeGreaterThanOrEqual(0.85);
          expect(beside(made, tiltDegree), what).toBe(0);
        }));
      }, 30000);
    }
    it(`${n} covers: Cover Size 50 shows every title whole, 110 none less than 60 %`, () => {
      for (const offsetDirection of ['vertical', 'horizontal']) {
        for (const tiltDegree of [-45, 0, 45]) {
          const small = plan(n, 'classic', { tiltDegree, offsetDirection, scale: 0.5 });
          const large = plan(n, 'classic', { tiltDegree, offsetDirection, scale: 1.1 });
          expect(Math.min(...shown(small, n))).toBeGreaterThan(0.99);
          expect(Math.min(...shown(large, n))).toBeGreaterThan(0.6);
          expect(beside(small, tiltDegree) + beside(large, tiltDegree)).toBe(0);
        }
      }
    }, 30000);
  }

  it('one copy of every title with its gutters takes the share it is given', () => {
    for (const offsetDirection of ['vertical', 'horizontal']) {
      const aspects = SHAPES.concat(SHAPES.slice(0, 7));
      const { size } = plan(15, 'center', { offsetDirection, aspects });
      const area = aspects.reduce((sum, a) => sum + (size + GUTTER) * ((offsetDirection === 'vertical' ? size / a : size * a) + GUTTER), 0);
      const { zoneTop, zoneBottom } = zone('center');
      expect(area / (W * (H - zoneBottom + zoneTop))).toBeCloseTo(globalThis.CONFIG.FORMATS.trifold.tiltedCoverShare, 3);
    }
  });

  it('Cover Size scales the covers and is held to 50 to 110 %', () => {
    const { size } = plan(15, 'classic');
    expect(plan(15, 'classic', { scale: 0.8 }).size).toBeCloseTo(size * 0.8, 6);
    expect(plan(15, 'classic', { scale: 3 }).size).toBeCloseTo(size * 1.1, 6);
    expect(plan(15, 'classic', { scale: 0.1 }).size).toBeCloseTo(size * 0.5, 6);
  });

  it('covers keep their shapes and each line reads through the list in order', () => {
    const aspects = Array.from({ length: 15 }, (_, i) => SHAPES[i % SHAPES.length]);
    // Tilt 0 and a vertical offset: a line is a column, one x.
    const { cells, size } = plan(15, 'classic', { tiltDegree: 0, aspects });
    cells.forEach((c) => { expect(c.w).toBe(size); expect(c.w / c.h).toBeCloseTo(aspects[c.t], 6); });
    const columns = new Map();
    cells.forEach((c) => { const x = Math.round(c.cx); columns.set(x, (columns.get(x) || []).concat(c)); });
    expect(columns.size).toBeGreaterThan(2);
    columns.forEach((column) => {
      column.sort((a, b) => a.cy - b.cy).slice(1).forEach((c, i) => {
        expect(c.t).toBe((column[i].t + 1) % 15);
        expect(c.cy - c.h / 2 - (column[i].cy + column[i].h / 2)).toBeCloseTo(GUTTER, 6);
      });
    });
  });

  it('vis is the share left showing in one piece', () => {
    // Untilted, against the page's edges and the bar, by hand.
    const { zoneTop, zoneBottom } = zone('classic');
    const { cells } = plan(15, 'classic', { tiltDegree: 0 });
    const over = (lo, hi, from, to) => Math.max(0, Math.min(hi, to) - Math.max(lo, from));
    cells.forEach((c) => {
      const x = over(c.cx - c.w / 2, c.cx + c.w / 2, 0, W);
      const y = Math.max(over(c.cy - c.h / 2, c.cy + c.h / 2, 0, zoneTop), over(c.cy - c.h / 2, c.cy + c.h / 2, zoneBottom, H));
      expect(c.vis).toBeCloseTo(x * y / (c.w * c.h), 6);
    });
  });

  it('the search stops at its limit, counted in work done and not in time', () => {
    const LIMIT = globalThis.CONFIG.TILTED_SEARCH_LIMIT;
    const works = (bar, pos, scale, tiltDegree, offsetDirection = 'vertical') =>
      plan(18, pos, { ...zone(pos, bar * H), scale, tiltDegree, offsetDirection }).work;
    // An ordinary bar never gets there, so the limit changes nothing for it.
    for (const bar of [0.06, 0.17, 0.3]) {
      for (const scale of [0.5, 1, 1.05, 1.1]) {
        for (const tiltDegree of [-25, 5, 40]) expect(works(bar, 'classic', scale, tiltDegree)).toBeLessThan(LIMIT);
      }
    }
    // A bar over nearly the whole page does, and stops there: the placement
    // under way is finished, one of 36.
    const huge = [0.9, 0.97].flatMap((bar) => [0.5, 1].flatMap((scale) => ['vertical', 'horizontal'].map((dir) => works(bar, 'center', scale, -25, dir))));
    expect(Math.max(...huge)).toBeGreaterThanOrEqual(LIMIT);
    expect(Math.max(...huge)).toBeLessThan(LIMIT * 1.15);
    // It is the limit that stops it: with a higher one the search goes on.
    const cut = works(0.97, 'center', 0.5, -25);
    globalThis.CONFIG.TILTED_SEARCH_LIMIT = Infinity;
    try {
      expect(works(0.97, 'center', 0.5, -25)).toBeGreaterThan(cut * 2);
    } finally {
      globalThis.CONFIG.TILTED_SEARCH_LIMIT = LIMIT;
    }
  }, 30000);

  it('the same input gives the same plan', () => {
    expect(plan(18, 'lower')).toEqual(plan(18, 'lower'));
  });

  it('odd shapes, a bar over the whole page and one cover still give a plan', () => {
    const banner = Array.from({ length: 15 }, (_, i) => (i === 3 ? 3 : i === 9 ? 0.35 : NaN));
    for (const offsetDirection of ['vertical', 'horizontal']) {
      const made = plan(15, 'classic', { aspects: banner, offsetDirection });
      expect(Math.min(...shown(made, 15))).toBeGreaterThan(0.6);
      expect(beside(made, -25)).toBe(0);
    }
    const { size } = plan(15, 'top', { zoneTop: 0, zoneBottom: H });
    expect(size).toBeGreaterThan(100);
    expect(plan(1, 'classic').cells.length).toBeGreaterThan(0);
    expect(plan(0, 'classic').cells).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Collage geometry: Honeycomb and Jigsaw
// ---------------------------------------------------------------------------

const CANVAS_W = 3000, CANVAS_H = 4800, GUTTER = 50;
const STANDARD_ASPECTS = [0.66, 0.68, 0.67, 0.66, 0.69, 0.67, 0.68, 0.66, 0.66, 0.67,
  0.65, 0.68, 0.67, 0.67, 0.66, 0.69, 0.66, 0.68, 0.66, 0.67];
const MIXED_ASPECTS = [0.66, 1.0, 0.68, 1.3, 0.55, 0.67, 0.8, 0.66, 0.62, 0.72,
  0.6, 1.25, 0.75, 0.67, 0.9, 0.7, 0.85, 0.68, 0.5, 0.71];
// Title bar zones at Tilted's heights for a 480px bar with 83px margins.
function barZone(pos) {
  const bh = 480, m = 83;
  const y = { top: 0, classic: (CANVAS_H - bh) * 0.25, center: (CANVAS_H - bh) / 2,
    lower: (CANVAS_H - bh) * 0.75, bottom: CANVAS_H - bh }[pos];
  return { zoneTop: y - m, zoneBottom: y + bh + m };
}

describe('BookUtils.seededRandom', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = globalThis.BookUtils.seededRandom(42), b = globalThis.BookUtils.seededRandom(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });
  it('stays in [0, 1) and differs between seeds', () => {
    const a = globalThis.BookUtils.seededRandom(1), b = globalThis.BookUtils.seededRandom(2);
    const va = Array.from({ length: 50 }, () => a());
    va.forEach((v) => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); });
    expect(va).not.toEqual(Array.from({ length: 50 }, () => b()));
  });
});

describe('BookUtils.pickRhythmTitle', () => {
  it('returns the preferred title when no copy is near', () => {
    expect(globalThis.BookUtils.pickRhythmTitle([], 12, 0, 0, 5, 1, 100)).toBe(5);
  });
  it('wraps the preferred index around the list', () => {
    expect(globalThis.BookUtils.pickRhythmTitle([], 12, 0, 0, 13, 1, 100)).toBe(1);
    expect(globalThis.BookUtils.pickRhythmTitle([], 12, 0, 0, -1, -1, 100)).toBe(11);
  });
  it('steps along the list in the given direction past a nearby copy', () => {
    const placed = [{ cx: 10, cy: 0, t: 5 }, { cx: 20, cy: 0, t: 6 }];
    expect(globalThis.BookUtils.pickRhythmTitle(placed, 12, 0, 0, 5, 1, 100)).toBe(7);
    expect(globalThis.BookUtils.pickRhythmTitle(placed, 12, 0, 0, 6, -1, 100)).toBe(4);
  });
  it('ignores copies farther away than the spacing', () => {
    const placed = [{ cx: 500, cy: 0, t: 5 }];
    expect(globalThis.BookUtils.pickRhythmTitle(placed, 12, 0, 0, 5, 1, 100)).toBe(5);
  });
});

describe('BookUtils.planHoneycomb and assignHoneycombTitles', () => {
  const combos = [];
  [12, 16, 20].forEach((n) => ['top', 'classic', 'center', 'lower', 'bottom', 'none'].forEach((pos) => combos.push([n, pos])));

  it.each(combos)('%i covers, bar %s: whole cells for every title, on canvas and clear of the bar', (n, pos) => {
    const zone = pos === 'none' ? { zoneTop: -1, zoneBottom: -1 } : barZone(pos);
    const plan = globalThis.BookUtils.planHoneycomb({ width: CANVAS_W, height: CANVAS_H, count: n, gutter: GUTTER, ...zone });
    expect(plan).not.toBeNull();
    const full = plan.cells.filter((c) => c.full);
    expect(full.length).toBeGreaterThanOrEqual(n);
    full.forEach((c) => {
      expect(c.cx - plan.dx / 2).toBeGreaterThanOrEqual(0);
      expect(c.cx + plan.dx / 2).toBeLessThanOrEqual(CANVAS_W);
      expect(c.cy - plan.r).toBeGreaterThanOrEqual(0);
      expect(c.cy + plan.r).toBeLessThanOrEqual(CANVAS_H);
      if (pos !== 'none') expect(c.cy + plan.r <= zone.zoneTop || c.cy - plan.r >= zone.zoneBottom).toBe(true);
    });
  });

  it.each(combos)('%i covers, bar %s: each title whole once, and no cell touches its own title', (n, pos) => {
    const zone = pos === 'none' ? { zoneTop: -1, zoneBottom: -1 } : barZone(pos);
    const plan = globalThis.BookUtils.planHoneycomb({ width: CANVAS_W, height: CANVAS_H, count: n, gutter: GUTTER, ...zone });
    const { titles, whole } = globalThis.BookUtils.assignHoneycombTitles(plan.cells, n, plan.dx);
    titles.forEach((t) => { expect(t).toBeGreaterThanOrEqual(0); expect(t).toBeLessThan(n); });
    const wholeTitles = titles.filter((_, i) => whole[i]);
    expect(wholeTitles.slice().sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    whole.forEach((w, i) => { if (w) expect(plan.cells[i].full).toBe(true); });
    for (let a = 0; a < plan.cells.length; a++) {
      for (let b = a + 1; b < plan.cells.length; b++) {
        const d = Math.hypot(plan.cells[a].cx - plan.cells[b].cx, plan.cells[a].cy - plan.cells[b].cy);
        if (d < plan.dx * 1.1) expect(titles[a]).not.toBe(titles[b]);
      }
    }
  });

  const scaled = [];
  [12, 20].forEach((n) => ['classic', 'center', 'none'].forEach((pos) => [0.5, 0.75].forEach((sc) => scaled.push([n, pos, sc]))));
  it.each(scaled)('%i covers, bar %s, Cover Size %s: smaller cells that keep both rules', (n, pos, sc) => {
    const zone = pos === 'none' ? { zoneTop: -1, zoneBottom: -1 } : barZone(pos);
    const opts = { width: CANVAS_W, height: CANVAS_H, count: n, gutter: GUTTER, ...zone };
    const base = globalThis.BookUtils.planHoneycomb(opts);
    const plan = globalThis.BookUtils.planHoneycomb({ ...opts, scale: sc });
    expect(plan.r).toBeCloseTo(base.r * sc, 6);
    expect(plan.cells.length).toBeGreaterThan(base.cells.length);
    const full = plan.cells.filter((c) => c.full);
    expect(full.length).toBeGreaterThanOrEqual(n);
    full.forEach((c) => {
      if (pos !== 'none') expect(c.cy + plan.r <= zone.zoneTop || c.cy - plan.r >= zone.zoneBottom).toBe(true);
    });
    const { titles, whole } = globalThis.BookUtils.assignHoneycombTitles(plan.cells, n, plan.dx);
    expect(titles.filter((_, i) => whole[i]).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    for (let a = 0; a < plan.cells.length; a++) {
      for (let b = a + 1; b < plan.cells.length; b++) {
        const d = Math.hypot(plan.cells[a].cx - plan.cells[b].cx, plan.cells[a].cy - plan.cells[b].cy);
        if (d < plan.dx * 1.1) expect(titles[a]).not.toBe(titles[b]);
      }
    }
  });

  // Hexagons of circumradius r tile the plane, so every point sits within r
  // of some cell's centre. A point outside the bar's zone that doesn't means
  // a cell was left out that would have shown past the bar.
  const coverage = [];
  ['top', 'classic', 'center', 'lower', 'bottom'].forEach((pos) => [1.1, 1, 0.75, 0.5].forEach((sc) => coverage.push([pos, sc])));
  it.each(coverage)('bar %s, Cover Size %s: every spot outside the bar is covered by a cell', (pos, sc) => {
    const zone = barZone(pos);
    const plan = globalThis.BookUtils.planHoneycomb({ width: CANVAS_W, height: CANVAS_H, count: 12, gutter: GUTTER, ...zone, scale: sc });
    const holes = [];
    for (let y = 0; y <= CANVAS_H; y += 25) {
      if (y > zone.zoneTop && y < zone.zoneBottom) continue;
      for (let x = 0; x <= CANVAS_W; x += 25) {
        const d = Math.min(...plan.cells.map((c) => Math.hypot(c.cx - x, c.cy - y)));
        if (d > plan.r * 1.001) holes.push([x, y]);
      }
    }
    expect(holes).toEqual([]);
  });

  it('treats a missing Cover Size as 100, and clamps to 50 through 110', () => {
    const opts = { width: CANVAS_W, height: CANVAS_H, count: 12, gutter: GUTTER, ...barZone('classic') };
    const base = globalThis.BookUtils.planHoneycomb(opts);
    expect(globalThis.BookUtils.planHoneycomb({ ...opts, scale: 1 }).r).toBe(base.r);
    expect(globalThis.BookUtils.planHoneycomb({ ...opts, scale: 1.4 }).r).toBeCloseTo(base.r * 1.1, 6);
    expect(globalThis.BookUtils.planHoneycomb({ ...opts, scale: 0.2 }).r).toBeCloseTo(base.r * 0.5, 6);
  });

  // Above 100% there are fewer whole cells than titles; the rest take the
  // most visible cut cells, so every title still leads somewhere on the page.
  const enlarged = [];
  [12, 16, 20].forEach((n) => ['none', 'top', 'classic', 'center', 'bottom'].forEach((pos) => enlarged.push([n, pos])));
  it.each(enlarged)('%i covers, bar %s, Cover Size 110: every title leads once, mostly showing', (n, pos) => {
    const zone = pos === 'none' ? { zoneTop: -1, zoneBottom: -1 } : barZone(pos);
    const opts = { width: CANVAS_W, height: CANVAS_H, count: n, gutter: GUTTER, ...zone };
    const base = globalThis.BookUtils.planHoneycomb(opts);
    const plan = globalThis.BookUtils.planHoneycomb({ ...opts, scale: 1.1 });
    expect(plan.r).toBeCloseTo(base.r * 1.1, 6);
    const { titles, whole, lead } = globalThis.BookUtils.assignHoneycombTitles(plan.cells, n, plan.dx);
    expect(titles.filter((_, i) => lead[i]).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    lead.forEach((l, i) => {
      if (!l) return;
      expect(whole[i]).toBe(plan.cells[i].full);
      expect(plan.cells[i].vis).toBeGreaterThanOrEqual(0.8);
    });
    for (let a = 0; a < plan.cells.length; a++) {
      for (let b = a + 1; b < plan.cells.length; b++) {
        const d = Math.hypot(plan.cells[a].cx - plan.cells[b].cx, plan.cells[a].cy - plan.cells[b].cy);
        if (d < plan.dx * 1.1) expect(titles[a]).not.toBe(titles[b]);
      }
    }
  });

  it('keeps whole titles in list order down the page', () => {
    const plan = globalThis.BookUtils.planHoneycomb({ width: CANVAS_W, height: CANVAS_H, count: 12, gutter: GUTTER, ...barZone('classic') });
    const { titles, whole } = globalThis.BookUtils.assignHoneycombTitles(plan.cells, 12, plan.dx);
    const order = plan.cells.map((c, i) => ({ c, i })).filter(({ i }) => whole[i])
      .sort((a, b) => a.c.cy - b.c.cy || a.c.cx - b.c.cx).map(({ i }) => titles[i]);
    expect(order).toEqual(Array.from({ length: 12 }, (_, i) => i));
  });
});

describe('BookUtils.planJigsaw and layoutJigsaw', () => {
  const combos = [];
  [12, 16, 20].forEach((n) => ['standard', 'mixed'].forEach((shape) => combos.push([n, shape])));
  const setup = (n, shape) => {
    const aspects = (shape === 'standard' ? STANDARD_ASPECTS : MIXED_ASPECTS).slice(0, n);
    const plan = globalThis.BookUtils.planJigsaw(aspects, CANVAS_W, 4200);
    const tops = Array.from({ length: plan.rows }, (_, r) => r * plan.pieceHeight);
    return { aspects, plan, rows: globalThis.BookUtils.layoutJigsaw(plan, aspects, CANVAS_W, tops) };
  };

  it('uses a true grid for close-to-standard covers and free-form rows otherwise', () => {
    expect(setup(12, 'standard').plan.uniform).toBe(true);
    expect(setup(12, 'mixed').plan.uniform).toBe(false);
  });

  it.each(combos)('%i covers (%s): rows share the height and hold every title', (n, shape) => {
    const { plan } = setup(n, shape);
    expect(plan.counts.reduce((a, v) => a + v, 0)).toBe(n);
    expect(plan.pieceHeight * plan.rows).toBeCloseTo(4200, 6);
    if (plan.uniform) expect(plan.rows * plan.slots).toBeGreaterThanOrEqual(n);
  });

  it.each(combos)('%i covers (%s): each title whole once, on the page, rows run off both edges', (n, shape) => {
    const { rows } = setup(n, shape);
    const whole = rows.flat().filter((p) => p.whole);
    expect(whole.map((p) => p.t).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
    whole.forEach((p) => { expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x + p.w).toBeLessThanOrEqual(CANVAS_W); });
    rows.forEach((row) => {
      expect(row[0].x).toBeLessThanOrEqual(0);
      expect(row[row.length - 1].x + row[row.length - 1].w).toBeGreaterThanOrEqual(CANVAS_W);
      row.forEach((p, i) => { if (i) expect(p.x).toBeCloseTo(row[i - 1].x + row[i - 1].w, 6); });
    });
  });

  it.each(combos)('%i covers (%s): no piece touches its own title, sideways or across a row', (n, shape) => {
    const { rows } = setup(n, shape);
    rows.forEach((row, r) => {
      row.forEach((p, i) => { if (row[i + 1]) expect(row[i + 1].t).not.toBe(p.t); });
      (rows[r + 1] || []).forEach((q) => row.forEach((p) => {
        if (q.x <= p.x + p.w + 0.5 && q.x + q.w >= p.x - 0.5) expect(q.t).not.toBe(p.t);
      }));
    });
  });
});

describe('BookUtils.cutJigsawSeams', () => {
  const strip = (y, h, xs, bar) => ({ y, h, bar, pieces: xs.map(([x, w]) => ({ x, w })) });
  const make = () => [
    strip(0, 1000, [[-300, 700], [400, 700], [1100, 700]]),
    strip(1000, 500, [[-300, 2100]], true),       // the bar spans every piece, past both edges
    strip(1500, 1000, [[-100, 700], [600, 700]]),
    strip(2500, 1000, [[-100, 700], [600, 700]]),
  ];

  it('gives both pieces of a seam the same boundary', () => {
    const s = make();
    globalThis.BookUtils.cutJigsawSeams(s, globalThis.BookUtils.seededRandom(3), 300);
    expect(s[0].pieces[0].right).toBe(s[0].pieces[1].left);
    expect(s[0].pieces[1].bottom).toBe(s[1].pieces[0].top);
    expect(s[2].pieces[0].bottom).toBe(s[3].pieces[0].top);
  });

  it('grows the title bar\'s tabs out of both its edges, and points them up between cover rows', () => {
    const s = make();
    globalThis.BookUtils.cutJigsawSeams(s, globalThis.BookUtils.seededRandom(3), 300);
    s[1].pieces[0].top.knobs.forEach((k) => expect(k.dir).toBe('up'));
    s[1].pieces[0].bottom.knobs.forEach((k) => expect(k.dir).toBe('down'));
    expect(s[1].pieces[0].bottom.knobs.length).toBeGreaterThan(0);
    s[2].pieces[0].bottom.knobs.forEach((k) => expect(k.dir).toBe('up'));
    expect(s[1].pieces[0].top.knobs.length).toBe(3);
  });

  it('keeps each tab inside its shared segment and cuts the same way for the same seed', () => {
    const a = make(), b = make();
    globalThis.BookUtils.cutJigsawSeams(a, globalThis.BookUtils.seededRandom(9), 300);
    globalThis.BookUtils.cutJigsawSeams(b, globalThis.BookUtils.seededRandom(9), 300);
    a[2].pieces[0].bottom.knobs.forEach((k, i) => {
      expect(k.x).toBe(b[2].pieces[0].bottom.knobs[i].x);
      const inPiece = [...a[2].pieces, ...a[3].pieces].some((p) => k.x > p.x + 0.3 * 300 - 1 && k.x < p.x + p.w - 0.3 * 300 + 1);
      expect(inPiece).toBe(true);
    });
    expect(a[0].pieces[0].right.knob.y).toBe(b[0].pieces[0].right.knob.y);
  });
});

describe('BookUtils.planMasonry and planStaggered (narrow cover)', () => {
  const W = 1913, H = 4800, GAP = 50, BAR_GAP = 400 / 6;
  const POSITIONS = ['top', 'classic', 'center', 'lower', 'bottom'];
  const SHAPES = {
    even: Array(18).fill(2 / 3),
    near: [0.66, 0.65, 0.67, 0.62, 0.66, 0.64, 0.7, 0.66, 0.67, 0.65, 0.63, 0.66, 0.68, 0.66, 0.65, 0.67, 0.66, 0.64],
    mixed: [0.667, 0.75, 1, 0.66, 1.28, 0.6, 0.8, 0.667, 1, 0.66, 1.33, 0.7, 0.65, 1, 0.78, 0.66, 1.25, 0.62],
    wide: [1.3, 1, 1.25, 1, 1.4, 0.9, 1, 1.33, 0.8, 1.2, 1, 1.3, 0.77, 1, 1.1, 1.3, 1, 0.9],
  };
  const planned = new Map(); // the tests below ask for the same plans
  const plan = (kind, aspects, position, barHeight) => {
    const key = [kind, position, barHeight, ...aspects].join();
    if (!planned.has(key)) {
      planned.set(key, BookUtils[kind]({
        aspects, position, barHeight, width: W, height: H, gutter: GAP, titleGutter: BAR_GAP,
        ...CONFIG.FORMATS.trifold[kind === 'planMasonry' ? 'masonry' : 'staggered'],
      }));
    }
    return planned.get(key);
  };
  // What is left of each cover once it is cut to its region.
  const seen = (p) => p.covers.map((c) => {
    const r = p.regions ? p.regions[c.region] : { y: 0, h: H };
    return { ...c, x0: Math.max(0, c.x), x1: Math.min(W, c.x + c.w), y0: Math.max(r.y, c.y), y1: Math.min(r.y + r.h, c.y + c.h) };
  });
  // No bar, the bars of one to four header lines (A29), and two far larger.
  const BARS = [0, 290, 380, 530, 670, 820, 1200, 2400];
  const combos = [];
  ['planMasonry', 'planStaggered'].forEach((kind) => [15, 18].forEach((n) => Object.keys(SHAPES).forEach((s) => combos.push([kind, n, s]))));

  it.each(combos)('%s, %i covers, %s: every title whole once, clear of the bar', (kind, n, shape) => {
    POSITIONS.forEach((pos) => BARS.forEach((bar) => {
      const p = plan(kind, SHAPES[shape].slice(0, n), pos, bar);
      const whole = seen(p).filter((c) => c.whole);
      expect(whole.map((c) => c.t).sort((a, b) => a - b), `${pos} ${bar}`).toEqual(Array.from({ length: n }, (_, i) => i));
      whole.forEach((c) => {
        expect(c.x1 - c.x0).toBeCloseTo(c.w, 0);
        expect(c.y1 - c.y0).toBeCloseTo(c.h, 0);
        if (bar) expect(c.y1 <= p.barY - BAR_GAP + 0.6 || c.y0 >= p.barY + bar + BAR_GAP - 0.6, `${pos} ${bar}`).toBe(true);
      });
    }));
  });

  it.each(combos)('%s, %i covers, %s: no cover overlaps another or touches its own title', (kind, n, shape) => {
    POSITIONS.forEach((pos) => BARS.forEach((bar) => {
      const covers = seen(plan(kind, SHAPES[shape].slice(0, n), pos, bar));
      const close = [];
      covers.forEach((a, i) => covers.slice(i + 1).forEach((b) => {
        const gap = Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1);
        if (gap < (a.t === b.t ? GAP * 1.2 : GAP) - 0.6) close.push([a.t, b.t, gap]);
      }));
      expect(close, `${pos} ${bar}`).toEqual([]);
    }));
  });

  it.each(combos)('%s, %i covers, %s: every strip is filled to both ends, one gutter between covers', (kind, n, shape) => {
    const along = kind === 'planMasonry' ? ['y', 'h', 'y0', 'y1'] : ['x', 'w', 'x0', 'x1'];
    POSITIONS.forEach((pos) => {
      const p = plan(kind, SHAPES[shape].slice(0, n), pos, 530);
      const strips = new Map();
      seen(p).forEach((c) => strips.set(c.strip, [...(strips.get(c.strip) || []), c]));
      expect(strips.size).toBe(p.rows || p.columns * p.regions.length);
      strips.forEach((covers) => {
        covers.sort((a, b) => a[along[0]] - b[along[0]]);
        const r = kind === 'planMasonry' ? p.regions[covers[0].region] : { y: 0, h: W };
        expect(covers[0][along[2]]).toBeLessThanOrEqual(r.y + GAP + 0.6);
        expect(covers[covers.length - 1][along[3]]).toBeGreaterThanOrEqual(r.y + r.h - GAP - 0.6);
        covers.slice(1).forEach((c, i) => expect(c[along[0]] - covers[i][along[0]] - covers[i][along[1]]).toBeCloseTo(GAP, 3));
      });
    });
  });

  it('Masonry: four columns for books at 15 and 18, however tall the usual headers', () => {
    [15, 18].forEach((n) => ['even', 'near'].forEach((s) => POSITIONS.forEach((pos) => BARS.slice(1, 6).forEach((bar) => {
      expect(plan('planMasonry', SHAPES[s].slice(0, n), pos, bar).columns, `${n} ${s} ${pos} ${bar}`).toBe(4);
    }))));
  });

  it('Masonry: the bar stays within 4% of the page of its place, exact at the top and bottom', () => {
    const place = { top: 0, classic: 0.22, center: 0.5, lower: 0.75, bottom: 1 };
    Object.keys(SHAPES).forEach((s) => POSITIONS.forEach((pos) => BARS.slice(1).forEach((bar) => {
      const off = plan('planMasonry', SHAPES[s], pos, bar).barY - (H - bar) * place[pos];
      expect(Math.abs(off)).toBeLessThanOrEqual(pos === 'top' || pos === 'bottom' ? 0 : CONFIG.FORMATS.trifold.masonry.maxBarMove * H + 0.001);
    })));
  });

  it('Staggered: rows of one height, the bar after the bifold\'s share of them, 5 or 6 rows for books', () => {
    [15, 18].forEach((n) => ['even', 'near'].forEach((s) => POSITIONS.forEach((pos) => {
      const p = plan('planStaggered', SHAPES[s].slice(0, n), pos, 530);
      expect(p.rows).toBeGreaterThanOrEqual(n === 15 ? 5 : 6);
      expect(p.rows).toBeLessThanOrEqual(6);
      const tops = [...new Set(p.covers.map((c) => Math.round(c.y)))].sort((a, b) => a - b);
      expect(tops).toHaveLength(p.rows);
      const above = tops.filter((y) => y < p.barY).length;
      expect(above).toBe({ top: 0, classic: 1, center: Math.floor(p.rows / 2), lower: p.rows - 1, bottom: p.rows }[pos]);
      expect(Math.max(...p.covers.map((c) => c.y + c.h))).toBeCloseTo(pos === 'bottom' ? H - 530 - BAR_GAP : H, 3);
    })));
  });

  it('Staggered: gaps of neighbouring rows never line up for same-shape covers', () => {
    [15, 18].forEach((n) => POSITIONS.forEach((pos) => BARS.slice(1, 6).forEach((bar) => {
      const p = plan('planStaggered', SHAPES.even.slice(0, n), pos, bar);
      const pitch = p.rowHeight * 2 / 3 + GAP;
      const rows = Array.from({ length: p.rows }, (_, r) => p.covers.filter((c) => c.strip === r).map((c) => c.x));
      rows.slice(1).forEach((row, r) => row.forEach((x) => {
        const d = Math.min(...rows[r].map((y) => Math.abs(((x - y) % pitch + pitch) % pitch)).map((v) => Math.min(v, pitch - v)));
        expect(d / pitch, `${n} ${pos} ${bar}`).toBeGreaterThan(0.2);
      }));
    })));
  });

  it('draws covers of extreme shapes, and still fills the page when a bar leaves no room for every title', () => {
    const odd = [0.3, 3, 0.5, 2, 1, 0.66, 0.66, 1.5, 0.4, 0.66, 0.66, 1, 1, 2.5, 0.66];
    ['planMasonry', 'planStaggered'].forEach((kind) => POSITIONS.forEach((pos) => {
      expect(new Set(plan(kind, odd, pos, 530).covers.filter((c) => c.whole).map((c) => c.t)).size).toBe(15);
      [4500, 4600].forEach((bar) => {
        const p = plan(kind, SHAPES.even, pos, bar);
        expect(p.covers.length, `${kind} ${pos} ${bar}`).toBeGreaterThan(0);
        expect(p.barY >= 0 && p.barY + bar <= H, `${kind} ${pos} ${bar}: bar at ${p.barY}`).toBe(true);
        if (pos === 'top') expect(p.barY).toBe(0);
        if (pos === 'bottom') expect(p.barY).toBe(H - bar);
        seen(p).forEach((c) => expect(c.y1 <= p.barY || c.y0 >= p.barY + bar).toBe(true));
      });
    }));
  });

  it('Staggered: a cover too wide for the page is centered in a row of its own, the rest still whole', () => {
    const banner = [...SHAPES.near.slice(0, 7), 9, ...SHAPES.near.slice(8, 15)];
    POSITIONS.forEach((pos) => {
      const p = plan('planStaggered', banner, pos, 530);
      const covers = seen(p);
      const cut = covers.filter((c) => c.whole && c.x1 - c.x0 < c.w - 1);
      expect(cut.map((c) => c.t)).toEqual([7]);
      expect(cut[0].x + cut[0].w / 2).toBeCloseTo(W / 2, 3);
      expect(new Set(covers.filter((c) => c.whole).map((c) => c.t)).size).toBe(15);
      expect(p.barY >= 0 && p.barY + 530 <= H).toBe(true);
      expect(p.covers.filter((c) => c.y < p.barY).length > 0).toBe(pos !== 'top');
    });
  });

  it('a bar that leaves no room at all keeps the place the menu gives it', () => {
    ['planMasonry', 'planStaggered'].forEach((kind) => {
      expect(POSITIONS.map((pos) => Math.round(plan(kind, SHAPES.even, pos, 4750).barY)), kind).toEqual([0, 11, 25, 38, 50]);
      POSITIONS.forEach((pos) => expect(plan(kind, SHAPES.even, pos, 5000).barY).toBe(0));
    });
  });
});

describe('sanitizeImageSrc', () => {
  const s = (v) => BookUtils.sanitizeImageSrc(v);

  it('keeps http(s) and data:image addresses', () => {
    expect(s('https://covers.openlibrary.org/b/id/1-L.jpg')).toBe('https://covers.openlibrary.org/b/id/1-L.jpg');
    expect(s('http://example.org/a.png')).toBe('http://example.org/a.png');
    expect(s('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA');
    expect(s('DATA:IMAGE/PNG;base64,AAAA')).toBe('DATA:IMAGE/PNG;base64,AAAA');
  });

  it('keeps relative paths (branded logos) and IndexedDB image refs', () => {
    expect(s('assets/img/libraries/sanrafael/logo.png')).toBe('assets/img/libraries/sanrafael/logo.png');
    expect(s('/assets/img/libraries/x/logo.png')).toBe('/assets/img/libraries/x/logo.png');
    // The undo pipeline's ref prefix must never be read as a scheme.
    expect(s('__idbimg:12')).toBe('__idbimg:12');
  });

  it('drops every other scheme', () => {
    expect(s('javascript:alert(1)')).toBeNull();
    expect(s(' JavaScript:alert(1)')).toBeNull();
    expect(s('data:text/html,<script>x</script>')).toBeNull();
    expect(s('file:///etc/passwd')).toBeNull();
    expect(s('blob:https://x/1')).toBeNull();
  });

  it('returns null for empty and non-string input', () => {
    expect(s('')).toBeNull();
    expect(s('   ')).toBeNull();
    expect(s(null)).toBeNull();
    expect(s(undefined)).toBeNull();
    expect(s(42)).toBeNull();
    expect(s({ src: 'https://x' })).toBeNull();
  });
});

describe('BookUtils.isTrifoldAvailable', () => {
  const avail = (o) => BookUtils.isTrifoldAvailable(o);

  it('is always available when the flag is on', () => {
    expect(avail({ enabled: true, hostname: 'booklister.org', search: '' })).toBe(true);
    expect(avail({ enabled: true })).toBe(true);
  });

  it('ignores ?trifold=1 on production and branded hosts', () => {
    for (const hostname of ['booklister.org', 'www.booklister.org', 'sonoma.booklister.org', 'blubrd92.github.io', '192.168.1.5']) {
      expect(avail({ enabled: false, hostname, search: '?trifold=1' })).toBe(false);
    }
  });

  it('accepts ?trifold=1 on localhost, 127.0.0.1 and *.pages.dev', () => {
    for (const hostname of ['localhost', '127.0.0.1', 'trifold.booklist-maker.pages.dev', 'abc123.x.pages.dev']) {
      expect(avail({ enabled: false, hostname, search: '?trifold=1' })).toBe(true);
    }
  });

  it('needs the parameter to be exactly 1', () => {
    const base = { enabled: false, hostname: 'localhost' };
    expect(avail({ ...base, search: '' })).toBe(false);
    expect(avail({ ...base, search: '?trifold=0' })).toBe(false);
    expect(avail({ ...base, search: '?trifold=10' })).toBe(false);
    expect(avail({ ...base, search: '?trifold' })).toBe(false);
    expect(avail({ ...base, search: '?notrifold=1' })).toBe(false);
    expect(avail({ ...base, search: '?library=sonoma&trifold=1' })).toBe(true);
    expect(avail({ ...base, search: 'trifold=1' })).toBe(true);
  });

  it('on *.pages.dev, the remembered toggle decides when the address says nothing', () => {
    const base = { enabled: false, hostname: 'abc123.booklist-maker.pages.dev', search: '' };
    expect(avail(base)).toBe(false);
    expect(avail({ ...base, remembered: '1' })).toBe(true);
    expect(avail({ ...base, remembered: '0' })).toBe(false);
    expect(avail({ ...base, remembered: 'yes' })).toBe(false);
    expect(avail({ ...base, search: '?library=sonoma', remembered: '1' })).toBe(true);
  });

  it('on *.pages.dev, ?trifold=1 and ?trifold=0 beat the remembered toggle', () => {
    const base = { enabled: false, hostname: 'abc123.booklist-maker.pages.dev' };
    expect(avail({ ...base, search: '?trifold=1', remembered: '0' })).toBe(true);
    expect(avail({ ...base, search: '?trifold=0', remembered: '1' })).toBe(false);
    expect(avail({ ...base, search: '?trifold=0' })).toBe(false);
  });

  it('defaults on for the trifold branch alias unless the toggle is off', () => {
    const base = { enabled: false, hostname: 'trifold.booklist-maker.pages.dev', search: '' };
    expect(avail(base)).toBe(true);
    expect(avail({ ...base, remembered: null })).toBe(true);
    expect(avail({ ...base, hostname: 'TRIFOLD.booklist-maker.pages.dev' })).toBe(true);
    expect(avail({ ...base, remembered: '0' })).toBe(false);
    expect(avail({ ...base, search: '?trifold=0' })).toBe(false);
    for (const hostname of ['main.booklist-maker.pages.dev', 'trifold-2.booklist-maker.pages.dev', 'x.trifold.pages.dev']) {
      expect(avail({ ...base, hostname })).toBe(false);
    }
  });

  it('ignores the remembered toggle on localhost and production hosts', () => {
    for (const hostname of ['localhost', '127.0.0.1', 'booklister.org', 'sonoma.booklister.org', 'trifold.booklister.org']) {
      expect(avail({ enabled: false, hostname, search: '', remembered: '1' })).toBe(false);
    }
    expect(avail({ enabled: false, hostname: 'localhost', search: '?trifold=1', remembered: '0' })).toBe(true);
  });

  it('does not treat lookalike hosts as previews', () => {
    expect(avail({ enabled: false, hostname: 'pages.dev', search: '?trifold=1' })).toBe(false);
    expect(avail({ enabled: false, hostname: 'evilpages.dev', search: '?trifold=1' })).toBe(false);
    expect(avail({ enabled: false, hostname: 'localhost.example.com', search: '?trifold=1' })).toBe(false);
  });

  it('is false for missing or malformed input', () => {
    expect(avail()).toBe(false);
    expect(avail({})).toBe(false);
    expect(avail({ enabled: 'yes', hostname: 'booklister.org' })).toBe(false);
    expect(avail({ enabled: false, hostname: null, search: null })).toBe(false);
  });
});

describe('BookUtils.resolveFormat', () => {
  const r = (v, a) => BookUtils.resolveFormat(v, a);

  it('reads a missing or unknown value as the default format', () => {
    expect(CONFIG.DEFAULT_FORMAT).toBe('bifold');
    for (const v of [undefined, null, '', 'quadfold', 'TRIFOLD', 3, {}, 'toString', '__proto__']) {
      expect(r(v, true)).toEqual({ saved: 'bifold', shown: 'bifold' });
      expect(r(v, false)).toEqual({ saved: 'bifold', shown: 'bifold' });
    }
  });

  it('shows a tri-fold list as a tri-fold when the format is available', () => {
    expect(r('trifold', true)).toEqual({ saved: 'trifold', shown: 'trifold' });
    expect(r('bifold', true)).toEqual({ saved: 'bifold', shown: 'bifold' });
  });

  it('shows a tri-fold list as a bifold when unavailable, but keeps it saved as tri-fold', () => {
    expect(r('trifold', false)).toEqual({ saved: 'trifold', shown: 'bifold' });
    expect(r('trifold', undefined)).toEqual({ saved: 'trifold', shown: 'bifold' });
    expect(r('trifold', 'yes')).toEqual({ saved: 'trifold', shown: 'bifold' });
  });

  it('accepts every format in CONFIG.FORMATS', () => {
    for (const key of Object.keys(CONFIG.FORMATS)) {
      expect(r(key, true).saved).toBe(key);
    }
  });
});

describe('BookUtils.getPageLayout', () => {
  it('lays the bifold out as today: two 528 px panels per page, the centre fold only', () => {
    const l = BookUtils.getPageLayout('bifold');
    expect(l.pages.map(p => p.id)).toEqual(['print-page-1', 'print-page-2']);
    expect(l.pages[0].panels).toEqual([
      { id: 'back-cover-panel', widthPx: 528 },
      { id: 'front-cover-panel', widthPx: 528 },
    ]);
    expect(l.pages[1].panels).toEqual([
      { id: 'inside-left-panel', widthPx: 528 },
      { id: 'inside-right-panel', widthPx: 528 },
    ]);
    for (const p of l.pages) {
      expect(p.centreFold).toBe(true);
      expect(p.foldsPx).toEqual([]);
      expect(p.foldTicks).toBe(false);
    }
    expect(l.hiddenPanelIds.sort()).toEqual(['flap-panel', 'inside-middle-panel']);
  });

  it('lays the tri-fold out at printer widths (SPEC section 2)', () => {
    const l = BookUtils.getPageLayout('trifold');
    expect(l.pages[0].panels).toEqual([
      { id: 'flap-panel', widthPx: 348 },
      { id: 'back-cover-panel', widthPx: 354 },
      { id: 'front-cover-panel', widthPx: 354 },
    ]);
    expect(l.pages[1].panels).toEqual([
      { id: 'inside-left-panel', widthPx: 354 },
      { id: 'inside-middle-panel', widthPx: 354 },
      { id: 'inside-right-panel', widthPx: 348 },
    ]);
    expect(l.pages[0].foldsPx).toEqual([348, 702]);
    expect(l.pages[1].foldsPx).toEqual([354, 708]);
    for (const p of l.pages) expect(p.centreFold).toBe(false);
    // Printed fold ticks: only on the inside, which faces you while you fold.
    expect(l.pages.map(p => p.foldTicks)).toEqual([false, true]);
    expect(l.hiddenPanelIds).toEqual([]);
  });

  it('reads an unknown format as the default', () => {
    expect(BookUtils.getPageLayout('quadfold')).toEqual(BookUtils.getPageLayout(CONFIG.DEFAULT_FORMAT));
    expect(BookUtils.getPageLayout(undefined)).toEqual(BookUtils.getPageLayout('bifold'));
  });

  it('returns copies, never the CONFIG table itself', () => {
    const l = BookUtils.getPageLayout('trifold');
    l.pages[0].panels[0].widthPx = 1;
    expect(CONFIG.FORMATS.trifold.pages[0].panels[0].widthPx).toBe(348);
  });
});

describe('BookUtils.getFormatSlotCount', () => {
  it('is each format\'s title limit with no back elements', () => {
    expect(BookUtils.getFormatSlotCount('bifold')).toBe(15);
    expect(BookUtils.getFormatSlotCount('trifold')).toBe(20);
    for (const key of Object.keys(CONFIG.FORMATS)) {
      expect(BookUtils.getFormatSlotCount(key)).toBe(CONFIG.FORMATS[key].maxBooks[0]);
      expect(BookUtils.getFormatSlotCount(key)).toBeLessThanOrEqual(CONFIG.LIST_SLOTS);
    }
  });

  it('the bifold keeps the slot count it has always had', () => {
    expect(BookUtils.getFormatSlotCount('bifold')).toBe(CONFIG.TOTAL_SLOTS);
  });

  it('reads an unknown format as the default', () => {
    for (const v of [undefined, null, '', 'quadfold', 'toString', '__proto__']) {
      expect(BookUtils.getFormatSlotCount(v)).toBe(BookUtils.getFormatSlotCount(CONFIG.DEFAULT_FORMAT));
    }
  });
});

describe('BookUtils.getFormatBooks', () => {
  const list = () => Array.from({ length: 20 }, (_, i) => ({ key: 'k' + i, isBlank: false, includeInCollage: true }));

  it('gives the bifold its first 15 slots and the tri-fold all 20', () => {
    const l = list();
    expect(BookUtils.getFormatBooks(l, 'bifold').map(b => b.key)).toEqual(l.slice(0, 15).map(b => b.key));
    expect(BookUtils.getFormatBooks(l, 'trifold')).toHaveLength(20);
  });

  it('returns the same objects, so edits through it reach the list', () => {
    const l = list();
    BookUtils.getFormatBooks(l, 'bifold')[3].title = 'Edited';
    expect(l[3].title).toBe('Edited');
  });

  it('does not change the list', () => {
    const l = list();
    BookUtils.getFormatBooks(l, 'bifold');
    expect(l).toHaveLength(20);
  });

  it('a hidden title is not starred or counted for the bifold cover', () => {
    const l = list().map((b, i) => ({ ...b, includeInCollage: i >= 15 }));
    expect(BookUtils.getStarredBooks(BookUtils.getFormatBooks(l, 'bifold'))).toHaveLength(0);
    expect(BookUtils.getStarredBooks(BookUtils.getFormatBooks(l, 'trifold'))).toHaveLength(5);
  });

  it('handles a short list and a non-array', () => {
    expect(BookUtils.getFormatBooks([{ key: 'a' }], 'bifold')).toHaveLength(1);
    expect(BookUtils.getFormatBooks(null, 'bifold')).toEqual([]);
    expect(BookUtils.getFormatBooks(undefined, 'trifold')).toEqual([]);
  });
});

describe('BookUtils.getDrafterConfig', () => {
  const defaults = () => globalThis.CONFIG.DRAFTER_DEFAULTS;

  it('asks on the bifold for exactly the defaults, in the same order', () => {
    // JSON, because the request must stay what it was before the tri-fold.
    expect(JSON.stringify(globalThis.BookUtils.getDrafterConfig('bifold'))).toBe(JSON.stringify(defaults()));
  });

  it('changes only the word target on the tri-fold', () => {
    expect(globalThis.BookUtils.getDrafterConfig('trifold'))
      .toEqual({ ...defaults(), TARGET_WORDS_MIN: 40, TARGET_WORDS_MAX: 42 });
  });

  it('returns a copy', () => {
    globalThis.BookUtils.getDrafterConfig('bifold').DRAFT_COUNT = 99;
    expect(defaults().DRAFT_COUNT).toBe(3);
  });
});

describe('BookUtils.padBooklist', () => {
  it('pads a 15-slot list from before the tri-fold to LIST_SLOTS blank slots', () => {
    const old = Array.from({ length: 15 }, (_, i) => ({ key: 'k' + i, isBlank: false }));
    const padded = BookUtils.padBooklist(old);
    expect(padded).toHaveLength(CONFIG.LIST_SLOTS);
    expect(padded.slice(0, 15)).toEqual(old);
    expect(padded.slice(15).every(b => b.isBlank)).toBe(true);
    expect(old).toHaveLength(15); // the input is not changed
  });

  it('keeps every title of a 20-slot list', () => {
    const full = Array.from({ length: 20 }, (_, i) => ({ key: 'k' + i, isBlank: false }));
    expect(BookUtils.padBooklist(full).map(b => b.key)).toEqual(full.map(b => b.key));
  });

  it('drops only what is past LIST_SLOTS', () => {
    const long = Array.from({ length: 25 }, (_, i) => ({ key: 'k' + i }));
    expect(BookUtils.padBooklist(long).map(b => b.key)).toEqual(long.slice(0, 20).map(b => b.key));
  });

  it('uses the blank factory it is given, else createBlankBook', () => {
    expect(BookUtils.padBooklist([], () => ({ marker: true })).every(b => b.marker)).toBe(true);
    const blanks = BookUtils.padBooklist(null);
    expect(blanks).toHaveLength(20);
    expect(new Set(blanks.map(b => b.key)).size).toBe(20);
    expect(blanks.every(b => b.isBlank)).toBe(true);
  });
});

describe('BookUtils.keyMatchesWork / workKeyOf', () => {
  it('matches the plain key and a #-suffixed copy of it', () => {
    expect(BookUtils.keyMatchesWork('/works/OL1W', '/works/OL1W')).toBe(true);
    expect(BookUtils.keyMatchesWork('/works/OL1W#3f2a-uuid', '/works/OL1W')).toBe(true);
  });

  it('does not match another work that shares a prefix', () => {
    expect(BookUtils.keyMatchesWork('/works/OL12W', '/works/OL1W')).toBe(false);
    expect(BookUtils.keyMatchesWork('/works/OL12W#x', '/works/OL1W')).toBe(false);
    expect(BookUtils.keyMatchesWork('/works/OL1W', '/works/OL1W#x')).toBe(false);
  });

  it('rejects non-strings and an empty work key', () => {
    expect(BookUtils.keyMatchesWork(null, '/works/OL1W')).toBe(false);
    expect(BookUtils.keyMatchesWork('/works/OL1W', undefined)).toBe(false);
    expect(BookUtils.keyMatchesWork('', '')).toBe(false);
  });

  it('workKeyOf strips the copy suffix and leaves other keys alone', () => {
    expect(BookUtils.workKeyOf('/works/OL1W#3f2a-uuid')).toBe('/works/OL1W');
    expect(BookUtils.workKeyOf('/works/OL1W')).toBe('/works/OL1W');
    expect(BookUtils.workKeyOf('quickadd-1-abc')).toBe('quickadd-1-abc');
    expect(BookUtils.workKeyOf(42)).toBe('');
  });

  it('a copy key round-trips to the work it came from', () => {
    const copy = '/works/OL7W#' + 'a-b-c';
    expect(BookUtils.keyMatchesWork(copy, BookUtils.workKeyOf(copy))).toBe(true);
  });
});

describe('BookUtils.getTitlePanels', () => {
  it('places the bifold 5 per panel: inside left, inside right, back', () => {
    expect(BookUtils.getTitlePanels('bifold')).toEqual([
      { id: 'inside-left-panel', start: 0, slots: 5, back: false },
      { id: 'inside-right-panel', start: 5, slots: 5, back: false },
      { id: 'back-cover-panel', start: 10, slots: 5, back: true },
    ]);
  });

  it('places the tri-fold 4 per panel, inside spread first, then flap, then back', () => {
    expect(BookUtils.getTitlePanels('trifold')).toEqual([
      { id: 'inside-left-panel', start: 0, slots: 4, back: false },
      { id: 'inside-middle-panel', start: 4, slots: 4, back: false },
      { id: 'inside-right-panel', start: 8, slots: 4, back: false },
      { id: 'flap-panel', start: 12, slots: 4, back: false },
      { id: 'back-cover-panel', start: 16, slots: 4, back: true },
    ]);
  });

  it('covers exactly each format\'s slots, one back panel, no gaps', () => {
    for (const key of Object.keys(CONFIG.FORMATS)) {
      const panels = BookUtils.getTitlePanels(key);
      let next = 0;
      for (const p of panels) {
        expect(p.start).toBe(next);
        next += p.slots;
      }
      expect(next).toBe(BookUtils.getFormatSlotCount(key));
      expect(panels.filter(p => p.back)).toHaveLength(1);
      expect(panels[panels.length - 1].back).toBe(true);
    }
  });

  it('reads an unknown format as the default', () => {
    for (const v of [undefined, null, '', 'quadfold', 'toString']) {
      expect(BookUtils.getTitlePanels(v)).toEqual(BookUtils.getTitlePanels(CONFIG.DEFAULT_FORMAT));
    }
  });
});

describe('BookUtils.countBackElements', () => {
  it('counts the shown QR block and logo', () => {
    expect(BookUtils.countBackElements(false, false)).toBe(0);
    expect(BookUtils.countBackElements(true, false)).toBe(1);
    expect(BookUtils.countBackElements(false, true)).toBe(1);
    expect(BookUtils.countBackElements(true, true)).toBe(2);
  });
});

describe('BookUtils.getMaxBooks', () => {
  it('gives the bifold 15 / 14 / 13, as the old constants do', () => {
    expect(BookUtils.getMaxBooks('bifold', 0)).toBe(CONFIG.MAX_BOOKS_FULL);
    expect(BookUtils.getMaxBooks('bifold', 1)).toBe(CONFIG.MAX_BOOKS_ONE_ELEMENT);
    expect(BookUtils.getMaxBooks('bifold', 2)).toBe(CONFIG.MAX_BOOKS_BOTH_ELEMENTS);
  });

  it('gives the tri-fold 20 / 19 / 18', () => {
    expect(BookUtils.getMaxBooks('trifold', 0)).toBe(20);
    expect(BookUtils.getMaxBooks('trifold', 1)).toBe(19);
    expect(BookUtils.getMaxBooks('trifold', 2)).toBe(18);
  });

  it('clamps odd counts and reads an unknown format as the default', () => {
    expect(BookUtils.getMaxBooks('trifold', -1)).toBe(20);
    expect(BookUtils.getMaxBooks('trifold', 5)).toBe(18);
    expect(BookUtils.getMaxBooks('trifold', undefined)).toBe(20);
    expect(BookUtils.getMaxBooks('quadfold', 2)).toBe(BookUtils.getMaxBooks(CONFIG.DEFAULT_FORMAT, 2));
  });
});

describe('BookUtils.getBackTitleSlots', () => {
  it('gives the bifold back 5 / 4 / 3 titles', () => {
    expect([0, 1, 2].map(n => BookUtils.getBackTitleSlots('bifold', n))).toEqual([5, 4, 3]);
  });

  it('gives the tri-fold back 4 / 3 / 2 titles', () => {
    expect([0, 1, 2].map(n => BookUtils.getBackTitleSlots('trifold', n))).toEqual([4, 3, 2]);
  });

  it('agrees with the limit: the other panels plus the back titles make maxBooks', () => {
    for (const key of Object.keys(CONFIG.FORMATS)) {
      const front = BookUtils.getTitlePanels(key).filter(p => !p.back)
        .reduce((sum, p) => sum + p.slots, 0);
      for (const n of [0, 1, 2]) {
        expect(front + BookUtils.getBackTitleSlots(key, n)).toBe(BookUtils.getMaxBooks(key, n));
      }
    }
  });
});

describe('BookUtils.isControlsRightPanel', () => {
  const right = format => BookUtils.getTitlePanels(format).map(p => p.id)
    .filter(id => BookUtils.isControlsRightPanel(format, id));

  it('puts the bifold controls on the right only on the inside right, as before', () => {
    expect(right('bifold')).toEqual(['inside-right-panel']);
  });

  it('puts the tri-fold controls on the right only on the inside right, the last panel of its page', () => {
    expect(right('trifold')).toEqual(['inside-right-panel']);
    for (const id of ['inside-left-panel', 'inside-middle-panel', 'flap-panel', 'back-cover-panel']) {
      expect(BookUtils.isControlsRightPanel('trifold', id)).toBe(false);
    }
  });

  it('is false for panels without titles and for unknown ids', () => {
    expect(BookUtils.isControlsRightPanel('bifold', 'front-cover-panel')).toBe(false);
    expect(BookUtils.isControlsRightPanel('trifold', 'front-cover-panel')).toBe(false);
    expect(BookUtils.isControlsRightPanel('bifold', 'inside-middle-panel')).toBe(false);
    expect(BookUtils.isControlsRightPanel('bifold', 'nope')).toBe(false);
  });

  it('reads an unknown format as the default', () => {
    expect(BookUtils.isControlsRightPanel('zigzag', 'inside-right-panel')).toBe(true);
  });
});

describe('BookUtils.getTitleBlockLayout', () => {
  it('gives the bifold its 110 x 132 box, 132 min-height, 10 px gap and 360 px column, as before', () => {
    expect(BookUtils.getTitleBlockLayout('bifold')).toEqual({
      coverBox: { widthPx: 110, heightPx: 132 }, minHeightPx: 132, gapPx: 10, textColumnPx: 360,
    });
  });

  it('gives the tri-fold a 95 x 114 box, 114 min-height, 10 px gap and a column that fills the panel', () => {
    expect(BookUtils.getTitleBlockLayout('trifold')).toEqual({
      coverBox: { widthPx: 95, heightPx: 114 }, minHeightPx: 114, gapPx: 10, textColumnPx: null,
    });
  });

  it('never makes a block shorter than its cover box', () => {
    for (const key of Object.keys(CONFIG.FORMATS)) {
      const l = BookUtils.getTitleBlockLayout(key);
      expect(l.minHeightPx).toBe(l.coverBox.heightPx);
    }
  });

  it('returns a copy, so a caller cannot change CONFIG.FORMATS', () => {
    const l = BookUtils.getTitleBlockLayout('trifold');
    l.coverBox.widthPx = 1;
    expect(CONFIG.FORMATS.trifold.coverBox.widthPx).toBe(95);
  });

  it('reads an unknown format as the default', () => {
    expect(BookUtils.getTitleBlockLayout('zigzag')).toEqual(BookUtils.getTitleBlockLayout(CONFIG.DEFAULT_FORMAT));
  });
});

describe('BookUtils.getBackPanelLayout', () => {
  it('gives the bifold its 480 x 144 QR block, 144 px code and 480 x 144 logo, as before', () => {
    expect(BookUtils.getBackPanelLayout('bifold')).toEqual({
      qrBlock: { widthPx: 480, heightPx: 144 }, qrCodePx: 144, qrGapPx: 14, qrPlaceholderFontPt: null,
      logoBox: { widthPx: 480, heightPx: 144 },
    });
  });

  it('gives the tri-fold a 306 x 144 QR block, 120 px code, an 8 pt blurb hint and 306 x 144 logo', () => {
    const t = BookUtils.getBackPanelLayout('trifold');
    expect(t).toEqual({
      qrBlock: { widthPx: 306, heightPx: 144 }, qrCodePx: 120, qrGapPx: 14, qrPlaceholderFontPt: 8,
      logoBox: { widthPx: 306, heightPx: 144 },
    });
    // The blurb takes the rest of the block (~172 px).
    expect(t.qrBlock.widthPx - t.qrCodePx - t.qrGapPx).toBe(172);
  });

  it('spans the back content width with both pieces in every format', () => {
    for (const key of Object.keys(CONFIG.FORMATS)) {
      const l = BookUtils.getBackPanelLayout(key);
      expect(l.qrBlock.widthPx).toBe(l.logoBox.widthPx);
      expect(l.qrCodePx).toBeLessThanOrEqual(l.qrBlock.heightPx);
    }
  });

  it('reads an unknown format as the default', () => {
    expect(BookUtils.getBackPanelLayout('zigzag')).toEqual(BookUtils.getBackPanelLayout('bifold'));
  });
});

describe('BookUtils.readDescriptionWrap', () => {
  it('defaults the tri-fold on and the bifold off when nothing is saved', () => {
    expect(BookUtils.readDescriptionWrap(undefined)).toEqual({ bifold: false, trifold: true });
    expect(BookUtils.readDescriptionWrap(null)).toEqual({ bifold: false, trifold: true });
  });

  it('keeps each format\'s saved value', () => {
    expect(BookUtils.readDescriptionWrap({ bifold: true, trifold: false })).toEqual({ bifold: true, trifold: false });
  });

  it('fills a missing format from its own default', () => {
    expect(BookUtils.readDescriptionWrap({ bifold: true })).toEqual({ bifold: true, trifold: true });
    expect(BookUtils.readDescriptionWrap({ trifold: false })).toEqual({ bifold: false, trifold: false });
  });

  it('ignores values that are not booleans, unknown keys and non-objects', () => {
    expect(BookUtils.readDescriptionWrap({ bifold: 'yes', trifold: 0, zigzag: true }))
      .toEqual({ bifold: false, trifold: true });
    expect(BookUtils.readDescriptionWrap(true)).toEqual({ bifold: false, trifold: true });
    expect(BookUtils.readDescriptionWrap([true, false])).toEqual({ bifold: false, trifold: true });
  });

  it('reads every default from CONFIG.FORMATS', () => {
    const wrap = BookUtils.readDescriptionWrap({});
    for (const key of Object.keys(CONFIG.FORMATS)) {
      expect(wrap[key]).toBe(CONFIG.FORMATS[key].wrapDescriptionDefault);
    }
  });

  it('returns a new object', () => {
    const saved = { bifold: true, trifold: true };
    const out = BookUtils.readDescriptionWrap(saved);
    out.bifold = false;
    expect(saved.bifold).toBe(true);
  });
});

describe('BookUtils.wrapsDescription', () => {
  const wrap = { bifold: true, trifold: false };

  it('follows the shown format\'s setting where the tri-fold is available', () => {
    expect(BookUtils.wrapsDescription(wrap, 'bifold', true)).toBe(true);
    expect(BookUtils.wrapsDescription(wrap, 'trifold', true)).toBe(false);
    expect(BookUtils.wrapsDescription({ bifold: false, trifold: true }, 'trifold', true)).toBe(true);
  });

  it('never wraps where the tri-fold is unavailable', () => {
    expect(BookUtils.wrapsDescription(wrap, 'bifold', false)).toBe(false);
    expect(BookUtils.wrapsDescription({ bifold: true, trifold: true }, 'trifold', false)).toBe(false);
  });

  it('reads a missing or unknown entry as off', () => {
    expect(BookUtils.wrapsDescription(null, 'bifold', true)).toBe(false);
    expect(BookUtils.wrapsDescription(wrap, 'zigzag', true)).toBe(false);
  });
});

describe('BookUtils.formatUploadHint', () => {
  it('writes the size line the uploaders show', () => {
    expect(BookUtils.formatUploadHint([[1500, 450], [3000, 900]])).toBe('(1500 \u00D7 450 px works, 3000 \u00D7 900 px ideal)');
    expect(BookUtils.formatUploadHint([[950, 450], [1900, 900]])).toBe('(950 × 450 px works, 1900 × 900 px ideal)');
  });

  it('matches every format\'s logo hint in CONFIG', () => {
    expect(BookUtils.formatUploadHint(CONFIG.FORMATS.bifold.logoUploadHint)).toBe('(1500 × 450 px works, 3000 × 900 px ideal)');
    expect(BookUtils.formatUploadHint(CONFIG.FORMATS.trifold.logoUploadHint)).toBe('(950 × 450 px works, 1900 × 900 px ideal)');
  });

  it('returns an empty string for a malformed hint', () => {
    expect(BookUtils.formatUploadHint(null)).toBe('');
    expect(BookUtils.formatUploadHint([[1, 2]])).toBe('');
    expect(BookUtils.formatUploadHint([[1, 2], 3])).toBe('');
  });
});

describe('BookUtils.pickBrandingLogo', () => {
  const B = 'data:image/png;base64,BIFOLD';
  const T = 'data:image/png;base64,TRIFOLD';

  it('shows each format its own logo', () => {
    expect(BookUtils.pickBrandingLogo({ bifold: B, trifold: T }, 'bifold')).toEqual({ src: B, fallback: false });
    expect(BookUtils.pickBrandingLogo({ bifold: B, trifold: T }, 'trifold')).toEqual({ src: T, fallback: false });
  });

  it('falls back to the bifold logo on a tri-fold with none', () => {
    expect(BookUtils.pickBrandingLogo({ bifold: B, trifold: null }, 'trifold')).toEqual({ src: B, fallback: true });
  });

  it('never borrows the tri-fold logo for the bifold', () => {
    expect(BookUtils.pickBrandingLogo({ bifold: null, trifold: T }, 'bifold')).toEqual({ src: null, fallback: false });
  });

  it('is blank only when neither format has a logo', () => {
    expect(BookUtils.pickBrandingLogo({ bifold: null, trifold: null }, 'trifold')).toEqual({ src: null, fallback: false });
    // Deleted in the tri-fold: empty there, and the bifold's is untouched.
    expect(BookUtils.pickBrandingLogo({ bifold: B, trifold: null, trifoldRemoved: true }, 'trifold')).toEqual({ src: null, fallback: false });
    expect(BookUtils.pickBrandingLogo({ bifold: B, trifold: null, trifoldRemoved: true }, 'bifold')).toEqual({ src: B, fallback: false });
    expect(BookUtils.pickBrandingLogo(null, 'bifold')).toEqual({ src: null, fallback: false });
  });
});

describe('BookUtils.getPanelName', () => {
  it('names every tri-fold and bifold title panel from CONFIG.FORMATS', () => {
    expect(BookUtils.getTitlePanels('trifold').map(p => BookUtils.getPanelName('trifold', p.id)))
      .toEqual(['inside left', 'inside middle', 'inside right', 'flap', 'back']);
    expect(BookUtils.getTitlePanels('bifold').map(p => BookUtils.getPanelName('bifold', p.id)))
      .toEqual(['inside left', 'inside right', 'back cover']);
  });

  it('falls back to the id for a panel the format lacks, and to the default format', () => {
    expect(BookUtils.getPanelName('bifold', 'flap-panel')).toBe('flap-panel');
    expect(BookUtils.getPanelName('nope', 'back-cover-panel')).toBe('back cover');
  });
});

describe('BookUtils.getPanelFit', () => {
  it('sums the pieces and reports how far they pass the space', () => {
    expect(BookUtils.getPanelFit(765, [200, 200, 200, 169.4])).toEqual({ needPx: 769.4, overPx: expect.any(Number), overfull: true });
    expect(BookUtils.getPanelFit(765, [200, 200, 200, 169.4]).overPx).toBeCloseTo(4.4, 6);
    const room = BookUtils.getPanelFit(765, [150, 150, 150, 150]);
    expect(room.overPx).toBe(-165);
    expect(room.overfull).toBe(false);
  });

  it('only warns past the tolerance (CONFIG.FIT_WARNING_TOLERANCE_PX by default)', () => {
    const tol = CONFIG.FIT_WARNING_TOLERANCE_PX;
    expect(BookUtils.getPanelFit(100, [100 + tol]).overfull).toBe(false);
    expect(BookUtils.getPanelFit(100, [100 + tol + 0.01]).overfull).toBe(true);
    expect(BookUtils.getPanelFit(100, [100]).overfull).toBe(false);
    expect(BookUtils.getPanelFit(100, [103], 5).overfull).toBe(false);
    expect(BookUtils.getPanelFit(100, [103], 0).overfull).toBe(true);
  });

  it('counts missing, negative and non-numeric pieces as nothing', () => {
    expect(BookUtils.getPanelFit(100, [50, NaN, -20, null, '40', Infinity]).needPx).toBe(50);
    expect(BookUtils.getPanelFit(100, null)).toEqual({ needPx: 0, overPx: -100, overfull: false });
    expect(BookUtils.getPanelFit(undefined, [10]).overfull).toBe(true);
  });
});

describe('BookUtils.formatFitWarning', () => {
  it('is empty when every panel fits', () => {
    expect(BookUtils.formatFitWarning([])).toBe('');
    expect(BookUtils.formatFitWarning(null)).toBe('');
    expect(BookUtils.formatFitWarning(['', '  '])).toBe('');
  });

  it('names one panel', () => {
    expect(BookUtils.formatFitWarning(['inside left']))
      .toBe('The text is very tight in the inside left panel, and lines may touch when printed. Shorten a description or author line there until this message clears.');
  });

  it('names two or more panels in the order given', () => {
    expect(BookUtils.formatFitWarning(['inside left', 'inside middle']))
      .toBe('The text is very tight in the inside left and inside middle panels, and lines may touch when printed. Shorten a description or author line in each until this message clears.');
    expect(BookUtils.formatFitWarning(['inside left', 'inside middle', 'inside right']))
      .toContain('in the inside left, inside middle and inside right panels, and');
  });

  it('says to shorten the QR code text where that is what is too long', () => {
    expect(BookUtils.formatFitWarning(['back'], { blurb: 'only' }))
      .toBe('The text is very tight in the back panel, and lines may touch when printed. Shorten the QR code text there until this message clears.');
    expect(BookUtils.formatFitWarning(['inside left', 'back'], { blurb: 'also' }))
      .toContain('Shorten a description, an author line or the QR code text in each until');
    expect(BookUtils.formatFitWarning([], { blurb: 'only' })).toBe('');
  });
});

describe('BookUtils.formatFitWarningExport', () => {
  it('tells which panels to check before printing, and nothing when all fit', () => {
    expect(BookUtils.formatFitWarningExport([])).toBe('');
    expect(BookUtils.formatFitWarningExport(['inside left']))
      .toBe('Check the inside left panel before you print. Its text is very tight.');
    expect(BookUtils.formatFitWarningExport(['inside left', 'back']))
      .toBe('Check the inside left and back panels before you print. Their text is very tight.');
  });
});

describe('BookUtils.getBlurbFit', () => {
  // Two titles, the QR block, the logo: 765 - 700 = 65 px in 3 gaps.
  const base = { availablePx: 765, piecesPx: [206, 206, 144, 144], index: 2, abovePx: 0, belowPx: 0 };
  const gap = 65 / 3;

  it('gives the text the even gap on either side of its block', () => {
    expect(BookUtils.getBlurbFit({ ...base, abovePx: gap, belowPx: gap })).toEqual({ overPx: 0, crosses: false });
    expect(BookUtils.getBlurbFit({ ...base, abovePx: gap + 1 }).crosses).toBe(true);
    expect(BookUtils.getBlurbFit({ ...base, belowPx: gap + 1 }).overPx).toBeCloseTo(1);
    expect(BookUtils.getBlurbFit({ ...base, abovePx: -40, belowPx: -40 }).crosses).toBe(false);
  });

  it('allows the tolerance the panel sum allows', () => {
    const tol = globalThis.CONFIG.FIT_WARNING_TOLERANCE_PX;
    expect(BookUtils.getBlurbFit({ ...base, abovePx: gap + tol - 0.01 }).crosses).toBe(false);
    expect(BookUtils.getBlurbFit({ ...base, abovePx: gap + tol + 0.01 }).crosses).toBe(true);
    expect(BookUtils.getBlurbFit({ ...base, abovePx: gap + 3 }, 5).crosses).toBe(false);
  });

  it('has no gap in a panel that is already too full', () => {
    expect(BookUtils.getBlurbFit({ ...base, piecesPx: [300, 300, 144, 144], abovePx: 1 }).crosses).toBe(true);
  });

  it('counts an empty logo box as room, above never below', () => {
    expect(BookUtils.getBlurbFit({ ...base, belowPx: 100, freeBelowPx: 144 }).crosses).toBe(false);
    expect(BookUtils.getBlurbFit({ ...base, abovePx: 100, freeBelowPx: 144 }).crosses).toBe(true);
  });

  it('stops at the content edge past the first or last piece', () => {
    expect(BookUtils.getBlurbFit({ availablePx: 765, piecesPx: [206, 144], index: 1, abovePx: 5, belowPx: 5 }).overPx).toBe(5);
    expect(BookUtils.getBlurbFit({ availablePx: 765, piecesPx: [144, 144], index: 0, abovePx: 5, belowPx: 5 }).overPx).toBe(5);
    // Alone, the block sits at the top with the rest of the panel below it.
    const alone = { availablePx: 765, piecesPx: [144], index: 0 };
    expect(BookUtils.getBlurbFit({ ...alone, abovePx: 0, belowPx: 100 }).crosses).toBe(false);
    expect(BookUtils.getBlurbFit({ ...alone, abovePx: 5, belowPx: 5 }).crosses).toBe(true);
  });
});

describe('BookUtils hidden-title messages', () => {
  const list = n => Array.from({ length: 20 }, (_, i) => ({ isBlank: i >= n }));

  it('countHiddenTitles counts filled titles past the limit', () => {
    expect(BookUtils.countHiddenTitles(list(18), 13)).toBe(5);
    expect(BookUtils.countHiddenTitles(list(13), 13)).toBe(0);
    expect(BookUtils.countHiddenTitles(list(20), 20)).toBe(0);
    const gappy = list(18);
    gappy[15].isBlank = true;
    expect(BookUtils.countHiddenTitles(gappy, 13)).toBe(4);
    expect(BookUtils.countHiddenTitles(null, 13)).toBe(0);
  });

  it('formatHiddenTitlesNotice names the room, the hidden and where to see them', () => {
    const f = o => BookUtils.formatHiddenTitlesNotice({ format: 'bifold', from: 'trifold', room: 13, ...o });
    expect(f({ hidden: 5, seen: 5 }))
      .toBe('The bifold has room for 13 titles. The other 5 are hidden, not deleted. Switch back to Tri-fold to see them.');
    expect(f({ hidden: 1, seen: 1 }))
      .toBe('The bifold has room for 13 titles. The other one is hidden, not deleted. Switch back to Tri-fold to see it.');
    expect(f({ hidden: 7, seen: 5 })).toContain('The other 7 are hidden, not deleted. Switch back to Tri-fold to see 5 of them.');
  });

  it('formatCoverShortNotice names both formats and the covers short', () => {
    expect(BookUtils.formatCoverShortNotice({ format: 'bifold', kept: true, madeFor: 'trifold', needed: 12, have: 10 }))
      .toBe("The front cover is still the tri-fold's: the bifold has 10 of the 12 covers a new one needs. Star or add more covers to redraw it.");
    expect(BookUtils.formatCoverShortNotice({ format: 'trifold', kept: true, madeFor: 'bifold', needed: 16, have: 9 }))
      .toContain("still the bifold's: the tri-fold has 9 of the 16 covers");
  });

  it('formatCoverShortNotice names no format for a cover of an unknown size, and says when none was made', () => {
    expect(BookUtils.formatCoverShortNotice({ format: 'trifold', kept: true, madeFor: null, needed: 12, have: 11 }))
      .toBe('The front cover was not redrawn: the tri-fold has 11 of the 12 covers a new one needs. Star or add more covers to redraw it.');
    expect(BookUtils.formatCoverShortNotice({ format: 'bifold', kept: false, madeFor: null, needed: 12, have: 10 }))
      .toBe('No new front cover was made: the bifold has 10 of the 12 covers a new one needs. Star or add more covers, then press Create Cover.');
  });

  it('formatCoverExportNotice speaks only when the cover is in the other format\'s shape', () => {
    const f = BookUtils.formatCoverExportNotice;
    expect(f({ format: 'trifold', madeFor: 'bifold' }))
      .toBe('The front cover could not be redrawn for the tri-fold, so check it before you print.');
    expect(f({ format: 'bifold', madeFor: 'trifold' })).toContain('redrawn for the bifold,');
    expect(f({ format: 'trifold', madeFor: 'trifold' })).toBe('');
    expect(f({ format: 'trifold', madeFor: null })).toBe('');
  });

  it('getCollageFormat tells a generated cover by its size, and nothing else', () => {
    expect(BookUtils.getCollageFormat(3000, 4800)).toBe('bifold');
    expect(BookUtils.getCollageFormat(1913, 4800)).toBe('trifold');
    expect(BookUtils.getCollageFormat(1912, 4800)).toBe(null);
    expect(BookUtils.getCollageFormat(4800, 3000)).toBe(null);
    expect(BookUtils.getCollageFormat(1500, 2400)).toBe(null);
    expect(BookUtils.getCollageFormat(0, 0)).toBe(null);
  });

  it('formatRoomierNote names the format that holds more, or nothing', () => {
    expect(BookUtils.formatRoomierNote('bifold')).toBe('A tri-fold holds up to 20.');
    expect(BookUtils.formatRoomierNote('trifold')).toBe('');
  });

  it('formatNoEmptySlots says titles are hidden, or nothing when none are', () => {
    const f = BookUtils.formatNoEmptySlots;
    expect(f({ hidden: 0, seen: 0, other: 'trifold' })).toBe('');
    expect(f({ hidden: 5, seen: 5, other: 'trifold' }))
      .toBe('No empty title slots. 5 of your titles are hidden in this format. Switch to Tri-fold to see them, or remove a title first.');
    expect(f({ hidden: 1, seen: 1, other: 'trifold' }))
      .toBe('No empty title slots. 1 of your titles is hidden in this format. Switch to Tri-fold to see it, or remove a title first.');
    expect(f({ hidden: 7, seen: 5, other: 'trifold' })).toContain('Switch to Tri-fold to see 5 of them,');
    expect(f({ hidden: 2, seen: 0, other: null }))
      .toBe('No empty title slots. 2 of your titles are hidden to make room for the QR code or logo. Remove a title first, or turn off the QR / branding toggles to see them.');
    // Titles 19 and 20 beside the QR block and logo: the bifold never shows
    // them, so its toggles alone would not.
    expect(f({ hidden: 2, seen: 0, other: 'trifold' }))
      .toBe('No empty title slots. 2 of your titles are hidden in this format. Switch to Tri-fold and turn off the QR / branding toggles to see them, or remove a title first.');
    expect(f({ hidden: 1, seen: 0, other: 'trifold' })).toContain('Switch to Tri-fold and turn off the QR / branding toggles to see it, or');
  });
});

describe('BookUtils.pickLoadedTrifoldLogo', () => {
  const LOGO = 'assets/img/libraries/test/logo.png';
  const TRI = 'assets/img/libraries/test/logo-trifold.png';

  it('takes the logo the state carries; null there means deleted', () => {
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: LOGO, brandingTrifold: 'data:image/png;base64,x' }, LOGO, TRI)).toBe('data:image/png;base64,x');
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: LOGO, brandingTrifold: null, brandingTrifoldRemoved: true }, LOGO, TRI)).toBe(null);
  });

  it('gives a state from before the tri-fold the library logo only if it uses the library\'s bifold one', () => {
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: LOGO }, LOGO, TRI)).toBe(TRI);
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: LOGO, brandingTrifold: null }, LOGO, TRI)).toBe(TRI);
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: LOGO, brandingTrifold: null, brandingTrifoldRemoved: false }, LOGO, TRI)).toBe(TRI);
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: `/${LOGO}` }, LOGO, TRI)).toBe(TRI);
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: 'data:image/png;base64,x' }, LOGO, TRI)).toBe(null);
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: null }, LOGO, TRI)).toBe(null);
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: LOGO }, LOGO, '')).toBe(null);
    expect(BookUtils.pickLoadedTrifoldLogo({ branding: LOGO }, '', '')).toBe(null);
    expect(BookUtils.pickLoadedTrifoldLogo(undefined, LOGO, TRI)).toBe(null);
  });
});

describe('BookUtils.isLibraryLogo', () => {
  it('matches the path with or without a leading slash or a booklister.org origin', () => {
    expect(BookUtils.isLibraryLogo('/a/logo.png', 'a/logo.png')).toBe(true);
    expect(BookUtils.isLibraryLogo('https://sonoma.booklister.org/a/logo.png', 'a/logo.png')).toBe(true);
    expect(BookUtils.isLibraryLogo('https://booklister.org.evil.com/a/logo.png', 'a/logo.png')).toBe(false);
    expect(BookUtils.isLibraryLogo('a/other.png', 'a/logo.png')).toBe(false);
    expect(BookUtils.isLibraryLogo(null, 'a/logo.png')).toBe(false);
    expect(BookUtils.isLibraryLogo('a/logo.png', '')).toBe(false);
  });
});

describe('Quick Add drafting run wording', () => {
  it('formatDraftCost says how many drafts Add uses, or the rate before there are rows', () => {
    expect(BookUtils.formatDraftCost(18, 100)).toBe('Uses 18 of your drafts for today. The usual limit is 100 a day.');
    expect(BookUtils.formatDraftCost(1, 40)).toBe('Uses 1 of your drafts for today. The usual limit is 40 a day.');
    expect(BookUtils.formatDraftCost(0, 100)).toBe('Uses one of your drafts for today per title. The usual limit is 100 a day.');
  });

  it('formatDraftProgress numbers the title being drafted, never past the total', () => {
    const say = (settled, flying, stopped = false) => BookUtils.formatDraftProgress({ settled, total: 18, flying, stopped });
    expect(say(0, 3)).toBe('Drafting 1 of 18');
    expect(say(3, 3)).toBe('Drafting 4 of 18');
    expect(say(18, 0)).toBe('Drafting 18 of 18');
    expect(say(5, 2, true)).toBe('Finishing the last 2');
    expect(say(6, 1, true)).toBe('Finishing the last one');
  });

  it('formatDraftRunResult counts what was drafted and why it ended', () => {
    const say = (done, failed = 0, left = 0, refusal = '') => BookUtils.formatDraftRunResult({ done, failed, left, refusal });
    expect(say(18)).toBe('Drafted 18 descriptions. Read them before you print.');
    expect(say(1)).toBe('Drafted 1 description. Read it before you print.');
    expect(say(16, 2)).toBe('Drafted 16 of 18 descriptions. 2 could not be drafted. Read them before you print.');
    expect(say(5, 0, 13)).toBe('Stopped. Drafted 5 of 18 descriptions. Read them before you print.');
    expect(say(0, 0, 18)).toBe('Stopped. Drafted 0 of 18 descriptions.');
    expect(say(9, 0, 9, 'Limit reached.')).toBe('Limit reached. Drafted 9 of 18 descriptions. Read them before you print.');
    expect(say(0)).toBe('');
  });
});

describe('BookUtils.formatFitWarningShort', () => {
  it('is empty when every panel fits', () => {
    expect(BookUtils.formatFitWarningShort([])).toBe('');
    expect(BookUtils.formatFitWarningShort(undefined)).toBe('');
    expect(BookUtils.formatFitWarningShort(['', ' '])).toBe('');
  });

  it('puts the names first, comma separated, in the order given', () => {
    expect(BookUtils.formatFitWarningShort(['inside left'])).toBe('Text too tight: inside left');
    expect(BookUtils.formatFitWarningShort(['inside left', 'inside middle', 'inside right', 'flap', 'back']))
      .toBe('Text too tight: inside left, inside middle, inside right, flap, back');
  });

  it('is shorter than the full sentence, so it fits where the sentence is cut', () => {
    const names = ['inside left', 'inside middle', 'inside right'];
    expect(BookUtils.formatFitWarningShort(names).length).toBeLessThan(BookUtils.formatFitWarning(names).length);
  });
});

describe('BookUtils.toTitleCase with Spanish opening marks', () => {
  const tc = (s) => globalThis.BookUtils.toTitleCase(s);
  it('capitalizes the letter after ¿ or ¡, wherever the word falls', () => {
    expect(tc('¿Quién fue Celia Cruz?')).toBe('¿Quién Fue Celia Cruz?');
    expect(tc('¡viva la vida!')).toBe('¡Viva La Vida!');
    expect(tc('mamá, ¿eres tú?')).toBe('Mamá, ¿Eres Tú?');
    expect(tc('"¿quién?"')).toBe('"¿Quién?"');
    expect(tc('¿¡qué!?')).toBe('¿¡Qué!?');
  });
  it('changes nothing for words without one', () => {
    expect(tc("rock 'n' roll")).toBe("Rock 'n' Roll");
    expect(tc('the 20th century (a novel)')).toBe('The 20th Century (a Novel)');
    expect(tc('¿')).toBe('¿');
  });
});

describe('BookUtils.isEmptySlot', () => {
  const blank = () => globalThis.BookUtils.createBlankBook();
  const empty = (over) => globalThis.BookUtils.isEmptySlot({ ...blank(), ...over });
  it('is true for an untouched slot and for one typed in and cleared again', () => {
    expect(empty({})).toBe(true);
    expect(empty({ isBlank: false, title: '', authorDisplay: ' ', description: '\u00A0' })).toBe(true);
    expect(globalThis.BookUtils.isEmptySlot(null)).toBe(true);
  });
  it('is false once any field or the cover is filled, whatever isBlank says', () => {
    expect(empty({ title: 'Beloved' })).toBe(false);
    expect(empty({ authorDisplay: 'By Toni Morrison' })).toBe(false);
    expect(empty({ description: 'A haunting.' })).toBe(false);
    expect(empty({ customCoverData: 'data:image/jpeg;base64,AAAA' })).toBe(false);
    expect(empty({ cover_ids: [123] })).toBe(false);
  });
  it('reads the author itself when no line was typed (titles added from search)', () => {
    expect(empty({ authorDisplay: null, author: 'Toni Morrison' })).toBe(false);
    expect(empty({ authorDisplay: null })).toBe(true);
  });
});

describe('BookUtils.stripUnfilledPrompts', () => {
  const strip = (s) => globalThis.BookUtils.stripUnfilledPrompts(s);
  it('empties a field that is only a prompt', () => {
    Object.entries(globalThis.CONFIG.PLACEHOLDERS).filter(([k]) => k !== 'qrText')
      .forEach(([, text]) => expect(strip(text)).toBe(''));
    expect(strip(' [Enter Author] -\u00A0[Call #] ')).toBe('');
  });
  it('keeps the filled half of an author line', () => {
    expect(strip('By Toni Morrison - [Call #]')).toBe('By Toni Morrison');
    expect(strip('[Enter Author] - FIC MORRISON')).toBe('FIC MORRISON');
  });
  it('returns anything else exactly as given', () => {
    ['By Toni Morrison - FIC MORRISON', '  spaced\u00A0text\n', 'A book about [brackets] - and dashes', '']
      .forEach(t => expect(strip(t)).toBe(t));
  });
});

describe('BookUtils.reorderDrawnCovers', () => {
  const covers = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id }));
  const ids = (drawn) => globalThis.BookUtils.reorderDrawnCovers(covers, drawn).map(c => c.id).join('');
  it('moves the drawn covers and keeps the ones the grid does not show', () => {
    expect(ids(['b', 'a', 'c'])).toBe('bacde');
    expect(ids(['e', 'd', 'c', 'b', 'a'])).toBe('edcba');
  });
  it('ignores unknown ids and never drops or repeats a cover', () => {
    expect(ids(['x', 'c'])).toBe('cabde');
    expect(ids([])).toBe('abcde');
  });
});

// ---------------------------------------------------------------------------
// The same two layouts on the tri-fold's 1913 x 4800 (DECISIONS.md A30)
// ---------------------------------------------------------------------------

describe('Honeycomb and Jigsaw on the tri-fold canvas', () => {
  const spec = () => globalThis.CONFIG.FORMATS.trifold;
  const W = 1913, H = 4800, COUNTS = [15, 18];
  it('covers the format\'s own canvas and counts', () => {
    expect(spec().collageCanvas).toEqual({ widthPx: W, heightPx: H });
    expect(spec().coverCounts).toEqual(COUNTS);
  });
  const BARS = ['top', 'classic', 'center', 'lower', 'bottom', 'none'];
  // Title bars measured in 6.3: one to four lines take 7 to 17 % of the
  // page, a wide font in one shared style up to 25 %.
  const SHARES = [0.07, 0.11, 0.13, 0.145, 0.17, 0.2, 0.25];
  const upTo = (n) => Array.from({ length: n }, (_, i) => i);
  const sharesFor = (pos) => (pos === 'none' ? [0] : SHARES);
  const zoneOf = (pos, share) => {
    if (pos === 'none') return { zoneTop: -1, zoneBottom: -1 };
    const bh = H * share, m = 83;
    const y = { top: 0, classic: (H - bh) * 0.25, center: (H - bh) / 2, lower: (H - bh) * 0.75, bottom: H - bh }[pos];
    return { zoneTop: y - m, zoneBottom: y + bh + m };
  };

  const combs = COUNTS.flatMap((n) => BARS.map((pos) => [n, pos]));
  it.each(combs)('Honeycomb, %i covers, bar %s: both rules at every Cover Size and header height', (n, pos) => {
    sharesFor(pos).forEach((share) => {
      for (let pct = 50; pct <= 110; pct += 5) {
        const at = `${share} ${pct}%`;
        const plan = globalThis.BookUtils.planHoneycomb({ width: W, height: H, count: n, gutter: GUTTER, ...zoneOf(pos, share), scale: pct / 100, phases: spec().honeycomb.phases });
        const { titles, whole, lead } = globalThis.BookUtils.assignHoneycombTitles(plan.cells, n, plan.dx);
        const first = titles.filter((_, i) => (pct <= 100 ? whole : lead)[i]).sort((a, b) => a - b);
        expect(first, at).toEqual(upTo(n));
        if (pct > 100) expect(Math.min(...plan.cells.filter((_, i) => lead[i]).map((c) => c.vis)), at).toBeGreaterThanOrEqual(0.8);
        let touching = 0;
        plan.cells.forEach((a, i) => plan.cells.forEach((b, j) => {
          if (j > i && titles[i] === titles[j] && Math.hypot(a.cx - b.cx, a.cy - b.cy) < plan.dx * 1.1) touching++;
        }));
        expect(touching, at).toBe(0);
      }
    });
  });

  // Row tops as drawLayoutJigsaw sets them: the bar pushes the rows below it down.
  const rowTopsOf = (plan, pos, barH) => {
    const R = plan.rows;
    const after = { top: 0, classic: 1, center: Math.floor(R / 2), lower: R - 1, bottom: R, none: R }[pos];
    return upTo(R).map((r) => r * plan.pieceHeight + (r >= after ? barH : 0));
  };

  // What libraries put on one list: books, some other shapes among them,
  // all square (audiobooks, music), all wide (picture books).
  const SHAPES = {
    book: (i) => STANDARD_ASPECTS[i], mixed: (i) => MIXED_ASPECTS[i], square: () => 1, wide: () => 4 / 3,
    'mostly square': (i) => (i % 5 ? 1 : 0.67), 'half wide': (i) => (i % 2 ? 4 / 3 : 0.67), tall: () => 0.55,
  };
  const lists = COUNTS.flatMap((n) => Object.keys(SHAPES).flatMap((shape) => BARS.map((pos) => [n, shape, pos])));
  it.each(lists)('Jigsaw, %i %s covers, bar %s: each title whole once in list order, no copies touching, both edges run off', (n, shape, pos) => {
    sharesFor(pos).forEach((share) => {
      const aspects = upTo(n).map(SHAPES[shape]);
      const plan = globalThis.BookUtils.planJigsaw(aspects, W, H * (1 - share), spec().jigsaw);
      const rows = globalThis.BookUtils.layoutJigsaw(plan, aspects, W, rowTopsOf(plan, pos, H * share));
      const whole = rows.flat().filter((p) => p.whole);
      expect(whole.map((p) => p.t), `${share}`).toEqual(upTo(n));
      whole.forEach((p) => { expect(p.x, `${share}`).toBeGreaterThanOrEqual(0); expect(p.x + p.w, `${share}`).toBeLessThanOrEqual(W); });
      rows.forEach((row, r) => {
        expect(row[0].x).toBeLessThanOrEqual(0);
        expect(row[row.length - 1].x + row[row.length - 1].w).toBeGreaterThanOrEqual(W);
        row.forEach((p, i) => [row[i + 1], ...(rows[r + 1] || [])].forEach((q) => {
          if (q && q.t === p.t) expect(q.x > p.x + p.w + 0.5 || q.x + q.w < p.x - 0.5, `${share}: title ${p.t}, row ${r}`).toBe(true);
        }));
      });
    });
  });

  it('Jigsaw takes more than the bifold\'s seven rows only when the covers need them', () => {
    const rowsFor = (shape) => globalThis.BookUtils.planJigsaw(upTo(18).map(SHAPES[shape]), W, H * 0.89, spec().jigsaw).rows;
    expect(rowsFor('book')).toBeLessThanOrEqual(7);
    expect(rowsFor('square')).toBe(9);
  });
});

// A header can be typed as tall as the page or taller (200 pt for 20). Rows
// with no height left used to grow forever. The layout runs in its own
// context, whose timeout stops a loop that never ends; vitest's cannot.
describe('Jigsaw under a header as tall as the page', () => {
  const LIMIT_MS = 3000;
  let context;
  beforeAll(() => {
    context = vm.createContext({});
    ['config', 'book-utils'].forEach((f) => vm.runInContext(readFileSync(resolve(`assets/js/${f}.js`), 'utf-8'), context));
  });
  const layOut = (format, aspects, share) => JSON.parse(vm.runInContext(`(function() {
    const { collageCanvas, jigsaw } = CONFIG.FORMATS.${format};
    const aspects = ${JSON.stringify(aspects)};
    const plan = BookUtils.planJigsaw(aspects, collageCanvas.widthPx, 4800 * (1 - ${share}), jigsaw);
    const tops = Array.from({ length: plan.rows }, function(_, r) { return r * plan.pieceHeight; });
    const rows = BookUtils.layoutJigsaw(plan, aspects, collageCanvas.widthPx, tops);
    return JSON.stringify({ width: collageCanvas.widthPx, plan: plan.rows, rows: rows });
  })()`, context, { timeout: LIMIT_MS }));

  const cases = [['bifold', 12], ['bifold', 20], ['trifold', 15], ['trifold', 18]]
    .flatMap(([format, n]) => ['even', 'mixed'].flatMap((shape) => [0.9, 0.9995, 1, 1.5].map((share) => [format, n, shape, share])));
  it.each(cases)('%s, %i %s covers, bar %s of the page: ends in time', (format, n, shape, share) => {
    const aspects = (shape === 'even' ? STANDARD_ASPECTS : MIXED_ASPECTS).slice(0, n);
    const { width, plan, rows } = layOut(format, aspects, share);
    expect(rows.length).toBe(plan);
    if (share === 0.9) {
      rows.forEach((row) => {
        expect(row[0].x).toBeLessThanOrEqual(0);
        expect(row[row.length - 1].x + row[row.length - 1].w).toBeGreaterThanOrEqual(width);
      });
    } else if (shape === 'mixed' || share === 1) {
      expect(rows.flat()).toEqual([]);
    }
  });
});
