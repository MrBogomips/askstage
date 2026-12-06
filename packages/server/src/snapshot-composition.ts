// Snapshots as the session process composes them: the `snapshot` unit's writer over the session
// project root, the real path of `CLAUDE_PROJECT_DIR`, with `ensureProjectFolders` as its preparer
// and the Snapshot folder in effect. Nothing is read or created until a Snapshot is taken. The
// session pictures the feedback dialog sends go through the same unit, into `.askstage/media/`.

import { randomBytes } from "node:crypto";
import { SNAPSHOT_FOLDER } from "@askstage/contract";
import type { CorePorts } from "./core/index.ts";
import type { Environment } from "./notifier/index.ts";
import { ensureProjectFolders } from "./project-folders.ts";
import { sessionProjectRoot } from "./push-composition.ts";
import { createPictureStore, createSnapshotWriter, type PictureStore } from "./snapshot/index.ts";

export type SnapshotOptions = {
  readonly env: Environment;
  /** Writes one diagnostics line to stderr. */
  readonly stderr: (line: string) => void;
};

/**
 * Builds ask-core's Snapshot port; `folder` reads the Snapshot folder in effect at each Snapshot.
 */
export const composeSnapshots = (
  options: SnapshotOptions,
  folder: () => string = () => SNAPSHOT_FOLDER,
): Pick<CorePorts, "snapshots"> => {
  const writer = createSnapshotWriter({
    projectRoot: sessionProjectRoot(options.env),
    folder,
    prepareFolders: ensureProjectFolders,
    randomness: { bytes: (count) => randomBytes(count) },
    report: options.stderr,
  });
  return { snapshots: { writer } };
};

/** The board host's picture store: the session pictures, under the session project root's media folder. */
export const composePictures = (options: SnapshotOptions): PictureStore =>
  createPictureStore({
    projectRoot: sessionProjectRoot(options.env),
    prepareFolders: ensureProjectFolders,
    randomness: { bytes: (count) => randomBytes(count) },
    report: options.stderr,
    now: () => new Date(),
  });
