import { describe, expect, test } from "bun:test";
import { boardPagePolicy, cspHashSource } from "../src/index.ts";

// The board page's policy: one rule for the board host and the page's test server.

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

const directives = (policy: string): Map<string, string[]> =>
  new Map(
    policy.split(";").map((part) => {
      const [name = "", ...sources] = part.trim().split(/\s+/);
      return [name, sources];
    }),
  );

describe("the board page's policy", () => {
  const policy = boardPagePolicy({ scripts: [EMPTY_SHA256], styles: [ABC_SHA256] });
  const parts = directives(policy);

  test("names exactly its directives, scripts and styles by hash only", () => {
    expect([...parts.keys()].sort()).toEqual(
      [
        "base-uri",
        "connect-src",
        "default-src",
        "form-action",
        "frame-ancestors",
        "img-src",
        "font-src",
        "script-src",
        "style-src",
      ].sort(),
    );
    expect(parts.get("default-src")).toEqual(["'none'"]);
    expect(parts.get("script-src")).toEqual([cspHashSource(EMPTY_SHA256)]);
    expect(parts.get("style-src")).toEqual([cspHashSource(ABC_SHA256)]);
    expect(parts.get("connect-src")).toEqual(["'self'"]);
    expect(parts.get("img-src")).toEqual(["data:"]);
    // The shell's two fonts are inline in its style: no font is fetched, from here or anywhere.
    expect(parts.get("font-src")).toEqual(["data:"]);
  });

  test("allows no base URL, no form post and no page framing the board", () => {
    for (const name of ["base-uri", "form-action", "frame-ancestors"]) {
      expect(parts.get(name)).toEqual(["'none'"]);
    }
  });

  test("holds no unsafe keyword and no wildcard", () => {
    expect(policy).not.toContain("unsafe-");
    expect(policy).not.toContain("*");
  });

  test("B5: with the board's origin, frames come from that origin's page route only", () => {
    const shell = directives(
      boardPagePolicy({ scripts: [], styles: [], origin: "http://127.0.0.1:47213" }),
    );
    expect(shell.get("frame-src")).toEqual(["http://127.0.0.1:47213/p/"]);
    expect(parts.has("frame-src")).toBe(false);
    for (const bad of ["http://a b", "http://x/p", "https://127.0.0.1", "http://x;script-src *"]) {
      expect(() => boardPagePolicy({ scripts: [], styles: [], origin: bad })).toThrow("origin");
    }
  });

  test("names 'none' for scripts and styles when there are none", () => {
    const bare = directives(boardPagePolicy({ scripts: [], styles: [] }));
    expect(bare.get("script-src")).toEqual(["'none'"]);
    expect(bare.get("style-src")).toEqual(["'none'"]);
  });

  test("names a hash once, however often it is given", () => {
    const repeated = boardPagePolicy({
      scripts: [EMPTY_SHA256, ABC_SHA256, EMPTY_SHA256],
      styles: [],
    });
    expect(directives(repeated).get("script-src")).toEqual([
      cspHashSource(EMPTY_SHA256),
      cspHashSource(ABC_SHA256),
    ]);
  });

  test("is the same text for the same digests, and refuses a digest that is no SHA-256", () => {
    expect(boardPagePolicy({ scripts: [EMPTY_SHA256], styles: [ABC_SHA256] })).toBe(policy);
    expect(() => boardPagePolicy({ scripts: ["abc"], styles: [] })).toThrow("SHA-256");
  });
});
