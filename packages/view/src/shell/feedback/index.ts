// Feedback (FR-20 to FR-23): the Help menu and the dialog with the agent's drafted Issue. The shell
// hands it the latest state's draft and a way to send the agent a chat message; nothing else of the
// board reaches it, and nothing of it reaches the agent but the Help menu's fixed words.

import type { BoardFeedback } from "@askstage/contract";
import { FeedbackDialog } from "./dialog.ts";
import { HelpMenu } from "./help.ts";

export type FeedbackDeps = {
  readonly askId: string;
  readonly token: string;
  /** Sends the agent a chat message; resolves with why it was refused, or undefined once done. */
  readonly chat: (text: string) => Promise<string | undefined>;
  /** Whether nobody can answer in the chat: the session is closed, or the board ended in this tab. */
  readonly closed: () => boolean;
};

export class Feedback {
  readonly #dialog: FeedbackDialog;
  readonly #help: HelpMenu;

  constructor(deps: FeedbackDeps) {
    this.#dialog = new FeedbackDialog({ askId: deps.askId, token: deps.token });
    this.#help = new HelpMenu({
      chat: deps.chat,
      closed: deps.closed,
      openDraft: () => this.#dialog.open(),
    });
  }

  /** The agent's draft as the latest state carries it, if any. */
  heard(feedback: BoardFeedback | undefined): void {
    this.#dialog.heard(feedback);
    this.#help.hasDraft = this.#dialog.hasDraft;
  }
}
