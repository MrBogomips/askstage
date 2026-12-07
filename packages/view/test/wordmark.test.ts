import { describe, expect, test } from "bun:test";
import { SHELL_BODY, SHELL_TITLE } from "../src/shell/document.ts";

// The product's name is written AskStage; the wordmark sets "Ask" light and "Stage" black, no
// space (DESIGN.md, section 4), so that its text, the accessible name, reads "AskStage".

describe("the shell's name", () => {
  test("the page title is AskStage", () => {
    expect(SHELL_TITLE).toBe("AskStage");
  });

  test("the header's wordmark is Ask light and Stage black", () => {
    expect(SHELL_BODY).toContain(
      '<span data-shell="wordmark" class="as-wordmark"><i>Ask</i><b>Stage</b></span>',
    );
  });
});
