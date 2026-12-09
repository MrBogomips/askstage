import { describe, expect, test } from "bun:test";
import {
  callBudget,
  type Fresh,
  type Looks,
  REAL_LOOKS,
  settled,
  settledAt,
  type WaitBudget,
} from "../src/file-looks.ts";

// The wait that lets a change stamp settle (Issue #122; threat model T-6, R-6).

const MS = 1_000_000n;
const SECOND = 1_000_000_000n;

describe("settledAt", () => {
  test("a stamp with a fraction of a second settles after the margin, 60 ms", async () => {
    const stamp = 1_800_000_000n * SECOND + 123_456_789n;
    expect(settledAt(stamp) - stamp).toBe(60n * MS);
  });

  test("a stamp with no fraction of a second is a one-second file system's, and settles after more than a second", async () => {
    const stamp = 1_800_000_000n * SECOND;
    expect(settledAt(stamp) - stamp).toBeGreaterThan(SECOND);
  });
});

/** A clock that moves only when the code waits, and a record of the waits. */
const clock = (start: bigint): { looks: Looks; waits: number[] } => {
  let time = start;
  const waits: number[] = [];
  const looks: Looks = {
    ...REAL_LOOKS,
    now: () => time,
    sleep: (ms) => {
      waits.push(ms);
      time += BigInt(ms) * MS;
    },
  };
  return { looks, waits };
};

type Reading = { readonly ok: boolean };
const REFUSED: Reading = { ok: false };
const fresh = (at: bigint): Fresh => ({ fresh: true, settledAt: at });

describe("settled", () => {
  test("a look that is not fresh is returned as it is, with no wait", async () => {
    const { looks, waits } = clock(10n * SECOND);
    const result = await settled((): Reading => ({ ok: true }), REFUSED, looks);
    expect(result.ok).toBe(true);
    expect(waits).toEqual([]);
  });

  test("a fresh look is waited out once, and the second attempt starts after the stamp has settled", async () => {
    const start = 10n * SECOND;
    const { looks, waits } = clock(start);
    const settledAtNs = start + 15n * MS;
    const starts: bigint[] = [];
    const result = await settled(
      (before): Reading | Fresh => {
        starts.push(before);
        return before < settledAtNs ? fresh(settledAtNs) : { ok: true };
      },
      REFUSED,
      looks,
    );
    expect(result.ok).toBe(true);
    expect(waits).toHaveLength(1);
    expect(starts).toHaveLength(2);
    expect(starts[1] as bigint).toBeGreaterThanOrEqual(settledAtNs);
  });

  test("a second fresh look is a refusal", async () => {
    const { looks, waits } = clock(10n * SECOND);
    let attempts = 0;
    const result = await settled(
      (before): Reading | Fresh => {
        attempts++;
        return fresh(before + 15n * MS);
      },
      REFUSED,
      looks,
    );
    expect(result).toBe(REFUSED);
    expect(attempts).toBe(2);
    expect(waits).toHaveLength(1);
  });

  test("a stamp too far ahead is a refusal with no wait and no second attempt", async () => {
    const { looks, waits } = clock(10n * SECOND);
    let attempts = 0;
    const result = await settled(
      (before): Reading | Fresh => {
        attempts++;
        return fresh(before + 3_600n * SECOND);
      },
      REFUSED,
      looks,
    );
    expect(result).toBe(REFUSED);
    expect(attempts).toBe(1);
    expect(waits).toEqual([]);
  });
});

describe("settled, with a budget shared by the reads of one call or request", () => {
  const youngOnce =
    (settledAtNs: bigint) =>
    (before: bigint): Reading | Fresh =>
      before < settledAtNs ? fresh(settledAtNs) : { ok: true };

  test("the first wait spends the budget: the next fresh look is refused with no wait", async () => {
    const start = 10n * SECOND;
    const { looks, waits } = clock(start);
    const budget: WaitBudget = callBudget();
    const young = youngOnce(start + 15n * MS);
    expect((await settled(young, REFUSED, looks, budget)).ok).toBe(true);
    expect(budget.spent).toBe(true);
    expect(waits).toHaveLength(1);
    const again = youngOnce(looks.now() + 15n * MS);
    expect(await settled(again, REFUSED, looks, budget)).toBe(REFUSED);
    expect(waits).toHaveLength(1);
  });

  test("a fresh look that needs no wait does not spend it", async () => {
    const { looks } = clock(10n * SECOND);
    const budget: WaitBudget = callBudget();
    await settled((): Reading => ({ ok: true }), REFUSED, looks, budget);
    expect(budget.spent).toBe(false);
  });
});

describe("the real clock and wait", () => {
  test("sleep waits for the time asked, and now reads the wall clock in nanoseconds", async () => {
    const before = REAL_LOOKS.now();
    await REAL_LOOKS.sleep(25);
    const after = REAL_LOOKS.now();
    expect(after - before).toBeGreaterThanOrEqual(20n * MS);
    expect(after - before).toBeLessThan(500n * MS);
    expect(Math.abs(Number(after / MS) - Date.now())).toBeLessThan(1_000);
  });

  // Issue #127: the wait of a read that must wait does not stop the process.
  test("a timer keeps firing while a young file is waited for", async () => {
    const start = REAL_LOOKS.now();
    let ticks = 0;
    const timer = setInterval(() => {
      ticks++;
    }, 1);
    const result = await settled(
      (before): Reading | Fresh =>
        before < start + 80n * MS ? fresh(start + 80n * MS) : { ok: true },
      REFUSED,
      REAL_LOOKS,
    );
    clearInterval(timer);
    expect(result.ok).toBe(true);
    // The wait is the margin at least, 60 ms: a blocked thread would let the timer fire once or not at all.
    expect(ticks).toBeGreaterThan(10);
  });
});
