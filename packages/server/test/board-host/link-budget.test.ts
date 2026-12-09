import { describe, expect, test } from "bun:test";
import {
  LINK_BUDGET_BYTES_PER_TOKEN,
  LINK_BUDGET_CAPACITY,
  LINK_BUDGET_REFILL_PER_SECOND,
  LinkBudget,
} from "../../src/board-host/link-budget.ts";

// The count of a connection's requests for linked files (threat model T-16, F9; board protocol 1.4):
// a bucket that fills with time on the session's clock; a request takes one before anything is
// read, and what it read is taken after, in proportion to its size.

const clocked = () => {
  let now = 1_000_000;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

describe("the budget", () => {
  test("its numbers: 64 requests at once, refilled 32 a second, a token for each 256 KiB read", () => {
    expect(LINK_BUDGET_CAPACITY).toBe(64);
    expect(LINK_BUDGET_REFILL_PER_SECOND).toBe(32);
    expect(LINK_BUDGET_BYTES_PER_TOKEN).toBe(256 * 1024);
  });

  test("lets a full bucket's worth of requests through, then refuses", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    for (let at = 0; at < LINK_BUDGET_CAPACITY; at += 1) expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(false);
    expect(budget.take()).toBe(false);
  });

  test("fills with time on the clock it is given, 32 a second", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    for (let at = 0; at < LINK_BUDGET_CAPACITY; at += 1) budget.take();
    clock.advance(30);
    expect(budget.take()).toBe(false);
    clock.advance(1_000 / LINK_BUDGET_REFILL_PER_SECOND);
    expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(false);
    clock.advance(1_000);
    let more = 0;
    while (budget.take()) more += 1;
    expect(more).toBe(LINK_BUDGET_REFILL_PER_SECOND);
  });

  test("never holds more than its capacity, however long it rests", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    clock.advance(3_600_000);
    let granted = 0;
    while (budget.take() && granted < 1_000) granted += 1;
    expect(granted).toBe(LINK_BUDGET_CAPACITY);
  });

  test("a clock that goes back gives nothing and takes nothing", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    for (let at = 0; at < LINK_BUDGET_CAPACITY; at += 1) budget.take();
    clock.advance(-5_000);
    expect(budget.take()).toBe(false);
    clock.advance(5_000 + 1_000 / LINK_BUDGET_REFILL_PER_SECOND);
    expect(budget.take()).toBe(true);
  });

  test("what a request read is taken after it, in proportion to its size, and delays the next", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    expect(budget.take()).toBe(true);
    // 9 documents of 512 KiB and a picture of 2 MiB: 26 tokens, on top of the one it took.
    budget.spend(9 * 512 * 1024 + 2 * 1024 * 1024);
    let granted = 0;
    while (budget.take()) granted += 1;
    expect(granted).toBe(LINK_BUDGET_CAPACITY - 1 - 26);
  });

  test("a request that cost more than is left leaves the count in debt, paid with time", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    expect(budget.take()).toBe(true);
    budget.spend(100 * LINK_BUDGET_BYTES_PER_TOKEN);
    clock.advance(1_000);
    expect(budget.take()).toBe(false);
    clock.advance(1_000);
    expect(budget.take()).toBe(true);
  });

  test("a small read costs a small part of a token: a document of a few KiB, 32 pictures, fits", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    for (let at = 0; at < 33; at += 1) {
      expect(budget.take()).toBe(true);
      budget.spend(100 * 1024);
    }
    expect(budget.take()).toBe(true);
  });

  test("a spend of nothing or of less than nothing changes nothing", () => {
    const clock = clocked();
    const budget = new LinkBudget(clock.now);
    budget.spend(0);
    budget.spend(-1_000_000);
    let granted = 0;
    while (budget.take() && granted < 1_000) granted += 1;
    expect(granted).toBe(LINK_BUDGET_CAPACITY);
  });
});
