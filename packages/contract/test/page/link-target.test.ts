// A target as a document writes it, resolved from the document's folder in the name only (page
// contract, section 3.1; threat model T-16, F9).

import { describe, expect, test } from "bun:test";
import {
  LINK_EXTENSIONS,
  LINK_FOLLOW_DEPTH,
  LINK_PICTURE_BYTES,
  LINK_PICTURE_PIXELS,
  LINK_PICTURE_SIDE,
  LINK_PICTURE_TYPES,
  LINK_PICTURES_BYTES,
  LINK_PICTURES_PER_DOCUMENT,
  LINK_PICTURES_PIXELS,
  LINK_TARGET_CHARS,
  resolveLinkTarget,
} from "../../src/page/index.ts";

const ok = (from: string, target: string) => resolveLinkTarget(from, target);
const refusal = (from: string, target: string) => {
  const result = resolveLinkTarget(from, target);
  return result.ok ? "ok" : result.reason;
};

describe("the limits and the picture types", () => {
  test("the bounds of a followed file and of a picture", () => {
    expect(LINK_FOLLOW_DEPTH).toBe(8);
    expect(LINK_TARGET_CHARS).toBe(1024);
    expect(LINK_PICTURE_BYTES).toBe(2 * 1024 * 1024);
    expect(LINK_PICTURE_SIDE).toBe(8192);
    expect(LINK_PICTURE_PIXELS).toBe(16_000_000);
    expect(LINK_PICTURES_PER_DOCUMENT).toBe(32);
    expect(LINK_PICTURES_BYTES).toBe(16 * 1024 * 1024);
    expect(LINK_PICTURES_PIXELS).toBe(64_000_000);
  });

  test("the picture types are four media types for five extensions, a subset of the link extensions, never SVG", () => {
    expect(LINK_PICTURE_TYPES).toEqual({
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
    });
    for (const extension of Object.keys(LINK_PICTURE_TYPES)) {
      expect((LINK_EXTENSIONS as readonly string[]).includes(extension)).toBe(true);
    }
    expect("svg" in LINK_PICTURE_TYPES).toBe(false);
  });
});

describe("what it names", () => {
  test("a sibling, a subfolder, a parent that stays in the project", () => {
    expect(ok("plan.md", "risks.md")).toEqual({ ok: true, file: "risks.md", kind: "markdown" });
    expect(ok("docs/plan.md", "risks.md")).toEqual({
      ok: true,
      file: "docs/risks.md",
      kind: "markdown",
    });
    expect(ok("plan.md", "img/flow.png")).toEqual({
      ok: true,
      file: "img/flow.png",
      kind: "picture",
    });
    expect(ok("docs/plan.md", "../notes/risks.md")).toEqual({
      ok: true,
      file: "notes/risks.md",
      kind: "markdown",
    });
    expect(ok("a/b/c/plan.md", "../../x.md")).toMatchObject({ ok: true, file: "a/x.md" });
    expect(ok("a/b/c/plan.md", "./d/../e.md")).toMatchObject({ ok: true, file: "a/b/c/e.md" });
  });

  test("a document of another listed type is a document", () => {
    expect(ok("plan.md", "figures.xlsx")).toEqual({
      ok: true,
      file: "figures.xlsx",
      kind: "document",
    });
    expect(ok("plan.md", "notes.txt")).toMatchObject({ kind: "document" });
  });

  test("the extension is compared without case", () => {
    expect(ok("plan.md", "A.MD")).toMatchObject({ kind: "markdown", file: "A.MD" });
    expect(ok("plan.md", "A.Markdown")).toMatchObject({ kind: "markdown" });
    expect(ok("plan.md", "p.PNG")).toMatchObject({ kind: "picture" });
    expect(ok("plan.md", "p.JpEg")).toMatchObject({ kind: "picture" });
  });

  test("a document in the root and one three folders deep", () => {
    expect(ok("root.md", "../x.md")).toEqual({ ok: false, reason: "outside" });
    expect(ok("one/deep.md", "../x.md")).toMatchObject({ ok: true, file: "x.md" });
    expect(ok("a/b/c/deep.md", "../../../x.md")).toMatchObject({ ok: true, file: "x.md" });
    expect(ok("a/b/c/deep.md", "../../../../x.md")).toEqual({ ok: false, reason: "outside" });
  });
});

