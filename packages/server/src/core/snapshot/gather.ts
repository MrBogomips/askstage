// A Snapshot's data, gathered from what ask-core shows of one ask at one moment: pure, over what
// the `snapshot` command reads from the aggregate in one step. It holds the ask as the board shows
// it, who asked, and the whole log; it reads no board link and no agent status. It holds no draft and
// no page content: the shell's view carries pages by file and revision only, and its drafts are
// taken out here.

import type { OutputEvent } from "@askstage/contract";
import type { AskView } from "../ask.ts";
import type { WhoAsked } from "../push/ports.ts";

/** The version of the Snapshot data's own shape. */
export const SNAPSHOT_DATA_VERSION = "1.0";

/** What ask-core shows of an ask that is not discarded: the only kind a Snapshot is taken of. */
export type OpenAskView = Exclude<AskView, { readonly state: "discarded" }>;

/** What a Snapshot file holds. */
export type SnapshotData = {
  readonly version: typeof SNAPSHOT_DATA_VERSION;
  readonly epoch: string;
  /** RFC 3339 UTC, from the core's clock. */
  readonly takenAt: string;
  readonly ask: OpenAskView;
  readonly asked?: WhoAsked;
  /** The whole log, each event with its cursor. */
  readonly log: readonly OutputEvent[];
};

export type SnapshotSources = {
  readonly epoch: string;
  readonly ask: OpenAskView;
  /** The whole thread the session keeps; the view's own, a window of it, when not given. */
  readonly thread?: OpenAskView["status"]["thread"];
  readonly log: readonly OutputEvent[];
  readonly takenAt: string;
  readonly asked?: WhoAsked;
};

/**
 * The view without its drafts, which no record of the session holds, nor their count: how many the
 * closing discarded is for the user's eyes only (page contract, section 6.3).
 */
const withoutDrafts = (
  ask: OpenAskView,
  thread: OpenAskView["status"]["thread"] = ask.status.thread,
): OpenAskView => {
  const { closed, ...status } = ask.status;
  const closing =
    closed === undefined
      ? {}
      : {
          closed: {
            by: closed.by,
            ...(closed.reason === undefined ? {} : { reason: closed.reason }),
          },
        };
  return {
    ...ask,
    status: {
      ...status,
      ...closing,
      thread,
      questions: ask.status.questions.map(({ draft: _, ...question }) => question),
    },
  } as OpenAskView;
};

export const gatherSnapshot = ({
  epoch,
  ask,
  thread,
  log,
  takenAt,
  asked,
}: SnapshotSources): SnapshotData => ({
  version: SNAPSHOT_DATA_VERSION,
  epoch,
  takenAt,
  ask: withoutDrafts(ask, thread),
  ...(asked === undefined ? {} : { asked }),
  log,
});
