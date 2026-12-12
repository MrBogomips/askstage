// What the header shows of the board's state (EXPERIENCE.md, section 1, "Header"; Closing by the
// agent; docs/shell-seams.md, section 2): "Review and send (n)" and its count, and which controls and
// facts stay once the session is closed or the board has ended. A closed session has nothing to
// send and nothing to close; an ended board has no agent and no connection that can act, so it keeps
// the wordmark, the title and Help and shows no progress, no status, no Chat button and no View (its
// choices go through the connection and would revert). A closed session keeps View: its connection
// still works.

import { part } from "./dom.ts";

/** The words of the header's button: "Review and send (n)", and no number with none ready. */
export const sendWords = (ready: number): string =>
  ready === 0 ? "Review and send" : `Review and send (${ready})`;

/** Draws "Review and send (n)" and shows or hides the controls a closed session has no use for. */
export const drawHeader = (ready: number, closed: boolean): void => {
  const sendAll = part<HTMLButtonElement>("send-all");
  const label = sendAll.querySelector<HTMLElement>(".as-btn-label");
  if (label !== null) label.textContent = sendWords(ready);
  sendAll.disabled = ready === 0 || closed;
  for (const name of ["send-all", "close", "head-rule"]) part(name).hidden = closed;
};

/** The board ended in this tab: what informs about the session and the agent goes. */
export const endHeader = (): void => {
  for (const name of [
    "header-facts",
    "progress",
    "header-slot",
    "chat-status",
    "chat-toggle",
    "view-host",
  ]) {
    part(name).hidden = true;
  }
  for (const name of ["send-all", "close", "head-rule"]) part(name).hidden = true;
};
