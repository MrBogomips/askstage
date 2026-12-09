// A machine whose change time is coarse, and a second process that acts between the reader's
// steps: the interleaving of Issue #122, made exact and repeatable on any platform (the race test
// runs the real one). The clock is the test's: it moves only when the reader waits, or when the
// test moves it, and a file's change time is the clock at its last link, removal or rename, taken
// down to the tick, as Linux does with the kernel's tick.

import {
  type BigIntStats,
  fstatSync,
  linkSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
} from "node:fs";
import type { Looks } from "../../src/file-looks.ts";
import type { ConfinedOpener } from "../../src/page-files.ts";

export const NS_PER_MS = 1_000_000n;
export const NS_PER_SECOND = 1_000_000_000n;
// A kernel's tick at 250 Hz. The reader's margin must exceed the longest tick in use (10 ms; a virtual machine's may be several ticks behind).
export const TICK_NS = 4n * NS_PER_MS;
const LONG_AGO_NS = 3_600n * NS_PER_SECOND;

/** The attributes `stat` gives, with a change time of the test's choosing. */
const withChangeTime = (stat: BigIntStats, ctimeNs: bigint): BigIntStats =>
  Object.assign(Object.create(Object.getPrototypeOf(stat)) as BigIntStats, stat, { ctimeNs });

export class CoarseMachine {
  /** The wall clock, in nanoseconds; an instant that is no round second, as a real clock's. */
  time = 1_800_000_000n * NS_PER_SECOND + 123_456_789n;
  /** The milliseconds the reader waited. */
  waited = 0;
  /** The files the reader opened by name: a file waited for is opened again. */
  opens = 0;
  /** What a second process does while the reader waits. */
  whileWaiting: () => void = () => {};
  private readonly stamps = new Map<bigint, bigint>();
  private readonly openHooks: Array<() => void> = [];
  private readonly endOfFileHooks: Array<() => void> = [];
  private readonly lookHooks: Array<() => void> = [];

  /** The file system's step: a kernel's tick, or a second on a file system with whole-second stamps. */
  stepNs = TICK_NS;

  /** The stamp a change at this instant leaves: the clock, down to the step. */
  stampNow = (): bigint => this.time - (this.time % this.stepNs);

  /** Marks the file changed now. */
  changed = (inode: bigint): void => {
    this.stamps.set(inode, this.stampNow());
  };

  advance = (ms: number): void => {
    this.time += BigInt(ms) * NS_PER_MS;
  };

  /** A link to `target` under `name`, as a second process makes it. */
  link = (target: string, name: string): void => {
    linkSync(target, name);
    this.changed(fstatInode(target));
  };

  /** The name removed, as a second process does. */
  unlink = (name: string): void => {
    const inode = fstatInode(name);
    unlinkSync(name);
    this.changed(inode);
  };

  rename = (from: string, to: string): void => {
    const inode = fstatInode(from);
    renameSync(from, to);
    this.changed(inode);
  };

  /** A file the machine made `ms` ago, or in the future when `ms` is negative. */
  madeAgo = (inode: bigint, ms: number): void => {
    this.stamps.set(inode, this.time - BigInt(ms) * NS_PER_MS);
  };

  /** Runs `step` after the reader's next open that no earlier call of this has claimed. */
  afterOpen = (step: () => void): void => {
    this.openHooks.push(step);
  };

  /** Runs `step` after the reader's next read to the end of a file. */
  afterRead = (step: () => void): void => {
    this.endOfFileHooks.push(step);
  };

  /**
   * Runs the steps after the reader's next looks at the descriptor, one step for each look, in
   * order: the file's own look, the look at the name, the last look. A step that is `noop` leaves
   * its look alone.
   */
  afterLooks = (...steps: Array<() => void>): void => {
    this.lookHooks.push(...steps);
  };

  open = (real: ConfinedOpener): ConfinedOpener => {
    return (root, segments, flags) => {
      const opened = real(root, segments, flags);
      if (opened.ok) {
        this.opens++;
        this.openHooks.shift()?.();
      }
      return opened;
    };
  };

  looks: Looks = {
    fstat: (fd) => {
      const stat = fstatSync(fd, { bigint: true });
      const seen = withChangeTime(stat, this.stamps.get(stat.ino) ?? this.time - LONG_AGO_NS);
      this.lookHooks.shift()?.();
      return seen;
    },
    read: (fd, buffer, offset, length) => {
      const read = readSync(fd, buffer, offset, length, null);
      if (read === 0) this.endOfFileHooks.shift()?.();
      return read;
    },
    now: () => this.time,
    sleep: (ms) => {
      this.waited += ms;
      this.advance(ms);
      this.whileWaiting();
    },
  };
}

const fstatInode = (path: string): bigint => statSync(path, { bigint: true }).ino;
