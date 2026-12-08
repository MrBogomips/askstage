import { describe, expect, test } from "bun:test";
import Ajv2020 from "ajv/dist/2020";
import {
  OUTPUT_FORMAT_VERSION,
  RESULT_VERSIONS,
  SCHEMA_IDS,
  SERVER_INSTRUCTIONS,
  TOOL_DEFINITIONS,
  TOOL_ENVELOPES_VERSION,
} from "../src/index.ts";
import { validateAgainst } from "../src/validate.ts";

// The tool envelopes (owner `mcp-tools`): the requests as the tool definitions describe them, and
// the results, which name both their versions.

const versions = { result: "1.0", output: "1.0" };
const head = { versions, epoch: "k3x9", askId: "order-db-choice-x7k2" };
const askResult = {
  ...head,
  state: "waiting",
  cursor: "k3x9.0",
  board: "http://127.0.0.1:47213/b/order-db-choice-x7k2?t=pV3xK9qLmT2wR7nB4cYh8A",
  warnings: [{ code: "no-hooks", message: "Collect this ask before you finish." }],
};
const unavailable = {
  ...head,
  outcome: "unavailable",
  reason: "remote-host",
  message: "No board can be shown on a remote host: ask through AskUserQuestion.",
};
const when = "2026-10-29T09:41:27Z";
const answerEvent = {
  cursor: "k3x9.1",
  type: "answer",
  questionId: "database",
  value: { choice: ["PostgreSQL"] },
  summary: "PostgreSQL",
  source: "page",
  page: { file: "database.html", rev: 2 },
  who: "Paola Greco",
  when,
};
const collectResult = {
  versions,
  epoch: "k3x9",
  asks: [
    {
      askId: "order-db-choice-x7k2",
      state: "answered",
      cursor: "k3x9.1",
      events: [answerEvent],
      unchecked: true,
    },
    {
      askId: "order-db-choice-a1b2",
      state: "discarded",
      cursor: "q8w2.3",
      events: [],
      unchecked: true,
    },
  ],
  more: true,
  outcome: "open",
};
const plainQuestion = { text: "Which cache?", options: [{ id: "redis", label: "Redis" }] };
const pathsOf = (id: string, value: unknown) => {
  const checked = validateAgainst(id, value);
  return checked.ok ? [] : checked.problems.map((problem) => problem.path);
};

