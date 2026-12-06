// The pending asks the user sees beside the chat (FR-23; mod spec, "A subagent's board link",
// "Pending-asks list"; design decision 7, Pending asks; finding row 12). Each poll's list is kept for
// the band above the prompt (`band.ts`), which is redrawn only when the list changes, so an ask
// answered, closed or discarded leaves it. The engine draws that band on the terminal and desktop
// alone: while the session also draws on another surface, one status entry of one line reads
// "🙋 Askstage › <first title> · +<n> more" (PO decision on the band's recheck); it is set only when
// its text changes. A new ask a subagent owns gets one toast, "Askstage · <title> · <link>", since
// its own PostToolUse message stays in the subagent's transcript.
//
// Agent text is the contract's `agentTextPiece`: escapes shown, and a title cut to the notice
// limit; the toast's link, Askstage's own, is kept whole.

import { agentTextPiece, NOTICE_TEXT_MAX_CHARS, type PendingAsk } from "@askstage/contract";
import type { Memory } from "./memory.ts";
import type { ModApi } from "./mod-api.ts";

export const SEPARATOR = " · ";
export const HEAD = "Askstage";

/** Askstage's mark, which a terminal draws two columns wide. */
const MARK = "🙋";

/** The surfaces the engine draws the band above the prompt on; any other gets the status entry. */
export const BAND_SURFACES: ReadonlySet<string> = new Set(["terminal", "desktop"]);

export const points = (text: string): number => Array.from(text).length;

/** What begins each pending ask's row in the band, and the status entry. */
export const ROW_PREFIX = `${MARK} ${HEAD} › `;

/** The columns the prefix takes, its mark counted as two. */
export const ROW_PREFIX_COLUMNS = points(ROW_PREFIX) + 1;

/** The band's header. */
export const headerOf = (count: number): string => `${MARK} ${HEAD}${SEPARATOR}${count} pending`;

/** The status entry where a surface draws no band: the first ask's title, and how many more. */
const statusOf = (pending: readonly PendingAsk[]): string | undefined => {
  const [first] = pending;
  if (first === undefined) return undefined;
  const line = `${ROW_PREFIX}${agentTextPiece(first.title)}`;
  const more = pending.length - 1;
  return more === 0 ? line : `${line}${SEPARATOR}+${more} more`;
};

/** The toast of a subagent's new ask. */
export const toastLine = (ask: PendingAsk): string => {
  const room = NOTICE_TEXT_MAX_CHARS - points(`${HEAD}${SEPARATOR}`);
  return `${HEAD}${SEPARATOR}${agentTextPiece(ask.title, room)}${SEPARATOR}${ask.link}`;
};

const setStatus = (memory: Memory, $: ModApi, text: string | undefined): void => {
  if (text === memory.status) return;
  memory.status = text;
  $.ui.status(text);
};

// Keeps the list the band draws, and redraws it when the list changed.
const keepPending = (memory: Memory, $: ModApi, pending: readonly PendingAsk[]): void => {
  if (JSON.stringify(pending) === JSON.stringify(memory.pending)) return;
  memory.pending = pending;
  $.ui.invalidate("ui.render");
};

/**
 * Shows a poll's pending asks: the band, the status entry while a surface draws no band, and a
 * toast for each new subagent's ask.
 */
export const showPending = async (
  memory: Memory,
  $: ModApi,
  pending: readonly PendingAsk[],
): Promise<void> => {
  keepPending(memory, $, pending);
  const surfaces = await $.session.surfaces();
  const bandless = surfaces.some((surface) => !BAND_SURFACES.has(surface));
  setStatus(memory, $, bandless ? statusOf(pending) : undefined);
  for (const ask of pending) {
    if (ask.agent_id === undefined || memory.toasted.has(ask.askId)) continue;
    memory.toasted.add(ask.askId);
    $.ui.toast(toastLine(ask));
  }
};

/** No session process: no ask is pending. */
export const clearPending = (memory: Memory, $: ModApi): void => {
  keepPending(memory, $, []);
  setStatus(memory, $, undefined);
};
