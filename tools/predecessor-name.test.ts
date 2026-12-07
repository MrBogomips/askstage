// The predecessor's name stays out of the repository: the earlier implementation is being retired,
// and its name confuses a reader of Askstage's documents and code. drafts/ is the only exception.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { checkedFiles, mentions, NAME, repositoryMentions } from "./predecessor-name.ts";

const ROOT = join(import.meta.dir, "..");

describe("mentions", () => {
  test("finds the name in any case, with its line", () => {
    const text = `first line\nCarried from ${NAME.toUpperCase()} here\nand ${NAME} again\n`;
    expect(mentions("docs/x.md", text)).toEqual(["docs/x.md:2", "docs/x.md:3"]);
  });

  test("leaves alone the words apart and a field named board", () => {
    expect(mentions("a.ts", "an ask board\nconst link = ask.board;\n")).toEqual([]);
  });

  test("skips a binary file", () => {
    expect(mentions("font.woff2", `\u0000${NAME}`)).toEqual([]);
  });
});

describe("checkedFiles", () => {
  test("drops drafts/ and keeps everything else", () => {
    expect(checkedFiles(["drafts/plan.md", "docs/prd.md", "README.md"])).toEqual([
      "docs/prd.md",
      "README.md",
    ]);
  });
});

describe("the repository", () => {
  test("no tracked file outside drafts/ names the predecessor", () => {
    const found = repositoryMentions(ROOT);
    if (found.length > 0) {
      throw new Error(
        `the earlier implementation is not named outside drafts/ (it is being retired, and its name confuses the reader): remove it from ${found.join(", ")}`,
      );
    }
    expect(found).toEqual([]);
  });
});
