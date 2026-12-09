// What the file readers (page-files.ts, link-files.ts) take from the machine: the descriptor's
// attributes, the read, the clock and a wait. One object, so that a test can put a clock with a
// coarse change time and a scripted second process between the reader's steps.

import { type BigIntStats, fstatSync, readSync } from "node:fs";

export type Looks = {
  /** The attributes of an open file, with nanosecond stamps. */
  readonly fstat: (fd: number) => BigIntStats;
  readonly read: (fd: number, buffer: Buffer, offset: number, length: number) => number;
  /** The wall clock the file system stamps with, in nanoseconds since the epoch. */
  readonly now: () => bigint;
  /**
   * Waits `ms` milliseconds without stopping the process: the timers, the board's connections and
   * the tools go on meanwhile (Issue #127). A test's may return at once.
   */
  readonly sleep: (ms: number) => void | Promise<void>;
};

const NS_PER_MS = 1_000_000n;

export const REAL_LOOKS: Looks = {
  fstat: (fd) => fstatSync(fd, { bigint: true }),
  read: (fd, buffer, offset, length) => readSync(fd, buffer, offset, length, null),
  now: () => BigInt(Date.now()) * NS_PER_MS,
  sleep: (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

// A file system stamps a change with a clock that moves in steps: a kernel's tick on Linux (1 to
// 10 ms), a second on a few older file systems, nanoseconds on APFS. Two changes inside one step
// get the same stamp, so an unchanged stamp proves no change only when the stamp is older than
// the step at the moment the proof starts. The margin is above the longest tick in use, and above
// the lag a virtual machine's clock can add; a stamp with no fraction of a second is taken for a
// one-second file system.
export const TICK_MARGIN_NS = 60n * NS_PER_MS;
const SECOND_NS = 1_000_000_000n;
const SECOND_MARGIN_NS = SECOND_NS + 100n * NS_PER_MS;
// The longest wait: a one-second file system's, with the margin a stamp may be ahead by.
const LONGEST_WAIT_NS = SECOND_MARGIN_NS + 100n * NS_PER_MS;
const ATTEMPTS = 2;

/**
 * The instant from which a change stamp `ctimeNs` can no longer be shared by a later change: once
 * the clock, read before the file is opened, is at or past it, every link, removal, rename and
 * write after that read leaves a stamp different from this one.
 */
export const settledAt = (ctimeNs: bigint): bigint =>
  ctimeNs + (ctimeNs % SECOND_NS === 0n ? SECOND_MARGIN_NS : TICK_MARGIN_NS);

/** A stamp ahead of the clock, read at the look, by more than the margin is a wrong clock's: it is refused, not waited for. */
export const isAhead = (ctimeNs: bigint, now: bigint): boolean => ctimeNs > now + TICK_MARGIN_NS;

/** A look that cannot be trusted yet: the file's stamp is too young for an unchanged stamp to prove anything. */
export type Fresh = { readonly fresh: true; readonly settledAt: bigint };

export const isFresh = (value: object): value is Fresh => "fresh" in value;

/**
 * The wait the reads that belong together share: once one has waited, the others do not. A budget
 * is one call of `ask` or `update` (the reads that call makes), or one request of the Markdown
 * view (the documents on its walk, then the picture): another call's or request's reads take no
 * part in it.
 */
export type WaitBudget = { spent: boolean };

export const callBudget = (): WaitBudget => ({ spent: false });

/**
 * Runs `attempt`, which opens the file and reads it, with the clock as it was just before the
 * open. A fresh look is waited out once, until the stamp has settled, and made again from the
 * open; a second fresh look, a stamp too far ahead to wait for, or a budget that an earlier read
 * has spent is `refusal`. Each attempt is one synchronous run; only the wait between two attempts
 * is asynchronous, so the process goes on meanwhile. The wait is for the margin at most, and for no
 * more than one wait per budget: a file nobody touches is read after that wait, and a file that is
 * touched all the time is never read.
 */
export const settled = async <T extends object>(
  attempt: (before: bigint) => T | Fresh,
  refusal: T,
  looks: Looks,
  budget?: WaitBudget,
): Promise<T> => {
  for (let turn = 1; turn <= ATTEMPTS; turn++) {
    const result = attempt(looks.now());
    if (!isFresh(result)) return result;
    const wait = result.settledAt - looks.now();
    // A defensive guard: `readOpened` refuses a stamp ahead of the clock before it comes back
    // fresh, so a wait this long cannot come from it; a reader that does not refuse such a stamp
    // is not made to wait for it.
    if (turn === ATTEMPTS || wait > LONGEST_WAIT_NS || budget?.spent === true) break;
    if (wait > 0n) {
      if (budget !== undefined) budget.spent = true;
      // At least the margin, from now: every file stamped before this wait began is settled by its
      // end, not only the one that made the reader wait. Whole milliseconds, two more than needed:
      // the clock is read in milliseconds.
      const sleep = wait > TICK_MARGIN_NS ? wait : TICK_MARGIN_NS;
      await looks.sleep(Number(sleep / NS_PER_MS) + 2);
    }
  }
  return refusal;
};
