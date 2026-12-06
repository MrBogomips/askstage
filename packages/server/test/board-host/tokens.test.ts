import { describe, expect, test } from "bun:test";
import { BOARD_TOKEN_BYTES, BOARD_TOKEN_PATTERN } from "@askstage/contract";
import { BoardTokens, newToken, sameToken } from "../../src/board-host/tokens.ts";

// A token per board: 128 random bits in base64url, compared in constant time, and known to its own
// board only.

describe("a new token", () => {
  test("is 128 random bits in base64url", () => {
    const token = newToken();
    expect(token).toMatch(new RegExp(BOARD_TOKEN_PATTERN));
    expect(Buffer.from(token, "base64url")).toHaveLength(BOARD_TOKEN_BYTES);
    expect(token).toHaveLength(22);
  });

  test("differs each time", () => {
    const tokens = new Set(Array.from({ length: 100 }, newToken));
    expect(tokens.size).toBe(100);
  });
});

describe("sameToken", () => {
  test("holds for equal tokens only, whatever their lengths", () => {
    expect(sameToken("abc", "abc")).toBe(true);
    expect(sameToken("abc", "abd")).toBe(false);
    expect(sameToken("abc", "abcd")).toBe(false);
    expect(sameToken("", "abc")).toBe(false);
    expect(sameToken("", "")).toBe(true);
  });

  test("compares bytes, so a multi-byte character is not its look-alike", () => {
    expect(sameToken("é", "é")).toBe(true);
    expect(sameToken("é", "é")).toBe(false);
  });
});

describe("the board tokens", () => {
  const tokens = () => {
    const made = ["token-one-xxxxxxxxxxxx", "token-two-xxxxxxxxxxxx", "token-three-xxxxxxxxxx"];
    return new BoardTokens(() => made.shift() ?? "exhausted");
  };

  test("a token opens its own ask's board only", () => {
    const held = tokens();
    const one = held.issue("ask-one");
    const two = held.issue("ask-two");
    expect(held.opens("ask-one", one)).toBe(true);
    expect(held.opens("ask-two", two)).toBe(true);
    expect(held.opens("ask-one", two)).toBe(false);
    expect(held.opens("ask-two", one)).toBe(false);
  });

  test("opens nothing for an ask that has none, or with a wrong or empty token", () => {
    const held = tokens();
    const one = held.issue("ask-one");
    expect(held.opens("never-asked", one)).toBe(false);
    expect(held.opens("ask-one", "")).toBe(false);
    expect(held.opens("ask-one", `${one}x`)).toBe(false);
  });

  test("a new token replaces the earlier one of the same ask", () => {
    const held = tokens();
    const first = held.issue("ask-one");
    const second = held.issue("ask-one");
    expect(held.opens("ask-one", first)).toBe(false);
    expect(held.opens("ask-one", second)).toBe(true);
  });

  test("a token opens a board for which `live` holds, and no other", () => {
    const held = tokens();
    const one = held.issue("ask-one");
    held.issue("ask-two");
    expect(held.opensAny(one, (askId) => askId === "ask-one")).toBe(true);
    expect(held.opensAny(one, (askId) => askId === "ask-two")).toBe(false);
    expect(held.opensAny("unknown", () => true)).toBe(false);
  });
});
