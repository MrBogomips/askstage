// Reads a page file the agent named, confined to <project root>/.askstage/pages, and opens files
// for writing under <project root>/.askstage without following a link.
// A page file is read once, when an ask or an update declares it; HTTP never names a path.
//
// Every check is made on the opened file, not on its name: a name can be swapped between a check
// and the open. Only the darwin branch ran in the spike; the Linux branch is written, not measured.

import { type BigIntStats, constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, readlinkSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { sep } from "node:path";
import { LIMITS, PAGES_FOLDER } from "./policy.ts";

export type PageFileRefusal = "invalid-path" | "not-found" | "not-a-file" | "too-large" | "not-text";

export type PageFileResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly sha256: string }
  | { readonly ok: false; readonly reason: PageFileRefusal };

export type ConfinedOpen =
  | { readonly ok: true; readonly fd: number; readonly path: string }
  | { readonly ok: false; readonly reason: "not-found" | "not-a-file" | "exists" };

const refused = (reason: PageFileRefusal): PageFileResult => ({ ok: false, reason });

/** darwin: fail with ELOOP when any component of the path is a symbolic link. */
const O_NOFOLLOW_ANY = 0x20000000;

const errorCode = (error: unknown): string => (typeof error === "object" && error !== null && "code" in error ? String(error.code) : "");

/** A relative path under the pages folder, with no `.`, `..`, empty or odd segment, ending in `.html`. */
export function isPagePath(file: unknown): file is string {
  if (typeof file !== "string" || file.length > 255) return false;
  if (!file.startsWith(`${PAGES_FOLDER}/`) || !file.endsWith(".html")) return false;
  return file.split("/").every((segment) => /^[A-Za-z0-9._-]+$/.test(segment) && segment !== "." && segment !== "..");
}

/**
 * Opens `<project root>/<segments>` so that no symbolic link below the root is followed, whatever
 * another process does to the path meanwhile. The caller closes the descriptor.
 * The root itself is resolved once: its own ancestors are the user's, not the agent's.
 */
export function openConfined(projectRoot: string, segments: readonly string[], flags: number): ConfinedOpen {
  let root: string;
  try {
    root = realpathSync(projectRoot);
  } catch {
    return { ok: false, reason: "not-found" };
  }
  const path = [root, ...segments].join(sep);
  try {
    if (process.platform === "darwin") {
      // darwin refuses the two no-follow flags together (EINVAL): the wider one covers the last component too.
      return { ok: true, fd: openSync(path, flags | constants.O_NONBLOCK | O_NOFOLLOW_ANY, 0o600), path };
    }
    if (process.platform === "linux") return openBelow(path, flags);
  } catch (error) {
    const code = errorCode(error);
    return { ok: false, reason: code === "ENOENT" ? "not-found" : code === "EEXIST" ? "exists" : "not-a-file" };
  }
  return { ok: false, reason: "not-a-file" };
}

/**
 * Linux, written and not run: there is no flag that refuses a link at any position. The folder is
 * opened first and the kernel's own name for it compared with the path asked for; the last
 * component is then opened through that descriptor, without following a link, so that nothing is
 * created or read in a folder other than the one that was checked.
 */
function openBelow(path: string, flags: number): ConfinedOpen {
  const cut = path.lastIndexOf(sep);
  const folder = path.slice(0, cut);
  const folderFd = openSync(folder, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    if (readlinkSync(`/proc/self/fd/${folderFd}`) !== folder) return { ok: false, reason: "not-a-file" };
    const fd = openSync(`/proc/self/fd/${folderFd}/${path.slice(cut + 1)}`, flags | constants.O_NONBLOCK | constants.O_NOFOLLOW, 0o600);
    return { ok: true, fd, path };
  } finally {
    closeSync(folderFd);
  }
}

/**
 * Creates the folders one at a time, each a real folder under real folders: before a folder is made,
 * its parent is opened without following a link. A link swapped in between that look and the
 * creation could still get an empty folder made elsewhere; the file that follows is never written
 * there, because its own open follows no link.
 */
export function makeFolders(projectRoot: string, segments: readonly string[]): boolean {
  for (let depth = 0; depth < segments.length; depth++) {
    const parent = openConfined(projectRoot, segments.slice(0, depth), constants.O_RDONLY | constants.O_DIRECTORY);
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
 * A hard link is refused by three looks at the file: the opened file must be a regular file with
 * one name; the name, looked up again through real folders after the read, must lead to the same
 * file, still with one name; and the file's change time must be the same at all three looks. A
 * hard link added and removed between two looks would pass the first two tests, since the name can
 * go between a look-up and the look, but every link and every removal sets the change time. This
 * rests on a file system whose change time moves at each such step (APFS: nanoseconds); where it
 * is coarser, two steps inside one tick are not seen.
 */
export function readPageFile(projectRoot: string, file: unknown): PageFileResult {
  if (!isPagePath(file)) return refused("invalid-path");
  const segments = file.split("/");
  const opened = openConfined(projectRoot, segments, constants.O_RDONLY);
  if (!opened.ok) return refused(opened.reason === "not-found" ? "not-found" : "not-a-file");
  try {
    return readOpened(opened.fd, () => namedNow(projectRoot, segments));
  } catch {
    return refused("not-a-file");
  } finally {
    closeSync(opened.fd);
  }
}

/** What the name leads to at this moment, through real folders only; null when it leads nowhere or through a link. */
function namedNow(projectRoot: string, segments: readonly string[]): BigIntStats | null {
  const again = openConfined(projectRoot, segments, constants.O_RDONLY);
  if (!again.ok) return null;
  try {
    return fstatSync(again.fd, { bigint: true });
  } catch {
    return null;
  } finally {
    closeSync(again.fd);
  }
}

function readOpened(fd: number, namedNowOf: () => BigIntStats | null): PageFileResult {
  const first = fstatSync(fd, { bigint: true });
  if (!first.isFile() || first.nlink !== 1n) return refused("not-a-file");
  if (first.size > BigInt(LIMITS.pageBytes)) return refused("too-large");
  const buffer = Buffer.alloc(LIMITS.pageBytes + 1);
  let length = 0;
  for (;;) {
    const read = readSync(fd, buffer, length, buffer.length - length, null);
    if (read === 0) break;
    length += read;
    if (length > LIMITS.pageBytes) return refused("too-large");
  }
  const named = namedNowOf();
  const last = fstatSync(fd, { bigint: true });
  const sameFile = named !== null && named.dev === first.dev && named.ino === first.ino;
  const oneName = named !== null && named.nlink === 1n && last.nlink === 1n;
  const untouched = named !== null && named.ctimeNs === first.ctimeNs && last.ctimeNs === first.ctimeNs;
  if (!sameFile || !oneName || !untouched) return refused("not-a-file");
  const bytes = new Uint8Array(buffer.subarray(0, length));
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return refused("not-text");
  }
  return { ok: true, bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}
