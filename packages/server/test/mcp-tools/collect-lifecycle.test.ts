import { describe, expect, test } from "bun:test";
import {
  type AnswerEvent,
  type AskState,
  COLLECT_MAX_WAIT_MS,
  DEFAULT_PREFERENCES,
  type OutputEvent,
  type QuestionState,
  RESULT_MAX_CHARS,
  RESULT_VERSIONS,
  SCHEMA_IDS,
} from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import type { BoardView, QuestionValue, ReadOutcome } from "../../src/core/index.ts";
import { connect, depsWith, EPOCH, fakeCore, jsonOf, manualTimers, textOf } from "./helpers.ts";

// The lifecycle's states and events through `collect`, one command's events kept on one page, and
// a wait on a question, which ends at once on a postponed question or a closed ask, and on any
// event of its question in a command. Against a fake core whose log, states and subscription the test drives.

const A = "checkout-plan-p8r3";
const at = (seq: number) => `${EPOCH}.${seq}`;

const answer = (seq: number, questionId: string, size = 0): AnswerEvent => ({
  cursor: at(seq),
  type: "answer",
  questionId,
  who: "Sara Conti",
  when: "2026-10-31T14:05:12Z",
  value: size > 0 ? "n".repeat(size) : { region: "EU" },
  summary: "EU",
  source: "page",
  page: { file: ".askstage/pages/plan.html", rev: 1 },
});

// One ask's log with its command groups, read as ask-core reads it.
const logOf = (events: OutputEvent[], groups: number[], state: AskState = "partly-answered") => {
  const log = { events, groups, state };
  const read = (askId: string, after: string): ReadOutcome => {
    const seq = Number(after.split(".")[1]);
    const from = log.events.findIndex((event) => Number(event.cursor.split(".")[1]) > seq);
    const start = from === -1 ? log.events.length : from;
    return {
      kind: "events",
      askId,
      state: log.state,
      cursor: log.events.at(-1)?.cursor ?? at(0),
      events: log.events.slice(start),
      groups: log.groups.slice(start),
    };
  };
  return { log, read };
};

const collect = async (core: ReturnType<typeof fakeCore>, args: unknown) => {
  const { client, close } = await connect(depsWith(core).deps);
  const result = await client.callTool({ name: "collect", arguments: args as never });
  await close();
  return result;
};

const ofEachType: OutputEvent[] = [
  answer(1, "region"),
  {
    cursor: at(2),
    type: "declined",
    questionId: "payment",
    who: "Sara Conti",
    when: "2026-10-31T14:06:00Z",
    reason: "Not our call",
  },
  {
    cursor: at(3),
    type: "postponed",
    questionId: "erp-export",
    who: "Sara Conti",
    when: "2026-10-31T14:06:30Z",
  },
  {
    cursor: at(4),
    type: "chat",
    questionId: "rollout",
    change: true,
    who: "Sara Conti",
    when: "2026-10-31T14:07:00Z",
    text: "Why now?",
  },
  {
    cursor: at(5),
    type: "closed",
    by: "user",
    unanswered: ["erp-export", "rollout"],
    who: "Sara Conti",
    when: "2026-10-31T14:07:30Z",
  },
  { cursor: at(6), type: "closed", reason: "agent-finished" },
];

describe("collecting the lifecycle's states and events", () => {
  test("every event type and the new ask states pass through, unchecked", async () => {
    const events = ofEachType;
    const gone: OutputEvent = { cursor: at(1), type: "discarded", reason: "board-closed" };
    const core = fakeCore({
      read: (askId) =>
        askId === A
          ? {
              kind: "events",
              askId,
              state: "closed",
              cursor: at(6),
              events,
              groups: events.map((_, index) => index),
            }
          : {
              kind: "events",
              askId,
              state: "discarded",
              cursor: at(1),
              events: [gone],
              groups: [0],
            },
    });
    const json = jsonOf(
      await collect(core, {
        asks: [
          { askId: A, after: at(0) },
          { askId: "gone-ask", after: at(0) },
        ],
      }),
    );
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      asks: [
        { askId: A, state: "closed", cursor: at(6), events, unchecked: true },
        { askId: "gone-ask", state: "discarded", cursor: at(1), events: [gone], unchecked: true },
      ],
    });
    expect(validateAgainst(SCHEMA_IDS.collectResult, json).ok).toBe(true);
  });

  test("E3: an ask the user or the agent closed names who in its entry's closed: { by }", async () => {
    for (const by of ["user", "agent"] as const) {
      const core = fakeCore({
        read: (askId) => ({
          kind: "events",
          askId,
          state: "closed",
          cursor: at(1),
          events: [],
          groups: [],
          closedBy: by,
        }),
      });
      const json = jsonOf(await collect(core, { asks: [{ askId: A, after: at(1) }] }));
      expect(json).toMatchObject({ asks: [{ askId: A, state: "closed", closed: { by } }] });
      expect(validateAgainst(SCHEMA_IDS.collectResult, json).ok).toBe(true);
    }
  });
});

