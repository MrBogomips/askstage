// The one-line rule of the page contract (section 3): a text the shell shows beside its own words
// holds nothing that does not show or that changes how the rest reads, and something that shows.
// The session process is the judge; the shell holds the same rule to spell out what a page hands
// over.

/**
 * Code points that do not show, or that change how the text around them reads: the controls (C0,
 * DEL, C1), the format characters (direction controls, zero-width characters, tag characters), the
 * line and paragraph separators, lone surrogates, private use, and every default-ignorable code
 * point.
 */
export const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}]/u;

/** The same, matched everywhere: what the value view spells out. */
export const HIDDEN_ALL = new RegExp(HIDDEN.source, "gu");

/** Set aside before the rule: the zero-width non-joiner and joiner and the emoji variation selector. */
const NEEDED = /\u200c|\u200d|\ufe0f/g;

/** Letters or symbols by category that show nothing. */
const BLANK = /[ᅟᅠ⠀ㅤﾠ￼\u{1d159}]/gu;

/**
 * The same characters as a pattern with no state, to test one text against: `BLANK` is global, so
 * its `test` remembers where it stopped. Built from `BLANK`'s own source, so there is one list.
 */
export const BLANK_ONE = new RegExp(BLANK.source, "u");

/** Something to see: a letter, a number, a punctuation mark or a symbol. */
const SHOWS = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** A text of 1 to `maxChars` UTF-16 code units. */
export const isText = (value: unknown, maxChars: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= maxChars;

/** One line of 1 to `maxChars` characters: nothing hidden in it, and something to see. */
export const isOneLine = (value: unknown, maxChars: number): value is string => {
  if (!isText(value, maxChars)) return false;
  const rest = value.replace(NEEDED, "");
  return !HIDDEN.test(rest) && SHOWS.test(rest.replace(BLANK, ""));
};

/**
 * The text with each code point that does not show written out as `⟨U+XXXX⟩`, and each line break
 * as `⟨U+000A⟩`: what the value view shows, so that the user reads what the agent will receive.
 */
export const spelledOut = (text: string): string =>
  text.replace(
    HIDDEN_ALL,
    (char) => `⟨U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}⟩`,
  );
