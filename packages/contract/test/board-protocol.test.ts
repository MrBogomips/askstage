import { describe, expect, test } from "bun:test";
import {
  BOARD_MESSAGE_MAX_BYTES,
  BOARD_PROTOCOL_MESSAGES,
  BOARD_PROTOCOL_VERSION,
  boardProtocol,
  DEFAULT_PREFERENCES,
  PUSH_HOST_MESSAGES,
  THREAD_WINDOW,
} from "../src/index.ts";
import { type Checked, validateBoardMessage } from "../src/validate.ts";

const version = BOARD_PROTOCOL_VERSION;
const token = "pV3xK9qLmT2wR7nB4cYh8A";
const when = "2026-10-29T09:41:27Z";
const MAX_ID = Number.MAX_SAFE_INTEGER;
const page = { file: "database.html", rev: 2 } as const;
const document = {
  askId: "order-db-choice-x7k2",
  title: "Which database should the order service use?",
  agentName: "Planner",
  questions: [
    { id: "database", wording: 1, title: "Database", topic: "Storage" },
    {
      id: "cache",
      wording: 2,
      title: "Cache",
      plain: { text: "Which cache?", options: [{ id: "redis", label: "Redis" }], multiple: false },
    },
  ],
  pages: [{ file: "database.html", rev: 2, questions: ["database"] }],
};
const draftView = {
  number: 3,
  value: { choice: ["SQLite"] },
  summary: "SQLite",
  source: "page",
  page,
} as const;
const answerView = {
  value: { choice: ["PostgreSQL"] },
  summary: "PostgreSQL",
  source: "page",
  page,
  delivered: true,
} as const;
const thread = [
  { from: "user", text: "Why Postgres?", when, cursor: "k3x9.4", read: true },
  { from: "agent", text: "Because of the GDPR rule.", when, to: "k3x9.4" },
] as const;
const state = {
  version,
  type: "state",
  state: "partly-answered",
  questions: [
    { id: "database", status: "answered", answer: answerView },
    { id: "cache", status: "open", draft: draftView },
  ],
  thread,
  activity: "Reading the schema",
  preferences: DEFAULT_PREFERENCES,
  agent: "working",
  startedAt: when,
} as const;

// One valid message of each type, per direction.
const toHost = {
  connect: { version, type: "connect", token },
  ticket: { version, type: "ticket", id: 1, file: "database.html" },
  draft: {
    version,
    type: "draft",
    id: 2,
    questionId: "database",
    wording: 1,
    page,
    value: { choice: ["SQLite"] },
    summary: "SQLite, for now",
  },
  send: { version, type: "send", id: 3, answers: [{ questionId: "database", draft: 3 }] },
  postpone: { version, type: "postpone", id: 4, questionId: "database" },
  decline: { version, type: "decline", id: 5, questionId: "database", reason: "Not now." },
  chat: {
    version,
    type: "chat",
    id: 6,
    text: "Why Postgres?",
    questionId: "database",
    change: true,
  },
  close: { version, type: "close", id: 7 },
  preferences: { version, type: "preferences", id: 8, set: { mode: "dark" } },
  // Minor 1.3: a linked Markdown file's text, and a file opened in its application (Issue #82).
  read: { version, type: "read", id: 11, key: 3 },
  open: { version, type: "open", id: 12, key: 4 },
  // Minor 1.4: a picture the document open in the view names (Issue #124).
  picture: {
    version,
    type: "picture",
    id: 13,
    key: 3,
    via: ["plan.md"],
    target: "img/flow.png",
  },
  // Minor 1.5: the session picture the feedback dialog saved, shown in the file manager (Issue #92).
  reveal: { version, type: "reveal", id: 14, picture: 2 },
} as const;
const toPage = {
  board: { version, type: "board", document },
  state,
  issued: {
    version,
    type: "issued",
    id: 1,
    file: "database.html",
    rev: 2,
    path: "/p/pV3xK9qLmT2wR7nB4cYh8A",
  },
  done: { version, type: "done", id: 3, sent: ["database"] },
  refused: {
    version,
    type: "refused",
    id: 2,
    reason: "token",
    detail: "this board link is not valid",
  },
  closed: { version, type: "closed", by: "agent", reason: "Done for today." },
  discarded: { version, type: "discarded", reason: "session-exit" },
  moved: { version, type: "moved" },
  // Minor 1.3: the text of the file a `read` named.
  document: { version, type: "document", id: 11, key: 3, text: "# Requirements\n\nDraft 3.\n" },
  // Minor 1.4: the bytes of a picture, as the answer to a `picture` request.
  picture: {
    version,
    type: "picture",
    id: 13,
    key: 3,
    mime: "image/png",
    data: "iVBORw0KGgo=",
    width: 3,
    height: 2,
  },
} as const;

const problemPaths = (result: Checked<unknown>) =>
  result.ok ? [] : result.problems.map((problem) => problem.path);

const hostPaths = (message: unknown) => problemPaths(validateBoardMessage("toHost", message));
const pagePaths = (message: unknown) => problemPaths(validateBoardMessage("toPage", message));

describe("the board protocol (owner board-host)", () => {
  test("the message types are the shell's thirteen requests to the host and the host's ten messages to the page", () => {
    expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toHost)).toEqual([
      "connect",
      "ticket",
      "draft",
      "send",
      "postpone",
      "decline",
      "chat",
      "close",
      "preferences",
      "read",
      "open",
      "picture",
      "reveal",
    ]);
    expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toHost)).toEqual(Object.keys(toHost));
    expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toPage)).toEqual([
      "board",
      "state",
      "issued",
      "done",
      "refused",
      "closed",
      "discarded",
      "moved",
      "document",
      "picture",
    ]);
    expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toPage)).toEqual(Object.keys(toPage));
  });

  test("every message's schema is in the set, named by type under its direction", () => {
    const held = new Set(boardProtocol.schemas.map((each) => (each as { $id: string }).$id));
    for (const direction of Object.values(BOARD_PROTOCOL_MESSAGES)) {
      for (const [type, id] of Object.entries(direction)) {
        // One type, `picture`, goes both ways (the request, the answer): the answer's schema is
        // `picture-message`, so that no `$id` is held twice.
        const named =
          direction === BOARD_PROTOCOL_MESSAGES.toPage && type === "picture"
            ? "picture-message"
            : type;
        expect(String(id)).toBe(`urn:askstage:board-protocol:${named}`);
        expect(held.has(id)).toBe(true);
      }
    }
  });

  test("the thread window is 50 messages", () => {
    expect(THREAD_WINDOW).toBe(50);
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
    expect(Object.keys(PUSH_HOST_MESSAGES)).toEqual(["origin", "agent", "look"]);
    for (const type of Object.keys(PUSH_HOST_MESSAGES)) {
      expect(Object.keys(BOARD_PROTOCOL_MESSAGES.toPage)).not.toContain(type);
    }
  });
});

describe("the request id every request but connect carries", () => {
  const requests = Object.entries(toHost).filter(([type]) => type !== "connect");

  test.each(requests)("a %s request without its id is refused, naming it", (_type, message) => {
    const { id: _, ...bare } = message as { id: number };
    expect(hostPaths(bare)).toEqual(["/id"]);
  });

  test("connect carries no id", () => {
    expect(hostPaths({ ...toHost.connect, id: 1 })).toEqual(["/id"]);
  });

  test.each([
    ["1", 1, true],
    ["2^53-1", MAX_ID, true],
    ["0", 0, false],
    ["-1", -1, false],
    ["2^53", MAX_ID + 1, false],
    ["a fraction", 1.5, false],
    ["a string", "1", false],
    ["null", null, false],
  ])("a request with the id %s", (_case, id, ok) => {
    for (const [, message] of requests) {
      const result = validateBoardMessage("toHost", { ...message, id });
      expect(result.ok).toBe(ok);
      if (!ok) expect(problemPaths(result)).toEqual(["/id"]);
    }
  });

  test.each(["issued", "done"])(
    "the %s message names its request's id at the same bounds",
    (type) => {
      const message = toPage[type as "issued" | "done"];
      expect(validateBoardMessage("toPage", { ...message, id: MAX_ID }).ok).toBe(true);
      expect(pagePaths({ ...message, id: 0 })).toEqual(["/id"]);
      expect(pagePaths({ ...message, id: MAX_ID + 1 })).toEqual(["/id"]);
      const { id: _, ...bare } = message;
      expect(pagePaths(bare)).toEqual(["/id"]);
    },
  );
});

