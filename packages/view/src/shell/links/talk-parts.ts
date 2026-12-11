// The parts of the talk with the agent in the enlarged view, as elements, built apart from the class
// that wires them (`talk.ts`; EXPERIENCE.md, "Links", 12; DESIGN.md, the enlarged view). What the user,
// the agent or the file wrote goes in as text, in a `bdi` (threat model, T-10 and T-16).

import { el, theirs } from "../dom.ts";
import { icon } from "../icon.ts";
import { type FileThread, linesText } from "./about-model.ts";

/** The words of the talk: the shell's own, one place. */
export const TALK = {
  side: "Talk to the agent",
  chatTab: "Chat",
  threadsTab: "Threads",
  toggle: "Chat and threads",
  chatHead: "The chat of this ask",
  about: "About: ",
  removeReference: "Remove the reference: the message goes with no file",
  placeholder: "Write to the agent",
  send: "Send",
  hint: "Select a passage, or click a block, to narrow the reference.",
  emptyChat: "Ask the agent about this file, or tell it what to change.",
  askHere: "Ask the agent about this",
  popPlaceholder: "Your question or remark on this passage",
  cancel: "Cancel",
  emptyThreads:
    "Select a passage, or click a block, then press “Ask the agent about this”. Each question stays pinned to its passage; the agent's answer shows here and in the chat.",
  waiting: "Waiting for the agent",
  unread: "Not read by the agent yet",
  moved: "Moved",
  movedNote: "These lines no longer hold what you asked about.",
  show: "Show in the file",
  closed: "The session is closed: nothing can be said to the agent.",
  cut: "Cut at 1,000 characters",
  quoteLabel: "Selected text",
} as const;

export type TalkParts = {
  readonly element: HTMLElement;
  readonly chatTab: HTMLButtonElement;
  readonly threadsTab: HTMLButtonElement;
  readonly chatPane: HTMLElement;
  readonly threadsPane: HTMLElement;
  readonly messages: HTMLElement;
  readonly form: HTMLElement;
  readonly chip: HTMLElement;
  readonly chipText: HTMLElement;
  readonly chipClear: HTMLButtonElement;
  readonly quote: HTMLElement;
  readonly text: HTMLTextAreaElement;
  readonly send: HTMLButtonElement;
  readonly note: HTMLElement;
  readonly threads: HTMLElement;
  readonly threadsEmpty: HTMLElement;
};

const CHAT_MAX = 2000;

/** The column's parts: a switch between the chat and the threads, and each one's pane. */
export const talkParts = (): TalkParts => {
  const chatTab = el("button", {
    type: "button",
    class: "as-btn as-quiet",
    "data-talk": "chat",
    "aria-pressed": "true",
  });
  chatTab.textContent = TALK.chatTab;
  const threadsTab = el("button", {
    type: "button",
    class: "as-btn as-quiet",
    "data-talk": "threads",
    "aria-pressed": "false",
  });
  threadsTab.textContent = TALK.threadsTab;
  const tabs = el(
    "div",
    { class: "as-talk-tabs", role: "group", "aria-label": TALK.side },
    chatTab,
    threadsTab,
  );

  const messages = el("ol", { class: "as-thread as-talk-messages", "data-talk": "messages" });
  const chipText = el("button", {
    type: "button",
    class: "as-target-mark",
    "data-talk": "chip-text",
    "aria-label": TALK.about,
  });
  const chipClear = el(
    "button",
    {
      type: "button",
      class: "as-target-cancel",
      "data-talk": "chip-clear",
      "aria-label": TALK.removeReference,
    },
    icon("x", "s"),
  );
  const chip = el("p", { class: "as-target-row", "data-talk": "chip" }, chipText, chipClear);
  const quote = el("blockquote", { class: "as-talk-quote", "data-talk": "quote", hidden: "" });
  const text = el("textarea", {
    class: "as-field",
    "data-talk": "text",
    placeholder: TALK.placeholder,
    "aria-label": "Message to the agent",
    maxlength: String(CHAT_MAX),
    rows: "3",
  });
  const send = el(
    "button",
    { type: "button", class: "as-btn", "data-talk": "send" },
    el("span", {}, TALK.send),
    icon("send"),
  );
  const note = el("p", { class: "as-warn", role: "status", "data-talk": "note", hidden: "" });
  // A div, not a form: nothing in the view's files makes one (they make no element that submits).
  const form = el(
    "div",
    { class: "as-composer", "data-talk": "composer" },
    el("div", { class: "as-composer-box" }, chip, quote, text),
    el("div", { class: "as-composer-foot" }, send),
    el("p", { class: "as-talk-hint" }, TALK.hint),
    note,
  );
  const chatPane = el(
    "section",
    { class: "as-talk-pane", "data-talk": "chat-pane", "aria-label": TALK.chatHead },
    messages,
    form,
  );

  const threads = el("ol", { class: "as-talk-threads", "data-talk": "threads-list" });
  const threadsEmpty = el(
    "p",
    { class: "as-talk-empty", "data-talk": "threads-empty" },
    TALK.emptyThreads,
  );
  const threadsPane = el(
    "section",
    {
      class: "as-talk-pane",
      "data-talk": "threads-pane",
      "aria-label": TALK.threadsTab,
      hidden: "",
    },
    threadsEmpty,
    threads,
  );
  const element = el("div", { class: "as-talk" }, tabs, chatPane, threadsPane);
  return {
    element,
    chatTab,
    threadsTab,
    chatPane,
    threadsPane,
    messages,
    form,
    chip,
    chipText,
    chipClear,
    quote,
    text,
    send,
    note,
    threads,
    threadsEmpty,
  };
};

