import { describe, expect, test } from "bun:test";
import {
  ANSWER_VALUE_MAX_CHARS,
  BOARD_CLOSE_CODES,
  BOARD_MESSAGE_MAX_BYTES,
  REFUSAL_DETAIL_MAX_CHARS,
  SUMMARY_MAX_CHARS,
} from "@askstage/contract";
import { validateBoardMessage } from "@askstage/contract/validate";
import { MESSAGE_MAX_BYTES } from "../../src/board-host/boards.ts";
import { createBoardHost } from "../../src/board-host/index.ts";
import type { BoardCommandOutcome } from "../../src/core/index.ts";
import { fakeHostCore, REFUSING } from "./fake-core.ts";
import {
  type BoardSocket,
  connectBoard,
  firstItemState,
  freeRange,
  manualClock,
  openSocket,
  PLAIN,
  plainChoiceAsk,
  startHost,
  version,
} from "./helpers.ts";

// The board protocol over a WebSocket: what the board page's commands do to the ask around the real
// ask-core, what each refusal tells the page, and how a socket is held before and after its
// `connect`.

const { askId, token, itemId } = PLAIN;
const answer = { version, type: "answer", itemId, rev: 1, value: "PostgreSQL" };
const act = (kind: string, fields: object = {}) => ({
  version,
  type: "act",
  act: kind,
  itemId,
  rev: 1,
  ...fields,
});

// Every message the host sends is one the board protocol accepts.
const expectHostMessage = (message: unknown) => {
  expect(validateBoardMessage("toPage", message).ok).toBe(true);
  return message;
};

type StateOf = { version: string; type: string; state: string; items: Record<string, unknown>[] };

const nextState = async (board: BoardSocket): Promise<StateOf> => {
  const message = (await board.next()) as StateOf;
  expect(message.type).toBe("state");
  expectHostMessage(message);
  return message;
};

// The log of the ask as the agent reads it.
const logOf = (fixture: ReturnType<typeof startHost>, id = askId) => {
  const read = fixture.core.read(id, `${fixture.core.epoch}.0`);
  if (read.kind !== "events") throw new Error(`read ${read.kind}`);
  return read.events;
};

