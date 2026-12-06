// The asking-rule texts: one agent-facing text for each rule of the closed set, in its order, for
// the skill that describes the rules to agents.

import { describe, expect, test } from "bun:test";
import { ASKING_RULE_TEXTS, ASKING_RULES } from "../src/index.ts";
import { WITH_REFERENCES_DESCRIPTION } from "../src/push/references.ts";

describe("the asking-rule texts", () => {
  test("hold one text for each rule of the closed set, in its order", () => {
    expect(Object.keys(ASKING_RULE_TEXTS)).toEqual([...ASKING_RULES]);
  });

  test("are non-empty, single-line and hold no undefined", () => {
    for (const rule of ASKING_RULES) {
      const text = ASKING_RULE_TEXTS[rule];
      expect(text.trim()).not.toBe("");
      expect(text).not.toContain("undefined");
      expect(text).not.toContain("\n");
    }
  });

  test("give the with-references rule the text that describes the hook's predicate", () => {
    expect(ASKING_RULE_TEXTS["with-references"]).toBe(WITH_REFERENCES_DESCRIPTION);
  });

  test("tell the none rule's agent that it chooses by complexity", () => {
    expect(ASKING_RULE_TEXTS.none).toContain("No question is taken from AskUserQuestion");
    expect(ASKING_RULE_TEXTS.none).toContain("how complex it is");
  });

  test("tell the always rule's agent that every question goes to Askstage", () => {
    expect(ASKING_RULE_TEXTS.always).toContain("Every question goes to Askstage");
  });

  test("are frozen", () => {
    expect(Object.isFrozen(ASKING_RULE_TEXTS)).toBe(true);
  });

  test("give each rule a text of its own", () => {
    const texts = ASKING_RULES.map((rule) => ASKING_RULE_TEXTS[rule]);
    expect(new Set(texts).size).toBe(texts.length);
  });
});
