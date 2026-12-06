import { describe, expect, test } from "bun:test";
import { THREAD_WINDOW } from "@askstage/contract";
import type { AskCore, ShellCommand } from "../../src/core/index.ts";
import {
  answer,
  CLOSE,
  createdPaged,
  DELIVERY,
  draft,
  draftOf,
  openView,
  pagedAskOf,
  WHEN,
} from "./fakes.ts";
import { fakeWriter, snapshotCoreWith } from "./snapshot-fakes.ts";

// D6: after a closing, by the user or by the agent, every command of the shell is refused, the
// drafts are discarded and counted for the user, and nothing of them reaches the agent.

// Every kind of shell command, as the shell would send it on the ask as the board shows it now.
const everyCommand = (core: AskCore, askId: string): ShellCommand[] => [
  draftOf(core, askId, "rollout", "late"),
  draftOf(core, askId, "retention"),
  { kind: "send", answers: [{ questionId: "guarantee", draft: 1 }] },
  { kind: "postpone", questionId: "retries" },
  { kind: "decline", questionId: "retries", reason: "no" },
  { kind: "chat", text: "Still there?" },
  { kind: "close" },
];

// The paged ask with two drafts held, and one answer sent.
const withDrafts = async () => {
  const fixture = await createdPaged();
  const { core, askId } = fixture;
  answer(core, askId, "retention");
  draft(core, askId, "guarantee", "At least once");
  draft(core, askId, "rollout", { order: ["eu"] });
  fixture.heard.length = 0;
  return fixture;
};

const expectAllRefused = (core: AskCore, askId: string) => {
  for (const command of everyCommand(core, askId)) {
    expect(core.shellCommand(askId, command)).toMatchObject({ ok: false, refusal: "closed" });
  }
};

describe("after the agent closes", () => {
  test("D6: every shell command is refused closed, and nothing is heard or logged", async () => {
    const { core, askId, heard } = await withDrafts();
    core.update({ askId, actions: [CLOSE] });
    heard.length = 0;
    const latest = core.read(askId, `${core.epoch}.0`);
    expectAllRefused(core, askId);
    expect(heard).toEqual([]);
    expect(core.read(askId, `${core.epoch}.0`)).toEqual(latest);
  });

  test("D6: the drafts are discarded and counted in closing.discardedDrafts", async () => {
    const { core, askId } = await withDrafts();
    core.update({ askId, actions: [CLOSE] });
    const { status } = openView(core.board(askId));
    expect(status.closed).toEqual({ by: "agent", reason: CLOSE.reason, discardedDrafts: 2 });
    expect(status.questions.filter((question) => question.draft !== undefined)).toEqual([]);
  });

  test("D6: the agent's reason goes into the thread with closing: true", async () => {
    const { core, askId } = await withDrafts();
    core.update({ askId, actions: [{ action: "reply", text: "Last note." }, CLOSE] });
    expect(openView(core.board(askId)).status.thread).toEqual([
      { from: "agent", text: "Last note.", when: WHEN },
      { from: "agent", text: CLOSE.reason, when: WHEN, closing: true },
    ]);
  });

  test("D6: the agent's collect gets no event and no count of the discarded drafts", async () => {
    const { core, askId } = await withDrafts();
    core.update({ askId, actions: [CLOSE] });
    const read = core.read(askId, `${core.epoch}.1`);
    expect(read).toMatchObject({ kind: "events", state: "closed", events: [] });
    expect(JSON.stringify(core.read(askId, `${core.epoch}.0`))).not.toContain("iscarded");
    expect(JSON.stringify(core.overview())).not.toContain("iscarded");
    expect(JSON.stringify(core.question(askId, "rollout"))).not.toContain("iscarded");
  });
});

