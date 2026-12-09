// The session pictures (FR-23; threat model, T-6 and T-14): each picture the feedback dialog sends
// is written under `MEDIA_FOLDER` with the Snapshot files' rules, so its name is the process's own,
// its folder's real path lies inside the project, no link is followed and no file is overwritten.
// An ask saves `FEEDBACK_LIMITS.picturesPerAsk` pictures at most; a picture not written gives its
// count back. The stderr lines are the Snapshot files' own, naming a picture.
//
// The store also keeps, in memory and for each ask, the pictures it wrote in this run, each with a
// number from 1 that is never used twice in the ask: the board's request to show a picture names
// it by that number and by nothing else (threat model, T-14, Issue #92). A later run knows none.

import { basename } from "node:path";
import { FEEDBACK_LIMITS, MEDIA_FOLDER } from "@askstage/contract";
import { SnapshotWriteError } from "../core/index.ts";
import type { ReportLine } from "./diagnostics.ts";
import { type SnapshotFilesOptions, snapshotFiles } from "./files.ts";

export type PictureStoreOptions = Omit<SnapshotFilesOptions, "folder"> & {
  /** The time a picture is named by. */
  readonly now: () => Date;
};

export type PictureSaved =
  /** The file, relative to the session project root, and its number in the ask. */
  | { readonly kind: "saved"; readonly path: string; readonly key: number }
  /** The ask has saved as many pictures as it may. */
  | { readonly kind: "spent" }
  /** The file could not be written: one line on stderr says why. */
  | { readonly kind: "failed" };

export type PictureStore = {
  /** Saves one picture's bytes for a well-formed ask ID; the caller checks that they are a PNG. */
  save(askId: string, bytes: Uint8Array): Promise<PictureSaved>;
  /**
   * The file (relative to the session project root) of the picture this run saved for the ask under
   * that number, or undefined for any other number, another ask's number included.
   */
  find(askId: string, key: number): string | undefined;
};

/** A Snapshot files line, about a picture. */
const pictureLine = (line: string): string => line.replaceAll("Snapshot", "picture");

export const createPictureStore = (options: PictureStoreOptions): PictureStore => {
  const report: ReportLine = (line) => options.report(pictureLine(line));
  const files = snapshotFiles({ ...options, folder: MEDIA_FOLDER, report });
  const saved = new Map<string, number>();
  const kept = new Map<string, Map<number, string>>();
  const count = (askId: string, by: number) => saved.set(askId, (saved.get(askId) ?? 0) + by);
  /** Keeps a written picture under the ask's next number. */
  const keep = (askId: string, path: string): number => {
    const own = kept.get(askId) ?? new Map<number, string>();
    kept.set(askId, own);
    const key = own.size + 1;
    own.set(key, path);
    return key;
  };
  return {
    find: (askId, key) => kept.get(askId)?.get(key),
    save: async (askId, bytes) => {
      if ((saved.get(askId) ?? 0) >= FEEDBACK_LIMITS.picturesPerAsk) return { kind: "spent" };
      // Counted before the write, so pictures sent together cannot pass the limit.
      count(askId, 1);
      try {
        const takenAt = options.now().toISOString();
        const file = await files.save({ askId, takenAt, text: bytes, extension: "png" });
        const path = `${MEDIA_FOLDER}/${basename(file.path)}`;
        return { kind: "saved", path, key: keep(askId, path) };
      } catch (error) {
        count(askId, -1);
        // The Snapshot files reported it; anything else is the caller's to report.
        if (error instanceof SnapshotWriteError) return { kind: "failed" };
        throw error;
      }
    },
  };
};
