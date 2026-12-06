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
const answerEvent = {
  cursor: "k3x9.1",
  type: "answer",
  itemId: "database",
  rev: 1,
  who: "Paola Greco",
  when: "2026-10-29T09:41:27Z",
  value: { choice: ["PostgreSQL"] },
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
      ["ask", { askId: "a", title: "T", items: [{ id: "i", kind: "choice" }] }],
      ["update", { askId: "a", actions: [{ action: "add", item: { id: "i" }, after: "j" }] }],
      [
        "update",
        { askId: "a", actions: [{ action: "reply", itemId: "i", followUp: "k3x9.2", text: "t" }] },
      ],
      ["update", { askId: "a", actions: [{ action: "close" }] }],
      ["collect", { asks: [{ askId: "a", after: "k3x9.0" }], wait: { askId: "a", itemId: "i" } }],
      ["fetch", { askId: "a", itemId: "i" }],
      ["snapshot", { askId: "a" }],
    ];
    for (const [name, request] of requests) {
      expect({ name, ok: input(name)(request) }).toEqual({ name, ok: true });
    }
    for (const [name, request] of [
      ["ask", { askId: "a b", items: [{ id: "i" }] }],
      ["ask", { askId: "a", items: [] }],
      ["ask", { askId: "a", items: [{ text: "no id" }] }],
      ["collect", { asks: [] }],
      ["fetch", { askId: "a" }],
      ["snapshot", { askId: "a", folder: "x" }],
    ] as const) {
      expect({ name, ok: input(name)(request) }).toEqual({ name, ok: false });
    }
  });

  test("the request envelopes name no version", () => {
    const ask = { askId: "order-db-choice-x7k2", items: [{ id: "database" }] };
    expect(validateAgainst(SCHEMA_IDS.ask, ask).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.ask, { ...ask, versions })).toEqual(["/versions"]);
    const collect = { asks: [{ askId: "order-db-choice-x7k2", after: "k3x9.0" }] };
    expect(validateAgainst(SCHEMA_IDS.collectRequest, collect).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.collectRequest, { ...collect, versions })).toEqual(["/versions"]);
    const update = { askId: "order-db-choice-x7k2", actions: [{ action: "close" }] };
    expect(validateAgainst(SCHEMA_IDS.update, update).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.update, { ...update, versions })).toEqual(["/versions"]);
    const fetch = { askId: "order-db-choice-x7k2", itemId: "database" };
    expect(validateAgainst(SCHEMA_IDS.fetchRequest, fetch).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.fetchRequest, { ...fetch, versions })).toEqual(["/versions"]);
    const snapshot = { askId: "order-db-choice-x7k2" };
    expect(validateAgainst(SCHEMA_IDS.snapshotRequest, snapshot).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.snapshotRequest, { ...snapshot, versions })).toEqual(["/versions"]);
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

  test("its board is a loopback link with the ask's token", () => {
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
  test("validates with unchecked entries, more and the outcome open", () => {
    expect(validateAgainst(SCHEMA_IDS.collectResult, collectResult).ok).toBe(true);
  });

  test.each(["open", "postponed", "closed"])("the outcome %s validates", (outcome) => {
    expect(validateAgainst(SCHEMA_IDS.collectResult, { ...collectResult, outcome }).ok).toBe(true);
  });

  test("an entry may carry each kind of event", () => {
    const events = [
      answerEvent,
      { cursor: "k3x9.2", type: "declined", itemId: "a", rev: 1, who: "P", when: answerEvent.when },
      {
        cursor: "k3x9.3",
        type: "postponed",
        itemId: "a",
        rev: 1,
        who: "P",
        when: answerEvent.when,
      },
      {
        cursor: "k3x9.4",
        type: "follow-up",
        itemId: "a",
        rev: 1,
        who: "P",
        when: answerEvent.when,
        text: "Why?",
      },
      { cursor: "k3x9.5", type: "closed", reason: "agent-finished" },
      { cursor: "k3x9.6", type: "discarded", reason: "session-exit" },
    ];
    const [entry] = collectResult.asks;
    const value = { ...collectResult, asks: [{ ...entry, events }] };
    expect(validateAgainst(SCHEMA_IDS.collectResult, value).ok).toBe(true);
  });

  test.each([
    [
      "an event of a type the output format does not define",
      { cursor: "k3x9.2", type: "telemetry" },
    ],
    ["a postponed event without its item", { cursor: "k3x9.2", type: "postponed" }],
    ["an answer with an unknown field", { ...answerEvent, gate: true }],
    ["an answer without its value", { ...answerEvent, value: undefined }],
    [
      "a closed event with a reason it does not define",
      { cursor: "k3x9.2", type: "closed", reason: "agent" },
    ],
  ])("%s is refused", (_, event) => {
    const [entry] = collectResult.asks;
    const value = JSON.parse(
      JSON.stringify({ ...collectResult, asks: [{ ...entry, events: [event] }] }),
    );
    expect(pathsOf(SCHEMA_IDS.collectResult, value)).not.toEqual([]);
  });

  test("more and unchecked are only ever true", () => {
    expect(pathsOf(SCHEMA_IDS.collectResult, { ...collectResult, more: false })).toEqual(["/more"]);
    const [entry] = collectResult.asks;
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
  const item = {
    id: "database",
    rev: 2,
    state: "answered",
    content: { id: "database", options: ["PostgreSQL", "SQLite"] },
    answer: { ...answerEvent, rev: 2 },
  };
  const fetched = { ...head, state: "answered", item };

  test("holds the item's revision, state, content and current answer", () => {
    expect(validateAgainst(SCHEMA_IDS.fetchResult, fetched).ok).toBe(true);
    const { answer: _, ...open } = item;
    const waiting = { ...head, state: "waiting", item: { ...open, state: "open" } };
    expect(validateAgainst(SCHEMA_IDS.fetchResult, waiting).ok).toBe(true);
  });

  test("an item's content keeps its ID, and its state is one of four", () => {
    const noId = { ...fetched, item: { ...item, content: { options: [] } } };
    expect(pathsOf(SCHEMA_IDS.fetchResult, noId)).toEqual(["/item/content/id"]);
    const odd = { ...fetched, item: { ...item, state: "seen" } };
    expect(pathsOf(SCHEMA_IDS.fetchResult, odd)).toEqual(["/item/state"]);
    const zero = { ...fetched, item: { ...item, rev: 0 } };
    expect(pathsOf(SCHEMA_IDS.fetchResult, zero)).toEqual(["/item/rev"]);
  });

  test.each(["discarded", "deleted", "unknown-item"])("the outcome %s validates", (outcome) => {
    expect(validateAgainst(SCHEMA_IDS.fetchOutcome, { ...head, outcome }).ok).toBe(true);
    expect(
      validateAgainst(SCHEMA_IDS.fetchOutcome, { ...head, outcome, itemId: "database" }).ok,
    ).toBe(true);
  });

  test("another outcome is refused", () => {
    expect(pathsOf(SCHEMA_IDS.fetchOutcome, { ...head, outcome: "closed" })).toEqual(["/outcome"]);
  });
});

describe("the update and snapshot results", () => {
  test("an update result lists the applied actions in order", () => {
    const applied = [
      { action: "add", itemId: "q4", rev: 1 },
      { action: "change", itemId: "q2", rev: 2 },
      { action: "delete", itemId: "q3" },
      { action: "reply", itemId: "q2" },
      { action: "close" },
    ];
    const result = { ...head, state: "waiting", applied };
    expect(validateAgainst(SCHEMA_IDS.updateResult, result).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.updateResult, { ...result, applied: [] })).toEqual(["/applied"]);
    expect(
      pathsOf(SCHEMA_IDS.updateResult, { ...result, applied: [{ action: "reopen" }] }),
    ).toEqual(["/applied/0/action"]);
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
    const result = { ...head, state: "answered", path: "/work/.askstage/snapshots/a.json" };
    expect(validateAgainst(SCHEMA_IDS.snapshotResult, result).ok).toBe(true);
    expect(pathsOf(SCHEMA_IDS.snapshotResult, { ...result, path: "snapshots/a.json" })).toEqual([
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

  test("tell the agent to collect before it finishes, and to reply to follow-ups at once", () => {
    expect(SERVER_INSTRUCTIONS).toContain("Collect answers with `collect` before you finish");
    expect(SERVER_INSTRUCTIONS).toContain("Reply to follow-ups at once");
  });

  test("hold no leading or trailing blank space, and no markup that is not a list or a code span", () => {
    expect(SERVER_INSTRUCTIONS).toBe(SERVER_INSTRUCTIONS.trim());
    expect(SERVER_INSTRUCTIONS).not.toContain("<");
  });
});
