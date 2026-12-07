import { describe, expect, test } from "bun:test";
import {
  CONFIGURATION_DEFAULTS,
  CONFIGURATION_KEYS,
  CONFIGURATION_VERSION,
  configurationSet,
  SCHEMA_IDS,
  SCHEMA_SET_OWNERS,
  SCHEMA_SETS,
  SNAPSHOT_FOLDER,
} from "../src/index.ts";
import {
  configurationProblem,
  type Problem,
  schemaSetProblems,
  validateConfiguration,
} from "../src/validate.ts";

// The configuration schema set. One schema for both files; a file names its version, every known
// key is optional and closed, and an unknown key passes for the reader to warn on.

const file = (fields: Record<string, unknown>) => ({ version: "1.0", ...fields });

const problemsOf = (value: unknown): readonly Problem[] => {
  const checked = validateConfiguration(value);
  return checked.ok ? [] : checked.problems;
};

describe("the configuration schema", () => {
  test("a file with every key validates", () => {
    const everyKey = file({
      askingRule: "with-references",
      snapshotFolder: "docs/snapshots",
      lan: { address: "192.168.1.20", name: "askstage.lan" },
    });
    expect(Object.keys(everyKey)).toEqual(["version", ...CONFIGURATION_KEYS]);
    expect(validateConfiguration(everyKey)).toEqual({ ok: true, value: everyKey });
  });

  test("a file with no key but its version validates", () => {
    expect(validateConfiguration(file({})).ok).toBe(true);
  });

  test.each([
    ["askingRule", "sometimes"],
    ["askingRule", "Always"],
    ["askingRule", 1],
    ["snapshotFolder", 12],
    ["snapshotFolder", "s".repeat(1_025)],
  ])("%s set to %p fails, naming the key", (key, value) => {
    const problems = problemsOf(file({ [key]: value }));
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) expect(problem.path).toBe(`/${key}`);
  });

  test("each key accepts every value of its set", () => {
    const values: Record<string, readonly unknown[]> = {
      askingRule: ["none", "always", "with-references"],
      snapshotFolder: ["docs/snapshots", "", "s".repeat(1_024)],
    };
    for (const [key, accepted] of Object.entries(values)) {
      for (const value of accepted) {
        expect({ key, value, problems: problemsOf(file({ [key]: value })) }).toEqual({
          key,
          value,
          problems: [],
        });
      }
    }
  });

  test("a file without its version fails, naming version", () => {
    const checked = validateConfiguration({ askingRule: "always" });
    expect(checked).toMatchObject({ ok: false, reason: "version" });
    expect(problemsOf({ askingRule: "always" }).map((problem) => problem.path)).toEqual([
      "/version",
    ]);
  });

  test("a file of another major fails as a version problem, and a newer minor of 1 passes", () => {
    expect(validateConfiguration(file({ version: "2.0" }))).toMatchObject({
      ok: false,
      reason: "version",
      problems: [{ path: "/version", message: expect.stringContaining("2.0") }],
    });
    expect(validateConfiguration(file({ version: "1.7", askingRule: "always" })).ok).toBe(true);
  });

  test("a version of major 1 that is not major.minor fails the schema", () => {
    expect(validateConfiguration(file({ version: "1" })).ok).toBe(false);
    expect(validateConfiguration(file({ version: "1.x" })).ok).toBe(false);
  });

  test("a file that is not an object fails", () => {
    for (const value of [null, [], "1.0", 1]) expect(validateConfiguration(value).ok).toBe(false);
  });

  test("an unknown key passes the schema and is outside the configuration keys", () => {
    expect(validateConfiguration(file({ fontSize: 14, askingRule: "always" })).ok).toBe(true);
    expect(CONFIGURATION_KEYS).not.toContain("fontSize" as never);
  });
});

