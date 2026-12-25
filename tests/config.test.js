import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Load config into globalThis (mirrors tests/setup.js behavior)
beforeAll(() => {
  const configCode = readFileSync(resolve('assets/js/config.js'), 'utf-8');
  (0, eval)(configCode);
});

describe('CONFIG existence', () => {
  it('CONFIG is defined as a truthy object', () => {
    expect(globalThis.CONFIG).toBeTruthy();
    expect(typeof globalThis.CONFIG).toBe('object');
  });

  it('CONFIG.TOTAL_SLOTS is a number', () => {
    expect(typeof globalThis.CONFIG.TOTAL_SLOTS).toBe('number');
  });

  it('CONFIG.MIN_COVERS_FOR_COLLAGE is a number', () => {
    expect(typeof globalThis.CONFIG.MIN_COVERS_FOR_COLLAGE).toBe('number');
  });

  it('CONFIG.MAX_COVERS_FOR_COLLAGE is a number', () => {
    expect(typeof globalThis.CONFIG.MAX_COVERS_FOR_COLLAGE).toBe('number');
  });

  it('CONFIG.MAX_BOOKS_FULL is a number', () => {
    expect(typeof globalThis.CONFIG.MAX_BOOKS_FULL).toBe('number');
  });

  it('CONFIG.PDF_DPI is a number', () => {
    expect(typeof globalThis.CONFIG.PDF_DPI).toBe('number');
  });

  it('CONFIG.PDF_CANVAS_SCALE is a number', () => {
    expect(typeof globalThis.CONFIG.PDF_CANVAS_SCALE).toBe('number');
  });

  it('CONFIG.PDF_WIDTH_IN and CONFIG.PDF_HEIGHT_IN are numbers', () => {
    expect(typeof globalThis.CONFIG.PDF_WIDTH_IN).toBe('number');
    expect(typeof globalThis.CONFIG.PDF_HEIGHT_IN).toBe('number');
  });

  it('CONFIG.QR_SIZE_PX is a number', () => {
    expect(typeof globalThis.CONFIG.QR_SIZE_PX).toBe('number');
  });

  it('CONFIG.AUTOSAVE_DEBOUNCE_MS is a number', () => {
    expect(typeof globalThis.CONFIG.AUTOSAVE_DEBOUNCE_MS).toBe('number');
  });

  it('CONFIG.MAX_DEFERRED_NOTIFICATIONS is a positive integer', () => {
    expect(typeof globalThis.CONFIG.MAX_DEFERRED_NOTIFICATIONS).toBe('number');
    expect(globalThis.CONFIG.MAX_DEFERRED_NOTIFICATIONS).toBeGreaterThan(0);
    expect(Number.isInteger(globalThis.CONFIG.MAX_DEFERRED_NOTIFICATIONS)).toBe(true);
  });

  it('CONFIG.NOTIFICATION_DURATION_MS is a number', () => {
    expect(typeof globalThis.CONFIG.NOTIFICATION_DURATION_MS).toBe('number');
  });

  it('CONFIG.FONTS is an array', () => {
    expect(Array.isArray(globalThis.CONFIG.FONTS)).toBe(true);
  });

  it('CONFIG.PLACEHOLDERS is an object', () => {
    expect(typeof globalThis.CONFIG.PLACEHOLDERS).toBe('object');
    expect(globalThis.CONFIG.PLACEHOLDERS).toBeTruthy();
  });

  it('CONFIG.OPEN_LIBRARY_SEARCH_URL is an https string', () => {
    expect(typeof globalThis.CONFIG.OPEN_LIBRARY_SEARCH_URL).toBe('string');
    expect(globalThis.CONFIG.OPEN_LIBRARY_SEARCH_URL.startsWith('https://')).toBe(true);
  });

  it('CONFIG.OPEN_LIBRARY_COVERS_URL is an https string', () => {
    expect(typeof globalThis.CONFIG.OPEN_LIBRARY_COVERS_URL).toBe('string');
    expect(globalThis.CONFIG.OPEN_LIBRARY_COVERS_URL.startsWith('https://')).toBe(true);
  });
});

