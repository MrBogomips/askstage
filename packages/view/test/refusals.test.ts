import { describe, expect, test } from "bun:test";
import {
  isPageReason,
  LINE_GAP_MS,
  RefusalTally,
  refusalNotice,
  refusalPhrase,
  UNKEPT_NOTICE,
} from "../src/shell/refusals.ts";

// T-5, R-3: a page that floods the shell with refused messages costs it a bounded time per message.
// Issue #93: a message from another window is counted, never told to the user.

describe("D2, T-5: the tally of refused messages", () => {
  test("counts the page's refusals and names each reason once, in the order first seen", () => {
    const tally = new RefusalTally();
    tally.add("not-covered");
    tally.add("unknown-type");
    tally.add("not-covered");
    expect(tally.count).toBe(3);
    expect(tally.reasons).toEqual(["not-covered", "unknown-type"]);
    expect(tally.foreign).toBe(0);
  });

  test("a message from another window is counted apart and names no reason of the page", () => {
    const tally = new RefusalTally();
    tally.add("foreign-source");
    tally.add("foreign-source");
    expect(tally.count).toBe(0);
    expect(tally.reasons).toEqual([]);
    expect(tally.foreign).toBe(2);
    tally.add("locked");
    expect(tally.count).toBe(1);
    expect(tally.reasons).toEqual(["locked"]);
    expect(tally.foreign).toBe(2);
  });

  test("a burst is told once, with every reason counted (foreign-source too), and starts again after", () => {
    const tally = new RefusalTally();
    tally.add("locked");
    tally.add("foreign-source");
    tally.add("locked");
    expect(tally.takeBurst(0)).toEqual({
      total: 3,
      page: 2,
      line: "AskStage refused 3 message(s) in all: locked x2, foreign-source x1",
    });
    expect(tally.takeBurst(0)).toEqual({ total: 0, page: 0, line: "" });
    tally.add("foreign-source");
    expect(tally.takeBurst(LINE_GAP_MS)).toEqual({
      total: 1,
      page: 0,
      line: "AskStage refused 1 message(s) in all: foreign-source x1",
    });
    // The tally across bursts is not reset.
    expect(tally.count).toBe(2);
    expect(tally.foreign).toBe(2);
  });

  test("the page's count and reasons start again when its frame goes; the board-wide totals stay", () => {
    const tally = new RefusalTally();
    tally.add("not-covered");
    tally.add("foreign-source");
    tally.resetPage();
    expect(tally.count).toBe(0);
    expect(tally.reasons).toEqual([]);
    expect(tally.foreign).toBe(1);
    tally.add("locked");
    expect(tally.count).toBe(1);
    expect(tally.reasons).toEqual(["locked"]);
    // The burst's line still names what the earlier page did.
    expect(tally.takeBurst(0)).toEqual({
      total: 3,
      page: 1,
      line: "AskStage refused 3 message(s) in all: not-covered x1, foreign-source x1, locked x1",
    });
  });

  test("a refusal that is not of the page shown only counts for the console", () => {
    const tally = new RefusalTally();
    tally.addElsewhere("locked");
    expect(tally.count).toBe(0);
    expect(tally.reasons).toEqual([]);
    expect(tally.foreign).toBe(0);
    expect(tally.takeBurst(0)).toEqual({
      total: 1,
      page: 0,
      line: "AskStage refused 1 message(s) in all: locked x1",
    });
  });

  test("a flood of 100,000 refusals stays fast: each costs the same, not more as they grow", () => {
    const tally = new RefusalTally();
    const started = performance.now();
    for (let index = 0; index < 100_000; index += 1) tally.add("unknown-type");
    refusalNotice(tally.count, tally.reasons);
    tally.takeBurst(0);
    expect(performance.now() - started).toBeLessThan(250);
    expect(tally.count).toBe(100_000);
  });
});

