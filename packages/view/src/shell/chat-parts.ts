// The chat's parts as elements, built apart from the column that patches them (EXPERIENCE.md,
// section 1, "Chat"; docs/shell-seams.md, section 2): a message, the empty thread, the composer's
// foot and the row that names the question a change request is about. What the agent or the user
// wrote goes in as text, in a `bdi` (threat model, T-10). The demo page draws the same parts.

import { authorOf, type ThreadItem, targetWords } from "./chat-model.ts";
import { el, theirs } from "./dom.ts";
import { icon } from "./icon.ts";
import { aboutLineOf } from "./links/about-model.ts";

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
    // A message about a file says which, and shows the passage the user selected (Issue #197).
    ...aboutNodes(item),
    theirs(item.text),
    ...(item.from === "user" ? [unreadMark()] : []),
  );

/** What a message about a file says before its text: the reference, and the passage if one was selected. */
const aboutNodes = (item: ThreadItem): readonly Node[] => {
  if (item.about === undefined) return [];
  return [
    el(
      "span",
      { "data-shell": "msg-about", class: "as-msg-about" },
      theirs(aboutLineOf(item.about)),
    ),
    ...(item.about.quote === undefined
      ? []
      : [
          el(
            "span",
            { "data-shell": "msg-quote", class: "as-msg-quote" },
            theirs(item.about.quote),
          ),
        ]),
  ];
};

/** What an empty thread says: what the chat is for. */
export const threadEmptyNode = (): HTMLLIElement =>
  el(
    "li",
    { "data-shell": "thread-empty", class: "as-thread-empty" },
    "Ask the agent about a question, or tell it what to change.",
  );

/**
 * The composer's foot: "Ask changes" before Send, then the hint on a line of its own. Send is an
 * outlined button; "Ask changes" is pressed while a note is bound to a question.
 */
export const composerFoot = (): {
  readonly element: HTMLDivElement;
  readonly send: HTMLButtonElement;
  readonly ask: HTMLButtonElement;
} => {
  const send = el(
    "button",
    { type: "submit", "data-shell": "composer-send", class: "as-btn" },
    el("span", {}, "Send"),
    icon("send"),
  );
  const ask = el(
    "button",
    {
      type: "button",
      "data-shell": "ask-change",
      class: "as-btn as-ask-changes",
      "aria-pressed": "false",
    },
    icon("change"),
    el("span", {}, "Ask changes"),
  );
  const hint = el(
    "span",
    { "data-shell": "composer-hint", class: "as-composer-hint" },
    el("span", {}, "Enter to send"),
    el("span", {}, "Shift+Enter for a new line"),
  );
  return {
    element: el(
      "div",
      { "data-shell": "composer-foot", class: "as-composer-foot" },
      hint,
      ask,
      send,
    ),
    send,
    ask,
  };
};

/**
 * The reference inside the box, above the text: a pencil, the question's number and title, and a
 * cross. One piece: the cross removes it whole; its name shows the question again. Hidden until bound.
 */
export const targetRow = (): {
  readonly element: HTMLElement;
  readonly text: HTMLButtonElement;
  readonly clear: HTMLButtonElement;
  /** The question's number and its title; the title is the agent's, so it is isolated (T-10). */
  readonly say: (number: number, title: string) => void;
} => {
  const text = el("button", {
    type: "button",
    "data-shell": "composer-target-text",
    class: "as-target-mark",
  });
  const clear = el(
    "button",
    {
      type: "button",
      "data-shell": "composer-clear",
      class: "as-target-cancel",
      "aria-label": "Remove the reference: the message goes as a plain chat message",
    },
    icon("x", "s"),
  );
  const element = el(
    "p",
    { "data-shell": "composer-target", class: "as-target-row" },
    icon("change", "s"),
    text,
    clear,
  );
  element.hidden = true;
  return {
    element,
    text,
    clear,
    say: (number, title) => {
      text.replaceChildren(targetWords(number, ""), theirs(title));
    },
  };
};