describe("paging keeps one command's events together", () => {
  test("a command at a page's edge goes whole to the next page", async () => {
    // One answer alone, then a command of three; the page has room for the first and two more.
    const events = [
      answer(1, "region", 9_000),
      answer(2, "payment", 9_000),
      answer(3, "erp-export", 9_000),
      answer(4, "rollout", 9_000),
    ];
    const { read } = logOf(events, [1, 2, 2, 2]);
    const core = fakeCore({ read });
    const first = jsonOf(await collect(core, { asks: [{ askId: A, after: at(0) }] })) as {
      more?: true;
      asks: { cursor: string; events: OutputEvent[] }[];
    };
    expect(first.more).toBe(true);
    expect(first.asks[0]?.events.map((event) => event.cursor)).toEqual([at(1)]);
    expect(first.asks[0]?.cursor).toBe(at(1));
    const rest = jsonOf(await collect(core, { asks: [{ askId: A, after: at(1) }] })) as {
      more?: true;
      asks: { events: OutputEvent[] }[];
    };
    expect(rest.more).toBeUndefined();
    expect(rest.asks[0]?.events.map((event) => event.cursor)).toEqual([at(2), at(3), at(4)]);
  });

  test("a command larger than a page fills a page by itself", async () => {
    const events = [
      answer(1, "region", 100),
      answer(2, "payment", 10_500),
      answer(3, "erp-export", 10_500),
      answer(4, "rollout", 10_500),
      answer(5, "analytics", 100),
    ];
    const { read } = logOf(events, [1, 2, 2, 2, 3]);
    const core = fakeCore({ read });
    const pages: { more?: true; asks: { cursor: string; events: OutputEvent[] }[] }[] = [];
    let after = at(0);
    for (let tries = 0; tries < 5; tries += 1) {
      const page = jsonOf(
        await collect(core, { asks: [{ askId: A, after }] }),
      ) as (typeof pages)[0];
      pages.push(page);
      after = page.asks[0]?.cursor ?? after;
      if (!page.more) break;
    }
    expect(pages.map((page) => page.asks[0]?.events.map((event) => event.cursor))).toEqual([
      [at(1)],
      [at(2), at(3), at(4)],
      [at(5)],
    ]);
  });

  test("without command groups, each event is its own unit", async () => {
    const events = [answer(1, "region", 15_000), answer(2, "payment", 15_000)];
    const core = fakeCore({
      read: (askId) => ({
        kind: "events",
        askId,
        state: "answered",
        cursor: at(2),
        events,
        groups: [],
      }),
    });
    const page = jsonOf(await collect(core, { asks: [{ askId: A, after: at(0) }] })) as {
      more?: true;
      asks: { events: OutputEvent[] }[];
    };
    expect(page.more).toBe(true);
    expect(page.asks[0]?.events).toHaveLength(1);
    expect(textOf(await collect(core, { asks: [{ askId: A, after: at(0) }] })).length).toBeLessThan(
      RESULT_MAX_CHARS,
    );
  });
});

