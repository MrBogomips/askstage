// What a press of "Open in its application" says, under a row of the Links dialog and in the head
// of the Markdown view (EXPERIENCE.md, "Links", 4): one place, so the two say the same. A file's path
// in a message is the link's own text and is shown apart, in a `bdi`.

import type { Reply } from "../connection.ts";
import { el } from "../dom.ts";
import { OPEN_ASKED, OPEN_OFFLINE, openRefusal, type Words } from "./words.ts";

export type Outcome = "asked" | "refused";

/** The words under a row, or in the view's head, and which of the two they are. */
export const say = (node: HTMLElement, words: Words, outcome: Outcome): void => {
  node.replaceChildren(
    ...words.map((word) => (typeof word === "string" ? word : el("bdi", {}, word.file))),
  );
  node.dataset.outcome = outcome;
};

export const clear = (node: HTMLElement): void => {
  node.replaceChildren();
  delete node.dataset.outcome;
};

/** How the session's answer to `open` for the link's `file` is told. */
export const openOutcome = (
  reply: Reply,
  file: string,
): { readonly words: Words; readonly outcome: Outcome } => {
  if (reply.type === "done") return { words: [OPEN_ASKED], outcome: "asked" };
  if (reply.type === "offline") return { words: [OPEN_OFFLINE], outcome: "refused" };
  const reason = reply.type === "refused" ? reply.reason : "unexpected";
  return { words: openRefusal(reason, file), outcome: "refused" };
};
