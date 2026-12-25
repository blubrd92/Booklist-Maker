/**
 * Booklister - Shared Utility Functions
 * Pure functions extracted from app.js to eliminate duplication and enable testing.
 */
(function() {
  'use strict';

  // Common cover sizes recognized by the Open Library covers API
  const VALID_COVER_SIZES = ['S', 'M', 'L'];

  // Returns true if the given string looks like a placeholder image URL.
  // Case-insensitive and whitespace-tolerant.
  // Embedded image bytes (a data: URL) are never a placeholder, and are
  // skipped first: covers run to hundreds of KB, and lowercasing a copy of
  // each on every call cost ~30ms per collage rebuild.
  function isPlaceholderUrl(value) {
    if (!value || typeof value !== 'string') return true;
    if (/^\s*data:/i.test(value)) return false;
    if (!value.trim()) return true;
    return /placehold\.co/i.test(value);
  }

  const BookUtils = {

    /**
     * Checks if a book has a valid (non-placeholder) cover image.
     * @param {Object} book - A book object from the booklist
     * @returns {boolean}
     */
    hasValidCover: function(book) {
      if (!book) return false;
      const hasOpenLibraryCover =
        Array.isArray(book.cover_ids) &&
        book.cover_ids.some(function(id) { return !!id; });
      const hasCustomCover =
        typeof book.customCoverData === 'string' &&
        !isPlaceholderUrl(book.customCoverData);
      return !!(hasOpenLibraryCover || hasCustomCover);
    },

    /**
     * Returns all non-blank, starred (includeInCollage) books.
     * @param {Array} booklist - The myBooklist array
     * @returns {Array}
     */
    getStarredBooks: function(booklist) {
      return booklist.filter(function(b) {
        return !b.isBlank && b.includeInCollage;
      });
    },

    /**
     * Returns all starred books that also have a valid cover.
     * @param {Array} booklist - The myBooklist array
     * @returns {Array}
     */
    getStarredBooksWithCovers: function(booklist) {
      return BookUtils.getStarredBooks(booklist).filter(BookUtils.hasValidCover);
    },

    /**
     * Checks whether the total cover count has reached the limit.
     * @param {Array} booklist - The myBooklist array
     * @param {Array} extraCovers - The extraCollageCovers array
     * @param {number} maxCovers - CONFIG.MAX_COVERS_FOR_COLLAGE
     * @returns {boolean} true if at or over the limit
     */
    isAtCoverLimit: function(booklist, extraCovers, maxCovers) {
      const starredCount = BookUtils.getStarredBooks(booklist).length;
      return (starredCount + extraCovers.length) >= maxCovers;
    },

    /**
     * Counts the total number of valid covers (starred books + extras).
     * @param {Array} booklist - The myBooklist array
     * @param {Array} extraCovers - The extraCollageCovers array
     * @param {boolean|number} modeOrCount - Either the legacy boolean
     *   (true = extended/20, false = standard/12) or a numeric cover
     *   count (one of a format's coverCounts). Extras only count at the
     *   bifold's 16 and 20 (countUsesExtraCovers).
     * @returns {number}
     */
    countTotalCovers: function(booklist, extraCovers, modeOrCount) {
      const count = BookUtils.getRequiredCovers(modeOrCount);
      const booksWithCovers = BookUtils.getStarredBooksWithCovers(booklist);
      const extraCount = BookUtils.countUsesExtraCovers(count)
        ? extraCovers.filter(function(ec) {
            return ec.coverData && !isPlaceholderUrl(ec.coverData);
          }).length
        : 0;
      return booksWithCovers.length + extraCount;
    },

    /**
     * Determines the required number of covers based on mode.
     * Accepts either the legacy boolean (true = 20, false = 12) or a
     * cover count some format offers (bifold 12, 16, 20; tri-fold 15,
     * 18). Any unknown value falls back to MIN_COVERS_FOR_COLLAGE.
     * @param {boolean|number} modeOrCount
     * @returns {number}
     */
    getRequiredCovers: function(modeOrCount) {
      if (typeof modeOrCount === 'boolean') {
        return modeOrCount
          ? CONFIG.MAX_COVERS_FOR_COLLAGE
          : CONFIG.MIN_COVERS_FOR_COLLAGE;
      }
      if (typeof modeOrCount === 'number' && Object.keys(CONFIG.FORMATS).some(function(f) {
        return CONFIG.FORMATS[f].coverCounts.indexOf(modeOrCount) !== -1;
      })) {
        return modeOrCount;
      }
      return CONFIG.MIN_COVERS_FOR_COLLAGE;
    },

    /**
     * Whether a cover count draws on the extra covers grid: the bifold's
     * 16 and 20. Not its default 12, and none of the tri-fold's, whose
     * covers all come from the list.
     * @param {number} count
     * @returns {boolean}
     */
    countUsesExtraCovers: function(count) {
      return Object.keys(CONFIG.FORMATS).some(function(f) {
        const spec = CONFIG.FORMATS[f];
        return spec.extraCoversGrid && count > spec.defaultCoverCount && spec.coverCounts.indexOf(count) !== -1;
      });
    },

    /**
     * Who holds the places a cover count has past the first 12 (the extra
     * covers grid): starred titles 13 and up first, then the added covers.
     * @param {Object} opts
     * @param {number} opts.starred - starred titles with a cover
     * @param {number} opts.added - covers added to the grid
     * @param {number} opts.room - places past 12 (0, 4 or 8)
     * @returns {{fromList: number, used: number, waiting: number, crowdedOut: number}}
     *   places held by titles; added covers with a place; without one; and
     *   how many of those would have one but for the starred titles
     */
    placeExtraCovers: function(opts) {
      const fromList = Math.min(opts.room, Math.max(0, opts.starred - CONFIG.MIN_COVERS_FOR_COLLAGE));
      const used = Math.min(opts.added, opts.room - fromList);
      return { fromList: fromList, used: used, waiting: opts.added - used, crowdedOut: Math.min(opts.added, opts.room) - used };
    },

    /**
     * Each format's cover count as saved: ui.collageCoverCount for the
     * bifold (the field every version has read), ui.collageCoverCountTrifold
     * for the tri-fold. Missing or unknown values take the format's
     * default; states from before collageCoverCount carry the boolean
     * ui.extendedCollageMode (true = 20) instead.
     * @param {*} ui - a state's ui, or null for the defaults
     * @returns {{bifold: number, trifold: number}} a new object
     */
    readCoverCounts: function(ui) {
      const src = ui || {};
      const read = function(format, value) {
        const spec = CONFIG.FORMATS[format];
        return spec.coverCounts.indexOf(value) !== -1 ? value : spec.defaultCoverCount;
      };
      const bifold = typeof src.collageCoverCount === 'number' ? src.collageCoverCount
        : src.extendedCollageMode ? CONFIG.MAX_COVERS_FOR_COLLAGE : CONFIG.MIN_COVERS_FOR_COLLAGE;
      return {
        bifold: read('bifold', bifold),
        trifold: read('trifold', src.collageCoverCountTrifold),
      };
    },

    /**
     * The front cover header's sizes in a format, in points: shared
     * styling, then lines 1 to 3. The bifold's are the ones given. Another
     * format shows the sizes typed there (`own`), and for the rest the
     * bifold's in the proportion of the two formats' starting sizes
     * (CONFIG.FORMATS headerSizesPt), so a header made larger on the
     * bifold stays larger on the tri-fold's narrow cover too.
     * @param {string} format
     * @param {Array<number>} bifoldSizes - four sizes; one that is no
     *   size (an emptied box) counts as the bifold's starting size
     * @param {Array<?number>} own - four sizes typed in `format`, null
     *   where none was
     * @returns {Array<number>} a new array
     */
    getHeaderSizes: function(format, bifoldSizes, own) {
      const flat = function(f) { return [CONFIG.FORMATS[f].headerSizesPt.simple].concat(CONFIG.FORMATS[f].headerSizesPt.lines); };
      const starts = flat('bifold');
      const target = flat(format);
      return starts.map(function(start, i) {
        const base = bifoldSizes[i] > 0 ? bifoldSizes[i] : start;
        if (format === 'bifold') return base;
        if (own[i] > 0) return own[i];
        // Never lifted above the bifold's own size by the floor.
        return Math.max(Math.min(CONFIG.HEADER_SIZE_MIN_PT, base), Math.round(base * target[i] / start));
      });
    },

    /**
     * Which header sizes are a format's own after its size boxes were
     * edited: a size that differs from what the box would show by itself.
     * An emptied box, or the following size typed back, follows the
     * bifold again; a size already typed there stays typed even while it
     * happens to equal the following one.
     * @param {string} format
     * @param {Array<number>} bifoldSizes - as for getHeaderSizes
     * @param {Array<?number>} own - the format's own sizes so far
     * @param {Array<number>} shown - what the four boxes hold now
     * @returns {Array<?number>} a new array
     */
    pickOwnHeaderSizes: function(format, bifoldSizes, own, shown) {
      const following = BookUtils.getHeaderSizes(format, bifoldSizes, []);
      return shown.map(function(size, i) {
        if (!(size > 0)) return null;
        return size !== following[i] || own[i] === size ? size : null;
      });
    },

    /**
     * The tri-fold's own header sizes as saved in
     * styles.coverTitle.trifoldSizesPt ({ simple, lines }, null where the
     * size follows the bifold's). Files without it follow throughout.
     * @param {*} value
     * @returns {Array<?number>} four entries: shared, then lines 1 to 3
     */
    readOwnHeaderSizes: function(value) {
      const src = (value && typeof value === 'object') ? value : {};
      const lines = Array.isArray(src.lines) ? src.lines : [];
      return [src.simple, lines[0], lines[1], lines[2]].map(function(v) {
        return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
      });
    },

    /**
     * The type of each title's text in a format, for the Title, Author and
     * Description boxes. The bifold's is the one given. Another format
     * shows what was set there (`own`); then a font, color, bold or italic
     * changed on the bifold (CONFIG.LIST_STYLES_CARRIED); then its own
     * starting value (CONFIG.FORMATS listStyles). Sizes never carry: the
     * columns are too different.
     * @param {string} format
     * @param {Object} bifold - { title, author, desc }, each { font,
     *   sizePt, color, bold, italic }
     * @param {Object} own - the same shape, holding only what was set in
     *   `format`
     * @returns {Object} the same shape, complete
     */
    getListStyles: function(format, bifold, own) {
      const starts = CONFIG.FORMATS.bifold.listStyles;
      const target = CONFIG.FORMATS[format].listStyles;
      const styles = {};
      Object.keys(starts).forEach(function(group) {
        styles[group] = {};
        Object.keys(starts[group]).forEach(function(field) {
          const base = bifold[group][field];
          const mine = own[group]?.[field];
          const carries = CONFIG.LIST_STYLES_CARRIED.includes(field)
            && base !== '' && base !== starts[group][field];
          if (format === 'bifold') styles[group][field] = base;
          else if (mine !== undefined) styles[group][field] = mine;
          else styles[group][field] = carries ? base : target[group][field];
        });
      });
      return styles;
    },

    /**
     * Which list text styles are a format's own after its boxes were
     * edited: those that differ from what the box would show by itself.
     * An emptied size box, or a value set back, follows again; a value
     * already set there stays set even while it happens to equal the
     * following one.
     * @param {string} format
     * @param {Object} bifold - as for getListStyles
     * @param {Object} own - the format's own styles so far
     * @param {Object} shown - what the boxes hold now, complete
     * @returns {Object} a new object, holding only the format's own
     */
    pickOwnListStyles: function(format, bifold, own, shown) {
      const following = BookUtils.getListStyles(format, bifold, {});
      const picked = {};
      Object.keys(following).forEach(function(group) {
        picked[group] = {};
        Object.keys(following[group]).forEach(function(field) {
          const value = shown[group][field];
          if (field === 'sizePt' && !(value > 0)) return;
          if (value !== following[group][field] || own[group]?.[field] === value) picked[group][field] = value;
        });
      });
      return picked;
    },

    /**
     * The tri-fold's own list text styles as saved in
     * styles.trifoldListStyles ({ title, author, desc }, each holding only
     * what was set there). Files without it follow throughout; a value the
     * boxes could not show is dropped.
     * @param {*} value
     * @returns {Object} { title, author, desc }
     */
    readOwnListStyles: function(value) {
      const isFlag = function(v) { return typeof v === 'boolean'; };
      const valid = {
        font: function(v) { return CONFIG.FONTS.some(function(font) { return font.value === v; }); },
        sizePt: function(v) { return typeof v === 'number' && Number.isFinite(v) && v > 0; },
        color: function(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v); },
        bold: isFlag,
        italic: isFlag,
      };
      const own = {};
      Object.keys(CONFIG.FORMATS.bifold.listStyles).forEach(function(group) {
        const src = value?.[group];
        own[group] = {};
        Object.keys(valid).forEach(function(field) {
          const v = src?.[field];
          // Color boxes hold lower case, and what they hold is compared.
          if (valid[field](v)) own[group][field] = field === 'color' ? v.toLowerCase() : v;
        });
      });
      return own;
    },

    /**
     * How many of the shown titles keep their star when a state is
     * applied. Both formats share the stars, and the tri-fold's 15 or 18
     * is more than a 12-cover bifold draws, so a state from a version that
     * knows this (it carries collageCoverCountTrifold), or a tri-fold list,
     * keeps every star: the cover takes the first ones it needs. Any other
     * state is from an older bifold-only version, where a missing star
     * field reads as starred, and is cut as it always was: to 12, or to
     * the 15 slots when the count takes extra covers.
     * @param {*} ui - the state's ui
     * @returns {number}
     */
    getRestoredStarLimit: function(ui) {
      const src = ui || {};
      if (src.collageCoverCountTrifold !== undefined || src.format === 'trifold') return Infinity;
      return BookUtils.countUsesExtraCovers(BookUtils.readCoverCounts(src).bifold)
        ? CONFIG.TOTAL_SLOTS : CONFIG.MIN_COVERS_FOR_COLLAGE;
    },

    /**
     * The titles to star when a larger cover count is picked: unstarred
     * ones with a cover, in list order, until `limit` are starred. Stars
     * already there stay and count toward the limit.
     * @param {Array} books - the format's slots
     * @param {number} limit
     * @returns {Array} the books to star, the same objects
     */
    pickAutoStars: function(books, limit) {
      const room = Math.max(0, limit - BookUtils.getStarredBooks(books).length);
      return books.filter(function(b) {
        return !b.isBlank && !b.includeInCollage && BookUtils.hasValidCover(b);
      }).slice(0, room);
    },

    /**
     * The titles to star when a list is switched to a format whose cover
     * needs more: the ones with a cover after the last starred title, until
     * `needed` starred titles have one. Never an earlier title, so the
     * first stars, which are the ones the other format's cover draws, stay
     * the same. None for a list with fewer than `enough` to begin with: it
     * had no full cover, so its stars are still being chosen.
     * @param {Array} books - the new format's slots
     * @param {number} needed - its cover count
     * @param {number} enough - the cover count of the format just left
     * @returns {Array} the books to star, the same objects
     */
    pickSwitchStars: function(books, needed, enough) {
      const have = BookUtils.getStarredBooksWithCovers(books).length;
      if (have < enough) return [];
      const last = books.reduce(function(at, b, i) { return !b.isBlank && b.includeInCollage ? i : at; }, -1);
      return books.slice(last + 1).filter(function(b) {
        return !b.isBlank && BookUtils.hasValidCover(b);
      }).slice(0, Math.max(0, needed - have));
    },

    /**
     * Classic's grid for a number of covers (CONFIG.FORMATS[f].classicGrids
     * and classicSideShare); a number no format offers gets the 12-cover
     * grid. sideShare is the space at each side of a row as a share of the
     * space between its covers.
     * @param {number} count
     * @returns {{cols: number, rows: number, sideShare: number}}
     */
    getClassicGrid: function(count) {
      const key = Object.keys(CONFIG.FORMATS).find(function(k) { return !!CONFIG.FORMATS[k].classicGrids[count]; });
      const spec = CONFIG.FORMATS[key || 'bifold'];
      const n = key ? count : CONFIG.MIN_COVERS_FOR_COLLAGE;
      return { cols: spec.classicGrids[n][0], rows: spec.classicGrids[n][1], sideShare: spec.classicSideShare[n] ?? 1 };
    },

    /**
     * Builds an Open Library cover image URL.
     * @param {string|number} coverId - The Open Library cover ID
     * @param {string} [size='M'] - Size suffix: 'S', 'M', or 'L'. Invalid sizes fall back to 'M'.
     * @returns {string} Full URL or placeholder
     */
    getCoverUrl: function(coverId, size) {
      if (!VALID_COVER_SIZES.includes(size)) size = 'M';
      if (!coverId || coverId === 'placehold') {
        return CONFIG.PLACEHOLDER_NO_COVER_URL;
      }
      return CONFIG.OPEN_LIBRARY_COVERS_URL + coverId + '-' + size + '.jpg';
    },

    /**
     * Gets the best available cover URL for a book (custom > OpenLibrary > placeholder).
     * @param {Object} book - A book object
     * @param {string} [size='M'] - Size suffix for Open Library covers
     * @returns {string}
     */
    getBookCoverUrl: function(book, size) {
      if (!VALID_COVER_SIZES.includes(size)) size = 'M';
      if (typeof book.customCoverData === 'string' && !isPlaceholderUrl(book.customCoverData)) {
        return book.customCoverData;
      }
      if (Array.isArray(book.cover_ids) && book.cover_ids.length > 0) {
        // Clamp currentCoverIndex to a valid range so a corrupted or
        // out-of-bounds index falls back to the first cover instead of
        // silently returning the placeholder.
        let idx = book.currentCoverIndex;
        if (typeof idx !== 'number' || idx < 0 || idx >= book.cover_ids.length) {
          idx = 0;
        }
        return BookUtils.getCoverUrl(book.cover_ids[idx], size);
      }
      return CONFIG.PLACEHOLDER_COLLAGE_COVER_URL;
    },

    /**
     * Checks whether the collage should auto-regenerate based on current state.
     * @param {Array} booklist
     * @param {Array} extraCovers
     * @param {boolean|number} modeOrCount - Legacy boolean or numeric cover count
     * @returns {boolean}
     */
    hasEnoughCoversForCollage: function(booklist, extraCovers, modeOrCount) {
      const total = BookUtils.countTotalCovers(booklist, extraCovers, modeOrCount);
      const required = BookUtils.getRequiredCovers(modeOrCount);
      return total >= required;
    },

    /**
     * Flip "Last, First" → "First Last" when the name has exactly one
     * comma. Multi-comma strings (e.g. "Smith, John, and Doe, Jane")
     * stay as-is to avoid mangling multi-author or suffix cases. Empty
     * input or names with no comma are returned untouched (trimmed).
     * @param {string} name
     * @returns {string}
     */
    flipAuthorName: function(name) {
      if (!name) return name || '';
      const trimmed = name.trim();
      if (!trimmed) return trimmed;
      const commaCount = (trimmed.match(/,/g) || []).length;
      if (commaCount !== 1) return trimmed;
      const parts = trimmed.split(',').map(function(p) { return p.trim(); });
      if (!parts[0] || !parts[1]) return trimmed;
      return parts[1] + ' ' + parts[0];
    },

    /**
     * Convert a string to English-style Title Case for book titles.
     * Capitalizes the first and last words, plus all major words.
     * Articles, conjunctions, and short prepositions stay lowercase
     * unless they're the first or last word, OR the first word of a
     * subtitle (the word immediately after a token ending in : ? !).
     * All-uppercase tokens of length 2+ (e.g. "USA", "C.S.") are
     * preserved as acronyms.
     *
     * Intended for English titles. Spanish and other languages that
     * use sentence case should bypass this via the toggle in the
     * Quick Add modal.
     * @param {string} str
     * @returns {string}
     */
    toTitleCase: function(str) {
      if (!str) return str || '';
      const minorWords = new Set([
        'a', 'an', 'the',
        'and', 'but', 'or', 'nor', 'for', 'yet', 'so',
        'as', 'at', 'by', 'in', 'of', 'on', 'to', 'up', 'via',
        'from', 'into', 'onto', 'over', 'with',
      ]);
      const tokens = str.split(/(\s+)/);
      let firstWordIdx = -1;
      let lastWordIdx = -1;
      // Word indices that start a subtitle (immediately follow a word
      // ending in : ? !). Per Chicago/AP style, these are always
      // capitalized regardless of being a minor word.
      const subtitleStarts = new Set();
      let prevWordEndedSubtitle = false;
      for (let i = 0; i < tokens.length; i++) {
        if (/\S/.test(tokens[i])) {
          if (firstWordIdx === -1) firstWordIdx = i;
          lastWordIdx = i;
          if (prevWordEndedSubtitle) subtitleStarts.add(i);
          prevWordEndedSubtitle = /[:?!]$/.test(tokens[i]);
        }
      }
      // Capitalize the first letter of each hyphen-separated segment so a
      // compound like "Word-Word" stays "Word-Word" instead of collapsing
      // to "Word-word". BiblioCommons enters hyphenated titles this way.
      function capitalizeWord(word) {
        return word.split('-').map(function(seg) {
          if (!seg) return seg;
          // Spanish opens a question or exclamation with a mark, so the
          // first letter is not the first character: "¿quién" is "¿Quién".
          const start = (/^["'([«“‘]*[¿¡]+["'([«“‘]*/.exec(seg) || [''])[0].length;
          return seg.slice(0, start) + seg.charAt(start).toUpperCase() + seg.slice(start + 1).toLowerCase();
        }).join('-');
      }
      return tokens.map(function(token, i) {
        if (!/\S/.test(token)) return token;
        const lower = token.toLowerCase();
        // Preserve all-uppercase acronyms of length 2+ (e.g. "USA",
        // "C.S.", "NASA"). Length-1 tokens like "I" still flow through
        // the capitalize-first branch below, which gives the same result.
        if (token.length >= 2 && token === token.toUpperCase() && /[A-Z]/.test(token)) {
          return token;
        }
        if (i !== firstWordIdx && i !== lastWordIdx && !subtitleStarts.has(i) && minorWords.has(lower)) {
          return lower;
        }
        return capitalizeWord(token);
      }).join('');
    },

    /**
     * Whether a list slot holds nothing to print: no title, author line or
     * description beyond the editor's prompts, and no cover. Read from the
     * content, not from `isBlank`, which stays true while only an author or
     * a description has been typed.
     * @param {Object} book
     * @returns {boolean}
     */
    isEmptySlot: function(book) {
      if (!book) return true;
      const PH = CONFIG.PLACEHOLDERS;
      const filled = (value, prompts) => {
        const text = typeof value === 'string' ? value.replace(/\u00A0/g, ' ').trim() : '';
        return text !== '' && prompts.indexOf(text) === -1;
      };
      const line = typeof book.authorDisplay === 'string' ? book.authorDisplay : book.author;
      return !filled(book.title, [PH.title])
        && !filled(line, [PH.author, PH.authorWithCall])
        && !filled(book.description, [PH.description])
        && !BookUtils.hasValidCover(book);
    },

    /**
     * Remove the editor's unfilled prompts from a title, author line or
     * description on its way to the PDF. A field that is only a prompt
     * becomes ''; an author line keeps the half that was filled in
     * ("By Toni Morrison - [Call #]" becomes "By Toni Morrison"). Any other
     * text comes back exactly as given.
     * @param {string} text
     * @returns {string}
     */
    stripUnfilledPrompts: function(text) {
      if (typeof text !== 'string') return '';
      const PH = CONFIG.PLACEHOLDERS;
      const plain = text.replace(/\u00A0/g, ' ').trim();
      if ([PH.title, PH.author, PH.callNumber, PH.authorWithCall, PH.description].indexOf(plain) !== -1) return '';
      const callTail = ' - ' + PH.callNumber;
      if (plain.endsWith(callTail)) return plain.slice(0, -callTail.length).trim();
      const authorHead = PH.author + ' - ';
      if (plain.startsWith(authorHead)) return plain.slice(authorHead.length).trim();
      return text;
    },

    /**
     * Put the additional covers in the order the grid now shows. The grid
     * draws only as many as fit beside the starred titles, so covers it does
     * not show keep their order after the ones it does; none is dropped.
     * @param {Array<{id: string}>} covers
     * @param {string[]} drawnIds - ids in the grid's new order
     * @returns {Array<{id: string}>}
     */
    reorderDrawnCovers: function(covers, drawnIds) {
      const drawn = drawnIds.map(id => covers.find(c => c.id === id)).filter(Boolean);
      return drawn.concat(covers.filter(c => drawn.indexOf(c) === -1));
    },

    /**
     * Convert a string to sentence case: lowercase the words, then
     * capitalize the first word and the first word of each subtitle. For
     * Spanish and other languages that capitalize only the first word and
     * proper nouns in titles.
     *
     * Acronyms survive, the same way they do in `toTitleCase`: an
     * all-uppercase token of length 2+ is left alone, so
     * `SPQR: a history of ancient Rome` keeps SPQR.
     *
     * The exception is a title that `isCaselessTitle` says is SHOUTING
     * rather than merely carrying an acronym (no lowercase letter
     * anywhere). There every word looks like an acronym, so protecting
     * them would mean returning the title untouched, which is the one
     * thing this function exists to avoid. Those are flattened whole:
     * `LA CASA DE BERNARDA ALBA` becomes `La casa de bernarda alba`. The
     * cost is that a shouting title carrying a genuine acronym loses it,
     * since at that point nothing in the string tells the two apart.
     *
     * A word following a token that ends in `:`, `?` or `!` IS
     * capitalized. RAE says a Spanish subtitle naming a partial aspect
     * takes a colon plus lowercase, and this deliberately does not follow
     * that: the same rule would lowercase every English subtitle too, and
     * English subtitles are the common case here. A Spanish title that
     * wants the lowercase can have it with one keystroke, which is the
     * cheaper direction to be wrong in. `?` and `!` end a sentence
     * outright, so capitalizing after them is right in both languages.
     *
     * Still no proper-noun detection: interior proper nouns are
     * lowercased and need fixing by hand (`PEDRO PARAMO` becomes `Pedro
     * paramo`). No dictionary-free rule can tell a proper noun from a
     * common one, and the titles are editable in place.
     * @param {string} str
     * @returns {string}
     */
    toSentenceCase: function(str) {
      if (!str) return str || '';
      const keepAcronyms = !BookUtils.isCaselessTitle(str);
      const tokens = str.split(/(\s+)/);

      // Word indices that begin a sentence: the first word, and any word
      // after a token ending in : ? !. `pending` stays true across a
      // token with no letters in it, so a title or subtitle opening with
      // «, " or ¿ hands the capital to the word that follows instead of
      // swallowing it.
      const sentenceStarts = new Set();
      let pending = true;
      for (let i = 0; i < tokens.length; i++) {
        if (!/\S/.test(tokens[i])) continue;
        if (pending) {
          sentenceStarts.add(i);
          if (/\p{L}/u.test(tokens[i])) pending = false;
        }
        if (/[:?!]$/.test(tokens[i])) pending = true;
      }

      return tokens.map(function(token, i) {
        if (!/\S/.test(token)) return token;
        // Same acronym test as toTitleCase, deliberately including its
        // ASCII-only /[A-Z]/ guard, so the two functions agree on what
        // counts as an acronym.
        if (keepAcronyms && token.length >= 2
            && token === token.toUpperCase() && /[A-Z]/.test(token)) {
          return token;
        }
        const lowered = token.toLowerCase();
        if (!sentenceStarts.has(i)) return lowered;
        // Capitalize the first LETTER, not the first character: an
        // inverted mark or an opening quote would otherwise absorb it.
        const at = lowered.search(/\p{L}/u);
        if (at === -1) return lowered;
        return lowered.slice(0, at) + lowered.charAt(at).toUpperCase() + lowered.slice(at + 1);
      }).join('');
    },

    /**
     * Whether a title carries no usable case information at all: not a
     * single lowercase letter anywhere, but at least one uppercase one.
     *
     * `toTitleCase` inspects one word at a time and preserves any word
     * that is entirely uppercase, which is right for `the USA today`
     * and useless for `EL AMOR EN LOS TIEMPOS DEL CÓLERA`, where every
     * word passes that test and the title comes back untouched. This
     * looks at the string as a whole, so a caller can flatten the case
     * before converting.
     *
     * A ONE-WORD all-caps title counts as caseless too, and that is a
     * deliberate reversal of an earlier two-word floor that existed to
     * protect titles like `SPQR`, `NW` and `IQ`. The floor protected
     * those and trapped everything else: press UPPERCASE on `Beloved`
     * and no button could turn `BELOVED` back, because one all-caps
     * word reads as an acronym. Stuck is worse than wrong-and-fixable,
     * single-word titles vastly outnumber acronym-only ones on a
     * display list, and nothing happens to `SPQR` unless the user
     * presses a button and asks for it. The acronym protection that
     * matters is still intact, because a title with any lowercase in it
     * is never caseless: `SPQR: a history of ancient Rome` keeps SPQR.
     *
     * Strings with no cased letters at all (numerals, CJK) return
     * false: there is nothing to flatten.
     * @param {string} str
     * @returns {boolean}
     */
    isCaselessTitle: function(str) {
      if (!str || typeof str !== 'string') return false;
      if (/\p{Ll}/u.test(str)) return false;
      return /\p{Lu}/u.test(str);
    },

    /**
     * The byline words this app knows, as a plain lowercase array.
     * Reads CONFIG.BYLINE_PREFIXES unless given an explicit list (the
     * tests pass one; production never does).
     * @param {Array} [prefixes] - Override list, entries {value} or string
     * @returns {string[]} Lowercased words, empty array if none configured
     */
    // How far into a line setBylinePrefix will look for an opener's
    // trailing byline word. Three covers "Edited by" and "Escrito por"
    // while keeping the scan away from a mid-line ", edited by".
    BYLINE_OPENER_MAX_WORDS: 3,

    /**
     * The subset of byline words allowed to match INSIDE a line, as the
     * tail of a hand-written opener. See the `opener` flag on
     * CONFIG.BYLINE_PREFIXES: a word that doubles as a surname particle
     * is excluded here, because matching "von" inside "Ludwig von
     * Beethoven" would treat the first name as part of the opener and
     * delete it.
     * @param {Array} [prefixes] - Override list, entries {value, opener}
     * @returns {string[]} Lowercased words, possibly empty
     */
    getBylineOpenerWords: function(prefixes) {
      const list = Array.isArray(prefixes)
        ? prefixes
        : (typeof CONFIG !== 'undefined' && CONFIG.BYLINE_PREFIXES) || [];
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (!entry || typeof entry === 'string' || !entry.opener || !entry.value) continue;
        out.push(String(entry.value).toLowerCase());
      }
      return out;
    },

    getBylinePrefixWords: function(prefixes) {
      const list = Array.isArray(prefixes)
        ? prefixes
        : (typeof CONFIG !== 'undefined' && CONFIG.BYLINE_PREFIXES) || [];
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        const word = typeof entry === 'string' ? entry : (entry && entry.value);
        if (word) out.push(String(word).toLowerCase());
      }
      return out;
    },

    /**
     * The language the description drafter should write in for a title,
     * read from the byline word its author line opens with: "Por Gabriel
     * García Márquez" gives Spanish. A line with no known word, an empty
     * line, or an entry without a `language` gives
     * CONFIG.DRAFTER_DEFAULT_LANGUAGE. In the Apps Script a language other
     * than English always wins; with English, pasted source text is
     * answered in its own language instead.
     *
     * @param {string} line - An author line, as currentAuthorLine builds it
     * @param {Array} [prefixes] - Override list, entries {value, language}
     * @returns {string} An English language name, e.g. "Spanish"
     */
    getBylineLanguage: function(line, prefixes) {
      const list = Array.isArray(prefixes)
        ? prefixes
        : (typeof CONFIG !== 'undefined' && CONFIG.BYLINE_PREFIXES) || [];
      const fallback = (typeof CONFIG !== 'undefined' && CONFIG.DRAFTER_DEFAULT_LANGUAGE) || 'English';
      const prefix = BookUtils.stripBylinePrefix(line, list).prefix;
      if (!prefix) return fallback;
      const word = prefix.trim().toLowerCase();
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (!entry || typeof entry === 'string' || !entry.value) continue;
        if (String(entry.value).toLowerCase() === word) {
          return entry.language ? String(entry.language) : fallback;
        }
      }
      return fallback;
    },

    /**
     * Split a leading byline word off an author line.
     *
     * Matches the word followed by at least one whitespace character.
     * `\s` is deliberate rather than a literal space: real author lines
     * carry U+00A0 from catalog pastes (the tour's own sample data has
     * "By Terry Pratchett - [NBSP] Fiction Pratchett") and can hold line
     * breaks, since the byline field permits them.
     *
     * @param {string} text - An author line
     * @param {Array} [prefixes] - Override word list (tests only)
     * @returns {{prefix: string|null, rest: string}} prefix is null when
     *   the line does not open with a word this app knows
     */
    stripBylinePrefix: function(text, prefixes) {
      const str = (text === null || text === undefined) ? '' : String(text);
      const words = BookUtils.getBylinePrefixWords(prefixes);
      for (let i = 0; i < words.length; i++) {
        const word = words[i];
        const head = str.slice(0, word.length);
        if (head.toLowerCase() !== word) continue;
        const after = str.slice(word.length);
        const gap = after.match(/^\s+/);
        if (!gap) continue;
        return {
          prefix: str.slice(0, word.length + gap[0].length),
          rest: after.slice(gap[0].length),
        };
      }
      return { prefix: null, rest: str };
    },

    /**
     * Rewrite the byline word on one author line.
     *
     * The line is a single hand-editable string ("By Ada Lovelace - 510
     * LOV"), so the word at the front may be one this app wrote, one the
     * user typed, or absent because they deleted it. Two passes:
     *
     *   1. A known word at the very start, which is the common case.
     *   2. An OPENER word (the `opener: true` subset) used as the tail of
     *      a hand-written opener, so "Edited by" and "Escrito por" are
     *      replaced rather than having a second word stacked in front of
     *      them. Two limits keep this from eating real names: only the
     *      first few words are searched, so "Ada Lovelace, edited by
     *      Someone" is not cut down to "Someone"; and only flagged words
     *      qualify, so a surname particle in the word list (Di, Von) is
     *      never mistaken for an opener in "Leonardo di Caprio".
     *
     * With no known word anywhere near the front, the line is treated as
     * having no byline word and the new one is prepended. That default
     * matters more than it looks: a book typed by hand into the grid
     * keeps book.author as the placeholder (the byline field's input
     * handler writes back authorDisplay only), so there is no reliable
     * name to anchor on, and bailing instead would mean pressing the
     * button on a hand-typed list did nothing at all. The cost is that a
     * genuinely unfamiliar opener gets a word stacked in front of it,
     * which is visible on the line and undone with one keystroke.
     *
     * @param {string} line - The current author line
     * @param {string} newPrefix - Word to set, '' to remove the word
     * @param {Array} [prefixes] - Override word list (tests only)
     * @returns {string|null} The rewritten line, or null to leave as-is
     */
    setBylinePrefix: function(line, newPrefix, prefixes) {
      const str = (line === null || line === undefined) ? '' : String(line);
      if (!str.trim()) return null;
      const want = (newPrefix === null || newPrefix === undefined) ? '' : String(newPrefix).trim();

      let rest = null;

      const stripped = BookUtils.stripBylinePrefix(str, prefixes);
      if (stripped.prefix !== null) {
        rest = stripped.rest;
      } else {
        // The opener subset, NOT every known word: a surname particle in
        // the list (Di, Von) would otherwise read as an opener and eat
        // the first name off "Leonardo di Caprio".
        const words = BookUtils.getBylineOpenerWords(prefixes);
        // Walk the gaps between the first few words, looking for one of
        // those words used as an opener's tail.
        const tokens = str.split(/(\s+)/);
        let wordsSeen = 0;
        for (let i = 0; i < tokens.length && wordsSeen < BookUtils.BYLINE_OPENER_MAX_WORDS; i++) {
          if (!/\S/.test(tokens[i])) continue;
          wordsSeen++;
          if (words.indexOf(tokens[i].toLowerCase()) === -1) continue;
          const after = tokens.slice(i + 1).join('');
          if (!/^\s/.test(tokens[i + 1] || '')) continue;
          rest = after;
          break;
        }
        // No opener found: nothing in front of the name to replace.
        if (rest === null) rest = str;
      }

      rest = rest.replace(/^\s+/, '');
      const next = want ? want + ' ' + rest : rest;
      return next === str ? null : next;
    },

    /**
     * Parse a tab-separated paste from a spreadsheet (Google Sheets,
     * Excel, Numbers, etc.) into rows of { title, author, callNumber,
     * coverUrl }. Used by the Quick Add modal's "Spreadsheet" tab.
     *
     * Behavior:
     *  - Splits on \r?\n, drops blank lines, trims each line.
     *  - Replaces non-breaking spaces (U+00A0) with regular spaces
     *    before splitting; Numbers (Apple) sometimes inserts NBSP
     *    inside cells.
     *  - Auto-detects an optional header row (case-insensitive token
     *    match): cell[0] in {title, book title, name} OR cell[1] in
     *    {author, authors, by} OR cell[2] in {call number, callnumber,
     *    call no, call#} OR cell[3] in {cover, cover url, image,
     *    image url}. The matched row is excluded from the result.
     *  - Splits each remaining line on \t and takes cells [0], [1],
     *    [2], [3] as title, author, callNumber, coverUrl. Cells
     *    beyond [3] are ignored.
     *  - The coverUrl column is OPTIONAL and ignored unless the cell
     *    parses as an http(s) URL or a `data:image/*` URL. The
     *    Booklister Helper browser extension fetches the cover from
     *    BiblioCommons' provider and emits a base64-encoded
     *    `data:image/jpeg;base64,...` URL by default, so saved booklists
     *    remain self-contained even if the cover provider's URLs change
     *    or expire. Plain http(s) URLs are also accepted for users who
     *    want hotlinked covers in their pastes. Anything else
     *    (data:text/html, javascript:, file:, malformed) becomes empty
     *    string. Users pasting plain spreadsheet content with 3 columns
     *    are unaffected.
     *  - Empty cells become empty strings; the caller decides which
     *    rows to keep (e.g. require title + author).
     *  - Quoted cells are NOT unwrapped — Excel only quotes when a
     *    cell contains a literal tab/newline, which is vanishingly
     *    rare for book titles. Documented limitation.
     *
     * Author flipping and title casing happen at the call site, not
     * here — keeps the parser pure and lets the caller toggle title
     * casing per batch.
     *
     * @param {string} rawText
     * @param {{ maxRows?: number }} [options]
     * @returns {{ rows: Array<{title: string, author: string, callNumber: string, coverUrl: string}>,
     *            headerSkipped: boolean,
     *            truncated: boolean,
     *            truncatedAt: number } | null}
     *   Returns null when the input is non-string, empty, or
     *   whitespace-only.
     */
    parseQuickAddTsv: function(rawText, options) {
      if (typeof rawText !== 'string') return null;
      // The character between the slashes on the next line is U+00A0
      // (non-breaking space). Numbers (Apple) and some web sources
      // insert NBSP inside cells; replacing with a regular space lets
      // the per-cell .trim() clean it up like normal whitespace.
      const text = rawText.replace(/\u00A0/g, ' ');
      // Drop empty / whitespace-only lines, but DO NOT trim the
      // surviving lines themselves — trimming the line would strip a
      // leading tab, collapsing a row whose first cell was legitimately
      // empty into one whose first cell is whatever was second. Per-cell
      // .trim() (below) handles internal whitespace cleanup.
      const lines = text.split(/\r?\n/).filter(function(l) { return l.trim().length > 0; });
      if (lines.length === 0) return null;

      const HEADER_TITLE  = /^(title|book title|name)$/i;
      const HEADER_AUTHOR = /^(author|authors|by)$/i;
      const HEADER_CALL   = /^(call number|callnumber|call no|call#)$/i;
      const HEADER_COVER  = /^(cover|cover url|image|image url)$/i;

      const first = lines[0].split('\t').map(function(c) { return c.trim(); });
      const isHeader =
        HEADER_TITLE.test(first[0] || '') ||
        HEADER_AUTHOR.test(first[1] || '') ||
        HEADER_CALL.test(first[2] || '') ||
        HEADER_COVER.test(first[3] || '');
      const dataLines = isHeader ? lines.slice(1) : lines;

      const requestedMax = options && options.maxRows;
      const max = (typeof requestedMax === 'number' && requestedMax > 0)
        ? requestedMax
        : dataLines.length;
      const sliced = dataLines.slice(0, max);

      // Accept http: / https: URLs (raw hotlinks) and data:image/*
      // URLs (base64-embedded image bytes — what the Booklister Helper
      // browser extension produces by default, so .booklist files stay
      // self-contained without runtime dependency on the cover provider).
      // Reject everything else: data:text/html, data:application/...,
      // javascript:, file:, malformed strings — these would either be
      // unsafe or render as broken images.
      function safeCoverUrl(raw) {
        const v = (raw || '').trim();
        if (!v) return '';
        if (/^https?:\/\//i.test(v)) return v;
        if (/^data:image\//i.test(v)) return v;
        return '';
      }

      const rows = sliced.map(function(line) {
        const cells = line.split('\t').map(function(c) { return c.trim(); });
        return {
          title: cells[0] || '',
          author: cells[1] || '',
          callNumber: cells[2] || '',
          coverUrl: safeCoverUrl(cells[3]),
        };
      });

      return {
        rows: rows,
        headerSkipped: isHeader,
        truncated: dataLines.length > sliced.length,
        truncatedAt: max,
      };
    },

    /**
     * Rebuild a Quick Add spreadsheet paste with some parsed rows
     * removed. Used by the Spreadsheet tab's partial-success path:
     * rows that were added to the booklist are trimmed out of the
     * textarea, leaving only the rows that still need attention
     * (overflow rows that didn't fit, rows skipped for a missing
     * Title/Author, and anything past the truncation cap) so the
     * user can fix and resubmit without re-pasting.
     *
     * `rowIndices` are indices into parseQuickAddTsv(rawText).rows —
     * i.e. data-row indices AFTER blank-line filtering and AFTER the
     * header row (when headerSkipped is true). The header line, when
     * present, is preserved in the rebuilt text.
     *
     * Index alignment with parseQuickAddTsv is guaranteed because both
     * functions drop exactly the same lines: the parser filters on
     * `line.trim().length > 0` after replacing NBSP (U+00A0) with
     * regular spaces, and String.prototype.trim already treats NBSP as
     * whitespace, so filtering the raw text here yields the same line
     * set. Original line text (including NBSPs and extra cells) is
     * preserved verbatim for the kept rows.
     *
     * @param {string} rawText - the original textarea content
     * @param {Set<number>|number[]} rowIndices - parsed-row indices to remove
     * @param {boolean} headerSkipped - parseQuickAddTsv(rawText).headerSkipped
     * @returns {string} the rebuilt paste (kept lines joined with \n)
     */
    removeQuickAddRows: function(rawText, rowIndices, headerSkipped) {
      if (typeof rawText !== 'string') return '';
      const remove = (rowIndices instanceof Set) ? rowIndices : new Set(rowIndices || []);
      const lines = rawText.split(/\r?\n/).filter(function(l) { return l.trim().length > 0; });
      const dataStart = headerSkipped ? 1 : 0;
      const kept = [];
      for (let i = 0; i < lines.length; i++) {
        if (i >= dataStart && remove.has(i - dataStart)) continue;
        kept.push(lines[i]);
      }
      return kept.join('\n');
    },

    /**
     * Split the cover header textarea's text into its renderable lines.
     * Splits on \r?\n, trims each line, and drops empty lines — blank
     * lines don't consume a per-line style group and aren't rendered
     * in per-line styling mode. Used by app.js's getCoverTitleStyles
     * and updateCoverLineStyleGroups so the two always agree on what
     * counts as a "line".
     * @param {string} text - raw textarea content
     * @returns {string[]} trimmed non-empty lines ([] for non-string/empty input)
     */
    splitCoverLines: function(text) {
      if (typeof text !== 'string' || !text) return [];
      return text.split(/\r?\n/)
        .map(function(line) { return line.trim(); })
        .filter(function(line) { return line.length > 0; });
    },

    /**
     * Apply a case transform to the highlighted part of a multi-line
     * string, the way the cover header's Change capitalization buttons
     * use it. A collapsed selection (start === end) means "no highlight"
     * and transforms the whole text.
     *
     * Works one line at a time so Title Case treats each cover line as
     * its own title. For a partial line, the transform runs on the WHOLE
     * line and only the highlighted characters are kept, so the words
     * read in context: highlighting "of books" in "Banned of books" and
     * pressing Title Case must not capitalize "of" as though it started
     * the line, and Sentence case on a mid-line word must not capitalize
     * it. That splice needs the transform to preserve length; when it
     * does not (German ß uppercases to SS), the highlighted fragment is
     * transformed on its own instead. A highlighted fragment written
     * entirely in capitals is lowercased before the transform runs (see
     * the comment inside), so the three buttons compose in any order on
     * part of a line just as they do on whole titles.
     *
     * @param {string} text - the full textarea value
     * @param {number} start - selectionStart
     * @param {number} end - selectionEnd
     * @param {function(string): string} fn - the case transform
     * @returns {{text: string, start: number, end: number}} the new text
     *   and the range to re-highlight (collapsed when nothing was
     *   highlighted, so the next press still means "everything")
     */
    transformTextSelection: function(text, start, end, fn) {
      text = typeof text === 'string' ? text : '';
      const len = text.length;
      let a = Math.max(0, Math.min(len, Number(start) || 0));
      let b = Math.max(0, Math.min(len, Number(end) || 0));
      if (b < a) { const t = a; a = b; b = t; }
      const collapsed = a === b;
      if (collapsed) { a = 0; b = len; }

      let out = '';
      let delta = 0;
      let lineStart = 0;
      text.split('\n').forEach(function(line, i) {
        if (i > 0) out += '\n';
        const lineEnd = lineStart + line.length;
        const segA = Math.max(a, lineStart) - lineStart;
        const segB = Math.min(b, lineEnd) - lineStart;
        if (segB > segA) {
          // A highlighted fragment with no lowercase in it is flattened
          // first. Both case functions protect all-caps words as acronyms,
          // so without this a word the UPPERCASE button just produced
          // could never be turned back by the other two.
          const fragment = line.slice(segA, segB);
          const flat = BookUtils.isCaselessTitle(fragment) ? fragment.toLowerCase() : fragment;
          const source = flat.length === fragment.length
            ? line.slice(0, segA) + flat + line.slice(segB)
            : line;
          const whole = fn(source);
          const piece = whole.length === line.length
            ? whole.slice(segA, segB)
            : fn(flat);
          delta += piece.length - (segB - segA);
          out += line.slice(0, segA) + piece + line.slice(segB);
        } else {
          out += line;
        }
        lineStart = lineEnd + 1;
      });

      if (collapsed) {
        const caret = Math.min(Number(start) || 0, out.length);
        return { text: out, start: caret, end: caret };
      }
      return { text: out, start: a, end: b + delta };
    },

    /**
     * Re-pair legacy per-line cover styles with their text after gap
     * compaction. Pre-unified states stored cover text in three line
     * inputs, and the old renderer kept text in input N styled by
     * style group N even when an earlier input was blank. Migrating
     * such a state joins the non-empty lines, which shifts each text
     * up past the gaps — so its style entry must shift with it or the
     * cover silently renders with a different line's font/size/color.
     * Style entries whose text was blank are appended after the kept
     * ones, preserving the array length so every style group still
     * restores a valid entry. Gap-free input returns the entries in
     * their original order.
     * @param {Array} lineTexts - legacy ui.coverLineTexts (entries may be blank)
     * @param {Array} lineStyles - saved styles.coverTitle.lines entries
     * @returns {Array} lineStyles reordered to follow the compacted text;
     *   returned unchanged when it isn't an array
     */
    compactLegacyCoverLineStyles: function(lineTexts, lineStyles) {
      if (!Array.isArray(lineStyles)) return lineStyles;
      const texts = Array.isArray(lineTexts) ? lineTexts : [];
      const kept = [];
      const rest = [];
      for (let i = 0; i < lineStyles.length; i++) {
        const t = typeof texts[i] === 'string' ? texts[i] : '';
        (t.trim() ? kept : rest).push(i);
      }
      return kept.concat(rest).map(function(i) { return lineStyles[i]; });
    },

    /**
     * Canvas font-shorthand style prefix for bold/italic flags. Order
     * matters to ctx.font ('italic bold 40px ...'), and the trailing
     * space is intentional — callers prepend the result directly to
     * the size. Shared by getCoverTitleStyles and buildLookTitleStyles
     * in app.js so the two can't drift.
     * @param {boolean} bold
     * @param {boolean} italic
     * @returns {string} '', 'bold ', 'italic ', or 'italic bold '
     */
    buildCanvasFontStyle: function(bold, italic) {
      return (italic ? 'italic ' : '') + (bold ? 'bold ' : '');
    },

    /**
     * Pick which looks the Front Cover tab's chip strip features for a
     * given month. Seasonal looks (whose `months` array contains the
     * month) come first, then year-round looks (empty/absent `months`),
     * then out-of-season looks as last-resort filler — each group in
     * catalog order, truncated to `count`. Deterministic: same inputs,
     * same strip. The full gallery is unaffected; this only orders the
     * featured subset.
     * @param {Array} looks - the CONFIG.LOOKS catalog
     * @param {number} month - calendar month, 1-12
     * @param {number} count - how many looks the strip shows
     * @returns {Array} up to `count` look objects
     */
    pickFeaturedLooks: function(looks, month, count) {
      if (!Array.isArray(looks) || !(count > 0)) return [];
      const seasonal = [];
      const yearRound = [];
      const offSeason = [];
      looks.forEach(function(look) {
        const months = Array.isArray(look.months) ? look.months : [];
        if (months.indexOf(month) !== -1) seasonal.push(look);
        else if (months.length === 0) yearRound.push(look);
        else offSeason.push(look);
      });
      return seasonal.concat(yearRound, offSeason).slice(0, count);
    },

    /**
     * Create a blank book object with placeholder fields.
     * Used for empty slots in a new booklist or after deletion.
     * @returns {Object} A blank book object
     */
    createBlankBook: function() {
      const uuid = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
            const r = Math.random() * 16 | 0;
            const v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
          });
      return {
        key: `blank-${uuid}`,
        isBlank: true,
        title: CONFIG.PLACEHOLDERS.title,
        author: CONFIG.PLACEHOLDERS.author,
        callNumber: CONFIG.PLACEHOLDERS.callNumber,
        authorDisplay: CONFIG.PLACEHOLDERS.authorWithCall,
        description: CONFIG.PLACEHOLDERS.description,
        drafts: null,
        cover_i: null,
        customCoverData: CONFIG.PLACEHOLDER_COVER_URL,
        cover_ids: [],
        currentCoverIndex: 0,
        includeInCollage: false // Blank books don't count toward collage
      };
    },

    /**
     * Whether a parsed draft state (the shape produced by app.js's
     * serializeState) is "effectively empty" — equivalent to a fresh
     * page load with no user content. Used by restoreDraftLocalIfPresent
     * to suppress the "Draft restored from this browser." toast when
     * there's nothing meaningful to advertise as restored.
     *
     * Checks every surface a user could have filled in:
     * - books: all blank placeholders, or no books
     * - extraCollageCovers: empty
     * - images: no front cover, branding, or custom QR upload
     * - ui text: no QR url, no QR blurb, no cover title (simple or
     *   advanced mode lines)
     * - meta.listName: empty, or the default-fallback string 'booklist'
     *   that serializeState writes when the input is blank
     *
     * Intentionally NOT checked (treated as "settings, not content"):
     * style customizations from captureStyleGroups, layout choice,
     * tilt/title-bar settings, both cover counts, visibility toggles
     * (showQr / showBranding). Those have no visible effect without
     * content, so a draft that has only these is still "empty" for
     * the purposes of the restored-toast.
     *
     * IMPORTANT: this function is coupled to app.js's serializeState
     * schema. When you add a new "content" field to the saved state,
     * extend this function so the restored-toast keeps firing for
     * drafts that contain only the new field.
     */
    /**
     * Vet an image address read from a saved draft or a .booklist file
     * before it reaches an <img src>. Mirrors the Quick Add cover rule
     * (http(s) or data:image), plus relative paths, which branded
     * instances use for their logo (assets/img/libraries/<id>/logo.png).
     * Any other scheme (javascript:, data:text/html, file:, blob:, ...)
     * and any non-string returns null, which callers treat as "no image".
     *
     * This is scheme hygiene, not a host allowlist: a hand-made Quick Add
     * paste can legitimately store a hotlinked https cover, and a saved
     * list carrying one must keep loading it.
     */
    sanitizeImageSrc: function(value) {
      if (typeof value !== 'string') return null;
      const v = value.trim();
      if (!v) return null;
      if (/^https?:\/\//i.test(v)) return v;
      if (/^data:image\//i.test(v)) return v;
      // No scheme at all: a relative or root-relative path (same origin).
      // "//host/path" is protocol-relative, i.e. an external https fetch,
      // which is no different from an https:// URL, so it is allowed too.
      if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) return v;
      return null;
    },

    /**
     * Which format a list is saved as and which one it renders in.
     * `saved` is a known CONFIG.FORMATS key, else CONFIG.DEFAULT_FORMAT
     * (a missing ui.format, from a file older than the tri-fold, is
     * bifold). `shown` is `saved` when the tri-fold is available and the
     * default otherwise, so a tri-fold list opened on booklister.org
     * before launch renders as a bifold yet is saved back as 'trifold'.
     * @param {*} value - ui.format as read from a state
     * @param {boolean} trifoldAvailable - BookUtils.isTrifoldAvailable(...)
     * @returns {{saved: string, shown: string}}
     */
    resolveFormat: function(value, trifoldAvailable) {
      const formats = CONFIG.FORMATS || {};
      const saved = (typeof value === 'string' && Object.prototype.hasOwnProperty.call(formats, value))
        ? value
        : CONFIG.DEFAULT_FORMAT;
      const shown = (trifoldAvailable === true || saved === CONFIG.DEFAULT_FORMAT) ? saved : CONFIG.DEFAULT_FORMAT;
      return { saved, shown };
    },

    /**
     * Whether the tri-fold format may be offered on this page. Always
     * when the flag is on. Otherwise:
     * - localhost and 127.0.0.1: only when the query string carries
     *   `trifold=1` (the check:bifold and tri-fold chunk scripts rely on
     *   exactly this, so nothing else counts there).
     * - Cloudflare Pages previews (`*.pages.dev`): `trifold=1` turns it
     *   on and `trifold=0` off for that load; with neither, the preview
     *   chip's remembered toggle decides (`remembered`, the raw
     *   localStorage value: '1' on, '0' off); with nothing remembered,
     *   it is on for the trifold branch's own alias
     *   (`trifold.<project>.pages.dev`) and off everywhere else.
     * - Every other host (booklister.org, library subdomains): never.
     *   The parameter and `remembered` are ignored, so booklister.org
     *   shows no trace of the format while CONFIG.TRIFOLD_ENABLED is
     *   false.
     * @param {{enabled?: boolean, hostname?: string, search?: string, remembered?: (string|null)}} opts
     *   enabled: CONFIG.TRIFOLD_ENABLED; hostname / search: from
     *   window.location; remembered: localStorage
     *   CONFIG.PREVIEW_TRIFOLD_STORAGE_KEY, read by the caller on
     *   `*.pages.dev` only.
     * @returns {boolean}
     */
    isTrifoldAvailable: function(opts) {
      const o = opts || {};
      if (o.enabled === true) return true;
      const host = typeof o.hostname === 'string' ? o.hostname.toLowerCase() : '';
      const localHost = host === 'localhost' || host === '127.0.0.1';
      const previewHost = host.endsWith('.pages.dev');
      if (!localHost && !previewHost) return false;
      const search = typeof o.search === 'string' ? o.search : '';
      const param = new URLSearchParams(search).get('trifold');
      if (param === '1') return true;
      if (localHost) return false;
      if (param === '0') return false;
      if (o.remembered === '1') return true;
      if (o.remembered === '0') return false;
      return host.split('.')[0] === 'trifold';
    },

    /**
     * How the two printed pages are laid out in a format, from
     * CONFIG.FORMATS: each page's panels with their width, and the fold
     * lines (x offsets from the page's left edge, at every boundary
     * between two panels). `centreFold` says whether one of those folds
     * is the page's centre, which is the bifold's `.page-divider`;
     * `foldsPx` lists only the others, which the editor draws as
     * `.fold-line` elements. `hiddenPanelIds` are the panels some other
     * format has and this one does not (the markup carries every
     * format's panels). An unknown format reads as the default.
     * @param {string} format - a CONFIG.FORMATS key
     * @returns {{pages: Array<{id: string, panels: Array<{id: string, widthPx: number}>, centreFold: boolean, foldsPx: number[]}>, hiddenPanelIds: string[]}}
     */
    getPageLayout: function(format) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      const spec = formats[key];
      const shown = new Set();
      const pages = spec.pages.map(function(pageSpec) {
        const total = pageSpec.panels.reduce(function(sum, p) { return sum + p.widthPx; }, 0);
        const folds = [];
        let x = 0;
        pageSpec.panels.forEach(function(p, i) {
          shown.add(p.id);
          x += p.widthPx;
          if (i < pageSpec.panels.length - 1) folds.push(x);
        });
        return {
          id: pageSpec.id,
          panels: pageSpec.panels.map(function(p) { return { id: p.id, widthPx: p.widthPx }; }),
          centreFold: folds.indexOf(total / 2) !== -1,
          foldsPx: folds.filter(function(f) { return f !== total / 2; }),
        };
      });
      const hidden = [];
      Object.keys(formats).forEach(function(k) {
        formats[k].pages.forEach(function(pageSpec) {
          pageSpec.panels.forEach(function(p) {
            if (!shown.has(p.id) && hidden.indexOf(p.id) === -1) hidden.push(p.id);
          });
        });
      });
      return { pages: pages, hiddenPanelIds: hidden };
    },

    /**
     * How many of a list's slots a format shows and counts: its title
     * limit with no back elements (CONFIG.FORMATS[f].maxBooks[0]), 15 for
     * the bifold and 20 for the tri-fold. Every list holds
     * CONFIG.LIST_SLOTS underneath; slots past this count are kept, not
     * shown. An unknown format reads as the default.
     * @param {string} format - a CONFIG.FORMATS key
     * @returns {number}
     */
    getFormatSlotCount: function(format) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      return formats[key].maxBooks[0];
    },

    /**
     * The slots of a list a format shows and counts: the leading
     * getFormatSlotCount(format) entries, the same objects (not copies).
     * Anything that stars, counts or gathers covers walks this rather
     * than the whole list, so a title the format hides (16-20 on the
     * bifold) can never be starred onto its cover or counted toward it.
     * @param {Array} booklist
     * @param {string} format - a CONFIG.FORMATS key
     * @returns {Array}
     */
    getFormatBooks: function(booklist, format) {
      if (!Array.isArray(booklist)) return [];
      return booklist.slice(0, this.getFormatSlotCount(format));
    },

    /**
     * Where a format's title slots go: its title panels in list order
     * (CONFIG.FORMATS[f].titleOrder), each with the list index of its
     * first slot and its number of slots (titlesPerPanel), and `back`
     * true for the back panel, whose QR block and logo take some of its
     * slots (see getBackTitleSlots). Bifold: inside left 1-5, inside
     * right 6-10, back 11-15. Tri-fold: inside left 1-4, middle 5-8,
     * inside right 9-12, flap 13-16, back 17-20. The slots add up to
     * getFormatSlotCount(format). An unknown format reads as the default.
     * @param {string} format - a CONFIG.FORMATS key
     * @returns {Array<{id: string, start: number, slots: number, back: boolean}>}
     */
    getTitlePanels: function(format) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      const spec = formats[key];
      const backIds = [];
      spec.pages.forEach(function(pageSpec) {
        pageSpec.panels.forEach(function(p) { if (p.role === 'back') backIds.push(p.id); });
      });
      return spec.titleOrder.map(function(id, i) {
        return {
          id: id,
          start: i * spec.titlesPerPanel,
          slots: spec.titlesPerPanel,
          back: backIds.indexOf(id) !== -1,
        };
      });
    },

    /**
     * How many back-panel elements (QR block, logo) are shown.
     * @param {boolean} showQr
     * @param {boolean} showBranding
     * @returns {number} 0, 1 or 2
     */
    countBackElements: function(showQr, showBranding) {
      return (showQr ? 1 : 0) + (showBranding ? 1 : 0);
    },

    /**
     * A format's title limit with `backElements` (0-2) of the QR block and
     * logo shown: CONFIG.FORMATS[f].maxBooks[n]. Bifold 15 / 14 / 13,
     * tri-fold 20 / 19 / 18. Out-of-range counts are clamped.
     * @param {string} format - a CONFIG.FORMATS key
     * @param {number} backElements
     * @returns {number}
     */
    getMaxBooks: function(format, backElements) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      const limits = formats[key].maxBooks;
      const n = Math.max(0, Math.min(limits.length - 1, Math.floor(Number(backElements) || 0)));
      return limits[n];
    },

    /**
     * How many title blocks the back panel shows: its slots less one per
     * shown QR block or logo (each takes one title's place). Bifold
     * 5 / 4 / 3, tri-fold 4 / 3 / 2.
     * @param {string} format - a CONFIG.FORMATS key
     * @param {number} backElements - 0, 1 or 2
     * @returns {number}
     */
    getBackTitleSlots: function(format, backElements) {
      const back = this.getTitlePanels(format).filter(function(p) { return p.back; })[0];
      if (!back) return 0;
      const max = this.getMaxBooks(format, backElements);
      return Math.max(0, back.slots - (this.getFormatSlotCount(format) - max));
    },

    /**
     * Whether a format's title panel carries its blocks' controls (drag
     * handle, position box, star, delete) on the right instead of the
     * left: true for a title panel that is the last panel of its page, so
     * its controls hang off the sheet's right edge rather than over the
     * page. The bifold's inside right; the tri-fold's inside right too
     * (the flap, back, inside left and middle keep them on the left).
     * False for any id the format has no title panel for. An unknown
     * format reads as the default.
     * @param {string} format - a CONFIG.FORMATS key
     * @param {string} panelId - a panel element id (no '#')
     * @returns {boolean}
     */
    isControlsRightPanel: function(format, panelId) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      if (formats[key].titleOrder.indexOf(panelId) === -1) return false;
      return formats[key].pages.some(function(pageSpec) {
        const last = pageSpec.panels[pageSpec.panels.length - 1];
        return !!last && last.id === panelId;
      });
    },

    /**
     * What the fit warning calls a format's panel: its `name` in
     * CONFIG.FORMATS ('inside left', 'inside middle', 'flap', 'back'...),
     * or the id itself for a panel the format does not have. An unknown
     * format reads as the default.
     * @param {string} format - a CONFIG.FORMATS key
     * @param {string} panelId - a panel element id (no '#')
     * @returns {string}
     */
    getPanelName: function(format, panelId) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      let name = null;
      formats[key].pages.forEach(function(pageSpec) {
        pageSpec.panels.forEach(function(p) { if (p.id === panelId && p.name) name = p.name; });
      });
      return name || String(panelId);
    },

    /**
     * Whether a panel's contents fit its space (PLAN.md 4.3): `needPx` is
     * the sum of its pieces' natural heights (each title block, QR block
     * or logo as tall as its contents, unsqueezed), `overPx` how far that
     * passes `availablePx` (the panel's content height; negative is room
     * to spare), and `overfull` whether it passes by more than the
     * tolerance (CONFIG.FIT_WARNING_TOLERANCE_PX unless given), which only
     * absorbs subpixel rounding. Non-finite or negative pieces count 0.
     * @param {number} availablePx
     * @param {number[]} piecesPx
     * @param {number} [tolerancePx]
     * @returns {{needPx: number, overPx: number, overfull: boolean}}
     */
    getPanelFit: function(availablePx, piecesPx, tolerancePx) {
      const tol = (typeof tolerancePx === 'number' && isFinite(tolerancePx)) ? tolerancePx : CONFIG.FIT_WARNING_TOLERANCE_PX;
      const pieces = Array.isArray(piecesPx) ? piecesPx : [];
      const need = pieces.reduce(function(sum, h) {
        return sum + ((typeof h === 'number' && isFinite(h) && h > 0) ? h : 0);
      }, 0);
      const avail = (typeof availablePx === 'number' && isFinite(availablePx)) ? availablePx : 0;
      const over = need - avail;
      return { needPx: need, overPx: over, overfull: over > tol };
    },

    /**
     * Whether the QR blurb's text runs into its neighbours on the back
     * panel. The blurb's block keeps its height (SPEC.md section 5)
     * however long the text, so a long blurb spills out of it, evenly
     * above and below, and getPanelFit's sum cannot see it. The panel
     * spreads its pieces evenly, so the space either side of the block is
     * (available - pieces) / (pieces - 1); past the first or last piece
     * the limit is the panel's content edge.
     * @param {Object} opts
     * @param {number} opts.availablePx - the panel's content height
     * @param {number[]} opts.piecesPx - the heights of the pieces that
     *   print, top to bottom, the QR block among them
     * @param {number} opts.index - the QR block's place in piecesPx
     * @param {number} opts.abovePx - how far the text passes the block's top
     * @param {number} opts.belowPx - how far it passes the block's bottom
     * @param {number} [opts.freeBelowPx] - more room below the gap (an
     *   empty logo box, which prints nothing)
     * @param {number} [tolerancePx] - CONFIG.FIT_WARNING_TOLERANCE_PX unless given
     * @returns {{overPx: number, crosses: boolean}} overPx: how far the
     *   text passes the nearer limit (negative is room left)
     */
    getBlurbFit: function(opts, tolerancePx) {
      const tol = (typeof tolerancePx === 'number' && isFinite(tolerancePx)) ? tolerancePx : CONFIG.FIT_WARNING_TOLERANCE_PX;
      const n = opts.piecesPx.length;
      const spare = Math.max(0, -this.getPanelFit(opts.availablePx, opts.piecesPx).overPx);
      const gap = n > 1 ? spare / (n - 1) : 0;
      const roomAbove = opts.index > 0 ? gap : 0;
      // Alone in the panel, the block sits at the top.
      const roomBelow = n === 1 ? spare : (opts.index < n - 1 ? gap + (opts.freeBelowPx || 0) : 0);
      const over = Math.max(opts.abovePx - roomAbove, opts.belowPx - roomBelow);
      return { overPx: over, crosses: over > tol };
    },

    /**
     * The panels a message names: "the inside left panel", "the inside
     * left and back panels", "the a, b and c panels"; '' for none.
     * @param {string[]} names - as getPanelName gives them, in order
     * @returns {{text: string, count: number}}
     */
    joinPanelNames: function(names) {
      const list = (Array.isArray(names) ? names : []).filter(function(n) {
        return typeof n === 'string' && n.trim();
      });
      if (!list.length) return { text: '', count: 0 };
      if (list.length === 1) return { text: 'the ' + list[0] + ' panel', count: 1 };
      return {
        text: 'the ' + list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] + ' panels',
        count: list.length,
      };
    },

    /**
     * The fit warning's sentence for the panels that do not fit, named
     * as getPanelName gives them, in the order given; '' for none.
     * "The text is very tight in the inside left panel, and lines may
     * touch when printed. Shorten a description or author line there
     * until this message clears." Two or more end "in each until ...".
     * `blurb` names the QR code text as something to shorten: 'only'
     * where it alone is too long (getBlurbFit), 'also' where title text is too.
     * @param {string[]} names
     * @param {{blurb: (string|null)}} [options]
     * @returns {string}
     */
    formatFitWarning: function(names, options) {
      const panels = this.joinPanelNames(names);
      if (!panels.count) return '';
      const blurb = options && options.blurb;
      const what = blurb === 'only' ? 'the QR code text'
        : blurb === 'also' ? 'a description, an author line or the QR code text'
          : 'a description or author line';
      return 'The text is very tight in ' + panels.text + ', and lines may touch when printed. Shorten '
        + what + (panels.count === 1 ? ' there' : ' in each') + ' until this message clears.';
    },

    /**
     * The fit warning's visible toolbar line, names first so a narrow
     * toolbar's ellipsis can only cut the end of the list, never the
     * instruction before a name: "Text too tight: inside left, inside
     * middle, inside right"; '' for none. formatFitWarning's sentence
     * goes in the line's title and the screen-reader status.
     * @param {string[]} names
     * @returns {string}
     */
    formatFitWarningShort: function(names) {
      const list = (Array.isArray(names) ? names : []).filter(function(n) {
        return typeof n === 'string' && n.trim();
      });
      if (!list.length) return '';
      return 'Text too tight: ' + list.join(', ');
    },

    /**
     * What a finished export adds while the fit warning shows (the
     * toolbar line may be scrolled out of view): "Check the inside left
     * panel before you print. Its text is very tight."; '' for none.
     * @param {string[]} names
     * @returns {string}
     */
    formatFitWarningExport: function(names) {
      const panels = this.joinPanelNames(names);
      if (!panels.count) return '';
      return 'Check ' + panels.text + ' before you print. '
        + (panels.count === 1 ? 'Its' : 'Their') + ' text is very tight.';
    },

    /**
     * How many filled titles sit past the first `shown` slots, where the
     * format on screen does not show them.
     * @param {Array} booklist
     * @param {number} shown - the format's title limit (getMaxBooks)
     * @returns {number}
     */
    countHiddenTitles: function(booklist, shown) {
      return (Array.isArray(booklist) ? booklist : []).filter(function(b, i) {
        return i >= shown && !!b && !b.isBlank;
      }).length;
    },

    /**
     * The notice after a switch to a format that hides titles: "The
     * bifold has room for 13 titles. The other 5 are hidden, not deleted.
     * Switch back to Tri-fold to see them."
     * @param {Object} opts
     * @param {string} opts.format - the format now shown (CONFIG.FORMATS key)
     * @param {string} opts.from - the format switched from
     * @param {number} opts.room - titles the shown format has room for
     * @param {number} opts.hidden - filled titles it hides
     * @param {number} opts.seen - how many of those `from` shows (fewer
     *   where its QR block or logo hid some already)
     * @returns {string}
     */
    formatHiddenTitlesNotice: function(opts) {
      const label = CONFIG.FORMATS[opts.format].label.toLowerCase();
      return 'The ' + label + ' has room for ' + opts.room + ' titles. '
        + (opts.hidden === 1 ? 'The other one is' : 'The other ' + opts.hidden + ' are')
        + ' hidden, not deleted. Switch back to ' + CONFIG.FORMATS[opts.from].label + ' to see '
        + (opts.hidden === 1 ? 'it' : opts.seen < opts.hidden ? opts.seen + ' of them' : 'them') + '.';
    },

    /**
     * What a switch that starred titles says: "Starred the next 3 titles
     * for the tri-fold's front cover." '' when it starred none.
     * @param {string} format - the format now shown (CONFIG.FORMATS key)
     * @param {number} count - titles it starred
     * @returns {string}
     */
    formatSwitchStarsNotice: function(format, count) {
      if (!count) return '';
      return 'Starred the next ' + (count === 1 ? 'title' : count + ' titles') + ' for the '
        + CONFIG.FORMATS[format].label.toLowerCase() + '\'s front cover.';
    },

    /**
     * The notice after a switch that could not draw the front cover,
     * because the format now shown has too few covers: "The front cover is
     * still the tri-fold's: the bifold has 10 of the 12 covers a new one
     * needs. Star or add more covers to redraw it." A kept cover whose size
     * is no format's (one from an older version) is not said to be anyone's.
     * @param {Object} opts
     * @param {string} opts.format - the format now shown (CONFIG.FORMATS key)
     * @param {boolean} opts.kept - a generated cover stayed in the box; false
     *   when one was still being drawn and there is none to keep
     * @param {?string} opts.madeFor - the format the kept cover was drawn
     *   for (getCollageFormat), or null
     * @param {number} opts.needed - covers the cover count asks for
     * @param {number} opts.have - covers the shown format has for it
     * @returns {string}
     */
    formatCoverShortNotice: function(opts) {
      const name = function(f) { return CONFIG.FORMATS[f].label.toLowerCase(); };
      const what = !opts.kept ? 'No new front cover was made'
        : opts.madeFor ? 'The front cover is still the ' + name(opts.madeFor) + '\'s'
          : 'The front cover was not redrawn';
      return what + ': the ' + name(opts.format) + ' has ' + opts.have + ' of the ' + opts.needed
        + ' covers a new one needs. Star or add more covers'
        + (opts.kept ? ' to redraw it.' : ', then press Create Cover.');
    },

    /**
     * The notice after a switch to a format whose starred titles take
     * places its added covers held: "3 of your added covers don't fit
     * beside 15 starred titles. They're kept: unstar titles to use them."
     * '' when the stars took none.
     * @param {Object} opts - placeExtraCovers' result, plus:
     * @param {number} opts.starred - starred titles with a cover
     * @returns {string}
     */
    formatCrowdedExtrasNotice: function(opts) {
      if (!opts.crowdedOut) return '';
      const one = opts.waiting === 1;
      return opts.waiting + ' of your added covers ' + (one ? 'doesn\'t' : 'don\'t') + ' fit beside ' + opts.starred
        + ' starred titles. ' + (one ? 'It\'s kept: unstar a title to use it.'
          : 'They\'re kept: unstar titles to use ' + (opts.waiting > opts.crowdedOut ? 'more of them.' : 'them.'));
    },

    /**
     * Under Quick Add's "Draft descriptions for these titles": what it uses.
     * @param {number} count - titles this press of Add would draft; 0 when
     *   the box has none yet
     * @param {number} perDay - drafts a person usually has a day
     * @returns {string}
     */
    formatDraftCost: function(count, perDay) {
      return 'Uses ' + (count > 0 ? count : 'one') + ' of your drafts for today'
        + (count > 0 ? '' : ' per title') + '. The usual limit is ' + perDay + ' a day.';
    },

    /**
     * The line that shows a Quick Add drafting run is going.
     * @param {Object} run
     * @param {number} run.settled - titles finished, drafted or not
     * @param {number} run.total
     * @param {number} run.flying - titles being drafted now
     * @param {boolean} run.stopped - no more will be asked for
     * @returns {string}
     */
    formatDraftProgress: function(run) {
      if (run.stopped) return 'Finishing the last ' + (run.flying === 1 ? 'one' : run.flying);
      return 'Drafting ' + Math.min(run.settled + 1, run.total) + ' of ' + run.total;
    },

    /**
     * What a Quick Add drafting run says when it ends; '' when every title
     * it was for has gone from the list.
     * @param {Object} run
     * @param {number} run.done - drafted
     * @param {number} run.failed - marked "[Description unavailable]"
     * @param {number} run.left - left as they were, once it stopped
     * @param {string} run.refusal - the drafter's own sentence, if that is
     *   what stopped it
     * @returns {string}
     */
    formatDraftRunResult: function(run) {
      const total = run.done + run.failed + run.left;
      if (!total) return '';
      const of = run.done === total ? String(total) : run.done + ' of ' + total;
      const parts = [
        run.refusal || (run.left ? 'Stopped.' : ''),
        'Drafted ' + of + (total === 1 ? ' description.' : ' descriptions.'),
        run.failed ? run.failed + ' could not be drafted.' : '',
        run.done ? 'Read ' + (run.done === 1 ? 'it' : 'them') + ' before you print.' : '',
      ];
      return parts.filter(Boolean).join(' ');
    },

    /**
     * What a finished export adds when the app-made front cover it printed
     * is still in the other format's shape; '' otherwise.
     * @param {Object} opts
     * @param {string} opts.format - the format printed
     * @param {?string} opts.madeFor - the format the cover was drawn for
     *   (getCollageFormat), or null
     * @returns {string}
     */
    formatCoverExportNotice: function(opts) {
      if (!opts.madeFor || opts.madeFor === opts.format) return '';
      return 'The front cover could not be redrawn for the ' + CONFIG.FORMATS[opts.format].label.toLowerCase()
        + ', so check it before you print.';
    },

    /**
     * Which format a generated front cover was drawn for, by its size in
     * pixels (each format's collageCanvas has its own).
     * @param {number} width
     * @param {number} height
     * @returns {?string} a CONFIG.FORMATS key, or null for any other size
     */
    getCollageFormat: function(width, height) {
      return Object.keys(CONFIG.FORMATS).find(function(f) {
        const canvas = CONFIG.FORMATS[f].collageCanvas;
        return canvas.widthPx === width && canvas.heightPx === height;
      }) || null;
    },

    /**
     * The "no empty slots" message where filled titles are hidden, '' when
     * none are. "No empty title slots. 5 of your titles are hidden in
     * this format. Switch to Tri-fold to see them, or remove a title
     * first." With no roomier format to switch to (`other` null), the QR
     * block or logo is what hides them, and the message says that. Where
     * `other` would hide them all too (titles 19 and 20 beside the QR
     * block and logo), it takes both steps, and the message says both:
     * the bifold never shows them, whatever its toggles.
     * @param {Object} opts
     * @param {number} opts.hidden - filled titles the format hides
     * @param {number} opts.seen - how many of those `other` would show
     * @param {?string} opts.other - a CONFIG.FORMATS key, or null
     * @returns {string}
     */
    formatNoEmptySlots: function(opts) {
      if (!opts.hidden) return '';
      const one = opts.hidden === 1;
      const count = 'No empty title slots. ' + opts.hidden + ' of your titles ' + (one ? 'is' : 'are') + ' hidden ';
      if (!opts.other) {
        return count + 'to make room for the QR code or logo. Remove a title first, or turn off the QR / branding toggles to see '
          + (one ? 'it' : 'them') + '.';
      }
      return count + 'in this format. Switch to ' + CONFIG.FORMATS[opts.other].label
        + (opts.seen ? '' : ' and turn off the QR / branding toggles') + ' to see '
        + (one ? 'it' : opts.seen && opts.seen < opts.hidden ? opts.seen + ' of them' : 'them') + ', or remove a title first.';
    },

    /**
     * Where a paste has more titles than `format` holds: the roomiest
     * format that holds more, "A tri-fold holds up to 20." '' when none does.
     * @param {string} format - a CONFIG.FORMATS key
     * @returns {string}
     */
    formatRoomierNote: function(format) {
      const self = this;
      const room = function(key) { return self.getMaxBooks(key, 0); };
      const best = Object.keys(CONFIG.FORMATS).reduce(function(a, b) { return room(b) > room(a) ? b : a; }, format);
      return best === format ? '' : 'A ' + CONFIG.FORMATS[best].label.toLowerCase() + ' holds up to ' + room(best) + '.';
    },

    /**
     * The tri-fold logo a loaded state gives the list. Normally the one
     * it carries: null there means the user deleted it. A state from
     * before the tri-fold has no `brandingTrifold` key at all; if its
     * bifold logo is this library's own, the list was using the library's
     * logos, so it gets the library's tri-fold one too.
     * @param {?Object} images - the state's `images`
     * @param {?string} libraryBifold - the library's logo path, '' or null for none
     * @param {?string} libraryTrifold - its tri-fold logo path
     * @returns {?string}
     */
    pickLoadedTrifoldLogo: function(images, libraryBifold, libraryTrifold) {
      const im = images || {};
      if (Object.prototype.hasOwnProperty.call(im, 'brandingTrifold')) return im.brandingTrifold || null;
      return this.isLibraryLogo(im.branding, libraryBifold) ? (libraryTrifold || null) : null;
    },

    /**
     * Whether a logo is the library's own default: the same path, with or
     * without a leading slash or a booklister.org origin.
     * @param {?string} src
     * @param {?string} path - the library's configured path
     * @returns {boolean}
     */
    isLibraryLogo: function(src, path) {
      if (typeof src !== 'string' || !src || !path) return false;
      const bare = function(p) {
        return String(p).replace(/^https?:\/\/([a-z0-9-]+\.)*booklister\.org(?=\/)/i, '').replace(/^\//, '');
      };
      return bare(src) === bare(path);
    },

    /**
     * The back panel's QR block and logo box for a format, in CSS px,
     * from CONFIG.FORMATS: the QR block spans the back's content width
     * (its panel width less padding both sides) at qr.blockHeightPx, with
     * the code qr.codePx square and qr.gapPx before it; the logo box is
     * logoBox. Bifold: 480 x 144 block, 144 code, 480 x 144 logo.
     * Tri-fold: 306 x 144 block, 120 code, 306 x 144 logo. An unknown
     * format reads as the default.
     * @param {string} format - a CONFIG.FORMATS key
     * @returns {{qrBlock: {widthPx: number, heightPx: number}, qrCodePx: number,
     *   qrGapPx: number, logoBox: {widthPx: number, heightPx: number}}}
     */
    getBackPanelLayout: function(format) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      const spec = formats[key];
      let back = null;
      spec.pages.forEach(function(pageSpec) {
        pageSpec.panels.forEach(function(p) { if (p.role === 'back') back = p; });
      });
      return {
        qrBlock: { widthPx: back.widthPx - 2 * spec.panelPaddingPx, heightPx: spec.qr.blockHeightPx },
        qrCodePx: spec.qr.codePx,
        qrGapPx: spec.qr.gapPx,
        qrPlaceholderFontPt: spec.qr.placeholderFontPt == null ? null : spec.qr.placeholderFontPt,
        logoBox: { widthPx: spec.logoBox.widthPx, heightPx: spec.logoBox.heightPx },
      };
    },

    /**
     * A format's title block, in CSS px, from CONFIG.FORMATS (SPEC.md
     * section 3): the cover box (coverBox), the block's minimum height
     * (the box's height, so a short entry is never shorter than its
     * cover), the gap between box and text (blockGapPx) and the text
     * column (textColumnPx, or null where the column takes whatever the
     * panel leaves after the box and the gap). Bifold: 110 x 132 box,
     * min-height 132, gap 10, 360 px column. Tri-fold: 95 x 114 box,
     * min-height 114, gap 10, column null. An unknown format reads as the
     * default.
     * @param {string} format - a CONFIG.FORMATS key
     * @returns {{coverBox: {widthPx: number, heightPx: number}, minHeightPx: number,
     *   gapPx: number, textColumnPx: (number|null)}}
     */
    getTitleBlockLayout: function(format) {
      const formats = CONFIG.FORMATS || {};
      const key = Object.prototype.hasOwnProperty.call(formats, format) ? format : CONFIG.DEFAULT_FORMAT;
      const spec = formats[key];
      return {
        coverBox: { widthPx: spec.coverBox.widthPx, heightPx: spec.coverBox.heightPx },
        minHeightPx: spec.coverBox.heightPx,
        gapPx: spec.blockGapPx,
        textColumnPx: spec.textColumnPx == null ? null : spec.textColumnPx,
      };
    },

    /**
     * Each format's "wrap descriptions under the cover box" setting
     * (SPEC.md section 3), as saved in ui.descriptionWrap: one boolean
     * per CONFIG.FORMATS key. A format missing from the value, or not a
     * boolean there (a file older than the setting holds none), takes
     * its wrapDescriptionDefault: tri-fold on, bifold off.
     * @param {*} value - ui.descriptionWrap as read from a state
     * @returns {Object<string, boolean>} a new object, every format keyed
     */
    readDescriptionWrap: function(value) {
      const formats = CONFIG.FORMATS || {};
      const src = (value && typeof value === 'object' && !Array.isArray(value)) ? value : {};
      const out = {};
      Object.keys(formats).forEach(function(key) {
        out[key] = typeof src[key] === 'boolean' ? src[key] : !!formats[key].wrapDescriptionDefault;
      });
      return out;
    },

    /**
     * Whether the page wraps descriptions: the shown format's setting,
     * and never where the tri-fold is unavailable, so booklister.org
     * renders every list as today while CONFIG.TRIFOLD_ENABLED is off (a
     * file with the bifold's wrap turned on keeps it as saved).
     * @param {Object<string, boolean>} wrap - readDescriptionWrap's result
     * @param {string} format - the format shown
     * @param {boolean} trifoldAvailable - BookUtils.isTrifoldAvailable(...)
     * @returns {boolean}
     */
    wrapsDescription: function(wrap, format, trifoldAvailable) {
      if (trifoldAvailable !== true) return false;
      return !!(wrap && wrap[format] === true);
    },

    /**
     * The two lengths of one drafted description, `{ long, short }`, as the
     * drafter answered or a saved title carries them, or null where there
     * is no pair: an older script, a long one short enough for both formats
     * (the script sends it twice), or anything malformed.
     * @param {*} value
     * @returns {{long: string, short: string}|null}
     */
    readDrafts: function(value) {
      const { long, short } = value || {};
      if (typeof long !== 'string' || typeof short !== 'string') return null;
      return short.trim() && short.length < long.length ? { long, short } : null;
    },

    /**
     * The description a title shows in a format. A drafted one, still
     * exactly as drafted, is swapped for the format's length
     * (CONFIG.FORMATS[format].draftLength); any other text is returned as
     * it is, so edited, pasted and older descriptions never change.
     * @param {Object} book
     * @param {string} format
     * @returns {string}
     */
    getDescriptionForFormat: function(book, format) {
      const { description, drafts } = book;
      if (!drafts || (description !== drafts.long && description !== drafts.short)) return description;
      return drafts[CONFIG.FORMATS[format].draftLength];
    },

    /**
     * A list as loaded from a state, sized to CONFIG.LIST_SLOTS: entries
     * past it are dropped and missing ones are blank slots
     * (createBlankBook unless `makeBlank` is given).
     * Files saved before the tri-fold hold 15 and are padded to 20;
     * nothing within LIST_SLOTS is ever cut.
     * @param {Array} books
     * @param {function(): Object} [makeBlank]
     * @returns {Array} a new array
     */
    padBooklist: function(books, makeBlank) {
      const blank = typeof makeBlank === 'function' ? makeBlank : this.createBlankBook.bind(this);
      const list = Array.isArray(books) ? books.slice(0, CONFIG.LIST_SLOTS) : [];
      while (list.length < CONFIG.LIST_SLOTS) list.push(blank());
      return list;
    },

    /**
     * Whether a list entry's key is a copy of a search result's work.
     * Keys stay unique across the whole 20-slot list, so a work added
     * while a hidden slot already holds it is saved as `<workKey>#<uuid>`
     * (DECISIONS.md A7). Search results know only the plain work key;
     * this matches both forms. Open Library keys never contain '#'.
     * @param {string} key - a book's key in the list
     * @param {string} workKey - the search result's key
     * @returns {boolean}
     */
    keyMatchesWork: function(key, workKey) {
      if (typeof key !== 'string' || typeof workKey !== 'string' || !workKey) return false;
      return key === workKey || key.startsWith(workKey + '#');
    },

    /**
     * The work key a list entry's key was made from: the part before the
     * first '#' (see keyMatchesWork), or the key itself.
     * @param {string} key
     * @returns {string} '' for a non-string
     */
    workKeyOf: function(key) {
      if (typeof key !== 'string') return '';
      const hash = key.indexOf('#');
      return hash === -1 ? key : key.slice(0, hash);
    },

    /**
     * The upload hint's size line, as the uploaders show it:
     * "(1500 × 450 px works, 3000 × 900 px ideal)".
     * @param {Array} hint - [[worksW, worksH], [idealW, idealH]], as in
     *   CONFIG.FORMATS[f].logoUploadHint
     * @returns {string} '' for a malformed hint
     */
    formatUploadHint: function(hint) {
      if (!Array.isArray(hint) || hint.length !== 2
        || !hint.every(function(p) { return Array.isArray(p) && p.length === 2; })) return '';
      return '(' + hint[0][0] + ' \u00D7 ' + hint[0][1] + ' px works, '
        + hint[1][0] + ' \u00D7 ' + hint[1][1] + ' px ideal)';
    },

    /**
     * Which logo the back panel shows in a format (SPEC.md section 6).
     * Each format has its own; a format other than the bifold with none
     * shows the bifold's, fitted, as a fallback (never blank while the
     * bifold has one).
     * @param {{bifold: ?string, trifold: ?string}} logos - each format's
     *   own logo (a data URL or path), null where it has none
     * @param {string} format - 'bifold' | 'trifold'
     * @returns {{src: ?string, fallback: boolean}}
     */
    pickBrandingLogo: function(logos, format) {
      const l = logos || {};
      const own = l[format] || null;
      if (own) return { src: own, fallback: false };
      if (format !== 'bifold' && l.bifold) return { src: l.bifold, fallback: true };
      return { src: null, fallback: false };
    },

    isDraftStateEffectivelyEmpty: function(state) {
      if (!state) return true;
      const books = Array.isArray(state.books) ? state.books : [];
      // A blank-flagged slot can still hold user-typed description or
      // author text — only the title field's input handler clears
      // isBlank, so typing into description/author keeps the flag true
      // even though real content is present. Treat such a slot as
      // non-empty so the draft-restored toast fires when the user has
      // typed anything into a blank entry.
      const PH = (CONFIG && CONFIG.PLACEHOLDERS) || {};
      const realText = function(val, placeholder) {
        const s = (val == null ? '' : String(val)).trim();
        return s !== '' && s !== placeholder;
      };
      const allBlank = books.length === 0 || books.every(function(b) {
        if (!b) return true;
        if (!b.isBlank) return false;
        if (realText(b.description, PH.description)) return false;
        if (realText(b.authorDisplay, PH.authorWithCall)) return false;
        return true;
      });
      const noExtras = !Array.isArray(state.extraCollageCovers) || state.extraCollageCovers.length === 0;
      const images = state.images || {};
      // On branded instances the library logo is auto-applied by
      // applyLibraryConfig on every load, so images.branding is set even
      // when the user uploaded nothing. serializeState flags that case
      // via images.brandingIsLibraryDefault — don't count the library's
      // own default branding as user content.
      // The tri-fold's own logo (images.brandingTrifold) is treated
      // exactly the same way, with its own library-default flag.
      const brandingIsContent = !!images.branding && !images.brandingIsLibraryDefault;
      const trifoldBrandingIsContent = !!images.brandingTrifold && !images.brandingTrifoldIsLibraryDefault;
      const noImages = !images.frontCover && !brandingIsContent && !trifoldBrandingIsContent && !images.customQr;
      const ui = state.ui || {};
      const coverLineTexts = Array.isArray(ui.coverLineTexts) ? ui.coverLineTexts : [];
      const noText = !(ui.qrCodeText || '').trim()
        && !(ui.qrCodeUrl || '').trim()
        && !(ui.coverTitle || '').trim()
        && !coverLineTexts.some(function(t) { return (t || '').trim(); });
      const listName = ((state.meta && state.meta.listName) || '').trim().toLowerCase();
      const noListName = !listName || listName === 'booklist';
      return allBlank && noExtras && noImages && noText && noListName;
    },

    /**
     * Plans the Tilted cover for a format that sizes it by cover count
     * (CONFIG.FORMATS[f].tiltedCoverShare; the bifold keeps the hand-tuned
     * patterns in app.js). One rule for any number of covers:
     *   - Size: at 100% Cover Size, one copy of every title with its gutters
     *     takes `share` of the page left beside the title bar.
     *   - Dealing: covers sit in tilted lines (columns when the offset is
     *     vertical, rows when it is horizontal), odd lines half a step
     *     along. Each line reads through the list in order, from whichever
     *     title lets the page show every title as whole as it can and keeps
     *     copies of a title apart. Where the lines sit is chosen the same way.
     * The search starts from an even stagger (each line starts the same
     * number of titles after the one before) and then tries every start for
     * one line at a time. Same input, same plan.
     * @param {Object} o
     * @param {number} o.width
     * @param {number} o.height
     * @param {number} o.zoneTop - top of the strip the title bar hides
     * @param {number} o.zoneBottom - its bottom; pass 0 and 0 for no title bar
     * @param {number} o.tiltDegree - negative leans the covers left
     * @param {string} o.offsetDirection - 'vertical' or 'horizontal'
     * @param {number} o.scale - the Cover Size setting, 0.5 to 1.1
     * @param {number} o.share - CONFIG.FORMATS[f].tiltedCoverShare
     * @param {number} o.gutter
     * @param {number[]} o.aspects - width / height of each cover, in list order
     * @returns {{size: number, cells: Array, work: number}} size: the covers' width in
     *   columns, height in rows. cells: { t (title index), cx, cy, w, h, vis },
     *   vis being the largest share of the cover left showing in one piece.
     *   work: what the search cost (see CONFIG.TILTED_SEARCH_LIMIT)
     */
    planTilted: function(o) {
      const W = o.width, H = o.height, g = o.gutter;
      const zoneTop = o.zoneTop, zoneBot = o.zoneBottom;
      const vertical = o.offsetDirection !== 'horizontal';
      const aspects = o.aspects.map(function(a) { return a > 0 && isFinite(a) ? a : 2 / 3; });
      const n = aspects.length;
      if (!n) return { size: 0, cells: [], work: 0 };
      let work = 0;
      const rad = o.tiltDegree * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      const scale = Math.max(0.5, Math.min(1.1, o.scale || 1));

      // Size, by halving. A title bar over most of the page still leaves
      // covers of a drawable size.
      const target = o.share * Math.max(W * (H - Math.max(0, zoneBot - zoneTop)), 0.15 * W * H);
      const lengthAt = function(a, size) { return vertical ? size / a : size * a; };
      let lo = 1, hi = H;
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        const area = aspects.reduce(function(sum, a) { return sum + (mid + g) * (lengthAt(a, mid) + g); }, 0);
        if (area < target) lo = mid; else hi = mid;
      }
      const size = lo * scale;
      const len = aspects.map(function(a) { return lengthAt(a, size); });
      const pitch = size + g;                                                          // line to line
      const step = len.reduce(function(sum, l) { return sum + l; }, 0) / n + g;        // along a line, on average

      // Unit vectors along and across a line, and how far the page reaches
      // from its centre in each. halfX / halfY: a tilted cover's extent.
      const ux = vertical ? -sin : cos, uy = vertical ? cos : sin;
      const vx = vertical ? cos : -sin, vy = vertical ? sin : cos;
      const reachAlong = (Math.abs(ux) * W + Math.abs(uy) * H) / 2;
      const reachAcross = (Math.abs(vx) * W + Math.abs(vy) * H) / 2;
      const halfX = len.map(function(l) { return (Math.abs(ux) * l + Math.abs(vx) * size) / 2; });
      const halfY = len.map(function(l) { return (Math.abs(uy) * l + Math.abs(vy) * size) / 2; });

      // Share of a cover inside the page between two heights.
      const shareWithin = function(cx, cy, l, hy, top, bottom) {
        if (bottom <= top || cy + hy <= top || cy - hy >= bottom) return 0;
        let pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function(c) {
          const a = c[0] * l / 2, b = c[1] * size / 2;
          return [cx + ux * a + vx * b, cy + uy * a + vy * b];
        });
        [[0, 0, 1], [0, W, -1], [1, top, 1], [1, bottom, -1]].forEach(function(edge) {
          const next = [];
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i], q = pts[(i + 1) % pts.length];
            const dp = (p[edge[0]] - edge[1]) * edge[2], dq = (q[edge[0]] - edge[1]) * edge[2];
            if (dp >= 0) next.push(p);
            if ((dp >= 0) !== (dq >= 0)) {
              const k = dp / (dp - dq);
              next.push([p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1])]);
            }
          }
          pts = next;
        });
        let twice = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length];
          twice += p[0] * q[1] - q[0] * p[1];
        }
        return Math.abs(twice) / 2 / (l * size);
      };

      // One line, for each title it could start from: its cells on the page
      // and how much of each title it shows at best.
      const lineAt = function(across, from) {
        let shows = false;
        const starts = aspects.map(function(_, first) {
          const cells = [], best = new Float64Array(n);
          const put = function(t, along) {
            work++;
            const cx = W / 2 + ux * along + vx * across, cy = H / 2 + uy * along + vy * across;
            const hx = halfX[t], hy = halfY[t];
            if (cx + hx <= 0 || cx - hx >= W || cy + hy <= 0 || cy - hy >= H) return;
            const whole = cx >= hx && cx + hx <= W
              && ((cy >= hy && cy + hy <= zoneTop) || (cy - hy >= zoneBot && cy + hy <= H));
            const vis = whole ? 1
              : Math.max(shareWithin(cx, cy, len[t], hy, 0, zoneTop), shareWithin(cx, cy, len[t], hy, Math.max(0, zoneBot), H));
            cells.push({ t: t, cx: cx, cy: cy, w: vertical ? size : len[t], h: vertical ? len[t] : size, vis: vis });
            if (vis > best[t]) best[t] = vis;
            if (vis > 0) shows = true;
          };
          let at = from;
          for (let t = first; at < reachAlong + size; t = (t + 1) % n) { put(t, at + len[t] / 2); at += len[t] + g; }
          at = from - g;
          for (let t = (first + n - 1) % n; at > -reachAlong - size; t = (t + n - 1) % n) { put(t, at - len[t] / 2); at -= len[t] + g; }
          return { cells: cells, seen: cells.filter(function(c) { return c.vis > 0.03; }), best: best };
        });
        return shows ? starts : null;
      };

      // Cost of the copies of a title two lines share: more the closer they
      // are under `apart`, and prohibitive for copies side by side.
      const apart = 1.9 * Math.sqrt(pitch * step);
      const crowding = function(a, b) {
        let cost = 0;
        a.seen.forEach(function(p) {
          b.seen.forEach(function(q) {
            if (p.t !== q.t) return;
            const dx = p.cx - q.cx, dy = p.cy - q.cy;
            const beside = Math.abs(dx * ux + dy * uy) < len[p.t] + 1.5 * g && Math.abs(dx * vx + dy * vy) < size + 1.5 * g;
            const short = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / apart);
            cost = Math.max(cost, 3 * short + (beside ? 10 : 0));
          });
        });
        return cost;
      };
      const linesNear = Math.ceil(apart / pitch);

      // Placements to try, in sixth steps across and along the lines. One
      // that shows every title whole with its copies apart ends the search
      // (small covers usually get it at once). So does spending the search's
      // limit, counted in covers placed and lines compared rather than in
      // time, so that the same list always gets the same cover. Only a title
      // bar over well past half the page gets there.
      const PHASES = 6, PERFECT = 4 * 0.97 + 1;
      let winner = null;
      for (let pa = 0; pa < PHASES; pa++) {
        for (let pl = 0; pl < PHASES; pl++) {
          if (winner && (winner.score > PERFECT - 0.01 || work >= CONFIG.TILTED_SEARCH_LIMIT)) break;
          const lines = [];
          const m = Math.ceil((reachAcross + size / 2) / pitch) + 1;
          for (let l = -m; l <= m; l++) {
            const across = (l + pa / PHASES) * pitch;
            if (Math.abs(across) > reachAcross + size / 2) continue;
            const line = lineAt(across, (pl / PHASES + (l % 2 ? 0.5 : 0) - 0.5) * step);
            if (line) lines.push(line);
          }
          // The least visible title counts most (past 97% it reads as
          // whole), then how whole the titles are on average.
          const mostShown = function(pick, except) {      // of each title, leaving out line `except`
            const most = new Float64Array(n);
            work += lines.length;
            for (let i = 0; i < lines.length; i++) {
              if (i === except) continue;
              const best = lines[i][pick[i]].best;
              for (let t = 0; t < n; t++) if (best[t] > most[t]) most[t] = best[t];
            }
            return most;
          };
          const showing = function(most, best) {
            let worst = 1, sum = 0;
            for (let t = 0; t < n; t++) {
              const v = best && best[t] > most[t] ? best[t] : most[t];
              if (v < worst) worst = v;
              sum += v;
            }
            return Math.min(worst, 0.97) * 4 + sum / n;
          };
          const known = new Float64Array(lines.length * linesNear * n * n).fill(-1);
          const crowded = function(pick) {
            let cost = 0;
            for (let i = 0; i < lines.length; i++) {
              for (let j = i + 1; j < lines.length && j <= i + linesNear; j++) {
                const at = ((i * linesNear + j - i - 1) * n + pick[i]) * n + pick[j];
                if (known[at] < 0) { known[at] = crowding(lines[i][pick[i]], lines[j][pick[j]]); }
                cost += known[at];
              }
            }
            return cost;
          };
          const staggers = [];
          for (let by = 1; by < Math.max(2, n); by++) {
            for (let first = 0; first < n; first++) {
              const pick = lines.map(function(_, i) { return (first + i * by) % n; });
              staggers.push({ pick: pick, showing: showing(mostShown(pick)) });
            }
          }
          staggers.sort(function(a, b) { return b.showing - a.showing; });
          let pick = null, score = -Infinity;
          staggers.slice(0, 24).forEach(function(s) {
            const v = s.showing - crowded(s.pick);
            if (v > score) { score = v; pick = s.pick; }
          });
          for (let pass = 0, better = true; better && pass < 6; pass++) {
            better = false;
            for (let i = 0; i < lines.length; i++) {
              let keep = pick[i];
              const others = mostShown(pick, i);
              for (let t = 0; t < n; t++) {
                pick[i] = t;
                const shows = showing(others, lines[i][t].best);
                if (shows <= score + 1e-9) continue;      // crowding only takes away
                const v = shows - crowded(pick);
                if (v > score + 1e-9) { score = v; keep = t; better = true; }
              }
              pick[i] = keep;
            }
          }
          if (!winner || score > winner.score + 1e-9) winner = { score: score, lines: lines, pick: pick };
        }
      }
      const cells = winner.lines.reduce(function(all, line, i) { return all.concat(line[winner.pick[i]].cells); }, []);
      return { size: size, cells: cells, work: work };
    },

    // -----------------------------------------------------------------------
    // Collage geometry: Honeycomb and Jigsaw layouts.
    //
    // Everything below is pure layout math in canvas pixels, with no DOM or
    // canvas access, so app.js's draw functions stay thin and these rules
    // stay testable. Two rules govern both layouts' repeats:
    //   1. Every title appears whole at least once before any repeat is dealt.
    //   2. Repeats follow Staggered's rhythm (each row reads through the list
    //      in order, starting further along than the row above) and step past
    //      any title that would sit next to itself.
    // -----------------------------------------------------------------------

    /**
     * Deterministic pseudo-random generator (mulberry32). The same seed
     * always yields the same sequence, so a saved Jigsaw keeps its cut.
     * @param {number} seed
     * @returns {function(): number} values in [0, 1)
     */
    seededRandom: function(seed) {
      let a = seed >>> 0;
      return function() {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },

    /**
     * Rhythm repeat choice: take the title the pattern calls for; if a copy
     * of it already sits within `near`, step along the list in `dir` until
     * one doesn't (then relax to 60% of `near`, then give in).
     * @param {Array<{cx:number, cy:number, t:number}>} placed
     * @returns {number} title index
     */
    pickRhythmTitle: function(placed, count, cx, cy, preferred, dir, near) {
      const mod = function(v) { return ((v % count) + count) % count; };
      const nearest = function(t) {
        let d = Infinity;
        for (let i = 0; i < placed.length; i++) {
          if (placed[i].t === t) d = Math.min(d, Math.hypot(placed[i].cx - cx, placed[i].cy - cy));
        }
        return d;
      };
      const reaches = [near, near * 0.6];
      for (let r = 0; r < reaches.length; r++) {
        for (let d = 0; d < count; d++) {
          const t = mod(preferred + d * dir);
          if (nearest(t) >= reaches[r]) return t;
        }
      }
      return mod(preferred);
    },

    /**
     * Plans a honeycomb of pointy-top hexagons over a width x height canvas:
     * the largest cells at which `count` cells sit wholly on the canvas and
     * clear of the title bar's zone. A region tall enough to hold a cell must
     * get at least one whole cell (or the comb reads lopsided); up to 15%
     * smaller cells are accepted to achieve that, unless it would leave a
     * comb full of spares. o.scale (0.5 to 1.1, the Cover Size setting) then
     * resizes those cells and re-lays the comb. Below 1 that means more,
     * smaller hexagons and the smaller comb keeps both guarantees. Above 1
     * there are fewer whole cells than titles, so every cell carries `vis`
     * (the share of it left showing) and the titles without a whole cell
     * take the most visible cut ones (see assignHoneycombTitles).
     * @param {Object} o - { width, height, count, zoneTop, zoneBottom, gutter, scale, phases }
     *   Pass zoneTop = zoneBottom = -1 when there is no title bar. phases
     *   (default 4) is how many heights the comb is tried at above 100%:
     *   more of them leave the worst-cut title showing more.
     * @returns {{r:number, dx:number, dy:number, cells:Array}|null}
     *   cells: { cx, cy, j (row), k (column), full, vis (scale > 1 only) }
     */
    planHoneycomb: function(o) {
      const W = o.width, H = o.height, n = o.count;
      const zoneTop = o.zoneTop, zoneBot = o.zoneBottom;
      const hasBar = zoneBot > zoneTop;
      const pad = o.gutter * 0.5;
      const SQ3 = Math.sqrt(3);
      const cellsFor = function(r, phaseX, phaseY) {
        const dx = SQ3 * r, dy = 1.5 * r, hw = dx / 2, hh = r;
        const cells = [];
        const j0 = Math.floor((-hh - phaseY) / dy) - 1, j1 = Math.ceil((H + hh - phaseY) / dy) + 1;
        const k0 = Math.floor(-W / 2 / dx) - 2, k1 = Math.ceil(W / 2 / dx) + 2;
        for (let j = j0; j <= j1; j++) {
          const cy = phaseY + j * dy;
          const off = (((j % 2) + 2) % 2 ? 0.5 : 0) + phaseX;
          for (let k = k0; k <= k1; k++) {
            const cx = W / 2 + (k + off) * dx;
            if (cx < -hw || cx > W + hw || cy < -hh || cy > H + hh) continue;
            const clear = cy + hh <= zoneTop || cy - hh >= zoneBot;
            // Every cell is kept, even one mostly under the bar: the white
            // strip covers what it hides, and leaving cells out used to
            // leave their points missing just past the strip.
            const full = clear && cx - hw >= pad && cx + hw <= W - pad && cy - hh >= pad && cy + hh <= H - pad;
            cells.push({ cx: cx, cy: cy, j: j, k: k, full: full });
          }
        }
        return { r: r, dx: dx, dy: dy, cells: cells };
      };
      const balanced = function(plan, full) {
        if (!hasBar) return true;
        const above = full.filter(function(c) { return c.cy < zoneTop; }).length;
        const below = full.length - above;
        const r = plan.r;
        return !((zoneTop > 2.3 * r && above === 0) || (H - zoneBot > 2.3 * r && below === 0));
      };
      let first = null, base = null;
      const step = W / 1500;
      for (let r = W * 0.35; r >= W * 0.027; r -= step) {
        if (first && r < first.r * 0.85) break;
        let best = null;
        [0, 0.5].forEach(function(px) {
          [0, 0.25, 0.5, 0.75].forEach(function(f) {
            const plan = cellsFor(r, px, f * 3 * r);
            const full = plan.cells.filter(function(c) { return c.full; });
            if (full.length < n) return;
            plan.fullCount = full.length;
            if (!first) first = plan;
            if (!balanced(plan, full)) return;
            if (!best || plan.fullCount < best.fullCount) best = plan;
          });
        });
        if (best) { base = best.fullCount - n > Math.max(3, n * 0.2) && first ? first : best; break; }
      }
      if (!base) base = first;
      const scale = Math.max(0.5, Math.min(1.1, o.scale || 1));
      if (!base || scale === 1) return base;
      const r2 = base.r * scale;
      let pick = null;
      if (scale > 1) {
        // Larger than the size at which every title fits whole, so some
        // titles take a cell cut by an edge or the bar. Each cell carries
        // the share of it left showing (vis), and the phase whose n-th
        // most visible cell shows the most wins: the worst-shown title
        // is shown as fully as this size allows.
        const hw2 = SQ3 * r2 / 2, G = 12;
        const visible = function(c) {
          let inside = 0, shown = 0;
          for (let a = 0; a <= G; a++) {
            for (let b = 0; b <= G; b++) {
              const x = -hw2 + 2 * hw2 * a / G, y = -r2 + 2 * r2 * b / G;
              if (Math.abs(y) > r2 - Math.abs(x) / SQ3) continue;
              inside++;
              const px = c.cx + x, py = c.cy + y;
              if (px >= 0 && px <= W && py >= 0 && py <= H && !(hasBar && py > zoneTop && py < zoneBot)) shown++;
            }
          }
          return inside ? shown / inside : 0;
        };
        const phases = o.phases || 4;
        [0, 0.5].forEach(function(px) {
          Array.from({ length: phases }, function(_, i) { return i / phases; }).forEach(function(f) {
            const plan = cellsFor(r2, px, f * 3 * r2);
            plan.cells.forEach(function(c) { c.vis = c.full ? 1 : visible(c); });
            const lead = plan.cells.map(function(c) { return c.vis; }).sort(function(a, b) { return b - a; });
            plan.worst = lead.length >= n ? lead[n - 1] : 0;
            plan.fullCount = plan.cells.filter(function(c) { return c.full; }).length;
            if (!pick || plan.worst > pick.worst + 1e-9 || (Math.abs(plan.worst - pick.worst) <= 1e-9 && plan.fullCount > pick.fullCount)) pick = plan;
          });
        });
        return pick || base;
      }
      // Smaller cells at the same phases; a balanced comb is preferred, as
      // above. Shrinking only adds whole cells, so every title still fits.
      [0, 0.5].forEach(function(px) {
        [0, 0.25, 0.5, 0.75].forEach(function(f) {
          const plan = cellsFor(r2, px, f * 3 * r2);
          const full = plan.cells.filter(function(c) { return c.full; });
          if (full.length < n) return;
          plan.fullCount = full.length;
          plan.balanced = balanced(plan, full);
          if (!pick || (plan.balanced && !pick.balanced)) pick = plan;
        });
      });
      return pick || base;
    },

    /**
     * Deals titles into a planned honeycomb. Every title gets one whole cell,
     * in list order across the page (spare whole cells are the outermost).
     * Above 100% Cover Size there are too few, and the most visible cut
     * cells stand in for the missing whole ones.
     * Every other cell repeats titles in Staggered's rhythm: each row of the
     * comb reads through the list in order, starting further along than the
     * row above, stepping past any title within ~two cells of itself.
     * @param {Array} cells - from planHoneycomb
     * @param {number} count - number of titles
     * @param {number} dx - horizontal cell pitch (planHoneycomb's dx)
     * @returns {{titles:number[], whole:boolean[], lead:boolean[]}} parallel
     *   to cells; lead marks each title's first placement, whole the leads
     *   that are whole cells (all of them unless Cover Size is above 100%)
     */
    assignHoneycombTitles: function(cells, count, dx) {
      const titles = new Array(cells.length).fill(-1);
      const whole = new Array(cells.length).fill(false);
      const idx = cells.map(function(_, i) { return i; });
      let fullIdx = idx.filter(function(i) { return cells[i].full; });
      if (fullIdx.length < count) {
        // Cover Size above 100%: too few whole cells, so the most visible
        // cut cells (planHoneycomb's vis) take the remaining titles.
        const cut = idx.filter(function(i) { return !cells[i].full && cells[i].vis > 0; })
          .sort(function(a, b) { return cells[b].vis - cells[a].vis; });
        fullIdx = fullIdx.concat(cut.slice(0, count - fullIdx.length));
      }
      fullIdx.sort(function(a, b) { return cells[a].cy - cells[b].cy || cells[a].cx - cells[b].cx; });
      const W2 = cells.length ? (Math.min.apply(null, cells.map(function(c) { return c.cx; })) + Math.max.apply(null, cells.map(function(c) { return c.cx; }))) / 2 : 0;
      const H2 = cells.length ? (Math.min.apply(null, cells.map(function(c) { return c.cy; })) + Math.max.apply(null, cells.map(function(c) { return c.cy; }))) / 2 : 0;
      const spare = new Set(fullIdx.slice().sort(function(a, b) {
        return Math.abs(cells[b].cx - W2) - Math.abs(cells[a].cx - W2) || Math.abs(cells[b].cy - H2) - Math.abs(cells[a].cy - H2);
      }).slice(0, Math.max(0, fullIdx.length - count)));
      let t = 0;
      const lead = new Array(cells.length).fill(false);
      fullIdx.forEach(function(i) { if (!spare.has(i) && t < count) { titles[i] = t++; lead[i] = true; whole[i] = cells[i].full; } });

      // Row anchors: title = anchor + column, so a row reads the list in order.
      const rows = new Map();
      idx.forEach(function(i) { const j = cells[i].j; if (!rows.has(j)) rows.set(j, []); rows.get(j).push(i); });
      const js = Array.from(rows.keys()).sort(function(a, b) { return a - b; });
      const anchor = new Map(), perRow = [];
      js.forEach(function(j) {
        const w = rows.get(j).filter(function(i) { return lead[i]; }).sort(function(a, b) { return cells[a].k - cells[b].k; });
        if (w.length) { anchor.set(j, titles[w[0]] - cells[w[0]].k); perRow.push(w.length); }
      });
      const stepRows = perRow.length ? Math.max(2, Math.round(perRow.reduce(function(a, v) { return a + v; }, 0) / perRow.length)) : 3;
      const firstIdx = js.findIndex(function(j) { return anchor.has(j); });
      if (firstIdx < 0) return { titles: titles, whole: whole, lead: lead };
      for (let i = firstIdx + 1; i < js.length; i++) if (!anchor.has(js[i])) anchor.set(js[i], anchor.get(js[i - 1]) + stepRows);
      for (let i = firstIdx - 1; i >= 0; i--) if (!anchor.has(js[i])) anchor.set(js[i], anchor.get(js[i + 1]) - stepRows);

      const placed = [];
      idx.forEach(function(i) { if (lead[i]) placed.push({ cx: cells[i].cx, cy: cells[i].cy, t: titles[i] }); });
      const self = this;
      js.forEach(function(j) {
        rows.get(j).slice().sort(function(a, b) { return cells[a].k - cells[b].k; }).forEach(function(i) {
          if (lead[i]) return;
          const c = cells[i];
          const pick = self.pickRhythmTitle(placed, count, c.cx, c.cy, anchor.get(j) + c.k, 1, dx * 1.9);
          titles[i] = pick;
          placed.push({ cx: c.cx, cy: c.cy, t: pick });
        });
      });
      return { titles: titles, whole: whole, lead: lead };
    },

    /**
     * Plans Jigsaw rows. Rows fill the height exactly and bleed off both
     * sides; the plan is the fewest rows (largest pieces) at which every
     * title gets one whole piece clear of the side edges. Covers within 5%
     * of their mean aspect share one piece width in a true grid; anything
     * else is cut free-form, each piece at its own cover's aspect.
     * @param {number[]} aspects - width / height per title, in list order
     * @param {number} width - canvas width
     * @param {number} availHeight - height left for rows after the title bar
     * @param {{maxRows?: number, apart?: boolean}} [opts] - maxRows (default
     *   7): the most rows to try. A narrow page needs more of them for
     *   square or wide covers; when no plan within the limit gives every
     *   title a whole piece, some run off the page. apart: keep repeats
     *   from touching whatever the covers' shape (by default a list of
     *   covers wider than about 3:4 can put two copies corner to corner).
     * @returns {{uniform:boolean, rows:number, pieceHeight:number,
     *   pieceWidth?:number, slots?:number, counts:number[], apart?:boolean}}
     */
    planJigsaw: function(aspects, width, availHeight, opts) {
      const maxRows = (opts && opts.maxRows) || 7;
      const apart = !!(opts && opts.apart);
      const n = aspects.length;
      const mean = aspects.reduce(function(s, v) { return s + v; }, 0) / n;
      const uniform = aspects.every(function(a) { return Math.abs(a - mean) / mean <= 0.05; });
      const balanced = function(R) {
        return Array.from({ length: R }, function(_, r) { return Math.floor(n / R) + (r < n % R ? 1 : 0); });
      };
      // Contiguous splits of the list into R rows, each 1-7 titles.
      const splits = function(R) {
        const out = [], cur = [];
        (function rec(rem, left) {
          if (left === 0) { if (rem === 0) out.push(cur.slice()); return; }
          for (let v = 1; v <= 7 && v <= rem; v++) {
            const rest = rem - v;
            if (rest < left - 1 || rest > 7 * (left - 1)) continue;
            cur.push(v); rec(rest, left - 1); cur.pop();
          }
        })(n, R);
        return out;
      };
      let last = null;
      for (let R = 2; R <= maxRows; R++) {
        const ch = availHeight / R;
        if (uniform) {
          const cw = ch * mean;
          // Whole slots per row, leaving a real (>= 35%) cut-off piece at each side.
          const m = Math.max(1, Math.floor((width - 0.7 * cw) / cw));
          last = { uniform: true, rows: R, pieceHeight: ch, pieceWidth: cw, slots: m, counts: balanced(R), apart: apart };
          if (R * m >= n) return last;
        } else {
          const limit = width - 0.7 * ch * mean;
          let best = null;
          splits(R).forEach(function(c) {
            let i = 0, worst = 0;
            c.forEach(function(k) {
              let s = 0;
              for (let j = 0; j < k; j++) s += aspects[i + j];
              i += k;
              worst = Math.max(worst, s * ch);
            });
            if (worst <= limit && (!best || worst < best.worst)) best = { counts: c, worst: worst };
          });
          last = { uniform: false, rows: R, pieceHeight: ch, counts: best ? best.counts : balanced(R), apart: apart };
          if (best) return last;
        }
      }
      return last;
    },

    /**
     * Lays out Jigsaw pieces row by row. Every title's whole piece is placed
     * first (centered in its row, list order); repeats then continue each
     * row's run of the list outward, backward past the left end and forward
     * past the right, until the row runs off both edges, stepping past any
     * title that would touch itself.
     * @param {Object} plan - from planJigsaw
     * @param {number[]} aspects
     * @param {number} width - canvas width
     * @param {number[]} rowTops - top y of each row (bar already accounted for)
     * @returns {Array<Array<{x:number, w:number, t:number, whole:boolean}>>}
     *   pieces per row, sorted left to right. Every row is empty when the
     *   title bar leaves the rows next to no height (a header as tall as the
     *   page or taller).
     */
    layoutJigsaw: function(plan, aspects, width, rowTops) {
      const n = aspects.length, ch = plan.pieceHeight;
      const near = 1.25 * ch;
      const rows = [], placed = [], built = [];
      const self = this;
      // Rows this low need thousands of pieces to cross the page, and at no
      // height or less they never do. (A uniform plan of negative height
      // has a fixed number of slots, so it ends by itself.)
      if (ch <= 2 && (!plan.uniform || ch >= 0)) return Array.from({ length: plan.rows }, function() { return []; });
      const add = function(r, t, x, w, whole) {
        const p = { x: x, w: w, t: t, whole: whole };
        rows[r].push(p);
        placed.push({ cx: x + w / 2, cy: rowTops[r] + ch / 2, t: t, r: r, x0: x, x1: x + w });
        return p;
      };
      // The repeat for a spot in row r. boxOf(t) is title t's [left, right]
      // there. pickRhythmTitle goes by the distance between centers alone;
      // with plan.apart a title is also passed over where its piece would
      // touch another copy, sideways, across a seam or at a corner.
      const pickRepeat = function(r, cx, cy, preferred, dir, boxOf) {
        if (!plan.apart) return self.pickRhythmTitle(placed, n, cx, cy, preferred, dir, near);
        const clear = Array.from({ length: n }, function(_, t) {
          const box = boxOf(t);
          return !placed.some(function(p) {
            return p.t === t && Math.abs(p.r - r) <= 1 && p.x0 <= box[1] + 1 && p.x1 >= box[0] - 1;
          });
        });
        const seq = Array.from({ length: n }, function(_, d) { return (((preferred + d * dir) % n) + n) % n; });
        const far = function(t) {
          return placed.every(function(p) { return p.t !== t || Math.hypot(p.cx - cx, p.cy - cy) >= near; });
        };
        const pick = [seq.find(function(t) { return clear[t] && far(t); }), seq.find(function(t) { return clear[t]; }), seq[0]];
        return pick.find(function(t) { return t !== undefined; });
      };
      let next = 0;
      for (let r = 0; r < plan.rows; r++) {
        rows.push([]);
        const titles = Array.from({ length: plan.counts[r] }, function(_, k) { return next + k; });
        next += plan.counts[r];
        if (plan.uniform) {
          const cw = plan.pieceWidth, m = plan.slots;
          const left = (width - m * cw) / 2 - cw;        // slot -1 is the cut-off piece at the left edge
          const start = Math.floor((m - titles.length) / 2);
          titles.forEach(function(t, j) { add(r, t, left + (start + j + 1) * cw, cw, true); });
          built.push({ titles: titles, left: left, start: start });
        } else {
          const widths = titles.map(function(t) { return aspects[t] * ch; });
          let x = (width - widths.reduce(function(s, v) { return s + v; }, 0)) / 2;
          const x0 = x;
          titles.forEach(function(t, j) { add(r, t, x, widths[j], true); x += widths[j]; });
          built.push({ titles: titles, x0: x0, x1: x });
        }
      }
      built.forEach(function(b, r) {
        const cy = rowTops[r] + ch / 2;
        if (plan.uniform) {
          const cw = plan.pieceWidth, m = plan.slots;
          const slots = [];
          for (let k = -1; k <= m; k++) if (k < b.start || k >= b.start + b.titles.length) slots.push(k);
          slots.sort(function(a, c) { return Math.abs(a - (m - 1) / 2) - Math.abs(c - (m - 1) / 2); })
            .forEach(function(k) {
              const x = b.left + (k + 1) * cw;
              const t = pickRepeat(r, x + cw / 2, cy, b.titles[0] + (k - b.start), k < b.start ? -1 : 1, function() { return [x, x + cw]; });
              add(r, t, x, cw, false);
            });
        } else {
          let xl = b.x0, xr = b.x1, side = 0;
          let prevL = b.titles[0], nextR = b.titles[b.titles.length - 1];
          while (xl > 0 || xr < width) {                  // grow outward, alternating sides
            if ((side++ % 2 === 0 && xl > 0) || xr >= width) {
              const edge = xl;
              const t = pickRepeat(r, xl - ch * 0.35, cy, prevL - 1, -1, function(v) { return [edge - aspects[v] * ch, edge]; });
              const w = aspects[t] * ch;
              xl -= w; add(r, t, xl, w, false); prevL = t;
            } else {
              const edge = xr;
              const t = pickRepeat(r, xr + ch * 0.35, cy, nextR + 1, 1, function(v) { return [edge, edge + aspects[v] * ch]; });
              const w = aspects[t] * ch;
              add(r, t, xr, w, false); xr += w; nextR = t;
            }
          }
        }
        rows[r].sort(function(a, c) { return a.x - c.x; });
      });
      return rows;
    },

    /**
     * Cuts the seams of a Jigsaw. Each shared edge is defined once, and both
     * pieces reference the same boundary object, so the two sides of a seam
     * always meet. Side tabs point left or right at random (seeded); tabs
     * between cover rows point up, so every blank lands at the bottom of a
     * cover and none bites a title. The title bar grows tabs out of both its
     * edges and none cut into it, so its text needs no extra room; the ones
     * below it land on the top of the covers there, by the owner's choice.
     * Tabs vary in position, size, head, neck and lean.
     * @param {Array<{y:number, h:number, bar?:boolean, pieces:Array<{x:number, w:number}>}>} strips
     *   top to bottom; each piece gains top/bottom/left/right boundary refs
     * @param {function(): number} rand - e.g. BookUtils.seededRandom(seed)
     * @param {number} u - tab scale in pixels
     */
    cutJigsawSeams: function(strips, rand, u) {
      const knob = function(r) {
        return { size: 0.85 + r() * 0.3, head: 0.85 + r() * 0.35, neck: 0.8 + r() * 0.3, lean: (r() - 0.5) * 0.35 };
      };
      strips.forEach(function(s) {
        s.pieces.forEach(function(p, j) {
          const q = s.pieces[j + 1];
          if (!q) return;
          const slack = Math.max(0, s.h / 2 - 0.3 * u);
          const k = knob(rand);
          k.y = s.y + s.h / 2 + (rand() - 0.5) * 2 * Math.min(slack, 0.14 * s.h);
          k.dir = rand() < 0.5 ? 'right' : 'left';
          const V = { kind: 'v', x: q.x, y0: s.y, y1: s.y + s.h, knob: k };
          p.right = V; q.left = V;
        });
      });
      for (let i = 0; i < strips.length - 1; i++) {
        const A = strips[i], B = strips[i + 1];
        const cuts = Array.from(new Set(A.pieces.concat(B.pieces).reduce(function(acc, p) {
          acc.push(Math.round(p.x * 100) / 100, Math.round((p.x + p.w) * 100) / 100);
          return acc;
        }, []))).sort(function(a, b) { return a - b; });
        const dir = A.bar ? 'down' : 'up';               // out of the bar on both edges; otherwise up
        const knobs = [];
        for (let c = 0; c < cuts.length - 1; c++) {
          const c0 = cuts[c], c1 = cuts[c + 1], len = c1 - c0;
          if (len < 0.6 * u) continue;
          const slack = Math.max(0, len / 2 - 0.3 * u);
          const k = knob(rand);
          k.x = (c0 + c1) / 2 + (rand() - 0.5) * 2 * Math.min(slack, 0.14 * len);
          k.dir = dir;
          knobs.push(k);
        }
        const Hb = { kind: 'h', y: B.y, knobs: knobs };
        A.pieces.forEach(function(p) { p.bottom = Hb; });
        B.pieces.forEach(function(p) { p.top = Hb; });
      }
    },

    // -----------------------------------------------------------------------
    // Collage geometry: Masonry and Staggered on a narrow cover (the
    // tri-fold; CONFIG.FORMATS[f].masonry / .staggered).
    //
    // Both are the same problem turned a quarter: strips (Masonry's columns,
    // Staggered's rows) that each hold a run of whole titles and run off
    // both ends with repeats. The plan is the fewest strips, so the largest
    // covers, at which every title is whole once.
    // -----------------------------------------------------------------------

    /**
     * Where each strip's run of whole covers starts: neighbouring strips'
     * gaps apart, no thin slivers or white gaps at the ends.
     * @param {Array<{length:number, sizes:number[]}>} strips - in order, each beside the next
     * @param {number} gutter
     * @param {number} typical - the usual cover's size along the strip
     * @returns {{starts:number[], cost:number}} cost: per strip, 0 is ideal;
     *   the most a plan may cost is CONFIG.FORMATS[f].masonry / .staggered maxCost
     */
    spreadStrips: function(strips, gutter, typical) {
      const pitch = typical + gutter, STEPS = 24;
      const endCost = function(left) {
        const rest = left % pitch;
        if (left < 1 || rest < 1) return 0;
        if (rest <= gutter) return 0.3 + 0.5 * rest / gutter;       // blank page at the end
        const shown = (rest - gutter) / typical;
        return shown < 0.3 ? 0.3 + (0.3 - shown) * 3 : 0;           // a sliver of a cover
      };
      const options = strips.map(function(s) {
        const run = s.sizes.reduce(function(a, v) { return a + v + gutter; }, 0) - (s.sizes.length ? gutter : 0);
        const slack = Math.max(0, s.length - run);
        return Array.from({ length: STEPS + 1 }, function(_, k) {
          const start = slack * k / STEPS;
          const gaps = [start - gutter / 2];
          s.sizes.forEach(function(v) { gaps.push(gaps[gaps.length - 1] + v + gutter); });
          while (gaps[0] > gutter) gaps.unshift(gaps[0] - pitch);
          while (gaps[gaps.length - 1] < s.length - gutter) gaps.push(gaps[gaps.length - 1] + pitch);
          return {
            start: start,
            gaps: gaps.filter(function(v) { return v > gutter && v < s.length - gutter; }),
            cost: endCost(start) + endCost(slack - start) + 0.1 * Math.abs(k / STEPS - 0.5),
          };
        });
      });
      // 0 when every gap falls mid-cover in the strip beside it, 1.5 when they line up.
      const linedUp = function(a, b) {
        if (!a.gaps.length || !b.gaps.length) return 0;
        const sum = b.gaps.reduce(function(total, v) {
          const d = Math.min.apply(null, a.gaps.map(function(w) { return Math.abs(w - v); })) / pitch;
          return total + Math.pow(1 - 2 * Math.min(0.5, d), 2);
        }, 0);
        return 1.5 * sum / b.gaps.length;
      };
      let best = [{ cost: 0, starts: [], last: { gaps: [] } }];
      options.forEach(function(choices) {
        best = choices.map(function(c) {
          let pick = null;
          best.forEach(function(p) {
            const cost = p.cost + c.cost + linedUp(p.last, c);
            if (!pick || cost < pick.cost - 1e-9) pick = { cost: cost, starts: p.starts.concat(c.start), last: c };
          });
          return pick;
        });
      });
      const done = best.reduce(function(a, b) { return b.cost < a.cost - 1e-9 ? b : a; });
      return { starts: done.starts, cost: done.cost / strips.length };
    },

    /**
     * Covers for strips whose runs are placed: the whole titles, then
     * repeats outward past both ends, reading on through the list in steps
     * of `step`. A repeat never touches its own title, corners included,
     * and is passed over when it would leave a sliver at the end.
     * @param {Array} strips - { along: 'x'|'y', from, length, at, across, titles }:
     *   from / length along the strip, at / across its place and thickness
     * @param {number[]} starts - from spreadStrips
     * @param {number[]} sizes - each title's size along a strip
     * @returns {Array<{x,y,w,h,t,whole,strip}>} covers may run past their
     *   strip's ends; whole marks each title's one lead placement
     */
    fillStrips: function(strips, starts, sizes, gutter, step) {
      const n = sizes.length, covers = [];
      const typical = sizes.reduce(function(a, v) { return a + v; }, 0) / n;
      const cover = function(i, start, t, whole) {
        const s = strips[i];
        return s.along === 'x'
          ? { x: s.from + start, y: s.at, w: sizes[t], h: s.across, t: t, whole: whole, strip: i }
          : { x: s.at, y: s.from + start, w: s.across, h: sizes[t], t: t, whole: whole, strip: i };
      };
      // The part of a cover its strip shows.
      const shown = function(c) {
        const s = strips[c.strip];
        const x = s.along === 'x', p = x ? c.x : c.y, size = x ? c.w : c.h;
        const a = Math.max(p, s.from), b = Math.min(p + size, s.from + s.length);
        return x ? { x0: a, x1: b, y0: c.y, y1: c.y + c.h } : { x0: c.x, x1: c.x + c.w, y0: a, y1: b };
      };
      const repeat = function(i, dir, edge, preferred) {
        let best = null;
        for (let d = 0; d < n; d++) {
          const t = (((preferred + d * dir) % n) + n) % n;
          const c = cover(i, dir > 0 ? edge : edge - sizes[t], t, false), box = shown(c);
          let penalty = d * 0.5;
          covers.forEach(function(o) {
            if (o.t !== t) return;
            const b = shown(o);
            const dx = Math.max(b.x0 - box.x1, box.x0 - b.x1), dy = Math.max(b.y0 - box.y1, box.y0 - b.y1);
            if (dx < gutter * 1.2 && dy < gutter * 1.2) penalty += 1000;
            else if (Math.hypot(b.x0 + b.x1 - box.x0 - box.x1, b.y0 + b.y1 - box.y0 - box.y1) / 2 < 1.7 * (typical + gutter)) penalty += 5;
          });
          const left = dir > 0 ? strips[i].length - edge - sizes[t] : edge - sizes[t];
          if (left > 0.5 && left < gutter + 0.2 * typical) penalty += 10;
          if (left + sizes[t] < 0.2 * sizes[t]) penalty += 10;
          if (!best || penalty < best.penalty) best = { penalty: penalty, cover: c };
        }
        return best.cover;
      };
      strips.forEach(function(s, i) {
        let at = starts[i];
        s.titles.forEach(function(t) { covers.push(cover(i, at, t, true)); at += sizes[t] + gutter; });
      });
      strips.forEach(function(s, i) {
        const titles = s.titles.length ? s.titles : [i];
        let low = starts[i] - gutter, first = titles[0];
        while (low > 0.5) {
          const c = repeat(i, -1, low, first - step);
          covers.push(c); first = c.t; low -= sizes[c.t] + gutter;
        }
        let high = starts[i], last = titles[titles.length - 1];
        s.titles.forEach(function(t) { high += sizes[t] + gutter; });
        while (high < s.length - 0.5) {
          const c = repeat(i, 1, high, last + step);
          covers.push(c); last = c.t; high += sizes[c.t] + gutter;
        }
      });
      return covers;
    },

    /**
     * Masonry on a narrow cover. Columns run off the page's top and bottom
     * and behind the title bar; above and below it they are filled apart, so
     * every title is whole on one side of it. The bar may move up to
     * maxBarMove (a share of the page) from its place when that makes room
     * for larger covers or saves a sliver.
     * @param {Object} o - { aspects, width, height, barHeight (0: no bar),
     *   position, gutter, titleGutter, minColumns, maxCost, maxBarMove,
     *   columns (this many, for comparing) }
     * @returns {{columns:number, barY:number, regions:Array<{y,h}>, covers:Array}}
     *   covers as fillStrips, plus region: draw each clipped to its region
     */
    planMasonry: function(o) {
      const self = this, n = o.aspects.length, H = o.height;
      const home = this.titleBarHome(o.position, H, o.barHeight);
      const hasBar = o.barHeight > 0;
      // Tried 1% of the page at a time, nearest first, never off the page.
      const moves = [0];
      if (hasBar && o.position !== 'top' && o.position !== 'bottom') {
        for (let k = 1; k <= Math.round(o.maxBarMove * 100); k++) {
          [-k, k].forEach(function(v) {
            const barY = home + v * 0.01 * H;
            if (barY >= 0 && barY <= H - o.barHeight) moves.push(v * 0.01 * H);
          });
        }
      }

      // Titles into the columns of each region: list order into the shortest
      // column that takes one, or, failing that, tallest first into the
      // tightest space. null when they do not all fit whole
      // (partial: those that do).
      const deal = function(regions, columns, heights, partial) {
        const make = function() {
          return regions.map(function(r) {
            return Array.from({ length: columns }, function() { return { room: r.h, titles: [] }; });
          });
        };
        const put = function(c, t) { c.titles.push(t); c.room -= heights[t] + o.gutter; };
        const fits = function(c, t) { return heights[t] <= c.room + 0.5; };
        let out = make();
        const left = heights.map(function(_, t) { return t; });
        out.forEach(function(cols) {
          for (;;) {
            // A title that does not fit lets one of the next three go first.
            let took = -1;
            cols.slice().sort(function(a, b) { return b.room - a.room; }).some(function(c) {
              took = left.slice(0, 4).findIndex(function(t) { return fits(c, t); });
              if (took >= 0) put(c, left[took]);
              return took >= 0;
            });
            if (took < 0) break;
            left.splice(took, 1);
          }
        });
        if (!left.length) return out;
        out = make();
        const all = [].concat.apply([], out);
        const placed = heights.map(function(_, t) { return t; })
          .sort(function(a, b) { return heights[b] - heights[a] || a - b; })
          .filter(function(t) {
            const c = all.filter(function(col) { return fits(col, t); }).sort(function(a, b) { return a.room - b.room; })[0];
            if (c) put(c, t);
            return !!c;
          }).length === n;
        all.forEach(function(c) { c.titles.sort(function(a, b) { return a - b; }); });
        const lead = function(c) { return c.titles.length ? c.titles[0] : n; };
        out.forEach(function(cols) { cols.sort(function(a, b) { return lead(a) - lead(b); }); });
        return placed || partial ? out : null;
      };

      const attempt = function(columns, partial) {
        const across = (o.width - (columns - 1) * o.gutter) / columns;
        const heights = o.aspects.map(function(a) { return across / a; });
        const typical = heights.reduce(function(a, v) { return a + v; }, 0) / n;
        let best = null;
        moves.forEach(function(move) {
          const barY = home + move;
          const regions = !hasBar ? [{ y: 0, h: H }] : [
            { y: 0, h: barY - o.titleGutter },
            { y: barY + o.barHeight + o.titleGutter, h: H - barY - o.barHeight - o.titleGutter },
          ].filter(function(r) { return r.h > 1; });
          const dealt = regions.length ? deal(regions, columns, heights, partial) : null;
          if (!dealt) return;
          const strips = [], starts = [];
          let cost = Math.abs(move) / H * 5;                     // 0.05 per 1% of the page
          dealt.forEach(function(cols, r) {
            const mine = cols.map(function(c, i) {
              return { along: 'y', from: regions[r].y, length: regions[r].h, at: i * (across + o.gutter), across: across,
                titles: c.titles, sizes: c.titles.map(function(t) { return heights[t]; }), region: r };
            });
            const spread = self.spreadStrips(mine, o.gutter, typical);
            cost += spread.cost / dealt.length;
            strips.push.apply(strips, mine);
            starts.push.apply(starts, spread.starts);
          });
          if (!best || cost < best.cost - 1e-9) {
            best = { count: columns, cost: cost, barY: barY, regions: regions, strips: strips, starts: starts, heights: heights };
          }
        });
        return best;
      };

      // A bar that leaves no room for every title still gets covers round it.
      const plan = o.columns ? attempt(o.columns, true)
        : this.pickStripPlan(attempt, o.minColumns, n, o.maxCost) || attempt(o.minColumns, true);
      if (!plan) return { columns: 0, barY: home, regions: [], covers: [] };
      const covers = this.fillStrips(plan.strips, plan.starts, plan.heights, o.gutter, plan.count);
      covers.forEach(function(c) { c.region = plan.strips[c.strip].region; });
      return { columns: plan.count, barY: plan.barY, regions: plan.regions, covers: covers };
    },

    /** Where the title bar menu puts the bar's top on a page of `height`; 0 when the bar is taller than the page. */
    titleBarHome: function(position, height, barHeight) {
      const share = { top: 0, classic: 0.22, center: 0.5, lower: 0.75, bottom: 1 }[position];
      return Math.max(0, height - barHeight) * (share === undefined ? 0.22 : share);
    },

    /**
     * The fewest strips from `min` that hold every title, unless they leave
     * the gaps lined up or slivers at the ends (a cost over maxCost) and one
     * strip more does better.
     * @param {function(number): ({cost:number}|null)} attempt
     */
    pickStripPlan: function(attempt, min, max, maxCost) {
      for (let count = min; count <= max; count++) {
        const plan = attempt(count);
        if (!plan) continue;
        const next = plan.cost > maxCost && count < max ? attempt(count + 1) : null;
        return next && next.cost < plan.cost ? next : plan;
      }
      return null;
    },

    /**
     * Staggered on a narrow cover: rows of one height filling the page
     * around the title bar, each holding the next few titles whole and
     * running off both sides, shifted so its gaps fall over the covers of
     * the row beside it.
     * @param {Object} o - { aspects (one value for all when stretched), width,
     *   height, barHeight (0: no bar), position, gutter, titleGutter, minRows, maxCost }
     * @returns {{rows:number, rowHeight:number, barY:number, covers:Array}} covers as fillStrips
     */
    planStaggered: function(o) {
      const n = o.aspects.length, W = o.width, H = o.height, g = o.gutter;
      const hasBar = o.barHeight > 0;
      const mean = o.aspects.reduce(function(a, v) { return a + v; }, 0) / n;
      // mostTooWide: how many titles a row wider than the page may hold. 1
      // gives a title too wide for the page a row of its own, centered and
      // cut by both sides.
      const attempt = function(rows, mostTooWide) {
        const wanted = { top: 0, classic: 1, center: Math.floor(rows / 2), lower: rows - 1, bottom: rows }[o.position];
        const above = hasBar ? (wanted === undefined ? Math.floor(rows / 2) : wanted) : 0;
        const split = above > 0 && above < rows;
        const barSpace = hasBar ? o.barHeight + (split ? 2 : 1) * o.titleGutter : 0;
        const h = (H - barSpace - (rows - (split ? 2 : 1)) * g) / rows;
        if (h < 1) return null;
        // The list cut into rows, each at most the page wide, as even as they come.
        let best = [{ cost: 0, cuts: [0] }];
        for (let r = 1; r <= rows; r++) {
          const next = [];
          best.forEach(function(from, a) {
            if (!from) return;
            let w = -g;
            for (let b = a + 1; b <= n; b++) {
              w += o.aspects[b - 1] * h + g;
              if (w > W + 0.5 && b - a > mostTooWide) break;
              const cost = from.cost + (w / W) * (w / W);
              if (!next[b] || cost < next[b].cost - 1e-9) next[b] = { cost: cost, cuts: from.cuts.concat(b) };
            }
          });
          best = next;
        }
        if (!best[n]) return null;
        const cuts = best[n].cuts;
        const barY = above === rows ? H - o.barHeight : above > 0 ? above * (h + g) - g + o.titleGutter : 0;
        const strips = Array.from({ length: rows }, function(_, r) {
          const titles = o.aspects.map(function(_, t) { return t; }).slice(cuts[r], cuts[r + 1]);
          return { along: 'x', from: 0, length: W, across: h, titles: titles,
            at: r < above ? r * (h + g) : H - (rows - r) * (h + g) + g,
            sizes: titles.map(function(t) { return o.aspects[t] * h; }) };
        });
        const spread = BookUtils.spreadStrips(strips, g, mean * h);
        const starts = spread.starts.map(function(start, r) {
          return strips[r].sizes.length === 1 && strips[r].sizes[0] > W ? (W - strips[r].sizes[0]) / 2 : start;
        });
        return { count: rows, cost: spread.cost, h: h, barY: barY, strips: strips, starts: starts };
      };
      // Failing every title whole: all but the too wide ones, or, round a bar
      // that leaves no room for minRows, one row on each side of it that has
      // covers, running off the page.
      const plan = this.pickStripPlan(function(rows) { return attempt(rows, 0); }, o.minRows, n, o.maxCost)
        || this.pickStripPlan(function(rows) { return attempt(rows, 1); }, o.minRows, n, o.maxCost)
        || attempt(o.position === 'top' || o.position === 'bottom' ? 1 : 2, n);
      if (!plan) return { rows: 0, rowHeight: 0, barY: this.titleBarHome(o.position, H, o.barHeight), covers: [] };
      const widths = o.aspects.map(function(a) { return a * plan.h; });
      return { rows: plan.count, rowHeight: plan.h, barY: plan.barY, covers: this.fillStrips(plan.strips, plan.starts, widths, g, 1) };
    },
  };

  // Expose globally
  globalThis.BookUtils = BookUtils;
})();
