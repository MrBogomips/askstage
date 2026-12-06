import { describe, expect, test } from "bun:test";
import type { OutputEvent } from "@askstage/contract";
import { EventLog, frozenCopy } from "../../src/core/lifecycle/log.ts";
import { WHEN } from "./fakes.ts";

// The append-only event log: entries with their `seq` and command group, the index of the user's
// chat messages a reply may answer, and the tombstone's drop of what the agent has acknowledged.

const answer = (seq: number, questionId = "a"): OutputEvent => ({
  cursor: `e.${seq}`,
  type: "answer",
  questionId,
  value: { options: [], text: "x" },
  summary: "x",
  source: "plain",
  who: "Sara",
  when: WHEN,
});
const chat = (seq: number, questionId = "a"): OutputEvent => ({
  cursor: `e.${seq}`,
  type: "chat",
  questionId,
  who: "Sara",
  when: WHEN,
  text: "why?",
});
const closed = (seq: number): OutputEvent => ({
  cursor: `e.${seq}`,
  type: "closed",
  reason: "agent-finished",
});

describe("appending", () => {
  test("numbers entries from 1 in order, one group per command", () => {
    const log = new EventLog();
    expect(log.latestSeq).toBe(0);
    const first = log.append([answer(1)]);
    const second = log.append([answer(2, "b"), chat(3, "b")]);
    expect(first.map(({ seq, group }) => [seq, group])).toEqual([[1, 1]]);
    expect(second.map(({ seq, group }) => [seq, group])).toEqual([
      [2, 2],
      [3, 2],
    ]);
    expect(log.latestSeq).toBe(3);
  });

  test("freezes what it holds and keeps a copy of what it was given", () => {
    const log = new EventLog();
    const event = answer(1);
    const [entry] = log.append([event]);
    expect(Object.isFrozen(entry)).toBe(true);
    expect(Object.isFrozen(entry?.event)).toBe(true);
    expect(entry?.event).not.toBe(event);
    expect(entry?.event).toEqual(event);
  });
});

describe("reading", () => {
  const filled = () => {
    const log = new EventLog();
    log.append([answer(1)]);
    log.append([chat(2, "b")]);
    log.append([answer(3, "b")]);
    return log;
  };

  test("`after` gives the entries above a seq, `at` gives one", () => {
    const log = filled();
    expect(log.after(0).map(({ seq }) => seq)).toEqual([1, 2, 3]);
    expect(log.after(2).map(({ seq }) => seq)).toEqual([3]);
    expect(log.after(3)).toEqual([]);
    expect(log.after(99)).toEqual([]);
    expect(log.at(2)?.event.type).toBe("chat");
    expect(log.at(0)).toBeUndefined();
    expect(log.at(4)).toBeUndefined();
  });

  test("`isChat` knows the cursors of the user's chat messages, and of nothing else", () => {
    const log = filled();
    expect(log.isChat("e.2")).toBe(true);
    expect(log.isChat("e.1")).toBe(false);
    expect(log.isChat("e.3")).toBe(false);
    expect(log.isChat("e.9")).toBe(false);
  });

  test("an event that is not a chat message, as the closed event is, is no reply target", () => {
    const log = filled();
    log.append([closed(4)]);
    expect(log.isChat("e.4")).toBe(false);
    expect(log.after(3).map(({ event }) => event.type)).toEqual(["closed"]);
  });
});

describe("having acted", () => {
  test("an answer, a decline or a postpone counts; a chat message and a closed event do not", () => {
    const log = new EventLog();
    log.append([chat(1)]);
    log.append([closed(2)]);
    expect(log.hasActed()).toBe(false);
    log.append([{ cursor: "e.3", type: "postponed", questionId: "a", who: "S", when: WHEN }]);
    expect(log.hasActed()).toBe(true);
    const declined = new EventLog();
    declined.append([{ cursor: "e.1", type: "declined", questionId: "a", who: "S", when: WHEN }]);
    expect(declined.hasActed()).toBe(true);
  });
});

describe("a tombstone's drop", () => {
  test("drops the entries through a seq, never renumbers, and keeps numbering on", () => {
    const log = new EventLog();
    for (const seq of [1, 2, 3]) log.append([answer(seq)]);
    log.dropThrough(2);
    expect(log.after(0).map(({ seq }) => seq)).toEqual([3]);
    expect(log.at(2)).toBeUndefined();
    expect(log.at(3)?.seq).toBe(3);
    expect(log.latestSeq).toBe(3);
    log.append([closed(4)]);
    expect(log.after(2).map(({ seq }) => seq)).toEqual([3, 4]);
    expect(log.latestSeq).toBe(4);
  });

  test("a drop at or below what is dropped already, or past the latest, is safe", () => {
    const log = new EventLog();
    log.append([answer(1)]);
    log.append([answer(2)]);
    log.dropThrough(0);
    expect(log.after(0)).toHaveLength(2);
    log.dropThrough(1);
    log.dropThrough(1);
    expect(log.after(0).map(({ seq }) => seq)).toEqual([2]);
    log.dropThrough(99);
    expect(log.after(0)).toEqual([]);
    expect(log.latestSeq).toBe(2);
  });

  test("forgetting the chat index leaves the entries", () => {
    const log = new EventLog();
    log.append([chat(1)]);
    log.forgetChats();
    expect(log.isChat("e.1")).toBe(false);
    expect(log.after(0)).toHaveLength(1);
  });
});

describe("frozenCopy", () => {
  test("is a deep, frozen copy that shares nothing with its source", () => {
    const source = { a: { b: [1, { c: 2 }] } };
    const copy = frozenCopy(source);
    expect(copy).toEqual(source);
    expect(copy.a).not.toBe(source.a);
    expect(Object.isFrozen(copy.a.b[1])).toBe(true);
    source.a.b.push(3);
    expect(copy.a.b).toHaveLength(2);
  });
});
