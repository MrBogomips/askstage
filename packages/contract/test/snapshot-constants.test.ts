import { describe, expect, test } from "bun:test";
import {
  ID_PATTERN,
  SNAPSHOT_NAME_PATTERN,
  SNAPSHOT_NAME_TRIES,
  SNAPSHOT_RANDOM,
} from "../src/index.ts";

// The snapshot constants: the random part and the file name's pattern.

const name = new RegExp(SNAPSHOT_NAME_PATTERN);

describe("snapshot constants", () => {
  test("the random part is 6 characters from [a-z0-9], and five names are tried", () => {
    expect(SNAPSHOT_RANDOM.length).toBe(6);
    expect([...SNAPSHOT_RANDOM.alphabet].sort().join("")).toBe(
      "0123456789abcdefghijklmnopqrstuvwxyz",
    );
    expect(SNAPSHOT_NAME_TRIES).toBe(5);
  });

  test("a name AskStage chooses matches the pattern", () => {
    expect(name.test("offer-k3x9-20261031T161205Z-a1b2c3.json")).toBe(true);
    expect(name.test(`${"a".repeat(64)}-20261031T161205Z-zzzzzz.json`)).toBe(true);
  });

  test.each([
    ["a colon in the time", "offer-2026-10-31T16:12:05Z-a1b2c3.json"],
    ["the extended form", "offer-20261031T16:12:05Z-a1b2c3.json"],
    ["no Z", "offer-20261031T161205-a1b2c3.json"],
    ["a fraction of a second", "offer-20261031T161205.123Z-a1b2c3.json"],
    ["a capital in the random part", "offer-20261031T161205Z-A1b2c3.json"],
    ["a short random part", "offer-20261031T161205Z-a1b2c.json"],
    ["a long random part", "offer-20261031T161205Z-a1b2c3d.json"],
    ["another extension", "offer-20261031T161205Z-a1b2c3.html"],
    ["the partial file", ".offer-20261031T161205Z-a1b2c3.json.partial"],
    ["a slash in the ask ID", "a/b-20261031T161205Z-a1b2c3.json"],
    ["a dot in the ask ID", "a.b-20261031T161205Z-a1b2c3.json"],
    ["an empty ask ID", "-20261031T161205Z-a1b2c3.json"],
    ["an ask ID of 65 characters", `${"a".repeat(65)}-20261031T161205Z-a1b2c3.json`],
  ])("the pattern refuses %s", (_, refused) => {
    expect(name.test(refused)).toBe(false);
  });

  test("the pattern's ask ID is the contract's ID pattern", () => {
    const askId = ID_PATTERN.slice(1, -1);
    expect(SNAPSHOT_NAME_PATTERN.startsWith(`^${askId}-`)).toBe(true);
  });
});
