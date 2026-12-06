import { describe, expect, test } from "bun:test";
import type { ItemState, OutputEvent } from "@askstage/contract";
import type { Entry } from "../../src/core/lifecycle/log.ts";
import { askStateOf, itemStatus } from "../../src/core/lifecycle/states.ts";
import { ASK_ID, answerOf, created, openView, WHEN } from "./fakes.ts";

// Item states and ask states are derived from the log and the revision; only `closed` and
// `discarded` are stored.

const entry = (seq: number, event: Record<string, unknown> & Pick<OutputEvent, "type">): Entry => ({
  seq,
  group: seq,
  event: { cursor: `e.${seq}`, itemId: "database", rev: 1, ...event } as OutputEvent,
});
const answered = (seq: number, fields: Record<string, unknown> = {}) =>
  entry(seq, { type: "answer", who: "Sara", when: WHEN, value: "main", ...fields });
const declined = (seq: number, fields: Record<string, unknown> = {}) =>
  entry(seq, { type: "declined", who: "Sara", when: WHEN, ...fields });
const postponed = (seq: number, fields: Record<string, unknown> = {}) =>
  entry(seq, { type: "postponed", who: "Sara", when: WHEN, ...fields });
const followedUp = (seq: number) =>
  entry(seq, { type: "follow-up", who: "Sara", when: WHEN, text: "why?" });

describe("item states, derived", () => {
  const cases: [string, number, Entry[], ItemState][] = [
    ["no event: open", 1, [], "open"],
    ["an answer: answered", 1, [answered(1)], "answered"],
    ["a decline: declined", 1, [declined(1)], "declined"],
    ["a postpone: postponed", 1, [postponed(1)], "postponed"],
    ["a postponed item answered: answered", 1, [postponed(1), answered(2)], "answered"],
    ["a postponed item declined: declined", 1, [postponed(1), declined(2)], "declined"],
    ["an answer then a decline: the latest, declined", 1, [answered(1), declined(2)], "declined"],
    [
      "a postpone after an answer: the latest, postponed",
      1,
      [answered(1), postponed(2)],
      "postponed",
    ],
    ["a follow-up changes nothing: open", 1, [followedUp(1)], "open"],
    ["a follow-up leaves a postpone as it was", 1, [postponed(1), followedUp(2)], "postponed"],
    ["a follow-up leaves an answer as it was", 1, [answered(1), followedUp(2)], "answered"],
    ["an answer of an older revision: open again at 2", 2, [answered(1)], "open"],
    ["a postpone of an older revision: open again at 2", 2, [postponed(1)], "open"],
    [
      "an answer of the current revision stands over an older one",
      2,
      [answered(1), declined(2, { rev: 2 })],
      "declined",
    ],
    ["an event of a later revision does not count at 1", 1, [answered(1, { rev: 2 })], "open"],
  ];

  test.each(cases)("%s", (_, rev, entries, state) => {
    expect(itemStatus(rev, entries).state).toBe(state);
  });

  test("an event without a revision, as the ask's own closed event is, changes nothing", () => {
    const closed: Entry = {
      seq: 2,
      group: 2,
      event: { cursor: "e.2", type: "closed", reason: "agent-finished" },
    };
    expect(itemStatus(1, [answered(1), closed]).state).toBe("answered");
  });

  test("the status carries the entry that settled the item: the latest one for the revision", () => {
    const first = answered(1);
    const second = answered(2, { value: "release" });
    expect(itemStatus(1, [first, second])).toEqual({ state: "answered", entry: second as never });
    expect(itemStatus(1, [])).toEqual({ state: "open" });
    expect(itemStatus(1, [postponed(1)]).entry).toMatchObject({ seq: 1 });
    expect(itemStatus(1, [declined(1), followedUp(2)]).entry).toMatchObject({ seq: 1 });
  });
});

describe("ask states, derived: the lifecycle as a table", () => {
  const live = { acted: true };
  const cases: [string, Parameters<typeof askStateOf>[0], string][] = [
    ["[*] → waiting: the ask", { acted: false, items: ["open", "open"] }, "waiting"],
    [
      "waiting → partly-answered: a first answer",
      { ...live, items: ["answered", "open"] },
      "partly-answered",
    ],
    [
      "waiting → partly-answered: a first decline",
      { ...live, items: ["declined", "open"] },
      "partly-answered",
    ],
    [
      "waiting → partly-answered: a first postpone",
      { ...live, items: ["postponed", "open"] },
      "partly-answered",
    ],
    [
      "waiting → answered: every item answered or declined at once",
      { ...live, items: ["answered", "declined"] },
      "answered",
    ],
    [
      "partly-answered → answered: the last open item answered or declined",
      { ...live, items: ["answered", "declined", "answered"] },
      "answered",
    ],
    [
      "partly-answered → answered: the last open item deleted (it leaves the list)",
      { ...live, items: ["answered"] },
      "answered",
    ],
    [
      "answered → partly-answered: the agent adds an item",
      { ...live, items: ["answered", "answered", "open"] },
      "partly-answered",
    ],
    [
      "answered → partly-answered: the agent changes one, which opens it again",
      { ...live, items: ["answered", "open"] },
      "partly-answered",
    ],
    [
      "answered, with one postponed",
      { ...live, items: ["answered", "answered", "postponed"] },
      "answered",
    ],
    // The state never claims more than the user has given: `answered` needs an answer or a decline.
    [
      "all items postponed: partly-answered, since none is answered or declined",
      { ...live, items: ["postponed", "postponed"] },
      "partly-answered",
    ],
    [
      "the only item postponed: partly-answered",
      { ...live, items: ["postponed"] },
      "partly-answered",
    ],
    [
      "one declined, the rest postponed: answered",
      { ...live, items: ["postponed", "declined", "postponed"] },
      "answered",
    ],
    ["no way back to waiting once acted", { ...live, items: ["open", "open"] }, "partly-answered"],
    ["waiting → closed", { stored: "closed", acted: false, items: ["open"] }, "closed"],
    [
      "partly-answered → closed",
      { stored: "closed", ...live, items: ["answered", "open"] },
      "closed",
    ],
    ["answered → closed", { stored: "closed", ...live, items: ["answered"] }, "closed"],
    ["waiting → discarded", { stored: "discarded", acted: false, items: [] }, "discarded"],
    ["partly-answered → discarded", { stored: "discarded", ...live, items: ["open"] }, "discarded"],
    ["answered → discarded", { stored: "discarded", ...live, items: [] }, "discarded"],
  ];

  test.each(cases)("%s", (_, input, state) => {
    expect(askStateOf(input)).toBe(state as never);
  });
});