describe("connect", () => {
  test("carries the token, and nothing else", () => {
    expect(validateBoardMessage("toHost", toHost.connect).ok).toBe(true);
    expect(hostPaths({ version, type: "connect" })).toEqual(["/token"]);
    const extra = { ...toHost.connect, askId: "order-db-choice-x7k2" };
    expect(hostPaths(extra)).toEqual(["/askId"]);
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

describe("ticket", () => {
  test.each([
    ["a file of 255 characters", { ...toHost.ticket, file: "f".repeat(255) }, true],
    ["a file of 256 characters", { ...toHost.ticket, file: "f".repeat(256) }, false],
    ["an empty file", { ...toHost.ticket, file: "" }, false],
    ["a file that is not text", { ...toHost.ticket, file: 3 }, false],
  ])("a ticket request with %s", (_case, message, ok) => {
    const result = validateBoardMessage("toHost", message);
    expect(result.ok).toBe(ok);
    if (!ok) expect(problemPaths(result)).toEqual(["/file"]);
  });

  test("a ticket request names a file and no revision: the host picks the current one", () => {
    const { file: _, ...bare } = toHost.ticket;
    expect(hostPaths(bare)).toEqual(["/file"]);
    expect(hostPaths({ ...toHost.ticket, rev: 2 })).toEqual(["/rev"]);
  });
});

describe("draft", () => {
  test("carries any JSON value, null included, which withdraws the draft", () => {
    for (const value of [null, true, 0, "Yes", ["a", "b"], { choice: ["a"], other: "x" }]) {
      expect(validateBoardMessage("toHost", { ...toHost.draft, value }).ok).toBe(true);
    }
  });

  test("a draft of the plain form has no page, and its summary is optional", () => {
    const { page: _p, summary: _s, ...plain } = toHost.draft;
    expect(validateBoardMessage("toHost", plain).ok).toBe(true);
  });

  test.each([
    ["no value", (({ value: _, ...rest }) => rest)(toHost.draft), "/value"],
    ["no question", (({ questionId: _, ...rest }) => rest)(toHost.draft), "/questionId"],
    ["no wording", (({ wording: _, ...rest }) => rest)(toHost.draft), "/wording"],
    ["a malformed question ID", { ...toHost.draft, questionId: "data base" }, "/questionId"],
    ["wording 0", { ...toHost.draft, wording: 0 }, "/wording"],
    ["a fractional wording", { ...toHost.draft, wording: 1.5 }, "/wording"],
    ["an empty summary", { ...toHost.draft, summary: "" }, "/summary"],
    ["a summary of 201 characters", { ...toHost.draft, summary: "s".repeat(201) }, "/summary"],
    ["a page without its revision", { ...toHost.draft, page: { file: "a.html" } }, "/page/rev"],
    ["a page without its file", { ...toHost.draft, page: { rev: 1 } }, "/page/file"],
    ["page revision 0", { ...toHost.draft, page: { ...page, rev: 0 } }, "/page/rev"],
    ["an empty page file", { ...toHost.draft, page: { ...page, file: "" } }, "/page/file"],
    [
      "a page file of 256 characters",
      { ...toHost.draft, page: { ...page, file: "f".repeat(256) } },
      "/page/file",
    ],
    ["an unknown page field", { ...toHost.draft, page: { ...page, hash: "x" } }, "/page/hash"],
    ["a time the host stamps itself", { ...toHost.draft, when }, "/when"],
    ["an unknown field", { ...toHost.draft, urgent: true }, "/urgent"],
  ])("a draft with %s is refused, naming the field", (_case, message, path) => {
    const result = validateBoardMessage("toHost", message);
    expect(result).toMatchObject({ ok: false, reason: "schema" });
    expect(problemPaths(result)).toEqual([path]);
  });

  test("a summary of 200 characters and a page file of 255 validate", () => {
    const message = {
      ...toHost.draft,
      summary: "s".repeat(200),
      page: { file: "f".repeat(255), rev: 1 },
    };
    expect(validateBoardMessage("toHost", message).ok).toBe(true);
  });
});

describe("send", () => {
  const answer = { questionId: "database", draft: 3 };

  test("names, for each answer, the question and the draft number", () => {
    const many = { ...toHost.send, answers: [answer, { questionId: "cache", draft: 1 }] };
    expect(validateBoardMessage("toHost", many).ok).toBe(true);
  });

  test("may carry a note of 1 to 2,000 characters (1.9), and nothing else new", () => {
    expect(validateBoardMessage("toHost", { ...toHost.send, note: "Thanks." }).ok).toBe(true);
    expect(validateBoardMessage("toHost", { ...toHost.send, note: "n".repeat(2_000) }).ok).toBe(
      true,
    );
    expect(hostPaths({ ...toHost.send, note: "" })).toEqual(["/note"]);
    expect(hostPaths({ ...toHost.send, note: "n".repeat(2_001) })).toEqual(["/note"]);
    expect(hostPaths({ ...toHost.send, note: 3 })).toEqual(["/note"]);
    expect(hostPaths({ ...toHost.send, note: null })).toEqual(["/note"]);
  });

  test("holds 1 to 100 answers", () => {
    const answers = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ questionId: `q${index}`, draft: 1 }));
    expect(validateBoardMessage("toHost", { ...toHost.send, answers: answers(100) }).ok).toBe(true);
    expect(hostPaths({ ...toHost.send, answers: answers(101) })).toEqual(["/answers"]);
    expect(hostPaths({ ...toHost.send, answers: [] })).toEqual(["/answers"]);
  });

  test.each([
    ["no answers", (({ answers: _, ...rest }) => rest)(toHost.send), "/answers"],
    ["answers that are no list", { ...toHost.send, answers: answer }, "/answers"],
    [
      "an answer without its question",
      { ...toHost.send, answers: [{ draft: 1 }] },
      "/answers/0/questionId",
    ],
    [
      "an answer without its draft",
      { ...toHost.send, answers: [{ questionId: "a" }] },
      "/answers/0/draft",
    ],
    ["draft number 0", { ...toHost.send, answers: [{ ...answer, draft: 0 }] }, "/answers/0/draft"],
    [
      "a fractional draft number",
      { ...toHost.send, answers: [{ ...answer, draft: 1.5 }] },
      "/answers/0/draft",
    ],
    [
      "a malformed question ID",
      { ...toHost.send, answers: [{ ...answer, questionId: "a b" }] },
      "/answers/0/questionId",
    ],
    [
      "a value in an answer: the host holds the draft's value",
      { ...toHost.send, answers: [{ ...answer, value: 1 }] },
      "/answers/0/value",
    ],
    ["an unknown field", { ...toHost.send, urgent: true }, "/urgent"],
  ])("a send with %s is refused, naming the field", (_case, message, path) => {
    expect(hostPaths(message)).toEqual([path]);
  });
});

describe("postpone and decline", () => {
  const named = [{ questionId: "database", wording: 2 }];

  test.each(["postpone", "decline"] as const)(
    "%s names its questions, or one question alone (1.0)",
    (type) => {
      const { questionId: _, ...bare } = toHost[type];
      expect(validateBoardMessage("toHost", toHost[type]).ok).toBe(true);
      expect(validateBoardMessage("toHost", { ...bare, questions: named }).ok).toBe(true);
      expect(hostPaths(bare)).not.toEqual([]);
      expect(hostPaths({ ...toHost[type], questionId: "a b" })).toEqual(["/questionId"]);
      expect(hostPaths({ ...toHost[type], itemId: "database" })).toEqual(["/itemId"]);
    },
  );

  test.each(["postpone", "decline"] as const)("%s names one or the other, not both", (type) => {
    expect(hostPaths({ ...toHost[type], questions: named })).not.toEqual([]);
  });

  test.each(["postpone", "decline"] as const)(
    "%s names each question with its wording, 1 to 100",
    (type) => {
      const { questionId: _, ...bare } = toHost[type];
      const at = (questions: unknown) => hostPaths({ ...bare, questions });
      expect(at([])).not.toEqual([]);
      expect(at([{ questionId: "database" }])).toEqual(["/questions/0/wording"]);
      expect(at([{ questionId: "database", wording: 0 }])).toEqual(["/questions/0/wording"]);
      expect(at([{ questionId: "database", wording: 1.5 }])).toEqual(["/questions/0/wording"]);
      expect(at([{ wording: 1 }])).toEqual(["/questions/0/questionId"]);
      expect(at([{ questionId: "a b", wording: 1 }])).toEqual(["/questions/0/questionId"]);
      expect(at([{ questionId: "database", wording: 1, draft: 1 }])).toEqual([
        "/questions/0/draft",
      ]);
      const many = (count: number) =>
        Array.from({ length: count }, (_, index) => ({ questionId: `q${index}`, wording: 1 }));
      expect(at(many(100))).toEqual([]);
      expect(at(many(101))).not.toEqual([]);
    },
  );

  test("a postpone carries nothing but its questions: no reason", () => {
    expect(hostPaths({ ...toHost.postpone, reason: "later" })).toEqual(["/reason"]);
  });

  test("a decline's reason is optional, 1 to 500 characters", () => {
    const { reason: _, ...bare } = toHost.decline;
    expect(validateBoardMessage("toHost", bare).ok).toBe(true);
    expect(validateBoardMessage("toHost", { ...bare, reason: "r".repeat(500) }).ok).toBe(true);
    expect(hostPaths({ ...bare, reason: "r".repeat(501) })).toEqual(["/reason"]);
    expect(hostPaths({ ...bare, reason: "" })).toEqual(["/reason"]);
    expect(hostPaths({ ...bare, reason: 3 })).toEqual(["/reason"]);
  });
});

describe("chat", () => {
  test("a message may stand alone, name a question, or ask that question to change", () => {
    const { questionId: _q, change: _c, ...alone } = toHost.chat;
    expect(validateBoardMessage("toHost", alone).ok).toBe(true);
    expect(validateBoardMessage("toHost", { ...alone, questionId: "database" }).ok).toBe(true);
    expect(validateBoardMessage("toHost", toHost.chat).ok).toBe(true);
  });

  test.each([
    ["no text", (({ text: _, ...rest }) => rest)(toHost.chat), "/text"],
    ["an empty text", { ...toHost.chat, text: "" }, "/text"],
    ["a text of 2,001 characters", { ...toHost.chat, text: "t".repeat(2_001) }, "/text"],
    ["a text that is not text", { ...toHost.chat, text: 1 }, "/text"],
    ["a malformed question ID", { ...toHost.chat, questionId: "a b" }, "/questionId"],
    ["change false", { ...toHost.chat, change: false }, "/change"],
    ["change as text", { ...toHost.chat, change: "true" }, "/change"],
    ["an unknown field", { ...toHost.chat, urgent: true }, "/urgent"],
  ])("a chat with %s is refused, naming the field", (_case, message, path) => {
    expect(hostPaths(message)).toEqual([path]);
  });

  test("a text of 2,000 characters validates", () => {
    expect(validateBoardMessage("toHost", { ...toHost.chat, text: "t".repeat(2_000) }).ok).toBe(
      true,
    );
  });

  // The schema alone cannot tie `change` to a question; the session process refuses it with the
  // reason change-needs-question.
  test("a change without its question passes the schema and is refused later by the session", () => {
    const { questionId: _, ...noQuestion } = toHost.chat;
    expect(validateBoardMessage("toHost", noQuestion).ok).toBe(true);
    expect(
      validateBoardMessage("toPage", {
        ...toPage.refused,
        reason: "change-needs-question",
      }).ok,
    ).toBe(true);
  });
});

describe("close", () => {
  test("carries nothing but its id", () => {
    expect(hostPaths({ ...toHost.close, reason: "enough" })).toEqual(["/reason"]);
    expect(hostPaths({ ...toHost.close, questionId: "database" })).toEqual(["/questionId"]);
  });
});

describe("the messages the old model had are gone", () => {
  test.each(["answer", "act", "follow-up"])("the host refuses a %s message at its type", (type) => {
    expect(hostPaths({ version, type, itemId: "database", rev: 1 })).toEqual(["/type"]);
  });

  test("a request that still names an item, or a revision of it, is refused", () => {
    expect(hostPaths({ ...toHost.postpone, itemId: "database", rev: 1 })).toEqual([
      "/itemId",
      "/rev",
    ]);
  });
});

describe("board", () => {
  test("holds the ask's title, the agent's name, the questions and the pages", () => {
    expect(validateBoardMessage("toPage", toPage.board).ok).toBe(true);
  });

  test("a board with no page validates: every question may have a plain form", () => {
    const plain = { ...document, questions: [document.questions[1]], pages: [] };
    expect(validateBoardMessage("toPage", { ...toPage.board, document: plain }).ok).toBe(true);
  });

  test.each([
    ["no title", (({ title: _, ...rest }) => rest)(document), "/document/title"],
    ["an empty title", { ...document, title: "" }, "/document/title"],
    ["a title of 201 characters", { ...document, title: "t".repeat(201) }, "/document/title"],
    ["no agent name", (({ agentName: _, ...rest }) => rest)(document), "/document/agentName"],
    ["an empty agent name", { ...document, agentName: "" }, "/document/agentName"],
    [
      "an agent name of 81 characters",
      { ...document, agentName: "a".repeat(81) },
      "/document/agentName",
    ],
    ["no ask ID", (({ askId: _, ...rest }) => rest)(document), "/document/askId"],
    ["a malformed ask ID", { ...document, askId: "a b" }, "/document/askId"],
    ["no questions", { ...document, questions: [] }, "/document/questions"],
    ["no pages field", (({ pages: _, ...rest }) => rest)(document), "/document/pages"],
    ["an unknown field", { ...document, items: [] }, "/document/items"],
    [
      "a question without its wording",
      { ...document, questions: [{ id: "a", title: "A" }] },
      "/document/questions/0/wording",
    ],
    [
      "wording 0",
      { ...document, questions: [{ id: "a", wording: 0, title: "A" }] },
      "/document/questions/0/wording",
    ],
    [
      "a question without its title",
      { ...document, questions: [{ id: "a", wording: 1 }] },
      "/document/questions/0/title",
    ],
    [
      "a question title of 201 characters",
      { ...document, questions: [{ id: "a", wording: 1, title: "t".repeat(201) }] },
      "/document/questions/0/title",
    ],
    [
      "a topic of 81 characters",
      { ...document, questions: [{ id: "a", wording: 1, title: "A", topic: "t".repeat(81) }] },
      "/document/questions/0/topic",
    ],
    [
      "an empty topic",
      { ...document, questions: [{ id: "a", wording: 1, title: "A", topic: "" }] },
      "/document/questions/0/topic",
    ],
    [
      "a plain form without its text",
      { ...document, questions: [{ id: "a", wording: 1, title: "A", plain: { options: [] } }] },
      "/document/questions/0/plain/text",
    ],
    [
      "an unknown question field",
      { ...document, questions: [{ id: "a", wording: 1, title: "A", kind: "choice" }] },
      "/document/questions/0/kind",
    ],
    [
      "a page without its revision",
      { ...document, pages: [{ file: "a.html", questions: ["a"] }] },
      "/document/pages/0/rev",
    ],
    [
      "page revision 0",
      { ...document, pages: [{ file: "a.html", rev: 0, questions: ["a"] }] },
      "/document/pages/0/rev",
    ],
    [
      "a page that lists no question",
      { ...document, pages: [{ file: "a.html", rev: 1, questions: [] }] },
      "/document/pages/0/questions",
    ],
    [
      "a page that lists a malformed question ID",
      { ...document, pages: [{ file: "a.html", rev: 1, questions: ["a b"] }] },
      "/document/pages/0/questions/0",
    ],
    [
      "a page file of 256 characters",
      { ...document, pages: [{ file: "f".repeat(256), rev: 1, questions: ["a"] }] },
      "/document/pages/0/file",
    ],
  ])("a board with %s is refused", (_case, doc, path) => {
    const result = validateBoardMessage("toPage", { version, type: "board", document: doc });
    expect(problemPaths(result)).toEqual([path]);
  });

  test("holds at most 100 questions and 50 pages", () => {
    const questions = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ id: `q${index}`, wording: 1, title: "Q" }));
    const pages = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        file: `p${index}.html`,
        rev: 1,
        questions: ["q0"],
      }));
    const board = (doc: object) => ({ version, type: "board", document: { ...document, ...doc } });
    expect(validateBoardMessage("toPage", board({ questions: questions(100) })).ok).toBe(true);
    expect(pagePaths(board({ questions: questions(101) }))).toEqual(["/document/questions"]);
    expect(validateBoardMessage("toPage", board({ pages: pages(50) })).ok).toBe(true);
    expect(pagePaths(board({ pages: pages(51) }))).toEqual(["/document/pages"]);
  });

  test("a page lists at most 100 questions", () => {
    const listed = (count: number) => ({
      ...toPage.board,
      document: {
        ...document,
        pages: [
          {
            file: "a.html",
            rev: 1,
            questions: Array.from({ length: count }, (_, index) => `q${index}`),
          },
        ],
      },
    });
    expect(validateBoardMessage("toPage", listed(100)).ok).toBe(true);
    expect(pagePaths(listed(101))).toEqual(["/document/pages/0/questions"]);
  });
});

