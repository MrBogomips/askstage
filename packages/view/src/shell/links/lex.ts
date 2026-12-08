// The bound on the Markdown view's work (threat model, T-16, R-13). A file is the agent's text and
// may be built to make the parser run for minutes; two guards of the view's own keep that work
// small, with no worker and no change to the board page's policy:
//
// - before lexing, a file whose nesting the builder would not draw anyway, or whose block pass would
//   run for long, is shown unformatted (`tooNested`: the indentation and the markers of a line, the
//   lines of a run, the plain lines of a list item);
// - the inline pass is the view's own loop over the lexer's queue: an item longer than the cap is
//   not lexed and stands as its own text, and so does every item left once the pass has used its
//   budget.
//
// Only the parser's lexer is used, and `lex` below does what its `lex` method does.

import { Lexer, type Token } from "marked";

/** A line that starts with more columns of blanks than this (a tab counts as 4) is nesting not drawn. */
export const MAX_INDENT_COLUMNS = 128;

/**
 * A line that starts with more container markers than this (`>`, a list bullet or a list number,
 * with blanks between them) is nesting not drawn: each marker opens a level.
 */
export const MAX_LINE_MARKERS = 32;

/** An inline item longer than this is not lexed. */
export const MAX_INLINE_CHARS = 16 * 1024;

/** The inline pass's budget: after it, every remaining item stands as its text. */
export const INLINE_BUDGET_MS = 1_500;

/**
 * More consecutive lines than this, no blank line among them, are a run the block pass would not
 * return from. A paragraph, a block quotation, a table's body, a definition's title and a setext
 * heading are each matched by one regular expression that loops once per line; measured under
 * Bun (JavaScriptCore, Safari's engine) it is linear to 65,536 lines for a quotation and to 131,072
 * for a paragraph, and past that it does not return in minutes. A tenth of the nearest of them.
 */
export const MAX_RUN_LINES = 10_000;

/**
 * The most the plain lines of list items may add up to, counting each run of them as its length
 * squared: 2,000 lines in one run, or 400 runs of 100. The parser joins the plain lines of an item's
 * text one by one onto a string it reads again at each, so a run costs the square of its length
 * (measured under Bun: 2,000 lines 190 ms, 3,000 lines 1.1 s, 4,000 lines 4 s; under V8 8,000
 * lines 0.3 s), and the runs of one file add up: 47 ms for each 1,000,000 of this sum, so the cap
 * is about 190 ms.
 */
export const MAX_ITEM_RUN_WORK = 4_000_000;

const TAB_COLUMNS = 4;

const isBlank = (code: number): boolean => code === 32 || code === 9;

const isDigit = (code: number): boolean => code >= 48 && code <= 57;

const GREATER_THAN = 62;

/**
 * How many characters a container marker takes at `at`, or none: `>`, a bullet (`-`, `*` or `+`)
 * or a number with its `.` or `)`, the last two only when a blank follows, as the parser reads them.
 */
const markerAt = (text: string, at: number): number => {
  const code = text.charCodeAt(at);
  if (code === GREATER_THAN) return 1;
  const blank = (index: number) => isBlank(text.charCodeAt(index));
  if ((code === 45 || code === 42 || code === 43) && blank(at + 1)) return 1;
  let end = at;
  while (end < text.length && end - at < 10 && isDigit(text.charCodeAt(end))) end += 1;
  const closer = text.charCodeAt(end);
  if (end > at && (closer === 46 || closer === 41) && blank(end + 1)) return end + 1 - at;
  return 0;
};

/**
 * What the pass over the lines keeps of the list items: whether one may be open, the indentation of
 * the outermost one's marker, the length of the run of plain lines now going on and the sum of the
 * squares of those before it.
 */
type Items = { open: boolean; base: number; run: number; work: number };

/**
 * Whether the file is one the block pass would not return from, or one whose nesting the builder
 * would not draw. One pass over the lines, with no backtracking, and nothing it holds is parsed:
 *
 * - a line that starts with more than `MAX_INDENT_COLUMNS` columns of blanks, or with more than
 *   `MAX_LINE_MARKERS` container markers (`>`, a bullet, a number), blanks allowed between them;
 * - more than `MAX_RUN_LINES` consecutive lines with no blank line (a line of blanks is blank; one
 *   that holds only `>` is not);
 * - plain lines of a list item adding up to more than `MAX_ITEM_RUN_WORK` (`Items`). A bullet or a
 *   number line opens an item and ends the run; an item is open from its marker until, after a blank
 *   line, a line that is no marker starts at the marker's indentation or before it; the plain lines
 *   are every other line of the item, a quotation's, a table's or a code's too, so a file that
 *   counts too many is only refused more than the parser would be slow.
 *
 * A line ends at `\n`, at `\r` or at `\r\n`, as the parser reads the text after it has made every
 * ending `\n`.
 */
