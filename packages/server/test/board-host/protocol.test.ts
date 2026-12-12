import { describe, expect, test } from "bun:test";
import {
  BOARD_CLOSE_CODES,
  DEFAULT_PREFERENCES,
  PAGE_LIMITS,
  type RefusalReason,
} from "@askstage/contract";
import { MESSAGE_MAX_BYTES } from "../../src/board-host/boards.ts";
import {
  connectBoard,
  firstQuestionState,
  freeRange,
  manualClock,
  openSocket,
  PLAIN,
  PLAIN_QUESTION,
  plainValue,
  startHost,
  version,
} from "./helpers.ts";
import { answered, draft, expectHostMessage, nextState, send, shell } from "./protocol-requests.ts";

// The board protocol over a WebSocket: what the shell's requests do to the ask around the real
// ask-core, how each is answered (`done` or `refused` naming its `id`, then the state), and how a
// socket is held before and after its `connect`. The same requests around a fake core are in
// protocol-fake-core.test.ts.

const { askId, token, questionId } = PLAIN;

// The log of the ask as the agent reads it.
const logOf = (fixture: ReturnType<typeof startHost>, id = askId) => {
  const read = fixture.core.read(id, `${fixture.core.epoch}.0`);
  if (read.kind !== "events") throw new Error(`read ${read.kind}`);
  return read.events;
};