describe("the tool definitions", () => {
  test("are ask, update, collect, fetch and snapshot, in that order", () => {
    expect(TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual([
      "ask",
      "update",
      "collect",
      "fetch",
      "snapshot",
    ]);
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.description.trim()).not.toBe("");
      expect(tool.inputSchema.type).toBe("object");
    }
  });

  test("only collect, fetch and snapshot leave the ask unchanged by their own annotation", () => {
    const hints = Object.fromEntries(TOOL_DEFINITIONS.map((tool) => [tool.name, tool.annotations]));
    expect(hints.collect).toMatchObject({ readOnlyHint: true });
    expect(hints.fetch).toMatchObject({ readOnlyHint: true });
    expect(hints.ask).toMatchObject({ idempotentHint: true });
    expect(hints.snapshot).toMatchObject({ destructiveHint: false });
    for (const tool of TOOL_DEFINITIONS) expect(tool.annotations.openWorldHint).toBe(false);
  });

  test("each input schema is self-contained, so a client compiles it without the contract", () => {
    const ajv = new Ajv2020({ strict: false });
    for (const tool of TOOL_DEFINITIONS) {
      expect(JSON.stringify(tool.inputSchema)).not.toContain("$ref");
      expect(() => ajv.compile(tool.inputSchema)).not.toThrow();
    }
  });

  test("each input schema accepts what its request schema accepts", () => {
    const ajv = new Ajv2020({ strict: false });
    const input = (name: string) => {
      const tool = TOOL_DEFINITIONS.find((each) => each.name === name);
      if (tool === undefined) throw new Error(`no tool ${name}`);
      return ajv.compile(tool.inputSchema);
    };
    const requests: [string, unknown][] = [
      [
        "ask",
        {
          askId: "a",
          title: "T",
          questions: [
            { id: "i", title: "I", plain: plainQuestion },
            { id: "j", title: "J" },
          ],
          pages: [{ file: "j.html", questions: ["j"] }],
        },
      ],
      [
        "update",
        { askId: "a", actions: [{ action: "add", question: { id: "i", title: "I" }, after: "j" }] },
      ],
      ["update", { askId: "a", actions: [{ action: "page", file: "j.html", questions: ["j"] }] }],
      [
        "update",
        { askId: "a", actions: [{ action: "answer", questionId: "i", value: 1, summary: "One" }] },
      ],
      [
        "update",
        { askId: "a", actions: [{ action: "reply", questionId: "i", to: "k3x9.2", text: "t" }] },
      ],
      ["update", { askId: "a", actions: [{ action: "close", reason: "Done." }] }],
      [
        "collect",
        { asks: [{ askId: "a", after: "k3x9.0" }], wait: { askId: "a", questionId: "i" } },
      ],
      ["fetch", { askId: "a", questionId: "i" }],
      ["snapshot", { askId: "a" }],
    ];
    for (const [name, request] of requests) {
      expect({ name, ok: input(name)(request) }).toEqual({ name, ok: true });
    }
    for (const [name, request] of [
      ["ask", { askId: "a b", questions: [{ id: "i", title: "I" }] }],
      ["ask", { askId: "a", questions: [] }],
      ["ask", { askId: "a", items: [{ id: "i" }] }],
      ["ask", { askId: "a", questions: [{ title: "no id" }] }],
      ["ask", { askId: "a", questions: [{ id: "i", title: "I" }], pages: [{ file: "a.html" }] }],
      ["collect", { asks: [] }],
      ["collect", { asks: [{ askId: "a", after: "k3x9.0" }], wait: { askId: "a", itemId: "i" } }],
      ["fetch", { askId: "a" }],
      ["fetch", { askId: "a", itemId: "i" }],
      ["snapshot", { askId: "a", folder: "x" }],
    ] as const) {
      expect({ name, ok: input(name)(request) }).toEqual({ name, ok: false });
    }
  });

  test("the request envelopes name no version", () => {
    const ask = {
      askId: "order-db-choice-x7k2",
      questions: [{ id: "database", title: "Database" }],
    };
    expect(validateAgainst(SCHEMA_IDS.ask, ask).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.ask, { ...ask, versions })).toEqual(["/versions"]);
    const collect = { asks: [{ askId: "order-db-choice-x7k2", after: "k3x9.0" }] };
    expect(validateAgainst(SCHEMA_IDS.collectRequest, collect).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.collectRequest, { ...collect, versions })).toEqual(["/versions"]);
    const update = {
      askId: "order-db-choice-x7k2",
      actions: [{ action: "close", reason: "Done." }],
    };
    expect(validateAgainst(SCHEMA_IDS.update, update).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.update, { ...update, versions })).toEqual(["/versions"]);
    const fetch = { askId: "order-db-choice-x7k2", questionId: "database" };
    expect(validateAgainst(SCHEMA_IDS.fetchRequest, fetch).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.fetchRequest, { ...fetch, versions })).toEqual(["/versions"]);
    const snapshot = { askId: "order-db-choice-x7k2" };
    expect(validateAgainst(SCHEMA_IDS.snapshotRequest, snapshot).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.snapshotRequest, { ...snapshot, versions })).toEqual(["/versions"]);
  });
});