describe("state", () => {
  const withQuestions = (questions: unknown) => ({ ...state, questions });
  const withDraft = (change: object) =>
    withQuestions([{ id: "cache", status: "open", draft: { ...draftView, ...change } }]);
  const withAnswer = (change: object) =>
    withQuestions([{ id: "cache", status: "answered", answer: { ...answerView, ...change } }]);

  test.each(["waiting", "partly-answered", "answered", "closed", "discarded"])(
    "the ask state %s validates",
    (name) => {
      expect(validateBoardMessage("toPage", { ...state, state: name }).ok).toBe(true);
    },
  );

  test.each(["open", "answered", "declined", "postponed"])(
    "the question status %s validates",
    (status) => {
      expect(validateBoardMessage("toPage", withQuestions([{ id: "database", status }])).ok).toBe(
        true,
      );
    },
  );

  test("a state with no question, no thread and an empty activity line validates", () => {
    expect(
      validateBoardMessage("toPage", { ...state, questions: [], thread: [], activity: "" }).ok,
    ).toBe(true);
  });

  test("a state may carry the agent's drafted Issue, with its revision", () => {
    const feedback = {
      rev: 2,
      kind: "bug",
      title: "[bug] Send hides",
      body: "## What happened\nx\n",
    };
    expect(validateBoardMessage("toPage", { ...state, feedback }).ok).toBe(true);
    expect(pagePaths({ ...state, feedback: { ...feedback, rev: 0 } })).toEqual(["/feedback/rev"]);
    expect(pagePaths({ ...state, feedback: { ...feedback, kind: "idea" } })).toEqual([
      "/feedback/kind",
    ]);
    expect(pagePaths({ ...state, feedback: { ...feedback, link: "x" } })).toEqual([
      "/feedback/link",
    ]);
    expect(pagePaths({ ...state, feedback: { ...feedback, body: "b".repeat(8_001) } })).toEqual([
      "/feedback/body",
    ]);
  });

  test("a declined question carries an optional reason", () => {
    for (const declined of [{}, { reason: "Not now." }]) {
      expect(
        validateBoardMessage("toPage", withQuestions([{ id: "a", status: "declined", declined }]))
          .ok,
      ).toBe(true);
    }
    expect(
      pagePaths(withQuestions([{ id: "a", status: "declined", declined: { reason: "" } }])),
    ).toEqual(["/questions/0/declined/reason"]);
    expect(
      pagePaths(
        withQuestions([{ id: "a", status: "declined", declined: { reason: "r".repeat(501) } }]),
      ),
    ).toEqual(["/questions/0/declined/reason"]);
    expect(
      pagePaths(withQuestions([{ id: "a", status: "declined", declined: { who: "P" } }])),
    ).toEqual(["/questions/0/declined/who"]);
  });

  test.each([
    ["no ask state", (({ state: _, ...rest }) => rest)(state), "/state"],
    ["an ask state the protocol does not define", { ...state, state: "unknown" }, "/state"],
    ["no questions", (({ questions: _, ...rest }) => rest)(state), "/questions"],
    ["no thread", (({ thread: _, ...rest }) => rest)(state), "/thread"],
    ["no activity", (({ activity: _, ...rest }) => rest)(state), "/activity"],
    ["an activity of 121 characters", { ...state, activity: "a".repeat(121) }, "/activity"],
    ["items, which the old model had", { ...state, items: [] }, "/items"],
    [
      "a question state it does not define",
      withQuestions([{ id: "a", status: "seen" }]),
      "/questions/0/status",
    ],
    ["a question without its status", withQuestions([{ id: "a" }]), "/questions/0/status"],
    ["a question without its ID", withQuestions([{ status: "open" }]), "/questions/0/id"],
    [
      "an item ID instead of a question ID",
      withQuestions([{ itemId: "a", status: "open" }]),
      "/questions/0/itemId",
    ],
    [
      "a revision on a question",
      withQuestions([{ id: "a", status: "open", rev: 1 }]),
      "/questions/0/rev",
    ],
  ])("a state with %s is refused, naming the field", (_case, message, path) => {
    expect(pagePaths(message)).toContain(path);
  });

  test("holds at most 100 questions", () => {
    const some = (count: number) =>
      withQuestions(
        Array.from({ length: count }, (_, index) => ({ id: `q${index}`, status: "open" })),
      );
    expect(validateBoardMessage("toPage", some(100)).ok).toBe(true);
    expect(pagePaths(some(101))).toEqual(["/questions"]);
  });

  describe("an answer the session holds", () => {
    test.each(["page", "plain", "terminal"])("from the source %s validates", (source) => {
      expect(validateBoardMessage("toPage", withAnswer({ source })).ok).toBe(true);
    });

    test("carries any JSON value, and a plain or terminal answer names no page", () => {
      for (const value of [null, true, 0, "Yes", ["a"], { choice: ["a"] }]) {
        expect(validateBoardMessage("toPage", withAnswer({ value })).ok).toBe(true);
      }
      const { page: _, ...noPage } = answerView;
      expect(validateBoardMessage("toPage", withAnswer({ ...noPage, source: "terminal" })).ok).toBe(
        true,
      );
    });

    test.each([
      ["a source it does not define", { source: "voice" }, "/questions/0/answer/source"],
      ["an empty summary", { summary: "" }, "/questions/0/answer/summary"],
      ["a summary of 201 characters", { summary: "s".repeat(201) }, "/questions/0/answer/summary"],
      ["delivered that is not a flag", { delivered: "yes" }, "/questions/0/answer/delivered"],
      ["a page without its revision", { page: { file: "a.html" } }, "/questions/0/answer/page/rev"],
      ["an unknown field", { who: "Paola Greco" }, "/questions/0/answer/who"],
    ])("an answer with %s is refused, naming the field", (_case, change, path) => {
      expect(pagePaths(withAnswer(change))).toEqual([path]);
    });

    test.each(["value", "summary", "source", "delivered"])(
      "an answer without %s is refused",
      (field) => {
        const { [field as keyof typeof answerView]: _, ...rest } = answerView;
        expect(pagePaths(withQuestions([{ id: "a", status: "answered", answer: rest }]))).toEqual([
          `/questions/0/answer/${field}`,
        ]);
      },
    );

    test("a summary of 200 characters validates", () => {
      expect(validateBoardMessage("toPage", withAnswer({ summary: "s".repeat(200) })).ok).toBe(
        true,
      );
    });
  });

  describe("a draft the shell shows", () => {
    test("is numbered, with its value and summary, from the page or the plain form", () => {
      expect(validateBoardMessage("toPage", withDraft({})).ok).toBe(true);
      const { page: _, ...plain } = draftView;
      expect(validateBoardMessage("toPage", withDraft({ ...plain, source: "plain" })).ok).toBe(
        true,
      );
    });

    test("may be outdated, which is only ever true", () => {
      expect(validateBoardMessage("toPage", withDraft({ outdated: true })).ok).toBe(true);
      expect(pagePaths(withDraft({ outdated: false }))).toEqual(["/questions/0/draft/outdated"]);
    });

    test("a draft whose value is null validates: the host holds none then, but the shape allows it", () => {
      expect(validateBoardMessage("toPage", withDraft({ value: null })).ok).toBe(true);
    });

    test.each([
      ["draft number 0", { number: 0 }, "/questions/0/draft/number"],
      ["a fractional draft number", { number: 1.5 }, "/questions/0/draft/number"],
      [
        "terminal as its source: only a page or the form makes a draft",
        { source: "terminal" },
        "/questions/0/draft/source",
      ],
      ["an empty summary", { summary: "" }, "/questions/0/draft/summary"],
      ["a summary of 201 characters", { summary: "s".repeat(201) }, "/questions/0/draft/summary"],
      ["a page revision of 0", { page: { ...page, rev: 0 } }, "/questions/0/draft/page/rev"],
      ["an unknown field", { delivered: false }, "/questions/0/draft/delivered"],
    ])("a draft with %s is refused, naming the field", (_case, change, path) => {
      expect(pagePaths(withDraft(change))).toEqual([path]);
    });

    test.each(["number", "value", "summary", "source"])(
      "a draft without %s is refused",
      (field) => {
        const { [field as keyof typeof draftView]: _, ...rest } = draftView;
        expect(pagePaths(withQuestions([{ id: "a", status: "open", draft: rest }]))).toEqual([
          `/questions/0/draft/${field}`,
        ]);
      },
    );
  });

  describe("the thread", () => {
    const withThread = (entries: unknown) => ({ ...state, thread: entries });
    const entry = thread[0];

    test("holds the user's messages with their cursor and read flag, and the agent's replies with the cursor they answer", () => {
      expect(validateBoardMessage("toPage", state).ok).toBe(true);
    });

    test("an entry may name a question, be a change request, or be the agent's closing", () => {
      const entries = [
        { ...entry, questionId: "database", change: true },
        { from: "agent", text: "Closing.", when, closing: true },
      ];
      expect(validateBoardMessage("toPage", withThread(entries)).ok).toBe(true);
    });

    test.each([
      ["a sender it does not define", { ...entry, from: "system" }, "/thread/0/from"],
      ["no text", (({ text: _, ...rest }) => rest)(entry), "/thread/0/text"],
      ["an empty text", { ...entry, text: "" }, "/thread/0/text"],
      ["a text of 2,001 characters", { ...entry, text: "t".repeat(2_001) }, "/thread/0/text"],
      ["no time", (({ when: _, ...rest }) => rest)(entry), "/thread/0/when"],
      ["a malformed cursor", { ...entry, cursor: "4" }, "/thread/0/cursor"],
      ["a malformed reply target", { ...entry, to: "4" }, "/thread/0/to"],
      ["read that is not a flag", { ...entry, read: "yes" }, "/thread/0/read"],
      ["change false", { ...entry, change: false }, "/thread/0/change"],
      ["closing false", { ...entry, closing: false }, "/thread/0/closing"],
      ["a malformed question ID", { ...entry, questionId: "a b" }, "/thread/0/questionId"],
      ["an unknown field", { ...entry, urgent: true }, "/thread/0/urgent"],
    ])("an entry with %s is refused, naming the field", (_case, bad, path) => {
      expect(pagePaths(withThread([bad]))).toEqual([path]);
    });

    test("an entry's text of 2,000 characters validates", () => {
      expect(
        validateBoardMessage("toPage", withThread([{ ...entry, text: "t".repeat(2_000) }])).ok,
      ).toBe(true);
    });

    test("holds the latest 50 messages, no more", () => {
      const some = (count: number) => withThread(Array.from({ length: count }, () => entry));
      expect(validateBoardMessage("toPage", some(THREAD_WINDOW)).ok).toBe(true);
      expect(pagePaths(some(THREAD_WINDOW + 1))).toEqual(["/thread"]);
    });

    test.each([
      "2026-13-29T09:41:27Z",
      "2026-10-32T09:41:27Z",
      "2026-10-29T24:00:00Z",
      "2026-10-29T09:41:60Z",
      "2026-10-29t09:41:27z",
    ])("a time out of range, %s, is refused", (bad) => {
      expect(pagePaths(withThread([{ ...entry, when: bad }]))).toEqual(["/thread/0/when"]);
    });

    test("a time with a fraction of a second validates", () => {
      const fraction = { ...entry, when: "2026-10-29T09:41:27.123Z" };
      expect(validateBoardMessage("toPage", withThread([fraction])).ok).toBe(true);
    });
  });

  describe("the closing", () => {
    const closing = { by: "user", reason: "Enough for today.", discardedDrafts: 2 };

    test.each(["user", "agent", "askstage"])("closed by %s validates", (by) => {
      expect(validateBoardMessage("toPage", { ...state, closed: { ...closing, by } }).ok).toBe(
        true,
      );
    });

    test("its reason is optional, and the count of discarded drafts may be 0", () => {
      expect(
        validateBoardMessage("toPage", { ...state, closed: { by: "user", discardedDrafts: 0 } }).ok,
      ).toBe(true);
    });

    test.each([
      ["a closer it does not define", { ...closing, by: "timeout" }, "/closed/by"],
      ["no closer", (({ by: _, ...rest }) => rest)(closing), "/closed/by"],
      ["no count", (({ discardedDrafts: _, ...rest }) => rest)(closing), "/closed/discardedDrafts"],
      ["a negative count", { ...closing, discardedDrafts: -1 }, "/closed/discardedDrafts"],
      ["a fractional count", { ...closing, discardedDrafts: 1.5 }, "/closed/discardedDrafts"],
      ["an empty reason", { ...closing, reason: "" }, "/closed/reason"],
      ["a reason of 501 characters", { ...closing, reason: "r".repeat(501) }, "/closed/reason"],
      ["an unknown field", { ...closing, who: "P" }, "/closed/who"],
    ])("a closing with %s is refused, naming the field", (_case, bad, path) => {
      expect(pagePaths({ ...state, closed: bad })).toEqual([path]);
    });

    test("a reason of 500 characters validates", () => {
      const long = { ...closing, reason: "r".repeat(500) };
      expect(validateBoardMessage("toPage", { ...state, closed: long }).ok).toBe(true);
    });
  });
});

