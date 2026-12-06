import { describe, expect, test } from "bun:test";
import { GRACE_PERIOD_MS } from "@askstage/contract";
import { validatePushMessage } from "@askstage/contract/validate";
import type { CoreEvent } from "../../src/core/index.ts";
import { ASK_ID, answerOf, askOf, openView } from "./fakes.ts";
import { callOf, fakeReceipts, pushCoreWith, REVIEWER_ORIGIN } from "./push-fakes.ts";

// The received watermark is raised by a reported push and by a stop block, each through the
// aggregate and the subscription's "received" event, so the receipt follows.

const OTHER_ID = "cache-pick-b5n1";

type Fixture = ReturnType<typeof pushCoreWith>;

// Asks owned by `ownerKey`, created through the fake record table.
const askAs = async (fixture: Fixture, ownerKey: string, askId: string = ASK_ID) => {
  fixture.table.add({ ownerKey, tool: "ask", askIds: [askId], origin: REVIEWER_ORIGIN });
  return fixture.core.ask(askOf({ askId }), callOf("ask", askId));
};

const deliveredOf = (core: Fixture["core"], askId: string, index = 0) =>
  openView(core.board(askId)).items[index]?.delivered;

// An ask owned by "reviewer-1" whose first item the user answered: partly answered, one event.
const ownedAndAnswered = async () => {
  const fixture = pushCoreWith({ git: "Ada Lovelace" });
  await askAs(fixture, "reviewer-1");
  fixture.core.boardCommand(ASK_ID, answerOf("database"));
  const receipts = fakeReceipts(fixture.core);
  return { ...fixture, receipts };
};

describe("a reported push", () => {
  test("raises received, and the board marks the answer delivered", async () => {
    const { core, heard, receipts } = await ownedAndAnswered();
    expect(core.delivered(ASK_ID, `${core.epoch}.1`)).toBe("raised");
    expect(heard.at(-1)).toEqual({ type: "received", askId: ASK_ID, cursor: `${core.epoch}.1` });
    expect(receipts).toEqual([`${ASK_ID} database`]);
    expect(deliveredOf(core, ASK_ID)).toBe(true);
  });

  test("reported again, or with an older cursor, changes nothing", async () => {
    const { core, heard } = await ownedAndAnswered();
    core.delivered(ASK_ID, `${core.epoch}.1`);
    const count = heard.length;
    expect(core.delivered(ASK_ID, `${core.epoch}.1`)).toBe("unchanged");
    expect(core.delivered(ASK_ID, `${core.epoch}.0`)).toBe("unchanged");
    expect(heard).toHaveLength(count);
  });

  test("a report no poll could have given is refused, and received does not move", async () => {
    const { core, heard } = await ownedAndAnswered();
    const count = heard.length;
    for (const [askId, cursor] of [
      [ASK_ID, `${core.epoch}.2`],
      [ASK_ID, "q8w2zz11.1"],
      [ASK_ID, "latest"],
      ["never-asked", `${core.epoch}.1`],
    ] as const) {
      expect(core.delivered(askId, cursor)).toBe("refused");
    }
    expect(heard).toHaveLength(count);
    expect(deliveredOf(core, ASK_ID)).toBe(false);
  });

  test("a report on an unchecked ask, whose events no poll lists, is refused", async () => {
    const { core, heard } = pushCoreWith();
    await core.ask(askOf());
    core.boardCommand(ASK_ID, answerOf("database"));
    expect(core.delivered(ASK_ID, `${core.epoch}.1`)).toBe("refused");
    expect(heard.filter((event) => event.type === "received")).toEqual([]);
  });
});

