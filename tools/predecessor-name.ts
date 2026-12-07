// Two names kept out of every tracked file outside drafts/ by `tools/predecessor-name.test.ts`:
// the predecessor's, in any case, and the product's old spelling, with a capital A and a
// lowercase s (the product is written AskStage; identifiers stay lowercase). Both are spelt from
// parts so that this file does not carry them. Repository tooling, not a shipped unit.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const NAME = ["ask", "board"].join("");

/** The product's name as it was spelt before: a capital A and a lowercase s. */
export const OLD_SPELLING = ["Ask", "stage"].join("");

const EXEMPT = "drafts/";
/** The predecessor's name in any case. */
export const PREDECESSOR = new RegExp(NAME, "i");
/** The old spelling, case-sensitive: `AskStage`, `askstage` and `ASKSTAGE` do not match. */
export const OLD_NAME = new RegExp(OLD_SPELLING);

/** `path:line` for each line of the text the pattern matches; none for a binary file. */
export const mentions = (path: string, text: string, pattern: RegExp = PREDECESSOR): string[] => {
  if (text.includes("\u0000")) return [];
  return text
    .split("\n")
    .flatMap((line, index) => (pattern.test(line) ? [`${path}:${index + 1}`] : []));
};

/** The tracked paths the check reads: all but drafts/. */
export const checkedFiles = (paths: readonly string[]): string[] =>
  paths.filter((path) => !path.startsWith(EXEMPT));

/** Every line the pattern matches in the files git tracks under the root, outside drafts/. */
export const repositoryMentions = (root: string, pattern: RegExp = PREDECESSOR): string[] => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\u0000")
    .filter((path) => path !== "");
  return checkedFiles(tracked).flatMap((path) => {
    try {
      return mentions(path, readFileSync(join(root, path), "utf8"), pattern);
    } catch (error) {
      // A tracked file deleted in the working tree has nothing to name.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  });
};
