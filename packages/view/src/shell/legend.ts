// The legend (EXPERIENCE.md, "Help and the legend"): the one list of what the marks of the board
// mean. For each state it shows its segment in the meter, its icon in the list, its name and one
// line on what it means, in a dialog the Help menu opens. The segment and the icon are drawn by the
// meter's and the list's own rules, so the legend can never show a mark the board does not. The
// words are the shell's own; nothing in it comes from the agent.

import { el, part } from "./dom.ts";
import { icon } from "./icon.ts";
import type { IconName } from "./icons.ts";
import { leavePage } from "./leave-page.ts";

type Row = {
  /** The meter's segment, or none: a change asked is in the list only. */
  readonly segment: string | null;
  /** The list's icon, which is also the state its colour follows. */
  readonly icon: IconName;
  readonly word: string;
  readonly meaning: string;
};

const rowsOf = (closed: boolean): readonly Row[] => [
  {
    segment: "sent",
    icon: "sent",
    word: "Sent",
    meaning: "Your agent has it. A sent answer is final.",
  },
  {
    segment: "ready",
    icon: "ready",
    word: "Ready to send",
    meaning: "Answered here, not sent yet.",
  },
  {
    // The list only: the meter has no segment for it.
    segment: null,
    icon: "ready",
    word: "Ready · changed",
    meaning: "The page changed the answer after you read its value. Read it again before you send.",
  },
  closed
    ? {
        segment: "unanswered",
        icon: "unanswered",
        word: "Not answered",
        meaning: "The session closed before it was answered.",
      }
    : { segment: "open", icon: "unanswered", word: "Open", meaning: "Waiting for your answer." },
  {
    segment: "postponed",
    icon: "postponed",
    word: "Postponed",
    meaning: "Set aside. You can still answer it in this session.",
  },
  {
    segment: "declined",
    icon: "declined",
    word: "Declined",
    meaning: "You chose not to answer it.",
  },
  {
    segment: null,
    icon: "change",
    word: "Change asked",
    meaning: "The agent is rewriting the page. The question keeps its state.",
  },
];

const FOOT =
  "The meter has one segment for each question, in the list’s order. Point at a segment to see its question.";

const TITLE_ID = "as-legend-title";

/**
 * The legend's table rows, one a state: for any part of the board that shows the same legend.
 * `closed` is whether the session is closed, which turns Open into Not answered.
 */
export const legendRows = (closed: boolean): HTMLTableRowElement[] =>
  rowsOf(closed).map((row) =>
    el(
      "tr",
      {},
      el(
        "td",
        {},
        row.segment === null
          ? el("span", { class: "as-legend-none", "aria-hidden": "true" }, "–")
          : el(
              "span",
              { class: "as-meter as-legend-mark", "aria-hidden": "true" },
              el("i", { "data-state": row.segment }),
            ),
      ),
      el(
        "td",
        {},
        el("span", { class: "as-state as-legend-icon", "data-state": row.icon }, icon(row.icon)),
      ),
      el(
        "th",
        { scope: "row" },
        el("span", { class: "as-legend-word" }, row.word),
        el("span", { class: "as-legend-meaning" }, row.meaning),
      ),
    ),
  );

export type LegendDeps = {
  /** Whether the session is closed: its Open question is then Not answered. */
  readonly closed: () => boolean;
  /** Called after the dialog closed, whatever closed it: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
};

export class Legend {
  readonly #deps: LegendDeps;
  #dialog: HTMLDialogElement | undefined;
  #rows: HTMLElement | undefined;
  #title: HTMLElement | undefined;
  /** The board heard that this opening closed: once for each. */
  #told = true;

  constructor(deps: LegendDeps) {
    this.#deps = deps;
  }

  /** Opens the dialog at its top, the focus on its title, the rows as the session is now. */
  open(): void {
    const dialog = this.#dialog ?? this.#make();
    this.#rows?.replaceChildren(...legendRows(this.#deps.closed()));
    if (dialog.open) return;
    this.#told = false;
    leavePage();
    dialog.showModal();
    // The modal's own focus would land on Close, at the foot, and scroll a small window to it.
    dialog.scrollTop = 0;
    this.#title?.focus({ preventScroll: true });
  }

  #tell(): void {
    if (this.#told) return;
    this.#told = true;
    this.#deps.overlayClosed();
  }

  #make(): HTMLDialogElement {
    const title = el(
      "h2",
      { id: TITLE_ID, class: "as-dialog-title", tabindex: "-1" },
      "What the marks mean",
    );
    const rows = el("tbody");
    const close = el(
      "button",
      { "data-shell": "legend-close", class: "as-btn", type: "button" },
      "Close",
    );
    const dialog = el(
      "dialog",
      { "data-shell": "legend", class: "as-dialog as-legend", "aria-labelledby": TITLE_ID },
      el(
        "div",
        { class: "as-dialog-body" },
        title,
        el(
          "table",
          { class: "as-legend-table" },
          el(
            "thead",
            {},
            el(
              "tr",
              {},
              ...["Meter", "List", "State"].map((head) => el("th", { scope: "col" }, head)),
            ),
          ),
          rows,
        ),
        el("p", { class: "as-legend-foot" }, FOOT),
        el("div", { class: "as-dialog-actions" }, close),
      ),
    );
    // The board hears of the close in the same task as the click or the key, not at the dialog's
    // `close` event, which the browser queues: Send must be held from the moment the legend goes.
    close.addEventListener("click", () => {
      dialog.close();
      this.#tell();
    });
    dialog.addEventListener("cancel", () => this.#tell());
    // Escape, Close or a close from the shell: the focus goes back to the button that opened it.
    dialog.addEventListener("close", () => {
      part("help").focus();
      this.#tell();
    });
    document.body.append(dialog);
    this.#dialog = dialog;
    this.#rows = rows;
    this.#title = title;
    return dialog;
  }
}
