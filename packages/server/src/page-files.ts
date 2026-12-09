// Reads a page file the agent named, confined to <project root>/.askstage/pages (page contract,
// section 4.1; threat model T-6), and opens files under the project root without following a link.
// A page file is read once, when an ask or an update declares it; HTTP never names a path.
//
// Every check is made on the opened file, not on its name: a name can be swapped between a check
// and the open (a time-of-check to time-of-use race), so a check on the name proves nothing about
// the file that is then read.

import {
  type BigIntStats,
  closeSync,
  constants,
  lstatSync,
  mkdirSync,
  openSync,
  realpathSync,
} from "node:fs";
import { sep } from "node:path";
import { isPagePath, PAGE_LIMITS } from "@askstage/contract";
import type { PageFileRead, PageFileRefusal, PageFiles } from "./core/index.ts";
import { errorCode } from "./file-errors.ts";
import {
  callBudget,
  type Fresh,
  isAhead,
  isFresh,
  type Looks,
  REAL_LOOKS,
  settled,
  settledAt,
  type WaitBudget,
} from "./file-looks.ts";

export type ConfinedOpen =
  | { readonly ok: true; readonly fd: number; readonly path: string }
  | { readonly ok: false; readonly reason: "not-found" | "not-a-file" | "exists" };

/** The open that `readOpened` and `namedNow` look a name up with: `openConfined`, or a test's walk. */
export type ConfinedOpener = (
  projectRoot: string,
  segments: readonly string[],
  flags: number,
) => ConfinedOpen;

const refused = (reason: PageFileRefusal): PageFileRead => ({ ok: false, reason });

/** A `not-a-file` for a file that kept changing, or whose change time is ahead of the clock (Issue #128). */
const CHANGING: PageFileRead = { ok: false, reason: "not-a-file", changing: true };

/** darwin: fail with ELOOP when any component of the path is a symbolic link. */
const O_NOFOLLOW_ANY = 0x20000000;

/**
 * Opens `<project root>/<segments>` so that no symbolic link below the root is followed, whatever
 * another process does to the path meanwhile. The caller closes the descriptor.
 * The root itself is resolved once: its own ancestors are the user's, not the agent's.
 * O_NONBLOCK is always added, so that opening a FIFO or a device the agent planted never blocks the
 * session process; the file type is checked on the descriptor afterwards.
 */
export function openConfined(
  projectRoot: string,
  segments: readonly string[],
  flags: number,
): ConfinedOpen {
  let root: string;
  try {
    root = realpathSync(projectRoot);
  } catch {
    return { ok: false, reason: "not-found" };
  }
  const path = [root, ...segments].join(sep);
  try {
    if (process.platform === "darwin") {
      // darwin refuses the two no-follow flags together (EINVAL): the wider one covers the last
      // component too. The kernel checks every component in the same call as the open, so there is
      // no window between a check and the open for a swap to use.
      return {
        ok: true,
        fd: openSync(path, flags | constants.O_NONBLOCK | O_NOFOLLOW_ANY, 0o600),
        path,
      };
    }
    if (process.platform === "linux") return openBelow(root, segments, flags);
  } catch (error) {
    const code = errorCode(error);
    return {
      ok: false,
      reason: code === "ENOENT" ? "not-found" : code === "EEXIST" ? "exists" : "not-a-file",
    };
  }
  // No way is known here to refuse a link at every position of the path: fail closed.
  return { ok: false, reason: "not-a-file" };
}

/** The path that opens `name` inside the folder open as `folderFd`, at `folderPath`. */
export type ChildPath = (folderFd: number, folderPath: string, name: string) => string;

/** Linux: the kernel's name for the open folder, so the look-up starts from that very folder. */
const procChild: ChildPath = (folderFd, _folderPath, name) => `/proc/self/fd/${folderFd}/${name}`;

/**
 * Linux has no flag that refuses a link at any position of a path, so the path is walked one
 * component at a time from the resolved root. Each folder is opened through the descriptor of the
 * one before it (`childOf`), without following a link, and the last component the same way: a link
 * at any position fails with ELOOP whatever it points to, and nothing is created or read in a
 * folder other than the one that was opened, even if the path is swapped meanwhile. Throws the
 * failed open's error, which openConfined maps to a refusal.
 */
