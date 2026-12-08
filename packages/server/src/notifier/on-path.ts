// Where a command is on `PATH`, for the opener's detection rule and the notification's notifier.

import { accessSync, constants, statSync } from "node:fs";
import { join } from "node:path";
import type { Environment } from "./detect.ts";

const isExecutableFile = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/**
 * The first executable file of that name in `PATH`'s folders, or undefined. With `absoluteOnly`, a
 * folder that is not absolute (`.`, `bin`, `~/bin`, the empty entry, which means the current folder)
 * is not looked in, so a file of the project or of the working folder is never found, and what is
 * found is an absolute file.
 */
export const findOnPath = (
  env: Environment,
  command: string,
  absoluteOnly: boolean,
): string | undefined => {
  for (const folder of (env.PATH ?? "").split(":")) {
    if (folder === "" || (absoluteOnly && !folder.startsWith("/"))) continue;
    const file = join(folder, command);
    if (isExecutableFile(file)) return file;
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

/** The absolute executable file of a command in `PATH`'s absolute folders, for the document opener. */
export const locateOnPath =
  (env: Environment) =>
  (command: string): string | undefined =>
    findOnPath(env, command, true);
