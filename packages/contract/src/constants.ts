// Values more than one unit reads: the session process, the board page, the hooks and the mod. No
// unit defines its own.

/** `collect`'s longest wait before it returns the outcome `open`. */
export const COLLECT_MAX_WAIT_MS = 20 * 60 * 1000;

/** How often a waiting `collect` sends progress when the request carries a progress token. */
export const COLLECT_PROGRESS_INTERVAL_MS = 60 * 1000;

/** The longest text a tool result holds; a longer `collect` result is paged. */
export const RESULT_MAX_CHARS = 30_000;

/** The longest `isError` text of a tool result. */
export const ERROR_TEXT_MAX_CHARS = 4_000;

/** Where a derived title is cut. */
export const TITLE_MAX_CHARS = 80;

/** The longest title an ask may carry. */
export const ASK_TITLE_MAX_CHARS = 256;

/**
 * The longest JSON text of one item. An item is opaque to Askstage until the page contract defines
 * it. With `ANSWER_VALUE_MAX_CHARS` and the result's other fields, the bound keeps every `fetch`
 * result, which holds an item and its answer, under the result limit.
 */
export const ITEM_MAX_CHARS = 12_000;

/** The most items an ask holds. */
export const ITEMS_MAX = 100;

/**
 * The longest JSON text of an answer's value. With the event's other fields, an answer event stays
 * well under the result limit, so `collect` never meets an event it cannot return.
 */
export const ANSWER_VALUE_MAX_CHARS = 12_000;

/** The longest one-line summary a page may give with an answer. */
export const SUMMARY_MAX_CHARS = 200;

/** The longest note of a decline, follow-up text or agent reply. */
export const NOTE_MAX_CHARS = 2_000;

/**
 * The most replies a board shows on an item, its latest: with the other bounds, it keeps a board's
 * state message finite.
 */
export const REPLIES_MAX = 10;

/** The deepest nesting of an item or an answer's value. */
export const JSON_MAX_DEPTH = 32;

/** The most actions one `update` takes. */
export const UPDATE_ACTIONS_MAX = 50;

/** The board listener's default ports, tried in order. */
export const BOARD_PORT_RANGE = { first: 47300, last: 47399 } as const;

/** The only interface the board listener binds, and the host of every board link. */
export const BOARD_HOST = "127.0.0.1";

/** A board token's least strength. */
export const BOARD_TOKEN_MIN_BITS = 128;

/** The random bytes of a token, written as 22 base64url characters. */
export const BOARD_TOKEN_BYTES = 16;

/** What a token looks like on the wire: base64url, at least 128 bits. */
export const BOARD_TOKEN_PATTERN = "^[A-Za-z0-9_-]{22,}$";

/** The longest token a `connect` message may carry, so a receiver never reads an unbounded one. */
export const BOARD_TOKEN_MAX_CHARS = 256;

/** The largest message a board page may send. */
export const BOARD_MESSAGE_MAX_BYTES = 64 * 1024;

/**
 * The WebSocket close codes `board-host` sends, each right after the message it is named for: 4000
 * plus the HTTP status that says the same. After any of them the board page does not reconnect on
 * its own; after any other close (a drop, the process ending) it reconnects with backoff.
 */
export const BOARD_CLOSE_CODES = {
  /** After `refused` on a socket whose `connect` was not accepted. */
  refused: 4403,
  /** After `moved`: another tab holds the board. */
  moved: 4409,
  /** After `discarded`: the board stays readable and accepts no answer. */
  discarded: 4410,
} as const;

export type BoardCloseCode = (typeof BOARD_CLOSE_CODES)[keyof typeof BOARD_CLOSE_CODES];

/** The longest `detail` of a board-protocol refusal; `board-host` cuts a longer one. */
export const REFUSAL_DETAIL_MAX_CHARS = 1_000;

/**
 * A time as the board stamps it: RFC 3339 in UTC, `Z` and `T` in capitals, each field within its
 * range, with an optional fraction of a second. A pattern cannot see an impossible day such as
 * February 30: `ask-core` refuses one.
 */
export const UTC_TIME_PATTERN =
  "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?Z$";

/** Ask and item IDs the agent chooses. */
export const ID_PATTERN = "^[A-Za-z0-9_-]{1,64}$";

/**
 * The longest agent name and expected user the input accepts, and the longest `who` an event
 * carries: a longer git user or login name is cut to it.
 */
export const NAME_MAX_CHARS = 256;

/** An epoch: the session process's random scope of ask IDs and cursors. */
export const EPOCH_PATTERN = "^[a-z0-9]{4,16}$";

/** A cursor, exactly `<epoch>.<seq>`. */
export const CURSOR_PATTERN = "^[a-z0-9]{4,16}\\.(0|[1-9][0-9]{0,15})$";

/** The most asks one `collect` takes. */
export const COLLECT_ASKS_MAX = 40;

/**
 * How long ask-core waits, after the last live board of an ask closes, for a board to connect
 * before it discards the ask: over the 90 s floor of any board liveness timeout, since a hidden
 * Chrome tab runs its timers once a minute.
 */
export const GRACE_PERIOD_MS = 120_000;
