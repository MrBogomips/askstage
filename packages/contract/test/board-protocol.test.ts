import { describe, expect, test } from "bun:test";
import {
  BOARD_PROTOCOL_MESSAGES,
  BOARD_PROTOCOL_VERSION,
  boardProtocol,
  PUSH_HOST_MESSAGES,
} from "../src/index.ts";
import { type Checked, validateBoardMessage } from "../src/validate.ts";

const version = BOARD_PROTOCOL_VERSION;
const token = "pV3xK9qLmT2wR7nB4cYh8A";
const when = "2026-10-29T09:41:27Z";
const answerEvent = {
  cursor: "k3x9.1",
  type: "answer",
  itemId: "database",
  rev: 1,
  who: "Paola Greco",
  when,
  value: { choice: ["PostgreSQL"] },
} as const;
const open = { itemId: "database", rev: 1, state: "open" } as const;
const answered = {
  itemId: "database",
  rev: 1,
  state: "answered",
  answer: answerEvent,
  delivered: true,
} as const;
const document = {
  askId: "order-db-choice-x7k2",
  title: "Which database should the order service use?",
  items: [
    { rev: 1, content: { id: "database", options: ["PostgreSQL", "SQLite"] } },
    { rev: 2, content: { id: "cache" } },
  ],
};

// One valid message of each type, per direction.
const toHost = {
  connect: { version, type: "connect", token },
  answer: { version, type: "answer", itemId: "database", rev: 1, value: { choice: ["SQLite"] } },
  act: { version, type: "act", act: "decline", itemId: "database", rev: 1 },
} as const;
const toPage = {
  board: { version, type: "board", document },
  state: { version, type: "state", state: "answered", items: [answered] },
  refused: { version, type: "refused", reason: "token", detail: "this board link is not valid" },
  closed: { version, type: "closed", reason: "agent" },
  discarded: { version, type: "discarded", reason: "session-exit" },
  moved: { version, type: "moved" },
} as const;

const problemPaths = (result: Checked<unknown>) =>
  result.ok ? [] : result.problems.map((problem) => problem.path);

describe("the board protocol (owner board-host)", () => {
  test("the message types are connect, answer and act to the host; board, state, refused, closed, discarded and moved to the page", () => {
    expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toHost)).toEqual(Object.keys(toHost));
    expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toPage)).toEqual(Object.keys(toPage));
  });

  test("every message's schema is in the set, named by type under its direction", () => {
    const held = new Set(boardProtocol.schemas.map((each) => (each as { $id: string }).$id));
    for (const direction of Object.values(BOARD_PROTOCOL_MESSAGES)) {
      for (const [type, id] of Object.entries(direction)) {
        expect(String(id)).toBe(`urn:askstage:board-protocol:${type}`);
        expect(held.has(id)).toBe(true);
      }
    }
  });

  test.each(Object.entries(toHost))("the board page's %s message validates", (_type, message) => {
    expect(validateBoardMessage("toHost", message)).toEqual({ ok: true, value: message });
  });

  test.each(Object.entries(toPage))("board-host's %s message validates", (_type, message) => {
    expect(validateBoardMessage("toPage", message as never)).toEqual({
      ok: true,
      value: message,
    } as never);
  });

  test("every host message of a type pushes delivery adds is named in the page's protocol", () => {
    expect(Object.keys(PUSH_HOST_MESSAGES)).toEqual(["origin", "agent"]);
    for (const type of Object.keys(PUSH_HOST_MESSAGES)) {
      expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toPage)).not.toContain(type);
    }
  });
});

describe("connect", () => {
  test("carries the token, and nothing else", () => {
    expect(validateBoardMessage("toHost", toHost.connect).ok).toBe(true);
    expect(problemPaths(validateBoardMessage("toHost", { version, type: "connect" }))).toEqual([
      "/token",
    ]);
    const extra = { ...toHost.connect, askId: "order-db-choice-x7k2" };
    expect(problemPaths(validateBoardMessage("toHost", extra))).toEqual(["/askId"]);
  });

  test.each([
    ["a token of 256 characters", { ...toHost.connect, token: "a".repeat(256) }, true],
    ["a token of 257 characters", { ...toHost.connect, token: "a".repeat(257) }, false],
    ["an empty token", { ...toHost.connect, token: "" }, false],
    ["a token that is not text", { ...toHost.connect, token: 7 }, false],
  ])("a connect with %s", (_case, message, ok) => {
    const result = validateBoardMessage("toHost", message);
    expect(result.ok).toBe(ok);
    if (!ok) expect(problemPaths(result)).toEqual(["/token"]);
  });
});

