import { describe, expect, test } from "bun:test";
import {
  boardProtocol,
  configurationSet,
  inputFormat,
  majorOf,
  outputFormat,
  preferencesFileSet,
  SCHEMA_SET_OWNERS,
  toolEnvelopes,
  unsupportedVersion,
} from "../src/index.ts";

// Versions are written major.minor; a receiver compares the major only.

describe("majorOf", () => {
  test.each([
    ["1.0", 1],
    ["1.12", 1],
    ["0.3", 0],
    ["12.0", 12],
  ])("the major of %p is %i", (version, major) => {
    expect(majorOf(version)).toBe(major);
  });

  test.each(["1", "1.0.0", "01.0", "1.01", "v1.0", " 1.0", "1.", ".1", "", "1.x"])(
    "%p is no major.minor",
    (version) => {
      expect(majorOf(version)).toBeUndefined();
    },
  );

  test("a value that is not text is no version", () => {
    for (const version of [1, 1.0, null, undefined, ["1.0"], { major: 1 }]) {
      expect(majorOf(version)).toBeUndefined();
    }
  });
});

describe("unsupportedVersion", () => {
  const set = { title: "board protocol", version: "1.3" };

  test("is undefined for any minor of the supported major", () => {
    for (const version of ["1.0", "1.3", "1.99"]) {
      expect(unsupportedVersion(set, version)).toBeUndefined();
    }
  });

  test("names the version it received and the one it supports", () => {
    expect(unsupportedVersion(set, "2.0")).toBe(
      "the message is board protocol version 2.0, which is not supported: this receiver supports version 1 (1.3)",
    );
    expect(unsupportedVersion(set, "0.9")).toContain("version 0.9, which is not supported");
  });

  test("says when the message names no version at all", () => {
    for (const version of [undefined, null, 1, "one", "1"]) {
      expect(unsupportedVersion(set, version)).toBe(
        "the message names no board protocol version: this receiver supports version 1 (1.3)",
      );
    }
  });
});

describe("the schema sets' versions and owners", () => {
  test("every set is at its version, and owned as the table says", () => {
    // 1.1: the update action `feedback` (input, tool envelopes) and the state's draft (board protocol).
    // 1.2 of the tool envelopes and 1.3 of the board protocol: links (Issue #82). 1.2 of the input: links on the ask and on a question, and the update action `links` (Issue #82).
    // 1.2: the preferences, the agent's status, startedAt, `invalid` and the worded postpone and decline (board protocol).
    // 1.3: the `advance` preference (Issue #91).
    // 1.4: what a document names: `via`, `file`, the `picture` request and message (Issue #124).
    // 1.5: showing a saved session picture: the `reveal` request, `unknown-picture`, `picture-missing` (Issue #92).
    for (const [set, version] of [
      [inputFormat, "1.3"],
      [outputFormat, "1.2"],
      [toolEnvelopes, "1.2"],
      [boardProtocol, "1.10"],
      [configurationSet, "1.0"],
    ] as const) {
      expect({ name: set.name, version: set.version }).toEqual({ name: set.name, version });
      expect(SCHEMA_SET_OWNERS[set.name]).toBe(set.owner);
    }
    expect(preferencesFileSet.version).toBe("1.0");
    expect(SCHEMA_SET_OWNERS[preferencesFileSet.name]).toBe(preferencesFileSet.owner);
  });

  test("the owners' table lists the standalone push sets too", () => {
    expect(SCHEMA_SET_OWNERS["local-api"]).toBe("board-host");
    expect(SCHEMA_SET_OWNERS["session-file"]).toBe("board-host");
  });
});
