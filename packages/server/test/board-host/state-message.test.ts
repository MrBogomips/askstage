import { describe, expect, test } from "bun:test";
import { REFUSAL_DETAIL_MAX_CHARS, type StateMessage } from "@askstage/contract";
import { validateBoardMessage } from "@askstage/contract/validate";
import {
  boardMessage,
  closedMessage,
  cutDetail,
  discardedMessage,
  MOVED,
  problemsDetail,
  refusedMessage,
  stateMessage,
} from "../../src/board-host/messages.ts";
import { type OpenView, plainView } from "./fake-core.ts";
import { freeRange, PLAIN, startHost, version } from "./helpers.ts";

// The messages board-host sends: built from what ask-core shows of an ask, each one the board
// protocol accepts, with a refusal's detail cut to the contract's limit.

const accepted = (message: unknown) => validateBoardMessage("toPage", message).ok;

describe("the state message", () => {
  test("carries the ask's state and every item's, as ask-core shows them", () => {
    const view: OpenView = {
      ...plainView,
      state: "partly-answered",
      items: [
        { itemId: "a", rev: 1, state: "postponed" },
        {
          itemId: "b",
          rev: 3,
          state: "declined",
          answer: {
            cursor: "k3x9.2",
            type: "declined",
            itemId: "b",
            rev: 3,
            who: "Giulia Rossi",
            when: "2026-11-08T09:30:00Z",
            note: "Not needed",
          },
          delivered: true,
        },
        { itemId: "c", rev: 1, state: "open", replies: [{ followUp: "k3x9.1", text: "Because." }] },
      ],
    };
    const message = stateMessage(view);
    expect(message).toEqual({
      version,
      type: "state",
      state: "partly-answered",
      items: view.items,
    });
    expect(accepted(message)).toBe(true);
  });

  test("an item with no answer carries no answer, receipt or reply field", () => {
    const message = stateMessage(plainView) as StateMessage;
    expect(message.items[0]).toEqual({ itemId: PLAIN.itemId, rev: 1, state: "open" });
  });

  test("states a closed ask as closed and an answered one as answered", () => {
    expect(stateMessage({ ...plainView, state: "closed", closed: "agent" })).toMatchObject({
      state: "closed",
    });
    expect(accepted(stateMessage({ ...plainView, state: "answered" }))).toBe(true);
  });

  test("an answer the agent has not read is not delivered, as the real core shows it", async () => {
    const fixture = startHost({ ports: await freeRange(1) });
    try {
      const { askId } = await fixture.ask(PLAIN.askId);
      fixture.core.boardCommand(askId, {
        kind: "answer",
        itemId: PLAIN.itemId,
        rev: 1,
        value: [1, 2],
      });
      const answered = fixture.core.board(askId);
      if (answered === undefined || answered.state === "discarded") throw new Error("no board");
      const message = stateMessage(answered) as StateMessage;
      expect(message.state).toBe("answered");
      expect(message.items).toMatchObject([
        { itemId: PLAIN.itemId, state: "answered", answer: { value: [1, 2] }, delivered: false },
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

  test("moved, closed and discarded name their type, version and reason only", () => {
    expect(MOVED).toEqual({ version, type: "moved" });
    expect(closedMessage("agent-finished")).toEqual({
      version,
      type: "closed",
      reason: "agent-finished",
    });
    expect(discardedMessage("board-closed")).toEqual({
      version,
      type: "discarded",
      reason: "board-closed",
    });
    for (const message of [MOVED, closedMessage("agent"), discardedMessage("session-exit")]) {
      expect(accepted(message)).toBe(true);
    }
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
      { path: "/rev", message: "must be >= 1" },
      { path: "/value", message: "missing field" },
      { path: "/a", message: "one" },
      { path: "/b", message: "two" },
      { path: "/c", message: "never shown" },
    ];
    expect(problemsDetail(problems)).toBe(
      [
        "a board-protocol message is a JSON object",
        '"x" is not a message the board page sends',
        "/rev: must be >= 1",
        "/value: missing field",
        "/a: one",
      ].join("; "),
    );
    expect(problemsDetail([])).toBe("");
  });
});
