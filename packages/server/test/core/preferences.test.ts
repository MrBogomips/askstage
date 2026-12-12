import { describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES, type PreferencePatch } from "@askstage/contract";
import {
  AskCore,
  type CoreEvent,
  type FileRead,
  type PreferenceStorage,
} from "../../src/core/index.ts";
import { ASK_ID, askOf, fakePorts, WHEN } from "./fakes.ts";

// Issue #2: ask-core keeps the user's preferences (docs/shell-seams.md, section 7): read from the
// storage port when a board connects, changed in memory at once, written at most once every 250 ms
// with the last value of each key winning, and carried by every board's state.

/** A storage port the test controls: the file as read now, and each write held until settled. */
const fakeStorage = (initial: FileRead = { kind: "absent" }) => {
  let file = initial;
  const reads: number[] = [];
  const writes: PreferencePatch[] = [];
  const settle: { resolve: () => void; reject: (error: unknown) => void }[] = [];
  const storage: PreferenceStorage = {
    path: "/home/ada/.config/askstage/preferences.json",
    read: () => {
      reads.push(reads.length);
      return file;
    },
    write: (patch) => {
      writes.push(patch);
      return new Promise<void>((resolve, reject) => settle.push({ resolve, reject }));
    },
  };
  return {
    storage,
    reads,
    writes,
    /** What the file holds from the next read on. */
    file: (next: FileRead | object) => {
      file =
        "kind" in next
          ? (next as FileRead)
          : { kind: "read", text: JSON.stringify({ version: "1.0", ...next }) };
    },
    /** Finishes the oldest write still held. */
    finish: () => settle.shift()?.resolve(),
    fail: (error: unknown) => settle.shift()?.reject(error),
  };
};

const open = async (storage?: PreferenceStorage, extra: { diagnose?: boolean } = {}) => {
  const fakes = fakePorts({ git: "Ada Lovelace" });
  const diagnosed: string[] = [];
  const core = new AskCore({
    ...fakes.ports,
    ...(storage === undefined ? {} : { preferences: storage }),
    ...(extra.diagnose === false ? {} : { diagnose: (text: string) => diagnosed.push(text) }),
  });
  const heard: CoreEvent[] = [];
  core.subscribe((event) => heard.push(event));
  const created = await core.ask(askOf());
  if (created.kind !== "created") throw new Error("not created");
  heard.length = 0;
  // Creating the ask said something of its own: the version gate's line.
  diagnosed.length = 0;
  return { core, heard, diagnosed, ...fakes };
};

// What the board's state shows of the ask: the core's `board`, which adds the 1.2 fields.
const preferencesOf = (core: AskCore, askId = ASK_ID) => {
  const view = core.board(askId);
  if (view === undefined || view.state === "discarded") throw new Error("no open view");
  return view.status;
};
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("what the board's state carries", () => {
  test("the preferences complete, the agent's status and when the ask started", async () => {
    const { core } = await open();
    const status = preferencesOf(core);
    expect(status.preferences).toEqual(DEFAULT_PREFERENCES);
    expect(status.agent).toBe("working");
    expect(status.startedAt).toBe(WHEN);
  });

  test("the start is the ask's creation, unchanged by later states and later time", async () => {
    const { core, clock } = await open();
    clock.advance(3_600_000);
    core.shellCommand(ASK_ID, { kind: "chat", text: "Hello" });
    core.setPreferences({ mode: "dark" });
    clock.advance(60_000);
    expect(preferencesOf(core).startedAt).toBe(WHEN);
    expect(
      preferencesOf(core)
        .thread.map(({ when }) => when)
        .every((when) => when !== WHEN),
    ).toBe(true);
  });

  test("the agent's status follows the ask's: waiting while a collect waits", async () => {
    const { core } = await open();
    const ended = core.waitStarted(ASK_ID, false);
    expect(preferencesOf(core).agent).toBe("waiting");
    ended();
    expect(preferencesOf(core).agent).toBe("working");
  });
});

describe("a core without a storage port", () => {
  test("keeps the preferences in memory for the session", async () => {
    const { core } = await open();
    core.loadPreferences();
    expect(preferencesOf(core).preferences).toEqual(DEFAULT_PREFERENCES);
    core.setPreferences({ mode: "dark", widths: { chat: 360 } });
    expect(preferencesOf(core).preferences).toEqual({
      ...DEFAULT_PREFERENCES,
      mode: "dark",
      widths: { rail: 280, chat: 360 },
    });
    core.loadPreferences();
    expect(preferencesOf(core).preferences.mode).toBe("dark");
  });
});