export function openBelow(
  root: string,
  segments: readonly string[],
  flags: number,
  childOf: ChildPath = procChild,
): ConfinedOpen {
  const path = [root, ...segments].join(sep);
  const last = segments.at(-1);
  if (last === undefined)
    return { ok: true, fd: openSync(root, flags | constants.O_NONBLOCK), path };
  let folderFd = openSync(root, constants.O_RDONLY | constants.O_DIRECTORY);
  let folderPath = root;
  try {
    for (const segment of segments.slice(0, -1)) {
      const next = openSync(
        childOf(folderFd, folderPath, segment),
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
      );
      closeSync(folderFd);
      folderFd = next;
      folderPath += sep + segment;
    }
    const fd = openSync(
      childOf(folderFd, folderPath, last),
      flags | constants.O_NONBLOCK | constants.O_NOFOLLOW,
      0o600,
    );
    return { ok: true, fd, path };
  } finally {
    closeSync(folderFd);
  }
}

/**
 * Creates the folders one at a time, each a real folder under real folders: before a folder is
 * made, its parent is opened without following a link. A link swapped in between that look and
 * the creation could still get an empty folder made elsewhere; a file that follows is never
 * written there, because its own open follows no link.
 */
export function makeFolders(projectRoot: string, segments: readonly string[]): boolean {
  for (let depth = 0; depth < segments.length; depth++) {
    const parent = openConfined(
      projectRoot,
      segments.slice(0, depth),
      constants.O_RDONLY | constants.O_DIRECTORY,
    );
    if (!parent.ok) return false;
    closeSync(parent.fd);
    const folder = parent.path + sep + segments[depth];
    try {
      mkdirSync(folder, { mode: 0o700 });
    } catch (error) {
      if (errorCode(error) !== "EEXIST") return false;
    }
    try {
      if (!lstatSync(folder).isDirectory()) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * A file reached through a symbolic link, at any position, is never opened: the kernel refuses it,
 * whatever another process does to the path meanwhile. A refusal says nothing about what a link
 * points to.
 *
 * A hard link cannot be refused by the open: it is the same file under a second name, inside the
 * pages folder, so the path is clean. It is refused by looks at the file instead, and the looks
 * rest on its change time (ctime), which every link, removal, rename and write sets. The clock
 * is read just before the open. The opened file must be a regular file with one name, and its
 * ctime must be older than that reading by more than the file system's step (`settledAt`): the
 * file then has had no change since before the open, so the name led to it with one name at the
 * open. Whatever changes after that, such as a link added and removed as fast as a second process
 * can, leaves a ctime that is different (while the stamps lag the clock by less than the margin;
 * R-6): the name, looked up again through real folders after the read, must lead to the same file
 * with one name and the same ctime, and so must the descriptor once more. A file whose ctime is
 * too young is waited for once (the process goes on meanwhile), and opened again; a file that is changed all the time is refused.
 * A ctime of equal value in two looks proves nothing without the first test, since a link and its
 * removal inside one step leave the same
 * value (Issue #122; threat model T-6, R-6).
 */
export function readPageFile(
  projectRoot: string,
  file: unknown,
  open: ConfinedOpener = openConfined,
  looks: Looks = REAL_LOOKS,
  budget?: WaitBudget,
): Promise<PageFileRead> {
  if (!isPagePath(file)) return Promise.resolve(refused("invalid-path"));
  return settled(pageAttempt(projectRoot, file.split("/"), open, looks), CHANGING, looks, budget);
}

/**
 * One attempt of `readPageFile` and no wait: a page file too young to be trusted is refused. It is
 * the read of a page that no `prepare` read first, so that the process is never stopped to wait.
 */
export function readPageFileNow(
  projectRoot: string,
  file: unknown,
  open: ConfinedOpener = openConfined,
  looks: Looks = REAL_LOOKS,
): PageFileRead {
  if (!isPagePath(file)) return refused("invalid-path");
  const result = pageAttempt(projectRoot, file.split("/"), open, looks)(looks.now());
  return isFresh(result) ? CHANGING : result;
}

// The open, the looks and the read of one attempt, on the clock as it was just before the open.
const pageAttempt =
  (projectRoot: string, segments: string[], open: ConfinedOpener, looks: Looks) =>
  (before: bigint): PageFileRead | Fresh => {
    const opened = open(projectRoot, segments, constants.O_RDONLY);
    if (!opened.ok) return refused(opened.reason === "not-found" ? "not-found" : "not-a-file");
    try {
      return readOpened(
        opened.fd,
        () => namedNow(projectRoot, segments, open, looks),
        before,
        PAGE_LIMITS.pageBytes,
        looks,
      );
    } catch {
      return refused("not-a-file");
    } finally {
      closeSync(opened.fd);
    }
  };

/**
 * The page files of a session: with no project root, there is nowhere to read from. A call of `ask`
 * or `update` takes its own from `forCall()`: `prepare` reads the files the call names, waiting
 * without stopping the process for a page that was written a moment ago, one wait for the call
 * (`WaitBudget`), and the call's synchronous `read` then answers from what was read. A `read` that
 * no `prepare` came before never waits: a page too young is refused. `open` and `looks` are the
 * seams of the tests.
 */
export function pageFilesOf(
  projectRoot: string | undefined,
  open: ConfinedOpener = openConfined,
  looks: Looks = REAL_LOOKS,
): PageFiles {
  if (projectRoot === undefined) return { read: () => refused("not-found") };
  const now = (file: string) => readPageFileNow(projectRoot, file, open, looks);
  return {
    read: now,
    forCall: () => {
      const budget = callBudget();
      const prepared = new Map<string, PageFileRead>();
      return {
        read: (file) => prepared.get(file) ?? now(file),
        // One file after another, as the call's reads were made: a file stamped before the wait
        // that an earlier one made is settled by its end.
        prepare: async (files) => {
          for (const file of files) {
            if (prepared.has(file)) continue;
            prepared.set(file, await readPageFile(projectRoot, file, open, looks, budget));
          }
        },
      };
    },
  };
}

/**
 * What the name leads to at this moment, through real folders only; null when it leads nowhere or
 * through a link. A failed look throws, and readPageFile refuses the file.
 */
export function namedNow(
  projectRoot: string,
  segments: readonly string[],
  open: ConfinedOpener = openConfined,
  looks: Looks = REAL_LOOKS,
): BigIntStats | null {
  const again = open(projectRoot, segments, constants.O_RDONLY);
  if (!again.ok) return null;
  try {
    return looks.fstat(again.fd);
  } finally {
    closeSync(again.fd);
  }
}

/**
 * The looks and the read, on a file already opened by `openConfined`: the rules of a page file,
 * at `limit` bytes (a page's for a page, a linked Markdown file's for the view). Used by the link
 * files too, so that one reader holds every file the session process opens for the agent. The
 * bytes must be UTF-8 unless `text` is false, which a picture's bytes need; every other rule holds.
 * `before` is the clock read just before the open; a file too young for it to prove anything
 * comes back as `Fresh`, for `settled` to wait out and open again.
 */
export function readOpened(
  fd: number,
  namedNowOf: () => BigIntStats | null,
  before: bigint,
  limit: number,
  looks: Looks = REAL_LOOKS,
  text = true,
): PageFileRead | Fresh {
  const first = looks.fstat(fd);
  // A folder, a FIFO or a device is refused here, on the descriptor; a second name means a hard
  // link, which could be a file from anywhere on the same file system.
  if (!first.isFile() || first.nlink !== 1n) return refused("not-a-file");
  // A stamp from a clock that is ahead is refused at once; a stamp that a later change could share
  // is no proof that no change came, and is waited for.
  if (isAhead(first.ctimeNs, looks.now())) return CHANGING;
  if (before < settledAt(first.ctimeNs))
    return { fresh: true, settledAt: settledAt(first.ctimeNs) };
  if (first.size > BigInt(limit)) return refused("too-large");
  // The size can grow after the look: the read stops one byte past the limit whatever it said.
  const buffer = Buffer.alloc(limit + 1);
  let length = 0;
  for (;;) {
    const read = looks.read(fd, buffer, length, buffer.length - length);
    if (read === 0) break;
    length += read;
    if (length > limit) return refused("too-large");
  }
  const named = namedNowOf();
  const last = looks.fstat(fd);
  const sameFile = named !== null && named.dev === first.dev && named.ino === first.ino;
  const oneName = named !== null && named.nlink === 1n && last.nlink === 1n;
  const untouched =
    named !== null && named.ctimeNs === first.ctimeNs && last.ctimeNs === first.ctimeNs;
  if (!sameFile || !oneName) return refused("not-a-file");
  // The same file with one name, and its change time moved while it was read: it kept changing.
  if (!untouched) return CHANGING;
  const bytes = new Uint8Array(buffer.subarray(0, length));
  if (text) {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return refused("not-text");
    }
  }
  return { ok: true, bytes };
}
