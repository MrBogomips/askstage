// A Snapshot's data, gathered from what ask-core shows of one ask at one moment: pure, over what
// the `snapshot` command reads from the aggregate in one step. It holds the ask as the board shows
// it, who asked, and the whole log; it reads no board link and no agent status.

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
  readonly log: readonly OutputEvent[];
  readonly takenAt: string;
  readonly asked?: WhoAsked;
};

export const gatherSnapshot = ({
  epoch,
  ask,
  log,
  takenAt,
  asked,
}: SnapshotSources): SnapshotData => ({
  version: SNAPSHOT_DATA_VERSION,
  epoch,
  takenAt,
  ask,
  ...(asked === undefined ? {} : { asked }),
  log,
});
