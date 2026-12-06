// Reads a page file the agent named, confined to <project root>/.askstage/pages, and opens files
// for writing under <project root>/.askstage without following a link.
// A page file is read once, when an ask or an update declares it; HTTP never names a path.
//
// Every check is made on the opened file, not on its name: a name can be swapped between a check
// and the open. Only the darwin branch ran in the spike; the Linux branch is written, not measured.

import { type Stats, constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, readlinkSync, realpathSync } from "node:fs";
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
  // darwin refuses the two no-follow flags together (EINVAL): the wider one covers the last component too.
  const noFollow = constants.O_NONBLOCK | (process.platform === "darwin" ? O_NOFOLLOW_ANY : constants.O_NOFOLLOW);
  if (process.platform !== "darwin" && process.platform !== "linux") return { ok: false, reason: "not-a-file" };
  let fd: number;
  try {
    fd = openSync(path, flags | noFollow, 0o600);
  } catch (error) {
    const code = errorCode(error);
    return { ok: false, reason: code === "ENOENT" ? "not-found" : code === "EEXIST" ? "exists" : "not-a-file" };
  }
  if (process.platform === "linux" && !opensAt(fd, path)) {
    closeSync(fd);
    return { ok: false, reason: "not-a-file" };
  }
  return { ok: true, fd, path };
}

/** Linux: the kernel's own name for the opened file must be the path that was asked for. */
function opensAt(fd: number, path: string): boolean {
  try {
    return readlinkSync(`/proc/self/fd/${fd}`) === path;
  } catch {
    return false;
  }
}

/**
 * Creates the folders one at a time, each a real folder: an existing link in their place is refused
 * by the open that follows, which follows no link.
 */
export function makeFolders(projectRoot: string, segments: readonly string[]): boolean {
  let current: string;
  try {
    current = realpathSync(projectRoot);
  } catch {
    return false;
  }
  for (const segment of segments) {
    current = current + sep + segment;
    try {
      mkdirSync(current, { mode: 0o700 });
    } catch (error) {
      if (errorCode(error) !== "EEXIST") return false;
    }
    try {
      if (!lstatSync(current).isDirectory()) return false;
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
 * A hard link is refused by looking at the opened file: it must be a regular file with one name, and
 * the name, looked up again through real folders, must lead to it. That holds for a file nobody is
 * linking and unlinking during the read. A process that does so can, rarely, get a read through:
 * between a look-up and the look at the link count the name can be removed (measured in claim D5).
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
function namedNow(projectRoot: string, segments: readonly string[]): Stats | null {
  const again = openConfined(projectRoot, segments, constants.O_RDONLY);
  if (!again.ok) return null;
  try {
    return fstatSync(again.fd);
  } catch {
    return null;
  } finally {
    closeSync(again.fd);
  }
}

function readOpened(fd: number, namedNowOf: () => Stats | null): PageFileResult {
  const stat = fstatSync(fd);
  if (!stat.isFile() || stat.nlink !== 1) return refused("not-a-file");
  if (stat.size > LIMITS.pageBytes) return refused("too-large");
  const buffer = Buffer.alloc(LIMITS.pageBytes + 1);
  let length = 0;
  for (;;) {
    const read = readSync(fd, buffer, length, buffer.length - length, null);
    if (read === 0) break;
    length += read;
    if (length > LIMITS.pageBytes) return refused("too-large");
  }
  // One more look at the name, after the read, again through real folders only: it must lead to the file
  // that was read, and that file must have no other name. A hard link swapped in and out again cannot
  // pass: while the name leads to the outside file, that file has two names. A plain look-up of the path
  // would follow a folder swapped for a link meanwhile, and pass.
  const named = namedNowOf();
  if (!named || named.dev !== stat.dev || named.ino !== stat.ino || named.nlink !== 1) return refused("not-a-file");
  const bytes = new Uint8Array(buffer.subarray(0, length));
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return refused("not-text");
  }
  return { ok: true, bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}
