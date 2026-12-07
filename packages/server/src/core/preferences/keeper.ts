// The user's preferences as ask-core holds them (docs/shell-seams.md, section 7; AD-11): the values
// of this session, read from the storage port when a board connects, changed in memory at once, and
// written at most once every `WRITE_WINDOW_MS` on the core's clock, with one write in flight. A write
// that fails never fails the change: the values stay in memory and are written again with the next.

import {
  applyPreferencePatch,
  DEFAULT_PREFERENCES,
  mergePreferencePatches,
  type PreferencePatch,
  type Preferences,
  quoteFileText,
} from "@askstage/contract";
import { readPreferencesFile } from "@askstage/contract/validate";
import type { FileRead } from "../config/ports.ts";
import type { Clock, Report } from "../ports.ts";
import type { Diagnose } from "../push/ports.ts";

/** The least time between two writes of the file. */
export const WRITE_WINDOW_MS = 250;

/** How many writes the flush at the session's end tries before it lets the session exit. */
const FLUSH_ROUNDS = 3;

/**
 * The preferences file as the session process's adapter gives it. The read is synchronous, as the
 * page files' is: the file is a few bytes, and a board opens with its values.
 */
export type PreferenceStorage = {
  /** The file now. */
  read(): FileRead;
  /**
   * Reads the file again, merges the patch into what it holds, and replaces the file. Rejects, or
   * throws, with an error that may carry a system `code`.
   */
  write(patch: PreferencePatch): Promise<void>;
  /** The file's path, for diagnostics. */
  readonly path?: string;
};

export type PreferencePorts = {
  readonly preferences?: PreferenceStorage;
  readonly clock: Pick<Clock, "now" | "after">;
  readonly report: Report;
  readonly diagnose?: Diagnose;
};

const isEmpty = (patch: PreferencePatch): boolean =>
  Object.keys(patch).length === 0 ||
  (Object.keys(patch).length === 1 &&
    patch.widths !== undefined &&
    Object.keys(patch.widths).length === 0);

const codeOf = (error: unknown): string =>
  typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : "EIO";

const parsed = (text: string): { readonly ok: boolean; readonly value?: unknown } => {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
};

export class PreferenceKeeper {
  readonly #ports: PreferencePorts;
  #values: Preferences = DEFAULT_PREFERENCES;
  // Changes not yet in the file: a write failed with them, one is under way, one waits its turn.
  #failed: PreferencePatch = {};
  #inflight: PreferencePatch | undefined;
  #queued: PreferencePatch = {};
  #timer: (() => void) | undefined;
  #lastWrite = Number.NEGATIVE_INFINITY;
  // The write under way, settled either way, for the flush at the session's end.
  #writing: Promise<void> | undefined;
  #writeFailed = false;
  // The lines already said, so that a file read at every connect is named once.
  readonly #said = new Set<string>();

  constructor(ports: PreferencePorts) {
    this.#ports = ports;
  }

  get current(): Preferences {
    return this.#values;
  }

  /**
   * Reads the file: its valid keys over the defaults, then this session's changes that the file
   * does not hold yet over those. A file that is absent is the defaults; one that is not applied,
   * or a read that fails, is said once, and leaves the defaults and those changes.
   */
  load(): void {
    const storage = this.#ports.preferences;
    if (storage === undefined) return;
    let base: Preferences = DEFAULT_PREFERENCES;
    try {
      base = applyPreferencePatch(base, this.#fileValues(storage, storage.read()));
    } catch (error) {
      this.#ports.report(error);
    }
    this.#values = [this.#failed, this.#inflight ?? {}, this.#queued].reduce(
      applyPreferencePatch,
      base,
    );
  }

  /**
   * Applies a change in memory and queues its write. A value equal to the one held is written too:
   * another session may have changed the file since, and the last write wins.
   */
  set(patch: PreferencePatch): void {
    this.#values = applyPreferencePatch(this.#values, patch);
    if (this.#ports.preferences !== undefined) {
      this.#queued = mergePreferencePatches(this.#queued, patch);
      this.#schedule();
    }
  }