describe("the lan key", () => {
  test("takes an address, and a name, in a closed object", () => {
    for (const lan of [
      { address: "192.168.1.20" },
      { address: "fd00::1" },
      { address: "127.0.0.1", name: "askstage.lan" },
      // Values the schema leaves to ask-core's rule, which names them and leaves LAN off.
      { address: "0.0.0.0" },
      { address: "localhost", name: "a:b" },
    ]) {
      expect({ lan, problems: problemsOf(file({ lan })) }).toEqual({ lan, problems: [] });
    }
  });

  test.each([
    ["not an object", true, "/lan"],
    ["a string", "192.168.1.20", "/lan"],
    ["null", null, "/lan"],
    ["a list", [{ address: "10.0.0.5" }], "/lan"],
    ["no address", { name: "askstage.lan" }, "/lan/address"],
    ["an empty object", {}, "/lan/address"],
    ["a numeric address", { address: 10 }, "/lan/address"],
    ["an address of no length", { address: "" }, "/lan/address"],
    ["an address too long to be one", { address: "a".repeat(65) }, "/lan/address"],
    ["a numeric name", { address: "10.0.0.5", name: 1 }, "/lan/name"],
    ["a name past 253 characters", { address: "10.0.0.5", name: "n".repeat(254) }, "/lan/name"],
    ["a third key", { address: "10.0.0.5", port: 80 }, "/lan/port"],
    ["a boolean switch", { address: "10.0.0.5", enabled: true }, "/lan/enabled"],
  ])("%s fails, naming the key", (_what, lan, path) => {
    const problems = problemsOf(file({ lan }));
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.map((problem) => problem.path)).toContain(path);
  });

  test("has no default: LAN access is off unless a file turns it on", () => {
    expect("lan" in CONFIGURATION_DEFAULTS).toBe(false);
  });
});

describe("the keys", () => {
  test("the configuration keys are the asking rule, the snapshot folder and LAN access", () => {
    expect(CONFIGURATION_KEYS).toEqual(["askingRule", "snapshotFolder", "lan"]);
  });

  test("the schema defines exactly version and the configuration keys", () => {
    const [schema] = configurationSet.schemas as [{ properties: object; required: string[] }];
    expect(Object.keys(schema.properties)).toEqual(["version", ...CONFIGURATION_KEYS]);
    expect(schema.required).toEqual(["version"]);
  });

  test("the defaults: the none rule and the snapshot folder", () => {
    expect(CONFIGURATION_DEFAULTS).toEqual({
      askingRule: "none",
      snapshotFolder: ".askstage/snapshots",
    });
    expect(CONFIGURATION_DEFAULTS.snapshotFolder).toBe(SNAPSHOT_FOLDER);
    expect(problemsOf(file(CONFIGURATION_DEFAULTS))).toEqual([]);
  });
});

describe("the set", () => {
  test("is owned by ask-core, at the constant, and passes the schema checks", () => {
    expect(configurationSet).toMatchObject({
      name: "configuration",
      owner: "ask-core",
      version: CONFIGURATION_VERSION,
    });
    expect(SCHEMA_SET_OWNERS[configurationSet.name]).toBe(configurationSet.owner);
    expect(schemaSetProblems([configurationSet])).toEqual([]);
  });

  test("joins the schema sets, with its ID by name", () => {
    expect(SCHEMA_SETS).toContain(configurationSet);
    expect(SCHEMA_IDS.configuration).toBe("urn:askstage:configuration:config");
    const [schema] = configurationSet.schemas as [{ $id: string }];
    expect(schema.$id).toBe(SCHEMA_IDS.configuration);
  });
});

// Why a file is not applied, for ask-core's diagnostic.
describe("configurationProblem", () => {
  test("a file that passes has none", () => {
    expect(
      configurationProblem({ version: "1.0", askingRule: "always", fontSize: 14 }),
    ).toBeUndefined();
  });

  test("a major other than 1 names the version", () => {
    expect(configurationProblem({ version: "2.0", askingRule: "always" })).toEqual({
      code: "version",
      pointer: "/version",
    });
  });

  test("a schema failure names its first JSON pointer and Ajv's keyword", () => {
    expect(configurationProblem({ version: "1.0", askingRule: "sometimes" })).toEqual({
      code: "schema",
      pointer: "/askingRule",
      keyword: "enum",
    });
    expect(configurationProblem({ version: "1.0", snapshotFolder: 7 })).toEqual({
      code: "schema",
      pointer: "/snapshotFolder",
      keyword: "type",
    });
  });
});