describe("board commands, applied by the real ask-core", () => {
  const live = async (clock = manualClock()) => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token], clock: clock.clock });
    const { port } = await fixture.ask(askId);
    const board = await connectBoard(port, askId, token);
    return { fixture, board, clock };
  };

  test("an answer is logged once, with the core's time and who answered, and the state follows", async () => {
    const { fixture, board, clock } = await live();
    try {
      clock.advance(90_000);
      await board.send({ ...answer, value: { choice: ["PostgreSQL"] }, summary: "PostgreSQL" });
      const state = await nextState(board);
      const [event] = logOf(fixture);
      expect(event).toEqual({
        cursor: `${fixture.core.epoch}.1`,
        type: "answer",
        itemId,
        rev: 1,
        who: "Paola Greco",
        when: "2026-10-31T14:01:30Z",
        value: { choice: ["PostgreSQL"] },
        summary: "PostgreSQL",
      });
      expect(state).toEqual({
        version,
        type: "state",
        state: "answered",
        items: [{ itemId, rev: 1, state: "answered", answer: event, delivered: false }],
      });
      expect(board.pending).toEqual([]);
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a decline carries its note when it has one, and none otherwise", async () => {
    for (const note of ["Not now", undefined]) {
      const { fixture, board } = await live();
      try {
        await board.send(act("decline", note === undefined ? {} : { text: note }));
        const state = await nextState(board);
        expect(logOf(fixture)).toMatchObject([
          { type: "declined", itemId, rev: 1, ...(note === undefined ? {} : { note }) },
        ]);
        expect(logOf(fixture)[0]).not.toHaveProperty(note === undefined ? "note" : "other");
        expect(state).toMatchObject({ state: "answered", items: [{ itemId, state: "declined" }] });
      } finally {
        await fixture.host.close();
      }
    }
  });

  test("a postpone leaves the item postponed and the ask short of answered", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(act("postpone"));
      expect(await nextState(board)).toMatchObject({
        state: "partly-answered",
        items: [{ itemId, rev: 1, state: "postponed" }],
      });
      expect(logOf(fixture)).toMatchObject([{ type: "postponed", itemId, rev: 1 }]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a follow-up is logged and changes nothing of the item; the agent's reply reaches the page", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(act("follow-up", { text: "Why PostgreSQL?" }));
      expect(await nextState(board)).toMatchObject({
        state: "waiting",
        items: [{ itemId, state: "open" }],
      });
      const [followUp] = logOf(fixture);
      expect(followUp).toMatchObject({ type: "follow-up", text: "Why PostgreSQL?" });
      const cursor = (followUp as { cursor: string }).cursor;
      const reply = fixture.core.update({
        askId,
        actions: [{ action: "reply", itemId, followUp: cursor, text: "It is what the team runs." }],
      });
      expect(reply).toMatchObject({ kind: "updated" });
      expect(await nextState(board)).toMatchObject({
        items: [{ itemId, replies: [{ followUp: cursor, text: "It is what the team runs." }] }],
      });
    } finally {
      await fixture.host.close();
    }
  });

  test("a follow-up act without text is refused, and appends no event", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(act("follow-up"));
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        reason: "schema",
      });
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a follow-up is taken on an answered item too", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(answer);
      await nextState(board);
      await board.send(act("follow-up", { text: "One more thing" }));
      expect(await nextState(board)).toMatchObject({ items: [{ state: "answered" }] });
      expect(logOf(fixture).map((event) => event.type)).toEqual(["answer", "follow-up"]);
    } finally {
      await fixture.host.close();
    }
  });

  test("the page cannot stamp a time: a message carrying one is refused and appends nothing", async () => {
    const { fixture, board } = await live();
    try {
      await board.send({ ...answer, when: "2020-01-01T00:00:00Z" });
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        reason: "schema",
      });
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a second answer to an answered item is refused as not open, and the log keeps one", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(answer);
      await nextState(board);
      await board.send({ ...answer, value: "SQLite" });
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        reason: "not-open",
      });
      expect(await nextState(board)).toMatchObject({
        items: [{ answer: { value: "PostgreSQL" } }],
      });
      await board.send(act("decline"));
      expect(await board.next()).toMatchObject({ type: "refused", reason: "not-open" });
      await board.next();
      expect(logOf(fixture)).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("a command for an item the ask does not hold is refused as unknown, and the socket stays", async () => {
    const { fixture, board } = await live();
    try {
      await board.send({ ...answer, itemId: "no-such-item" });
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        reason: "unknown-item",
      });
      await nextState(board);
      await board.send(answer);
      expect(await nextState(board)).toMatchObject({ state: "answered" });
    } finally {
      await fixture.host.close();
    }
  });

  test("a command for a revision the agent has replaced is refused as stale", async () => {
    const { fixture, board } = await live();
    try {
      const changed = fixture.core.update({
        askId,
        actions: [{ action: "change", item: { id: itemId, text: "Which engine?" } }],
      });
      expect(changed).toMatchObject({ kind: "updated" });
      expect(await board.next()).toMatchObject({ type: "board" });
      await board.send(answer);
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        reason: "stale-rev",
      });
      expect(await nextState(board)).toMatchObject({ items: [{ itemId, rev: 2, state: "open" }] });
      await board.send({ ...answer, rev: 2 });
      expect(await nextState(board)).toMatchObject({ state: "answered" });
      expect(logOf(fixture)).toMatchObject([{ type: "answer", rev: 2 }]);
    } finally {
      await fixture.host.close();
    }
  });

  test("an answer value over the limit is refused as too large, within the message limit", async () => {
    const { fixture, board } = await live();
    try {
      const value = "x".repeat(ANSWER_VALUE_MAX_CHARS + 1);
      expect(value.length).toBeLessThan(MESSAGE_MAX_BYTES);
      await board.send({ ...answer, value });
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        reason: "too-large",
      });
      await nextState(board);
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a closed ask refuses every command as not open and holds its log", async () => {
    const { fixture, board } = await live();
    try {
      fixture.core.update({ askId, actions: [{ action: "close" }] });
      expect(await board.next()).toEqual({ version, type: "closed", reason: "agent" });
      for (const command of [answer, act("decline"), act("postpone")]) {
        await board.send(command);
        expect(await board.next()).toMatchObject({ type: "refused", reason: "not-open" });
        expect(await nextState(board)).toMatchObject({ state: "closed" });
      }
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });
});

