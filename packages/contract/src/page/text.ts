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

/** Something to see in a text: a letter, a number, a punctuation mark or a symbol. */
export const showsSomething = (value: string): boolean =>
  SHOWS.test(value.replace(NEEDED, "").replace(BLANK, ""));

const EMOJI = String.raw`[\p{Extended_Pictographic}\p{Emoji_Modifier}]`;

/**
 * What belongs to an emoji and carries no text: the variation selector after one (or before a
 * keycap's mark), the joiner between two emoji, and the tag sequence of a subdivision flag (England,
 * Scotland, Wales: exactly their three tag sequences after a black flag, U+1F3F4; a made-up one could
 * spell words). Anywhere else they would carry hidden text, so a text that lets them pass inside an
 * emoji strips only these matches before it looks for what does not show. Matched everywhere.
 */
export const EMOJI_JOINS = new RegExp(
  String.raw`(?<=${EMOJI})\uFE0F|(?<=[#*0-9])\uFE0F(?=\u20E3)|(?<=${EMOJI}\uFE0F?)\u200D(?=${EMOJI})|(?<=\u{1F3F4})\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`,
  "gu",
);

/** A text of 1 to `maxChars` UTF-16 code units. */
export const isText = (value: unknown, maxChars: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= maxChars;

/** One line of 1 to `maxChars` characters: nothing hidden in it, and something to see. */
export const isOneLine = (value: unknown, maxChars: number): value is string => {
  if (!isText(value, maxChars)) return false;
  return !HIDDEN.test(value.replace(NEEDED, "")) && showsSomething(value);
};

/** The line break and the tab, which a text of the user's may hold and which do not show. */
const USER_SPACE = /[\n\t]/g;

/**
 * The characters of a text of the user's own (a note, a chat message, a decline reason) that do not
 * show, each once, in the order they first appear: what `userTextProblem` refuses for, so that the
 * shell can name them. The joiner and the variation selector count only outside an emoji
 * (`EMOJI_JOINS`, applied to the text as written: a line break or a tab beside one does not make it
 * belong to an emoji); a line break and a tab never count.
 */
export const hiddenInText = (value: string): readonly string[] => [
  ...new Set(value.replace(EMOJI_JOINS, "").replace(USER_SPACE, "").match(HIDDEN_ALL) ?? []),
];

/**
 * The first problem of a text the user wrote for the agent, as a sentence, or none: 1 to `maxChars`
 * UTF-16 code units, no character that does not show or that changes how the rest reads (a line
 * break and a tab are kept; so are the joiner and the variation selector inside an emoji, and only
 * there), and something that shows. `what` names the text in the sentence ("a note", "a message",
 * "a reason"). One rule for every text the user hands the agent; the session process is the judge.
 */
export const userTextProblem = (
  value: unknown,
  maxChars: number,
  what: string,
): string | undefined => {
  if (!isText(value, maxChars)) return `${what} is 1 to ${maxChars} characters`;
  if (hiddenInText(value).length > 0) {
    return `${what} holds a character that does not show or that reorders the text`;
  }
  return showsSomething(value) ? undefined : `${what} holds nothing that shows`;
};

/** The note that goes with a Send, held to the rule of `userTextProblem`. */
export const noteProblem = (value: unknown, maxChars: number): string | undefined =>
  userTextProblem(value, maxChars, "a note");

/**
 * The text with each code point that does not show written out as `⟨U+XXXX⟩`, and each line break
 * as `⟨U+000A⟩`: what the value view shows, so that the user reads what the agent will receive.
 */
export const spelledOut = (text: string): string =>
  text.replace(
    HIDDEN_ALL,
    (char) => `⟨U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}⟩`,
  );
