// The preferences file's adapter of the session process entry point: file I/O only, for the
// `PreferenceStorage` port that ask-core declares. The file is `preferences.json` beside the user's
// configuration file, written only by AskStage (docs/shell-seams.md, section 7.4; threat model,
// T-11). ask-core parses, validates and decides; this module reads bytes, and writes a temporary
// file of mode 0600 in the same folder, renamed over the target, so a link at the target is
// replaced and never written through, and a reader never sees half a file.

import { randomBytes } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { mergePreferenceFile, type PreferencePatch } from "@askstage/contract";
import { userConfigPath } from "./config-files.ts";
import type { FileRead, PreferenceStorage } from "./core/index.ts";
import { errorCode } from "./file-errors.ts";
import type { Environment } from "./notifier/index.ts";

const FILE = "preferences.json";
/** The file is a few keys: anything larger is refused before it is read. */
const MAX_BYTES = 1_048_576;
const FOLDER_MODE = 0o700;
const FILE_MODE = 0o600;
/**
 * One open, which follows no link at the name and never waits on a FIFO or a device: every check
 * then looks at what this descriptor holds, so a swap of the name between check and read changes
 * nothing.
 */
const OPEN_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
/** Write permission for accounts other than the owner and the group. */
const OTHERS_WRITE = 0o002;

/**
 * The file's path, from the environment alone and beside the configuration file: under
 * `XDG_CONFIG_HOME` when it is absolute, else under `$HOME/.config`, else none.
 */
export const preferencesPath = (env: Environment): string | undefined => {
  const config = userConfigPath(env);
  return config === undefined ? undefined : join(dirname(config), FILE);
};

/**
 * The file as read now, through one descriptor. A link is never followed: it is the same as no
 * file, since the next write replaces it. A folder, a FIFO or any other non-file is unreadable and
 * never read from; so is a file another account owns or others can write (`EPERM`), and one past
 * the size bound, which is checked on the descriptor and again by the read itself.
 */
export const readNow = (path: string, uid: number | undefined): FileRead => {
  let descriptor: number;
  try {
    descriptor = openSync(path, OPEN_FLAGS);
  } catch (error) {
    const code = errorCode(error);
    // `ELOOP`: a link at the name, refused by `O_NOFOLLOW`.
    return code === "ENOENT" || code === "ELOOP"
      ? { kind: "absent" }
      : { kind: "unreadable", code };
  }
  try {
    return readOpen(descriptor, uid);
  } catch (error) {
    return { kind: "unreadable", code: errorCode(error) };
  } finally {
    closeSync(descriptor);
  }
};

const readOpen = (descriptor: number, uid: number | undefined): FileRead => {
  const status = fstatSync(descriptor);
  if (status.isDirectory()) return { kind: "unreadable", code: "EISDIR" };
  if (!status.isFile()) return { kind: "unreadable", code: "ENOTFILE" };
  if ((uid !== undefined && status.uid !== uid) || (status.mode & OTHERS_WRITE) !== 0) {
    return { kind: "unreadable", code: "EPERM" };
  }
  if (status.size > MAX_BYTES) return { kind: "unreadable", code: "EFBIG" };
  // One byte past the bound, so a file that grew after the check is still refused.
  const buffer = Buffer.alloc(MAX_BYTES + 1);
  let length = 0;
  for (;;) {
    const read = readSync(descriptor, buffer, length, buffer.length - length, null);
    if (read === 0) break;
    length += read;
    if (length === buffer.length) return { kind: "unreadable", code: "EFBIG" };
  }
  return { kind: "read", text: buffer.toString("utf8", 0, length) };
};

// What the file holds now as parsed JSON, for a merge: nothing when it is absent, a link, too
// large, unreadable or not JSON (the merge then starts from the change alone).
const heldNow = (path: string, uid: number | undefined): unknown => {
  const file = readNow(path, uid);
  if (file.kind !== "read") return undefined;
  try {
    return JSON.parse(file.text);
  } catch {
    return undefined;
  }
};

/** `text` written atomically as the file at `path`: a temporary file of mode 0600, renamed over it. */
export const writeUserFile = async (path: string, text: string): Promise<void> => {
  const folder = dirname(path);
  await mkdir(folder, { recursive: true, mode: FOLDER_MODE });
  const temporary = join(folder, `.${basename(path)}.${randomBytes(8).toString("hex")}.tmp`);
  try {
    await writeFile(temporary, text, { flag: "wx", mode: FILE_MODE });
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
};

const write = (path: string, patch: PreferencePatch, uid: number | undefined): Promise<void> =>
  writeUserFile(
    path,
    `${JSON.stringify(mergePreferenceFile(heldNow(path, uid), patch), null, 2)}\n`,
  );

export type PreferenceFileOptions = {
  readonly env: Environment;
  /** The account the file must belong to: this process's by default. Only tests give another. */
  readonly uid?: number;
};

/** The adapter, or undefined when the environment names no folder: the preferences then stay in memory. */
export const preferenceStorage = ({
  env,
  uid = process.getuid?.(),
}: PreferenceFileOptions): PreferenceStorage | undefined => {
  const path = preferencesPath(env);
  if (path === undefined) return undefined;
  return { path, read: () => readNow(path, uid), write: (patch) => write(path, patch, uid) };
};