describe("issued", () => {
  test.each([
    ["no file", (({ file: _, ...rest }) => rest)(toPage.issued), "/file"],
    ["no revision", (({ rev: _, ...rest }) => rest)(toPage.issued), "/rev"],
    ["revision 0", { ...toPage.issued, rev: 0 }, "/rev"],
    ["no path", (({ path: _, ...rest }) => rest)(toPage.issued), "/path"],
    ["a path of 21 characters", { ...toPage.issued, path: `/p/${"a".repeat(21)}` }, "/path"],
    ["a path of 23 characters", { ...toPage.issued, path: `/p/${"a".repeat(23)}` }, "/path"],
    [
      "a path with a character out of the alphabet",
      { ...toPage.issued, path: `/p/${"a".repeat(21)}.` },
      "/path",
    ],
    ["a path on another prefix", { ...toPage.issued, path: `/b/${"a".repeat(22)}` }, "/path"],
    ["a path that is not anchored", { ...toPage.issued, path: `x/p/${"a".repeat(22)}` }, "/path"],
    ["a path with a query", { ...toPage.issued, path: `/p/${"a".repeat(22)}?t=1` }, "/path"],
    ["an unknown field", { ...toPage.issued, token }, "/token"],
  ])("a ticket address with %s is refused, naming the field", (_case, message, path) => {
    expect(pagePaths(message)).toEqual([path]);
  });

  test("a path of 22 characters from the URL-safe alphabet validates", () => {
    const path = `/p/${"aZ09_-".repeat(4).slice(0, 22)}`;
    expect(validateBoardMessage("toPage", { ...toPage.issued, path }).ok).toBe(true);
  });
});