describe("reading the file", () => {
  test("a missing file is the defaults", async () => {
    const { storage } = fakeStorage();
    const { core, diagnosed } = await open(storage);
    core.loadPreferences();
    expect(preferencesOf(core).preferences).toEqual(DEFAULT_PREFERENCES);
    expect(diagnosed).toEqual([]);
  });

  test("advance is on when the file does not name it, and a stored off stays off (Issue #230)", async () => {
    const files = fakeStorage();
    files.file({ mode: "dark" });
    const kept = await open(files.storage);
    kept.core.loadPreferences();
    expect(preferencesOf(kept.core).preferences.advance).toBe("on");
    files.file({ advance: "off" });
    const off = await open(files.storage);
    off.core.loadPreferences();
    expect(preferencesOf(off.core).preferences.advance).toBe("off");
  });

  test("a file's keys apply, a bad one is ignored and named once however often it is read", async () => {
    const files = fakeStorage();
    files.file({ mode: "dark", theme: "Violet!", widths: { rail: 100, chat: 400 } });
    const { core, diagnosed } = await open(files.storage);
    core.loadPreferences();
    core.loadPreferences();
    expect(preferencesOf(core).preferences).toEqual({
      ...DEFAULT_PREFERENCES,
      mode: "dark",
      widths: { rail: 280, chat: 400 },
    });
    expect(diagnosed).toHaveLength(2);
    expect(diagnosed[0]).toContain('"theme"');
    expect(diagnosed[1]).toContain('"widths.rail"');
    expect(diagnosed.join("\n")).toContain("preferences.json");
  });

  test("another session's change shows at the next read", async () => {
    const files = fakeStorage();
    const { core } = await open(files.storage);
    core.loadPreferences();
    files.file({ list: "rail" });
    core.loadPreferences();
    expect(preferencesOf(core).preferences.list).toBe("rail");
    files.file({});
    core.loadPreferences();
    expect(preferencesOf(core).preferences.list).toBe("auto");
  });

  test.each([
    ["is not JSON", { kind: "read", text: "{mode" } satisfies FileRead, "not JSON"],
    [
      "is of another major",
      { kind: "read", text: '{"version":"2.0","mode":"dark"}' } satisfies FileRead,
      "version",
    ],
    ["has no version", { kind: "read", text: '{"mode":"dark"}' } satisfies FileRead, "version"],
    ["cannot be read", { kind: "unreadable", code: "EACCES" } satisfies FileRead, "EACCES"],
  ])("a file that %s gives the defaults and one diagnostic", async (_case, read, word) => {
    const files = fakeStorage(read);
    const { core, diagnosed } = await open(files.storage);
    core.loadPreferences();
    core.loadPreferences();
    expect(preferencesOf(core).preferences).toEqual(DEFAULT_PREFERENCES);
    expect(diagnosed).toHaveLength(1);
    expect(diagnosed[0]).toContain(word);
  });

  test("a read that throws is reported and gives what the session holds", async () => {
    const files = fakeStorage();
    const { core, reported } = await open({
      ...files.storage,
      read: () => {
        throw new Error("boom");
      },
    });
    core.setPreferences({ mode: "dark" });
    core.loadPreferences();
    expect(preferencesOf(core).preferences.mode).toBe("dark");
    expect(reported).toHaveLength(1);
  });

  test("a change waiting to be written, or one that failed, is not lost to the file's values", async () => {
    const files = fakeStorage();
    files.file({ mode: "light", list: "strip" });
    const { core, clock } = await open(files.storage);
    core.setPreferences({ mode: "dark" }); // written at once, held open
    core.setPreferences({ animation: "off", advance: "on" }); // waits in the window
    core.loadPreferences();
    expect(preferencesOf(core).preferences).toMatchObject({
      mode: "dark",
      animation: "off",
      advance: "on",
      list: "strip",
    });
    files.fail(Object.assign(new Error("read-only"), { code: "EROFS" }));
    await flush();
    core.loadPreferences();
    expect(preferencesOf(core).preferences.mode).toBe("dark");
    clock.advance(0);
  });
});

