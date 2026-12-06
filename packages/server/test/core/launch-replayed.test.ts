import { describe, expect, test } from "bun:test";
import { replayNotice } from "../../src/core/core.ts";
import { created } from "./fakes.ts";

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
});
