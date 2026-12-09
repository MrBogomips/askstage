import { describe, expect, test } from "bun:test";
import {
  LINK_BUDGET_BYTES_PER_TOKEN,
  LINK_BUDGET_CAPACITY,
} from "../../src/board-host/link-budget.ts";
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

// Review R-4 and S-3: the queue of an ask's link requests is bounded, and a request whose socket or
// ask is gone reads nothing and takes no token. The clock is the real one and the reader waits.
describe("the ask's queue of link requests", () => {
  const SLOW_MS = 300;
  const types = (board: { pending: unknown[] }) =>
    board.pending.map((message) => message as { type: string; reason?: string });

  test("a burst past the count is refused link-busy at once, while the first reads wait", async () => {
    await withWalk({ "plan.md": "# Plan" }, async ({ host, board, keys }) => {
      host.linkFiles.delay(SLOW_MS);
      const sent = 200;
      for (let id = 1; id <= sent; id += 1) {
        await board.send(shell("read", id, { key: keys.Plan }));
      }
      await Bun.sleep(100);
      const busy = types(board).filter((message) => message.reason === "link-busy");
      expect(busy.length).toBeGreaterThanOrEqual(sent - LINK_BUDGET_CAPACITY);
      // What is queued is answered when it is read; do not wait for sixty-four slow reads.
      host.linkFiles.delay(0);
    });
  });

  test("a socket closed while its requests are queued spends no token and reads no more", async () => {
    await withWalk(
      { "plan.md": "# Plan" },
      async ({ host, board, keys }) => {
        host.linkFiles.delay(SLOW_MS);
        for (let id = 1; id <= 5; id += 1) await board.send(shell("read", id, { key: keys.Plan }));
        await Bun.sleep(50);
        board.socket.close();
        await board.closed();
        // The read that had started ends; the four behind it are dropped.
        await Bun.sleep(SLOW_MS + 150);
        expect(host.linkFiles.looks.filter((look) => look === "read plan.md")).toHaveLength(1);
      },
      { now: () => FROZEN },
    );
  });

  test("the tokens of the dropped requests stay with the ask", async () => {
    await withWalk(
      { "plan.md": "# Plan" },
      async ({ host, board, keys, reopen }) => {
        host.linkFiles.delay(SLOW_MS);
        for (let id = 1; id <= 5; id += 1) await board.send(shell("read", id, { key: keys.Plan }));
        await Bun.sleep(50);
        board.socket.close();
        await board.closed();
        await Bun.sleep(SLOW_MS + 150);
        host.linkFiles.delay(0);
        const again = await reopen();
        // One token went to the read that had started: the rest of the count is whole.
        for (let id = 1; id <= LINK_BUDGET_CAPACITY; id += 1) {
          await again.send(shell("read", id, { key: keys.Plan }));
        }
        await Bun.sleep(200);
        const replies = types(again);
        expect(replies.filter((message) => message.type === "document")).toHaveLength(
          LINK_BUDGET_CAPACITY - 1,
        );
        expect(replies.filter((message) => message.reason === "link-busy")).toHaveLength(1);
      },
      { now: () => FROZEN },
    );
  });

  test("a request queued before the ask was discarded touches no count and reads nothing", async () => {
    let clockReads = 0;
    await withWalk(
      { "plan.md": "# Plan" },
      async ({ host, board, keys }) => {
        host.linkFiles.delay(SLOW_MS);
        for (let id = 1; id <= 3; id += 1) await board.send(shell("read", id, { key: keys.Plan }));
        await Bun.sleep(50);
        host.core.discardAll("session-exit");
        const afterDiscard = clockReads;
        await Bun.sleep(SLOW_MS * 2 + 150);
        // Only the count's own clock is read from the host's `now` here: none after the discard.
        expect(clockReads).toBe(afterDiscard);
        expect(host.linkFiles.looks.filter((look) => look === "read plan.md")).toHaveLength(1);
      },
      {
        now: () => {
          clockReads += 1;
          return FROZEN;
        },
      },
    );
  });
});