describe("the collect request", () => {
  const request = {
    asks: [{ askId: "a", after: "k3x9.0" }],
    wait: { askId: "a", questionId: "database" },
  };

  test("may wait for a question of an ask", () => {
    expect(validateAgainst(SCHEMA_IDS.collectRequest, request).ok).toBe(true);
    const { wait: _, ...plain } = request;
    expect(validateAgainst(SCHEMA_IDS.collectRequest, plain).ok).toBe(true);
  });

  test.each([
    ["a wait without its question", { ...request, wait: { askId: "a" } }, "/wait/questionId"],
    [
      "a wait for an item, which no longer exists",
      { ...request, wait: { askId: "a", itemId: "database" } },
      ["/wait/questionId", "/wait/itemId"],
    ],
    ["a wait without its ask", { ...request, wait: { questionId: "q" } }, "/wait/askId"],
    [
      "a malformed question ID in the wait",
      { ...request, wait: { askId: "a", questionId: "a b" } },
      "/wait/questionId",
    ],
    ["no asks", { ...request, asks: [] }, "/asks"],
    ["an ask without its cursor", { ...request, asks: [{ askId: "a" }] }, "/asks/0/after"],
    [
      "a cursor of 65 characters",
      { ...request, asks: [{ askId: "a", after: "c".repeat(65) }] },
      "/asks/0/after",
    ],
    ["an unknown field", { ...request, timeout: 5 }, "/timeout"],
  ])("a collect request with %s is refused, naming the field", (_case, bad, path) => {
    expect(pathsOf(SCHEMA_IDS.collectRequest, bad)).toEqual(([] as string[]).concat(path));
  });

  test("a cursor of 64 characters validates", () => {
    const bad = { asks: [{ askId: "a", after: "c".repeat(64) }] };
    expect(validateAgainst(SCHEMA_IDS.collectRequest, bad).ok).toBe(true);
  });

  test("the fetch request names the ask and the question, and nothing else", () => {
    const fetch = { askId: "a", questionId: "database" };
    expect(validateAgainst(SCHEMA_IDS.fetchRequest, fetch).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.fetchRequest, { askId: "a" })).toEqual(["/questionId"]);
    expect(pathsOf(SCHEMA_IDS.fetchRequest, { questionId: "q" })).toEqual(["/askId"]);
    expect(pathsOf(SCHEMA_IDS.fetchRequest, { ...fetch, itemId: "database" })).toEqual(["/itemId"]);
    expect(pathsOf(SCHEMA_IDS.fetchRequest, { ...fetch, questionId: "a b" })).toEqual([
      "/questionId",
    ]);
  });
});

describe("the ask result", () => {
  test("validates with its no-hooks warning", () => {
    expect(validateAgainst(SCHEMA_IDS.askResult, askResult).ok).toBe(true);
  });

  test("names both versions", () => {
    expect(RESULT_VERSIONS).toEqual({
      result: TOOL_ENVELOPES_VERSION,
      output: OUTPUT_FORMAT_VERSION,
    });
    const { versions: _, ...bare } = askResult;
    expect(pathsOf(SCHEMA_IDS.askResult, bare)).toEqual(["/versions"]);
    const half = { ...askResult, versions: { result: "1.0" } };
    expect(pathsOf(SCHEMA_IDS.askResult, half)).toEqual(["/versions/output"]);
    const major = { ...askResult, versions: { result: "2.0", output: "1.0" } };
    expect(pathsOf(SCHEMA_IDS.askResult, major)).toEqual(["/versions/result"]);
    const later = { ...askResult, versions: { result: "1.7", output: "1.3" } };
    expect(validateAgainst(SCHEMA_IDS.askResult, later).ok).toBe(true);
  });

  test("its board is a link on loopback, or on the LAN host when LAN access is on, with the ask's token", () => {
    const path = "/b/order-db-choice-x7k2?t=pV3xK9qLmT2wR7nB4cYh8A";
    for (const host of ["askstage.lan", "192.168.1.20", "[fd00::1]", "my-box"]) {
      const board = `http://${host}:47213${path}`;
      expect({ board, paths: pathsOf(SCHEMA_IDS.askResult, { ...askResult, board }) }).toEqual({
        board,
        paths: [],
      });
    }
    for (const board of [
      `https://askstage.lan:47213${path}`,
      `http://askstage.lan${path}`,
      `http://user@askstage.lan:47213${path}`,
      `http://askstage.lan:47213@evil.test:1${path}`,
      `http://ask stage.lan:47213${path}`,
      `http://[fd00::1:47213${path}`,
      `http://:47213${path}`,
    ]) {
      expect({ board, paths: pathsOf(SCHEMA_IDS.askResult, { ...askResult, board }) }).toEqual({
        board,
        paths: ["/board"],
      });
    }
  });

  test("its board is a link with the ask's token, on a host and port", () => {
    const remote = { ...askResult, board: "http://example.com/b/order-db-choice-x7k2?t=x" };
    expect(pathsOf(SCHEMA_IDS.askResult, remote)).toEqual(["/board"]);
    const short = { ...askResult, board: "http://127.0.0.1:47213/b/order-db-choice-x7k2?t=short" };
    expect(pathsOf(SCHEMA_IDS.askResult, short)).toEqual(["/board"]);
  });

  test("a warning is no-hooks, with a message", () => {
    const other = { ...askResult, warnings: [{ code: "slow", message: "x" }] };
    expect(pathsOf(SCHEMA_IDS.askResult, other)).toContain("/warnings/0/code");
    expect(pathsOf(SCHEMA_IDS.askResult, { ...askResult, warnings: [] })).toEqual(["/warnings"]);
  });

  test("the unavailable outcome validates, and carries no board", () => {
    expect(validateAgainst(SCHEMA_IDS.askUnavailable, unavailable).ok).toBe(true);
    const withBoard = { ...unavailable, board: askResult.board };
    expect(pathsOf(SCHEMA_IDS.askUnavailable, withBoard)).toEqual(["/board"]);
  });

  test.each(["remote-host", "container", "ci", "no-browser"])(
    "the unavailable reason %s validates",
    (reason) => {
      expect(validateAgainst(SCHEMA_IDS.askUnavailable, { ...unavailable, reason }).ok).toBe(true);
    },
  );

  test("another unavailable reason is refused", () => {
    const refused = { ...unavailable, reason: "sleepy" };
    expect(pathsOf(SCHEMA_IDS.askUnavailable, refused)).toEqual(["/reason"]);
  });
});