describe("delivery receipts", () => {
  test("an answer is delivered once the agent has read it, and the discard follows", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      await tab.send(answer);
      expect(await nextState(tab)).toMatchObject({ items: [{ delivered: false }] });
      const read = fixture.core.read(askId, `${fixture.core.epoch}.0`);
      if (read.kind !== "events") throw new Error(read.kind);
      fixture.core.markRead(askId, read.cursor);
      expect(await nextState(tab)).toMatchObject({
        items: [{ state: "answered", delivered: true }],
      });
      fixture.core.discardAll("session-exit");
      expect(await tab.next()).toEqual({ version, type: "discarded", reason: "session-exit" });
      expect(await tab.closed()).toBe(BOARD_CLOSE_CODES.discarded);
      expect(tab.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });
});

// A board host around a fake core, with one plain ask and the commands it was given.
const fakeHost = async (outcome: BoardCommandOutcome = REFUSING) => {
  const fake = fakeHostCore({ command: outcome });
  const reported: unknown[] = [];
  const host = createBoardHost({
    core: () => fake.core,
    report: (error) => reported.push(error),
    ports: await freeRange(1),
    token: () => token,
  });
  const link = new URL(await host.address.link(askId));
  const port = Number(link.port);
  const socket = await connectBoard(port, askId, token);
  return { host, socket, fake, reported, port };
};

// What ask-core answers a command it applied.
const APPLIED: BoardCommandOutcome = {
  ok: true,
  event: {
    cursor: "k3x9.1",
    type: "postponed",
    itemId,
    rev: 1,
    who: "Paola Greco",
    when: "2026-10-31T14:00:00Z",
  },
};

describe("commands reach the core as the page sent them", () => {
  test("an answer's value is opaque, with its summary when it has one", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      const value = { nested: [1, { two: null }], text: "é", flag: false };
      await socket.send({ ...answer, value, summary: "A summary" });
      await socket.next();
      await socket.send({ ...answer, value: 0 });
      await socket.next();
      expect(fake.commands()).toEqual([
        { kind: "answer", itemId, rev: 1, value, summary: "A summary" },
        { kind: "answer", itemId, rev: 1, value: 0 },
      ]);
    } finally {
      await host.close();
    }
  });

  test("a decline, a postpone and a follow-up become the core's commands", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      for (const message of [
        act("decline", { text: "Not now" }),
        act("decline"),
        act("postpone"),
        act("follow-up", { text: "Why?" }),
      ]) {
        await socket.send(message);
        await socket.next();
      }
      expect(fake.commands()).toEqual([
        { kind: "decline", itemId, rev: 1, note: "Not now" },
        { kind: "decline", itemId, rev: 1 },
        { kind: "postpone", itemId, rev: 1 },
        { kind: "follow-up", itemId, rev: 1, text: "Why?" },
      ]);
    } finally {
      await host.close();
    }
  });

  test("a refusal names its reason and detail, then the state follows", async () => {
    for (const refusal of ["not-open", "unknown-item", "stale-rev", "too-large"] as const) {
      const { host, socket } = await fakeHost({
        ok: false,
        refusal,
        detail: `the core says ${refusal}`,
      });
      try {
        await socket.send(answer);
        expect(expectHostMessage(await socket.next())).toEqual({
          version,
          type: "refused",
          reason: refusal,
          detail: `the core says ${refusal}`,
        });
        expect(await socket.next()).toEqual({
          version,
          type: "state",
          state: "waiting",
          items: [{ itemId, rev: 1, state: "open" }],
        });
      } finally {
        await host.close();
      }
    }
  });

  test("the core not holding the ask is told to the page as not open", async () => {
    const { host, socket } = await fakeHost({
      ok: false,
      refusal: "unknown-ask",
      detail: "the ask is not one of this session",
    });
    try {
      await socket.send(answer);
      expect(await socket.next()).toMatchObject({
        type: "refused",
        reason: "not-open",
        detail: "the ask is not one of this session",
      });
    } finally {
      await host.close();
    }
  });

  test("an accepted command is answered with the state, which the live board hears once", async () => {
    const event = {
      cursor: "k3x9.1",
      type: "postponed",
      itemId,
      rev: 1,
      who: "Paola Greco",
      when: "2026-10-31T14:00:00Z",
    } as const;
    const { host, socket, fake } = await fakeHost({ ok: true, event });
    try {
      fake.core.boardCommand = (id, command) => {
        fake.calls.push(["boardCommand", id, command]);
        // The core announces what it appended while the command is being applied.
        fake.emit({ type: "appended", askId: id, events: [event] });
        return { ok: true, event };
      };
      await socket.send(act("postpone"));
      expect(await socket.next()).toMatchObject({ type: "state" });
      await Bun.sleep(30);
      expect(socket.pending).toEqual([]);
    } finally {
      await host.close();
    }
  });
});