/** The small composer that opens beside a passage the user chose, for a question pinned to it. */
export type AskPop = {
  readonly element: HTMLElement;
  readonly where: HTMLElement;
  readonly quote: HTMLElement;
  readonly text: HTMLTextAreaElement;
  readonly cancel: HTMLButtonElement;
  readonly send: HTMLButtonElement;
  readonly note: HTMLElement;
};

export const askPop = (): AskPop => {
  const where = el("p", { class: "as-ask-where", "data-talk": "pop-where" });
  const quote = el("blockquote", { class: "as-talk-quote", "data-talk": "pop-quote", hidden: "" });
  const text = el("textarea", {
    class: "as-field",
    "data-talk": "pop-text",
    placeholder: TALK.popPlaceholder,
    "aria-label": TALK.popPlaceholder,
    maxlength: String(CHAT_MAX),
    rows: "3",
  });
  const cancel = el("button", { type: "button", class: "as-btn", "data-talk": "pop-cancel" });
  cancel.textContent = TALK.cancel;
  const send = el(
    "button",
    { type: "button", class: "as-btn", "data-talk": "pop-send" },
    el("span", {}, TALK.send),
    icon("send"),
  );
  const note = el("p", { class: "as-warn", role: "status", hidden: "" });
  const element = el(
    "div",
    {
      class: "as-ask-pop",
      "data-talk": "pop",
      role: "group",
      "aria-label": TALK.askHere,
      hidden: "",
    },
    where,
    quote,
    text,
    el("div", { class: "as-composer-foot" }, cancel, send),
    note,
  );
  return { element, where, quote, text, cancel, send, note };
};

/** The button that appears beside a chosen passage. */
export const askButton = (): HTMLButtonElement => {
  const button = el("button", {
    type: "button",
    class: "as-btn as-ask-here",
    "data-talk": "ask-here",
    hidden: "",
  });
  button.textContent = TALK.askHere;
  return button;
};

/** A thread's card in the column: its number and lines, the passage if one was selected, what was said. */
export const threadCard = (thread: FileThread, moved: boolean, show: () => void): HTMLLIElement => {
  const where = el("button", { type: "button", class: "as-btn as-quiet as-tcard-where" });
  where.append(
    el("span", { class: "as-tcard-number" }, String(thread.number)),
    ` · ${
      thread.lines === undefined
        ? ""
        : thread.lines.from === thread.lines.to
          ? `line ${thread.lines.from}`
          : `lines ${linesText(thread.lines)}`
    }`,
  );
  where.setAttribute("aria-label", `${TALK.show}: thread ${thread.number}`);
  where.addEventListener("click", show);
  const heard = thread.messages.some((message) => message.from === "agent");
  return el(
    "li",
    {
      class: "as-tcard",
      "data-thread": thread.id,
      "data-number": String(thread.number),
      ...(moved ? { "data-moved": "" } : {}),
    },
    where,
    ...(moved ? [el("p", { class: "as-tcard-moved" }, `${TALK.moved}. ${TALK.movedNote}`)] : []),
    ...(thread.quote === undefined
      ? []
      : [
          el(
            "blockquote",
            { class: "as-talk-quote", "aria-label": TALK.quoteLabel },
            theirs(thread.quote),
          ),
        ]),
    ...thread.messages.map((message) =>
      el(
        "p",
        { class: "as-tcard-msg", "data-from": message.from },
        el("span", { class: "as-msg-author" }, message.from === "user" ? "You" : "Agent"),
        theirs(message.text),
      ),
    ),
    ...(heard
      ? []
      : [el("p", { class: "as-tcard-wait" }, thread.read ? TALK.waiting : TALK.unread)]),
  );
};