describe("the collect result", () => {
  const [entry] = collectResult.asks;
  const withEvents = (events: unknown[]) => ({
    ...collectResult,
    asks: [{ ...entry, events }],
  });

  test("validates with unchecked entries, more and the outcome open", () => {
    expect(validateAgainst(SCHEMA_IDS.collectResult, collectResult).ok).toBe(true);
  });

  test.each(["open", "postponed", "closed"])("the outcome %s validates", (outcome) => {
    expect(validateAgainst(SCHEMA_IDS.collectResult, { ...collectResult, outcome }).ok).toBe(true);
  });

  test("an entry may carry each kind of event", () => {
    const events = [
      answerEvent,
      { cursor: "k3x9.2", type: "declined", questionId: "a", who: "P", when, reason: "No." },
      { cursor: "k3x9.3", type: "postponed", questionId: "a", who: "P", when },
      {
        cursor: "k3x9.4",
        type: "chat",
        text: "Why?",
        questionId: "a",
        change: true,
        who: "P",
        when,
      },
      { cursor: "k3x9.5", type: "closed", by: "user", unanswered: ["a"], who: "P", when },
      { cursor: "k3x9.6", type: "closed", reason: "agent-finished" },
      { cursor: "k3x9.7", type: "discarded", reason: "session-exit" },
    ];
    expect(validateAgainst(SCHEMA_IDS.collectResult, withEvents(events)).ok).toBe(true);
  });

  test("an entry may name who closed the ask, the user or the agent", () => {
    for (const by of ["user", "agent"]) {
      const value = { ...collectResult, asks: [{ ...entry, state: "closed", closed: { by } }] };
      expect(validateAgainst(SCHEMA_IDS.collectResult, value).ok).toBe(true);
    }
    const bad = (closed: unknown) => ({ ...collectResult, asks: [{ ...entry, closed }] });
    expect(pathsOf(SCHEMA_IDS.collectResult, bad({ by: "askstage" }))).toEqual([
      "/asks/0/closed/by",
    ]);
    expect(pathsOf(SCHEMA_IDS.collectResult, bad({}))).toEqual(["/asks/0/closed/by"]);
    expect(pathsOf(SCHEMA_IDS.collectResult, bad({ by: "user", reason: "x" }))).toEqual([
      "/asks/0/closed/reason",
    ]);
  });

  test.each([
    [
      "an event of a type the output format does not define",
      { cursor: "k3x9.2", type: "telemetry" },
    ],
    [
      "a follow-up event, which chat events replaced",
      { cursor: "k3x9.2", type: "follow-up", questionId: "a", who: "P", when, text: "Why?" },
    ],
    [
      "a postponed event without its question",
      { cursor: "k3x9.2", type: "postponed", who: "P", when },
    ],
    [
      "a postponed event that names an item",
      { cursor: "k3x9.2", type: "postponed", itemId: "a", who: "P", when },
    ],
    ["an answer with an unknown field", { ...answerEvent, gate: true }],
    ["an answer that still names an item and a revision", { ...answerEvent, itemId: "a", rev: 1 }],
    ["an answer without its value", { ...answerEvent, value: undefined }],
    ["an answer without its summary", { ...answerEvent, summary: undefined }],
    [
      "an answer from the terminal source: only the agent records those",
      { ...answerEvent, source: "terminal" },
    ],
    ["a chat event without its text", { cursor: "k3x9.2", type: "chat", who: "P", when }],
    [
      "a closed event with a reason it does not define",
      { cursor: "k3x9.2", type: "closed", reason: "agent" },
    ],
    [
      "a closed event by the user without its unanswered questions",
      { cursor: "k3x9.2", type: "closed", by: "user", who: "P", when },
    ],
  ])("%s is refused", (_, event) => {
    const value = JSON.parse(JSON.stringify(withEvents([event])));
    expect(pathsOf(SCHEMA_IDS.collectResult, value)).not.toEqual([]);
  });

  test("an answer's problems name the field", () => {
    const paths = (change: object) =>
      pathsOf(SCHEMA_IDS.collectResult, withEvents([{ ...answerEvent, ...change }]));
    expect(paths({ source: "voice" })).toContain("/asks/0/events/0/source");
    expect(paths({ summary: "" })).toContain("/asks/0/events/0/summary");
    expect(paths({ summary: "s".repeat(201) })).toContain("/asks/0/events/0/summary");
    expect(paths({ summary: "s".repeat(200) })).toEqual([]);
    expect(paths({ page: { file: "a.html" } })).toContain("/asks/0/events/0/page/rev");
    expect(paths({ page: { file: "a.html", rev: 0 } })).toContain("/asks/0/events/0/page/rev");
    expect(paths({ questionId: "a b" })).toContain("/asks/0/events/0/questionId");
    expect(paths({ when: "2026-13-29T09:41:27Z" })).toContain("/asks/0/events/0/when");
    expect(paths({ cursor: "4" })).toContain("/asks/0/events/0/cursor");
  });

  test("an answer of a plain form names no page, and any JSON value is a value", () => {
    const { page: _, ...noPage } = answerEvent;
    for (const value of [null, false, 0, "Yes", ["a"], { choice: ["a"] }]) {
      const event = { ...noPage, source: "plain", value };
      expect(validateAgainst(SCHEMA_IDS.collectResult, withEvents([event])).ok).toBe(true);
    }
  });

  test("more and unchecked are only ever true", () => {
    expect(pathsOf(SCHEMA_IDS.collectResult, { ...collectResult, more: false })).toEqual(["/more"]);
    const value = { ...collectResult, asks: [{ ...entry, unchecked: false }] };
    expect(pathsOf(SCHEMA_IDS.collectResult, value)).toEqual(["/asks/0/unchecked"]);
  });

  test("holds at least one ask entry, and an outcome only of the three", () => {
    expect(pathsOf(SCHEMA_IDS.collectResult, { ...collectResult, asks: [] })).toEqual(["/asks"]);
    expect(pathsOf(SCHEMA_IDS.collectResult, { ...collectResult, outcome: "late" })).toEqual([
      "/outcome",
    ]);
  });
});

