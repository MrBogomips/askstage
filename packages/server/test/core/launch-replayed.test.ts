import { describe, expect, test } from "bun:test";
import { replayNotice } from "../../src/core/core.ts";
import { ASK_ID, askOf, created } from "./fakes.ts";
import { callOf, MAIN_ORIGIN, pushCoreWith, REVIEWER_ORIGIN } from "./push-fakes.ts";

// Issue #14: a launch link opened a second time is a sign that someone else may hold it. ask-core
// keeps one notice for the agent per ask, handed over once, with the next tool result.

describe("a replayed launch link", () => {
  test("leaves one notice for the agent, naming the ask and what to do", async () => {
    const { core, askId } = await created();
    core.launchReplayed(askId);
    const notices = core.takeNotices();
    expect(notices).toEqual([replayNotice(askId)]);
    expect(notices[0]).toContain(`"${askId}"`);
    expect(notices[0]).toContain("used twice");
    expect(notices[0]).toContain("action close");
  });

  test("hands each notice over once", async () => {
    const { core, askId } = await created();
    core.launchReplayed(askId);
    expect(core.takeNotices()).toHaveLength(1);
    expect(core.takeNotices()).toEqual([]);
  });

  test("a second replay before the agent heard the first adds no second notice", async () => {
    const { core, askId } = await created();
    core.launchReplayed(askId);
    core.launchReplayed(askId);
    expect(core.takeNotices()).toEqual([replayNotice(askId)]);
  });

  test("an ask this session does not hold leaves no notice", async () => {
    const { core } = await created();
    core.launchReplayed("never-asked");
    expect(core.takeNotices()).toEqual([]);
  });

  describe("with owners (threat model, T-15)", () => {
    const OTHER_ASK = "review-x1";

    /** Owner A asks ASK_ID; owner B asks OTHER_ASK. Each call binds by its `tool_use_id`. */
    const twoOwners = async () => {
      const made = pushCoreWith();
      const { core, table } = made;
      table.add({
        ownerKey: "A",
        tool: "ask",
        askIds: [ASK_ID],
        toolUseId: "a1",
        origin: MAIN_ORIGIN,
      });
      await core.ask(askOf(), callOf("ask", ASK_ID, "a1"));
      table.add({
        ownerKey: "B",
        tool: "ask",
        askIds: [OTHER_ASK],
        toolUseId: "b1",
        origin: REVIEWER_ORIGIN,
      });
      await core.ask(askOf({ askId: OTHER_ASK }), callOf("ask", OTHER_ASK, "b1"));
      /** A call of `owner` on `askId`, bound as a tool handler binds it, then its notices. */
      const callBy = async (owner: string, askId: string, toolUseId: string) => {
        table.add({ ownerKey: owner, tool: "collect", askIds: [askId], toolUseId });
        await core.bind(callOf("collect", askId, toolUseId));
        return core.takeNotices(toolUseId);
      };
      return { ...made, callBy };
    };

    test("the notice goes to the owner's next call and not to another agent's", async () => {
      const { core, callBy } = await twoOwners();
      core.launchReplayed(ASK_ID);
      expect(await callBy("B", OTHER_ASK, "b2")).toEqual([]);
      expect(await callBy("A", ASK_ID, "a2")).toEqual([replayNotice(ASK_ID)]);
      expect(await callBy("A", ASK_ID, "a3")).toEqual([]);
    });

    test("a call bound to no record does not carry an owned ask's notice", async () => {
      const { core } = await twoOwners();
      core.launchReplayed(ASK_ID);
      expect(core.takeNotices()).toEqual([]);
      expect(core.takeNotices("never-bound")).toEqual([]);
    });

    test("once the owner has finished, the notice goes to the next call, whoever makes it", async () => {
      const { core, callBy } = await twoOwners();
      core.launchReplayed(ASK_ID);
      core.agentFinished("A");
      expect(await callBy("B", OTHER_ASK, "b2")).toEqual([replayNotice(ASK_ID)]);
    });

    test("a replay after the owner has finished goes to the next call, whoever makes it", async () => {
      const { core, callBy } = await twoOwners();
      core.agentFinished("A");
      core.launchReplayed(ASK_ID);
      expect(await callBy("B", OTHER_ASK, "b2")).toEqual([replayNotice(ASK_ID)]);
    });
  });
});