describe("refusals on an accepted socket leave it open and the ask unchanged", () => {
  const cases: [string, unknown, string][] = [
    ["a second connect", { version, type: "connect", token }, "schema"],
    ["a message of another major", { ...answer, version: "2.0" }, "version"],
    ["a message without a version", { type: "answer" }, "version"],
    ["a message that is not an object", [answer], "schema"],
    ["an unknown field", { ...answer, recommended: true }, "schema"],
    ["an answer without its value", { version, type: "answer", itemId, rev: 1 }, "schema"],
    ["a revision of zero", { ...answer, rev: 0 }, "schema"],
    [
      "a summary over its limit",
      { ...answer, summary: "s".repeat(SUMMARY_MAX_CHARS + 1) },
      "schema",
    ],
    ["an act the board does not know", act("approve"), "schema"],
    ["an act with an empty text", act("decline", { text: "" }), "schema"],
    ["a type only the host sends", { version, type: "state" }, "schema"],
    ["an inherited name as the type", { version, type: "constructor" }, "schema"],
  ];
  for (const [what, message, reason] of cases) {
    test(`${what} is refused with reason ${reason}`, async () => {
      const { host, socket, fake } = await fakeHost();
      try {
        await socket.send(message);
        const refusal = expectHostMessage(await socket.next());
        expect(refusal).toMatchObject({ version, type: "refused", reason });
        await socket.send({ version, type: "connect", token });
        expect(await socket.next()).toMatchObject({ type: "refused", reason: "schema" });
        expect(fake.commands()).toEqual([]);
      } finally {
        await host.close();
      }
    });
  }

  test("text that is not JSON, and a binary frame, are refused with reason schema", async () => {
    const { host, socket } = await fakeHost();
    try {
      socket.socket.send("{not json");
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "schema" });
      socket.socket.send(Buffer.from(JSON.stringify(answer)), { binary: true });
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "schema" });
    } finally {
      await host.close();
    }
  });

  test("a refusal's detail is cut to the contract's limit", async () => {
    const { host, socket } = await fakeHost();
    try {
      await socket.send({ version, type: "x".repeat(5_000) });
      const refusal = (await socket.next()) as { detail: string };
      expect(Array.from(refusal.detail).length).toBeLessThanOrEqual(REFUSAL_DETAIL_MAX_CHARS);
      expectHostMessage(refusal);
    } finally {
      await host.close();
    }
  });

  test("a message over the payload limit closes the socket, appending nothing", async () => {
    const { host, socket, fake } = await fakeHost();
    try {
      await socket.send({ ...answer, value: "x".repeat(MESSAGE_MAX_BYTES) });
      expect(await socket.closed()).toBe(1009);
      expect(fake.commands()).toEqual([]);
    } finally {
      await host.close();
    }
  });

  test("the host's limit is the contract's", () => {
    expect(MESSAGE_MAX_BYTES).toBe(BOARD_MESSAGE_MAX_BYTES);
  });

  test("a message of exactly the limit is read, answered by the core, with the socket open", async () => {
    const { host, socket, fake } = await fakeHost();
    try {
      const bytes = (value: string) => Buffer.byteLength(JSON.stringify({ ...answer, value }));
      const message = { ...answer, value: "x".repeat(BOARD_MESSAGE_MAX_BYTES - bytes("")) };
      expect(Buffer.byteLength(JSON.stringify(message))).toBe(BOARD_MESSAGE_MAX_BYTES);
      await socket.send(message);
      // Read: it reached the core, which refused it; never closed as too big.
      expect(await socket.next()).toMatchObject({ version, type: "refused" });
      expect(await socket.next()).toMatchObject({ type: "state" });
      expect(fake.commands()).toHaveLength(1);
      await socket.send(answer);
      expect(await socket.next()).toMatchObject({ type: "refused" });
      expect(fake.commands()).toHaveLength(2);
    } finally {
      await host.close();
    }
  });
});