describe("the fetch result", () => {
  const question = {
    id: "database",
    wording: 3,
    title: "Database",
    topic: "Storage",
    status: "answered",
    answer: {
      value: { choice: ["PostgreSQL"] },
      summary: "PostgreSQL",
      source: "page",
      page: { file: "database.html", rev: 2 },
      when,
    },
    page: { file: "database.html", rev: 2, questions: ["database", "cache"] },
  };
  const fetched = { ...head, state: "answered", question, unchecked: true };
  const withQuestion = (change: object) => ({ ...fetched, question: { ...question, ...change } });

  test("holds the question, its wording, status, answer and page", () => {
    expect(validateAgainst(SCHEMA_IDS.fetchResult, fetched).ok).toBe(true);
  });

  test("a question with a plain form, still open, validates without answer or page", () => {
    const waiting = {
      ...head,
      state: "waiting",
      question: { id: "cache", wording: 1, title: "Cache", plain: plainQuestion, status: "open" },
    };
    expect(validateAgainst(SCHEMA_IDS.fetchResult, waiting).ok).toBe(true);
  });

  test.each(["open", "answered", "declined", "postponed"])("the status %s validates", (status) => {
    expect(validateAgainst(SCHEMA_IDS.fetchResult, withQuestion({ status })).ok).toBe(true);
  });

  test.each(["page", "plain", "terminal"])("an answer from the source %s validates", (source) => {
    const answer = { ...question.answer, source };
    expect(validateAgainst(SCHEMA_IDS.fetchResult, withQuestion({ answer })).ok).toBe(true);
  });

  test("a declined question carries an optional reason and time", () => {
    for (const declined of [{}, { reason: "Not now.", when }]) {
      const change = { status: "declined", answer: undefined, declined };
      expect(validateAgainst(SCHEMA_IDS.fetchResult, withQuestion(change)).ok).toBe(true);
    }
    const reasonOf = (reason: string) =>
      pathsOf(SCHEMA_IDS.fetchResult, withQuestion({ declined: { reason } }));
    expect(reasonOf("")).toEqual(["/question/declined/reason"]);
    expect(reasonOf("r".repeat(501))).toEqual(["/question/declined/reason"]);
    expect(reasonOf("r".repeat(500))).toEqual([]);
    expect(pathsOf(SCHEMA_IDS.fetchResult, withQuestion({ declined: { who: "P" } }))).toEqual([
      "/question/declined/who",
    ]);
  });

  test.each([
    ["no wording", { wording: undefined }, "/question/wording"],
    ["wording 0", { wording: 0 }, "/question/wording"],
    ["a fractional wording", { wording: 1.5 }, "/question/wording"],
    ["no title", { title: undefined }, "/question/title"],
    ["an empty title", { title: "" }, "/question/title"],
    ["a title of 201 characters", { title: "t".repeat(201) }, "/question/title"],
    ["a topic of 81 characters", { topic: "t".repeat(81) }, "/question/topic"],
    ["an empty topic", { topic: "" }, "/question/topic"],
    ["no status", { status: undefined }, "/question/status"],
    ["a status it does not define", { status: "seen" }, "/question/status"],
    ["a malformed question ID", { id: "a b" }, "/question/id"],
    ["a plain form without its text", { plain: {} }, "/question/plain/text"],
    ["an item's revision", { rev: 2 }, "/question/rev"],
    ["a draft: drafts never reach the agent", { draft: { number: 1 } }, "/question/draft"],
    [
      "an answer without its summary",
      { answer: { ...question.answer, summary: undefined } },
      "/question/answer/summary",
    ],
    [
      "an answer without its value",
      { answer: { ...question.answer, value: undefined } },
      "/question/answer/value",
    ],
    [
      "an answer from a source it does not define",
      { answer: { ...question.answer, source: "voice" } },
      "/question/answer/source",
    ],
    [
      "an answer summary of 201 characters",
      { answer: { ...question.answer, summary: "s".repeat(201) } },
      "/question/answer/summary",
    ],
    [
      "an answer time out of range",
      { answer: { ...question.answer, when: "2026-10-29T24:00:00Z" } },
      "/question/answer/when",
    ],
    [
      "an answer that names its author: the question's answer is the held one",
      { answer: { ...question.answer, who: "P" } },
      "/question/answer/who",
    ],
    [
      "a page without its questions",
      { page: { file: "a.html", rev: 1 } },
      "/question/page/questions",
    ],
    [
      "a page that lists no question",
      { page: { file: "a.html", rev: 1, questions: [] } },
      "/question/page/questions",
    ],
    [
      "page revision 0",
      { page: { file: "a.html", rev: 0, questions: ["a"] } },
      "/question/page/rev",
    ],
    [
      "a page file of 256 characters",
      { page: { file: "f".repeat(256), rev: 1, questions: ["a"] } },
      "/question/page/file",
    ],
  ])("a question with %s is refused, naming the field", (_case, change, path) => {
    expect(pathsOf(SCHEMA_IDS.fetchResult, withQuestion(change))).toEqual([path]);
  });

  test("an answer's page names its file and revision, as on the answer event", () => {
    const answer = { ...question.answer, page: { file: "a.html" } };
    expect(pathsOf(SCHEMA_IDS.fetchResult, withQuestion({ answer }))).toEqual([
      "/question/answer/page/rev",
    ]);
  });

  test("a result without its question or state, or with an item, is refused", () => {
    const { question: _q, ...noQuestion } = fetched;
    expect(pathsOf(SCHEMA_IDS.fetchResult, noQuestion)).toEqual(["/question"]);
    const { state: _s, ...noState } = fetched;
    expect(pathsOf(SCHEMA_IDS.fetchResult, noState)).toEqual(["/state"]);
    expect(pathsOf(SCHEMA_IDS.fetchResult, { ...fetched, item: {} })).toEqual(["/item"]);
    expect(pathsOf(SCHEMA_IDS.fetchResult, { ...fetched, unchecked: false })).toEqual([
      "/unchecked",
    ]);
  });

  test.each(["discarded", "deleted", "unknown-question"])("the outcome %s validates", (outcome) => {
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, { ...head, outcome }).ok).toBe(true);
    expect(
      validateAgainst(SCHEMA_IDS.fetchOutcome, { ...head, outcome, questionId: "database" }).ok,
    ).toBe(true);
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, { ...head, outcome, unchecked: true }).ok).toBe(
      true,
    );
  });

  test("another outcome, including the old unknown-item, is refused", () => {
    for (const outcome of ["closed", "unknown-item"]) {
      expect(pathsOf(SCHEMA_IDS.fetchOutcome, { ...head, outcome })).toEqual(["/outcome"]);
    }
  });

  test("an outcome names a question, not an item", () => {
    const outcome = { ...head, outcome: "deleted" };
    expect(pathsOf(SCHEMA_IDS.fetchOutcome, { ...outcome, itemId: "database" })).toEqual([
      "/itemId",
    ]);
    expect(pathsOf(SCHEMA_IDS.fetchOutcome, { ...outcome, questionId: "a b" })).toEqual([
      "/questionId",
    ]);
  });
});