describe("the fragment", () => {
  test("is returned apart, as written, from the first #", () => {
    expect(ok("plan.md", "risks.md#heading")).toEqual({
      ok: true,
      file: "risks.md",
      kind: "markdown",
      fragment: "heading",
    });
    expect(ok("plan.md", "risks.md#a#b")).toMatchObject({ fragment: "a#b" });
    expect(ok("plan.md", "risks.md#caf%C3%A9")).toMatchObject({ fragment: "caf%C3%A9" });
  });

  test("an empty one is no fragment", () => {
    expect(ok("plan.md", "risks.md#")).toEqual({ ok: true, file: "risks.md", kind: "markdown" });
  });

  test("a target that is a fragment alone names no file", () => {
    expect(refusal("plan.md", "#heading")).toBe("not-in-project");
    expect(refusal("plan.md", "#")).toBe("not-in-project");
  });
});

describe("percent-encoding is resolved once, in each segment", () => {
  test("a space written as %20 and written plain are the same file", () => {
    expect(ok("plan.md", "my%20notes.md")).toMatchObject({ ok: true, file: "my notes.md" });
    expect(ok("plan.md", "my notes.md")).toMatchObject({ ok: true, file: "my notes.md" });
  });

  test("a non-ASCII name written in escapes", () => {
    expect(ok("plan.md", "caf%C3%A9.md")).toMatchObject({ ok: true, file: "café.md" });
  });

  test("a second level stays text: %252e is the characters %2e", () => {
    expect(ok("plan.md", "%252e.md")).toMatchObject({ ok: true, file: "%2e.md" });
  });

  test("%2e%2e is a parent, %2e a stay, as the browser reads them", () => {
    expect(ok("docs/plan.md", "%2e%2e/x.md")).toMatchObject({ ok: true, file: "x.md" });
    expect(ok("docs/plan.md", "%2E/x.md")).toMatchObject({ ok: true, file: "docs/x.md" });
    expect(ok("docs/plan.md", ".%2e/x.md")).toMatchObject({ ok: true, file: "x.md" });
    expect(refusal("plan.md", "%2e%2e/x.md")).toBe("outside");
  });

  test.each([
    ["an escaped slash", "a%2Fb.md"],
    ["an escaped backslash", "a%5Cb.md"],
    ["an escaped NUL", "a%00b.md"],
    ["an escaped newline", "a%0Ab.md"],
    ["an escaped DEL", "a%7Fb.md"],
    ["an escaped C1 control", "a%C2%85b.md"],
    ["a malformed escape", "a%.md"],
    ["a truncated escape", "a%4.md"],
    ["a non-hex escape", "a%zz.md"],
    ["bytes that are no UTF-8", "a%ff.md"],
  ])("%s refuses", (_case, target) => {
    expect(refusal("plan.md", target)).toBe("segment");
  });

  test("a name that holds an invisible character after decoding fails the grammar", () => {
    expect(refusal("plan.md", "a%E2%80%8Bb.md")).toBe("grammar");
    expect(refusal("plan.md", "a%E2%A0%80b.md")).toBe("grammar");
    expect(refusal("plan.md", "a%E2%80%AEb.md")).toBe("grammar");
  });
});

describe("what is no path of the project", () => {
  test.each([
    ["an absolute path", "/abs.md"],
    ["a network path", "//host/x.md"],
    ["an http address", "http://example.com/x.md"],
    ["an https address", "https://example.com/x.md"],
    ["a mail address", "mailto:me@example.com"],
    ["javascript", "javascript:alert(1)"],
    ["a data address", "data:text/plain,x"],
    ["a file address", "file:///etc/hosts"],
    ["a scheme in upper case", "HTTP://example.com/x.md"],
    ["a drive path", "C:\\x.md"],
    ["a drive path with a slash", "C:/x.md"],
    ["a query", "x.md?raw=1"],
    ["a backslash", "a\\b.md"],
    ["a backslash first", "\\\\host\\x.md"],
  ])("%s", (_case, target) => {
    expect(refusal("plan.md", target)).toBe("not-in-project");
  });

  test("a name with a colon after a folder is no scheme", () => {
    expect(ok("plan.md", "a/b:c.md")).toMatchObject({ ok: true, file: "a/b:c.md" });
  });
});

