import { describe, expect, test } from "bun:test";
import { pagePath, REFUSAL_DETAIL_MAX_CHARS, type StateMessage } from "@askstage/contract";
import { validateBoardMessage } from "@askstage/contract/validate";
import {
  boardMessage,
  closedMessage,
  cutDetail,
  discardedMessage,
  doneMessage,
  issuedMessage,
  MOVED,
  problemsDetail,
  refusedMessage,
  stateMessage,
} from "../../src/board-host/messages.ts";
import { type OpenView, plainView } from "./fake-core.ts";
import { freeRange, PAGE_FILE, PLAIN, plainValue, startHost, version } from "./helpers.ts";

// The messages board-host sends: built from what ask-core shows of an ask, each one the board
// protocol accepts, with a refusal's detail cut to the contract's limit.

const accepted = (message: unknown) => validateBoardMessage("toPage", message).ok;

describe("the state message", () => {
  test("carries the agent's drafted Issue as ask-core holds it", () => {
    const feedback = {
      rev: 2,
      kind: "feedback",
      title: "[feedback] A key to send",
      body: "## What I would change, and why\nA key.\n",
    } as const;
    const message = stateMessage({ ...plainView, status: { ...plainView.status, feedback } });
    expect((message as StateMessage).feedback).toEqual(feedback);
    expect(accepted(message)).toBe(true);
  });

  test("carries the ask's state, every question's, the thread, the activity and the closing, as ask-core shows them", () => {
    const view: OpenView = {
      ...plainView,
      state: "closed",
      closed: "agent",
      status: {
        ...plainView.status,
        state: "closed",
        questions: [
          {
            id: "a",
            status: "answered",
            answer: {
              value: plainValue("postgres"),
              summary: "PostgreSQL",
              source: "plain",
              delivered: true,
            },
          },
          { id: "b", status: "declined", declined: { reason: "Not needed" } },
          {
            id: "c",
            status: "open",
            draft: {
              number: 3,
              value: "at-least-once",
              summary: "At least once",
              source: "page",
              page: { file: PAGE_FILE, rev: 1 },
              outdated: true,
            },
          },
          { id: "d", status: "postponed" },
        ],
        thread: [
          {
            from: "user",
            text: "Why this one?",
            when: "2026-11-08T09:30:00Z",
            questionId: "a",
            cursor: "k3x9.2",
            read: false,
          },
          { from: "agent", text: "Because.", when: "2026-11-08T09:31:00Z", to: "k3x9.2" },
          { from: "agent", text: "Settled.", when: "2026-11-08T09:32:00Z", closing: true },
        ],
        activity: "Reading the answers",
        closed: { by: "agent", reason: "Settled.", discardedDrafts: 1 },
      },
    };
    const message = stateMessage(view);
    expect(message).toEqual({ version, type: "state", ...view.status });
    expect(accepted(message)).toBe(true);
  });

  test("a question with no answer carries no answer, draft or decline field", () => {
    const message = stateMessage(plainView) as StateMessage;
    expect(message.questions[0]).toEqual({ id: PLAIN.questionId, status: "open" });
    expect(message.closed).toBeUndefined();
  });

  test("an answer the agent has not read is not delivered, as the real core shows it", async () => {
    const fixture = startHost({ ports: await freeRange(1) });
    try {
      const { askId } = await fixture.ask(PLAIN.askId);
      const value = plainValue("sqlite");
      const drafted = fixture.core.shellCommand(askId, {
        kind: "draft",
        questionId: PLAIN.questionId,
        wording: 1,
        value,
        summary: "SQLite",
      });
      expect(drafted.ok).toBe(true);
      const sent = fixture.core.shellCommand(askId, {
        kind: "send",
        answers: [{ questionId: PLAIN.questionId, draft: 1 }],
      });
      expect(sent).toMatchObject({ ok: true, sent: [PLAIN.questionId] });
      const answered = fixture.core.board(askId);
      if (answered === undefined || answered.state === "discarded") throw new Error("no board");
      const message = stateMessage(answered) as StateMessage;
      expect(message.state).toBe("answered");
      expect(message.questions).toMatchObject([
        { id: PLAIN.questionId, status: "answered", answer: { value, delivered: false } },
      ]);
      expect(accepted(message)).toBe(true);
    } finally {
      await fixture.host.close();
    }
  });
});