describe("links in the tool results (Issue #82)", () => {
  const link = { name: "Delivery figures", file: "docs/delivery figures.xlsx" };
  const web = { name: "At-least-once", url: "https://example.com/a" };
  const fetchedWith = (links: unknown) => ({
    ...head,
    state: "waiting",
    question: {
      id: "cache",
      wording: 1,
      title: "Cache",
      plain: plainQuestion,
      status: "open",
      links,
    },
    unchecked: true,
  });

  test("the envelopes are at 1.2", () => {
    expect(TOOL_ENVELOPES_VERSION).toBe("1.2");
  });

  test("F6: fetch returns the question's links as declared: the name and the url or the file", () => {
    expect(validateAgainst(SCHEMA_IDS.fetchResult, fetchedWith([link, web])).ok).toBe(true);
    expect(validateAgainst(SCHEMA_IDS.fetchResult, fetchedWith([])).ok).toBe(true);
  });

  test("F6: a link of a fetch result carries nothing the agent did not declare: no key, no kind", () => {
    for (const extra of [{ key: 1 }, { kind: "web" }, { opened: true }]) {
      expect(pathsOf(SCHEMA_IDS.fetchResult, fetchedWith([{ ...link, ...extra }]))).toEqual([
        `/question/links/0/${Object.keys(extra)[0]}`,
      ]);
    }
    expect(pathsOf(SCHEMA_IDS.fetchResult, fetchedWith(Array(11).fill(link)))).toEqual([
      "/question/links",
    ]);
  });

  test("an applied action links names the question when it was a question's", () => {
    const result = {
      ...head,
      state: "waiting",
      applied: [{ action: "links" }, { action: "links", questionId: "cache" }],
      unchecked: true,
    };
    expect(validateAgainst(SCHEMA_IDS.updateResult, result).ok).toBe(true);
  });
});

