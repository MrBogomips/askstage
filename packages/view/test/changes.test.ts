import { describe, expect, test } from "bun:test";
import { SEND_HOLD_MS } from "../src/shell/answers.ts";
import { BoardChanges } from "../src/shell/changes.ts";

// The hold after a page's change (page contract, section 5.2; threat model, T-4): an answer a page
// changed a moment ago is left out of the review, and named in it.

const page = (questionId: string, number: number) =>
  ({ questionId, number, source: "page" }) as const;

describe("the hold after a page's answer", () => {
  test("a page's new answer is held for a second", () => {
    const changes = new BoardChanges();
    changes.paint([page("retries", 1)], 1_000);
    expect(changes.held("retries", 1_000)).toBe(true);
    expect(changes.held("retries", 1_000 + SEND_HOLD_MS - 1)).toBe(true);
    expect(changes.held("retries", 1_000 + SEND_HOLD_MS)).toBe(false);
  });

  test("the same draft painted again changes nothing; another draft number starts a new hold", () => {
    const changes = new BoardChanges();
    changes.paint([page("retries", 1)], 1_000);
    changes.paint([page("retries", 1)], 5_000);
    expect(changes.held("retries", 5_000)).toBe(false);
    changes.paint([page("retries", 2)], 6_000);
    expect(changes.held("retries", 6_000)).toBe(true);
  });

  test("an answer typed in the shell holds nothing", () => {
    const changes = new BoardChanges();
    changes.paint([{ questionId: "region", number: 3, source: "plain" }], 1_000);
    expect(changes.held("region", 1_000)).toBe(false);
  });

  test("a question with no answer is not held", () => {
    expect(new BoardChanges().held("nothing", 0)).toBe(false);
  });

  test("a page that keeps changing one answer holds it only while it does", () => {
    const changes = new BoardChanges();
    for (let at = 0; at < 10; at += 1) changes.paint([page("a", at + 1)], at * 100);
    expect(changes.held("a", 900)).toBe(true);
    expect(changes.held("a", 900 + SEND_HOLD_MS)).toBe(false);
  });
});

describe("the hold starts when the board comes into view", () => {
  test("a page's answer painted while the board was covered is held again from the showing", () => {
    const changes = new BoardChanges();
    changes.paint([page("a", 1)], 0);
    expect(changes.held("a", SEND_HOLD_MS + 500)).toBe(false);
    changes.shown(SEND_HOLD_MS + 500);
    expect(changes.held("a", SEND_HOLD_MS + 500)).toBe(true);
    expect(changes.held("a", 2 * SEND_HOLD_MS + 500)).toBe(false);
  });

  test("an answer typed in the shell is not held by the showing", () => {
    const changes = new BoardChanges();
    changes.paint([{ questionId: "a", number: 1, source: "plain" }], 0);
    changes.shown(100);
    expect(changes.held("a", 100)).toBe(false);
  });
});

describe("why an answer is held", () => {
  test("a page's change is a change; a board shown again says it was only shown", () => {
    const changes = new BoardChanges();
    changes.paint([page("a", 1)], 0);
    expect(changes.why("a")).toBe("changed");
    changes.shown(5_000);
    expect(changes.why("a")).toBe("shown");
    changes.paint([page("a", 2)], 9_000);
    expect(changes.why("a")).toBe("changed");
  });
});
