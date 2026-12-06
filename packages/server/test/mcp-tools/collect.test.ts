import { describe, expect, test } from "bun:test";
import {
  type AnswerEvent,
  COLLECT_ASKS_MAX,
  NAME_MAX_CHARS,
  type OutputEvent,
  PAGE_LIMITS,
  RESULT_MAX_CHARS,
  RESULT_VERSIONS,
  SCHEMA_IDS,
} from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import type { ReadOutcome } from "../../src/core/index.ts";
import {
  ASK_ID,
  answerOnBoard,
  connect,
  depsWith,
  EPOCH,
  fakeCore,
  jsonOf,
  memoryPages,
  pageText,
  plainQuestion,
  plainValue,
  realCore,
  realSession,
  textOf,
} from "./helpers.ts";

const A = "order-db-choice-x7k2";
const B = "cache-choice-b5n1";
const C = "queue-choice-m3d8";

const answerEvent = (seq: number, value: unknown = plainValue()): AnswerEvent => ({
  cursor: `${EPOCH}.${seq}`,
  type: "answer",
  questionId: "database",
  who: "Paola Greco",
  when: "2026-10-29T09:41:27Z",
  value: value as never,
  summary: "PostgreSQL",
  source: "plain",
});

// A fake log per ask that honours cursors as ask-core does.
const logs =
  (byAsk: Record<string, OutputEvent[]>) =>
  (askId: string, after: string): ReadOutcome => {
    if (!after.startsWith(`${EPOCH}.`)) return { kind: "discarded", askId, cursor: after };
    const events = byAsk[askId];
    if (events === undefined) return { kind: "discarded", askId, cursor: after };
    const seq = Number(after.split(".")[1]);
    if (seq > events.length) {
      return { kind: "beyond", askId, cursor: after, latest: `${EPOCH}.${events.length}` };
    }
    const taken = events.slice(seq);
    return {
      kind: "events",
      askId,
      state: events.length > 0 ? "answered" : "waiting",
      cursor: `${EPOCH}.${events.length}`,
      events: taken,
      groups: taken.map((_, index) => seq + index),
    };
  };

const collect = async (core: ReturnType<typeof fakeCore>, args: unknown) => {
  const { client, close } = await connect(depsWith(core).deps);
  const result = await client.callTool({ name: "collect", arguments: args as never });
  await close();
  return result;
};

