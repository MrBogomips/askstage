// The board in a narrow or short window (EXPERIENCE.md, section 1, "A narrow or short window";
// docs/shell-seams.md, Layout rule): the widths where it changes, whether the chat shows in place of
// the main area, whether the thread holds what the user has not seen, and the list's form. Pure:
// the DOM-bound part is in `chat-panel.ts` and `board-extras.ts`.

import type { ThreadItem } from "./chat-model.ts";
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
  /** Narrow or short: the controls are 36 px, the title row and the strip are one line. */
  compact: `${below("width", LIST_STRIP_UNDER_PX)}, ${below("height", SHORT_UNDER_PX)}`,
} as const;

/** The form to show: the strip in a window narrower than the list can have, else what is kept. */
export const narrowForm = (form: ListForm, narrow: boolean): ListForm => (narrow ? "strip" : form);

export type ChatEvent = "toggle" | "escape" | "ask-change" | "window";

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
      return false;
    case "ask-change":
      return true;
    case "window":
      return open;
  }
};

/** The agent's messages in the thread: the user's own are never news to the user. */
export const agentMessages = (thread: readonly ThreadItem[]): number =>
  thread.filter((item) => item.from === "agent").length;

/** How many of the agent's messages the user has seen, and whether more came since. */
export type ChatSeen = { readonly seen: number | undefined; readonly unread: boolean };

/**
 * What the user has seen of the thread once it holds `count` agent messages. The thread as first
 * drawn is the baseline; what comes while the chat is out of view is unread until it shows.
 */
export const seenAfter = (was: ChatSeen, count: number, inView: boolean): ChatSeen => {
  if (was.seen === undefined || inView || count < was.seen) return { seen: count, unread: false };
  return count > was.seen ? { seen: was.seen, unread: true } : was;
};
