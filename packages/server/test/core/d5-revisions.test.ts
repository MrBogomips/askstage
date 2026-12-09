import { describe, expect, test } from "bun:test";
import type { PageFileRefusal } from "../../src/core/index.ts";
import {
  ASK_ID,
  coreWith,
  createdPaged,
  DELIVERY,
  OTHER,
  openView,
  PROBE,
  pagedAskOf,
} from "./fakes.ts";

// D5: a page file is read once, when it is declared; a page's revision is never used twice in an
// ask; a file that cannot be read refuses the whole ask, or the whole update, with nothing changed.

const BAD = ".askstage/pages/bad.html";
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);
type Core = Awaited<ReturnType<typeof createdPaged>>["core"];
const pagesOf = (core: Core) =>
  openView(core.board(ASK_ID)).document.pages.map(({ file, rev }) => `${file}@${rev}`);

describe("the calls that read page files", () => {
  test("D5: every page file of an ask is read in one call, and each update is a call of its own", async () => {
    const { core, askId, pageFiles } = await createdPaged();
    // The paged ask declares two page files; both were read by the ask's own call.
    expect(pageFiles.reads).toEqual([DELIVERY, PROBE]);
    expect(pageFiles.readCalls).toEqual([1, 1]);
    core.update({
      askId,
      actions: [
        { action: "page", file: DELIVERY, questions: ["guarantee", "retries"] },
        { action: "page", file: PROBE, questions: ["rollout"] },
      ],
    });
    core.update({ askId, actions: [{ action: "page", file: PROBE, questions: ["rollout"] }] });
    expect(pageFiles.readCalls).toEqual([1, 1, 2, 2, 3]);
    expect(pageFiles.calls()).toBe(3);
  });
});

describe("revisions", () => {
  test("D5: a page's revision goes up by one at each declaration of its file", async () => {
    const { core, askId } = await createdPaged();
    for (const rev of [2, 3]) {
      const outcome = core.update({
        askId,
        actions: [{ action: "page", file: PROBE, questions: ["rollout"] }],
      });
      expect(outcome).toMatchObject({ applied: [{ action: "page", file: PROBE, rev }] });
    }
    expect(pagesOf(core)).toEqual([`${DELIVERY}@1`, `${PROBE}@3`]);
  });

  test("D5: a revision is never reused after the page is removed and declared again", async () => {
    const { core, askId } = await createdPaged();
    // The probe page loses its only question to a plain form, and goes.
    core.update({
      askId,
      actions: [{ action: "change", questionId: "rollout", plain: { text: "?" } }],
    });
    expect(pagesOf(core)).toEqual([`${DELIVERY}@1`]);
    expect(core.page(askId, PROBE)).toBeUndefined();
    core.update({ askId, actions: [{ action: "page", file: PROBE, questions: ["rollout"] }] });
    expect(pagesOf(core)).toEqual([`${DELIVERY}@1`, `${PROBE}@2`]);
    // Removed and declared again in one update.
    const again = core.update({
      askId,
      actions: [
        { action: "change", questionId: "rollout", plain: { text: "?" } },
        { action: "page", file: PROBE, questions: ["rollout"] },
      ],
    });
    expect(again).toMatchObject({ kind: "updated" });
    expect(pagesOf(core)).toEqual([`${DELIVERY}@1`, `${PROBE}@3`]);
    // Its question deleted, then added again on the page.
    core.update({
      askId,
      actions: [
        { action: "delete", questionId: "rollout" },
        { action: "add", question: { id: "rollout", title: "Rollout order" } },
        { action: "page", file: PROBE, questions: ["rollout"] },
      ],
    });
    expect(pagesOf(core)).toEqual([`${DELIVERY}@1`, `${PROBE}@4`]);
  });

  test("D5: two files count their revisions apart, so a page is told apart by file and revision", async () => {
    const { core, askId } = await createdPaged();
    core.update({ askId, actions: [{ action: "page", file: OTHER, questions: ["rollout"] }] });
    expect(pagesOf(core)).toEqual([`${DELIVERY}@1`, `${OTHER}@1`]);
  });
});