describe("done", () => {
  test("a done may name the questions a send sent, 1 to 100", () => {
    const { sent: _, ...bare } = toPage.done;
    expect(validateBoardMessage("toPage", bare).ok).toBe(true);
    const sent = (count: number) => Array.from({ length: count }, (_, index) => `q${index}`);
    expect(validateBoardMessage("toPage", { ...toPage.done, sent: sent(100) }).ok).toBe(true);
    expect(pagePaths({ ...toPage.done, sent: sent(101) })).toEqual(["/sent"]);
    expect(pagePaths({ ...toPage.done, sent: [] })).toEqual(["/sent"]);
    expect(pagePaths({ ...toPage.done, sent: ["a b"] })).toEqual(["/sent/0"]);
    expect(pagePaths({ ...toPage.done, sent: "database" })).toEqual(["/sent"]);
    expect(pagePaths({ ...toPage.done, urgent: true })).toEqual(["/urgent"]);
  });
});

describe("refused", () => {
  const reasons = [
    "token",
    "version",
    "schema",
    "unknown-question",
    "unknown-page",
    "locked",
    "closed",
    "outdated-question",
    "outdated-page",
    "summary",
    "not-json",
    "too-deep",
    "too-large",
    "value",
    "no-draft",
    "stale",
    "repeated",
    "text",
    "reason",
    "change-needs-question",
    "too-many-tickets",
    // Minor 1.2.
    "invalid",
    // Minor 1.3: links (Issue #82).
    "unknown-link",
    "link-missing",
    "link-too-large",
    "link-not-text",
    "link-kind",
    "not-local",
    "no-opener",
    "open-failed",
    "open-busy",
    "link-name",
    // Minor 1.4: what a document names (Issue #124).
    "link-not-named",
    "link-target",
    "link-picture",
    "link-busy",
    // Issue #196: an iWork file that is no ZIP archive.
    "link-not-iwork",
    // Minor 1.5: showing a saved session picture (Issue #92).
    "unknown-picture",
    "picture-missing",
    // Minor 1.9: the Send's note (Issue #231).
    "note",
  ];

  test.each(reasons)("a refusal for the reason %s validates", (reason) => {
    expect(validateBoardMessage("toPage", { ...toPage.refused, reason }).ok).toBe(true);
  });

  test.each(["unknown-item", "stale-rev", "not-open", "rude"])(
    "a refusal for the reason %s, which the protocol does not define, is refused",
    (reason) => {
      expect(pagePaths({ ...toPage.refused, reason })).toEqual(["/reason"]);
    },
  );

  test("a refusal of a message that has no id, such as connect, names none", () => {
    const { id: _, ...unnamed } = toPage.refused;
    expect(validateBoardMessage("toPage", unnamed).ok).toBe(true);
    expect(pagePaths({ ...toPage.refused, id: 0 })).toEqual(["/id"]);
    expect(pagePaths({ ...toPage.refused, id: MAX_ID + 1 })).toEqual(["/id"]);
    expect(validateBoardMessage("toPage", { ...toPage.refused, id: MAX_ID }).ok).toBe(true);
  });

  test("a refusal without its reason or its detail is refused", () => {
    const { detail: _d, ...noDetail } = toPage.refused;
    expect(pagePaths(noDetail)).toEqual(["/detail"]);
    const { reason: _r, ...noReason } = toPage.refused;
    expect(pagePaths(noReason)).toEqual(["/reason"]);
  });

  test("a refusal's detail is at most 1,000 characters", () => {
    expect(
      validateBoardMessage("toPage", { ...toPage.refused, detail: "x".repeat(1_000) }).ok,
    ).toBe(true);
    expect(pagePaths({ ...toPage.refused, detail: "x".repeat(1_001) })).toEqual(["/detail"]);
  });

  test("a refusal names no question: its reason and detail say which check failed", () => {
    expect(pagePaths({ ...toPage.refused, questionId: "database" })).toEqual(["/questionId"]);
    expect(pagePaths({ ...toPage.refused, itemId: "database" })).toEqual(["/itemId"]);
  });
});