describe("shell requests, applied by the real ask-core", () => {
  const live = async (clock = manualClock()) => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token], clock: clock.clock });
    const { port } = await fixture.ask(askId);
    const board = await connectBoard(port, askId, token);
    return { fixture, board, clock };
  };

  test("a draft is done and shown, logging nothing; its Send is done naming the question, logged once with the core's time and who answered", async () => {
    const { fixture, board, clock } = await live();
    try {
      clock.advance(90_000);
      const value = plainValue("postgres");
      await board.send(draft(1));
      const drafted = await answered(board);
      expect(drafted.reply).toEqual({ version, type: "done", id: 1 });
      expect(drafted.state).toMatchObject({
        state: "waiting",
        questions: [
          { id: questionId, status: "open", draft: { number: 1, value, summary: "PostgreSQL" } },
        ],
      });
      expect(logOf(fixture)).toEqual([]);
      await board.send(send(2, 1));
      const sent = await answered(board);
      expect(sent.reply).toEqual({ version, type: "done", id: 2, sent: [questionId] });
      const [event] = logOf(fixture);
      expect(event).toEqual({
        cursor: `${fixture.core.epoch}.1`,
        type: "answer",
        questionId,
        who: "Paola Greco",
        when: "2026-10-31T14:01:30Z",
        value,
        summary: "PostgreSQL",
        source: "plain",
      });
      expect(sent.state).toMatchObject({
        state: "answered",
        questions: [
          {
            id: questionId,
            status: "answered",
            answer: { value, summary: "PostgreSQL", source: "plain", delivered: false },
          },
        ],
      });
      expect(sent.state.questions[0]).not.toHaveProperty("draft");
      expect(board.pending).toEqual([]);
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a decline is done and carries its reason when it has one, and none otherwise", async () => {
    for (const reason of ["Not now", undefined]) {
      const { fixture, board } = await live();
      try {
        await board.send(shell("decline", 3, { questionId, ...(reason ? { reason } : {}) }));
        const { reply, state } = await answered(board);
        expect(reply).toEqual({ version, type: "done", id: 3 });
        expect(logOf(fixture)).toMatchObject([
          { type: "declined", questionId, ...(reason ? { reason } : {}) },
        ]);
        expect(logOf(fixture)[0]).not.toHaveProperty(reason === undefined ? "reason" : "other");
        expect(state).toMatchObject({
          state: "answered",
          questions: [{ id: questionId, status: "declined" }],
        });
      } finally {
        await fixture.host.close();
      }
    }
  });

  test("a postpone is done, leaving the question postponed and the ask short of answered", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(shell("postpone", 4, { questionId }));
      const { reply, state } = await answered(board);
      expect(reply).toEqual({ version, type: "done", id: 4 });
      expect(state).toMatchObject({
        state: "partly-answered",
        questions: [{ id: questionId, status: "postponed" }],
      });
      expect(logOf(fixture)).toMatchObject([{ type: "postponed", questionId }]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a chat message is done, logged and shown in the thread; the agent's reply reaches the page", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(shell("chat", 5, { text: "Why PostgreSQL?", questionId }));
      const { reply, state } = await answered(board);
      expect(reply).toEqual({ version, type: "done", id: 5 });
      expect(state).toMatchObject({
        state: "waiting",
        questions: [{ id: questionId, status: "open" }],
        thread: [{ from: "user", text: "Why PostgreSQL?", questionId }],
      });
      const [message] = logOf(fixture);
      expect(message).toMatchObject({ type: "chat", text: "Why PostgreSQL?", questionId });
      const cursor = (message as { cursor: string }).cursor;
      const replied = fixture.core.update({
        askId,
        actions: [{ action: "reply", text: "It is what the team runs.", to: cursor }],
      });
      expect(replied).toMatchObject({ kind: "updated" });
      expect(await nextState(board)).toMatchObject({
        thread: [
          { from: "user", cursor },
          { from: "agent", to: cursor, text: "It is what the team runs." },
        ],
      });
    } finally {
      await fixture.host.close();
    }
  });

  test("a change request without its question is refused with its id, and appends no event", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(shell("chat", 6, { text: "Ask it differently", change: true }));
      const { reply } = await answered(board);
      expect(reply).toMatchObject({ type: "refused", id: 6, reason: "change-needs-question" });
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("the page cannot stamp a time: a request carrying one is refused with its id and appends nothing", async () => {
    const { fixture, board } = await live();
    try {
      await board.send({ ...draft(7), when: "2020-01-01T00:00:00Z" });
      expect(expectHostMessage(await board.next())).toMatchObject({
        type: "refused",
        id: 7,
        reason: "schema",
      });
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("an answered question is locked: a draft, a decline and a postpone are refused, and the log keeps one answer", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(draft(1));
      await answered(board);
      await board.send(send(2, 1));
      await answered(board);
      const locked = [
        draft(3, { value: plainValue("sqlite"), summary: "SQLite" }),
        shell("decline", 4, { questionId }),
        shell("postpone", 5, { questionId }),
      ];
      for (const request of locked) {
        await board.send(request);
        const { reply, state } = await answered(board);
        expect(reply).toMatchObject({ type: "refused", id: request.id, reason: "locked" });
        expect(state).toMatchObject({ questions: [{ answer: { value: plainValue("postgres") } }] });
      }
      expect(logOf(fixture)).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("a request for a question the ask does not hold is refused as unknown, and the socket stays", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(draft(1, { questionId: "no-such-question" }));
      const { reply } = await answered(board);
      expect(reply).toMatchObject({ type: "refused", id: 1, reason: "unknown-question" });
      await board.send(draft(2));
      expect((await answered(board)).reply).toEqual({ version, type: "done", id: 2 });
    } finally {
      await fixture.host.close();
    }
  });

  test("a draft of a wording the agent has replaced is refused as outdated", async () => {
    const { fixture, board } = await live();
    try {
      const changed = fixture.core.update({
        askId,
        actions: [{ action: "change", questionId, title: "Which engine?" }],
      });
      expect(changed).toMatchObject({ kind: "updated" });
      expect(await board.next()).toMatchObject({ type: "board" });
      await nextState(board);
      await board.send(draft(1));
      const { reply } = await answered(board);
      expect(reply).toMatchObject({ type: "refused", id: 1, reason: "outdated-question" });
      await board.send(draft(2, { wording: 2 }));
      expect((await answered(board)).reply).toEqual({ version, type: "done", id: 2 });
    } finally {
      await fixture.host.close();
    }
  });

  test("a Send of no draft, of a draft since changed, or naming a question twice is refused and sends nothing", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(send(1, 1));
      expect((await answered(board)).reply).toMatchObject({ id: 1, reason: "no-draft" });
      await board.send(draft(2));
      await answered(board);
      await board.send(draft(3, { value: plainValue("sqlite"), summary: "SQLite" }));
      await answered(board);
      await board.send(send(4, 1));
      expect((await answered(board)).reply).toMatchObject({ id: 4, reason: "stale" });
      const twice = [
        { questionId, draft: 2 },
        { questionId, draft: 2 },
      ];
      await board.send(shell("send", 5, { answers: twice }));
      expect((await answered(board)).reply).toMatchObject({ id: 5, reason: "repeated" });
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a Send's note: a note the session refuses refuses the whole Send as `note`; a good one is logged after the answer", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(draft(1));
      await answered(board);
      const answers = [{ questionId, draft: 1 }];
      // The schema holds the note to 1 to 2,000 characters before the session sees it.
      await board.send(shell("send", 2, { answers, note: "" }));
      expect(expectHostMessage(await board.next())).toMatchObject({ id: 2, reason: "schema" });
      // The session judges what the schema cannot: what does not show.
      await board.send(shell("send", 3, { answers, note: "a\u202eb" }));
      expect((await answered(board)).reply).toMatchObject({ id: 3, reason: "note" });
      await board.send(shell("send", 4, { answers, note: " \n " }));
      expect((await answered(board)).reply).toMatchObject({ id: 4, reason: "note" });
      expect(logOf(fixture)).toEqual([]);
      await board.send(shell("send", 5, { answers, note: "Ship it,\nthen tell me." }));
      expect((await answered(board)).reply).toEqual({
        version,
        type: "done",
        id: 5,
        sent: [questionId],
      });
      expect(logOf(fixture).map((event) => event.type)).toEqual(["answer", "note"]);
      expect(logOf(fixture)[1]).toMatchObject({
        type: "note",
        text: "Ship it,\nthen tell me.",
        questionIds: [questionId],
        who: "Paola Greco",
      });
    } finally {
      await fixture.host.close();
    }
  });

  test("a value over the limit is refused as too large, a plain value of another shape as value, a draft without a summary as summary", async () => {
    const { fixture, board } = await live();
    try {
      const huge = "x".repeat(PAGE_LIMITS.valueChars + 1);
      expect(huge.length).toBeLessThan(MESSAGE_MAX_BYTES);
      const cases: [object, RefusalReason][] = [
        [{ value: huge }, "too-large"],
        [{ value: plainValue("mysql") }, "value"],
        [{ value: "PostgreSQL" }, "value"],
        [{ summary: undefined }, "summary"],
      ];
      for (const [at, [fields, reason]] of cases.entries()) {
        await board.send(draft(at + 1, fields));
        expect((await answered(board)).reply).toMatchObject({ id: at + 1, reason });
      }
      expect(logOf(fixture)).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("a user close is done, then the state, then closed by the user; every request after it is refused as closed", async () => {
    const { fixture, board } = await live();
    try {
      await board.send(draft(1));
      await answered(board);
      await board.send(shell("close", 2));
      expect(expectHostMessage(await board.next())).toEqual({ version, type: "done", id: 2 });
      expect(await nextState(board)).toMatchObject({
        state: "closed",
        closed: { by: "user", discardedDrafts: 1 },
      });
      expect(expectHostMessage(await board.next())).toEqual({
        version,
        type: "closed",
        by: "user",
      });
      expect(logOf(fixture)).toMatchObject([
        { type: "closed", by: "user", unanswered: [questionId] },
      ]);
      for (const request of [draft(3), shell("postpone", 4, { questionId }), shell("close", 5)]) {
        await board.send(request);
        const { reply, state } = await answered(board);
        expect(reply).toMatchObject({ type: "refused", id: request.id, reason: "closed" });
        expect(state).toMatchObject({ state: "closed" });
      }
      expect(logOf(fixture)).toHaveLength(1);
      await Bun.sleep(30);
      expect(board.pending).toEqual([]);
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
      await tab.send(draft(1));
      await answered(tab);
      await tab.send(send(2, 1));
      expect((await answered(tab)).state).toMatchObject({
        questions: [{ answer: { delivered: false } }],
      });
      const read = fixture.core.read(askId, `${fixture.core.epoch}.0`);
      if (read.kind !== "events") throw new Error(read.kind);
      fixture.core.markRead(askId, read.cursor);
      expect(await nextState(tab)).toMatchObject({
        questions: [{ status: "answered", answer: { delivered: true } }],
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

describe("before connect is accepted (D4: no request without the token)", () => {
  const firstMessages: [string, unknown, string][] = [
    ["text that is not JSON", "{", "token"],
    ["a draft", draft(1), "token"],
    ["a send", send(1, 1), "token"],
    ["a close", shell("close", 1), "token"],
    ["a postpone", shell("postpone", 1, { questionId }), "token"],
    ["a decline", shell("decline", 1, { questionId }), "token"],
    ["a chat message", shell("chat", 1, { text: "Hello" }), "token"],
    ["a ticket request (A4: a ticket needs connect)", shell("ticket", 1, { file: "x" }), "token"],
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
        const refusal = expectHostMessage(await socket.next());
        expect(refusal).toMatchObject({ version, type: "refused", reason });
        expect(refusal).not.toHaveProperty("id");
        expect(await socket.closed()).toBe(BOARD_CLOSE_CODES.refused);
        expect(BOARD_CLOSE_CODES.refused).toBe(4403);
        expect(socket.pending).toEqual([]);
        expect(firstQuestionState(fixture.core, askId)).toBe("open");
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

  test("an upgrade for an ask this session does not hold is refused before a socket is held", async () => {
    const fixture = startHost({ ports: await freeRange(1), tokens: [token] });
    try {
      const { port } = await fixture.ask(askId);
      await expect(openSocket(port, "never-asked")).rejects.toThrow("403");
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
      const value = plainValue("sqlite");
      fixture.core.shellCommand(askId, {
        kind: "draft",
        questionId,
        wording: 1,
        value,
        summary: "SQLite",
      });
      fixture.core.shellCommand(askId, { kind: "send", answers: [{ questionId, draft: 1 }] });
      const second = { id: "second", title: "Second", plain: { text: "Second?" } };
      fixture.core.update({ askId, actions: [{ action: "add", question: second }] });
      await Bun.sleep(50);
      expect(socket.pending).toEqual([]);
      expect(firstQuestionState(fixture.core, askId)).toBe("answered");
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
      expect(expectHostMessage(await tab.next())).toMatchObject({
        version,
        type: "board",
        document: {
          askId,
          title: "Order database",
          questions: [{ ...PLAIN_QUESTION, wording: 1 }],
          pages: [],
        },
      });
      expect(expectHostMessage(await tab.next())).toEqual({
        version,
        type: "state",
        state: "waiting",
        questions: [{ id: questionId, status: "open" }],
        thread: [],
        activity: "",
        preferences: DEFAULT_PREFERENCES,
        agent: "working",
        startedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/),
      });
    } finally {
      await fixture.host.close();
    }
  });
});