describe("a file read once, when declared", () => {
  test("D5: the page served is the one read when it was declared, until a page action reads it again", async () => {
    const { core, askId, pageFiles } = await createdPaged();
    pageFiles.write(DELIVERY, "<p>Delivery, revision B</p>");
    expect(core.page(askId, DELIVERY)).toMatchObject({ file: DELIVERY, rev: 1 });
    expect(text(core.page(askId, DELIVERY)?.bytes)).toBe("<p>Delivery, revision A</p>");
    const reads = pageFiles.reads.length;
    core.update({
      askId,
      actions: [{ action: "page", file: DELIVERY, questions: ["guarantee", "retries"] }],
    });
    expect(pageFiles.reads.slice(reads)).toEqual([DELIVERY]);
    expect(core.page(askId, DELIVERY)?.rev).toBe(2);
    expect(text(core.page(askId, DELIVERY)?.bytes)).toBe("<p>Delivery, revision B</p>");
  });

  test("D5: a file the ask does not show is not served", async () => {
    const { core, askId } = await createdPaged();
    expect(core.page(askId, OTHER)).toBeUndefined();
    expect(core.page("other", DELIVERY)).toBeUndefined();
  });
});

describe("an unreadable file", () => {
  const REASONS: readonly PageFileRefusal[] = [
    "invalid-path",
    "not-found",
    "not-a-file",
    "too-large",
    "not-text",
  ];

  test.each(REASONS)("D5: refuses the whole ask, creating nothing (%s)", async (reason) => {
    const { core, calls, pageFiles } = coreWith({ git: "Ada Lovelace" });
    pageFiles.refuse(PROBE, reason);
    const outcome = await core.ask(pagedAskOf());
    expect(outcome).toMatchObject({
      kind: "invalid",
      problems: [{ path: "/pages/1/file", field: "pages[1].file" }],
    });
    if (outcome.kind !== "invalid") throw new Error(outcome.kind);
    expect(outcome.problems[0]?.message).toContain(PROBE);
    expect(calls).not.toContain(`link ${ASK_ID}`);
    expect(core.board(ASK_ID)).toBeUndefined();
    expect(core.overview()).toEqual([]);
  });

  test("D5: a missing file refuses the ask, and the ask is created once the file is there", async () => {
    const { core, pageFiles } = coreWith();
    const missing = pagedAskOf({
      pages: [{ file: BAD, questions: ["guarantee", "retries", "rollout"] }],
    });
    expect((await core.ask(missing)).kind).toBe("invalid");
    pageFiles.write(BAD, "<p>now here</p>");
    expect((await core.ask(missing)).kind).toBe("created");
    expect(pagesOf(core)).toEqual([`${BAD}@1`]);
  });

  test.each(REASONS)("D5: refuses the whole update, with nothing changed (%s)", async (reason) => {
    const { core, askId, heard, pageFiles } = await createdPaged();
    pageFiles.refuse(BAD, reason);
    const before = core.board(askId);
    const outcome = core.update({
      askId,
      actions: [
        { action: "add", question: { id: "launch", title: "Launch" } },
        { action: "page", file: DELIVERY, questions: ["guarantee", "retries"] },
        { action: "page", file: BAD, questions: ["launch"] },
      ],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 2 });
    if (outcome.kind !== "refused") throw new Error(outcome.kind);
    expect(outcome.detail).toContain(BAD);
    expect(core.board(askId)).toEqual(before as never);
    expect(heard).toEqual([]);
    // No revision was spent on the refused update.
    core.update({
      askId,
      actions: [{ action: "page", file: DELIVERY, questions: ["guarantee", "retries"] }],
    });
    expect(pagesOf(core)).toEqual([`${DELIVERY}@2`, `${PROBE}@1`]);
  });
});
