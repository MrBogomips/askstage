import { describe, expect, test } from "bun:test";
import { AskCore, type PageFiles } from "../../src/core/index.ts";
import { ASK_ID, created, createdPaged, DELIVERY, OTHER, PROBE, pagedAskOf } from "./fakes.ts";

// Issue #127: a page written a moment ago is waited for before the synchronous step that builds the
// ask or applies the update, never inside it. ask-core asks the call's page files to have the files
// the request names ready; the reads then answer from what was read.

describe("the page files a call has ready", () => {
  test("an ask has the files of its pages ready, in order, before it reads them", async () => {
    const { pageFiles } = await createdPaged();
    expect(pageFiles.prepared).toEqual([{ call: 1, files: [DELIVERY, PROBE] }]);
    expect(pageFiles.readCalls.every((call) => call === 1)).toBe(true);
  });

  test("an ask with no pages has nothing ready", async () => {
    const { pageFiles } = await created();
    expect(pageFiles.prepared).toEqual([{ call: 1, files: [] }]);
  });

  test("an update has ready the files its page actions name, and only those", async () => {
    const { core, pageFiles } = await createdPaged();
    const request = {
      askId: ASK_ID,
      actions: [
        { action: "page", file: OTHER, questions: ["rollout"] },
        { action: "delete", questionId: "retention" },
      ],
    };
    const pages = await core.readyPages(request);
    expect(pageFiles.prepared.at(-1)).toEqual({ call: 2, files: [OTHER] });
    const outcome = core.update(request, pages);
    expect(outcome).toMatchObject({
      kind: "updated",
      applied: [{ action: "page", file: OTHER }, { action: "delete" }],
    });
    // The read was made by the call that had the file ready: no third call was opened.
    expect(pageFiles.calls()).toBe(2);
    expect(pageFiles.readCalls.at(-1)).toBe(2);
  });

  test("a request that is not valid has no file ready, and is refused as before", async () => {
    const { core, pageFiles } = await createdPaged();
    const before = pageFiles.prepared.length;
    const request = { askId: ASK_ID, actions: [{ action: "page", file: "../x", questions: [] }] };
    const pages = await core.readyPages(request);
    expect(pageFiles.prepared).toHaveLength(before);
    expect(core.update(request, pages)).toMatchObject({ kind: "invalid" });
  });

  test("an update with no file ready of its own still reads through a call of its own", async () => {
    const { core, pageFiles } = await createdPaged();
    const outcome = core.update({
      askId: ASK_ID,
      actions: [{ action: "page", file: PROBE, questions: ["rollout"] }],
    });
    expect(outcome).toMatchObject({ kind: "updated" });
    expect(pageFiles.calls()).toBe(2);
  });

  // Issue #127: what the core awaits while a page is waited for is the call's `prepare`, so the
  // process goes on: a timer fires while an ask and an update wait, and each ends as it would.
  test("an ask and an update wait for their files without stopping the process", async () => {
    const { ports } = await createdPaged();
    const waiting: PageFiles = {
      read: ports.pages.read,
      forCall: () => {
        const call = ports.pages.forCall?.();
        if (call === undefined) throw new Error("the page files have no call");
        return {
          read: call.read,
          prepare: async (files) => {
            await Bun.sleep(40);
            await call.prepare?.(files);
          },
        };
      },
    };
    const slow = new AskCore({ ...ports, pages: waiting });
    let ticks = 0;
    const timer = setInterval(() => {
      ticks++;
    }, 1);
    try {
      const outcome = await slow.ask(pagedAskOf({ askId: "slow-ask-x7k2" }));
      expect(outcome).toMatchObject({ kind: "created" });
      const afterAsk = ticks;
      expect(afterAsk).toBeGreaterThan(10);
      const request = {
        askId: "slow-ask-x7k2",
        actions: [{ action: "page", file: OTHER, questions: ["rollout"] }],
      };
      const pages = await slow.readyPages(request);
      expect(ticks - afterAsk).toBeGreaterThan(10);
      expect(slow.update(request, pages)).toMatchObject({ kind: "updated" });
    } finally {
      clearInterval(timer);
    }
  });
});