describe("Issue #107: the console line is capped while bursts follow one another", () => {
  test("the first burst writes its line at once; a burst within the gap waits and merges with the ones after it", () => {
    const tally = new RefusalTally();
    tally.add("unknown-type");
    expect(tally.takeBurst(0).line).toBe("AskStage refused 1 message(s) in all: unknown-type x1");
    expect(tally.lineDueIn(0)).toBeUndefined();

    // Three more bursts inside the second: no line, and the notice's page count still moves.
    for (const now of [150, 300, 450]) {
      tally.add("unknown-type");
      tally.add("locked");
      const burst = tally.takeBurst(now);
      expect(burst).toMatchObject({ total: 2, page: 2, line: "" });
    }
    expect(tally.lineDueIn(450)).toBe(LINE_GAP_MS - 450);
    // The line that stands for all three carries their count.
    expect(tally.flushLine(LINE_GAP_MS)).toBe(
      "AskStage refused 6 message(s) in all: unknown-type x3, locked x3",
    );
    expect(tally.lineDueIn(LINE_GAP_MS)).toBeUndefined();
    expect(tally.flushLine(LINE_GAP_MS + 1)).toBe("");
  });

  test("a burst that comes after a quiet second writes its line at once", () => {
    const tally = new RefusalTally();
    tally.add("locked");
    tally.takeBurst(0);
    tally.add("locked");
    expect(tally.takeBurst(LINE_GAP_MS).line).toBe(
      "AskStage refused 1 message(s) in all: locked x1",
    );
  });

  test("an endless poster costs at most one line a second, and no count is lost", () => {
    const tally = new RefusalTally();
    const lines: string[] = [];
    // One burst every 150 ms for ten seconds, 20 refusals each, flushing as the shell's timer would.
    for (let now = 0; now <= 10_000; now += 150) {
      for (let index = 0; index < 20; index += 1) tally.add("unknown-type");
      const line = tally.takeBurst(now).line;
      if (line !== "") lines.push(line);
      const due = tally.lineDueIn(now);
      if (due !== undefined && due <= 150) {
        const flushed = tally.flushLine(now + due);
        if (flushed !== "") lines.push(flushed);
      }
    }
    const last = tally.lineDueIn(10_000);
    if (last !== undefined) lines.push(tally.flushLine(10_000 + last));
    expect(lines.length).toBeLessThanOrEqual(11);
    const counted = lines.map((line) => Number(/refused (\d+) message/.exec(line)?.[1]));
    expect(counted.reduce((sum, count) => sum + count, 0)).toBe(20 * 67);
  });
});

describe("Issue #93: what the user is told of a refused message", () => {
  const malformed = [
    "not-a-message",
    "wrong-version",
    "unknown-type",
    "question",
    "summary",
    "not-json",
    "too-deep",
  ] as const;

  test.each(malformed)("%s is a message that breaks the page rules", (reason) => {
    expect(refusalPhrase(reason)).toBe("a message that breaks the page rules");
  });

  test.each([
    ["too-large", "an answer too large to keep"],
    ["not-covered", "an answer to a question that is not this page's"],
    ["locked", "an answer to a question already sent or declined"],
    ["closed", "an answer after the session closed"],
    ["outdated-page", "an answer from an earlier version of the page or question"],
    ["outdated-question", "an answer from an earlier version of the page or question"],
    ["no-user-act", "an answer without a fresh act of yours in the page"],
    [
      "repeated-answer",
      "a second answer to the same question too soon after your last act (wait a few seconds, then confirm again)",
    ],
  ] as const)("%s is %s", (reason, phrase) => {
    expect(refusalPhrase(reason)).toBe(phrase);
  });

  test("a word outside the contract's table has the plain fallback, never its own text", () => {
    expect(refusalPhrase("stale")).toBe("an answer the session refused");
    expect(refusalPhrase("offline")).toBe("an answer the session refused");
  });

  test("the notice has a fixed form: the count, each phrase once in the order first seen, a closing line", () => {
    expect(refusalNotice(3, ["not-covered", "unknown-type", "not-a-message", "locked"])).toBe(
      "This page sent 3 message(s) AskStage did not take: an answer to a question that is not this page's; a message that breaks the page rules; an answer to a question already sent or declined. What AskStage holds is in the question list and in Review and send.",
    );
    expect(refusalNotice(1, ["outdated-page", "outdated-question"])).toBe(
      "This page sent 1 message(s) AskStage did not take: an answer from an earlier version of the page or question. What AskStage holds is in the question list and in Review and send.",
    );
  });

  test("the notice never grows with the number of reasons the session names", () => {
    const many = Array.from({ length: 1000 }, (_, index) => `reason-${index}`);
    const text = refusalNotice(1000, many);
    expect(text).toContain("an answer the session refused");
    expect(text).not.toContain("reason-");
    expect(text.length).toBeLessThan(400);
  });

  test("the notice never carries a contract reason code", () => {
    // `question`, `summary` and `locked` are words the plain phrases may use: the codes with a hyphen show.
    const codes = [
      ...malformed,
      "too-large",
      "not-covered",
      "outdated-page",
      "outdated-question",
      "no-user-act",
      "repeated-answer",
    ];
    const text = refusalNotice(9, codes);
    for (const code of codes.filter((code) => code.includes("-"))) {
      expect(text).not.toContain(code);
    }
  });
});