describe("after the user closes", () => {
  test("D6: every shell command is refused closed", async () => {
    const { core, askId } = await withDrafts();
    expect(core.shellCommand(askId, { kind: "close" }).ok).toBe(true);
    expectAllRefused(core, askId);
    expect(core.board(askId)).toMatchObject({ state: "closed", closed: "user" });
  });

  test("D6: the drafts are discarded and counted, and the closed event carries no count", async () => {
    const { core, askId } = await withDrafts();
    const outcome = core.shellCommand(askId, { kind: "close" });
    if (!outcome.ok) throw new Error(outcome.detail);
    const { status } = openView(core.board(askId));
    expect(status.closed).toEqual({ by: "user", discardedDrafts: 2 });
    expect(status.questions.some((question) => question.draft !== undefined)).toBe(false);
    expect(outcome.groups).toEqual([
      [
        {
          type: "closed",
          by: "user",
          unanswered: ["guarantee", "retries", "rollout"],
          who: "Ada Lovelace",
          when: WHEN,
          cursor: `${core.epoch}.2`,
        },
      ],
    ]);
    expect(core.update({ askId, actions: [{ action: "activity", text: "x" }] })).toEqual({
      kind: "closed",
      askId,
    });
  });
});

describe("a subagent's finish", () => {
  test("D6: closes the ask for Askstage, discarding and counting the drafts", async () => {
    const { core, table } = snapshotCoreWith({ git: "Ada Lovelace" });
    table.add({ ownerKey: "reviewer-1", tool: "ask", askIds: ["owned-k3"] });
    await core.ask(pagedAskOf({ askId: "owned-k3" }), { tool: "ask", askIds: ["owned-k3"] });
    draft(core, "owned-k3", "rollout", "x");
    core.agentFinished("reviewer-1");
    expect(openView(core.board("owned-k3")).status.closed).toEqual({
      by: "askstage",
      discardedDrafts: 1,
    });
    expectAllRefused(core, "owned-k3");
  });
});

describe("what a record of the session holds of the discarded drafts", () => {
  // Contract 6.3: no count of drafts reaches the agent; the spike shows the count to the user only.
  // The Snapshot's ask keeps the shell's `status.closed`, count included, in a file the agent reads.
  test("D6: a closed ask's Snapshot carries no count of discarded drafts", async () => {
    const writer = fakeWriter();
    const { core } = snapshotCoreWith({ snapshots: { writer: writer.writer } });
    await core.ask(pagedAskOf());
    draft(core, "pick-db-x7k2", "rollout", "x");
    core.update({ askId: "pick-db-x7k2", actions: [CLOSE] });
    await core.snapshot("pick-db-x7k2");
    expect(JSON.stringify(writer.written)).not.toContain("discardedDrafts");
  });

  test("D6: the page files are not touched by a closing", async () => {
    const { core, askId, pageFiles } = await withDrafts();
    const reads = pageFiles.reads.length;
    core.update({ askId, actions: [CLOSE] });
    expect(pageFiles.reads).toHaveLength(reads);
    expect(core.page(askId, DELIVERY)?.rev).toBe(1);
  });
});

describe("a Snapshot's thread", () => {
  test("holds every message the session keeps, not only the board's window of THREAD_WINDOW", async () => {
    const writer = fakeWriter();
    const { core } = snapshotCoreWith({ snapshots: { writer: writer.writer } });
    await core.ask(pagedAskOf());
    const count = THREAD_WINDOW + 1;
    for (let index = 0; index < count; index += 1) {
      const outcome = core.update({
        askId: "pick-db-x7k2",
        actions: [{ action: "reply", text: `reply ${index}` }],
      });
      expect(outcome.kind).toBe("updated");
    }
    await core.snapshot("pick-db-x7k2");
    const texts = (writer.written.at(-1)?.ask.status.thread ?? []).map((entry) => entry.text);
    expect(texts).toHaveLength(count);
    expect(texts[0]).toBe("reply 0");
    // The board still gets its window.
    const board = core.board("pick-db-x7k2");
    expect(board?.state === "discarded" ? [] : board?.status.thread).toHaveLength(THREAD_WINDOW);
  });
});