describe("the other messages", () => {
  test("the board message carries the ask's document", () => {
    const message = boardMessage(plainView);
    expect(message).toEqual({ version, type: "board", document: plainView.document });
    expect(accepted(message)).toBe(true);
  });

  test("moved, closed and discarded name their type, version, who closed and the reason only", () => {
    expect(MOVED).toEqual({ version, type: "moved" });
    expect(closedMessage({ by: "askstage" })).toEqual({ version, type: "closed", by: "askstage" });
    expect(closedMessage({ by: "agent", reason: "Settled." })).toEqual({
      version,
      type: "closed",
      by: "agent",
      reason: "Settled.",
    });
    expect(discardedMessage("board-closed")).toEqual({
      version,
      type: "discarded",
      reason: "board-closed",
    });
    for (const message of [
      MOVED,
      closedMessage({ by: "user" }),
      closedMessage({ by: "agent", reason: "Settled." }),
      discardedMessage("session-exit"),
    ]) {
      expect(accepted(message)).toBe(true);
    }
  });

  test("issued names the request, the page's file and revision and the frame's path", () => {
    const message = issuedMessage(4, PAGE_FILE, 2, pagePath("A".repeat(22)));
    expect(message).toEqual({
      version,
      type: "issued",
      id: 4,
      file: PAGE_FILE,
      rev: 2,
      path: `/p/${"A".repeat(22)}`,
    });
    expect(accepted(message)).toBe(true);
  });

  test("done names the request, and the questions a Send handed over when there are any", () => {
    expect(doneMessage(3)).toEqual({ version, type: "done", id: 3 });
    expect(doneMessage(3, [])).toEqual({ version, type: "done", id: 3 });
    expect(doneMessage(5, ["a", "b"])).toEqual({ version, type: "done", id: 5, sent: ["a", "b"] });
    expect(accepted(doneMessage(5, ["a"]))).toBe(true);
  });

  test("a refusal names the request it answers when it had one", () => {
    expect(refusedMessage("locked", "the question is answered", 7)).toEqual({
      version,
      type: "refused",
      id: 7,
      reason: "locked",
      detail: "the question is answered",
    });
    expect(refusedMessage("schema", "not JSON")).not.toHaveProperty("id");
    expect(accepted(refusedMessage("too-many-tickets", "wait", 7))).toBe(true);
  });
});

describe("a refusal's detail", () => {
  test("is kept whole within the contract's limit, in code points", () => {
    const exact = "é".repeat(REFUSAL_DETAIL_MAX_CHARS);
    expect(cutDetail(exact)).toBe(exact);
    expect(cutDetail("short")).toBe("short");
  });

  test("is cut to the limit with an ellipsis, never through a character", () => {
    const text = "😀".repeat(REFUSAL_DETAIL_MAX_CHARS + 50);
    const cut = cutDetail(text);
    expect(Array.from(cut)).toHaveLength(REFUSAL_DETAIL_MAX_CHARS);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.slice(0, -1)).toBe("😀".repeat(REFUSAL_DETAIL_MAX_CHARS - 1));
    expect(accepted(refusedMessage("schema", text))).toBe(true);
  });

  test("is never empty", () => {
    expect(cutDetail("")).toBe("refused");
    expect(refusedMessage("token", "")).toEqual({
      version,
      type: "refused",
      reason: "token",
      detail: "refused",
    });
  });

  test("names the first problems, each at its path unless it names its type", () => {
    const problems = [
      { path: "/", message: "a board-protocol message is a JSON object" },
      { path: "/type", message: '"x" is not a message the board page sends' },
      { path: "/wording", message: "must be >= 1" },
      { path: "/value", message: "missing field" },
      { path: "/a", message: "one" },
      { path: "/b", message: "two" },
      { path: "/c", message: "never shown" },
    ];
    expect(problemsDetail(problems)).toBe(
      [
        "a board-protocol message is a JSON object",
        '"x" is not a message the board page sends',
        "/wording: must be >= 1",
        "/value: missing field",
        "/a: one",
      ].join("; "),
    );
    expect(problemsDetail([])).toBe("");
  });
});
