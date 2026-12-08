// The notice of a closed session (EXPERIENCE.md, "Closing by the agent"; docs/shell-seams.md,
// section 2, parts `notice-box` and `notice`). After the agent closed it holds the shell's sentence,
// the agent's reason in quotes and the counts, said long and short: the look shows one of the two
// by the window's size, and the other is `display: none`, so a screen reader hears one. The counts
// come from the board's state, never from text. A session the user or AskStage closed keeps its own
// words. The reason is the agent's text: it goes in as text, in a `bdi`, never in an attribute.

import type { ClosedBy } from "@askstage/contract";
import { el, theirs } from "./dom.ts";

export type ClosedNotice = {
  readonly by: ClosedBy;
  readonly reason?: string;
  /** The answers the agent received: the questions answered. */
  readonly received: number;
  /** The answers drafted and not sent, which the closing discarded. */
  readonly discarded: number;
};

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** The counts in full, for a window with room: what was received, what was discarded, read-only. */
export const longCounts = (received: number, discarded: number): string => {
  const lost =
    discarded === 0
      ? ""
      : ` ${discarded} ${plural(discarded, "answer was", "answers were")} not sent and ${plural(discarded, "is", "are")} discarded: the agent will not see ${plural(discarded, "it", "them")}.`;
  return `${received} ${plural(received, "answer was", "answers were")} received.${lost} The page is read-only.`;
};

/** The counts in short, for a small window, where what was discarded must never scroll away. */
export const shortCounts = (received: number, discarded: number): string => {
  const lost =
    discarded === 0
      ? ""
      : ` · ${discarded} unsent ${plural(discarded, "answer", "answers")} discarded`;
  return `${received} ${plural(received, "answer", "answers")} received${lost}.`;
};

const WHO = {
  user: "You closed this session",
  agent: "The agent closed this session",
  askstage: "This session closed: the agent that asked has finished",
} as const;

/** Draws the notice in `notice`, in place of what it held. */
export const drawClosedNotice = (notice: HTMLElement, spec: ClosedNotice): void => {
  if (spec.by === "agent") {
    notice.replaceChildren(
      el("strong", {}, `${WHO.agent}.`),
      ...(spec.reason === undefined
        ? []
        : [" ", el("q", { class: "as-notice-reason" }, theirs(spec.reason))]),
      el("span", { class: "as-notice-long" }, longCounts(spec.received, spec.discarded)),
      el("span", { class: "as-notice-short" }, shortCounts(spec.received, spec.discarded)),
    );
    return;
  }
  const dropped =
    spec.discarded === 0
      ? ""
      : ` ${spec.discarded} unsent answer${spec.discarded === 1 ? " was" : "s were"} discarded.`;
  notice.replaceChildren(
    WHO[spec.by],
    ...(spec.reason === undefined ? ["."] : [": ", theirs(spec.reason)]),
    `${dropped} The page is read-only.`,
  );
};