describe("the update and snapshot results", () => {
  const applied = [
    { action: "add", questionId: "q4", wording: 1 },
    { action: "change", questionId: "q2", wording: 2 },
    { action: "delete", questionId: "q3" },
    { action: "page", file: "q2.html", rev: 3 },
    { action: "answer", questionId: "q1" },
    { action: "reply" },
    { action: "activity" },
    { action: "close" },
  ];
  const result = { ...head, state: "waiting", applied, unchecked: true };

  test("an update result lists the applied actions in order, of the eight kinds", () => {
    expect(validateAgainst(SCHEMA_IDS.updateResult, result).ok).toBe(true);
    expect(applied.map((each) => each.action)).toEqual([
      "add",
      "change",
      "delete",
      "page",
      "answer",
      "reply",
      "activity",
      "close",
    ]);
  });

  test.each(["add", "change", "delete", "page", "answer", "reply", "activity", "close"])(
    "an applied action %s validates on its own",
    (action) => {
      expect(
        validateAgainst(SCHEMA_IDS.updateResult, { ...result, applied: [{ action }] }).ok,
      ).toBe(true);
    },
  );

  test.each([
    ["no applied action", { applied: [] }, "/applied"],
    ["an action of an unknown kind", { applied: [{ action: "reopen" }] }, "/applied/0/action"],
    [
      "the old reply to a follow-up kind",
      { applied: [{ action: "follow-up" }] },
      "/applied/0/action",
    ],
    [
      "an applied entry without its action",
      { applied: [{ questionId: "q" }] },
      "/applied/0/action",
    ],
    [
      "a malformed question ID",
      { applied: [{ action: "add", questionId: "a b" }] },
      "/applied/0/questionId",
    ],
    ["wording 0", { applied: [{ action: "add", wording: 0 }] }, "/applied/0/wording"],
    ["revision 0", { applied: [{ action: "page", rev: 0 }] }, "/applied/0/rev"],
    ["an empty file", { applied: [{ action: "page", file: "" }] }, "/applied/0/file"],
    [
      "a file of 256 characters",
      { applied: [{ action: "page", file: "f".repeat(256) }] },
      "/applied/0/file",
    ],
    ["an item ID", { applied: [{ action: "add", itemId: "q" }] }, "/applied/0/itemId"],
    ["an unknown state", { state: "seen" }, "/state"],
    ["unchecked false", { unchecked: false }, "/unchecked"],
  ])("an update result with %s is refused, naming the field", (_case, change, path) => {
    expect(pathsOf(SCHEMA_IDS.updateResult, { ...result, ...change })).toEqual([path]);
  });

  test("an applied page file of 255 characters validates", () => {
    const long = { applied: [{ action: "page", file: "f".repeat(255), rev: 1 }] };
    expect(validateAgainst(SCHEMA_IDS.updateResult, { ...result, ...long }).ok).toBe(true);
  });

  test.each(["closed", "discarded"])("an update outcome %s validates", (outcome) => {
    expect(validateAgainst(SCHEMA_IDS.updateOutcome, { ...head, outcome }).ok).toBe(true);
  });

  test("an update outcome is closed or discarded, nothing else", () => {
    expect(pathsOf(SCHEMA_IDS.updateOutcome, { ...head, outcome: "waiting" })).toEqual([
      "/outcome",
    ]);
  });

  test("a snapshot result names the file by an absolute path", () => {
    const snapshot = { ...head, state: "answered", path: "/work/.askstage/snapshots/a.json" };
    expect(validateAgainst(SCHEMA_IDS.snapshotResult, snapshot).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.snapshotResult, { ...snapshot, path: "snapshots/a.json" })).toEqual([
      "/path",
    ]);
  });

  test("a snapshot of a discarded ask writes nothing", () => {
    expect(validateAgainst(SCHEMA_IDS.snapshotOutcome, { ...head, outcome: "discarded" }).ok).toBe(
      true,
    );
    expect(pathsOf(SCHEMA_IDS.snapshotOutcome, { ...head, outcome: "closed" })).toEqual([
      "/outcome",
    ]);
  });
});

describe("the server instructions", () => {
  test("name ask, update, collect and fetch, and not snapshot", () => {
    for (const tool of ["ask", "update", "collect", "fetch"]) {
      expect(SERVER_INSTRUCTIONS).toContain(`\`${tool}\``);
    }
    expect(SERVER_INSTRUCTIONS).not.toMatch(/\bsnapshot\b/);
  });

  test("tell the agent to collect before it finishes, and to reply to the user's chat messages at once", () => {
    expect(SERVER_INSTRUCTIONS).toContain("Collect answers with `collect` before you finish");
    expect(SERVER_INSTRUCTIONS).toContain("Reply to the user's chat messages at once");
  });

  test("hold no leading or trailing blank space, and no markup that is not a list or a code span", () => {
    expect(SERVER_INSTRUCTIONS).toBe(SERVER_INSTRUCTIONS.trim());
    expect(SERVER_INSTRUCTIONS).not.toContain("<");
  });
});
