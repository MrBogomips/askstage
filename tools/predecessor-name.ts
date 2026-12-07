// The predecessor's name, kept out of every tracked file outside drafts/ by
// `tools/predecessor-name.test.ts`. The name is spelt from two parts so that this file does not
// carry it. Repository tooling, not a shipped unit.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const NAME = ["ask", "board"].join("");

const EXEMPT = "drafts/";
const MATCH = new RegExp(NAME, "i");

/** `path:line` for each line of the text that names the predecessor; none for a binary file. */
export const mentions = (path: string, text: string): string[] => {
  if (text.includes("\u0000")) return [];
  return text
    .split("\n")
    .flatMap((line, index) => (MATCH.test(line) ? [`${path}:${index + 1}`] : []));
};

/** The tracked paths the check reads: all but drafts/. */
export const checkedFiles = (paths: readonly string[]): string[] =>
  paths.filter((path) => !path.startsWith(EXEMPT));

/** Every mention in the files git tracks under the root, outside drafts/. */
export const repositoryMentions = (root: string): string[] => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\u0000")
    .filter((path) => path !== "");
  return checkedFiles(tracked).flatMap((path) => {
    try {
      return mentions(path, readFileSync(join(root, path), "utf8"));
    } catch (error) {
      // A tracked file deleted in the working tree has nothing to name.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  });
};