describe("ask states through the user's commands", () => {
  const states = (view: ReturnType<typeof openView>) =>
    Object.fromEntries(view.items.map(({ itemId, state }) => [itemId, state]));

  const withThirdItem = async () => {
    const fixture = await created();
    fixture.core.update({
      askId: ASK_ID,
      actions: [{ action: "add", item: { id: "budget", text: "Budget?" } }],
    });
    return fixture;
  };

  test("of three items, two answered and one postponed: answered", async () => {
    const { core } = await withThirdItem();
    core.boardCommand(ASK_ID, answerOf("database"));
    core.boardCommand(ASK_ID, answerOf("region", "eu-west"));
    core.boardCommand(ASK_ID, { kind: "postpone", itemId: "budget", rev: 1 });
    expect(states(openView(core.board(ASK_ID)))).toEqual({
      database: "answered",
      region: "answered",
      budget: "postponed",
    });
    expect(core.board(ASK_ID)?.state).toBe("answered");
    expect(core.read(ASK_ID, `${core.epoch}.0`)).toMatchObject({ state: "answered" });
  });

  test("every item postponed: partly-answered, never answered", async () => {
    const { core } = await withThirdItem();
    for (const itemId of ["database", "region", "budget"]) {
      core.boardCommand(ASK_ID, { kind: "postpone", itemId, rev: 1 });
    }
    expect(states(openView(core.board(ASK_ID)))).toEqual({
      database: "postponed",
      region: "postponed",
      budget: "postponed",
    });
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
    expect(core.read(ASK_ID, `${core.epoch}.0`)).toMatchObject({ state: "partly-answered" });
    core.boardCommand(ASK_ID, answerOf("region", "eu-west"));
    expect(core.board(ASK_ID)?.state).toBe("answered");
  });

  test("a postponed item stays postponed until the user answers or declines it, and then stays", async () => {
    const { core } = await created();
    const postpone = { kind: "postpone", itemId: "region", rev: 1 } as const;
    core.boardCommand(ASK_ID, postpone);
    expect(states(openView(core.board(ASK_ID))).region).toBe("postponed");
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
    core.boardCommand(ASK_ID, { kind: "follow-up", itemId: "region", rev: 1, text: "Why?" });
    expect(states(openView(core.board(ASK_ID))).region).toBe("postponed");
    core.boardCommand(ASK_ID, answerOf("region", "eu-west"));
    expect(states(openView(core.board(ASK_ID))).region).toBe("answered");
    expect(core.boardCommand(ASK_ID, postpone)).toMatchObject({ ok: false, refusal: "not-open" });
    expect(states(openView(core.board(ASK_ID))).region).toBe("answered");
  });

  test("the agent changes an answered item the agent has received: partly-answered, never waiting", async () => {
    const { core } = await created();
    core.boardCommand(ASK_ID, answerOf("database"));
    core.boardCommand(ASK_ID, answerOf("region", "eu-west"));
    expect(core.board(ASK_ID)?.state).toBe("answered");
    core.markRead(ASK_ID, `${core.epoch}.2`);
    core.update({
      askId: ASK_ID,
      actions: [{ action: "change", item: { id: "region", text: "Which region now?" } }],
    });
    expect(states(openView(core.board(ASK_ID)))).toEqual({ database: "answered", region: "open" });
    expect(core.board(ASK_ID)?.state).toBe("partly-answered");
  });

  test("a decline settles an item like an answer, and a follow-up alone leaves the ask waiting", async () => {
    const { core } = await created();
    core.boardCommand(ASK_ID, { kind: "follow-up", itemId: "database", rev: 1, text: "Which?" });
    expect(core.board(ASK_ID)?.state).toBe("waiting");
    core.boardCommand(ASK_ID, { kind: "decline", itemId: "database", rev: 1, note: "no" });
    core.boardCommand(ASK_ID, { kind: "decline", itemId: "region", rev: 1 });
    expect(core.board(ASK_ID)?.state).toBe("answered");
  });

  test("closed and discarded are stored and stand over what the items say", async () => {
    const closed = await created();
    closed.core.boardCommand(ASK_ID, answerOf("database"));
    closed.core.update({ askId: ASK_ID, actions: [{ action: "close" }] });
    expect(closed.core.board(ASK_ID)?.state).toBe("closed");
    const discarded = await created();
    discarded.core.boardCommand(ASK_ID, answerOf("database"));
    discarded.core.discardAll("session-exit");
    expect(discarded.core.board(ASK_ID)).toEqual({ askId: ASK_ID, state: "discarded" });
  });
});
