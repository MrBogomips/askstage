// The board in a narrow or short window (EXPERIENCE.md, section 1, "A narrow or short window";
// docs/shell-seams.md, Layout rule): the widths where it changes, whether the chat shows in place of
// the main area, whether the thread holds what the user has not seen, and the list's form. Pure:
// the DOM-bound part is in `chat-panel.ts` and `board-extras.ts`.

import { type ThreadItem, threadKeys } from "./chat-model.ts";
import type { ListForm } from "./list-form.ts";

/** Under this many px wide the chat is not a column. */
export const CHAT_UNDER_PX = 700;
/** Under this many px wide the list is the strip, whatever is kept. */
export const LIST_STRIP_UNDER_PX = 480;
/** Under this many px high, or under `LIST_STRIP_UNDER_PX` wide, the board is compact. */
export const SHORT_UNDER_PX = 520;

/** A width or height below a size: the size itself belongs to the side that has room. */
const below = (axis: "width" | "height", px: number): string =>
  `(max-${axis}: ${(px - 0.02).toFixed(2)}px)`;

/**
 * The media queries of the script. `board.css` writes the same numbers: a test reads both, so the
 * style sheet and the script never part.
 */
export const mediaQueries = {
  chat: below("width", CHAT_UNDER_PX),
  listStrip: below("width", LIST_STRIP_UNDER_PX),
  short: below("height", SHORT_UNDER_PX),
  /** Narrow or short: the controls are 36 px and the strip is one row. */
  compact: `${below("width", LIST_STRIP_UNDER_PX)}, ${below("height", SHORT_UNDER_PX)}`,
} as const;

/** The form to show: the strip in a window narrower than the list can have, else what is kept. */
export const narrowForm = (form: ListForm, narrow: boolean): ListForm => (narrow ? "strip" : form);

/**
 * Where the agent's status stands: at the head of the chat while the chat is a column; where the
 * chat is behind its button, in the header's second row, so that it is not out of view.
 */
export const statusStandsIn = (narrow: boolean): "chat-status" | "header-slot" =>
  narrow ? "header-slot" : "chat-status";

export type ChatEvent =
  | "toggle"
  | "escape"
  | "ask-change"
  | "window"
  | "main-speaks"
  | "send-all"
  | "ended";

/**
 * Whether the chat shows in place of the main area after an event. Only a narrow window has the
 * chat out of the side; a wide one never keeps it open, and a window that changes keeps what is.
 */
export const chatOpenAfter = (open: boolean, event: ChatEvent, narrow: boolean): boolean => {
  if (!narrow) return false;
  switch (event) {
    case "toggle":
      return !open;
    case "escape":
    case "main-speaks":
    case "send-all":
    case "ended":
      return false;
    case "ask-change":
      return true;
    case "window":
      return open;
  }
};

/**
 * A key for each of the agent's messages in the thread: the user's own are never news to the user.
 * The keys are the thread's own (`threadKeys`), so a message keeps its key while the window of 50
 * slides.
 */
export const agentKeys = (thread: readonly ThreadItem[]): readonly string[] =>
  threadKeys(thread).filter((_, index) => thread[index]?.from === "agent");

/** The agent's messages the thread held when last drawn, and whether one came unseen since. */
export type ChatSeen = { readonly keys: readonly string[] | undefined; readonly unread: boolean };

/**
 * What the user has seen of the thread once it holds the agent's messages `keys`. The thread as
 * first drawn is the baseline; a message that comes while the chat is out of view is unread until
 * the chat shows. A message is told by its key, never by a count: the window slides, and its length
 * stays the same when one message comes as another leaves.
 */
export const seenAfter = (was: ChatSeen, keys: readonly string[], inView: boolean): ChatSeen => {
  if (was.keys === undefined || inView) return { keys, unread: false };
  const had = new Set(was.keys);
  return { keys, unread: was.unread || keys.some((key) => !had.has(key)) };
};
