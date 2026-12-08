import { describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES, type PreferencePatch } from "@askstage/contract";
import type { FileRead, PreferenceStorage } from "../../src/core/index.ts";
import {
  type BoardSocket,
  connectBoard,
  freeRange,
  openSocket,
  PLAIN,
  plainChoiceAsk,
  startHost,
  version,
} from "./helpers.ts";
import { expectHostMessage, nextState, type StateOf, shell } from "./protocol-requests.ts";

// Issue #2: the board and the preferences (docs/shell-seams.md, section 7). The file is read when a
// board connects, every state carries the complete values, the `preferences` request is answered
// with `done` and the new state, every other board hears the change, and a value out of range
// refuses the whole request as `invalid`.

type Prefs = StateOf & {
  preferences: unknown;
  agent: string;
  startedAt: string;
};

const storageOf = (initial: object | FileRead = {}) => {
  let file: FileRead =
    "kind" in initial
      ? (initial as FileRead)
      : { kind: "read", text: JSON.stringify({ version: "1.0", ...initial }) };
  const reads: number[] = [];
  const writes: PreferencePatch[] = [];
  const storage: PreferenceStorage = {
    read: () => {
      reads.push(reads.length);
      return file;
    },
    write: async (patch) => {
      writes.push(patch);
    },
  };
  return {
    storage,
    reads,
    writes,
    set: (text: string) => {
      file = { kind: "read", text };
    },
  };
};

// A board that has sent `connect` and taken the board document only: its state is still to read.
const connectOnly = async (ask: { port: number; askId: string; token: string }) => {
  const socket = await openSocket(ask.port, ask.askId);
  await socket.send({ version, type: "connect", token: ask.token });
  await socket.next();
  return socket;
};

const stateOf = async (board: BoardSocket) => (await nextState(board)) as Prefs;

describe("the first state", () => {
  test("carries the preferences the file holds, the agent's status and when the ask started", async () => {
    const files = storageOf({ mode: "dark", widths: { rail: 300, chat: 340 } });
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token],
      preferences: files.storage,
    });
    try {
      const ask = await host.ask();
      const board = await connectOnly(ask);
      const state = await stateOf(board);
      expect(state.preferences).toEqual({
        ...DEFAULT_PREFERENCES,
        mode: "dark",
        widths: { rail: 300, chat: 340 },
      });
      expect(state.agent).toBe("working");
      expect(state.startedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
      expect(files.reads).toHaveLength(1);
    } finally {
      await host.host.close();
    }
  });

  test("is read again at every connect: a change another session made shows after a reconnect", async () => {
    const files = storageOf({ mode: "dark" });
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token],
      preferences: files.storage,
    });
    try {
      const ask = await host.ask();
      const first = await connectBoard(ask.port, ask.askId, ask.token);
      expect(files.reads).toHaveLength(1);
      files.set(JSON.stringify({ version: "1.0", mode: "light" }));
      const second = await connectOnly(ask);
      expect(((await stateOf(second)).preferences as { mode: string }).mode).toBe("light");
      expect(files.reads).toHaveLength(2);
      first.socket.close();
    } finally {
      await host.host.close();
    }
  });

  test("a file that is not applied is the defaults", async () => {
    const files = storageOf({ kind: "read", text: "{nope" });
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token],
      preferences: files.storage,
    });
    try {
      const ask = await host.ask();
      const socket = await connectOnly(ask);
      expect((await stateOf(socket)).preferences).toEqual(DEFAULT_PREFERENCES);
    } finally {
      await host.host.close();
    }
  });
});