// A core with an ask of plain questions q1 to q3, whose log, states and subscription the test
// drives, as ask-core would.
const lifecycleCore = (options: { questionStates?: Record<string, QuestionState> } = {}) => {
  const { log, read } = logOf([], [], "waiting");
  const questionStates: Record<string, QuestionState> = { ...options.questionStates };
  let askState: AskState = "waiting";
  let ids = ["q1", "q2", "q3"];
  const board = (askId: string): BoardView | undefined => {
    if (askId !== A) return undefined;
    if (askState === "discarded") return { askId, state: "discarded" };
    return {
      askId,
      state: askState,
      document: {
        askId,
        title: "Plan",
        agentName: "Agent",
        questions: ids.map((id) => ({ id, wording: 1, title: id, plain: { text: id } })),
        pages: [],
      },
      status: {
        state: askState,
        questions: ids.map((id) => ({ id, status: questionStates[id] ?? "open" })),
        thread: [],
        activity: "",
        preferences: DEFAULT_PREFERENCES,
        agent: "working",
        startedAt: "2026-10-31T14:00:00Z",
      },
    };
  };
  const question = (askId: string, questionId: string): QuestionValue => {
    if (askId !== A) return { kind: "discarded", askId };
    if (ids.includes(questionId)) {
      const held = {
        id: questionId,
        wording: 1,
        title: questionId,
        plain: { text: questionId },
        status: questionStates[questionId] ?? "open",
      };
      return { kind: "question", askId, state: askState, question: held };
    }
    return questionId === "gone"
      ? { kind: "deleted", askId, questionId }
      : { kind: "missing", askId, questionId };
  };
  const core = fakeCore({
    read: (askId, after) => {
      const outcome = read(askId, after);
      return outcome.kind === "events" ? { ...outcome, state: askState } : outcome;
    },
    board,
    question,
  });
  const append = (events: OutputEvent[], state: AskState = "partly-answered") => {
    const group = (log.groups.at(-1) ?? 0) + 1;
    log.events.push(...events);
    log.groups.push(...events.map(() => group));
    askState = state;
    for (const event of events) {
      if (event.type === "postponed") questionStates[event.questionId] = "postponed";
      if (event.type === "answer") questionStates[event.questionId] = "answered";
    }
    core.emit({ type: "appended", askId: A, events });
  };
  return {
    core,
    append,
    close: () => {
      askState = "closed";
      core.emit({ type: "closed", askId: A, reason: "agent" });
    },
    discard: () => {
      const event: OutputEvent = {
        cursor: at(log.events.length + 1),
        type: "discarded",
        reason: "board-closed",
      };
      log.events.push(event);
      log.groups.push((log.groups.at(-1) ?? 0) + 1);
      askState = "discarded";
      core.emit({ type: "appended", askId: A, events: [event] });
      core.emit({ type: "discarded", askId: A, reason: "board-closed" });
    },
    deleteQ3: () => {
      ids = ids.filter((id) => id !== "q3");
      core.emit({ type: "document", askId: A });
      core.emit({ type: "state", askId: A });
    },
    // The agent records an answer to q2 given in the terminal: no event, only the state.
    recordQ2: () => {
      questionStates.q2 = "answered";
      askState = "partly-answered";
      core.emit({ type: "state", askId: A });
    },
    // The agent rewords q2: a new wording, the same status, with no event.
    rewordQ2: () => {
      core.emit({ type: "document", askId: A });
      core.emit({ type: "state", askId: A });
    },
  };
};

const waiting = async (
  live: ReturnType<typeof lifecycleCore>,
  questionId = "q2",
  after = at(0),
) => {
  const clock = manualTimers();
  const { client, close } = await connect(depsWith(live.core, clock.timers).deps);
  const result = client.callTool({
    name: "collect",
    arguments: { asks: [{ askId: A, after }], wait: { askId: A, questionId } },
  });
  await Bun.sleep(5);
  return { result, close, clock };
};

type Waited = { outcome?: string; asks: { state: string; events: OutputEvent[] }[] };