  #fileValues(storage: PreferenceStorage, read: FileRead): PreferencePatch {
    if (read.kind === "absent") return {};
    if (read.kind === "unreadable") return this.#notApplied(storage, `unreadable, ${read.code}`);
    const json = parsed(read.text);
    if (!json.ok) return this.#notApplied(storage, "not JSON");
    const reading = readPreferencesFile(json.value);
    if (!reading.applies) {
      const why = reading.reason === "version" ? "no version of major 1" : "not an object";
      return this.#notApplied(storage, why);
    }
    for (const key of reading.ignored) {
      this.#say(
        `Askstage: preferences.json${this.#at(storage)}: "${key}" is not valid and is ignored; the rest applies.`,
      );
    }
    return reading.values;
  }

  #notApplied(storage: PreferenceStorage, why: string): PreferencePatch {
    this.#say(
      `Askstage: preferences.json${this.#at(storage)} is not applied (${why}); the defaults apply.`,
    );
    return {};
  }

  #at(storage: PreferenceStorage): string {
    return storage.path === undefined ? "" : ` at ${quoteFileText(storage.path)}`;
  }

  // A line for the diagnostics, once however often it comes up.
  #say(line: string): void {
    if (this.#said.has(line)) return;
    this.#said.add(line);
    this.#emit(line);
  }

  // Through `diagnose`, else as a failure `Report` takes.
  #emit(line: string): void {
    const { diagnose, report } = this.#ports;
    if (diagnose === undefined) report(new Error(line));
    else diagnose(line);
  }

  #schedule(): void {
    if (this.#inflight !== undefined || this.#timer !== undefined || isEmpty(this.#queued)) return;
    const wait = Math.max(0, this.#lastWrite + WRITE_WINDOW_MS - this.#ports.clock.now());
    if (wait === 0) {
      this.#flush();
      return;
    }
    this.#timer = this.#ports.clock.after(wait, () => {
      this.#timer = undefined;
      this.#flush();
    });
  }

  #flush(): void {
    const storage = this.#ports.preferences;
    if (storage === undefined) return;
    const patch = mergePreferencePatches(this.#failed, this.#queued);
    this.#failed = {};
    this.#queued = {};
    this.#inflight = patch;
    this.#lastWrite = this.#ports.clock.now();
    let written: Promise<void>;
    try {
      written = Promise.resolve(storage.write(patch));
    } catch (error) {
      written = Promise.reject(error);
    }
    this.#writing = written.then(
      () => this.#written(),
      (error: unknown) => this.#writeFailedWith(patch, error),
    );
  }

  /**
   * The session is ending: waits for the write under way, writes what waits without its window,
   * and resolves once no write it started is under way. A write that keeps failing is tried again
   * at most `FLUSH_ROUNDS` times, so it cannot hold the exit.
   */
  async flush(): Promise<void> {
    for (let started = 0; ; ) {
      if (this.#writing !== undefined) await this.#writing;
      this.#timer?.();
      this.#timer = undefined;
      if (this.#ports.preferences === undefined || started === FLUSH_ROUNDS) return;
      if (this.#inflight === undefined) {
        if (isEmpty(this.#queued) && isEmpty(this.#failed)) return;
        this.#flush();
        started += 1;
      }
    }
  }

  #written(): void {
    this.#inflight = undefined;
    this.#writeFailed = false;
    this.#schedule();
  }

  #writeFailedWith(patch: PreferencePatch, error: unknown): void {
    this.#inflight = undefined;
    this.#failed = patch;
    // Said once until a write succeeds again.
    if (!this.#writeFailed) {
      this.#writeFailed = true;
      this.#emit(
        `Askstage: the preferences could not be saved (${codeOf(error)}); they stay in memory for this session.`,
      );
    }
    this.#schedule();
  }
}
