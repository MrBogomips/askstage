// Every page under `examples/` runs in a real frame of the real shell, with the ask beside it
// (`<name>.ask.json`), through the page harness: it reaches `ready`, an answer it hands over reaches
// the review and, once the user sends it, the agent; and it gets `closed` after the agent closes.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { until } from "./harness.ts";
import { type AskDeclaration, PageHarness } from "./page-harness.ts";

const EXAMPLES = join(import.meta.dir, "../../../../examples");
const pages = readdirSync(EXAMPLES)
  .filter((file) => file.endsWith(".html"))
  .sort();

let harness: PageHarness;
beforeAll(async () => {
  harness = await PageHarness.start();
});
afterAll(async () => {
  await harness.stop();
});

describe("the example pages in a real frame", () => {
  expect(pages.length).toBeGreaterThan(0);
  for (const name of pages) {
    test(`${name} reaches ready, hands over an answer that reaches the bar and the agent, and gets closed`, async () => {
      const html = readFileSync(join(EXAMPLES, name), "utf8");
      const ask = JSON.parse(
        readFileSync(join(EXAMPLES, name.replace(/\.html$/, ".ask.json")), "utf8"),
      ) as AskDeclaration;
      const run = await harness.load({ name, html, ask });
      await run.ready();
      expect((await run.report()).ready).toBe(true);
      // Every example reports its content's size (contract 5.8): the shell's two fits are then on.
      await until(
        async () => (await run.board.part("zoom-whole").getAttribute("aria-disabled")) === "false",
        `${name} to report its size`,
      );

      const drafts = await run.answer();
      expect(
        Object.keys(drafts).length,
        `${name} handed over no answer to its buttons`,
      ).toBeGreaterThan(0);
      const events = await run.send();
      expect(events.length).toBeGreaterThan(0);
      for (const event of events) expect(event).toMatchObject({ type: "answer", source: "page" });

      const closed = await run.agentCloses("That is all I need.");
      expect(closed).toEqual({
        askstage: 1,
        type: "closed",
        by: "agent",
        reason: "That is all I need.",
      });
      const report = await run.report();
      expect(report.errors).toEqual([]);
      expect(report.violations).toEqual([]);
      expect(report.refused.count).toBe(0);
      // Issue #93: an example posts from its own window only, so the shell counts none from another.
      expect(report.foreign).toBe(0);
      await run.close();
    });
  }
});