export const tooNested = (text: string): boolean => {
  const length = text.length;
  const items: Items = { open: false, base: 0, run: 0, work: 0 };
  let run = 0;
  let afterBlank = false;
  let at = 0;
  while (at < length) {
    let columns = 0;
    while (at < length && isBlank(text.charCodeAt(at))) {
      columns += text.charCodeAt(at) === 9 ? TAB_COLUMNS : 1;
      at += 1;
    }
    if (columns > MAX_INDENT_COLUMNS) return true;
    const content = at;
    let markers = 0;
    let listMarker = false;
    for (let size = markerAt(text, at); size > 0; size = markerAt(text, at)) {
      markers += 1;
      if (markers > MAX_LINE_MARKERS) return true;
      if (text.charCodeAt(at) !== GREATER_THAN) listMarker = true;
      at += size;
      while (at < length && isBlank(text.charCodeAt(at))) at += 1;
    }
    // The rest of the line: to its end, whether `\n`, `\r` or `\r\n` ends it.
    while (at < length && text.charCodeAt(at) !== 10 && text.charCodeAt(at) !== 13) at += 1;
    const blank = at === length ? content === length : at === content;
    if (text.charCodeAt(at) === 13 && text.charCodeAt(at + 1) === 10) at += 1;
    at += 1;
    if (blank) {
      run = 0;
      afterBlank = true;
      items.work += items.run * items.run;
      items.run = 0;
      continue;
    }
    run += 1;
    if (run > MAX_RUN_LINES) return true;
    if (itemWorkTooBig(items, listMarker, columns, afterBlank)) return true;
    afterBlank = false;
  }
  return false;
};

/**
 * Takes one line that is not blank into `items`, and says whether the plain lines of the items now
 * add up to more than `MAX_ITEM_RUN_WORK`.
 */
const itemWorkTooBig = (
  items: Items,
  listMarker: boolean,
  columns: number,
  afterBlank: boolean,
): boolean => {
  if (listMarker) {
    items.work += items.run * items.run;
    items.run = 0;
    if (!items.open || columns <= items.base) {
      items.open = true;
      items.base = columns;
    }
    return false;
  }
  if (!items.open) return false;
  if (afterBlank && columns <= items.base) {
    items.open = false;
    return false;
  }
  items.run += 1;
  return items.work + items.run * items.run > MAX_ITEM_RUN_WORK;
};

export type Bounded = {
  readonly tokens: Token[];
  /** Whether some inline item stands as its text because of the caps. */
  readonly trimmed: boolean;
};

// An item that was not lexed: its source as one text token. The builder reads a text token's text
// with `&amp;`, `&lt;` and the like resolved, so the ampersands are written as references and the
// source shows as it was written.
const asText = (source: string): Token => ({
  type: "text",
  raw: source,
  text: source.replaceAll("&", "&amp;"),
});

/**
 * What the lexer's `lex` method does, `blockTokens` then `inlineTokens` for each item of the
 * queue, with the inline pass bounded: an item over `MAX_INLINE_CHARS`, and every item once the pass
 * has used `INLINE_BUDGET_MS` by `now`, gets one text token holding its source.
 */
export const boundedLex = (text: string, now: () => number): Bounded => {
  const lexer = new Lexer({ gfm: true });
  // The lexer's own first step: every line ending is `\n`.
  lexer.blockTokens(text.replace(/\r\n|\r/g, "\n"), lexer.tokens);
  const started = now();
  let spent = false;
  let trimmed = false;
  for (let at = 0; at < lexer.inlineQueue.length; at += 1) {
    const item = lexer.inlineQueue[at];
    if (item === undefined) continue;
    if (!spent && now() - started > INLINE_BUDGET_MS) spent = true;
    if (spent || item.src.length > MAX_INLINE_CHARS) {
      item.tokens.push(asText(item.src));
      trimmed = true;
      continue;
    }
    lexer.state.inRawBlock = false;
    lexer.inlineTokens(item.src, item.tokens);
  }
  lexer.inlineQueue = [];
  return { tokens: lexer.tokens, trimmed };
};
