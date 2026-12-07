// What the header shows of the board's state (EXPERIENCE.md, section 1, "Header"; Closing by the
// agent; docs/shell-seams.md, section 2): "Send n answers" and its count, and which controls and
// facts stay once the session is closed or the board has ended. A closed session has nothing to
// send and nothing to close; an ended board has no agent, so it keeps the wordmark, the title, View
// and Help and shows no progress, no status and no Chat button.

import { part } from "./dom.ts";

/** The words of "Send n answers": "Send answers" with none ready. */
export const sendWords = (ready: number): string =>
  ready === 0 ? "Send answers" : `Send ${ready} answer${ready === 1 ? "" : "s"}`;

/** Draws "Send n answers" and shows or hides the controls a closed session has no use for. */
export const drawHeader = (ready: number, closed: boolean): void => {
  const sendAll = part<HTMLButtonElement>("send-all");
  const label = sendAll.querySelector<HTMLElement>(".as-btn-label");
  if (label !== null) label.textContent = sendWords(ready);
  sendAll.disabled = ready === 0 || closed;
  for (const name of ["send-all", "close", "head-rule"]) part(name).hidden = closed;
};

/** The board ended in this tab: what informs about the session and the agent goes. */
export const endHeader = (): void => {
  for (const name of ["header-facts", "progress", "header-slot", "chat-status", "chat-toggle"]) {
    part(name).hidden = true;
  }
  for (const name of ["send-all", "close", "head-rule"]) part(name).hidden = true;
};
