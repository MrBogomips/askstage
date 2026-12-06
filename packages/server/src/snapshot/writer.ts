// The `snapshot` unit's writer: the `SnapshotWriter` port ask-core holds. It writes the Snapshot
// data as JSON through the file side, which prepares and checks the folder and writes the file.
// Without a session project root it refuses at once, before anything is read.

import { SnapshotWriteError, type SnapshotWriter } from "../core/index.ts";
import { refuse } from "./diagnostics.ts";
import { type SnapshotFilesOptions, snapshotFiles } from "./files.ts";

export type SnapshotWriterOptions = SnapshotFilesOptions;

/**
 * The session's Snapshot writer. `write` resolves with the file's absolute real path; it rejects
 * with a `SnapshotWriteError` when the file cannot be written.
 */
export const createSnapshotWriter = (options: SnapshotWriterOptions): SnapshotWriter => {
  const files = snapshotFiles(options);
  return {
    write: async (data) => {
      if (options.projectRoot === undefined) {
        return refuse(SnapshotWriteError.noProjectRoot(), options.report);
      }
      const text = `${JSON.stringify(data, null, 2)}\n`;
      return files.save({ askId: data.ask.askId, takenAt: data.takenAt, text });
    },
  };
};
