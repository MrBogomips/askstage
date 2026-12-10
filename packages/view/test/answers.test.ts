import { describe, expect, test } from "bun:test";
import { AnswerMarks, FRESH_MS, SEND_HOLD_MS } from "../src/shell/answers.ts";

// The answers drawer's hold and marks (page contract, section 5.2).

const page = (questionId: string, number: number) =>
  ({ questionId, number, source: "page" }) as const;

describe("D8: the hold after a page's answer", () => {
  test("a page's new answer holds Send for a second and is marked fresh for longer", () => {
    const marks = new AnswerMarks();
    marks.paint([page("retries", 1)], 1_000);
    expect(marks.held(1_000)).toBe(true);
    expect(marks.held(1_000 + SEND_HOLD_MS - 1)).toBe(true);
    expect(marks.held(1_000 + SEND_HOLD_MS)).toBe(false);
    expect(marks.marksOf("retries", 1_000 + SEND_HOLD_MS).fresh).toBe(true);
    expect(marks.marksOf("retries", 1_000 + FRESH_MS).fresh).toBe(false);
  });

  test("the same draft painted again changes nothing; another draft number starts a new hold", () => {
    const marks = new AnswerMarks();
    marks.paint([page("retries", 1)], 1_000);
    marks.paint([page("retries", 1)], 5_000);
    expect(marks.held(5_000)).toBe(false);
    marks.paint([page("retries", 2)], 6_000);
    expect(marks.held(6_000)).toBe(true);
  });

  test("an answer typed in the shell holds nothing and is not marked fresh", () => {
    const marks = new AnswerMarks();
    marks.paint([{ questionId: "region", number: 3, source: "plain" }], 1_000);
    expect(marks.held(1_000)).toBe(false);
    expect(marks.marksOf("region", 1_000).fresh).toBe(false);
    expect(marks.nextTurn(1_000)).toBeUndefined();
  });

  test("the next turn is when a hold or a fresh mark ends", () => {
    const marks = new AnswerMarks();
    marks.paint([page("a", 1)], 1_000);
    expect(marks.nextTurn(1_000)).toBe(1_000 + SEND_HOLD_MS);
    expect(marks.nextTurn(1_000 + SEND_HOLD_MS)).toBe(1_000 + FRESH_MS);
    expect(marks.nextTurn(1_000 + FRESH_MS)).toBeUndefined();
  });

  test("a page that keeps changing one answer holds Send only while it does", () => {
    const marks = new AnswerMarks();
    for (let at = 0; at < 10; at += 1) marks.paint([page("a", at + 1)], at * 100);
    expect(marks.held(900)).toBe(true);
    expect(marks.held(900 + SEND_HOLD_MS)).toBe(false);
  });
});

describe("D8: the hold starts when the board comes into view", () => {
  test("a page's answer painted while the board was covered is held again from the showing", () => {
    const marks = new AnswerMarks();
    marks.paint([{ questionId: "a", number: 1, source: "page" }], 0);
    expect(marks.held(SEND_HOLD_MS + 500)).toBe(false);
    marks.shown(SEND_HOLD_MS + 500);
    expect(marks.held(SEND_HOLD_MS + 500)).toBe(true);
    expect(marks.marksOf("a", SEND_HOLD_MS + 600).fresh).toBe(true);
    expect(marks.held(2 * SEND_HOLD_MS + 500)).toBe(false);
  });

  test("an answer typed in the shell is not held by the showing", () => {
    const marks = new AnswerMarks();
    marks.paint([{ questionId: "a", number: 1, source: "plain" }], 0);
    marks.shown(100);
    expect(marks.held(100)).toBe(false);
    expect(marks.marksOf("a", 100).fresh).toBe(false);
  });
});

describe("D8: an answer changed since the user read its value", () => {
  test("is marked until the user reads it again", () => {
    const marks = new AnswerMarks();
    marks.paint([page("a", 1)], 0);
    marks.read("a", 1);
    expect(marks.marksOf("a", 10_000).changedSinceRead).toBe(false);
    marks.paint([page("a", 2)], 10_000);
    expect(marks.marksOf("a", 10_000).changedSinceRead).toBe(true);
    marks.read("a", 2);
    expect(marks.marksOf("a", 10_000).changedSinceRead).toBe(false);
  });

  test("also after the answer was withdrawn and handed over again, or the page left and come back to", () => {
    const marks = new AnswerMarks();
    marks.paint([page("a", 1)], 0);
    marks.read("a", 1);
    marks.paint([], 1_000);
    marks.paint([page("a", 4)], 2_000);
    expect(marks.marksOf("a", 2_000).changedSinceRead).toBe(true);
  });

  test("is forgotten for a question no longer open to an answer", () => {
    const marks = new AnswerMarks();
    marks.paint([page("a", 1)], 0);
    marks.read("a", 1);
    marks.forget(["a"]);
    marks.paint([page("a", 2)], 1_000);
    expect(marks.marksOf("a", 1_000).changedSinceRead).toBe(false);
  });
});

describe("Ready · changed: the questions whose draft is not the one the user read", () => {
  test("only a question the user read, and whose draft is another number now", () => {
    const marks = new AnswerMarks();
    marks.read("a", 1);
    marks.read("b", 2);
    const rows = [
      { questionId: "a", number: 2 },
      { questionId: "b", number: 2 },
      { questionId: "c", number: 5 },
    ];
    expect([...marks.changedAmong(rows)]).toEqual(["a"]);
  });

  test("it does not depend on the page shown: the record outlives the card", () => {
    const marks = new AnswerMarks();
    marks.read("a", 1);
    marks.paint([], 0);
    expect(marks.changedAmong([{ questionId: "a", number: 3 }]).has("a")).toBe(true);
    marks.forget(["a"]);
    expect(marks.changedAmong([{ questionId: "a", number: 3 }]).size).toBe(0);
  });
});
