// Every page under examples/ passes the page contract's checks, with the ask beside it
// (`<name>.ask.json`) that declares it: what an agent copies must be right.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exampleProblems } from "./check-page.ts";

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
});
