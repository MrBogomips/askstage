// Where a command is on `PATH`, for the openers' detection rules and the notification's notifier.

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

/** A path's real path, symbolic links resolved; undefined when it cannot be read (it is missing, say). */
const realPathOf = (path: string): string | undefined => {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
};

/**
 * The project's root as the filter compares against: its real path. Only the root falls back to the
 * path as written when it cannot be read: a root that is gone still keeps out the folders written
 * under it, which a comparison against nothing would let through. A folder of `PATH` has no such
 * fallback (`usableFolders`).
 */
const rootOf = (path: string): string => realPathOf(path) ?? resolve(path);

/** A path's real path, or the path as given when it cannot be read: for a file just found to exist. */
const realOf = (path: string): string => realPathOf(path) ?? resolve(path);

/** Whether a real path is the root or lies under it. */
const within = (real: string, root: string): boolean =>
  real === root || real.startsWith(root.endsWith(sep) ? root : root + sep);

/**
 * The folders of `PATH` a search may look in: the empty entry is dropped (it means the current
 * folder), with `absoluteOnly` so is every folder that is not absolute (`.`, `bin`, `~/bin`), and
 * with `outside` so is the project's root, every folder whose real path is the root or lies under it
 * and every folder whose real path cannot be read: a folder that does not exist holds no program,
 * and one written through a symbolic-link prefix would otherwise pass as outside the project, then
 * be searched once created. The root is read each time. This one rule is the search's (`findOnPath`) and the opener
 * child's `PATH` (`childPathOf`), so the two cannot drift.
 */
export const usableFolders = (
  path: string | undefined,
  absoluteOnly: boolean,
  outside?: string,
): string[] => {
  const root = outside === undefined ? undefined : rootOf(outside);
  return (path ?? "")
    .split(":")
    .filter(
      (folder) =>
        folder !== "" &&
        !(absoluteOnly && !folder.startsWith("/")) &&
        (root === undefined || outsideOf(folder, root)),
    );
};

/** A folder whose real path can be read and lies outside the root. */
const outsideOf = (folder: string, root: string): boolean => {
  const real = realPathOf(folder);
  return real !== undefined && !within(real, root);
};

/**
 * The first executable file of that name in `PATH`'s folders, or undefined, looked for in the
 * `usableFolders`. With `absoluteOnly` a file of the working folder is never found, and what is
 * found is an absolute file. With `outside`, a file whose own real path lies in the project is not
 * taken either, so a program of the project is never found, a symbolic link into it included. Every
 * file is read each time: one planted during the session counts.
 */
export const findOnPath = (
  env: Environment,
  command: string,
  absoluteOnly: boolean,
  outside?: string,
): string | undefined => {
  const root = outside === undefined ? undefined : rootOf(outside);
  const inside = (path: string) => root !== undefined && within(realOf(path), root);
  for (const folder of usableFolders(env.PATH, absoluteOnly, outside)) {
    const file = join(folder, command);
    if (isExecutableFile(file) && !inside(file)) return file;
  }
  return undefined;
};

/** What an opener's child gets as `PATH` when no folder of the session's is usable. */
export const FALLBACK_CHILD_PATH = "/usr/bin:/bin";

/**
 * The `PATH` of the document opener's child: the session's `usableFolders` with the same rule the
 * opener's own search applies (absolute, outside the project), in the session's order. `xdg-open`
 * and `wslview` are scripts that start helpers by bare name, so a project folder on `PATH` (an
 * activated virtual environment) or a relative entry would run a program the agent wrote. When
 * nothing is left the child gets `/usr/bin:/bin`, since an empty `PATH` means the current folder to
 * a shell (threat model, T-16).
 */
export const childPathOf = (env: Environment, projectRoot?: string): string => {
  const kept = usableFolders(env.PATH, true, projectRoot);
  return kept.length === 0 ? FALLBACK_CHILD_PATH : kept.join(":");
};

/**
 * Whether a command is an executable file in one of `PATH`'s folders, a relative one too: the rule
 * of the system notification's `notify-send`, which is started by its bare name. The openers
 * (the browser's and the document's) use `locateOnPath` instead.
 */
export const onPathOf =
  (env: Environment) =>
  (command: string): boolean =>
    findOnPath(env, command, false) !== undefined;

/**
 * The absolute executable file of a command in `PATH`'s absolute folders, for the browser opener and
 * the document opener; with the project's root, never one of the project's (threat model, T-15,
 * T-16).
 */
export const locateOnPath =
  (env: Environment, projectRoot?: string) =>
  (command: string): string | undefined =>
    findOnPath(env, command, true, projectRoot);
