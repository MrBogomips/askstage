// The Decline dialog (EXPERIENCE.md, Layout, "Decline…"; threat model, T-4,
// Rules): "Decline…" confirms nothing and opens this modal dialog of the shell. It says which
// questions it covers, that the agent is told and that it cannot be taken back, takes an optional
// reason, and declines only on "Decline n" or Enter in the field, neither of which acts in the first
// second from the opening: a double click or a repeated Enter on "Decline…" declines nothing. It is
// something the shell draws over the board, so the board hears of its close in the same task as the
// click or the key, once for each opening (`legend.ts` does the same).

import { el, theirs } from "./dom.ts";
import { guardHidden } from "./hidden-words.ts";
import { leavePage } from "./leave-page.ts";
import { type HoldClock, LINK_HOLD_MS, systemHoldClock } from "./links/hold.ts";

export type DeclineInfo = {
  /** The questions it covers, as the user sees them. */
  readonly questions: readonly { readonly number: number; readonly title: string }[];
  /** How many of them have an answer ready, which declining discards. */
  readonly ready: number;
};

/** What the user decided: the optional reason, or nothing when the user cancelled. */
export type Declined = { readonly reason?: string } | undefined;

export type DeclineDeps = {
  readonly clock?: HoldClock;
  /** Called when the dialog closed, whatever closed it: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
};

type DeclineParts = {
  readonly title: HTMLElement;
  readonly text: HTMLElement;
  readonly list: HTMLElement;
  readonly reason: HTMLInputElement;
  /** The line that names a character that does not show in the reason: the session would refuse it. */
  readonly problem: HTMLElement;
  readonly guard: ReturnType<typeof guardHidden>;
  readonly confirm: HTMLButtonElement;
  readonly cancel: HTMLButtonElement;
};

const TITLE_ID = "as-decline-title";
const REASON_ID = "as-decline-reason";

const count = (n: number): string => `${n} question${n === 1 ? "" : "s"}`;

export class DeclineDialog {
  readonly #clock: HoldClock;
  readonly #deps: DeclineDeps;
  #dialog: HTMLDialogElement | undefined;
  #parts: DeclineParts | undefined;
  #until = Number.NEGATIVE_INFINITY;
  #cancelTimer: () => void = () => undefined;
  #settle: ((declined: Declined) => void) | undefined;
  /** The board heard that this opening closed: once for each. */
  #told = true;

  constructor(deps: DeclineDeps) {
    this.#deps = deps;
    this.#clock = deps.clock ?? systemHoldClock;
  }

  /** Whether the dialog is open. */
  get open(): boolean {
    return this.#dialog?.open === true;
  }

  /** Opens the dialog for these questions; settles with the reason, or none when cancelled. */
  ask(info: DeclineInfo): Promise<Declined> {
    const parts = this.#parts ?? this.#make();
    const dialog = this.#dialog as HTMLDialogElement;
    const n = info.questions.length;
    parts.title.textContent = `Decline ${count(n)}?`;
    parts.text.textContent = `The agent is told, and it cannot be taken back.${
      info.ready > 0 ? ` This includes ${info.ready} with an answer ready to send.` : ""
    }`;
    parts.list.replaceChildren(
      ...info.questions.map((question) =>
        el("li", {}, `${question.number} · `, theirs(question.title)),
      ),
    );
    parts.confirm.textContent = `Decline ${n}`;
    parts.reason.value = "";
    parts.guard.refresh();
    this.#hold();
    this.#told = false;
    // A dialog still open from before is not opened twice: it settles as cancelled first.
    this.#finish(undefined);
    const settled = new Promise<Declined>((resolve) => {
      this.#settle = resolve;
    });
    if (!dialog.open) {
      leavePage();
      dialog.showModal();
    }
    parts.reason.focus();
    return settled;
  }

  /** The shell closes it (the session closed, the board ended): nothing is declined. */
  shellClose(): void {
    if (this.#dialog?.open !== true) return;
    this.#dialog.close();
    this.#finish(undefined);
    this.#tell();
  }

  #held(): boolean {
    return this.#clock.now() < this.#until;
  }

