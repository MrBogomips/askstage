import { describe, expect, test } from "bun:test";
import { RefusalTally } from "../src/shell/refusals.ts";

// T-5, R-3: a page that floods the shell with refused messages costs it a bounded time per message.

describe("D2, T-5: the tally of refused messages", () => {
  test("counts every refusal and names each reason once, in the order first seen", () => {
    const tally = new RefusalTally();
    tally.add("not-covered");
    tally.add("unknown-type");
    tally.add("not-covered");
    expect(tally.count).toBe(3);
    expect(tally.text()).toBe(
      "AskStage refused 3 message(s) from the page or another window: not-covered, unknown-type.",
    );
  });

  test("a flood of 100,000 refusals stays fast: each costs the same, not more as they grow", () => {
    const tally = new RefusalTally();
    const started = performance.now();
    for (let index = 0; index < 100_000; index += 1) tally.add("unknown-type");
    tally.text();
    expect(performance.now() - started).toBeLessThan(250);
    expect(tally.count).toBe(100_000);
  });
});
