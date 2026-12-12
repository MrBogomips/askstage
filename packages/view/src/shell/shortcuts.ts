// The list of keys (EXPERIENCE.md, "Help and the legend" and section 5, "Keyboard"; Issue #228): a
// modal dialog of the shell, built as the legend is, that the Help menu, `?` and Cmd+/ open. The
// words are the shell's own, and the keys are written for the user's system (`key-words.ts`).

import { DOCS_URL } from "@askstage/contract";
import { el, part } from "./dom.ts";
import { icon } from "./icon.ts";
import { type Chord, chordWords, REVIEW_KEY, SILENT_KEY } from "./key-words.ts";
import { leavePage } from "./leave-page.ts";

type Row = { readonly label: string; readonly chords: readonly Chord[]; readonly range?: string };
type Group = { readonly title: string; readonly rows: readonly Row[] };

const key = (name: string): Chord => ({ key: name });

/** The groups and rows of the dialog, one place: a test reads them against the keys the shell takes. */
export const SHORTCUT_GROUPS: readonly Group[] = [
  {
    title: "Move",
    rows: [
      {
        label: "Next question",
        chords: [key("j"), { mod: true, alt: true, key: "ArrowDown" }],
      },
      {
        label: "Previous question",
        chords: [key("k"), { mod: true, alt: true, key: "ArrowUp" }],
      },
      { label: "Next open question", chords: [key("n")] },
      { label: "Question 1–9", chords: [key("1"), key("9")], range: "…" },
    ],
  },
  {
    title: "Panels",
    rows: [
      { label: "Show or hide the list", chords: [key("[")] },
      { label: "Show or hide the chat", chords: [key("]")] },
      { label: "Links", chords: [key("l")] },
      { label: "Close", chords: [key("Escape")] },
    ],
  },
  {
    title: "Answer & send",
    rows: [
      { label: "Review and send", chords: [REVIEW_KEY] },
      { label: "Send, in the review", chords: [REVIEW_KEY] },
      { label: "Send without the review", chords: [SILENT_KEY] },
      { label: "Postpone this page", chords: [key("p")] },
    ],
  },
  {
    title: "Agent",
    rows: [
      { label: "Write to the agent", chords: [key("c")] },
      { label: "Ask changes to this page", chords: [key("a")] },
    ],
  },
  {
    title: "Help",
    rows: [{ label: "This list", chords: [key("?"), { mod: true, key: "/" }] }],
  },
];

const FOOT =
  "Single keys work when no text field has the focus. Keys pressed inside an agent’s page stay with the page: click the board or press Tab to leave it.";

const TITLE_ID = "as-keys-title";

/** A key chip. */
export const keyChip = (text: string): HTMLElement => el("kbd", { class: "as-key" }, text);

const rowOf = (mac: boolean, row: Row): HTMLElement => {
  const chips: Node[] = [];
  row.chords.forEach((chord, at) => {
    if (at > 0 && row.range !== undefined) chips.push(document.createTextNode(row.range));
    // Letters are drawn in capitals on the chip, as they are on the key.
    const words = chordWords(mac, chord);
    chips.push(keyChip(words.length === 1 ? words.toUpperCase() : words));
  });
  return el("div", { class: "as-keys-row" }, el("span", {}, row.label), el("span", {}, ...chips));
};

export type ShortcutsDeps = {
  readonly mac: boolean;
  /** Called after the dialog closed, whatever closed it: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
};

export class Shortcuts {
  readonly #deps: ShortcutsDeps;
  #dialog: HTMLDialogElement | undefined;
  #title: HTMLElement | undefined;
  #opener: HTMLElement | undefined;
  /** The board heard that this opening closed: once for each. */
  #told = true;

  constructor(deps: ShortcutsDeps) {
    this.#deps = deps;
  }

  /** Opens the dialog at its top; Escape or Close gives the focus back to `opener`, else to Help. */
  open(opener?: HTMLElement): void {
    const dialog = this.#dialog ?? this.#make();
    if (dialog.open) return;
    this.#opener = opener;
    this.#told = false;
    leavePage();
    dialog.showModal();
    dialog.scrollTop = 0;
    this.#title?.focus({ preventScroll: true });
  }

  #tell(): void {
    if (this.#told) return;
    this.#told = true;
    this.#deps.overlayClosed();
  }

  #make(): HTMLDialogElement {
    const mac = this.#deps.mac;
    const title = el(
      "h2",
      { id: TITLE_ID, class: "as-dialog-title", tabindex: "-1" },
      "Keyboard shortcuts",
    );
    const close = el(
      "button",
      {
        "data-shell": "keys-close",
        class: "as-btn as-quiet as-keys-x",
        type: "button",
        "aria-label": "Close",
      },
      icon("x"),
    );
    const groups = el(
      "div",
      { class: "as-keys-grid" },
      ...SHORTCUT_GROUPS.map((group) =>
        el(
          "section",
          { class: "as-keys-group" },
          el("h3", { class: "as-keys-heading" }, group.title),
          ...group.rows.map((row) => rowOf(mac, row)),
        ),
      ),
    );
    const docs = el(
      "a",
      {
        "data-shell": "keys-docs",
        href: DOCS_URL,
        target: "_blank",
        rel: "noopener noreferrer",
      },
      "How ",
      el("span", { class: "as-name" }, "AskStage"),
      " works ↗",
      el("span", { class: "as-visually-hidden" }, " (opens a new tab)"),
    );
    const dialog = el(
      "dialog",
      { "data-shell": "keys", class: "as-dialog as-keys", "aria-labelledby": TITLE_ID },
      el(
        "div",
        { class: "as-dialog-body" },
        el("div", { class: "as-keys-head" }, title, close),
        groups,
        el("p", { class: "as-keys-foot" }, FOOT, " ", docs),
      ),
    );
    // The board hears of the close in the same task as the click or the key, as the legend's does.
    close.addEventListener("click", () => {
      dialog.close();
      this.#tell();
    });
    dialog.addEventListener("cancel", () => this.#tell());
    dialog.addEventListener("close", () => {
      const back = this.#opener?.isConnected === true ? this.#opener : part("help");
      back.focus();
      this.#tell();
    });
    document.body.append(dialog);
    this.#dialog = dialog;
    this.#title = title;
    return dialog;
  }
}
