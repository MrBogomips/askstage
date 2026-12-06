import { describe, expect, test } from "bun:test";
import type { ClosedEvent } from "@askstage/contract";
import { validateClosedEvent } from "@askstage/contract/validate";
import { answerOf, askOf } from "./fakes.ts";
import { callOf, pushCoreWith, REVIEWER_ORIGIN } from "./push-fakes.ts";

// Closing a finished subagent's asks: when the stop guard lets a subagent stop, ask-core closes
// every open ask it owns with reason `agent-finished`, through the ask's close, appending the
// `closed` event, which the owner reads if it is resumed; the board hears the close and the ask
// takes no more answers.

const ASK_ID = "order-db-choice-x7k2";
const OTHER_ID = "cache-choice-b5n1";
const UNCHECKED_ID = "retry-policy-q3m8";

const fixture = async () => {
  const made = pushCoreWith({ git: "Paola Greco" });
  for (const [ownerKey, askId] of [
    ["reviewer-1", ASK_ID],
    ["reviewer-2", OTHER_ID],
  ] as const) {
    made.table.add({ ownerKey, tool: "ask", askIds: [askId], origin: REVIEWER_ORIGIN });
    await made.core.ask(askOf({ askId }), callOf("ask", askId));
  }
  await made.core.ask(askOf({ askId: UNCHECKED_ID }));
  return made;
};

const stateOf = (core: Awaited<ReturnType<typeof fixture>>["core"], askId: string) =>
  core.board(askId)?.state;

describe("a subagent the stop guard lets finish", () => {
  test("has its open asks closed with agent-finished and the closed event appended", async () => {
    const { core, heard } = await fixture();
    expect(core.stop("reviewer-1", false)).toEqual({ decision: "allow" });
    expect(stateOf(core, ASK_ID)).toBe("closed");
    const read = core.read(ASK_ID, `${core.epoch}.0`, { ownerKey: "reviewer-1" });
    if (read.kind !== "events") throw new Error(`no events: ${read.kind}`);
    const closed: ClosedEvent = {
      cursor: `${core.epoch}.1`,
      type: "closed",
      reason: "agent-finished",
    };
    expect(read.events).toEqual([closed]);
    expect(read.state).toBe("closed");
    expect(validateClosedEvent(closed).ok).toBe(true);
    // The board hears the event, then the close, which wakes the ask's waiters.
    expect(heard.slice(-2)).toEqual([
      { type: "appended", askId: ASK_ID, events: [closed] },
      { type: "closed", askId: ASK_ID, reason: "agent-finished" },
    ]);
    expect(core.board(ASK_ID)).toMatchObject({ state: "closed", closed: "agent-finished" });
    expect(core.boardCommand(ASK_ID, answerOf("database"))).toMatchObject({
      ok: false,
      refusal: "not-open",
    });
  });

  test("tells the subscribers the log's own closed event, frozen", async () => {
    const { core, heard } = await fixture();
    core.stop("reviewer-1", false);
    const appended = heard.find((event) => event.type === "appended" && event.askId === ASK_ID);
    if (appended?.type !== "appended") throw new Error("no appended event");
    expect(Object.isFrozen(appended.events[0])).toBe(true);
    const read = core.read(ASK_ID, `${core.epoch}.0`, { ownerKey: "reviewer-1" });
    if (read.kind !== "events") throw new Error(`no events: ${read.kind}`);
    expect(read.events[0]).toBe(appended.events[0] as never);
  });

  test("leaves another owner's asks and unchecked asks open, and closes nothing twice", async () => {
    const { core, heard } = await fixture();
    core.stop("reviewer-1", false);
    expect(stateOf(core, OTHER_ID)).toBe("waiting");
    expect(stateOf(core, UNCHECKED_ID)).toBe("waiting");
    const before = heard.length;
    expect(core.stop("reviewer-1", true)).toEqual({ decision: "allow" });
    expect(heard.length).toBe(before);
  });

  test("a block closes nothing; the stop that follows, with stop_hook_active, closes the ask", async () => {
    const { core } = await fixture();
    core.boardCommand(ASK_ID, answerOf("database"));
    expect(core.stop("reviewer-1", false)).toMatchObject({ decision: "block" });
    expect(stateOf(core, ASK_ID)).toBe("partly-answered");
    expect(core.stop("reviewer-1", true)).toEqual({ decision: "allow" });
    expect(stateOf(core, ASK_ID)).toBe("closed");
  });

  test("leaves an ask that is already closed or discarded as it is", async () => {
    const { core, heard } = await fixture();
    core.update({ askId: ASK_ID, actions: [{ action: "close" }] });
    core.discardAll("session-exit");
    const before = heard.length;
    expect(core.stop("reviewer-1", false)).toMatchObject({ decision: "allow" });
    expect(heard.slice(before).map((event) => event.type)).toEqual([]);
    expect(core.board(ASK_ID)).toMatchObject({ state: "closed", closed: "agent" });
    expect(stateOf(core, OTHER_ID)).toBe("discarded");
  });
});

// An in-process teammate's stop ends a turn, not its work. The caller says so, and an allowed
// idle stop closes none of the owner's asks.
describe("an owner whose stop is idle", () => {
  test("is blocked as a subagent is, and an allow closes none of its asks", async () => {
    const { core, heard } = await fixture();
    core.boardCommand(ASK_ID, answerOf("database"));
    expect(core.stop("reviewer-1", false, undefined, "idle")).toMatchObject({ decision: "block" });
    const before = heard.length;
    expect(core.stop("reviewer-1", true, undefined, "idle")).toEqual({ decision: "allow" });
    expect(core.stop("reviewer-1", false, undefined, "idle")).toEqual({ decision: "allow" });
    expect(stateOf(core, ASK_ID)).toBe("partly-answered");
    expect(heard.length).toBe(before);
  });

  test("a later finished stop still closes them", async () => {
    const { core } = await fixture();
    expect(core.stop("reviewer-1", false, undefined, "idle")).toEqual({ decision: "allow" });
    expect(stateOf(core, ASK_ID)).toBe("waiting");
    expect(core.stop("reviewer-1", false, undefined, "finished")).toEqual({ decision: "allow" });
    expect(stateOf(core, ASK_ID)).toBe("closed");
  });
});

describe("agentFinished, called directly", () => {
  test("closes every open ask of the owner, in creation order, and none of another's", async () => {
    const { core, heard } = await fixture();
    core.agentFinished("reviewer-2");
    expect(heard.map((event) => [event.type, event.askId])).toEqual([
      ["appended", OTHER_ID],
      ["closed", OTHER_ID],
    ]);
    expect(stateOf(core, ASK_ID)).toBe("waiting");
  });
});
