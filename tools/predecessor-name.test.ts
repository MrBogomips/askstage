// The predecessor's name stays out of the repository: the earlier implementation is being retired,
// and its name confuses a reader of the product's documents and code. The product's old spelling
// stays out too: its name is written AskStage, and identifiers stay lowercase. drafts/ is the only
// exception to both.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  checkedFiles,
  mentions,
  NAME,
  OLD_NAME,
  OLD_SPELLING,
  repositoryMentions,
} from "./predecessor-name.ts";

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

describe("mentions of the old spelling", () => {
  test("finds the capital A with the lowercase s, with its line", () => {
    const text = `AskStage here\nthe ${OLD_SPELLING} board\n${OLD_SPELLING}'s notice\n`;
    expect(mentions("docs/x.md", text, OLD_NAME)).toEqual(["docs/x.md:2", "docs/x.md:3"]);
  });

  test("leaves alone the display name, the identifiers and the variables", () => {
    const text = "AskStage\naskstage:askstage\n@askstage/view\nASKSTAGE_PORT\nsendsToAskStage\n";
    expect(mentions("a.ts", text, OLD_NAME)).toEqual([]);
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

  test("no tracked file outside drafts/ spells the product's name the old way", () => {
    const found = repositoryMentions(ROOT, OLD_NAME);
    if (found.length > 0) {
      throw new Error(
        `the product's name is written AskStage (identifiers stay lowercase): fix ${found.slice(0, 20).join(", ")}${found.length > 20 ? ` and ${found.length - 20} more` : ""}`,
      );
    }
    expect(found).toEqual([]);
  });
});
