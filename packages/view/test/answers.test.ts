import { describe, expect, test } from "bun:test";
import { AnswerMarks } from "../src/shell/answers.ts";

// What the user read of an answer (page contract, section 5.2; threat model, T-4).

describe("an answer changed since the user read its value", () => {
  test("is marked until the user reads it again", () => {
    const marks = new AnswerMarks();
    marks.read("a", 1);
    expect(marks.readAnother("a", 1)).toBe(false);
    expect(marks.readAnother("a", 2)).toBe(true);
    marks.read("a", 2);
    expect(marks.readAnother("a", 2)).toBe(false);
  });

  test("an answer the user never read is not marked", () => {
    expect(new AnswerMarks().readAnother("a", 7)).toBe(false);
  });

  test("is forgotten for a question no longer open to an answer", () => {
    const marks = new AnswerMarks();
    marks.read("a", 1);
    marks.forget(["a"]);
    expect(marks.readAnother("a", 2)).toBe(false);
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

  test("it does not depend on the page shown: the record outlives the row", () => {
    const marks = new AnswerMarks();
    marks.read("a", 1);
    expect(marks.changedAmong([{ questionId: "a", number: 3 }]).has("a")).toBe(true);
    marks.forget(["a"]);
    expect(marks.changedAmong([{ questionId: "a", number: 3 }]).size).toBe(0);
  });
});
