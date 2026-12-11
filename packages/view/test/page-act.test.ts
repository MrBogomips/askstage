import { describe, expect, test } from "bun:test";
import { AnswerActs } from "../src/shell/page-act.ts";

// A page's answer needs the user's act, one answer for each question (page contract, 4.6 and 5.2; Issue #211;
// threat model, T-4 and T-16). The browser's two words, the activation and the focus, are the test's.

const make = (initial: { acted?: boolean } = {}) => {
  let active = true;
  let focused = initial.acted ?? true;
  const polls = new Set<() => void>();
  const acts = new AnswerActs({
    acted: () => active && focused,
    active: () => active,
    poll: (run) => {
      polls.add(run);
      return () => polls.delete(run);
    },
  });
  return {
    acts,
    polls,
    // The browser's five seconds pass with no act, and the latch's timer looks.
    lapse: () => {
      active = false;
      for (const run of [...polls]) run();
    },
    // The user acts: a new activation, with the focus in the frame.
    act: () => {
      active = true;
      focused = true;
    },
    // The focus is elsewhere in the shell (a click there raises the activation too).
    leaveFrame: () => {
      focused = false;
    },
  };
};

describe("AnswerActs: an answer is taken only on the user's act", () => {
  test("takes an answer while the activation is live and the frame holds the focus", () => {
    expect(make().acts.take("q1")).toBeUndefined();
  });

  test("refuses it without an activation: a page's script, a timer, a default", () => {
    const { acts, lapse } = make();
    lapse();
    expect(acts.take("q1")).toBe("no-user-act");
  });

  test("refuses it with the activation live and the focus outside the frame", () => {
    const { acts, leaveFrame } = make();
    leaveFrame();
    expect(acts.take("q1")).toBe("no-user-act");
  });

  test("refuses it where the browser says nothing of an activation: it fails closed", () => {
    const acts = new AnswerActs({ acted: () => false, active: () => false, poll: () => () => {} });
    expect(acts.take("q1")).toBe("no-user-act");
  });

  test("one act gives one answer to each question: two questions are both taken, the same one twice is not", () => {
    const { acts, polls } = make();
    expect(acts.take("q1")).toBeUndefined();
    expect(acts.take("q2")).toBeUndefined();
    expect(acts.take("q1")).toBe("repeated-answer");
    expect(acts.take("q2")).toBe("repeated-answer");
    expect(polls.size).toBe(1);
  });

  test("a refusal for want of an act is told apart from the refusal of a second answer", () => {
    const { acts, leaveFrame } = make();
    expect(acts.take("q1")).toBeUndefined();
    leaveFrame();
    expect(acts.take("q1")).toBe("no-user-act");
  });

  test("a new act, after the activation lapsed, gives a new answer to each question; the timer stops when the latches clear", () => {
    const { acts, lapse, act, polls } = make();
    expect(acts.take("q1")).toBeUndefined();
    expect(acts.take("q2")).toBeUndefined();
    lapse();
    expect(polls.size).toBe(0);
    expect(acts.take("q1")).toBe("no-user-act");
    act();
    expect(acts.take("q1")).toBeUndefined();
    expect(acts.take("q2")).toBeUndefined();
    expect(polls.size).toBe(1);
  });

  test("a click while the activation lives is not seen as a new act: the second answer to a question waits for the lapse", () => {
    const { acts, act } = make();
    expect(acts.take("q1")).toBeUndefined();
    act();
    expect(acts.take("q1")).toBe("repeated-answer");
    expect(acts.take("q2")).toBeUndefined();
  });
});
