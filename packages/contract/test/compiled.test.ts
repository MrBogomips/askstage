import { describe, expect, test } from "bun:test";
import type { ErrorObject } from "ajv/dist/2020";
import { compiled, createAjv, errorsIn, schemaErrors } from "../src/compiled.ts";
import { SCHEMA_IDS, SCHEMA_SETS } from "../src/index.ts";

// The contract's schema errors: an `if` error is left out beside the errors of the branch it chose,
// but an invalid value never comes back with no error at all (fail closed).

// A schema, in the shared instance under a test-only ID, whose one keyword fails a value with only
// an `if` error, as Ajv reports a failed `then` branch.
const IF_ONLY = "urn:askstage:test:if-only";
const ifError: ErrorObject = {
  keyword: "if",
  instancePath: "",
  schemaPath: "#/if",
  params: { failingKeyword: "then" },
  message: 'must match "then" schema',
};
const failsWithIfOnly = Object.assign(
  (): boolean => {
    failsWithIfOnly.errors = [ifError];
    return false;
  },
  { errors: [] as ErrorObject[] },
);

// A schema with a real `if` and `then`: a value with `a` equal to 1 must also hold `b`.
const IF_THEN = "urn:askstage:test:if-then";

const ajv = compiled();
if (ajv.getSchema(IF_ONLY) === undefined) {
  ajv.addKeyword({ keyword: "testIfOnly", validate: failsWithIfOnly, errors: true });
  ajv.addSchema({ $id: IF_ONLY, testIfOnly: true });
  ajv.addSchema({
    $id: IF_THEN,
    type: "object",
    properties: { a: {}, b: {} },
    if: { properties: { a: { const: 1 } }, required: ["a"] },
    // biome-ignore lint/suspicious/noThenProperty: `then` is the JSON Schema keyword under test
    then: { properties: { b: {} }, required: ["b"] },
  });
}

describe("schemaErrors", () => {
  test("a valid value has no errors", () => {
    expect(schemaErrors(SCHEMA_IDS.cursor, "k3x9.1")).toEqual([]);
  });

  test("an invalid value has errors, each naming its keyword", () => {
    const errors = schemaErrors(SCHEMA_IDS.cursor, "1");
    expect(errors.map((error) => error.keyword)).toEqual(["pattern"]);
  });

  test("an invalid value whose only error is an if error keeps it, rather than none", () => {
    const errors = schemaErrors(IF_ONLY, {});
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.map((error) => error.keyword)).toEqual(["if"]);
  });

  test("beside the chosen branch's errors, the if error is left out", () => {
    const errors = schemaErrors(IF_THEN, { a: 1 });
    expect(errors.map((error) => [error.keyword, error.params])).toEqual([
      ["required", { missingProperty: "b" }],
    ]);
    expect(schemaErrors(IF_THEN, { a: 1, b: 2 })).toEqual([]);
    expect(schemaErrors(IF_THEN, { a: 2 })).toEqual([]);
  });

  test("a schema the contract does not hold is a programming error, not a failed value", () => {
    expect(() => schemaErrors("urn:askstage:test:missing", {})).toThrow(
      "the contract has no schema urn:askstage:test:missing",
    );
  });
});

describe("the shared instance", () => {
  test("is created once and holds every schema of every set", () => {
    expect(compiled()).toBe(compiled());
    for (const { schemas } of SCHEMA_SETS) {
      for (const schema of schemas as { $id: string }[]) {
        expect(compiled().getSchema(schema.$id)).toBeDefined();
      }
    }
  });

  test("createAjv gives an instance of its own, in strict mode", () => {
    const own = createAjv();
    expect(own).not.toBe(compiled());
    expect(own.getSchema(SCHEMA_IDS.ask)).toBeDefined();
    expect(() => own.compile({ type: "object", colour: "red" })).toThrow();
  });

  test("errorsIn reads any instance, and its own", () => {
    expect(errorsIn(createAjv(), SCHEMA_IDS.cursor, "k3x9.1")).toEqual([]);
    expect(errorsIn(createAjv(), SCHEMA_IDS.cursor, 7).length).toBeGreaterThan(0);
  });
});