describe("before connect is accepted", () => {
  const firstMessages: [string, unknown, string][] = [
    ["text that is not JSON", "{", "token"],
    ["an answer", answer, "token"],
    ["an act", act("postpone"), "token"],
    ["a connect without a token", { version, type: "connect" }, "token"],
    ["a connect with a token that is not text", { version, type: "connect", token: 7 }, "token"],
    ["a connect of major 2", { version: "2.0", type: "connect", token }, "version"],
  ];
  for (const [what, message, reason] of firstMessages) {
    test(`${what} is refused with reason ${reason} and closed with 4403`, async () => {
      const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
      try {
        const { port } = await fixture.ask(askId);
        const socket = await openSocket(port, askId);
        if (typeof message === "string") socket.socket.send(message);
        else await socket.send(message);
        expect(expectHostMessage(await socket.next())).toMatchObject({
          version,
          type: "refused",
          reason,
        });
        expect(await socket.closed()).toBe(BOARD_CLOSE_CODES.refused);
        expect(BOARD_CLOSE_CODES.refused).toBe(4403);
        expect(socket.pending).toEqual([]);
        expect(firstItemState(fixture.core, askId)).toBe("open");
      } finally {
        await fixture.host.close();
      }
    });
  }

  test("a connect with the token of another ask is refused for its token", async () => {
    const fixture = startHost({
      ports: await freeRange(1),
      tokens: [token, "otherTokenxxxxxxxxxxxx"],
    });
    try {
      const { port } = await fixture.ask(askId);
      const other = await fixture.ask("other-ask");
      const socket = await openSocket(port, askId);
      await socket.send({ version, type: "connect", token: other.token });
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "token" });
      expect(await socket.closed()).toBe(BOARD_CLOSE_CODES.refused);
      expect(socket.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a connect for an ask this session does not hold is refused for its token", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const socket = await openSocket(port, "never-asked");
      await socket.send({ version, type: "connect", token });
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "token" });
      expect(await socket.closed()).toBe(BOARD_CLOSE_CODES.refused);
    } finally {
      await fixture.host.close();
    }
  });

  test("a binary first frame is refused with reason token", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const socket = await openSocket(port, askId);
      socket.socket.send(Buffer.from(JSON.stringify({ version, type: "connect", token })), {
        binary: true,
      });
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "token" });
      expect(await socket.closed()).toBe(BOARD_CLOSE_CODES.refused);
    } finally {
      await fixture.host.close();
    }
  });

  test("a socket that sends nothing receives nothing, whatever the ask does", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const socket = await openSocket(port, askId);
      fixture.core.boardCommand(askId, { kind: "answer", itemId, rev: 1, value: "SQLite" });
      fixture.core.update({ askId, actions: [{ action: "add", item: { id: "second" } }] });
      await Bun.sleep(50);
      expect(socket.pending).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });
});

describe("a board that is open", () => {
  test("closing the live tab discards nothing, and a reconnect gets the board back", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await connectBoard(port, askId, token);
      tab.socket.close();
      await tab.closed();
      expect(fixture.core.board(askId)?.state).toBe("waiting");
      const again = await openSocket(port, askId);
      await again.send({ version, type: "connect", token });
      expect(await again.next()).toMatchObject({ type: "board" });
    } finally {
      await fixture.host.close();
    }
  });

  test("its opening shows the ask as the core holds it: the document, then the state", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      const tab = await openSocket(port, askId);
      await tab.send({ version, type: "connect", token });
      expect(expectHostMessage(await tab.next())).toEqual({
        version,
        type: "board",
        document: {
          askId,
          title: "Order database",
          items: [{ rev: 1, content: plainChoiceAsk().items[0] }],
        },
      });
      expect(expectHostMessage(await tab.next())).toEqual({
        version,
        type: "state",
        state: "waiting",
        items: [{ itemId, rev: 1, state: "open" }],
      });
    } finally {
      await fixture.host.close();
    }
  });
});
