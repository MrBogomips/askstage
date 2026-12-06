import { describe, expect, test } from "bun:test";
import { ASK_ID, answer, askOf, LINK } from "./fakes.ts";
import { callOf, MAIN_ORIGIN, pushCoreWith, REVIEWER_ORIGIN } from "./push-fakes.ts";

// The epoch's asks as the local API reads them for the mod's poll, the pending-asks list and the
// terminal link.

const OTHER_ID = "cache-pick-b5n1";

const owned = async (fixture: ReturnType<typeof pushCoreWith>, askId: string, ownerKey: string) => {
  fixture.table.add({ ownerKey, tool: "ask", askIds: [askId], origin: REVIEWER_ORIGIN });
  return fixture.core.ask(askOf({ askId, agentName: "Retry review" }), callOf("ask", askId));
};

describe("the overview of the epoch's asks", () => {
  test("is empty before the first ask", () => {
    expect(pushCoreWith().core.overview()).toEqual([]);
  });

  test("gives an unchecked ask with no owner, its title, link and every question open", async () => {
    const { core } = pushCoreWith();
    await core.ask(askOf({ title: "Which database should the order service use?" }));
    expect(core.overview()).toEqual([
      {
        askId: ASK_ID,
        state: "waiting",
        title: "Which database should the order service use?",
        link: LINK(ASK_ID),
        cursor: `${core.epoch}.0`,
        unreceived: [],
        groups: [],
        openQuestions: 2,
      },
    ]);
  });

  test("an ask with no title takes its ID as the title", async () => {
    const { core } = pushCoreWith();
    await core.ask(askOf());
    expect(core.overview()[0]?.title).toBe(ASK_ID);
  });

  test("gives an owned ask's owner and origin, and the agent's name the request gave", async () => {
    const fixture = pushCoreWith();
    await owned(fixture, ASK_ID, "reviewer-1");
    const [ask] = fixture.core.overview();
    expect(ask?.owner).toEqual({ ownerKey: "reviewer-1", origin: REVIEWER_ORIGIN });
    expect(ask?.agentName).toBe("Retry review");
  });

  test("an answer the agent has not received is above received and keeps its question open", async () => {
    const fixture = pushCoreWith();
    await owned(fixture, ASK_ID, "reviewer-1");
    const appended = answer(fixture.core, ASK_ID, "database");
    const [ask] = fixture.core.overview();
    expect(ask).toMatchObject({ state: "partly-answered", cursor: `${fixture.core.epoch}.1` });
    expect(ask?.unreceived).toEqual([appended]);
    expect(ask?.openQuestions).toBe(2);
  });

  test("once received, the answer leaves the events and the open count", async () => {
    const fixture = pushCoreWith();
    await owned(fixture, ASK_ID, "reviewer-1");
    answer(fixture.core, ASK_ID, "database");
    fixture.core.delivered(ASK_ID, `${fixture.core.epoch}.1`);
    expect(fixture.core.overview()[0]).toMatchObject({ unreceived: [], openQuestions: 1 });
  });

  test("a postponed question stays open to the agent even once its event is received", async () => {
    const fixture = pushCoreWith();
    await owned(fixture, ASK_ID, "reviewer-1");
    const { core } = fixture;
    core.shellCommand(ASK_ID, { kind: "postpone", questionId: "region" });
    core.delivered(ASK_ID, `${core.epoch}.1`);
    expect(core.overview()[0]).toMatchObject({ unreceived: [], openQuestions: 2 });
  });

  test("a declined question is received like an answer: it leaves the open count", async () => {
    const fixture = pushCoreWith();
    await owned(fixture, ASK_ID, "reviewer-1");
    const { core } = fixture;
    core.shellCommand(ASK_ID, { kind: "decline", questionId: "region", reason: "later" });
    expect(core.overview()[0]?.openQuestions).toBe(2);
    core.delivered(ASK_ID, `${core.epoch}.1`);
    expect(core.overview()[0]?.openQuestions).toBe(1);
  });

  // The local API's pages cut only between board commands, so each event carries its group: one
  // command appends one event, and each command has a group of its own.
  test("gives each event above received its command's group", async () => {
    const { core } = pushCoreWith();
    await core.ask(askOf());
    answer(core, ASK_ID, "database");
    answer(core, ASK_ID, "region");
    core.shellCommand(ASK_ID, { kind: "chat", questionId: "region", text: "Why?" });
    const [ask] = core.overview();
    expect(ask?.unreceived.map((event) => event.cursor)).toEqual(
      [1, 2, 3].map((seq) => `${core.epoch}.${seq}`),
    );
    expect(ask?.groups).toHaveLength(3);
    expect(new Set(ask?.groups).size).toBe(3);
    expect(Object.isFrozen(ask?.groups)).toBe(true);
  });

  test("a discarded ask carries its discard event above received, and no open question", async () => {
    const { core } = pushCoreWith();
    await core.ask(askOf());
    core.discardAll("session-exit");
    expect(core.overview()[0]).toMatchObject({
      state: "discarded",
      unreceived: [{ type: "discarded", reason: "session-exit", cursor: `${core.epoch}.1` }],
      openQuestions: 0,
    });
  });

  test("lists the asks in the order they were created, owned and unchecked alike", async () => {
    const fixture = pushCoreWith();
    await fixture.core.ask(askOf({ askId: OTHER_ID }));
    fixture.table.add({ ownerKey: "main", tool: "ask", askIds: [ASK_ID], origin: MAIN_ORIGIN });
    await fixture.core.ask(askOf({ askId: ASK_ID }), callOf("ask", ASK_ID));
    const asks = fixture.core.overview();
    expect(asks.map((ask) => ask.askId)).toEqual([OTHER_ID, ASK_ID]);
    expect(asks.map((ask) => ask.owner?.ownerKey)).toEqual([undefined, "main"]);
  });

  test("shares nothing a caller could change", async () => {
    const { core } = pushCoreWith();
    await core.ask(askOf({ agentName: "Retry review" }));
    const [ask] = core.overview();
    expect(Object.isFrozen(ask)).toBe(true);
    expect(Object.isFrozen(ask?.unreceived)).toBe(true);
  });
});
