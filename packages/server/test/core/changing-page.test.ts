import { describe, expect, test } from "bun:test";
import { pageReadDetail } from "../../src/core/lifecycle/updates.ts";
import { ASK_ID, createdPaged, DELIVERY, PROBE, pagedAskOf } from "./fakes.ts";

// Issue #128: the reason of a page file that kept changing is the one of a file that is no regular
// file of the pages folder, not-a-file; the detail the agent reads says what happened and what to do.

const LINK_WORDING =
  "is not a regular file of the pages folder with one name, reached through no link";

describe("the detail of a refused page file", () => {
  test("a file that kept changing says so, and says to write it once and declare it again", () => {
    const detail = pageReadDetail(DELIVERY, { reason: "not-a-file", changing: true });
    expect(detail).toContain(`"${DELIVERY}"`);
    expect(detail).toContain("kept changing");
    expect(detail).toContain("change time");
    expect(detail).toContain("write the file once, then declare it again");
    expect(detail).not.toContain("link");
  });

  test("the other not-a-file refusals keep the wording about links", () => {
    expect(pageReadDetail(DELIVERY, { reason: "not-a-file" })).toBe(
      `the page file "${DELIVERY}" ${LINK_WORDING}`,
    );
  });

  test("every other reason is worded as before", () => {
    expect(pageReadDetail(DELIVERY, { reason: "not-found" })).toBe(
      `the page file "${DELIVERY}" does not exist`,
    );
  });
});

describe("through ask and update", () => {
  test("an ask that declares a page that kept changing is invalid, with the remedy", async () => {
    const { core, pageFiles } = await createdPaged();
    pageFiles.refuse(PROBE, "not-a-file", true);
    const outcome = await core.ask(pagedAskOf({ askId: "other-ask-x7k2" }));
    expect(outcome).toMatchObject({ kind: "invalid" });
    const message = JSON.stringify(outcome);
    expect(message).toContain("kept changing");
    expect(message).toContain("declare it again");
  });

  test("an update that declares a page that kept changing is refused, with the remedy", async () => {
    const { core, pageFiles } = await createdPaged();
    pageFiles.refuse(PROBE, "not-a-file", true);
    const outcome = core.update({
      askId: ASK_ID,
      actions: [{ action: "page", file: PROBE, questions: ["rollout"] }],
    });
    expect(outcome).toMatchObject({ kind: "refused", index: 0 });
    expect(JSON.stringify(outcome)).toContain("write the file once, then declare it again");
  });

  test("a plain not-a-file refusal is told as before", async () => {
    const { core, pageFiles } = await createdPaged();
    pageFiles.refuse(PROBE, "not-a-file");
    const outcome = core.update({
      askId: ASK_ID,
      actions: [{ action: "page", file: PROBE, questions: ["rollout"] }],
    });
    expect(JSON.stringify(outcome)).toContain(LINK_WORDING);
  });
});