describe("closed, discarded and moved", () => {
  test.each(["user", "agent", "askstage"])("closed by %s validates", (by) => {
    expect(validateBoardMessage("toPage", { ...toPage.closed, by }).ok).toBe(true);
  });

  test("closed needs its closer, whose reason is optional and at most 500 characters", () => {
    const { by: _, ...noBy } = toPage.closed;
    expect(pagePaths(noBy)).toEqual(["/by"]);
    expect(pagePaths({ ...toPage.closed, by: "timeout" })).toEqual(["/by"]);
    const { reason: _r, ...noReason } = toPage.closed;
    expect(validateBoardMessage("toPage", noReason).ok).toBe(true);
    expect(validateBoardMessage("toPage", { ...noReason, reason: "r".repeat(500) }).ok).toBe(true);
    expect(pagePaths({ ...noReason, reason: "r".repeat(501) })).toEqual(["/reason"]);
    expect(pagePaths({ ...noReason, reason: "" })).toEqual(["/reason"]);
  });

  test("closed names its closer in by, and its reason is free text", () => {
    expect(validateBoardMessage("toPage", { ...toPage.closed, reason: "agent-finished" }).ok).toBe(
      true,
    );
    expect(pagePaths({ ...toPage.closed, by: "agent-finished" })).toEqual(["/by"]);
  });

  test.each(["session-exit", "board-closed"])("discarded for the reason %s validates", (reason) => {
    expect(validateBoardMessage("toPage", { ...toPage.discarded, reason }).ok).toBe(true);
  });

  test("a discard reason the protocol does not define, or none, is refused", () => {
    expect(pagePaths({ ...toPage.discarded, reason: "timeout" })).toEqual(["/reason"]);
    expect(pagePaths({ version, type: "discarded" })).toEqual(["/reason"]);
  });

  test("moved holds nothing but its type and version", () => {
    expect(pagePaths({ ...toPage.moved, reason: "tab" })).toEqual(["/reason"]);
  });
});

