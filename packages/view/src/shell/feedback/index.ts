// Feedback (FR-20 to FR-23): the Help menu, the legend it opens and the dialog with the agent's
// drafted Issue. The shell hands it the latest state's draft and a way to send the agent a chat
// message; nothing else of the board reaches it, and nothing of it reaches the agent but the Help
// menu's fixed words.

import type { BoardFeedback } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { part } from "../dom.ts";
import { Legend } from "../legend.ts";
import { Shortcuts } from "../shortcuts.ts";
import { FeedbackDialog } from "./dialog.ts";
import { HelpMenu } from "./help.ts";

export type FeedbackDeps = {
  readonly askId: string;
  readonly token: string;
  /** Sends the agent a chat message; resolves with why it was refused, or undefined once done. */
  readonly chat: (text: string) => Promise<string | undefined>;
  /** Whether nobody can answer in the chat: the session is closed, or the board ended in this tab. */
  readonly closed: () => boolean;
  /** Whether the keys are written for a Mac (Cmd) or elsewhere (Ctrl). */
  readonly mac: boolean;
  /** Whether the session is closed, which is what the legend's Open question turns on. */
  readonly sessionClosed: () => boolean;
  /** Called when the Help menu, the legend or the dialog closes: each may have covered the page's head line. */
  readonly overlayClosed: () => void;
  /** Asks the session process to show the saved session picture numbered `picture` in the file manager. */
  readonly reveal: (picture: number) => Promise<Reply>;
};

export class Feedback {
  readonly #dialog: FeedbackDialog;
  readonly #help: HelpMenu;
  readonly #shortcuts: Shortcuts;

  constructor(deps: FeedbackDeps) {
    this.#dialog = new FeedbackDialog({
      askId: deps.askId,
      token: deps.token,
      overlayClosed: deps.overlayClosed,
      reveal: deps.reveal,
    });
    const legend = new Legend({
      closed: deps.sessionClosed,
      overlayClosed: deps.overlayClosed,
    });
    this.#shortcuts = new Shortcuts({ mac: deps.mac, overlayClosed: deps.overlayClosed });
    this.#help = new HelpMenu({
      chat: deps.chat,
      closed: deps.closed,
      overlayClosed: deps.overlayClosed,
      openDraft: () => this.#dialog.open(),
      openLegend: () => legend.open(),
      openShortcuts: () => this.#shortcuts.open(part("help")),
    });
  }

  /** Opens the list of keys; `opener` gets the focus back when it closes. */
  openShortcuts(opener?: HTMLElement): void {
    this.#shortcuts.open(opener ?? part("help"));
  }

  /** The board's state changed, or the board ended: the Feedback group says what its items do now. */
  refresh(): void {
    this.#help.refresh();
  }

  /** The agent's draft as the latest state carries it, if any. */
  heard(feedback: BoardFeedback | undefined): void {
    this.#dialog.heard(feedback);
    this.#help.hasDraft = this.#dialog.hasDraft;
    this.#help.refresh();
  }
}
