// Every page under examples/ passes the page contract's checks, with the ask beside it
// (`<name>.ask.json`) that declares it: what an agent copies must be right.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exampleProblems, openPage, stateOf } from "./check-page.ts";

const EXAMPLES = join(import.meta.dir, "../../examples");
const files = readdirSync(EXAMPLES);
const pages = files.filter((file) => file.endsWith(".html")).sort();

describe("examples", () => {
  test("every page has its ask, and every ask its page", () => {
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) expect(files).toContain(page.replace(/\.html$/, ".ask.json"));
    for (const ask of files.filter((file) => file.endsWith(".ask.json"))) {
      expect(files).toContain(ask.replace(/\.ask\.json$/, ".html"));
    }
    expect(files.filter((file) => !file.endsWith(".html") && !file.endsWith(".ask.json"))).toEqual(
      [],
    );
  });

  for (const page of pages) {
    test(`${page} passes the page contract`, async () => {
      const html = readFileSync(join(EXAMPLES, page), "utf8");
      const ask = JSON.parse(
        readFileSync(join(EXAMPLES, page.replace(/\.html$/, ".ask.json")), "utf8"),
      );
      expect(await exampleProblems(page, html, ask)).toEqual([]);
    });
  }

  // A font token may hold one family the frame does not have (the shell's own fonts are not in it):
  // the generic family stands outside `var()`, where a token's value cannot replace it.
  test("every use of a font token ends its stack with a generic family", () => {
    const use = /var\(--font-(?:sans|mono|brand)[^)]*\)([^;}]*)/g;
    for (const page of pages) {
      const html = readFileSync(join(EXAMPLES, page), "utf8");
      const tails = [...html.matchAll(use)].map((match) => `${page}: ${(match[1] ?? "").trim()}`);
      expect(tails.length).toBeGreaterThan(0);
      for (const tail of tails) expect(tail).toMatch(/: ,\s*(?:sans-serif|monospace|serif)$/);
    }
  });

  test("document-review.html keeps the comments typed before the decision", async () => {
    const html = readFileSync(join(EXAMPLES, "document-review.html"), "utf8");
    const questions = [{ id: "adr-0007", title: "Approve ADR 0007", topic: "Review" }];
    const page = await openPage(html);
    try {
      await page.say(stateOf(questions));
      const field = page.document.querySelector("textarea") as unknown as {
        focus(): void;
        blur(): void;
        value: string;
        dispatchEvent(event: unknown): boolean;
      };
      field.focus();
      field.value = "A neutral comment.";
      field.dispatchEvent(new page.window.Event("input", { bubbles: true }));
      field.blur();
      field.dispatchEvent(new page.window.Event("change", { bubbles: true }));
      await page.settle();
      (
        page.document.querySelector("[data-decision=approve]") as unknown as { click(): void }
      ).click();
      await page.settle();
      const last = page.answers().at(-1)?.data as {
        value?: { comments?: unknown[] };
        summary?: string;
      };
      expect(last?.value?.comments).toHaveLength(1);
      expect(last?.summary).toBe("Approved, 1 comment");
    } finally {
      await page.close();
    }
  });
});
