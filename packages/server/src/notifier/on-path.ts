// Where a command is on `PATH`, for the opener's detection rule and the notification's notifier.

import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { Environment } from "./detect.ts";

const isExecutableFile = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** A path's real path, symbolic links resolved; the path as given when it cannot be read. */
const realOf = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
};

/** Whether a real path is the root or lies under it. */
const within = (real: string, root: string): boolean =>
  real === root || real.startsWith(root.endsWith(sep) ? root : root + sep);

/**
 * The first executable file of that name in `PATH`'s folders, or undefined. With `absoluteOnly`, a
 * folder that is not absolute (`.`, `bin`, `~/bin`, the empty entry, which means the current folder)
 * is not looked in, so a file of the working folder is never found, and what is found is an
 * absolute file. With `outside`, the project's root, a folder whose real path is the root or lies
 * under it is not looked in either, and a file whose own real path does so is not taken, so a
 * program of the project is never found, a symbolic link into it included. The root is read each
 * time, and so is every file: one planted during the session counts.
 */
export const findOnPath = (
  env: Environment,
  command: string,
  absoluteOnly: boolean,
  outside?: string,
): string | undefined => {
  const root = outside === undefined ? undefined : realOf(outside);
  const inside = (path: string) => root !== undefined && within(realOf(path), root);
  for (const folder of (env.PATH ?? "").split(":")) {
    if (folder === "" || (absoluteOnly && !folder.startsWith("/"))) continue;
    if (inside(folder)) continue;
    const file = join(folder, command);
    if (isExecutableFile(file) && !inside(file)) return file;
  }
  return undefined;
};

/**
 * Whether a command is an executable file in one of `PATH`'s folders, a relative one too: the
 * browser opener's rule, which is left as it was.
 */
export const onPathOf =
  (env: Environment) =>
  (command: string): boolean =>
    findOnPath(env, command, false) !== undefined;

/**
 * The absolute executable file of a command in `PATH`'s absolute folders, for the document opener;
 * with the project's root, never one of the project's (threat model, T-16).
 */
export const locateOnPath =
  (env: Environment, projectRoot?: string) =>
  (command: string): string | undefined =>
    findOnPath(env, command, true, projectRoot);