describe("what the name cannot hold", () => {
  test("an empty segment, a slash at the end", () => {
    expect(refusal("plan.md", "a//b.md")).toBe("segment");
    expect(refusal("plan.md", "a/")).toBe("segment");
    expect(refusal("plan.md", "a/b/")).toBe("segment");
    expect(refusal("plan.md", "./")).toBe("segment");
  });

  test("a parent past the root, at any step", () => {
    expect(refusal("plan.md", "../x.md")).toBe("outside");
    expect(refusal("a/plan.md", "../../x.md")).toBe("outside");
    expect(refusal("a/plan.md", "b/../../../x.md")).toBe("outside");
  });

  test("a result that is no file: the folder itself, a name with no extension", () => {
    expect(refusal("a/plan.md", ".")).toBe("grammar");
    expect(refusal("a/plan.md", "..")).toBe("grammar");
    expect(refusal("a/plan.md", "b")).toBe("grammar");
    expect(refusal("a/plan.md", "b/..")).toBe("grammar");
  });

  test("a type outside the list", () => {
    expect(refusal("plan.md", "x.html")).toBe("grammar");
    expect(refusal("plan.md", "x.svg")).toBe("grammar");
    expect(refusal("plan.md", "x.md.exe")).toBe("grammar");
    expect(refusal("plan.md", "x")).toBe("grammar");
  });

  test("a document whose own path is not a link file's", () => {
    expect(refusal("a//plan.md", "x.md")).toBe("grammar");
    expect(refusal("../plan.md", "x.md")).toBe("grammar");
    expect(refusal("", "x.md")).toBe("grammar");
  });

  test("the segments' grammar: a segment of a blank, a leading space", () => {
    expect(refusal("plan.md", "%20x.md")).toBe("grammar");
    expect(refusal("plan.md", "x%20/y.md")).toBe("grammar");
  });
});

describe("the text of a target", () => {
  test("1 to 1,024 characters, no control character", () => {
    expect(refusal("plan.md", "")).toBe("text");
    expect(refusal("plan.md", "a\u0000.md")).toBe("text");
    expect(refusal("plan.md", "a\n.md")).toBe("text");
    expect(refusal("plan.md", "a\t.md")).toBe("text");
    expect(refusal("plan.md", "a\u007f.md")).toBe("text");
    expect(refusal("plan.md", "a\u0085.md")).toBe("text");
    expect(refusal("plan.md", "a\u009f.md")).toBe("text");
  });

  test("1,024 characters pass the length rule, 1,025 do not", () => {
    // `./` stays where it is, so a long target of them still resolves to its file.
    expect(`${"./".repeat(510)}x.md`).toHaveLength(1024);
    expect(resolveLinkTarget("plan.md", `${"./".repeat(510)}x.md`)).toMatchObject({ ok: true });
    expect(refusal("plan.md", `${"./".repeat(510)}xx.md`)).toBe("text"); // 1,025
    expect(refusal("plan.md", `x.md#${"f".repeat(1019)}`)).toBe("ok");
    expect(refusal("plan.md", `x.md#${"f".repeat(1020)}`)).toBe("text");
  });

  test("characters are counted as code points, as the schema counts them", () => {
    const astral = "\u{1F600}";
    expect(refusal("plan.md", `x.md#${astral.repeat(1019)}`)).toBe("ok");
    expect(refusal("plan.md", `x.md#${astral.repeat(1020)}`)).toBe("text");
  });

  test("a result over the path's 512 characters fails the grammar", () => {
    expect(refusal("plan.md", `${"d".repeat(260)}/${"e".repeat(260)}/x.md`)).toBe("grammar");
  });

  test("a non-string is refused", () => {
    expect(resolveLinkTarget("plan.md", 5 as never)).toEqual({ ok: false, reason: "text" });
  });
});