describe("the preferences request", () => {
  test("is answered with done, then the state with the new values; the file is written", async () => {
    const files = storageOf();
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token],
      preferences: files.storage,
    });
    try {
      const ask = await host.ask();
      const board = await connectBoard(ask.port, ask.askId, ask.token);
      await board.send(shell("preferences", 7, { set: { mode: "dark", widths: { chat: 360 } } }));
      expect(expectHostMessage(await board.next())).toEqual({ version, type: "done", id: 7 });
      const state = await stateOf(board);
      expect(state.preferences).toEqual({
        ...DEFAULT_PREFERENCES,
        mode: "dark",
        widths: { rail: 280, chat: 360 },
      });
      expect(files.writes).toEqual([{ mode: "dark", widths: { chat: 360 } }]);
      expect(host.reported).toEqual([]);
    } finally {
      await host.host.close();
    }
  });

  test("reaches the board of another ask as a state, once, and the asking board's own state only once", async () => {
    const files = storageOf();
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token, "qQ3xK9qLmT2wR7nB4cYh8A"],
      preferences: files.storage,
    });
    try {
      const one = await host.ask();
      const two = await host.ask("second-ask-x7k2", plainChoiceAsk("second-ask-x7k2"));
      const first = await connectBoard(one.port, one.askId, one.token);
      const second = await connectBoard(two.port, two.askId, two.token);
      await first.send(shell("preferences", 1, { set: { list: "rail" } }));
      expect((await first.next()) as { type: string }).toMatchObject({ type: "done" });
      expect(((await stateOf(first)).preferences as { list: string }).list).toBe("rail");
      expect(((await stateOf(second)).preferences as { list: string }).list).toBe("rail");
      await Bun.sleep(30);
      expect(first.pending).toEqual([]);
      expect(second.pending).toEqual([]);
    } finally {
      await host.host.close();
    }
  });

  test("works on a closed ask too: preferences are the user's, not the ask's", async () => {
    const host = startHost({ ports: await freeRange(1), tokens: [PLAIN.token] });
    try {
      const ask = await host.ask();
      const board = await connectBoard(ask.port, ask.askId, ask.token);
      await board.send(shell("close", 1));
      await board.next();
      await board.next();
      await board.next();
      await board.send(shell("preferences", 2, { set: { animation: "off" } }));
      expect(((await board.next()) as { type: string }).type).toBe("done");
      expect(((await stateOf(board)).preferences as { animation: string }).animation).toBe("off");
    } finally {
      await host.host.close();
    }
  });

  test("sets advance: done, the state carries it (off until then), and a bad value is refused", async () => {
    const files = storageOf();
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token],
      preferences: files.storage,
    });
    try {
      const ask = await host.ask();
      const board = await connectBoard(ask.port, ask.askId, ask.token);
      await board.send(shell("preferences", 2, { set: { advance: "on" } }));
      expect(((await board.next()) as { type: string }).type).toBe("done");
      expect(((await stateOf(board)).preferences as { advance: string }).advance).toBe("on");
      await board.send(shell("preferences", 3, { set: { advance: "sometimes" } }));
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        id: 3,
        reason: "invalid",
      });
    } finally {
      await host.host.close();
    }
  });

  test.each([
    ["an empty set", {}],
    ["a mode out of the set", { mode: "dim" }],
    ["a width out of range", { widths: { rail: 100 } }],
    ["a key that is not a preference", { askingRule: "none" }],
    ["a theme with a symbol", { theme: "Violet!" }],
    ["one good key beside a bad one", { mode: "dark", list: "grid" }],
  ])("%s refuses the whole request as invalid and changes nothing", async (_case, set) => {
    const files = storageOf();
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token],
      preferences: files.storage,
    });
    try {
      const ask = await host.ask();
      const board = await connectBoard(ask.port, ask.askId, ask.token);
      await board.send(shell("preferences", 9, { set }));
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        id: 9,
        reason: "invalid",
      });
      await Bun.sleep(30);
      expect(files.writes).toEqual([]);
      await board.send(shell("preferences", 10, { set: { mode: "light" } }));
      await board.next();
      expect(((await stateOf(board)).preferences as { mode: string }).mode).toBe("light");
    } finally {
      await host.host.close();
    }
  });

  test("a request without its id, or with a field of its own, is a schema refusal, not invalid", async () => {
    const host = startHost({ ports: await freeRange(1), tokens: [PLAIN.token] });
    try {
      const ask = await host.ask();
      const board = await connectBoard(ask.port, ask.askId, ask.token);
      await board.send({ version, type: "preferences", set: { mode: "dark" } });
      expect(await board.next()).toMatchObject({ type: "refused", reason: "schema" });
      await board.send(shell("preferences", 3, { set: { mode: "dark" }, extra: 1 }));
      expect(await board.next()).toMatchObject({ type: "refused", reason: "schema", id: 3 });
    } finally {
      await host.host.close();
    }
  });

  test("a preferences request before the token is accepted reaches nothing", async () => {
    const files = storageOf();
    const host = startHost({
      ports: await freeRange(1),
      tokens: [PLAIN.token],
      preferences: files.storage,
    });
    try {
      const ask = await host.ask();
      const socket = await openSocket(ask.port, ask.askId);
      await socket.send(shell("preferences", 1, { set: { mode: "dark" } }));
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "token" });
      expect(files.writes).toEqual([]);
    } finally {
      await host.host.close();
    }
  });
});

describe("the agent's status in the state", () => {
  test("a change of the status is a new state to the ask's board, with or without the context header", async () => {
    const host = startHost({ ports: await freeRange(1), tokens: [PLAIN.token] });
    try {
      const ask = await host.ask();
      const board = await connectBoard(ask.port, ask.askId, ask.token);
      const ended = host.core.waitStarted(ask.askId, false);
      const waiting = await stateOf(board);
      expect(waiting.agent).toBe("waiting");
      ended();
      expect((await stateOf(board)).agent).toBe("working");
    } finally {
      await host.host.close();
    }
  });

  test("the start of the ask stays what it was across states", async () => {
    const host = startHost({ ports: await freeRange(1), tokens: [PLAIN.token] });
    try {
      const ask = await host.ask();
      const board = await connectBoard(ask.port, ask.askId, ask.token);
      await board.send(shell("chat", 1, { text: "Hello" }));
      await board.next();
      const later = await stateOf(board);
      const view = host.core.board(ask.askId);
      expect(view?.state === "discarded" ? undefined : view?.status.startedAt).toBe(
        later.startedAt,
      );
      await Bun.sleep(1_100);
      await board.send(shell("chat", 2, { text: "Again" }));
      await board.next();
      expect((await stateOf(board)).startedAt).toBe(later.startedAt);
    } finally {
      await host.host.close();
    }
  });
});
