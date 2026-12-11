// The elements of the Markdown view's dialog (EXPERIENCE.md, "Links", 5), made once and wired by
// `view.ts`: the head (title, path, "Back", "Reload", "Open in its application", Close and the outcome
// of that opening), the document's body, which scrolls, and the bar at the foot. "Back" and "Open in
// its application" are not in the head until the view puts them there.

import { el } from "../dom.ts";
import { icon } from "../icon.ts";
import {
  BACK,
  CITED_SECTION,
  ENLARGE,
  FORMATTED,
  OPEN_IN_APP,
  RELOAD,
  SOURCE_TEXT,
  TALK_TOGGLE,
  WHOLE_FILE,
} from "./words.ts";

const TITLE_ID = "as-doc-title";

export type ViewParts = {
  readonly dialog: HTMLDialogElement;
  /** The head, the body and the bar: what the dialog holds, and what the pane takes over. */
  readonly content: readonly HTMLElement[];
  /** "Links n", the way back to the Links list, which only the pane shows. */
  readonly linksBack: HTMLButtonElement;
  readonly title: HTMLElement;
  readonly file: HTMLElement;
  readonly body: HTMLElement;
  readonly bar: HTMLElement;
  readonly outcome: HTMLElement;
  readonly reload: HTMLButtonElement;
  readonly stepBack: HTMLButtonElement;
  /** The choice a citation gives: its marked part or the whole file (hidden until the view needs it). */
  readonly choice: HTMLElement;
  readonly citedButton: HTMLButtonElement;
  readonly wholeButton: HTMLButtonElement;
  /** The choice a Markdown citation with lines gives: the blocks formatted, or the numbered rows (Issue #197). */
  readonly looks: HTMLElement;
  /** What holds both choices: it is hidden while neither shows. */
  readonly choices: HTMLElement;
  readonly formattedButton: HTMLButtonElement;
  readonly sourceButton: HTMLButtonElement;
  readonly openApp: HTMLButtonElement;
  /** Opens the enlarged view, and in it brings the view back to its place; hidden where the view is a dialog (Issue #197). */
  readonly enlarge: HTMLButtonElement;
  /** Shows or hides the column of the chat and the threads in the enlarged view; in the head only there. */
  readonly talkToggle: HTMLButtonElement;
  readonly close: HTMLButtonElement;
};

const button = (action: string, words: string): HTMLButtonElement =>
  el("button", { type: "button", class: "as-btn", "data-action": action }, words);

export const viewParts = (): ViewParts => {
  const title = el("h2", { id: TITLE_ID, class: "as-dialog-title as-doc-title", tabindex: "-1" });
  const file = el("p", { class: "as-doc-file" });
  const stepBack = button("back", BACK);
  const reload = button("reload", RELOAD);
  const openApp = button("open", OPEN_IN_APP);
  const enlarge = el(
    "button",
    {
      type: "button",
      class: "as-btn as-doc-enlarge",
      "data-action": "enlarge",
      "aria-label": ENLARGE,
      title: ENLARGE,
      hidden: "",
    },
    icon("expand"),
  );
  const close = el(
    "button",
    { "data-shell": "links-doc-close", class: "as-btn", type: "button" },
    "Close",
  );
  const talkToggle = el(
    "button",
    {
      type: "button",
      class: "as-btn as-doc-enlarge",
      "data-action": "talk",
      "aria-label": TALK_TOGGLE,
      title: TALK_TOGGLE,
      "aria-pressed": "true",
    },
    icon("chat"),
  );
  const outcome = el("p", { class: "as-link-outcome", role: "status" });
  const citedButton = button("cited", CITED_SECTION);
  const wholeButton = button("whole", WHOLE_FILE);
  citedButton.setAttribute("aria-pressed", "true");
  wholeButton.setAttribute("aria-pressed", "false");
  const choice = el(
    "div",
    { class: "as-doc-choice", role: "group", "aria-label": "What to read", hidden: "" },
    citedButton,
    wholeButton,
  );
  const formattedButton = button("formatted", FORMATTED);
  const sourceButton = button("rows", SOURCE_TEXT);
  formattedButton.setAttribute("aria-pressed", "true");
  sourceButton.setAttribute("aria-pressed", "false");
  const looks = el(
    "div",
    { class: "as-doc-choice", role: "group", "aria-label": "How to show it", hidden: "" },
    formattedButton,
    sourceButton,
  );
  const choices = el("div", { class: "as-doc-choices", hidden: "" }, choice, looks);
  const body = el("div", {
    class: "as-doc-body",
    tabindex: "0",
    role: "region",
    "aria-labelledby": TITLE_ID,
  });
  const bar = el("div", { class: "as-doc-bar", role: "status", hidden: "" });
  const linksBack = el("button", {
    type: "button",
    class: "as-btn as-quiet as-doc-links",
    "data-action": "links",
    hidden: "",
  });
  const head = el(
    "div",
    { class: "as-doc-head" },
    linksBack,
    title,
    file,
    choices,
    el("div", { class: "as-doc-actions" }, enlarge, reload, openApp, close),
    outcome,
  );
  const content = [head, body, bar];
  const dialog = el(
    "dialog",
    { "data-shell": "links-doc", class: "as-dialog as-doc", "aria-labelledby": TITLE_ID },
    ...content,
  );
  return {
    dialog,
    content,
    linksBack,
    title,
    file,
    body,
    bar,
    outcome,
    reload,
    stepBack,
    choice,
    citedButton,
    wholeButton,
    looks,
    formattedButton,
    sourceButton,
    choices,
    openApp,
    enlarge,
    talkToggle,
    close,
  };
};