describe("the board commands answer, decline, postpone and follow-up", () => {
  test("an answer carries any JSON value and an optional one-line summary", () => {
    for (const value of [null, true, 0, "Yes", ["a", "b"], { choice: ["a"], other: "x" }]) {
      const message = { ...toHost.answer, value };
      expect(validateBoardMessage("toHost", message).ok).toBe(true);
    }
    const summarised = { ...toHost.answer, summary: "SQLite, for now" };
    expect(validateBoardMessage("toHost", summarised).ok).toBe(true);
  });

  test.each([
    ["no value", { version, type: "answer", itemId: "database", rev: 1 }, "/value"],
    ["rev 0", { ...toHost.answer, rev: 0 }, "/rev"],
    ["a fractional rev", { ...toHost.answer, rev: 1.5 }, "/rev"],
    ["a malformed item ID", { ...toHost.answer, itemId: "data base" }, "/itemId"],
    ["an empty summary", { ...toHost.answer, summary: "" }, "/summary"],
    ["a summary of 201 characters", { ...toHost.answer, summary: "s".repeat(201) }, "/summary"],
    ["a time the host stamps itself", { ...toHost.answer, when }, "/when"],
    ["an author the host knows itself", { ...toHost.answer, who: "Paola Greco" }, "/who"],
  ])("an answer with %s is refused, naming the field", (_case, message, path) => {
    const result = validateBoardMessage("toHost", message);
    expect(result).toMatchObject({ ok: false, reason: "schema" });
    expect(problemPaths(result)).toContain(path);
  });

  test("a summary of 200 characters validates", () => {
    const message = { ...toHost.answer, summary: "s".repeat(200) };
    expect(validateBoardMessage("toHost", message).ok).toBe(true);
  });

  test.each(["decline", "postpone"])("%s names the item and its revision", (act) => {
    expect(validateBoardMessage("toHost", { ...toHost.act, act }).ok).toBe(true);
  });

  test("a decline may carry a note, and a follow-up carries its text", () => {
    const decline = { ...toHost.act, text: "Not now." };
    expect(validateBoardMessage("toHost", decline).ok).toBe(true);
    const followUp = { ...toHost.act, act: "follow-up", text: "Why Postgres?" };
    expect(validateBoardMessage("toHost", followUp).ok).toBe(true);
  });

  test.each([
    ["an unknown act", { ...toHost.act, act: "approve" }, "/act"],
    ["no act", { version, type: "act", itemId: "database", rev: 1 }, "/act"],
    ["rev 0", { ...toHost.act, rev: 0 }, "/rev"],
    ["no revision", { version, type: "act", act: "postpone", itemId: "database" }, "/rev"],
    ["an empty text", { ...toHost.act, text: "" }, "/text"],
    ["a text of 2,001 characters", { ...toHost.act, text: "t".repeat(2_001) }, "/text"],
    ["an unknown field", { ...toHost.act, urgent: true }, "/urgent"],
  ])("an act with %s is refused, naming the field", (_case, message, path) => {
    expect(problemPaths(validateBoardMessage("toHost", message))).toContain(path);
  });
});

