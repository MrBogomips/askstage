// The files a link names (page contract, section 3.1; threat model T-6 and T-16), confined to the
// project root as a page file is, through the page-file reader's own open: no symbolic link followed
// at any position, a regular file with one name. Four looks, each made on its own open, never on a
// name checked earlier:
// - `check`, when an `ask` or an `update` declares the link: the file is opened and its type and
//   number of names are taken from the descriptor; nothing is read;
// - `read`, when the user asks for the Markdown view: the reader's rules, at the view's limit;
// - `readBytes`, when the view asks for a picture: the same rules at the picture's limit, with no
//   check that the bytes are UTF-8;
// - `absolutePath`, when the user asks for the system's application: the check made again, and the
//   real project root joined with the segments the grammar gave.
// A refusal is a value, never an exception, and says nothing of what a link on the path points to.

import { closeSync, constants, fstatSync } from "node:fs";
import { LINK_VIEW_BYTES, linkFileSegments } from "@askstage/contract";
import type {
  LinkFileBytes,
  LinkFileCheck,
  LinkFilePath,
  LinkFileRead,
  LinkFileRefusal,
  LinkFiles,
} from "./core/index.ts";
import { type ConfinedOpener, namedNow, openConfined, readOpened } from "./page-files.ts";

type Opened =
  | {
      readonly ok: true;
      readonly fd: number;
      readonly path: string;
      readonly segments: readonly string[];
    }
  | { readonly ok: false; readonly reason: LinkFileRefusal };

const NO_ROOT: Opened = { ok: false, reason: "not-found" };

// The file opened for reading, or why not.
const openLink = (root: string | undefined, file: unknown, open: ConfinedOpener): Opened => {
  if (root === undefined) return NO_ROOT;
  const segments = linkFileSegments(file);
  if (segments === undefined) return { ok: false, reason: "invalid-path" };
  const opened = open(root, segments, constants.O_RDONLY);
  if (!opened.ok)
    return { ok: false, reason: opened.reason === "not-found" ? "not-found" : "not-a-file" };
  return { ok: true, fd: opened.fd, path: opened.path, segments };
};

// Runs `use` on the open file and closes it; a failure of the file system is a refusal.
const withLink = <T>(
  opened: Extract<Opened, { ok: true }>,
  use: (opened: Extract<Opened, { ok: true }>) => T,
  failed: T,
): T => {
  try {
    return use(opened);
  } catch {
    return failed;
  } finally {
    closeSync(opened.fd);
  }
};

const regular = (fd: number): boolean => {
  const stat = fstatSync(fd, { bigint: true });
  return stat.isFile() && stat.nlink === 1n;
};

const NOT_A_FILE = { ok: false, reason: "not-a-file" } as const;

/**
 * The link files of a session over its project root; with none, every look is refused as
 * not-found. `open` is the confined open: `openConfined` unless a test walks folders its own way.
 */
export const linkFilesOf = (
  projectRoot: string | undefined,
  open: ConfinedOpener = openConfined,
): LinkFiles => {
  const check = (file: string): LinkFileCheck => {
    const opened = openLink(projectRoot, file, open);
    if (!opened.ok) return opened;
    return withLink(
      opened,
      ({ fd }): LinkFileCheck => (regular(fd) ? { ok: true } : NOT_A_FILE),
      NOT_A_FILE,
    );
  };
  const read = (file: string): LinkFileRead => {
    const opened = openLink(projectRoot, file, open);
    if (!opened.ok) return opened;
    const root = projectRoot as string;
    return withLink(
      opened,
      ({ fd, segments }): LinkFileRead => {
        const result = readOpened(fd, () => namedNow(root, segments, open), LINK_VIEW_BYTES);
        if (!result.ok)
          return {
            ok: false,
            reason: result.reason === "invalid-path" ? "not-a-file" : result.reason,
          };
        // Decoded again for its text: the reader has held it to UTF-8 already.
        return {
          ok: true,
          text: new TextDecoder("utf-8", { fatal: true }).decode(result.bytes),
          bytes: result.bytes.length,
        };
      },
      NOT_A_FILE,
    );
  };
  const readBytes = (file: string, limit: number): LinkFileBytes => {
    const opened = openLink(projectRoot, file, open);
    if (!opened.ok) return opened;
    const root = projectRoot as string;
    return withLink(
      opened,
      ({ fd, segments }): LinkFileBytes => {
        const result = readOpened(fd, () => namedNow(root, segments, open), limit, false);
        if (result.ok) return { ok: true, bytes: result.bytes };
        // Not text is no reason here: the check that says it is not made.
        return {
          ok: false,
          reason: result.reason === "too-large" ? "too-large" : "not-a-file",
        };
      },
      NOT_A_FILE,
    );
  };
  const absolutePath = (file: string): LinkFilePath => {
    const opened = openLink(projectRoot, file, open);
    if (!opened.ok) return opened;
    return withLink(
      opened,
      ({ fd, path }): LinkFilePath => (regular(fd) ? { ok: true, path } : NOT_A_FILE),
      NOT_A_FILE,
    );
  };
  return { check, read, readBytes, absolutePath };
};
