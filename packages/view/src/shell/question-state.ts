// The state of a question in the list, as one line (EXPERIENCE.md, section 2): the state's icon and
// its words, or, while a change is asked, the pencil and "Change asked · rewriting" in its place. The
// rail's item and the strip's step draw it the same way, so the look has one rule for both. An open
// question has none: it is the title only.

import { el, theirs } from "./dom.ts";
import { icon } from "./icon.ts";
import type { IconName } from "./icons.ts";
import { LIST_STATE_LOOK, LIST_STATE_TEXT, type ListEntry } from "./model.ts";

/** What stands in place of the state from the user's change request until the agent rewrites. */
export const CHANGE_ASKED_TEXT = "Change asked · rewriting";

/** What a ready answer says once the page changed it after the user read its value. */
export const READY_CHANGED_TEXT = "Ready · changed";

const line = (
  part: string,
  state: string,
  name: IconName,
  changed: boolean,
  ...words: (Node | string)[]
) =>
  el(
    "span",
    {
      "data-shell": part,
      class: "as-state as-q-state",
      "data-state": state,
      ...(changed ? { "data-changed": "" } : {}),
    },
    icon(name, "s"),
    el("span", { class: "as-q-words" }, ...words),
  );

/**
 * The state's line for a list entry, or none while it is open. `summary` is whether a sent
 * answer's summary follows the state (the rail does; a step is too narrow for it). Nothing here
 * goes into an attribute: the summary is the agent's, and is written as text inside a `bdi`.
 */
export const stateLine = (
  entry: ListEntry,
  changeAsked: boolean,
  summary: boolean,
): HTMLElement | undefined => {
  if (changeAsked) return line("question-change", "change", "change", false, CHANGE_ASKED_TEXT);
  if (entry.state === "open") return undefined;
  const state = LIST_STATE_LOOK[entry.state];
  const changed = entry.changed === true;
  const words = changed ? READY_CHANGED_TEXT : LIST_STATE_TEXT[entry.state];
  if (!summary || entry.summary === undefined) {
    return line("question-state", state, state as IconName, changed, words);
  }
  return line(
    "question-state",
    state,
    state as IconName,
    changed,
    `${words} · `,
    el("span", { "data-shell": "question-summary", class: "as-q-sum" }, theirs(entry.summary)),
  );
};