describe("the messages the host sends", () => {
  test("a board holds the title and each item with its revision and content", () => {
    expect(validateBoardMessage("toPage", toPage.board).ok).toBe(true);
    const empty = { ...toPage.board, document: { ...document, items: [] } };
    expect(validateBoardMessage("toPage", empty).ok).toBe(true);
  });

  test.each([
    ["no title", { askId: document.askId, items: [] }, "/document/title"],
    ["an empty title", { ...document, title: "" }, "/document/title"],
    [
      "an item without its revision",
      { ...document, items: [{ content: { id: "a" } }] },
      "/document/items/0/rev",
    ],
    [
      "an item whose content has no ID",
      { ...document, items: [{ rev: 1, content: { text: "x" } }] },
      "/document/items/0/content/id",
    ],
  ])("a board with %s is refused", (_case, doc, path) => {
    const result = validateBoardMessage("toPage", { version, type: "board", document: doc });
    expect(problemPaths(result)).toContain(path);
  });

  test("a state holds the ask's state and each item's, open, answered, declined or postponed", () => {
    const waiting = { version, type: "state", state: "waiting", items: [open] };
    expect(validateBoardMessage("toPage", waiting).ok).toBe(true);
    const mixed = [
      open,
      answered,
      { itemId: "cache", rev: 2, state: "postponed" },
      {
        itemId: "region",
        rev: 1,
        state: "declined",
        answer: {
          cursor: "k3x9.2",
          type: "declined",
          itemId: "region",
          rev: 1,
          who: "Paola Greco",
          when,
        },
      },
    ];
    const partly = { version, type: "state", state: "partly-answered", items: mixed };
    expect(validateBoardMessage("toPage", partly).ok).toBe(true);
  });

  test("a state may tell whether the agent has the answer, and carry the agent's replies", () => {
    const replied = {
      ...open,
      delivered: false,
      replies: [{ followUp: "k3x9.4", text: "Because of the GDPR rule." }],
    };
    expect(
      validateBoardMessage("toPage", { version, type: "state", state: "waiting", items: [replied] })
        .ok,
    ).toBe(true);
    const badReply = { ...open, replies: [{ followUp: "4", text: "" }] };
    const result = validateBoardMessage("toPage", {
      version,
      type: "state",
      state: "waiting",
      items: [badReply],
    });
    expect(problemPaths(result)).toEqual([
      "/items/0/replies/0/followUp",
      "/items/0/replies/0/text",
    ]);
  });

  test.each([
    ["an ask state the protocol does not define", { state: "unknown", items: [open] }, "/state"],
    [
      "an item state it does not define",
      { state: "waiting", items: [{ ...open, state: "seen" }] },
      "/items/0/state",
    ],
    ["no items", { state: "waiting" }, "/items"],
    [
      "an item without its revision",
      { state: "waiting", items: [{ itemId: "a", state: "open" }] },
      "/items/0/rev",
    ],
    [
      "delivered that is not a flag",
      { state: "waiting", items: [{ ...open, delivered: "yes" }] },
      "/items/0/delivered",
    ],
  ])("a state with %s is refused", (_case, change, path) => {
    const result = validateBoardMessage("toPage", { version, type: "state", ...change });
    expect(problemPaths(result)).toContain(path);
  });

  test.each(["token", "version", "schema", "unknown-item", "stale-rev", "not-open", "too-large"])(
    "a refusal for the reason %s validates",
    (reason) => {
      expect(validateBoardMessage("toPage", { ...toPage.refused, reason }).ok).toBe(true);
    },
  );

  test("a refusal for another reason, or without its detail, is refused", () => {
    expect(
      problemPaths(validateBoardMessage("toPage", { ...toPage.refused, reason: "rude" })),
    ).toEqual(["/reason"]);
    const { detail: _, ...bare } = toPage.refused;
    expect(problemPaths(validateBoardMessage("toPage", bare))).toEqual(["/detail"]);
  });

  test("a refusal's detail is at most 1,000 characters", () => {
    expect(
      validateBoardMessage("toPage", { ...toPage.refused, detail: "x".repeat(1_000) }).ok,
    ).toBe(true);
    const long = validateBoardMessage("toPage", { ...toPage.refused, detail: "x".repeat(1_001) });
    expect(problemPaths(long)).toEqual(["/detail"]);
  });

  test("a refusal names no item: its reason says which check failed", () => {
    const named = { ...toPage.refused, itemId: "database" };
    expect(problemPaths(validateBoardMessage("toPage", named))).toEqual(["/itemId"]);
  });

  test.each(["agent", "agent-finished"])("closed for the reason %s validates", (reason) => {
    expect(validateBoardMessage("toPage", { ...toPage.closed, reason }).ok).toBe(true);
  });

  test("closed for another reason is refused", () => {
    const result = validateBoardMessage("toPage", { ...toPage.closed, reason: "session-exit" });
    expect(problemPaths(result)).toEqual(["/reason"]);
  });

  test.each(["session-exit", "board-closed"])("discarded for the reason %s validates", (reason) => {
    expect(validateBoardMessage("toPage", { ...toPage.discarded, reason }).ok).toBe(true);
  });

  test("a discard reason the protocol does not define is refused", () => {
    const result = validateBoardMessage("toPage", { ...toPage.discarded, reason: "timeout" });
    expect(problemPaths(result)).toEqual(["/reason"]);
  });

  test("moved holds nothing but its type and version", () => {
    expect(validateBoardMessage("toPage", { ...toPage.moved, reason: "tab" })).toMatchObject({
      ok: false,
    });
  });

  test.each([
    "2026-13-29T09:41:27Z",
    "2026-10-32T09:41:27Z",
    "2026-10-29T24:00:00Z",
    "2026-10-29T09:41:60Z",
    "2026-10-29t09:41:27z",
  ])("a time out of range, %s, is refused in a state's answer", (bad) => {
    const state = {
      ...toPage.state,
      items: [{ ...answered, answer: { ...answerEvent, when: bad } }],
    };
    expect(problemPaths(validateBoardMessage("toPage", state))).toContain("/items/0/answer/when");
  });

  test("a time with a fraction of a second validates in a state's answer", () => {
    const state = {
      ...toPage.state,
      items: [{ ...answered, answer: { ...answerEvent, when: "2026-10-29T09:41:27.123Z" } }],
    };
    expect(validateBoardMessage("toPage", state).ok).toBe(true);
  });
});

