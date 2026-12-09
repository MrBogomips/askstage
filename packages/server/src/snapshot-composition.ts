// Snapshots as the session process composes them: the `snapshot` unit's writer over the session
// project root, the real path of `CLAUDE_PROJECT_DIR`, with `ensureProjectFolders` as its preparer
// and the Snapshot folder in effect. Nothing is read or created until a Snapshot is taken. The
// session pictures the feedback dialog sends go through the same unit, into `.askstage/media/`.

import { randomBytes } from "node:crypto";
import { closeSync, constants, fstatSync } from "node:fs";
import { MEDIA_FOLDER, SNAPSHOT_FOLDER } from "@askstage/contract";
import type { HostPictures, PictureLocated } from "./board-host/index.ts";
import type { CorePorts } from "./core/index.ts";
import type { Environment } from "./notifier/index.ts";
import { openConfined } from "./page-files.ts";
import { ensureProjectFolders } from "./project-folders.ts";
import { sessionProjectRoot } from "./push-composition.ts";
import { createPictureStore, createSnapshotWriter } from "./snapshot/index.ts";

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

/**
 * The picture's absolute path if `file` (relative to the project root, under `MEDIA_FOLDER`) is
 * still there as a plain file: opened again from the root with no symbolic link followed at any
 * position of the path, the type taken from the descriptor (threat model, T-14).
 */
const lookAgain = (projectRoot: string | undefined, file: string): PictureLocated => {
  const name = file.slice(MEDIA_FOLDER.length + 1);
  if (projectRoot === undefined || !file.startsWith(`${MEDIA_FOLDER}/`) || name.includes("/")) {
    return { kind: "missing" };
  }
  const opened = openConfined(projectRoot, [...MEDIA_FOLDER.split("/"), name], constants.O_RDONLY);
  if (!opened.ok) return { kind: "missing" };
  try {
    return fstatSync(opened.fd).isFile()
      ? { kind: "found", path: opened.path }
      : { kind: "missing" };
  } catch {
    return { kind: "missing" };
  } finally {
    closeSync(opened.fd);
  }
};

/**
 * The board host's picture store: the session pictures, under the session project root's media
 * folder, and the look at one again when the dialog asks to show it (Issue #92).
 */
export const composePictures = (options: SnapshotOptions): HostPictures => {
  const projectRoot = sessionProjectRoot(options.env);
  const store = createPictureStore({
    projectRoot,
    prepareFolders: ensureProjectFolders,
    randomness: { bytes: (count) => randomBytes(count) },
    report: options.stderr,
    now: () => new Date(),
  });
  return {
    save: store.save,
    locate: (askId, key) => {
      const file = store.find(askId, key);
      return file === undefined ? { kind: "unknown" } : lookAgain(projectRoot, file);
    },
  };
};
