// The files a link names (page contract, section 3.1; threat model T-6 and T-16), confined to the
// project root as a page file is, through the page-file reader's own open: no symbolic link followed
// at any position, a regular file with one name. Four looks, each made on its own open, never on a
// name checked earlier:
// - `check`, when an `ask` or an `update` declares the link: the file is opened and its type and
//   number of names are taken from the descriptor; nothing is read;
// - `read`, when the user asks for the Markdown view, and for each Markdown file a link in it
//   leads to (Issue #124): the reader's rules, at the view's limit, with its change-time rule
//   against a hard link added and removed during the read (a file changed a moment ago is read
//   after a short wait that does not stop the process, Issue #127; threat model T-6, R-6);
// - `readBytes`, when the view asks for a picture: the same rules at the picture's limit, with no
//   check that the bytes are UTF-8;
// - `absolutePath`, when the user asks for the system's application: the check made again, and the
//   real project root joined with the segments the grammar gave.
// A refusal is a value, never an exception, and says nothing of what a link on the path points to.

import { closeSync, constants } from "node:fs";
import {
  IWORK_EXTENSIONS,
  isIworkBytes,
  LINK_VIEW_BYTES,
  linkFileExtension,
  linkFileSegments,
  ZIP_SIGNATURE,
} from "@askstage/contract";
import type {
  LinkFileAccess,
  LinkFileBytes,
  LinkFileCheck,
  LinkFilePath,
  LinkFileRead,
  LinkFileRefusal,
  LinkFiles,
  LinkReadRefusal,
} from "./core/index.ts";
import {
  callBudget,
  type Fresh,
  isFresh,
  type Looks,
  REAL_LOOKS,
  settled,
  type WaitBudget,
} from "./file-looks.ts";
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

const regular = (fd: number, looks: Looks): boolean => {
  const stat = looks.fstat(fd);
  return stat.isFile() && stat.nlink === 1n;
};

// Whether the open file starts as an iWork document does, a ZIP archive: `key` is also the extension
// of a private key, and nothing else is handed to the opener under an iWork name (Issue #196). The
// descriptor is the one the regular-file look was made on, at its start; four bytes are read.
const looksLikeIwork = (fd: number, looks: Looks): boolean => {
  const head = Buffer.alloc(ZIP_SIGNATURE.length);
  const got = looks.read(fd, head, 0, head.length);
  return isIworkBytes(head.subarray(0, got));
};

const isIworkName = (segments: readonly string[]): boolean =>
  (IWORK_EXTENSIONS as readonly string[]).includes(linkFileExtension(segments.at(-1) ?? "") ?? "");

const NOT_A_FILE = { ok: false, reason: "not-a-file" } as const;

// A `not-a-file` for a file that kept changing, or whose change time is ahead of the clock.
const CHANGING = { ok: false, reason: "not-a-file", changing: true } as const;

// The bytes of a linked file, or why not.
type Got =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly reason: LinkReadRefusal; readonly changing?: true };

/**
 * The link files of a session over its project root; with none, every look is refused as
 * not-found. `open` is the confined open: `openConfined` unless a test walks folders its own way.
 */
export const linkFilesOf = (
  projectRoot: string | undefined,
  open: ConfinedOpener = openConfined,
  looks: Looks = REAL_LOOKS,
): LinkFiles => {
  const check = (file: string): LinkFileCheck => {
    const opened = openLink(projectRoot, file, open);
    if (!opened.ok) return opened;
    return withLink(
      opened,
      ({ fd }): LinkFileCheck => (regular(fd, looks) ? { ok: true } : NOT_A_FILE),
      NOT_A_FILE,
    );
  };
  const absolutePath = (file: string): LinkFilePath => {
    const opened = openLink(projectRoot, file, open);
    if (!opened.ok) return opened;
    return withLink(
      opened,
      ({ fd, path, segments }): LinkFilePath => {
        if (!regular(fd, looks)) return NOT_A_FILE;
        if (isIworkName(segments) && !looksLikeIwork(fd, looks)) {
          return { ok: false, reason: "not-iwork" };
        }
        return { ok: true, path };
      },
      NOT_A_FILE,
    );
  };
  // The one reader of a linked file's content: the open, the looks and the wait for a file that was
  // changed a moment ago. The reads of one request of the view (the documents on its walk, then
  // the picture) share the one wait of the `budget` its `forRequest` gave them.
  const readerOf = (budget?: WaitBudget): Omit<LinkFileAccess, "forRequest"> => {
    const readFile = (file: string, limit: number, text: boolean): Promise<Got> =>
      settled(
        (before): Got | Fresh => {
          const opened = openLink(projectRoot, file, open);
          if (!opened.ok) return opened;
          const root = projectRoot as string;
          return withLink<Got | Fresh>(
            opened,
            ({ fd, segments }): Got | Fresh => {
              const result = readOpened(
                fd,
                () => namedNow(root, segments, open, looks),
                before,
                limit,
                looks,
                text,
              );
              if (isFresh(result) || result.ok) return result;
              return {
                ok: false,
                reason: result.reason === "invalid-path" ? "not-a-file" : result.reason,
                ...(result.changing === true ? { changing: true as const } : {}),
              };
            },
            NOT_A_FILE,
          );
        },
        CHANGING,
        looks,
        budget,
      );
    const read = async (file: string): Promise<LinkFileRead> => {
      const got = await readFile(file, LINK_VIEW_BYTES, true);
      if (!got.ok) return got;
      // Decoded again for its text: the reader has held it to UTF-8 already.
      return {
        ok: true,
        text: new TextDecoder("utf-8", { fatal: true }).decode(got.bytes),
        bytes: got.bytes.length,
      };
    };
    const readBytes = async (file: string, limit: number): Promise<LinkFileBytes> => {
      const got = await readFile(file, limit, false);
      if (got.ok) return got;
      // Not text is no reason here: the check that says it is not made.
      return {
        ok: false,
        reason: got.reason === "not-text" ? "not-a-file" : got.reason,
        ...(got.changing === true ? { changing: true as const } : {}),
      };
    };
    return { read, readBytes, absolutePath };
  };
  return { check, ...readerOf(), forRequest: () => readerOf(callBudget()) };
};
