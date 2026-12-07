// AskStage is installed from one marketplace, the owner's `mrbogomips` (spine AD-13): the plugin's
// own marketplace, and the identifiers that named it, stay out of every tracked file outside
// drafts/. The old forms are spelt from parts so that this file does not carry them.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { mentions, repositoryMentions } from "./predecessor-name.ts";

const ROOT = join(import.meta.dir, "..");
const OLD_ID = ["askstage", "askstage"].join("@");
const RELEASE = ["", "release"].join("#");
// In any case: the plugin's own marketplace identifier, and the repository added with its release
// branch as a marketplace, by name, with `.git` or as a full address.
const OLD_INSTALL = new RegExp(`${OLD_ID}|askstage(\\.git)?${RELEASE}`, "i");

describe("the old install identifiers", () => {
  test("are found with their line", () => {
    const text = `/plugin install askstage@mrbogomips\n/plugin install ${OLD_ID}\nadd MrBogomips/askstage${RELEASE}\nhttps://github.com/mrbogomips/askstage.git${RELEASE}\nMrBogomips/askstage#main\n`;
    expect(mentions("README.md", text, OLD_INSTALL)).toEqual([
      "README.md:2",
      "README.md:3",
      "README.md:4",
    ]);
  });

  test("no tracked file outside drafts/ shows them", () => {
    const found = repositoryMentions(ROOT, OLD_INSTALL);
    if (found.length > 0) {
      throw new Error(
        `AskStage installs as askstage@mrbogomips from MrBogomips/claude-plugins: fix ${found.join(", ")}`,
      );
    }
    expect(found).toEqual([]);
  });
});