describe("collecting events", () => {
  test("groups by ask in the request's order, every entry unchecked", async () => {
    const core = fakeCore({ read: logs({ [A]: [answerEvent(1)], [B]: [] }) });
    const result = await collect(core, {
      asks: [
        { askId: B, after: `${EPOCH}.0` },
        { askId: A, after: `${EPOCH}.0` },
      ],
    });
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      asks: [
        { askId: B, state: "waiting", cursor: `${EPOCH}.0`, events: [], unchecked: true },
        {
          askId: A,
          state: "answered",
          cursor: `${EPOCH}.1`,
          events: [answerEvent(1)],
          unchecked: true,
        },
      ],
    });
    expect(validateAgainst(SCHEMA_IDS.collectResult, json).ok).toBe(true);
  });

  test("marks read what it returned, and nothing for an ask with nothing new", async () => {
    const core = fakeCore({ read: logs({ [A]: [answerEvent(1)], [B]: [] }) });
    await collect(core, {
      asks: [
        { askId: A, after: `${EPOCH}.0` },
        { askId: B, after: `${EPOCH}.0` },
      ],
    });
    expect(core.calls.filter((call) => call.startsWith("markRead"))).toEqual([
      `markRead ${A} ${EPOCH}.1`,
    ]);
  });

  test("a cursor of an earlier epoch reports that ask discarded, with no events", async () => {
    const core = fakeCore({ read: logs({ [A]: [answerEvent(1)] }) });
    const json = jsonOf(await collect(core, { asks: [{ askId: A, after: "q8w2zz11.1" }] }));
    expect(json).toMatchObject({
      asks: [{ askId: A, state: "discarded", cursor: "q8w2zz11.1", events: [], unchecked: true }],
    });
    expect(core.calls.some((call) => call.startsWith("markRead"))).toBe(false);
  });

  test("an ask this session does not hold, with a cursor of this epoch, is discarded (fail closed)", async () => {
    const core = fakeCore({ read: logs({ [A]: [answerEvent(1)] }) });
    const json = jsonOf(
      await collect(core, {
        asks: [
          { askId: A, after: `${EPOCH}.0` },
          { askId: "never-asked", after: `${EPOCH}.0` },
        ],
      }),
    );
    expect(json).toMatchObject({
      asks: [{ askId: A }, { askId: "never-asked", state: "discarded", events: [] }],
    });
  });

  test("a cursor this ask never issued is an error naming it", async () => {
    const core = fakeCore({ read: logs({ [A]: [answerEvent(1)] }) });
    const result = await collect(core, { asks: [{ askId: A, after: `${EPOCH}.7` }] });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`asks[0].after: the cursor "${EPOCH}.7"`);
    expect(textOf(result)).toContain(`${EPOCH}.1`);
  });

  test("a cursor ask-core cannot read is an error naming it", async () => {
    const core = fakeCore({
      read: (askId, after) => ({ kind: "malformed", askId, cursor: after }),
    });
    const result = await collect(core, { asks: [{ askId: A, after: `${EPOCH}.0` }] });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`asks[0].after: "${EPOCH}.0" is not a cursor`);
  });

  test("a request outside the envelope is refused before anything is read", async () => {
    const core = fakeCore();
    const result = await collect(core, { asks: [{ askId: A, after: "latest" }] });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toStartWith("The collect request was refused");
    expect(textOf(result)).toContain("asks[0].after must be the latest cursor");
    expect(core.calls.some((call) => call.startsWith("read"))).toBe(false);
  });

  test("an ask passed twice, and more asks than a collect takes, are refused", async () => {
    const core = fakeCore();
    const twice = await collect(core, {
      asks: [
        { askId: A, after: `${EPOCH}.0` },
        { askId: A, after: `${EPOCH}.0` },
      ],
    });
    expect(twice.isError).toBe(true);
    expect(textOf(twice)).toContain(`the ask "${A}" is passed twice`);
    const many = Array.from({ length: COLLECT_ASKS_MAX + 1 }, (_, n) => ({
      askId: `ask-${n}`,
      after: `${EPOCH}.0`,
    }));
    const tooMany = await collect(core, { asks: many });
    expect(tooMany.isError).toBe(true);
    expect(textOf(tooMany)).toContain(`at most ${COLLECT_ASKS_MAX} asks`);
    expect(core.calls.some((call) => call.startsWith("read"))).toBe(false);
  });
});

describe("failures", () => {
  test("a failure inside Askstage is an error, and stderr names only its class", async () => {
    const core = fakeCore({
      read: () => {
        throw new Error(`read ${A} failed`);
      },
    });
    const { deps, written } = depsWith(core);
    const { client, close } = await connect(deps);
    const result = await client.callTool({
      name: "collect",
      arguments: { asks: [{ askId: A, after: `${EPOCH}.0` }] },
    });
    await close();
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("failed inside");
    expect(written).toEqual(["askstage: collect failed: Error"]);
  });
});