describe("Issue #105: a loss that is not the page's is not its refusal", () => {
  test("isPageReason is true for the reasons of the contract's table and for nothing else", () => {
    for (const reason of [
      "foreign-source",
      "not-a-message",
      "wrong-version",
      "unknown-type",
      "question",
      "summary",
      "not-json",
      "too-deep",
      "too-large",
      "not-covered",
      "locked",
      "closed",
      "outdated-page",
      "outdated-question",
      "no-user-act",
      "repeated-answer",
    ]) {
      expect(isPageReason(reason), reason).toBe(true);
    }
    for (const reason of ["offline", "unexpected", "stale", "unknown-question", "no-draft", ""]) {
      expect(isPageReason(reason), reason).toBe(false);
    }
  });

  test("an answer the session could not keep for a cause outside the table is told in the notice's own words, not counted as the page's", () => {
    const tally = new RefusalTally();
    tally.addUnkept("unknown-question");
    expect(tally.count).toBe(0);
    expect(tally.reasons).toEqual([]);
    expect(tally.unkept).toBe(1);
    // It is a burst of the page shown, so the notice shows; the console line carries the session's reason.
    expect(tally.takeBurst(0)).toEqual({
      total: 1,
      page: 1,
      line: "AskStage refused 1 message(s) in all: unknown-question x1",
    });
  });

  test("the session's reason is bounded and shows only plain characters in the console line", () => {
    const tally = new RefusalTally();
    tally.addUnkept(`x${"y".repeat(200)}\nsecret "value"`);
    const line = tally.takeBurst(0).line;
    expect(line.length).toBeLessThan(120);
    expect(line).not.toMatch(/[\n"]/);
  });

  test("the notice's own wording; with refusals of the page too, both sentences and one closing line", () => {
    expect(UNKEPT_NOTICE).toBe(
      "AskStage could not keep an answer of this page. What AskStage holds is in the question list and in Review and send.",
    );
    expect(refusalNotice(0, [], 1)).toBe(UNKEPT_NOTICE);
    expect(refusalNotice(2, ["locked"], 1)).toBe(
      "This page sent 2 message(s) AskStage did not take: an answer to a question already sent or declined. AskStage could not keep an answer of this page. What AskStage holds is in the question list and in Review and send.",
    );
    expect(refusalNotice(2, ["locked"])).toBe(
      "This page sent 2 message(s) AskStage did not take: an answer to a question already sent or declined. What AskStage holds is in the question list and in Review and send.",
    );
  });

  test("a loss that is not of the page shown (the connection) only counts for the console, and resetPage clears the unkept", () => {
    const tally = new RefusalTally();
    tally.addElsewhere("offline");
    expect(tally.unkept).toBe(0);
    tally.addUnkept("stale");
    tally.resetPage();
    expect(tally.unkept).toBe(0);
    expect(tally.takeBurst(0).page).toBe(0);
  });
});