describe('CONFIG value constraints', () => {
  it('TOTAL_SLOTS equals 15', () => {
    expect(globalThis.CONFIG.TOTAL_SLOTS).toBe(15);
  });

  it('LIST_SLOTS is 20: the largest format slot count, at least TOTAL_SLOTS', () => {
    const C = globalThis.CONFIG;
    expect(C.LIST_SLOTS).toBe(20);
    expect(C.LIST_SLOTS).toBeGreaterThanOrEqual(C.TOTAL_SLOTS);
    const slotCounts = Object.values(C.FORMATS).map(f => f.maxBooks[0]);
    expect(C.LIST_SLOTS).toBe(Math.max(...slotCounts));
  });

  it('MIN_COVERS_FOR_COLLAGE equals 12', () => {
    expect(globalThis.CONFIG.MIN_COVERS_FOR_COLLAGE).toBe(12);
  });

  it('MAX_COVERS_FOR_COLLAGE equals 20', () => {
    expect(globalThis.CONFIG.MAX_COVERS_FOR_COLLAGE).toBe(20);
  });

  it('MIN_COVERS_FOR_COLLAGE is less than MAX_COVERS_FOR_COLLAGE', () => {
    expect(globalThis.CONFIG.MIN_COVERS_FOR_COLLAGE).toBeLessThan(
      globalThis.CONFIG.MAX_COVERS_FOR_COLLAGE
    );
  });

  it('MAX_BOOKS_FULL is at most TOTAL_SLOTS', () => {
    expect(globalThis.CONFIG.MAX_BOOKS_FULL).toBeLessThanOrEqual(
      globalThis.CONFIG.TOTAL_SLOTS
    );
  });

  it('MAX_BOOKS_* values are in strictly decreasing order (full > one > both)', () => {
    expect(globalThis.CONFIG.MAX_BOOKS_FULL).toBeGreaterThan(
      globalThis.CONFIG.MAX_BOOKS_ONE_ELEMENT
    );
    expect(globalThis.CONFIG.MAX_BOOKS_ONE_ELEMENT).toBeGreaterThanOrEqual(
      globalThis.CONFIG.MAX_BOOKS_BOTH_ELEMENTS
    );
  });

  it('PDF_DPI is 600', () => {
    expect(globalThis.CONFIG.PDF_DPI).toBe(600);
  });

  it('PDF_CANVAS_SCALE equals PDF_DPI / 96', () => {
    expect(globalThis.CONFIG.PDF_CANVAS_SCALE).toBe(600 / 96);
    expect(globalThis.CONFIG.PDF_CANVAS_SCALE).toBe(
      globalThis.CONFIG.PDF_DPI / 96
    );
  });

  it('PDF_WIDTH_IN is 11 and PDF_HEIGHT_IN is 8.5', () => {
    expect(globalThis.CONFIG.PDF_WIDTH_IN).toBe(11);
    expect(globalThis.CONFIG.PDF_HEIGHT_IN).toBe(8.5);
  });

  it('QR_SIZE_PX is 900 and matches the 6.25x scale (900/144 ~= 6.25)', () => {
    expect(globalThis.CONFIG.QR_SIZE_PX).toBe(900);
    expect(globalThis.CONFIG.QR_SIZE_PX / 144).toBeCloseTo(6.25, 5);
  });

  it('AUTOSAVE_DEBOUNCE_MS is within a reasonable range', () => {
    expect(globalThis.CONFIG.AUTOSAVE_DEBOUNCE_MS).toBeGreaterThan(0);
    expect(globalThis.CONFIG.AUTOSAVE_DEBOUNCE_MS).toBeLessThan(5000);
  });

  it('network timeouts are positive and the drafter outlasts its own 45s budget', () => {
    expect(globalThis.CONFIG.OPEN_LIBRARY_TIMEOUT_MS).toBeGreaterThan(0);
    expect(globalThis.CONFIG.DRAFTER_TIMEOUT_MS).toBeGreaterThan(45000);
    expect(globalThis.CONFIG.IMAGE_LOAD_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it('NOTIFICATION_DURATION_MS is positive', () => {
    expect(globalThis.CONFIG.NOTIFICATION_DURATION_MS).toBeGreaterThan(0);
  });

  it('NOTIFICATION_DURATION_LONG_MS outlasts the ordinary one', () => {
    expect(globalThis.CONFIG.NOTIFICATION_DURATION_LONG_MS).toBeGreaterThan(globalThis.CONFIG.NOTIFICATION_DURATION_MS);
  });

  it('FONT_TYPEAHEAD_RESET_MS is within a reasonable range', () => {
    expect(globalThis.CONFIG.FONT_TYPEAHEAD_RESET_MS).toBeGreaterThan(0);
    expect(globalThis.CONFIG.FONT_TYPEAHEAD_RESET_MS).toBeLessThan(5000);
  });

  it('ZOOM_PANEL_REFLOW_MAX_PX matches the CSS media query it mirrors', () => {
    // app.js uses this constant to pick the zoom panel's starting state
    // (collapsed at or below it, expanded above). styles.css uses the
    // same number to decide the panel's SHAPE. If they drift, a window
    // can load with the vertical block already collapsed, or with the
    // reflowed bar forced open. Pin them together.
    const css = readFileSync(resolve('assets/css/styles.css'), 'utf-8');
    const match = css.match(
      /@media\s*\(min-width:\s*769px\)\s*and\s*\(max-width:\s*(\d+)px\)/
    );
    expect(match).not.toBeNull();
    expect(Number(match[1])).toBe(globalThis.CONFIG.ZOOM_PANEL_REFLOW_MAX_PX);
  });

  it('ZOOM_PANEL_REFLOW_MAX_PX sits above the 768px mobile breakpoint', () => {
    expect(globalThis.CONFIG.ZOOM_PANEL_REFLOW_MAX_PX).toBeGreaterThan(768);
  });

  it("each format's collage canvas has its own size (a cover's size tells its format)", () => {
    const sizes = Object.values(globalThis.CONFIG.FORMATS).map(f => `${f.collageCanvas.widthPx}x${f.collageCanvas.heightPx}`);
    expect(new Set(sizes).size).toBe(sizes.length);
  });
});

describe('CONFIG.FONTS structure', () => {
  it('has at least 40 entries', () => {
    expect(globalThis.CONFIG.FONTS.length).toBeGreaterThanOrEqual(40);
  });

  it('every entry has a non-empty value string', () => {
    for (const font of globalThis.CONFIG.FONTS) {
      expect(typeof font.value).toBe('string');
      expect(font.value.length).toBeGreaterThan(0);
    }
  });

  it('every entry has a non-empty label string', () => {
    for (const font of globalThis.CONFIG.FONTS) {
      expect(typeof font.label).toBe('string');
      expect(font.label.length).toBeGreaterThan(0);
    }
  });

  it('has no duplicate values', () => {
    const values = globalThis.CONFIG.FONTS.map((f) => f.value);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });

  it('has no duplicate labels', () => {
    const labels = globalThis.CONFIG.FONTS.map((f) => f.label);
    const unique = new Set(labels);
    expect(unique.size).toBe(labels.length);
  });

  it('every value contains a quoted family name or generic fallback', () => {
    for (const font of globalThis.CONFIG.FONTS) {
      const hasQuotedFamily = /['"][^'"]+['"]/.test(font.value);
      const hasGenericFallback = /(serif|sans-serif|monospace|cursive|fantasy|system-ui)/.test(
        font.value
      );
      expect(hasQuotedFamily || hasGenericFallback).toBe(true);
    }
  });
});

describe('CONFIG.LOOKS structure', () => {
  const LOOKS = () => globalThis.CONFIG.LOOKS;
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const LAYOUTS = ['classic', 'masonry', 'staggered', 'tilted'];
  const POSITIONS = ['top', 'classic', 'center', 'lower', 'bottom'];
  const GRADIENT_DIRECTIONS = ['to-bottom', 'to-top', 'to-right', 'to-left'];

  it('is a non-empty array', () => {
    expect(Array.isArray(LOOKS())).toBe(true);
    expect(LOOKS().length).toBeGreaterThan(0);
  });

  it('LOOKS_ENABLED is a boolean feature flag', () => {
    expect(typeof globalThis.CONFIG.LOOKS_ENABLED).toBe('boolean');
  });

  it('LOOKS_STRIP_COUNT is a positive number no larger than the catalog', () => {
    expect(globalThis.CONFIG.LOOKS_STRIP_COUNT).toBeGreaterThan(0);
    expect(globalThis.CONFIG.LOOKS_STRIP_COUNT).toBeLessThanOrEqual(LOOKS().length);
  });

  it('has unique ids', () => {
    const ids = LOOKS().map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every look has non-empty id, name, description, and multi-line sampleText', () => {
    for (const look of LOOKS()) {
      expect(typeof look.id).toBe('string');
      expect(look.id.length).toBeGreaterThan(0);
      expect(typeof look.name).toBe('string');
      expect(look.name.length).toBeGreaterThan(0);
      expect(typeof look.description).toBe('string');
      expect(look.description.length).toBeGreaterThan(0);
      expect(typeof look.sampleText).toBe('string');
      expect(look.sampleText.trim().length).toBeGreaterThan(0);
    }
  });

  it('months arrays contain only valid calendar months', () => {
    for (const look of LOOKS()) {
      expect(Array.isArray(look.months)).toBe(true);
      for (const m of look.months) {
        expect(Number.isInteger(m)).toBe(true);
        expect(m).toBeGreaterThanOrEqual(1);
        expect(m).toBeLessThanOrEqual(12);
      }
    }
  });

  it('has at least one seasonal look and at least LOOKS_STRIP_COUNT year-round looks', () => {
    const seasonal = LOOKS().filter((l) => l.months.length > 0);
    const yearRound = LOOKS().filter((l) => l.months.length === 0);
    expect(seasonal.length).toBeGreaterThan(0);
    // The strip must always be fillable even in a month with no
    // seasonal matches.
    expect(yearRound.length).toBeGreaterThanOrEqual(globalThis.CONFIG.LOOKS_STRIP_COUNT);
  });

  it('chip is a valid hex color pair', () => {
    for (const look of LOOKS()) {
      expect(look.chip).toHaveLength(2);
      look.chip.forEach((c) => expect(c).toMatch(HEX));
    }
  });

  it('ui block uses only valid layout, position, and flag values', () => {
    for (const look of LOOKS()) {
      expect(LAYOUTS).toContain(look.ui.collageLayout);
      expect(POSITIONS).toContain(look.ui.titleBarPosition);
      expect(typeof look.ui.coverAdvancedMode).toBe('boolean');
      expect(typeof look.ui.showShelves).toBe('boolean');
    }
  });

  it('tilted looks carry complete tilt settings; others carry none', () => {
    for (const look of LOOKS()) {
      if (look.ui.collageLayout === 'tilted') {
        expect(typeof look.ui.tiltDegree).toBe('number');
        expect(['vertical', 'horizontal']).toContain(look.ui.tiltOffsetDirection);
        expect(look.ui.tiltCoverSizePct).toBeGreaterThanOrEqual(50);
        expect(look.ui.tiltCoverSizePct).toBeLessThanOrEqual(100);
      } else {
        // Non-tilted looks must not stamp tilt prefs (applyLook only
        // patches tilt fields for tilted layouts, but keep the data
        // honest too).
        expect(look.ui.tiltDegree).toBeUndefined();
      }
    }
  });

  it('coverTitle colors and gradient settings are valid', () => {
    for (const look of LOOKS()) {
      expect(look.coverTitle.bgColor).toMatch(HEX);
      expect(typeof look.coverTitle.bgGradient).toBe('boolean');
      // bgColor2/direction are required for gradient looks; non-gradient
      // looks may omit them (consumers default them) but any present
      // value must still be valid.
      if (look.coverTitle.bgGradient) {
        expect(look.coverTitle.bgColor2).toMatch(HEX);
        expect(GRADIENT_DIRECTIONS).toContain(look.coverTitle.bgGradientDirection);
      } else {
        if (look.coverTitle.bgColor2 !== undefined) {
          expect(look.coverTitle.bgColor2).toMatch(HEX);
        }
        if (look.coverTitle.bgGradientDirection !== undefined) {
          expect(GRADIENT_DIRECTIONS).toContain(look.coverTitle.bgGradientDirection);
        }
      }
    }
  });

  it('every look font exists in CONFIG.FONTS', () => {
    const fontValues = new Set(globalThis.CONFIG.FONTS.map((f) => f.value));
    for (const look of LOOKS()) {
      expect(fontValues.has(look.coverTitle.simple.font)).toBe(true);
      for (const line of look.coverTitle.lines) {
        expect(fontValues.has(line.font)).toBe(true);
      }
    }
  });

  it('simple and lines style entries are well-formed', () => {
    for (const look of LOOKS()) {
      const s = look.coverTitle.simple;
      expect(s.sizePt).toBeGreaterThan(0);
      expect(s.color).toMatch(HEX);
      expect(typeof s.bold).toBe('boolean');
      expect(typeof s.italic).toBe('boolean');
      // 2 entries (headline + subline); applyLook pads to the serialized
      // 3-line schema by repeating the last entry.
      expect(look.coverTitle.lines.length).toBeGreaterThanOrEqual(2);
      expect(look.coverTitle.lines.length).toBeLessThanOrEqual(3);
      look.coverTitle.lines.forEach((line, i) => {
        expect(line.sizePt).toBeGreaterThan(0);
        expect(line.color).toMatch(HEX);
        expect(typeof line.bold).toBe('boolean');
        expect(typeof line.italic).toBe('boolean');
        expect(line.spacingPt).toBeGreaterThanOrEqual(0);
        if (i === 0) expect(line.spacingPt).toBe(0);
      });
    }
  });
});

describe('CONFIG.PLACEHOLDERS structure', () => {
  it('has a non-empty title string', () => {
    expect(typeof globalThis.CONFIG.PLACEHOLDERS.title).toBe('string');
    expect(globalThis.CONFIG.PLACEHOLDERS.title.length).toBeGreaterThan(0);
  });

  it('has a non-empty author string', () => {
    expect(typeof globalThis.CONFIG.PLACEHOLDERS.author).toBe('string');
    expect(globalThis.CONFIG.PLACEHOLDERS.author.length).toBeGreaterThan(0);
  });

  it('has a non-empty description string', () => {
    expect(typeof globalThis.CONFIG.PLACEHOLDERS.description).toBe('string');
    expect(globalThis.CONFIG.PLACEHOLDERS.description.length).toBeGreaterThan(0);
  });

  it('title matches a bracketed placeholder pattern', () => {
    expect(globalThis.CONFIG.PLACEHOLDERS.title).toMatch(/\[.*\]/);
  });
});

describe('Open Library URLs', () => {
  it('OPEN_LIBRARY_SEARCH_URL starts with https://', () => {
    expect(globalThis.CONFIG.OPEN_LIBRARY_SEARCH_URL).toMatch(/^https:\/\//);
  });

  it('OPEN_LIBRARY_SEARCH_URL contains openlibrary.org', () => {
    expect(globalThis.CONFIG.OPEN_LIBRARY_SEARCH_URL).toMatch(/openlibrary\.org/);
  });

  it('OPEN_LIBRARY_COVERS_URL starts with https://', () => {
    expect(globalThis.CONFIG.OPEN_LIBRARY_COVERS_URL).toMatch(/^https:\/\//);
  });

  it('OPEN_LIBRARY_COVERS_URL contains openlibrary.org', () => {
    expect(globalThis.CONFIG.OPEN_LIBRARY_COVERS_URL).toMatch(/openlibrary\.org/);
  });
});

describe('BYLINE_PREFIXES', () => {
  it('is a non-empty array of {value, label} entries', () => {
    expect(Array.isArray(CONFIG.BYLINE_PREFIXES)).toBe(true);
    expect(CONFIG.BYLINE_PREFIXES.length).toBeGreaterThan(0);
    CONFIG.BYLINE_PREFIXES.forEach((entry) => {
      expect(typeof entry.value).toBe('string');
      expect(entry.value.trim()).not.toBe('');
      expect(typeof entry.label).toBe('string');
      expect(entry.label.trim()).not.toBe('');
    });
  });

  // The word list is what the byline buttons WRITE and what the AI
  // drafter's author parse READS. A word appearing twice, or differing
  // only by case, would make the strip order ambiguous.
  it('has no duplicate words, ignoring case', () => {
    const words = CONFIG.BYLINE_PREFIXES.map((e) => e.value.toLowerCase());
    expect(new Set(words).size).toBe(words.length);
  });

  // stripBylinePrefix requires whitespace after the word, so a word with
  // a space inside it could never match the front of a line.
  it('has no whitespace inside a word', () => {
    CONFIG.BYLINE_PREFIXES.forEach((entry) => {
      expect(entry.value).not.toMatch(/\s/);
    });
  });

  // `language` is what the description drafter is told to write in when
  // a title's byline opens with this word. It travels to the Apps Script
  // as plain text inside a prompt, so it must be a short English name.
  it('gives every word a language, written as a plain English name', () => {
    CONFIG.BYLINE_PREFIXES.forEach((entry) => {
      expect(typeof entry.language).toBe('string');
      expect(entry.language).toMatch(/^[A-Z][a-z]+( [A-Z][a-z]+)*$/);
    });
  });

  it('maps the default "By" to the drafter default language, English', () => {
    const by = CONFIG.BYLINE_PREFIXES.find((e) => e.value === 'By');
    expect(by.language).toBe('English');
    expect(CONFIG.DRAFTER_DEFAULT_LANGUAGE).toBe('English');
  });

  it('still contains the historical default "By"', () => {
    const words = CONFIG.BYLINE_PREFIXES.map((e) => e.value);
    expect(words).toContain('By');
  });

  // `opener` lets a word match mid-line as the tail of "Edited by" or
  // "Escrito por". A word that also serves as a surname particle must not
  // carry it, or applying a byline word deletes the author's first name.
  it('marks opener words with a boolean, and only some of them', () => {
    const flagged = CONFIG.BYLINE_PREFIXES.filter((e) => e.opener !== undefined);
    flagged.forEach((e) => expect(typeof e.opener).toBe('boolean'));
    const openers = CONFIG.BYLINE_PREFIXES.filter((e) => e.opener);
    expect(openers.length).toBeGreaterThan(0);
    expect(openers.length).toBeLessThan(CONFIG.BYLINE_PREFIXES.length);
  });

  // label is display only. The transform writes `value`, and
  // stripBylinePrefix plus the drafter's author parse both read `value`,
  // so a label that drifted into either path would put "(Spanish)" on a
  // printed byline.
  it('labels lead with their own value, and values stay bare', () => {
    CONFIG.BYLINE_PREFIXES.forEach((entry) => {
      expect(entry.label.startsWith(entry.value)).toBe(true);
      expect(entry.value).not.toMatch(/[()]/);
    });
  });

  it('does not flag any word that is also a common surname particle', () => {
    const particles = ['de', 'del', 'della', 'di', 'da', 'van', 'von', 'der', 'la', 'le', 'ter'];
    CONFIG.BYLINE_PREFIXES.filter((e) => e.opener).forEach((e) => {
      expect(particles).not.toContain(e.value.toLowerCase());
    });
  });
});

// The format table (docs/trifold/SPEC.md sections 2, 4-7). The bifold
// entry must describe the sheet the code draws today, so it is checked
// against the older constants and against styles.css; the tri-fold entry
// against the spec's own arithmetic.
describe('CONFIG.FORMATS', () => {
  const FORMATS = () => globalThis.CONFIG.FORMATS;
  const C = () => globalThis.CONFIG;
  const PAGE_WIDTH_PX = 11 * 96;
  const PAGE_HEIGHT_PX = 8.5 * 96;
  const panels = (fmt) => fmt.pages.flatMap((p) => p.panels);
  const panel = (fmt, id) => panels(fmt).find((p) => p.id === id);
  const contentWidth = (fmt, p) => p.widthPx - 2 * fmt.panelPaddingPx;

  // First top-level rule in styles.css whose selector is exactly `sel`.
  const css = readFileSync(resolve('assets/css/styles.css'), 'utf-8');
  function cssPx(sel, prop) {
    const esc = sel.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&');
    const block = css.match(new RegExp('^' + esc + '\\s*\\{([^}]*)\\}', 'm'));
    if (!block) throw new Error('no rule for ' + sel);
    const decl = block[1].match(new RegExp('(?:^|[;\\s])' + prop + ':\\s*(\\d+)px'));
    if (!decl) throw new Error(sel + ' has no px ' + prop);
    return Number(decl[1]);
  }

  // Launching the tri-fold changes the next line to true, on purpose, so the
  // flag never flips by accident (docs/trifold/PLAN.md, Checkpoint E).
  it('the flag ships off and the default format is the bifold', () => {
    expect(C().TRIFOLD_ENABLED).toBe(false);
    expect(C().DEFAULT_FORMAT).toBe('bifold');
    expect(Object.keys(FORMATS()).sort()).toEqual(['bifold', 'trifold']);
  });

  it('labels are the words the format switch shows', () => {
    const html = readFileSync(resolve('index.html'), 'utf-8');
    Object.entries(FORMATS()).forEach(([key, spec]) => {
      expect(html).toMatch(new RegExp(`name="booklist-format" value="${key}"[^>]*/>\\s*<span>${spec.label}</span>`));
    });
  });

  it('names the preview chip\'s tri-fold storage key beside the other preview keys', () => {
    expect(C().PREVIEW_TRIFOLD_STORAGE_KEY).toBe('booklister.previewTrifold');
  });

  it('the sheet matches the PDF page size', () => {
    expect(PAGE_WIDTH_PX).toBe(C().PDF_WIDTH_IN * 96);
    expect(PAGE_HEIGHT_PX).toBe(C().PDF_HEIGHT_IN * 96);
  });

  for (const name of ['bifold', 'trifold']) {
    describe(name, () => {
      const fmt = () => FORMATS()[name];

      it('has two pages whose panel widths each sum to 1056', () => {
        expect(fmt().pages.map((p) => p.id)).toEqual(['print-page-1', 'print-page-2']);
        for (const page of fmt().pages) {
          const sum = page.panels.reduce((s, p) => s + p.widthPx, 0);
          expect(sum).toBe(PAGE_WIDTH_PX);
        }
      });

      it('panel ids are unique, and there is one back and one front', () => {
        const ids = panels(fmt()).map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(panels(fmt()).filter((p) => p.role === 'back').map((p) => p.id)).toEqual(['back-cover-panel']);
        expect(panels(fmt()).filter((p) => p.role === 'front').map((p) => p.id)).toEqual(['front-cover-panel']);
        for (const p of panels(fmt())) {
          expect(['titles', 'back', 'front']).toContain(p.role);
        }
      });

      it('every panel has a unique lower-case name for the fit warning', () => {
        const names = panels(fmt()).map((p) => p.name);
        for (const n of names) {
          expect(typeof n).toBe('string');
          expect(n.trim()).toBe(n);
          expect(n).toBe(n.toLowerCase());
          expect(n.length).toBeGreaterThan(0);
        }
        expect(new Set(names).size).toBe(names.length);
      });

      it('keeps the shared panel ids', () => {
        for (const id of ['back-cover-panel', 'front-cover-panel', 'inside-left-panel', 'inside-right-panel']) {
          expect(panel(fmt(), id)).toBeTruthy();
        }
      });

      it('the logo box spans the back content width at the QR block height', () => {
        expect(fmt().logoBox.widthPx).toBe(contentWidth(fmt(), panel(fmt(), 'back-cover-panel')));
        expect(fmt().logoBox.heightPx).toBe(fmt().qr.blockHeightPx);
        expect(fmt().qr.codePx).toBeLessThanOrEqual(fmt().qr.blockHeightPx);
      });

      it('title order covers every title panel once, then ends on the back', () => {
        const order = fmt().titleOrder;
        const titlePanels = panels(fmt()).filter((p) => p.role === 'titles').map((p) => p.id);
        expect(new Set(order).size).toBe(order.length);
        expect(order[order.length - 1]).toBe('back-cover-panel');
        expect(order.slice(0, -1).sort()).toEqual(titlePanels.slice().sort());
      });

      it('limits drop by one per back element shown', () => {
        const { maxBooks, titlesPerPanel, titleOrder } = fmt();
        expect(maxBooks).toHaveLength(3);
        expect(maxBooks[0]).toBe(titlesPerPanel * titleOrder.length);
        for (let n = 0; n < maxBooks.length; n++) {
          expect(maxBooks[n]).toBe(maxBooks[0] - n);
        }
        // The back holds titlesPerPanel minus the elements shown, so two
        // elements must still leave it a title's room or more.
        expect(titlesPerPanel - (maxBooks.length - 1)).toBeGreaterThanOrEqual(1);
      });

      it('padding is 24 with a 27 px bottom when a title is last', () => {
        expect(fmt().panelPaddingPx).toBe(24);
        expect(fmt().titleLastPaddingBottomPx).toBe(27);
      });

      it('the front cover box fills the front panel content area', () => {
        const front = panel(fmt(), 'front-cover-panel');
        expect(fmt().frontCoverBox.widthPx).toBe(contentWidth(fmt(), front));
        expect(fmt().frontCoverBox.heightPx).toBe(PAGE_HEIGHT_PX - 2 * fmt().panelPaddingPx);
      });

      it('the QR block and logo box span the back panel content width', () => {
        const back = panel(fmt(), 'back-cover-panel');
        expect(fmt().logoBox.widthPx).toBe(contentWidth(fmt(), back));
        expect(fmt().qr.blockHeightPx).toBe(144);
        expect(fmt().logoBox.heightPx).toBe(144);
        expect(fmt().qr.codePx).toBeLessThanOrEqual(fmt().qr.blockHeightPx);
      });

      it('the collage canvas is the front cover box at 600 DPI', () => {
        const scale = C().PDF_DPI / 96;
        expect(fmt().collageCanvas.widthPx).toBe(Math.round(fmt().frontCoverBox.widthPx * scale));
        expect(fmt().collageCanvas.heightPx).toBe(Math.round(fmt().frontCoverBox.heightPx * scale));
        expect(Number.isInteger(fmt().collageCanvas.widthPx)).toBe(true);
      });

      it('upload hints keep the box shape, ideal at twice works', () => {
        for (const [works, ideal] of [fmt().logoUploadHint, fmt().frontCoverUploadHint]) {
          expect(ideal[0]).toBe(works[0] * 2);
          expect(ideal[1]).toBe(works[1] * 2);
        }
        // Ideal hints are the box at 600 DPI, rounded to a friendly number.
        const [, coverIdeal] = fmt().frontCoverUploadHint;
        expect(coverIdeal[1]).toBe(fmt().collageCanvas.heightPx);
        expect(Math.abs(coverIdeal[0] - fmt().collageCanvas.widthPx)).toBeLessThanOrEqual(15);
      });

      it('cover counts are ascending and include the default', () => {
        const counts = fmt().coverCounts;
        expect(counts.slice().sort((a, b) => a - b)).toEqual(counts);
        expect(counts).toContain(fmt().defaultCoverCount);
        // Without an extra covers grid every cover comes from the list.
        if (!fmt().extraCoversGrid) {
          expect(counts[counts.length - 1]).toBeLessThanOrEqual(fmt().maxBooks[0]);
        }
      });

      it('Classic has a grid that holds each cover count exactly', () => {
        expect(Object.keys(fmt().classicGrids).map(Number)).toEqual(fmt().coverCounts);
        for (const [count, [cols, rows]] of Object.entries(fmt().classicGrids)) expect(cols * rows).toBe(Number(count));
        for (const [count, share] of Object.entries(fmt().classicSideShare)) {
          expect(fmt().coverCounts).toContain(Number(count));
          expect(share).toBeGreaterThan(0);
          expect(share).toBeLessThanOrEqual(1);
        }
        expect(typeof fmt().coversStandOnShelf).toBe('boolean');
        // Classic's covers are 3:4; with no header they may only grow taller.
        if (fmt().classicNoHeaderAspect !== null) {
          expect(fmt().classicNoHeaderAspect).toBeGreaterThan(0.5);
          expect(fmt().classicNoHeaderAspect).toBeLessThanOrEqual(0.75);
        }
      });

      it('its folding hint is a sentence or empty, and never says left or right', () => {
        expect(fmt().foldHint).toMatch(/^$|^[A-Z].*\.$/);
        expect(fmt().foldHint).not.toMatch(/left|right/i);
      });

      it('Honeycomb and Jigsaw have their settings', () => {
        expect(fmt().honeycomb.linePt).toBeGreaterThan(0);
        expect(fmt().honeycomb.phases).toBeGreaterThanOrEqual(4);
        expect(fmt().jigsaw.maxRows).toBeGreaterThanOrEqual(7);
        expect(typeof fmt().jigsaw.apart).toBe('boolean');
      });
    });
  }

  it('no cover count belongs to two formats (BookUtils.countUsesExtraCovers)', () => {
    const all = Object.values(FORMATS()).flatMap(f => f.coverCounts);
    expect(new Set(all).size).toBe(all.length);
  });

  it('index.html starts with the empty title boxes a blank bifold shows (.slot-outline)', () => {
    const html = readFileSync(resolve('index.html'), 'utf-8');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const { titlesPerPanel, maxBooks } = FORMATS().bifold;
    const inside = { 'inside-left-panel': titlesPerPanel, 'inside-right-panel': titlesPerPanel };
    // The QR block and logo are on to begin with, so the back has the rest.
    const want = { ...inside, 'back-cover-panel': maxBooks[2] - 2 * titlesPerPanel, 'inside-middle-panel': 0, 'flap-panel': 0 };
    for (const [id, count] of Object.entries(want)) expect(doc.querySelectorAll(`#${id} > .slot-outline`).length, id).toBe(count);
    const P = C().PLACEHOLDERS;
    doc.querySelectorAll('.slot-outline').forEach(box => {
      expect(Array.from(box.querySelectorAll('.editable-field'), f => f.textContent)).toEqual([P.title, P.authorWithCall, P.description]);
      expect(box.getAttribute('aria-hidden')).toBe('true');
    });
  });

  describe('bifold matches what the code uses today', () => {
    const B = () => FORMATS().bifold;

    it('its collage layouts are drawn as they always were', () => {
      expect(B().honeycomb).toEqual({ linePt: 6, phases: 4 });
      expect(B().jigsaw).toEqual({ maxRows: 7, apart: false });
      expect(B().classicSideShare).toEqual({});
      expect(B().classicNoHeaderAspect).toBe(null);
      expect(B().coversStandOnShelf).toBe(false);
      expect(B().foldHint).toBe('');
    });

    it('header starting sizes are the size boxes\' values in index.html', () => {
      const html = readFileSync(resolve('index.html'), 'utf-8');
      const value = (id) => Number(html.match(new RegExp('<input[^>]*id="' + id + '"[^>]*value="(\\d+)"'))[1]);
      const min = Number(html.match(/id="cover-font-size"[^>]*min="(\d+)"/)[1]);
      expect(B().headerSizesPt).toEqual({ simple: value('cover-font-size'), lines: [1, 2, 3].map((n) => value(`line-${n}-size`)) });
      expect(C().HEADER_SIZE_MIN_PT).toBe(min);
    });

    it('list text styles are what index.html\'s Title, Author and Description boxes hold', () => {
      const page = new DOMParser().parseFromString(readFileSync(resolve('index.html'), 'utf-8'), 'text/html');
      const boxes = Object.fromEntries(['title', 'author', 'desc'].map((key) => {
        const box = page.querySelector(`[data-style-group="${key}"]`);
        const on = (kind) => box.querySelector(`.${kind}-toggle`).classList.contains('active');
        return [key, {
          font: box.querySelector('.font-select').dataset.default,
          sizePt: Number(box.querySelector('.font-size-input').getAttribute('value')),
          color: box.querySelector('.color-picker').getAttribute('value'),
          bold: on('bold'),
          italic: on('italic'),
        }];
      }));
      expect(B().listStyles).toEqual(boxes);
    });

    it('slots and limits match the existing constants', () => {
      expect(B().titlesPerPanel).toBe(C().SLOTS_PER_INSIDE_PANEL);
      expect(B().maxBooks).toEqual([C().MAX_BOOKS_FULL, C().MAX_BOOKS_ONE_ELEMENT, C().MAX_BOOKS_BOTH_ELEMENTS]);
      expect(B().maxBooks[0]).toBe(C().TOTAL_SLOTS);
      expect(B().titleOrder.indexOf('back-cover-panel') * B().titlesPerPanel).toBe(C().BACK_COVER_START_INDEX);
    });

    it('boxes match the existing constants', () => {
      expect(B().coverBox).toEqual({ widthPx: C().COVER_THUMB_WIDTH, heightPx: C().COVER_THUMB_HEIGHT });
      expect(B().frontCoverBox).toEqual({ widthPx: C().FRONT_COVER_WIDTH, heightPx: C().FRONT_COVER_HEIGHT });
      expect(B().logoBox).toEqual({ widthPx: C().BRANDING_WIDTH, heightPx: C().BRANDING_HEIGHT });
    });

    it('the collage matches the existing constants', () => {
      // 5 x 8 in at 600 DPI, the canvas the bifold has always drawn on.
      expect(B().collageCanvas).toEqual({ widthPx: 5 * C().PDF_DPI, heightPx: 8 * C().PDF_DPI });
      expect(B().coverCounts).toEqual([C().MIN_COVERS_FOR_COLLAGE, 16, C().MAX_COVERS_FOR_COLLAGE]);
      expect(B().defaultCoverCount).toBe(C().MIN_COVERS_FOR_COLLAGE);
      expect(B().extraCoversGrid).toBe(true);
      expect(B().keepsUploadOnCountChange).toBe(false);
      expect(B().starsOnSwitch).toBe(false);
      // The bifold keeps its fixed Masonry columns and Staggered rows.
      expect(B().masonry).toBe(null);
      expect(B().staggered).toBe(null);
      expect(B().wrapDescriptionDefault).toBe(false);
    });

    it('two equal panels per page', () => {
      for (const p of panels(B())) expect(p.widthPx).toBe(PAGE_WIDTH_PX / 2);
    });

    it('the title block fills the panel content width', () => {
      const inner = contentWidth(B(), panel(B(), 'inside-left-panel'));
      expect(B().coverBox.widthPx + B().blockGapPx + B().textColumnPx).toBe(inner);
    });

    // If a later chunk moves these numbers into CSS variables, point the
    // check at the variables instead of dropping it.
    it('matches styles.css', () => {
      expect(cssPx('.panel', 'padding')).toBe(B().panelPaddingPx);
      expect(cssPx('.book-panel', 'padding-bottom')).toBe(B().titleLastPaddingBottomPx);
      expect(cssPx('.cover-uploader', 'width')).toBe(B().coverBox.widthPx);
      expect(cssPx('.cover-uploader', 'height')).toBe(B().coverBox.heightPx);
      expect(cssPx('.list-item', 'min-height')).toBe(B().coverBox.heightPx);
      expect(cssPx('.list-item', 'max-width')).toBe(contentWidth(B(), panel(B(), 'inside-left-panel')));
      expect(cssPx('.list-item', 'gap')).toBe(B().blockGapPx);
      expect(cssPx('.list-item-details', 'width')).toBe(B().textColumnPx);
      expect(cssPx('.qr-code-container', 'width')).toBe(B().logoBox.widthPx);
      expect(cssPx('.qr-code-container', 'height')).toBe(B().qr.blockHeightPx);
      expect(cssPx('.qr-code-container', 'gap')).toBe(B().qr.gapPx);
      expect(cssPx('.qr-code-uploader', 'width')).toBe(B().qr.codePx);
      expect(cssPx('#qr-code-canvas', 'width')).toBe(B().qr.codePx);
      expect(cssPx('.custom-uploader', 'width')).toBe(B().logoBox.widthPx);
      expect(cssPx('.custom-uploader', 'height')).toBe(B().logoBox.heightPx);
      expect(cssPx('#front-cover-uploader', 'width')).toBe(B().frontCoverBox.widthPx);
      expect(cssPx('#front-cover-uploader', 'height')).toBe(B().frontCoverBox.heightPx);
    });

    it('upload hints match the ones index.html shows', () => {
      const html = readFileSync(resolve('index.html'), 'utf-8');
      const hint = ([[w1, h1], [w2, h2]]) => `(${w1} × ${h1} px works, ${w2} × ${h2} px ideal)`;
      expect(html).toContain(hint(B().logoUploadHint));
      expect(html).toContain(hint(B().frontCoverUploadHint));
    });
  });

  describe('tri-fold matches the spec', () => {
    const T = () => FORMATS().trifold;
    const B = () => FORMATS().bifold;

    it('panels are 348 / 354 / 354 outside and 354 / 354 / 348 inside', () => {
      expect(T().pages[0].panels.map((p) => [p.id, p.widthPx, p.role])).toEqual([
        ['flap-panel', 348, 'titles'],
        ['back-cover-panel', 354, 'back'],
        ['front-cover-panel', 354, 'front'],
      ]);
      expect(T().pages[1].panels.map((p) => [p.id, p.widthPx, p.role])).toEqual([
        ['inside-left-panel', 354, 'titles'],
        ['inside-middle-panel', 354, 'titles'],
        ['inside-right-panel', 348, 'titles'],
      ]);
    });

    it('header starts at 20 pt shared, 22 / 17 / 14 per line (measured, decision A29)', () => {
      expect(T().headerSizesPt).toEqual({ simple: 20, lines: [22, 17, 14] });
    });

    it('list text styles: every format names a font the tool offers, for the same boxes and fields (decision A45)', () => {
      const fields = (styles) => Object.entries(styles).map(([key, style]) => [key, Object.keys(style)]);
      const fonts = C().FONTS.map((f) => f.value);
      Object.values(C().FORMATS).forEach(({ listStyles }) => {
        expect(fields(listStyles)).toEqual(fields(B().listStyles));
        Object.values(listStyles).forEach((style) => {
          expect(fonts).toContain(style.font);
          expect(style.sizePt).toBeGreaterThanOrEqual(8);
          expect(style.color).toMatch(/^#[0-9a-f]{6}$/);
          expect([typeof style.bold, typeof style.italic]).toEqual(['boolean', 'boolean']);
        });
      });
      expect(C().LIST_STYLES_CARRIED).toEqual(['font', 'color', 'bold', 'italic']);
    });

    it('Tilted: the tri-fold sizes covers by share of the page, the bifold keeps its patterns (measured, decision A34)', () => {
      expect(T().tiltedCoverShare).toBe(0.6);
      expect(B().tiltedCoverShare).toBeNull();
    });

    it('panel names: flap, back, front cover; inside left, inside middle, inside right', () => {
      expect(panels(T()).map((p) => [p.id, p.name])).toEqual([
        ['flap-panel', 'flap'], ['back-cover-panel', 'back'], ['front-cover-panel', 'front cover'],
        ['inside-left-panel', 'inside left'], ['inside-middle-panel', 'inside middle'], ['inside-right-panel', 'inside right'],
      ]);
      expect(panels(B()).map((p) => [p.id, p.name])).toEqual([
        ['back-cover-panel', 'back cover'], ['front-cover-panel', 'front cover'],
        ['inside-left-panel', 'inside left'], ['inside-right-panel', 'inside right'],
      ]);
    });

    it('the flap and inside right are one panel: same width, 1/16 in narrower', () => {
      expect(panel(T(), 'flap-panel').widthPx).toBe(panel(T(), 'inside-right-panel').widthPx);
      expect(panel(T(), 'inside-left-panel').widthPx - panel(T(), 'flap-panel').widthPx).toBe(96 / 16);
    });

    it('content widths are 306 and 300', () => {
      expect(contentWidth(T(), panel(T(), 'inside-left-panel'))).toBe(306);
      expect(contentWidth(T(), panel(T(), 'flap-panel'))).toBe(300);
    });

    it('4 titles per panel, inside spread first, 18 / 19 / 20', () => {
      expect(T().titlesPerPanel).toBe(4);
      expect(T().titleOrder).toEqual(['inside-left-panel', 'inside-middle-panel', 'inside-right-panel', 'flap-panel', 'back-cover-panel']);
      expect(T().maxBooks).toEqual([20, 19, 18]);
    });

    it('the cover box is the bifold 5:6 box at 86 %, 95 x 114', () => {
      expect(T().coverBox).toEqual({ widthPx: 95, heightPx: 114 });
      expect(T().coverBox.widthPx * 6).toBe(T().coverBox.heightPx * 5);
      expect(Math.round(B().coverBox.widthPx * 0.86)).toBe(T().coverBox.widthPx);
      expect(Math.round(B().coverBox.heightPx * 0.86)).toBe(T().coverBox.heightPx);
      expect(T().textColumnPx).toBe(null);
    });

    it('QR code 120 px, blurb about 172 px; logo 306 x 144', () => {
      expect(T().qr.codePx).toBe(120);
      const inner = contentWidth(T(), panel(T(), 'back-cover-panel'));
      expect(inner - T().qr.codePx - T().qr.gapPx).toBe(172);
      expect(T().logoBox).toEqual({ widthPx: 306, heightPx: 144 });
      expect(T().logoUploadHint).toEqual([[950, 450], [1900, 900]]);
    });

    it('the empty blurb hint is 8 pt on the tri-fold and the blurb size on the bifold (A11)', () => {
      expect(T().qr.placeholderFontPt).toBe(8);
      expect(B().qr.placeholderFontPt).toBe(null);
    });

    it('front cover 306 x 768, canvas 1913 x 4800, counts 15 (default) and 18', () => {
      expect(T().frontCoverBox).toEqual({ widthPx: 306, heightPx: 768 });
      expect(T().frontCoverUploadHint).toEqual([[950, 2400], [1900, 4800]]);
      expect(T().collageCanvas).toEqual({ widthPx: 1913, heightPx: 4800 });
      expect(T().coverCounts).toEqual([15, 18]);
      expect(T().defaultCoverCount).toBe(15);
      expect(T().extraCoversGrid).toBe(false);
      expect(T().keepsUploadOnCountChange).toBe(true);
      expect(T().starsOnSwitch).toBe(true);
      expect(T().masonry).toEqual({ minColumns: 3, maxCost: 0.6, maxBarMove: 0.04 });
      expect(T().staggered).toEqual({ minRows: 4, maxCost: 0.6 });
      expect(T().wrapDescriptionDefault).toBe(true);
    });
  });
});

describe('CONFIG.FIT_WARNING_TOLERANCE_PX', () => {
  it('is a small positive number (subpixel rounding only)', () => {
    expect(typeof CONFIG.FIT_WARNING_TOLERANCE_PX).toBe('number');
    expect(CONFIG.FIT_WARNING_TOLERANCE_PX).toBeGreaterThan(0);
    expect(CONFIG.FIT_WARNING_TOLERANCE_PX).toBeLessThanOrEqual(1);
  });
});

describe('CONFIG.FIT_CHECK_DELAY_MS', () => {
  it('is a short positive delay (the warning must follow typing promptly)', () => {
    expect(Number.isInteger(CONFIG.FIT_CHECK_DELAY_MS)).toBe(true);
    expect(CONFIG.FIT_CHECK_DELAY_MS).toBeGreaterThan(0);
    expect(CONFIG.FIT_CHECK_DELAY_MS).toBeLessThanOrEqual(500);
  });
});

describe('CONFIG drafted lengths', () => {
  it('each format names one of the two lengths', () => {
    const { FORMATS } = globalThis.CONFIG;
    expect(FORMATS.bifold.draftLength).toBe('long');
    expect(FORMATS.trifold.draftLength).toBe('short');
  });

  it('a Quick Add drafting run asks for a few titles at a time, well under a day\'s drafts', () => {
    const { DRAFT_RUN_AT_ONCE: atOnce, DRAFTER_DAILY_LIMIT: perDay, LIST_SLOTS } = globalThis.CONFIG;
    expect(atOnce).toBe(3);
    expect(perDay).toBe(100);
    expect(LIST_SLOTS).toBeLessThan(perDay);
  });

  it('asks for a short one below the long one, in keys of its own', () => {
    const { DRAFTER_DEFAULTS: long, DRAFTER_SHORT_TARGET: short } = globalThis.CONFIG;
    expect(Object.keys(short)).toEqual(['SHORT_TARGET_WORDS_MIN', 'SHORT_TARGET_WORDS_MAX']);
    expect(short.SHORT_TARGET_WORDS_MIN).toBeLessThan(short.SHORT_TARGET_WORDS_MAX);
    expect(short.SHORT_TARGET_WORDS_MAX).toBeLessThanOrEqual(long.TARGET_WORDS_MIN);
    Object.keys(short).forEach(key => expect(long).not.toHaveProperty(key));
  });
});