describe("what the protocol refuses before its schema", () => {
  test("a message the protocol does not define for that direction is refused at its type", () => {
    for (const [direction, message] of [
      ["toHost", { version, type: "telemetry", itemId: "database" }],
      ["toHost", toPage.moved],
      ["toHost", toPage.state],
      ["toPage", toHost.answer],
      ["toPage", toHost.connect],
    ] as const) {
      const result = validateBoardMessage(direction, message);
      expect(result).toMatchObject({ ok: false, reason: "schema" });
      expect(problemPaths(result)).toEqual(["/type"]);
    }
  });

  test("a value that is no object is refused", () => {
    for (const value of [null, "connect", [toHost.connect], 7]) {
      expect(validateBoardMessage("toHost", value)).toEqual({
        ok: false,
        reason: "schema",
        problems: [{ path: "/", message: "a board-protocol message is a JSON object" }],
      });
    }
  });

  test.each(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"])(
    "a message whose type is the inherited name %s is refused, not thrown",
    (type) => {
      for (const direction of ["toHost", "toPage"] as const) {
        const result = validateBoardMessage(direction, { version, type });
        expect(result).toMatchObject({ ok: false, reason: "schema" });
        expect(problemPaths(result)).toEqual(["/type"]);
      }
    },
  );

  test("a message whose type is not a string is refused at its type", () => {
    for (const type of [1, null, ["connect"], { connect: true }]) {
      const result = validateBoardMessage("toHost", { version, type });
      expect(result).toMatchObject({ ok: false, reason: "schema" });
      expect(problemPaths(result)).toEqual(["/type"]);
    }
    const missing = validateBoardMessage("toHost", { version });
    expect(missing).toMatchObject({ ok: false, reason: "schema" });
    expect(missing.ok ? [] : missing.problems[0]?.message).toBe(
      "null is not a message the board page sends",
    );
    const page = validateBoardMessage("toPage", { version, type: "connect" });
    expect(page.ok ? [] : page.problems[0]?.message).toBe(
      '"connect" is not a message board-host sends',
    );
  });

  test("a major-2 message is refused before its schema, naming the supported version", () => {
    const result = validateBoardMessage("toHost", { ...toHost.connect, version: "2.0" });
    expect(result).toEqual({
      ok: false,
      reason: "version",
      problems: [
        {
          path: "/version",
          message: `the message is board protocol version 2.0, which is not supported: this receiver supports version 1 (${version})`,
        },
      ],
    });
    const none = validateBoardMessage("toPage", { type: "moved" });
    expect(none).toMatchObject({ ok: false, reason: "version" });
  });

  test.each(["1", "1.0.0", "1.01", "01.0", "v1.0", " 1.0"])(
    "a message naming %p, which is not major.minor, is refused as a version",
    (named) => {
      const result = validateBoardMessage("toHost", { ...toHost.connect, version: named });
      expect(result).toMatchObject({ ok: false, reason: "version" });
    },
  );
});

describe("minor versions of the board protocol", () => {
  // The minor after the current one, so the board's tolerance of a later minor stays tested
  // whatever the protocol's number.
  const later = `1.${Number(BOARD_PROTOCOL_VERSION.split(".")[1]) + 1}`;
  const all = [
    ...Object.entries(toHost).map(([type, message]) => ["toHost", type, message] as const),
    ...Object.entries(toPage).map(([type, message]) => ["toPage", type, message] as const),
  ];

  test.each(all)("a %s %s message of a later minor validates", (direction, _type, message) => {
    const result = validateBoardMessage(direction, { ...message, version: later });
    expect(result.ok).toBe(true);
  });

  test.each(all)(
    "a %s %s message of a later minor with a field this receiver does not know is refused, naming it",
    (direction, _type, message) => {
      const result = validateBoardMessage(direction, { ...message, version: later, focus: true });
      expect(result).toMatchObject({ ok: false, reason: "schema" });
      expect(problemPaths(result)).toEqual(["/focus"]);
    },
  );

  test("every message's version names the protocol's shared version schema", () => {
    for (const id of [
      ...Object.values(BOARD_PROTOCOL_MESSAGES.toHost),
      ...Object.values(BOARD_PROTOCOL_MESSAGES.toPage),
    ]) {
      const schema = boardProtocol.schemas.find((each) => (each as { $id: string }).$id === id) as {
        properties: { version: unknown };
      };
      expect({ id, version: schema.properties.version }).toEqual({
        id,
        version: { $ref: "urn:askstage:board-protocol:version" },
      });
    }
  });
});
