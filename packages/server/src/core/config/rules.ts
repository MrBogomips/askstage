// The rule the configuration schema cannot say: a Snapshot folder that leaves the project is
// dropped, with a warning, and the merge falls to the other file or the default.

/**
 * A relative folder that stays inside the project once normalised, or undefined: no leading `/`
 * or `~`, no backslash or NUL, no `..` that leaves the root, and not the root itself. The Snapshot
 * writer still checks the real path when it writes, which also catches a symbolic link out of the
 * project.
 */
export const keptFolder = (folder: string): string | undefined => {
  if (/^[/~]/.test(folder) || folder.includes("\\") || folder.includes("\0")) return undefined;
  const kept: string[] = [];
  for (const segment of folder.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment !== "..") kept.push(segment);
    else if (kept.pop() === undefined) return undefined;
  }
  return kept.length === 0 ? undefined : kept.join("/");
};
