import { describe, expect, test } from "bun:test";
import { SCHEMA_IDS, SCHEMA_SET_OWNERS, SCHEMA_SETS, type SchemaSet } from "../src/index.ts";
import { pushBoardProtocolSchemas, pushOutputSchemas } from "../src/push/messages.ts";
import { schemaSetProblems } from "../src/validate.ts";

const set = (fields: Partial<SchemaSet>): SchemaSet => ({
  name: "board-protocol",
  title: "board protocol",
  owner: "board-host",
  version: "1.0",
  schemas: [
    {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      $id: "urn:askstage:board-protocol:probe",
      type: "object",
    },
  ],
  ...fields,
});
const schema = (fields: Record<string, unknown>) => ({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "urn:askstage:board-protocol:probe",
  ...fields,
});

describe("schema checks", () => {
  test("every schema of every set compiles as 2020-12 in strict mode", () => {
    expect(schemaSetProblems(SCHEMA_SETS)).toEqual([]);
  });

  test("the standalone push schemas pass the checks too, beside the sets they reference", () => {
    expect(
      schemaSetProblems([...SCHEMA_SETS, pushOutputSchemas, pushBoardProtocolSchemas]),
    ).toEqual([]);
  });

  test("every $id is urn:askstage:<set>:<name>, and unique across the sets", () => {
    const ids: string[] = [];
    for (const { name, schemas } of SCHEMA_SETS) {
      for (const { $id } of schemas as { $id: string }[]) {
        expect($id).toMatch(new RegExp(`^urn:askstage:${name}:[a-z][a-z0-9-]*$`));
        ids.push($id);
      }
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every $id the contract names by key is one of the sets' schemas", () => {
    const held = new Set(
      SCHEMA_SETS.flatMap(({ schemas }) => (schemas as { $id: string }[]).map(({ $id }) => $id)),
    );
    for (const id of Object.values(SCHEMA_IDS)) expect(held.has(id)).toBe(true);
    expect(Object.keys(SCHEMA_IDS).length).toBe(Object.values(SCHEMA_IDS).length);
  });

  test("every set names its version and the owner the owners' table gives it", () => {
    for (const { name, owner, version } of SCHEMA_SETS) {
      expect({ name, owner }).toEqual({ name, owner: SCHEMA_SET_OWNERS[name] as never });
      expect(version).toMatch(/^\d+\.\d+$/);
    }
  });

  test("the sets are input, output, tool-envelopes, board-protocol, configuration and preferences-file", () => {
    expect(SCHEMA_SETS.map(({ name }) => name)).toEqual([
      "input",
      "output",
      "tool-envelopes",
      "board-protocol",
      "configuration",
      "preferences-file",
    ]);
  });

  test("a set with the wrong owner, a bad version or a schema outside its namespace fails", () => {
    expect(schemaSetProblems([set({ owner: "contract" })])).toEqual([
      'board protocol: owner contract, but the owners\' table gives "board-protocol" to board-host',
    ]);
    expect(schemaSetProblems([set({ version: "1" })])).toEqual([
      'board protocol: version "1" is not major.minor',
    ]);
    expect(schemaSetProblems([set({ name: "drafts" })])).toEqual([
      'board protocol: owner board-host, but the owners\' table has no set "drafts"',
      "board protocol, urn:askstage:board-protocol:probe: $id outside urn:askstage:drafts:",
    ]);
  });

  test("a set named after an inherited property is not taken as in the owners' table", () => {
    expect(schemaSetProblems([set({ name: "toString", schemas: [] })])).toEqual([
      'board protocol: owner board-host, but the owners\' table has no set "toString"',
    ]);
  });

  test("a schema of another dialect, without an $id or invalid in strict mode fails", () => {
    const problems = schemaSetProblems([
      set({
        schemas: [
          schema({ $schema: "http://json-schema.org/draft-07/schema#", type: "object" }),
          { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object" },
          schema({ $id: "urn:askstage:board-protocol:loose", type: "object", colour: "red" }),
        ],
      }),
    ]);
    expect(problems[0]).toBe(
      "board protocol, urn:askstage:board-protocol:probe: $schema is not JSON Schema 2020-12",
    );
    expect(problems[1]).toBe("board protocol, (no $id): $id outside urn:askstage:board-protocol:");
    expect(problems[2]).toContain("urn:askstage:board-protocol:loose: does not compile");
    expect(problems[2]).toContain("colour");
  });

  test("a schema from the old product's namespace fails", () => {
    const old = schema({ $id: `urn:${"ask"}board:board-protocol:probe`, type: "object" });
    expect(schemaSetProblems([set({ schemas: [old] })])).toEqual([
      `board protocol, urn:${"ask"}board:board-protocol:probe: $id outside urn:askstage:board-protocol:`,
    ]);
  });

  test("two schemas with one $id fail", () => {
    const twice = schema({ type: "object" });
    expect(schemaSetProblems([set({ schemas: [twice, twice] })])).toEqual([
      expect.stringContaining("urn:askstage:board-protocol:probe: cannot be added"),
    ]);
  });
});