describe("what the protocol refuses before its schema", () => {
  test("a message the protocol does not define for that direction is refused at its type", () => {
    for (const [direction, message] of [
      ["toHost", { version, type: "telemetry", questionId: "database" }],
      ["toHost", toPage.moved],
      ["toHost", toPage.state],
      ["toHost", toPage.done],
      ["toPage", toHost.send],
      ["toPage", toHost.draft],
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

describe("links (minor 1.3)", () => {
  const web = { key: 1, name: "At-least-once delivery", kind: "web", url: "https://example.com/a" };
  const md = { key: 2, name: "Requirements", kind: "markdown", file: "docs/requirements.md" };
  const doc = { key: 3, name: "Figures", kind: "document", file: "docs/figures.xlsx" };
  const board = (links: unknown, questionLinks?: unknown) => ({
    ...toPage.board,
    document: {
      ...toPage.board.document,
      ...(links === undefined ? {} : { links }),
      questions: [
        {
          ...toPage.board.document.questions[0],
          ...(questionLinks === undefined ? {} : { links: questionLinks }),
        },
        ...toPage.board.document.questions.slice(1),
      ],
    },
  });

  test("the protocol is at 1.10: the opening state's update came with 1.10, the send's note with 1.9; links came with 1.3, what a document names with 1.4, showing a saved picture with 1.5, the opening state's activation with 1.6, the link kind source with 1.7, a chat message about a file with 1.8", () => {
    expect(BOARD_PROTOCOL_VERSION).toBe("1.10");
  });

  test("the opening state may carry `update`: current, or newer with a plain version, and nothing else (1.10)", () => {
    const ok = (update: unknown) =>
      validateBoardMessage("toPage", { ...state, update } as never).ok;
    expect(ok({ status: "current" })).toBe(true);
    expect(ok({ status: "newer", version: "1.5.0" })).toBe(true);
    // An older session process sends none; a state without the field stays valid.
    expect(validateBoardMessage("toPage", state as never).ok).toBe(true);
    expect(ok({ status: "newer" })).toBe(false);
    expect(ok({ status: "current", version: "1.5.0" })).toBe(false);
    expect(ok({ status: "newer", version: "1.5" })).toBe(false);
    expect(ok({ status: "newer", version: "1.5.0-rc.1" })).toBe(false);
    expect(ok({ status: "newer", version: "<b>1.5.0</b>" })).toBe(false);
    expect(ok({ status: "unknown" })).toBe(false);
    expect(ok("newer")).toBe(false);
  });

  test("the opening state may carry `activation`, a boolean and nothing else (1.6)", () => {
    expect(validateBoardMessage("toPage", { ...state, activation: false }).ok).toBe(true);
    expect(validateBoardMessage("toPage", { ...state, activation: "no" }).ok).toBe(false);
  });

  test("F1: the board's document carries the links of the ask and of each question, each with its key, kind and target", () => {
    expect(validateBoardMessage("toPage", board([md, web], [doc, web]) as never).ok).toBe(true);
    expect(validateBoardMessage("toPage", board([]) as never).ok).toBe(true);
    expect(validateBoardMessage("toPage", board(undefined) as never).ok).toBe(true);
  });

  test.each([
    ["a link with no key", { ...web, key: undefined }, "/document/links/0/key"],
    ["a key of 0", { ...web, key: 0 }, "/document/links/0/key"],
    ["a key that is a fraction", { ...web, key: 1.5 }, "/document/links/0/key"],
    ["a link with no kind", { ...web, kind: undefined }, "/document/links/0/kind"],
    ["a kind the protocol does not define", { ...web, kind: "video" }, "/document/links/0/kind"],
    ["a link with no name", { ...web, name: undefined }, "/document/links/0/name"],
    ["a name of 121 characters", { ...web, name: "n".repeat(121) }, "/document/links/0/name"],
    ["an address of 2,001 characters", { ...web, url: "h".repeat(2_001) }, "/document/links/0/url"],
    ["a path of 513 characters", { ...md, file: "f".repeat(513) }, "/document/links/0/file"],
    ["a field it does not define", { ...web, title: "x" }, "/document/links/0/title"],
  ])("F1: %s is refused, naming the field", (_case, link, path) => {
    expect(problemPaths(validateBoardMessage("toPage", board([link]) as never))).toEqual([path]);
  });

  test("F1: at most 20 links on the ask and 10 on a question", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, at) => ({ ...web, key: at + 1 }));
    expect(validateBoardMessage("toPage", board(many(20), many(10)) as never).ok).toBe(true);
    expect(problemPaths(validateBoardMessage("toPage", board(many(21)) as never))).toEqual([
      "/document/links",
    ]);
    expect(
      problemPaths(validateBoardMessage("toPage", board(undefined, many(11)) as never)),
    ).toEqual(["/document/questions/0/links"]);
  });

  test("the read and open requests name a link by its key, never a path or an address", () => {
    for (const type of ["read", "open"] as const) {
      const request = toHost[type];
      expect(validateBoardMessage("toHost", request).ok).toBe(true);
      expect(hostPaths({ ...request, key: 0 })).toEqual(["/key"]);
      expect(hostPaths({ ...request, key: "3" })).toEqual(["/key"]);
      expect(hostPaths({ ...request, key: MAX_ID + 1 })).toEqual(["/key"]);
      expect(validateBoardMessage("toHost", { ...request, key: MAX_ID }).ok).toBe(true);
      const { key: _, ...bare } = request;
      expect(hostPaths(bare)).toEqual(["/key"]);
      expect(hostPaths({ ...request, file: "docs/a.md" })).toEqual(["/file"]);
      expect(hostPaths({ ...request, url: "https://example.com/" })).toEqual(["/url"]);
      expect(hostPaths({ ...request, path: "/etc/hosts" })).toEqual(["/path"]);
    }
  });

  test("the document message carries the text and the key of the request it answers", () => {
    expect(validateBoardMessage("toPage", toPage.document).ok).toBe(true);
    expect(validateBoardMessage("toPage", { ...toPage.document, text: "" }).ok).toBe(true);
    expect(pagePaths({ ...toPage.document, text: 3 })).toEqual(["/text"]);
    const { text: _t, ...noText } = toPage.document;
    expect(pagePaths(noText)).toEqual(["/text"]);
    const { key: _k, ...noKey } = toPage.document;
    expect(pagePaths(noKey)).toEqual(["/key"]);
    const { id: _i, ...noId } = toPage.document;
    expect(pagePaths(noId)).toEqual(["/id"]);
    expect(pagePaths({ ...toPage.document, path: "docs/a.md" })).toEqual(["/path"]);
  });

  test("the text of a file of 512 KiB fits the message: 524,288 characters, and no more", () => {
    const text = "a".repeat(512 * 1024);
    expect(validateBoardMessage("toPage", { ...toPage.document, text }).ok).toBe(true);
    expect(pagePaths({ ...toPage.document, text: `${text}a` })).toEqual(["/text"]);
  });
});

describe("what a document names (minor 1.4, Issue #124)", () => {
  const LIMITS = { depth: 8, target: 1024 } as const;
  const read = { ...toHost.read, via: ["plan.md", "../notes/risks.md"] };

  test("`read` takes an optional `via` of 1 to 8 targets", () => {
    expect(validateBoardMessage("toHost", toHost.read).ok).toBe(true);
    expect(validateBoardMessage("toHost", read).ok).toBe(true);
    const via = (count: number) => Array.from({ length: count }, (_, at) => `d${at}.md`);
    expect(validateBoardMessage("toHost", { ...read, via: via(LIMITS.depth) }).ok).toBe(true);
    expect(hostPaths({ ...read, via: via(LIMITS.depth + 1) })).toEqual(["/via"]);
    expect(hostPaths({ ...read, via: [] })).toEqual(["/via"]);
    expect(hostPaths({ ...read, via: "plan.md" })).toEqual(["/via"]);
    expect(hostPaths({ ...read, via: [3] })).toEqual(["/via/0"]);
    expect(hostPaths({ ...read, via: [""] })).toEqual(["/via/0"]);
  });

  test("a target is 1 to 1,024 characters, counted as code points", () => {
    const target = (text: string) => ({ ...read, via: [text] });
    expect(validateBoardMessage("toHost", target("a".repeat(LIMITS.target))).ok).toBe(true);
    expect(hostPaths(target("a".repeat(LIMITS.target + 1)))).toEqual(["/via/0"]);
    expect(validateBoardMessage("toHost", target("\u{1F600}".repeat(LIMITS.target))).ok).toBe(true);
    expect(hostPaths(target("\u{1F600}".repeat(LIMITS.target + 1)))).toEqual(["/via/0"]);
  });

  test("`open` takes no `via` and no `target`: the opener is asked for a declared link's own file only", () => {
    expect(hostPaths({ ...toHost.open, via: ["x.md"] })).toEqual(["/via"]);
    expect(hostPaths({ ...toHost.open, target: "x.md" })).toEqual(["/target"]);
  });

  test("`read` takes no other field", () => {
    expect(hostPaths({ ...read, target: "x.md" })).toEqual(["/target"]);
    expect(hostPaths({ ...read, file: "x.md" })).toEqual(["/file"]);
  });

  test("the `document` message may name the file it answers with", () => {
    expect(validateBoardMessage("toPage", { ...toPage.document, file: "notes/risks.md" }).ok).toBe(
      true,
    );
    expect(pagePaths({ ...toPage.document, file: "" })).toEqual(["/file"]);
    expect(pagePaths({ ...toPage.document, file: "f".repeat(513) })).toEqual(["/file"]);
    expect(pagePaths({ ...toPage.document, file: 3 })).toEqual(["/file"]);
  });

  test("the `picture` request names a link, an optional way and a target", () => {
    const request = toHost.picture;
    expect(validateBoardMessage("toHost", request).ok).toBe(true);
    const { via: _via, ...bare } = request;
    expect(validateBoardMessage("toHost", bare).ok).toBe(true);
    const { target: _target, ...noTarget } = request;
    expect(hostPaths(noTarget)).toEqual(["/target"]);
    const { key: _key, ...noKey } = request;
    expect(hostPaths(noKey)).toEqual(["/key"]);
    const { id: _id, ...noId } = request;
    expect(hostPaths(noId)).toEqual(["/id"]);
    expect(hostPaths({ ...request, key: 0 })).toEqual(["/key"]);
    expect(hostPaths({ ...request, target: "" })).toEqual(["/target"]);
    expect(hostPaths({ ...request, target: "a".repeat(LIMITS.target + 1) })).toEqual(["/target"]);
    expect(validateBoardMessage("toHost", { ...request, target: "a".repeat(1024) }).ok).toBe(true);
    expect(hostPaths({ ...request, via: [] })).toEqual(["/via"]);
    expect(hostPaths({ ...request, via: Array.from({ length: 9 }, () => "a.md") })).toEqual([
      "/via",
    ]);
    expect(hostPaths({ ...request, path: "img/flow.png" })).toEqual(["/path"]);
  });

  test("the largest `picture` request fits what the shell may send", () => {
    // Nine targets of 1,024 characters, each one a control character JSON writes as six bytes, is
    // more than any real request holds; the largest valid one is eight in `via` and one target.
    const text = "\u0001".repeat(LIMITS.target);
    const largest = { ...toHost.picture, via: Array(LIMITS.depth).fill(text), target: text };
    expect(validateBoardMessage("toHost", largest).ok).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(largest)).length).toBeLessThanOrEqual(
      BOARD_MESSAGE_MAX_BYTES,
    );
  });

  test("the `picture` message carries the media type and the bytes in base64", () => {
    expect(validateBoardMessage("toPage", toPage.picture).ok).toBe(true);
    for (const mime of ["image/png", "image/jpeg", "image/gif", "image/webp"]) {
      expect(validateBoardMessage("toPage", { ...toPage.picture, mime }).ok).toBe(true);
    }
    for (const mime of ["image/svg+xml", "text/html", "image/bmp", "", "PNG"]) {
      expect(pagePaths({ ...toPage.picture, mime })).toEqual(["/mime"]);
    }
    expect(pagePaths({ ...toPage.picture, data: 3 })).toEqual(["/data"]);
    expect(pagePaths({ ...toPage.picture, data: "not base64!" })).toEqual(["/data"]);
    const { mime: _m, ...noMime } = toPage.picture;
    expect(pagePaths(noMime)).toEqual(["/mime"]);
    const { data: _d, ...noData } = toPage.picture;
    expect(pagePaths(noData)).toEqual(["/data"]);
    expect(pagePaths({ ...toPage.picture, text: "x" })).toEqual(["/text"]);
  });

  test("the `picture` message says the picture's size: whole numbers, 1 to 8,192 on a side", () => {
    expect(validateBoardMessage("toPage", { ...toPage.picture, width: 8192, height: 1 }).ok).toBe(
      true,
    );
    expect(validateBoardMessage("toPage", { ...toPage.picture, width: 1, height: 8192 }).ok).toBe(
      true,
    );
    for (const bad of [0, 8193, -1, 1.5, "3", null]) {
      expect(pagePaths({ ...toPage.picture, width: bad })).toEqual(["/width"]);
      expect(pagePaths({ ...toPage.picture, height: bad })).toEqual(["/height"]);
    }
    const { width: _w, ...noWidth } = toPage.picture;
    expect(pagePaths(noWidth)).toEqual(["/width"]);
    const { height: _h, ...noHeight } = toPage.picture;
    expect(pagePaths(noHeight)).toEqual(["/height"]);
  });

  test("a picture of 2 MiB fits the message, one byte more does not", () => {
    const encoded = (bytes: number) => Buffer.alloc(bytes, 7).toString("base64");
    expect(
      validateBoardMessage("toPage", { ...toPage.picture, data: encoded(2 * 1024 * 1024) }).ok,
    ).toBe(true);
    expect(pagePaths({ ...toPage.picture, data: encoded(2 * 1024 * 1024 + 3) })).toEqual(["/data"]);
  });

  test("a 1.3 `read` without `via` is a 1.4 `read`", () => {
    expect(validateBoardMessage("toHost", { ...toHost.read, version: "1.3" }).ok).toBe(true);
  });
});

describe("showing a saved session picture (minor 1.5, Issue #92)", () => {
  test("the `reveal` request names a picture by its number and nothing else", () => {
    const request = toHost.reveal;
    expect(validateBoardMessage("toHost", request).ok).toBe(true);
    expect(validateBoardMessage("toHost", { ...request, picture: MAX_ID }).ok).toBe(true);
    expect(hostPaths({ ...request, picture: 0 })).toEqual(["/picture"]);
    expect(hostPaths({ ...request, picture: "2" })).toEqual(["/picture"]);
    expect(hostPaths({ ...request, picture: 1.5 })).toEqual(["/picture"]);
    expect(hostPaths({ ...request, picture: MAX_ID + 1 })).toEqual(["/picture"]);
    const { picture: _, ...bare } = request;
    expect(hostPaths(bare)).toEqual(["/picture"]);
  });

  test("no path, file, address, key or way rides on it", () => {
    const request = toHost.reveal;
    for (const field of ["path", "file", "url", "key", "via", "target", "folder"]) {
      expect(hostPaths({ ...request, [field]: "x" })).toEqual([`/${field}`]);
    }
  });

  test("the version is checked as for every request", () => {
    expect(validateBoardMessage("toHost", { ...toHost.reveal, version: "2.0" }).ok).toBe(false);
  });
});
