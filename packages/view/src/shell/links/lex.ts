// The bound on the Markdown view's work (threat model, T-16, R-13). A file is the agent's text and
// may be built to make the parser run for minutes; two guards of the view's own keep that work
// small, with no worker and no change to the board page's policy:
//
// - before lexing, a file whose nesting the builder would not draw anyway is shown unformatted;
// - the inline pass is the view's own loop over the lexer's queue: an item longer than the cap is
//   not lexed and stands as its own text, and so does every item left once the pass has used its
//   budget.
//
// Only the parser's lexer is used, and `lex` below does what its `lex` method does.

import { Lexer, type Token } from "marked";

/** A line that starts with more columns of blanks than this (a tab counts as 4) is nesting not drawn. */
export const MAX_INDENT_COLUMNS = 128;

/** A line that starts with more quotation markers than this is nesting not drawn. */
export const MAX_QUOTE_MARKERS = 32;

/** An inline item longer than this is not lexed. */
export const MAX_INLINE_CHARS = 16 * 1024;

/** The inline pass's budget: after it, every remaining item stands as its text. */
export const INLINE_BUDGET_MS = 1_500;

const TAB_COLUMNS = 4;

const isBlank = (code: number): boolean => code === 32 || code === 9;

/**
 * Whether some line starts with more than `MAX_INDENT_COLUMNS` columns of blanks, or with more than
 * `MAX_QUOTE_MARKERS` quotation markers (`>`, with blanks allowed between them). One pass over the
 * text, with no backtracking.
 */
export const tooNested = (text: string): boolean => {
  const length = text.length;
  let at = 0;
  while (at < length) {
    let columns = 0;
    while (at < length && isBlank(text.charCodeAt(at))) {
      columns += text.charCodeAt(at) === 9 ? TAB_COLUMNS : 1;
      at += 1;
    }
    if (columns > MAX_INDENT_COLUMNS) return true;
    let markers = 0;
    while (at < length && text.charCodeAt(at) === 62) {
      markers += 1;
      at += 1;
      while (at < length && isBlank(text.charCodeAt(at))) at += 1;
    }
    if (markers > MAX_QUOTE_MARKERS) return true;
    // The rest of the line: to its end, whether `\n` or `\r` ends it.
    while (at < length && text.charCodeAt(at) !== 10 && text.charCodeAt(at) !== 13) at += 1;
    at += 1;
  }
  return false;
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
