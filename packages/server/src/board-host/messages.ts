// The messages `board-host` sends over the board protocol: built from what ask-core shows of an ask,
// and refusals whose detail fits the contract's limit.

import {
  BOARD_PROTOCOL_VERSION,
  type BoardClosing,
  type DiscardReason,
  type HostMessage,
  type PictureMime,
  REFUSAL_DETAIL_MAX_CHARS,
  type RefusalReason,
} from "@askstage/contract";
import type { Problem } from "@askstage/contract/validate";
import type { BoardView } from "../core/index.ts";

const version = BOARD_PROTOCOL_VERSION;

/** What ask-core shows of an ask that is not discarded: its board is told with `discarded`. */
export type OpenAskView = Exclude<BoardView, { readonly state: "discarded" }>;

export const boardMessage = (view: OpenAskView): HostMessage => ({
  version,
  type: "board",
  document: view.document,
});

/**
 * The ask's state and every question's, each answer with whether the agent has received it, the
 * drafts, the thread's window, the activity line and how the ask closed; from minor 1.2 the user's
 * preferences, the agent's status and when the ask started.
 */
export const stateMessage = (view: OpenAskView): HostMessage => ({
  version,
  type: "state",
  ...view.status,
});

export const MOVED: HostMessage = { version, type: "moved" };

/** The ask was discarded: at the session's exit, or past the grace period. */
export const discardedMessage = (reason: DiscardReason): HostMessage => ({
  version,
  type: "discarded",
  reason,
});

/** The ask is closed: its board locks. `askstage` stands for the end of a subagent that owned it. */
export const closedMessage = (closing: Pick<BoardClosing, "by" | "reason">): HostMessage => ({
  version,
  type: "closed",
  by: closing.by,
  ...(closing.reason === undefined ? {} : { reason: closing.reason }),
});

/** A page ticket: the address the shell sets as the page frame's `src`. */
export const issuedMessage = (
  id: number,
  file: string,
  rev: number,
  path: string,
): HostMessage => ({
  version,
  type: "issued",
  id,
  file,
  rev,
  path,
});

/** A request applied; `sent` names the questions a Send handed to the agent. */
export const doneMessage = (id: number, sent?: readonly string[]): HostMessage => ({
  version,
  type: "done",
  id,
  ...(sent === undefined || sent.length === 0 ? {} : { sent }),
});

/**
 * A linked Markdown file's text, as it is now, for the request that named the link; `file` is the
 * path of the file a `read` with `via` reached, and a plain `read` has none.
 */
export const documentMessage = (
  id: number,
  key: number,
  text: string,
  file?: string,
): HostMessage => ({
  version,
  type: "document",
  id,
  key,
  text,
  ...(file === undefined ? {} : { file }),
});

/** A picture of the project, as base64 data of the media type its extension names. */
export const pictureMessage = (
  id: number,
  key: number,
  mime: PictureMime,
  data: string,
  width: number,
  height: number,
): HostMessage => ({ version, type: "picture", id, key, mime, data, width, height });

/** Text cut to the contract's limit on a refusal's detail, in code points as the schema counts. */
export const cutDetail = (text: string): string => {
  const points = Array.from(text);
  if (points.length === 0) return "refused";
  if (points.length <= REFUSAL_DETAIL_MAX_CHARS) return text;
  return `${points.slice(0, REFUSAL_DETAIL_MAX_CHARS - 1).join("")}…`;
};

const PROBLEMS_SHOWN = 5;

/** The detail of a schema refusal: the first problems, each at its path unless it names its type. */
export const problemsDetail = (problems: readonly Problem[]): string =>
  problems
    .slice(0, PROBLEMS_SHOWN)
    .map(({ path, message }) =>
      path === "/" || path === "/type" ? message : `${path}: ${message}`,
    )
    .join("; ");

/** A refusal; `id` names the request it answers, when the request had one. */
export const refusedMessage = (
  reason: RefusalReason,
  detail: string,
  id?: number,
): HostMessage => ({
  version,
  type: "refused",
  ...(id === undefined ? {} : { id }),
  reason,
  detail: cutDetail(detail),
});