describe("waiting for a question", () => {
  test("a deleted question is an error saying it was deleted", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live, "gone");
    const done = await result;
    expect(done.isError).toBe(true);
    expect(textOf(done)).toContain('"gone"');
    expect(textOf(done)).toContain("deleted");
    expect(live.core.calls).not.toContain("subscribe");
    await close();
  });

  test("a question the ask never held is an error naming it", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live, "q9");
    const done = await result;
    expect(done.isError).toBe(true);
    expect(textOf(done)).toContain(`the ask "${A}" has no question "q9"`);
    await close();
  });

  test("returns at once with outcome postponed on a postponed question", async () => {
    const live = lifecycleCore({ questionStates: { q2: "postponed" } });
    const { result, close } = await waiting(live);
    const json = jsonOf(await result) as Waited;
    expect(json.outcome).toBe("postponed");
    expect(json.asks[0]?.events).toEqual([]);
    expect(live.core.calls).not.toContain("subscribe");
    expect(validateAgainst(SCHEMA_IDS.collectResult, json).ok).toBe(true);
    await close();
  });

  test("returns at once with outcome closed on a closed ask", async () => {
    const live = lifecycleCore();
    live.close();
    const { result, close } = await waiting(live);
    const json = jsonOf(await result) as Waited;
    expect(json).toMatchObject({ outcome: "closed", asks: [{ state: "closed", events: [] }] });
    expect(live.core.calls).not.toContain("subscribe");
    await close();
  });

  test("a chat message about the question ends the wait", async () => {
    const live = lifecycleCore();
    const { result, close, clock } = await waiting(live);
    const chat: OutputEvent = {
      cursor: at(1),
      type: "chat",
      questionId: "q2",
      who: "Sara Conti",
      when: "2026-10-31T14:07:00Z",
      text: "Why?",
    };
    live.append([chat], "waiting");
    const json = jsonOf(await result) as Waited;
    expect(json.outcome).toBeUndefined();
    expect(json.asks[0]?.events).toEqual([chat]);
    expect(clock.pending()).toBe(0);
    expect(live.core.listeners.size).toBe(0);
    await close();
  });

  test("any event of the question in a command ends it, not only the command's first", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live);
    live.append([answer(1, "q1"), answer(2, "q2")], "answered");
    const json = jsonOf(await result) as Waited;
    expect(json.asks[0]?.events.map((event) => event.cursor)).toEqual([at(1), at(2)]);
    await close();
  });

  test("another question's answer that changes the ask's state ends it", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live);
    live.append([answer(1, "q1")], "partly-answered");
    const json = jsonOf(await result) as Waited;
    expect(json.outcome).toBeUndefined();
    expect(json.asks[0]?.state).toBe("partly-answered");
    expect(json.asks[0]?.events.map((event) => event.cursor)).toEqual([at(1)]);
    expect(live.core.listeners.size).toBe(0);
    await close();
  });

  test("another question's answer that leaves the ask's state does not end it; the discard does", async () => {
    const live = lifecycleCore();
    live.append([answer(1, "q1")], "partly-answered");
    const { result, close } = await waiting(live, "q2", at(1));
    live.append([answer(2, "q3")], "partly-answered");
    await Bun.sleep(5);
    expect(live.core.listeners.size).toBe(1);
    live.discard();
    const json = jsonOf(await result) as Waited;
    expect(json.outcome).toBeUndefined();
    expect(json.asks[0]?.state).toBe("discarded");
    expect(json.asks[0]?.events.map((event) => event.type)).toEqual(["answer", "discarded"]);
    await close();
  });

  test("the user postponing the question ends it with outcome postponed", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live);
    live.append([
      {
        cursor: at(1),
        type: "postponed",
        questionId: "q2",
        who: "S",
        when: "2026-10-31T14:08:00Z",
      },
    ]);
    const json = jsonOf(await result) as Waited;
    expect(json.outcome).toBe("postponed");
    expect(json.asks[0]?.events.map((event) => event.type)).toEqual(["postponed"]);
    await close();
  });

  test("the agent closing the ask ends it with outcome closed", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live);
    live.close();
    const json = jsonOf(await result) as Waited;
    expect(json).toMatchObject({ outcome: "closed", asks: [{ state: "closed", events: [] }] });
    await close();
  });

  test("the waited question deleted by the agent ends it", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live, "q3");
    live.deleteQ3();
    const json = jsonOf(await result) as Waited;
    expect(json.outcome).toBeUndefined();
    expect(json.asks[0]?.events).toEqual([]);
    await close();
  });

  test("the agent recording an answer to the waited question, which is no event, ends it", async () => {
    const live = lifecycleCore();
    const { result, close } = await waiting(live);
    live.recordQ2();
    const json = jsonOf(await result) as Waited;
    expect(json.outcome).toBeUndefined();
    expect(json.asks[0]).toMatchObject({ state: "partly-answered", events: [] });
    await close();
  });

  test("the agent rewording the waited question, which leaves its status, does not end it", async () => {
    const live = lifecycleCore();
    const { result, close, clock } = await waiting(live);
    live.rewordQ2();
    await Bun.sleep(5);
    expect(live.core.listeners.size).toBe(1);
    await clock.advance(COLLECT_MAX_WAIT_MS);
    expect(jsonOf(await result)).toMatchObject({ outcome: "open", asks: [{ events: [] }] });
    await close();
  });

  test("a result names its versions", async () => {
    const live = lifecycleCore({ questionStates: { q2: "postponed" } });
    const { result, close } = await waiting(live);
    expect(jsonOf(await result)).toMatchObject({ versions: RESULT_VERSIONS, epoch: EPOCH });
    await close();
  });
});
