// The Help menu (EXPERIENCE.md, Feedback, steps 1 and 2, and Help and the legend): Report a bug and
// Give feedback tell the agent in fixed words, or, once the session is closed and nobody can answer,
// open GitHub's empty format, and the group says which of the two they do; "Open your drafted
// Issue" opens the dialog again; "What the marks mean" opens the legend. The menu opens, moves and
// closes as the View menu does (`../menu.ts`). The closing screen asks for the same through an
// `askstage:help` event on the root.

import { ISSUE_NEW_URL, type IssueKind } from "@askstage/contract";
import { el, part, say } from "../dom.ts";
import { icon } from "../icon.ts";
import { boardMenus, Menu } from "../menu.ts";
import { HELP_HOW } from "./markup.ts";

export const HELP_CHAT_TEXT: Readonly<Record<IssueKind, string>> = {
  bug: "I want to report a bug in AskStage.",
  feedback: "I want to give feedback on AskStage.",
};

export const HELP_SENT_NOTE = "Sent to your agent. It will ask you a few questions in the chat.";

/** The event the closing screen sends on the root, with `detail.action`. */
export const HELP_EVENT = "askstage:help";

export type HelpDeps = {
  /** Sends the agent a chat message; resolves with why it was refused, or undefined once done. */
  readonly chat: (text: string) => Promise<string | undefined>;
  /** Whether nobody can answer in the chat: the session is closed, or the board ended in this tab. */
  readonly closed: () => boolean;
  /** Opens the dialog with the agent's draft. */
  readonly openDraft: () => void;
  /** Opens the legend of the marks. */
  readonly openLegend: () => void;
  /** Opens the list of keys; Help takes the focus back from it. */
  readonly openShortcuts: () => void;
  /** Called after the menu closed: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
};

/** GitHub's new-Issue page with the kind's empty format. */
export const emptyIssueAddress = (kind: IssueKind): string =>
  `${ISSUE_NEW_URL}?template=${kind}.md`;

const isKind = (value: unknown): value is IssueKind => value === "bug" || value === "feedback";

export class HelpMenu {
  readonly #deps: HelpDeps;
  readonly #menu: Menu;

  constructor(deps: HelpDeps) {
    this.#deps = deps;
    this.#menu = new Menu({
      host: part("help-host"),
      button: part("help"),
      menu: part("help-menu"),
      group: boardMenus,
      // What the menu said of a message sent is said once.
      closed: () => {
        say(part("help-note"), undefined);
        this.#deps.overlayClosed();
      },
    });
    for (const kind of ["bug", "feedback"] as const) {
      this.#item(kind).addEventListener("click", () => this.ask(kind));
    }
    this.#item("draft").addEventListener("click", () => {
      this.#menu.close();
      this.#deps.openDraft();
    });
    this.#item("legend").addEventListener("click", () => {
      this.#menu.close();
      this.#deps.openLegend();
    });
    this.#item("keys").addEventListener("click", () => {
      this.#menu.close();
      this.#deps.openShortcuts();
    });
    this.refresh();
    for (const help of ["docs", "source"]) {
      this.#item(help).addEventListener("click", () => this.#menu.close());
    }
    part("root").addEventListener(HELP_EVENT, (event) => {
      const action = (event as CustomEvent<{ action?: unknown }>).detail?.action;
      if (isKind(action)) this.ask(action);
    });
  }

  /** Shows "Open your drafted Issue" while the agent's draft exists. */
  set hasDraft(has: boolean) {
    this.#item("draft").hidden = !has;
  }

  /** Says what the Feedback items do now: ask the agent, or open GitHub's form. */
  refresh(): void {
    part("help-how").textContent = this.#deps.closed() ? HELP_HOW.closed : HELP_HOW.open;
  }

  /** Report a bug or Give feedback: the agent in the chat, or GitHub's empty format once closed. */
  ask(kind: IssueKind): void {
    const note = part("help-note");
    if (this.#deps.closed()) {
      window.open(emptyIssueAddress(kind), "_blank", "noopener,noreferrer");
      say(note, undefined);
      this.#menu.close();
      return;
    }
    void this.#deps.chat(HELP_CHAT_TEXT[kind]).then((refusal) => {
      // The tick goes with a message that was sent, never with one the session refused.
      if (refusal === undefined) {
        note.replaceChildren(icon("check", "s"), el("span", {}, HELP_SENT_NOTE));
        note.hidden = false;
      } else say(note, `Not sent to the agent (${refusal}).`);
    });
  }

  #item(help: string): HTMLElement {
    const found = part("help-menu").querySelector<HTMLElement>(`[data-help="${help}"]`);
    if (found === null) throw new Error(`the Help menu has no item "${help}"`);
    return found;
  }
}