describe("result size", () => {
  test("the most asks a collect takes, with the largest event, fit under the limit", async () => {
    const longest = (n: number) => `${String(n).padStart(2, "0")}${"a".repeat(62)}`;
    // A value of the most JSON the contract admits, each character written as six.
    const value = "\u0001".repeat(Math.floor((PAGE_LIMITS.valueChars - 2) / 6));
    expect(JSON.stringify(value).length).toBeLessThanOrEqual(PAGE_LIMITS.valueChars);
    const event: OutputEvent = {
      ...answerEvent(9_007_199_254_740_991, value),
      cursor: `${EPOCH}.9007199254740991`,
      questionId: "i".repeat(64),
      who: '"'.repeat(NAME_MAX_CHARS),
      when: "2026-10-29T09:41:27.123456789Z",
      summary: '"'.repeat(PAGE_LIMITS.summaryChars),
      source: "page",
      page: { file: '"'.repeat(PAGE_LIMITS.fileChars), rev: 9_007_199_254_740_991 },
    };
    const asks = Array.from({ length: COLLECT_ASKS_MAX }, (_, n) => ({
      askId: longest(n),
      after: n === 0 ? `${EPOCH}.0` : "zzzzzzzzzzzzzzzz.9007199254740991",
    }));
    const core = fakeCore({
      read: (askId, after) =>
        askId === longest(0)
          ? {
              kind: "events",
              askId,
              state: "answered",
              cursor: event.cursor,
              events: [event],
              groups: [1],
            }
          : { kind: "discarded", askId, cursor: after },
    });
    const text = textOf(await collect(core, { asks }));
    expect(JSON.parse(text).more).toBeUndefined();
    expect(text.length).toBeLessThan(RESULT_MAX_CHARS);
  });

  const big = (seq: number, mark: string) => answerEvent(seq, `${mark}${"x".repeat(12_000)}`);
  const byAsk = { [A]: [big(1, "a")], [B]: [big(1, "b")], [C]: [big(1, "c")] };
  const all = (cursors: Record<string, string>) => ({
    asks: [A, B, C].map((askId) => ({ askId, after: cursors[askId] ?? `${EPOCH}.0` })),
  });

  test("returns the events that fit, in order, with more: true, and the rest after", async () => {
    const core = fakeCore({ read: logs(byAsk) });
    const first = await collect(core, all({}));
    const text = textOf(first);
    expect(text.length).toBeLessThan(RESULT_MAX_CHARS);
    const page = JSON.parse(text);
    expect(page.more).toBe(true);
    expect(page.asks.map((entry: { events: unknown[] }) => entry.events.length)).toEqual([1, 1, 0]);
    expect(page.asks.map((entry: { cursor: string }) => entry.cursor)).toEqual([
      `${EPOCH}.1`,
      `${EPOCH}.1`,
      `${EPOCH}.0`,
    ]);
    expect(validateAgainst(SCHEMA_IDS.collectResult, page).ok).toBe(true);
    expect(core.calls.filter((call) => call.startsWith("markRead"))).toEqual([
      `markRead ${A} ${EPOCH}.1`,
      `markRead ${B} ${EPOCH}.1`,
    ]);
    const cursors = Object.fromEntries(
      page.asks.map((entry: { askId: string; cursor: string }) => [entry.askId, entry.cursor]),
    );
    const rest = jsonOf(await collect(core, all(cursors))) as {
      more?: true;
      asks: { events: OutputEvent[] }[];
    };
    expect(rest.more).toBeUndefined();
    expect(rest.asks.flatMap((entry) => entry.events)).toEqual([big(1, "c")]);
  });

  test("an ask cut off keeps its place, with its cursor as passed", async () => {
    const core = fakeCore({
      read: logs({ [A]: [big(1, "a"), big(2, "d"), big(3, "e")], [B]: [big(1, "b")] }),
    });
    const page = jsonOf(
      await collect(core, {
        asks: [
          { askId: A, after: `${EPOCH}.0` },
          { askId: B, after: `${EPOCH}.0` },
        ],
      }),
    ) as { more: true; asks: { askId: string; cursor: string; events: unknown[] }[] };
    expect(page.more).toBe(true);
    expect(page.asks.map((entry) => [entry.askId, entry.cursor, entry.events.length])).toEqual([
      [A, `${EPOCH}.2`, 2],
      [B, `${EPOCH}.0`, 0],
    ]);
  });
});

