// The chat's parts as elements, built apart from the column that patches them (EXPERIENCE.md,
// section 1, "Chat"; docs/shell-seams.md, section 2): a message, the empty thread, the composer's
// foot and the row that names the question a change request is about. What the agent or the user
// wrote goes in as text, in a `bdi` (threat model, T-10). The demo page draws the same parts.

import { authorOf, type ThreadItem } from "./chat-model.ts";
import { el, theirs } from "./dom.ts";
import { icon } from "./icon.ts";

/** What a user's message says while the agent has not read it. */
export const UNREAD_TEXT = "Not read by the agent yet";

const unreadMark = (): HTMLElement =>
  el("span", { "data-shell": "msg-unread", class: "as-msg-unread", hidden: "" }, UNREAD_TEXT);

/**
 * A message: its author's label, then its text, with nothing between them (a blank there is the
 * first character of the text, since a message keeps its line breaks).
 */
export const messageNode = (
  item: ThreadItem,
  numberOf: (questionId: string) => number | undefined,
): HTMLLIElement =>
  el(
    "li",
    {
      "data-shell": "msg",
      class: "as-msg",
      "data-from": item.from,
      "data-question": item.questionId,
      ...(item.change === true ? { "data-change": "" } : {}),
      ...(item.closing === true ? { "data-closing": "" } : {}),
    },
    el("span", { "data-shell": "msg-author", class: "as-msg-author" }, authorOf(item, numberOf)),
    theirs(item.text),
    ...(item.from === "user" ? [unreadMark()] : []),
  );

/** What an empty thread says: what the chat is for. */
export const threadEmptyNode = (): HTMLLIElement =>
  el(
    "li",
    { "data-shell": "thread-empty", class: "as-thread-empty" },
    "Ask the agent about a question, or tell it what to change.",
  );

/** The composer's foot: the hint in two lines, and Send, an outlined button of its own. */
export const composerFoot = (): {
  readonly element: HTMLDivElement;
  readonly send: HTMLButtonElement;
} => {
  const send = el(
    "button",
    { type: "submit", "data-shell": "composer-send", class: "as-btn" },
    el("span", {}, "Send"),
    icon("send"),
  );
  const hint = el(
    "span",
    { "data-shell": "composer-hint", class: "as-composer-hint" },
    el("span", {}, "Enter to send"),
    el("span", {}, "Shift+Enter for a new line"),
  );
  return {
    element: el("div", { "data-shell": "composer-foot", class: "as-composer-foot" }, hint, send),
    send,
  };
};

/** The row above the box: the question a request is about, and Cancel. Hidden until bound. */
export const targetRow = (): {
  readonly element: HTMLElement;
  readonly text: HTMLElement;
  readonly clear: HTMLButtonElement;
  readonly say: (words: string) => void;
} => {
  const words = el("span", {});
  const text = el("span", { "data-shell": "composer-target-text", class: "as-target-mark" });
  text.append(icon("change", "s"), words);
  const clear = el(
    "button",
    { type: "button", "data-shell": "composer-clear", class: "as-btn as-quiet as-target-cancel" },
    "Cancel",
  );
  const element = el("p", { "data-shell": "composer-target", class: "as-target-row" }, text, clear);
  element.hidden = true;
  return {
    element,
    text,
    clear,
    say: (said) => {
      words.textContent = said;
    },
  };
};