describe("the stop guard", () => {
  test("blocks with the owner's events above received and its open asks, and raises received", async () => {
    const { core, heard, receipts } = await ownedAndAnswered();
    const decision = core.stop("reviewer-1", false);
    expect(decision).toEqual({
      decision: "block",
      asks: [
        {
          askId: ASK_ID,
          state: "partly-answered",
          cursor: `${core.epoch}.1`,
          events: [expect.objectContaining({ cursor: `${core.epoch}.1`, type: "answer" })],
        },
      ],
      openAsks: [{ askId: ASK_ID, state: "partly-answered", cursor: `${core.epoch}.1` }],
    });
    expect(heard.at(-1)).toEqual({ type: "received", askId: ASK_ID, cursor: `${core.epoch}.1` });
    expect(receipts).toEqual([`${ASK_ID} database`]);
  });

  test("its block makes a push message valid against the contract", async () => {
    const { core } = await ownedAndAnswered();
    const decision = core.stop("reviewer-1", false);
    if (decision.decision !== "block") throw new Error("expected a block");
    const message = {
      versions: { output: "1.0" },
      epoch: core.epoch,
      asks: decision.asks,
      openAsks: decision.openAsks,
    };
    const checked = validatePushMessage(message);
    expect(checked.ok ? [] : checked.problems).toEqual([]);
  });

  test("blocks once: with nothing left above received, the next stop is allowed", async () => {
    const { core } = await ownedAndAnswered();
    core.stop("reviewer-1", false);
    expect(core.stop("reviewer-1", false)).toEqual({ decision: "allow" });
  });

  test("allows the second stop, stop_hook_active, even with events above received", async () => {
    const { core, heard } = await ownedAndAnswered();
    const count = heard.length;
    expect(core.stop("reviewer-1", true)).toEqual({ decision: "allow" });
    // Nothing raises received; the allow closes the subagent's ask.
    expect(heard.slice(count).map((event) => event.type)).toEqual(["appended", "closed"]);
    expect(deliveredOf(core, ASK_ID)).toBe(false);
  });

  test("carries only what is above received, and lists the open asks with nothing new", async () => {
    const fixture = pushCoreWith();
    await askAs(fixture, "reviewer-1");
    await askAs(fixture, "reviewer-1", OTHER_ID);
    const { core } = fixture;
    core.boardCommand(ASK_ID, answerOf("database"));
    core.delivered(ASK_ID, `${core.epoch}.1`);
    core.boardCommand(OTHER_ID, answerOf("database"));
    expect(core.stop("reviewer-1", false)).toEqual({
      decision: "block",
      asks: [expect.objectContaining({ askId: OTHER_ID, cursor: `${core.epoch}.1` })],
      openAsks: [
        { askId: ASK_ID, state: "partly-answered", cursor: `${core.epoch}.1` },
        { askId: OTHER_ID, state: "partly-answered", cursor: `${core.epoch}.1` },
      ],
    });
  });

  test("allows an owner with nothing above received, and an owner it does not know", async () => {
    const fixture = pushCoreWith();
    await askAs(fixture, "reviewer-1");
    expect(fixture.core.stop("reviewer-1", false)).toEqual({ decision: "allow" });
    expect(fixture.core.stop("someone-else", false)).toEqual({ decision: "allow" });
  });

  test("never carries another owner's asks, nor unchecked ones", async () => {
    const fixture = pushCoreWith();
    await askAs(fixture, "reviewer-2");
    await fixture.core.ask(askOf({ askId: OTHER_ID }));
    fixture.core.boardCommand(ASK_ID, answerOf("database"));
    fixture.core.boardCommand(OTHER_ID, answerOf("database"));
    expect(fixture.core.stop("reviewer-1", false)).toEqual({ decision: "allow" });
  });

  // The local API passes a fit that keeps what its response limit holds; received rises only to
  // the last event the block carries.
  test("raises received only to the last event the fit lets the block carry", async () => {
    const fixture = pushCoreWith();
    await askAs(fixture, "reviewer-1");
    await askAs(fixture, "reviewer-1", OTHER_ID);
    const { core, heard } = fixture;
    core.boardCommand(ASK_ID, answerOf("database"));
    core.boardCommand(OTHER_ID, answerOf("database"));
    const seen: unknown[] = [];
    const decision = core.stop("reviewer-1", false, (candidates) => {
      seen.push(candidates);
      return {
        asks: candidates.asks.slice(0, 1).map(({ entry }) => entry),
        openAsks: candidates.openAsks,
      };
    });
    const openAsks = [
      { askId: ASK_ID, state: "partly-answered", cursor: `${core.epoch}.1` },
      { askId: OTHER_ID, state: "partly-answered", cursor: `${core.epoch}.1` },
    ] as const;
    expect(seen).toEqual([
      {
        asks: [
          {
            entry: expect.objectContaining({ askId: ASK_ID, cursor: `${core.epoch}.1` }),
            groups: [expect.any(Number)],
          },
          {
            entry: expect.objectContaining({ askId: OTHER_ID, cursor: `${core.epoch}.1` }),
            groups: [expect.any(Number)],
          },
        ],
        openAsks,
      },
    ]);
    expect(decision).toEqual({
      decision: "block",
      asks: [expect.objectContaining({ askId: ASK_ID })],
      openAsks,
    });
    expect(heard.filter((event) => event.type === "received")).toEqual([
      { type: "received", askId: ASK_ID, cursor: `${core.epoch}.1` },
    ]);
    expect(deliveredOf(core, OTHER_ID)).toBe(false);
    // What the block left stays above received, for the next block.
    expect(core.stop("reviewer-1", false)).toEqual({
      decision: "block",
      asks: [expect.objectContaining({ askId: OTHER_ID })],
      openAsks,
    });
  });

  test("raises nothing for an ask the fit carries no event of", async () => {
    const { core, heard } = await ownedAndAnswered();
    core.stop("reviewer-1", false, ({ asks, openAsks }) => ({
      asks: asks.map(({ entry }) => ({ ...entry, events: [] })),
      openAsks,
    }));
    expect(heard.filter((event) => event.type === "received")).toEqual([]);
    expect(deliveredOf(core, ASK_ID)).toBe(false);
  });

  test("a fit that names an ask the owner does not hold is a bug: the stop throws and raises nothing", async () => {
    const { core, heard } = await ownedAndAnswered();
    expect(() =>
      core.stop("reviewer-1", false, ({ asks, openAsks }) => ({
        asks: asks.map(({ entry }) => ({ ...entry, askId: "ghost-ask" })),
        openAsks,
      })),
    ).toThrow(/ghost-ask/);
    expect(heard.filter((event) => event.type === "received")).toEqual([]);
    expect(deliveredOf(core, ASK_ID)).toBe(false);
  });

  // The guard delivers a discarded ask's tombstone, the answers the user gave and the discard, and
  // never a closed ask's events.
  test("carries a discarded ask's events above received, and lists it among no open asks", async () => {
    const { core, heard } = await ownedAndAnswered();
    core.discardAll("session-exit");
    const decision = core.stop("reviewer-1", false);
    expect(decision).toEqual({
      decision: "block",
      asks: [
        {
          askId: ASK_ID,
          state: "discarded",
          cursor: `${core.epoch}.2`,
          events: [
            expect.objectContaining({ cursor: `${core.epoch}.1`, type: "answer" }),
            { cursor: `${core.epoch}.2`, type: "discarded", reason: "session-exit" },
          ],
        },
      ],
      openAsks: [],
    });
    expect(heard.at(-1)).toEqual({ type: "received", askId: ASK_ID, cursor: `${core.epoch}.2` });
    // Nothing is left above received: the next stop goes through.
    expect(core.stop("reviewer-1", false)).toEqual({ decision: "allow" });
  });

  test("carries an open ask's events and a discarded one's together, listing the open one", async () => {
    const fixture = pushCoreWith();
    await askAs(fixture, "reviewer-1");
    await askAs(fixture, "reviewer-1", OTHER_ID);
    const { core, clock } = fixture;
    core.boardCommand(ASK_ID, answerOf("database"));
    core.boardCommand(OTHER_ID, answerOf("database"));
    // The first ask's board leaves and does not come back within the grace period.
    core.connected(ASK_ID);
    core.disconnected(ASK_ID);
    clock.advance(GRACE_PERIOD_MS);
    expect(core.board(ASK_ID)?.state).toBe("discarded");
    expect(core.stop("reviewer-1", false)).toEqual({
      decision: "block",
      asks: [
        expect.objectContaining({ askId: ASK_ID, state: "discarded", cursor: `${core.epoch}.2` }),
        expect.objectContaining({
          askId: OTHER_ID,
          state: "partly-answered",
          cursor: `${core.epoch}.1`,
        }),
      ],
      openAsks: [{ askId: OTHER_ID, state: "partly-answered", cursor: `${core.epoch}.1` }],
    });
    // The allow that follows closes the open ask only; the tombstone stays as it is.
    expect(core.stop("reviewer-1", false)).toEqual({ decision: "allow" });
    expect(core.board(OTHER_ID)?.state).toBe("closed");
    expect(core.board(ASK_ID)?.state).toBe("discarded");
  });

  test("never carries a closed ask's events", async () => {
    const { core, heard } = await ownedAndAnswered();
    expect(core.update({ askId: ASK_ID, actions: [{ action: "close" }] })).toMatchObject({
      kind: "updated",
      state: "closed",
    });
    expect(core.stop("reviewer-1", false)).toEqual({ decision: "allow" });
    expect(heard.filter((event) => event.type === "received")).toEqual([]);
  });
});