describe("owner refusals", () => {
  const refusing =
    (refused: string, kind: "other-owner" | "no-record") =>
    (askId: string, after: string): ReadOutcome =>
      askId === refused ? { kind, askId } : logs({ [A]: [answerEvent(1)] })(askId, after);

  test("an ask another agent owns is an error naming it, and nothing is marked read", async () => {
    const core = fakeCore({ read: refusing(B, "other-owner") });
    const result = await collect(core, {
      asks: [
        { askId: A, after: `${EPOCH}.0` },
        { askId: B, after: `${EPOCH}.0` },
      ],
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`asks[1].askId: the ask "${B}" belongs to another agent`);
    expect(core.calls.some((call) => call.startsWith("markRead"))).toBe(false);
  });

  test("a call with no agent record is an error naming the ask, saying it may be retried", async () => {
    const core = fakeCore({ read: refusing(A, "no-record") });
    const result = await collect(core, { asks: [{ askId: A, after: `${EPOCH}.0` }] });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`asks[0].askId: the ask "${A}"`);
    expect(textOf(result)).toContain("no agent record");
    expect(textOf(result)).toContain("again");
    expect(core.calls.some((call) => call.startsWith("markRead"))).toBe(false);
  });
});

// The tool over the real ask-core, with the user answering through the shell's commands: `q1` on a
// page, `q2` in the plain form.
describe("collecting over ask-core", () => {
  const FIRST = ".askstage/pages/first.html";
  const pages = () => memoryPages({ [FIRST]: pageText("First") });
  const open = async () => {
    const session = await realSession(realCore({ pages: pages() }));
    const asked = await session.call("ask", {
      askId: ASK_ID,
      questions: [{ id: "q1", title: "First?" }, plainQuestion("q2", "Second?")],
      pages: [{ file: FIRST, questions: ["q1"] }],
    });
    return { ...session, first: asked.cursor as string };
  };

  type Entry = { state: string; cursor: string; events: OutputEvent[] };

  test("an answer comes back with who and when, and collecting it marks it delivered", async () => {
    const { core, call, first, close } = await open();
    answerOnBoard(core, ASK_ID, "q1", { picked: "A" }, "A");
    const collected = await call("collect", { asks: [{ askId: ASK_ID, after: first }] });
    const [entry] = collected.asks as Entry[];
    expect(entry).toMatchObject({ state: "partly-answered", cursor: `${core.epoch}.1` });
    expect(entry?.events).toEqual([
      {
        cursor: `${core.epoch}.1`,
        type: "answer",
        questionId: "q1",
        who: "Paola Greco",
        when: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
        value: { picked: "A" },
        summary: "A",
        source: "page",
        page: { file: FIRST, rev: 1 },
      },
    ]);
    expect(validateAgainst(SCHEMA_IDS.collectResult, collected).ok).toBe(true);
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.status.questions[0]).toMatchObject({
      status: "answered",
      answer: { delivered: true },
    });
    await close();
  });

  test("collecting after the cursor returned gives nothing new; after an older cursor it gives the later events again", async () => {
    const { core, call, first, close } = await open();
    answerOnBoard(core, ASK_ID, "q1", 1, "One");
    core.shellCommand(ASK_ID, { kind: "decline", questionId: "q2", reason: "Not now" });
    const both = await call("collect", { asks: [{ askId: ASK_ID, after: first }] });
    const [entry] = both.asks as Entry[];
    expect(entry?.events.map((event) => event.type)).toEqual(["answer", "declined"]);
    expect(entry?.events[1]).toMatchObject({ questionId: "q2", reason: "Not now" });
    expect(entry).toMatchObject({ state: "answered", cursor: `${core.epoch}.2` });
    const none = await call("collect", { asks: [{ askId: ASK_ID, after: entry?.cursor }] });
    expect((none.asks as Entry[])[0]?.events).toEqual([]);
    const again = await call("collect", { asks: [{ askId: ASK_ID, after: `${core.epoch}.1` }] });
    expect((again.asks as Entry[])[0]?.events.map((event) => event.type)).toEqual(["declined"]);
    await close();
  });

  test("a draft is no event: only Send hands the answer to the agent", async () => {
    const { core, call, first, close } = await open();
    const drafted = core.shellCommand(ASK_ID, {
      kind: "draft",
      questionId: "q2",
      wording: 1,
      value: plainValue(["sqlite"]),
      summary: "SQLite",
    });
    expect(drafted).toEqual({ ok: true, groups: [] });
    const collected = await call("collect", { asks: [{ askId: ASK_ID, after: first }] });
    expect(collected.asks).toEqual([
      expect.objectContaining({ state: "waiting", cursor: `${core.epoch}.0`, events: [] }),
    ]);
    await close();
  });

  test("a cursor past the ask's latest event is refused, naming the latest", async () => {
    const { core, callRaw, close } = await open();
    const result = await callRaw("collect", {
      asks: [{ askId: ASK_ID, after: `${core.epoch}.9` }],
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`the cursor "${core.epoch}.9"`);
    expect(textOf(result)).toContain(`"${core.epoch}.0"`);
    await close();
  });

  test("an ask of the session is collected beside one from before a restart, which is reported discarded", async () => {
    const { core, call, first, close } = await open();
    const collected = await call("collect", {
      asks: [
        { askId: ASK_ID, after: first },
        { askId: "sent-before-restart-k2m9", after: "q8w2zz11.4" },
      ],
    });
    expect(collected.asks).toEqual([
      { askId: ASK_ID, state: "waiting", cursor: `${core.epoch}.0`, events: [], unchecked: true },
      {
        askId: "sent-before-restart-k2m9",
        state: "discarded",
        cursor: "q8w2zz11.4",
        events: [],
        unchecked: true,
      },
    ]);
    await close();
  });

  test("a discarded ask returns the events the agent had not collected, then the discard", async () => {
    const { core, call, first, close } = await open();
    answerOnBoard(core, ASK_ID, "q1", "kept", "Kept");
    core.discardAll("session-exit");
    const collected = await call("collect", { asks: [{ askId: ASK_ID, after: first }] });
    const [entry] = collected.asks as Entry[];
    expect(entry?.state).toBe("discarded");
    expect(entry?.events.map((event) => event.type)).toEqual(["answer", "discarded"]);
    expect(entry?.events.at(-1)).toMatchObject({ type: "discarded", reason: "session-exit" });
    await close();
  });

  test("a page's answer is the opaque JSON the page handed over, whatever its shape", async () => {
    const { core, call, first, close } = await open();
    const value = { picked: ["PostgreSQL"], nested: { depth: [1, 2, { three: null }] } };
    answerOnBoard(core, ASK_ID, "q1", value, "PostgreSQL");
    const collected = await call("collect", { asks: [{ askId: ASK_ID, after: first }] });
    expect((collected.asks as Entry[])[0]?.events).toEqual([
      expect.objectContaining({ type: "answer", value, source: "page" }),
    ]);
    await close();
  });

  test("a plain answer is held to the plain form's shape: the declared options and the text", async () => {
    const { core, call, first, close } = await open();
    answerOnBoard(core, ASK_ID, "q2", plainValue(["sqlite"], "Small enough"), "SQLite");
    const collected = await call("collect", { asks: [{ askId: ASK_ID, after: first }] });
    expect((collected.asks as Entry[])[0]?.events).toEqual([
      expect.objectContaining({
        type: "answer",
        questionId: "q2",
        value: { options: ["sqlite"], text: "Small enough" },
        source: "plain",
      }),
    ]);
    expect((collected.asks as Entry[])[0]?.events[0]).not.toHaveProperty("page");
    await close();
  });
});
