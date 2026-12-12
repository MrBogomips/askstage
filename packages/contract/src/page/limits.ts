// The limits of the page contract (docs/page-contract.md, sections 3, 5.2, 6 and 9). Sizes in
// characters count UTF-16 code units, as `length` gives them; a size of JSON text counts every
// character of `JSON.stringify(...)`. A limit can be raised without breaking a page and never
// lowered.

/** The contract's major version: the `askstage` of every message between page and shell. */
export const PAGE_CONTRACT_VERSION = 1;

export const PAGE_LIMITS = {
  /** Questions in an ask. */
  questions: 100,
  /** Pages in an ask. */
  pages: 50,
  /** Characters of a question's declaration as JSON text: it travels whole in one tool result. */
  questionChars: 12_000,
  /** A question's title, an ask's title, an option's label, a summary. */
  titleChars: 200,
  /** A topic and an agent name. */
  topicChars: 80,
  /** A plain question's text and an option's description. */
  plainTextChars: 4_000,
  /** Options of a plain question. */
  options: 20,
  /** An option's label. */
  optionChars: 200,
  /** An answer's summary. */
  summaryChars: 200,
  /** Characters of an answer's value as JSON text. */
  valueChars: 12_000,
  /** Levels of nesting of an answer's value. */
  valueDepth: 32,
  /** A chat message of the user, a reply of the agent. */
  chatChars: 2_000,
  /** The note that goes with a Send (board protocol 1.9). */
  noteChars: 2_000,
  /** The activity line. */
  activityChars: 120,
  /** The agent's reason for closing, and the user's for declining. */
  reasonChars: 500,
  /** Actions of one `update`. */
  actions: 50,
  /** Characters of a page's `file`. */
  fileChars: 255,
  /** Bytes of a page file. */
  pageBytes: 2 * 1024 * 1024,
  /** Links of the ask (added in 1.2). */
  askLinks: 20,
  /** Links of one question (added in 1.2); they count inside its `questionChars`. */
  questionLinks: 10,
  /** A link's name. */
  linkNameChars: 120,
  /** A link's web address. */
  linkUrlChars: 2_000,
  /** A link's file path. */
  linkFileChars: 512,
  /** The largest width or height, in CSS pixels, of a page's `size` message (added in 1.11). */
  sizeMax: 100_000,
} as const;

/**
 * The most bytes of a linked Markdown file the shell's built-in view reads. Informative, not
 * frozen (page contract, sections 1 and 3.1): the shell's own, which may change without a new
 * version.
 */
export const LINK_VIEW_BYTES = 512 * 1024;

/**
 * The most lines a citation's range may span, `:12-25` being 14 (added in 1.4): a citation names a
 * passage, and a longer one is the whole file.
 */
export const LINK_LINES_SPAN = 500;

/** The largest line number a citation may name. */
export const LINK_LINE_MAX = 1_000_000;

/**
 * The most characters (UTF-16 code units) of a source file the shell draws in its ink (informative:
 * the shell's own); a longer file is shown as plain text, and so is a line over `CODE_LINE_CHARS`.
 */
export const CODE_COLOUR_CHARS = 200_000;

/** The longest line of a source file the shell colours (informative: the shell's own). */
export const CODE_LINE_CHARS = 2_000;

/**
 * The most documents in a row the Markdown view follows from a declared link: the length of a
 * request's `via` (board protocol 1.4, Issue #124).
 */
export const LINK_FOLLOW_DEPTH = 8;

/** The most characters (code points) of a target as a document writes it, in a `via` or a `picture`. */
export const LINK_TARGET_CHARS = 1024;

/** The most bytes of a picture the session process reads for the view. */
export const LINK_PICTURE_BYTES = 2 * 1024 * 1024;

/** The most pixels on a side the header of a picture may declare. */
export const LINK_PICTURE_SIDE = 8192;

/** The most pixels in all, width times height, the header of a picture may declare. */
export const LINK_PICTURE_PIXELS = 16_000_000;

/** The most pictures the shell asks for in one document (informative: the shell's own). */
export const LINK_PICTURES_PER_DOCUMENT = 32;

/** The most bytes of pictures the shell asks for in one document (informative: the shell's own). */
export const LINK_PICTURES_BYTES = 16 * 1024 * 1024;

/**
 * The most pixels, width times height added up, of the pictures the shell draws in one document
 * (informative: the shell's own). A picture that would pass it is not drawn.
 */
export const LINK_PICTURES_PIXELS = 64_000_000;

/** The folder page files are read from, under the project root. */
export const PAGES_FOLDER = ".askstage/pages";

/** The folder snapshots are written to, under the project root. */
export const SNAPSHOTS_FOLDER = ".askstage/snapshots";

/** How long a page's ticket lives unused (informative in the contract). */
export const PAGE_TICKET_LIFETIME_MS = 60_000;

/** A page ticket on the wire: 16 random bytes as base64url. */
export const PAGE_TICKET_PATTERN = "^[A-Za-z0-9_-]{22}$";
