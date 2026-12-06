import { describe, expect, test } from "bun:test";
import { ASKING_RULES } from "../src/index.ts";
import ruleResponse from "../src/push/local-api/rule-response.json";

// The asking rules: a closed set, which the local API's rule response names.

describe("the asking rules", () => {
  test("are none, always and with-references, as the local API's rule names them", () => {
    expect(ASKING_RULES).toEqual(["none", "always", "with-references"]);
    expect(ruleResponse.properties.rule.enum).toEqual([...ASKING_RULES]);
  });
});
