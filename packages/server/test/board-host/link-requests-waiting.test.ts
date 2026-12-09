import { describe, expect, test } from "bun:test";
import { LINK_BUDGET_BYTES_PER_TOKEN } from "../../src/board-host/link-budget.ts";
import { expectHostMessage, shell } from "./protocol-requests.ts";
import { withWalk } from "./walk-board.ts";

// Issue #127, review S-1: a read that waits for a file changed a moment ago must not let a burst of
// requests past the ask's count (board protocol 1.4; threat model T-16, F9). The count is taken
// and charged one request after another, so a burst gets the same number of answers whether the
// reader waits or not.

// Each read costs its own token and two more for its bytes.
const DOCUMENT = "x".repeat(2 * LINK_BUDGET_BYTES_PER_TOKEN);
const BURST = 40;
const FROZEN = Date.parse("2026-12-08T10:00:00Z");

const burst = async (delayMs: number) => {
  let served = 0;
  let busy = 0;
  await withWalk(
    { "plan.md": DOCUMENT },
    async ({ host, board, keys }) => {
      host.linkFiles.delay(delayMs);
      for (let id = 1; id <= BURST; id += 1) {
        await board.send(shell("read", id, { key: keys.Plan }));
      }
      for (let at = 0; at < BURST; at += 1) {
        const reply = expectHostMessage(await board.next()) as { type: string; reason?: string };
        if (reply.type === "document") served += 1;
        else if (reply.reason === "link-busy") busy += 1;
      }
      // The host's clock stands still, so that the count is not refilled while the burst is read.
    },
    { now: () => FROZEN },
  );
  return { served, busy };
};

describe("a burst of link requests, with a reader that waits", () => {
  test("gets as many answers as one that does not wait, and the rest are link-busy", async () => {
    const quick = await burst(0);
    const slow = await burst(4);
    expect(quick.served + quick.busy).toBe(BURST);
    expect(quick.busy).toBeGreaterThan(0);
    expect(slow).toEqual(quick);
  });
});
