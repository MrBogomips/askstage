// Reads a page file the agent named, confined to <project root>/.askstage/pages.
// The file is read once, when an ask or an update declares it; HTTP never names a path.

import { constants, closeSync, fstatSync, lstatSync, openSync, readSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, sep } from "node:path";
import { LIMITS, PAGES_FOLDER } from "./policy.ts";

export type PageFileRefusal = "invalid-path" | "not-found" | "not-a-file" | "too-large" | "not-text";

export type PageFileResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly sha256: string }
  | { readonly ok: false; readonly reason: PageFileRefusal };

const refused = (reason: PageFileRefusal): PageFileResult => ({ ok: false, reason });

/** A relative path under the pages folder, with no `.`, `..`, empty or odd segment, ending in `.html`. */
export function isPagePath(file: unknown): file is string {
  if (typeof file !== "string" || file.length > 255) return false;
  if (!file.startsWith(`${PAGES_FOLDER}/`) || !file.endsWith(".html")) return false;
  return file.split("/").every((segment) => /^[A-Za-z0-9._-]+$/.test(segment) && segment !== "." && segment !== "..");
}

/**
 * Every component below the root must be a real directory and the last a regular file with one link:
 * a symbolic link anywhere is refused without looking at its target, so a refusal says nothing
 * about files outside the folder.
 */
export function readPageFile(projectRoot: string, file: unknown): PageFileResult {
  if (!isPagePath(file)) return refused("invalid-path");
  let current: string;
  try {
    current = realpathSync(projectRoot);
  } catch {
    return refused("not-found");
  }
  const segments = file.split("/");
  for (const [index, segment] of segments.entries()) {
    current = current + sep + segment;
    let stat;
    try {
      stat = lstatSync(current);
    } catch {
      return refused("not-found");
    }
    const last = index === segments.length - 1;
    if (!last && !stat.isDirectory()) return refused("not-a-file");
    if (last && (!stat.isFile() || stat.nlink !== 1)) return refused("not-a-file");
    if (last && stat.size > LIMITS.pageBytes) return refused("too-large");
  }
  return readOpened(current);
}

function readOpened(path: string): PageFileResult {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    return refused("not-a-file");
  }
  try {
    const before = lstatSync(path);
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino) return refused("not-a-file");
    const buffer = Buffer.alloc(LIMITS.pageBytes + 1);
    let length = 0;
    for (;;) {
      const read = readSync(fd, buffer, length, buffer.length - length, null);
      if (read === 0) break;
      length += read;
      if (length > LIMITS.pageBytes) return refused("too-large");
    }
    const bytes = new Uint8Array(buffer.subarray(0, length));
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return refused("not-text");
    }
    return { ok: true, bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
  } finally {
    closeSync(fd);
  }
}

export function pagesFolderOf(projectRoot: string): string {
  return join(projectRoot, PAGES_FOLDER);
}