  #hold(): void {
    const confirm = this.#parts?.confirm;
    this.#cancelTimer();
    this.#until = this.#clock.now() + LINK_HOLD_MS;
    confirm?.setAttribute("aria-disabled", "true");
    this.#cancelTimer = this.#clock.after(LINK_HOLD_MS, () => this.#arm());
  }

  /** "Decline n" is off inside the hold and while the reason holds a character that does not show. */
  #arm(): void {
    const parts = this.#parts;
    if (parts === undefined) return;
    parts.confirm.setAttribute("aria-disabled", String(this.#held() || parts.guard.blocked()));
  }

  #finish(declined: Declined): void {
    const settle = this.#settle;
    this.#settle = undefined;
    settle?.(declined);
  }

  #tell(): void {
    if (this.#told) return;
    this.#told = true;
    this.#deps.overlayClosed();
  }

  /** "Decline n" or Enter: nothing happens inside the hold, in the handler too. */
  #confirm(): void {
    if (this.#held() || this.#parts === undefined || this.#dialog === undefined) return;
    // The session would refuse the reason: the line under the field names what to remove.
    if (this.#parts.guard.blocked()) return;
    const reason = this.#parts.reason.value.trim();
    this.#dialog.close();
    this.#finish(reason === "" ? {} : { reason });
    this.#tell();
  }

  #cancelled(): void {
    this.#dialog?.close();
    this.#finish(undefined);
    this.#tell();
  }

  #make(): DeclineParts {
    const title = el("h2", {
      id: TITLE_ID,
      class: "as-dialog-title",
      "data-shell": "decline-title",
    });
    const text = el("p", { "data-shell": "decline-text" });
    const list = el("ul", { "data-shell": "decline-list", class: "as-decline-list" });
    const reason = el("input", {
      id: REASON_ID,
      "data-shell": "decline-reason",
      class: "as-field",
      type: "text",
      maxlength: "500",
      placeholder: "Reason (optional)",
    });
    const problem = el("p", {
      "data-shell": "decline-problem",
      class: "as-warn as-note-problem as-decline-problem",
      role: "status",
      hidden: "",
    });
    const cancel = el(
      "button",
      { "data-shell": "decline-cancel", class: "as-btn", type: "button" },
      "Cancel",
    );
    const confirm = el("button", {
      "data-shell": "decline-confirm",
      class: "as-btn",
      type: "button",
    });
    const dialog = el(
      "dialog",
      { "data-shell": "decline-dialog", class: "as-dialog", "aria-labelledby": TITLE_ID },
      el(
        "div",
        { class: "as-dialog-body" },
        title,
        text,
        list,
        el(
          "div",
          { class: "as-free" },
          el("label", { class: "as-free-label", for: REASON_ID }, "Why you decline (optional)"),
          reason,
        ),
        // The warning stands at the start of the buttons' row, on one line: it never moves them.
        el("div", { class: "as-dialog-actions" }, problem, cancel, confirm),
      ),
    );
    const guard = guardHidden(reason, problem, undefined, {
      changed: () => this.#arm(),
      emptyAllowed: true,
    });
    confirm.addEventListener("click", () => this.#confirm());
    cancel.addEventListener("click", () => this.#cancelled());
    // A held key never acts (threat model, T-4): a repeat of Enter must not decline once the hold
    // is over, in the field, where the focus starts, or on a button, where it would click.
    for (const control of [reason, confirm, cancel] as HTMLElement[]) {
      control.addEventListener("keydown", (event) => {
        if (event.repeat) event.preventDefault();
      });
    }
    reason.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || event.repeat) return;
      event.preventDefault();
      this.#confirm();
    });
    // Escape: the board hears of it at the `cancel`, in the key's own task, and the dialog's close
    // that follows settles it.
    dialog.addEventListener("cancel", () => {
      this.#finish(undefined);
      this.#tell();
    });
    dialog.addEventListener("close", () => {
      this.#finish(undefined);
      this.#tell();
    });
    document.body.append(dialog);
    this.#dialog = dialog;
    this.#parts = { title, text, list, reason, problem, guard, confirm, cancel };
    return this.#parts;
  }
}