// Each board command appends one event in a group of its own. The local API's pages and the stop
// guard cut only between groups, and the fit is given each event's group.
describe("a board command's events", () => {
  const twoCommands = async () => {
    const fixture = pushCoreWith();
    await askAs(fixture, "reviewer-1");
    const { core } = fixture;
    core.boardCommand(ASK_ID, answerOf("database"));
    core.boardCommand(ASK_ID, answerOf("region", "eu-west"));
    return fixture;
  };

  const raisedOf = (heard: readonly CoreEvent[]) =>
    heard.flatMap((event) => (event.type === "received" ? [event.cursor] : []));

  test("each report ends a command: raised in order, one cursor at a time", async () => {
    const { core, heard } = await twoCommands();
    expect(core.delivered(ASK_ID, `${core.epoch}.1`)).toBe("raised");
    expect(core.delivered(ASK_ID, `${core.epoch}.2`)).toBe("raised");
    expect(raisedOf(heard)).toEqual([`${core.epoch}.1`, `${core.epoch}.2`]);
  });

  test("the stop guard gives its fit a group per command, in the order of the events", async () => {
    const { core } = await twoCommands();
    const groups: (readonly number[])[] = [];
    core.stop("reviewer-1", false, (candidates) => {
      for (const ask of candidates.asks) groups.push(ask.groups);
      return { asks: candidates.asks.map(({ entry }) => entry), openAsks: candidates.openAsks };
    });
    expect(groups).toHaveLength(1);
    const [first, second] = groups[0] ?? [];
    expect(groups[0]).toHaveLength(2);
    expect(second).not.toBe(first as number);
  });

  test("a block cut after the first command raises received to its end only", async () => {
    const { core, heard } = await twoCommands();
    const decision = core.stop("reviewer-1", false, ({ asks, openAsks }) => ({
      asks: asks.map(({ entry }) => ({
        ...entry,
        cursor: `${core.epoch}.1`,
        events: entry.events.slice(0, 1),
      })),
      openAsks,
    }));
    expect(decision).toMatchObject({ decision: "block" });
    expect(raisedOf(heard)).toEqual([`${core.epoch}.1`]);
    expect(core.stop("reviewer-1", false)).toMatchObject({
      decision: "block",
      asks: [{ events: [{ cursor: `${core.epoch}.2` }] }],
    });
  });
});