describe("changing the preferences", () => {
  test("applies at once and tells every board of every ask that is open", async () => {
    const { core, heard } = await open(fakeStorage().storage);
    await core.ask(askOf({ askId: "second-x7k2" }));
    heard.length = 0;
    core.setPreferences({ mode: "dark" });
    expect(heard.map((event) => [event.type, event.askId]).sort()).toEqual([
      ["state", ASK_ID],
      ["state", "second-x7k2"],
    ]);
    expect(preferencesOf(core, "second-x7k2").preferences.mode).toBe("dark");
  });

  test("tells no board of a discarded ask", async () => {
    const { core, heard } = await open(fakeStorage().storage);
    core.discardAll("session-exit");
    heard.length = 0;
    core.setPreferences({ mode: "dark" });
    expect(heard).toEqual([]);
  });

  test("writes the first change at once", async () => {
    const files = fakeStorage();
    const { core } = await open(files.storage);
    core.setPreferences({ mode: "dark" });
    expect(files.writes).toEqual([{ mode: "dark" }]);
  });

  test("writes at most once every 250 ms: what arrives meanwhile is one write, the last value of each key winning", async () => {
    const files = fakeStorage();
    const { core, clock } = await open(files.storage);
    core.setPreferences({ mode: "dark" });
    files.finish();
    await flush();
    clock.advance(100);
    core.setPreferences({ mode: "light", widths: { chat: 340 } });
    clock.advance(50);
    core.setPreferences({ widths: { chat: 360, rail: 300 }, list: "rail" });
    core.setPreferences({ mode: "system" });
    expect(files.writes).toHaveLength(1);
    clock.advance(99);
    expect(files.writes).toHaveLength(1);
    clock.advance(1);
    expect(files.writes).toEqual([
      { mode: "dark" },
      { mode: "system", widths: { chat: 360, rail: 300 }, list: "rail" },
    ]);
    files.finish();
    await flush();
    clock.advance(1_000);
    expect(files.writes).toHaveLength(2);
  });

  test("a change after a quiet 250 ms is written at once", async () => {
    const files = fakeStorage();
    const { core, clock } = await open(files.storage);
    core.setPreferences({ mode: "dark" });
    files.finish();
    await flush();
    clock.advance(250);
    core.setPreferences({ list: "rail" });
    expect(files.writes).toEqual([{ mode: "dark" }, { list: "rail" }]);
  });

  test("never has two writes in flight: the next waits for the one under way", async () => {
    const files = fakeStorage();
    const { core, clock } = await open(files.storage);
    core.setPreferences({ mode: "dark" });
    clock.advance(1_000);
    core.setPreferences({ list: "rail" });
    expect(files.writes).toHaveLength(1);
    files.finish();
    await flush();
    expect(files.writes).toEqual([{ mode: "dark" }, { list: "rail" }]);
  });

  test("a failed write is said once through the diagnostics, never fails the change, and the values stay", async () => {
    const files = fakeStorage();
    const { core, clock, diagnosed, reported } = await open(files.storage);
    expect(() => core.setPreferences({ mode: "dark" })).not.toThrow();
    files.fail(Object.assign(new Error("denied"), { code: "EACCES" }));
    await flush();
    expect(diagnosed).toHaveLength(1);
    expect(diagnosed[0]).toContain("EACCES");
    expect(diagnosed[0]).toContain("memory");
    expect(reported).toEqual([]);
    expect(preferencesOf(core).preferences.mode).toBe("dark");
    clock.advance(1_000);
    core.setPreferences({ list: "rail" });
    // The next write carries what failed with it.
    expect(files.writes.at(-1)).toEqual({ mode: "dark", list: "rail" });
    files.fail(Object.assign(new Error("denied"), { code: "EACCES" }));
    await flush();
    expect(diagnosed).toHaveLength(1);
    expect(preferencesOf(core).preferences).toMatchObject({ mode: "dark", list: "rail" });
  });

  test("a write that throws at once is handled as one that fails", async () => {
    const files = fakeStorage();
    const { core, diagnosed } = await open({
      ...files.storage,
      write: () => {
        throw Object.assign(new Error("denied"), { code: "EPERM" });
      },
    });
    expect(() => core.setPreferences({ mode: "dark" })).not.toThrow();
    await flush();
    expect(diagnosed).toHaveLength(1);
    expect(diagnosed[0]).toContain("EPERM");
  });

  test("a value equal to the one held is written and told all the same: the last write wins", async () => {
    const files = fakeStorage();
    const { core, heard } = await open(files.storage);
    core.setPreferences({ mode: "system", widths: { rail: 280 } });
    expect(files.writes).toEqual([{ mode: "system", widths: { rail: 280 } }]);
    expect(heard.map((event) => event.type)).toEqual(["state"]);
  });
});

/** Lets the pending promise callbacks run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("at the session's end", () => {
  test("a change waiting for its write window is written before the session exits", async () => {
    const files = fakeStorage();
    const { core } = await open(files.storage);
    core.setPreferences({ mode: "dark" });
    files.finish();
    await Promise.resolve();
    core.setPreferences({ list: "strip" });
    expect(files.writes).toEqual([{ mode: "dark" }]);
    const flushed = core.flushPreferences();
    await tick();
    expect(files.writes).toEqual([{ mode: "dark" }, { list: "strip" }]);
    files.finish();
    await flushed;
  });

  test("a write in flight is waited for, and nothing waiting means nothing written", async () => {
    const files = fakeStorage();
    const { core } = await open(files.storage);
    await core.flushPreferences();
    expect(files.writes).toEqual([]);
    core.setPreferences({ mode: "light" });
    let done = false;
    const flushed = core.flushPreferences().then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    files.finish();
    await flushed;
    expect(done).toBe(true);
    expect(files.writes).toEqual([{ mode: "light" }]);
  });

  test("a failing write does not hold the exit", async () => {
    const files = fakeStorage();
    const { core } = await open(files.storage);
    core.setPreferences({ mode: "light" });
    const flushed = core.flushPreferences();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await tick();
      files.fail(Object.assign(new Error("read-only"), { code: "EROFS" }));
    }
    await flushed;
    // The write under way when the session ended, then three more tries.
    expect(files.writes).toHaveLength(4);
  });
});
