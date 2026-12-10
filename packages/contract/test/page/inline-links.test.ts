import { describe, expect, test } from "bun:test";
import { inlineLinkOf, linkSitesOf, plainLabel, scanInlineLinks } from "../../src/page/index.ts";

// The links a plain question writes (page contract, 3.1, added in 1.3; threat model T-16): found in
// a text outside code and pictures, then each held to the rules of a declared link.

const targets = (text: string) => scanInlineLinks(text).map(({ target }) => target);

describe("scanInlineLinks", () => {
  test("finds [label](target) in order, with balanced parentheses and a nested bracket in the label", () => {
    expect(
      targets(
        "a [one](docs/a.md) b [two [x]](https://e.com/p_(q)) c [![i](docs/i.png)](https://e.com/z)",
      ),
    ).toEqual(["docs/a.md", "https://e.com/p_(q)", "https://e.com/z"]);
  });

  test("holds no link in a code span, a fenced block, after a backslash, or as a picture", () => {
    expect(
      targets("`[a](docs/a.md)` ``x ` [b](docs/b.md)`` \\[c](docs/c.md) ![d](docs/d.png)"),
    ).toEqual([]);
    expect(targets("```ts\n[a](docs/a.md)\n```\n[b](docs/b.md)\n~~~\n[c](docs/c.md)")).toEqual([
      "docs/b.md",
    ]);
    // An unclosed code span is text, so a link after it counts.
    expect(targets("`open [a](docs/a.md)")).toEqual(["docs/a.md"]);
  });

  test("a target with a blank or a title, or empty, or an unclosed bracket, is no link", () => {
    expect(targets('[a](docs/a.md "t") [b](docs/b c.md) [c]() [d](docs/d.md')).toEqual([]);
    expect(targets("[a] (docs/a.md) [b][ref]\n\n[ref]: docs/b.md")).toEqual([]);
  });

  test("a label can run over no paragraph break, and the paragraphs are read apart", () => {
    expect(targets("[a\n\nb](docs/a.md)")).toEqual([]);
    expect(targets("[a\nb](docs/a.md)")).toEqual(["docs/a.md"]);
  });

  test("a text of the limit's size costs its length: brackets, backticks and parentheses in the worst order", () => {
    const start = performance.now();
    for (const unit of ["[", "[(", "`a``", "[`](", "(["]) {
      scanInlineLinks(unit.repeat(Math.ceil(4000 / unit.length)).slice(0, 4000));
    }
    expect(performance.now() - start).toBeLessThan(500);
  });

  test("a text of unclosed link openings is read in one pass, not once from each of them", () => {
    // 4,000 characters of "[](": each opening a quadratic reader would look to the end from.
    const start = performance.now();
    expect(scanInlineLinks("[](".repeat(1333))).toEqual([]);
    expect(performance.now() - start).toBeLessThan(100);
  });

  test("a backtick fence whose info string holds a backtick is no fence: the link after it counts", () => {
    expect(targets("```a`b\n[x](docs/a.md)\n```")).toEqual(["docs/a.md"]);
    expect(targets("```ts\n[x](docs/a.md)\n```")).toEqual([]);
  });

  test("reads the text and then each description, in order, naming the field", () => {
    const sites = linkSitesOf({
      text: "[t](docs/t.md)",
      options: [{ description: "[a](docs/a.md)" }, {}, { description: "[c](docs/c.md)" }],
    });
    expect(sites.map(({ field, option }) => [field, option])).toEqual([
      ["text", undefined],
      ["options[0].description", 0],
      ["options[2].description", 2],
    ]);
  });
});

describe("inlineLinkOf: the anchor", () => {
  test("an anchor with a direction-control character, written or percent-escaped, is refused as a name is", () => {
    for (const anchor of ["x\u202e", "x%E2%80%AE", "a\u0007b"]) {
      const checked = inlineLinkOf({ label: "a", target: `docs/a.md#${anchor}` });
      expect(checked.ok).toBe(false);
    }
    expect(inlineLinkOf({ label: "a", target: "docs/a.md#fr-12" })).toMatchObject({
      ok: true,
      anchor: "fr-12",
    });
  });
});

describe("plainLabel", () => {
  test("resolves a backslash escape and drops the backticks of a code span, and nothing else", () => {
    expect(plainLabel("`retry.ts` \\[1\\] *x* a_b")).toBe("retry.ts [1] *x* a_b");
  });
});

describe("inlineLinkOf", () => {
  const link = (label: string, target: string) => inlineLinkOf({ label, target });

  test("a web address as written, a file by its path from the root with its anchor kept apart", () => {
    expect(link("a", "https://example.com/p#x")).toEqual({
      ok: true,
      link: { name: "a", url: "https://example.com/p#x" },
    });
    expect(link("a", "./docs/my%20file.md#fr-12")).toEqual({
      ok: true,
      link: { name: "a", file: "docs/my file.md" },
      anchor: "fr-12",
    });
    expect(link("a", "docs/a.md")).toEqual({ ok: true, link: { name: "a", file: "docs/a.md" } });
  });

  test("refuses each rule a declared link keeps, and says which", () => {
    const why = (target: string, label = "a") => {
      const checked = link(label, target);
      return checked.ok ? "ok" : checked.reason;
    };
    expect(why("javascript:alert(1)")).toContain("scheme");
    expect(why("data:text/html,x")).toContain("scheme");
    expect(why("HTTP://example.com/")).toContain("lower case");
    expect(why("http://u:p@example.com/")).toContain("user name");
    expect(why("//example.com/a.md")).toContain("never a link's target");
    expect(why("../a.md")).toContain("leaves the project");
    expect(why("docs/a.exe")).toContain("must end in one of");
    expect(why("docs/a.exe:12-25")).toContain("must end in one of");
    expect(why("docs/a.md", "")).toContain("label");
    expect(why("docs/a.md", "x".repeat(121))).toContain("label");
    expect(why("docs/a.md", "a\nb")).toContain("label");
    expect(why("docs/%2e%2e/a.md")).toBe("ok");
    expect(why("docs/a%2Fb.md")).toContain("percent-escape");
  });
});

describe("a citation's lines (1.4)", () => {
  const ok = (target: string) => {
    const checked = inlineLinkOf({ label: "retry", target });
    if (!checked.ok) throw new Error(`refused: ${checked.reason}`);
    return checked;
  };
  const why = (target: string) => {
    const checked = inlineLinkOf({ label: "retry", target });
    return checked.ok ? "ok" : checked.reason;
  };

  test("F12: a source file or a Markdown file takes :12 and :12-25, also at the project's root", () => {
    expect(ok("src/delivery/retry.ts:12-25")).toEqual({
      ok: true,
      link: { name: "retry", file: "src/delivery/retry.ts" },
      lines: { from: 12, to: 25 },
    });
    expect(ok("retry.ts:7").lines).toEqual({ from: 7, to: 7 });
    expect(ok("docs/spec.md:3-4").lines).toEqual({ from: 3, to: 4 });
    expect(ok("docs/spec.md#at-least-once").lines).toBeUndefined();
    expect(ok("docs/spec.md#at-least-once").anchor).toBe("at-least-once");
  });

  test("F12: each range that is not a passage of a file is refused, naming the rule", () => {
    expect(why("a.ts:0")).toContain("whole numbers");
    expect(why("a.ts:25-12")).toContain("whole numbers");
    expect(why("a.ts:1-1000001")).toContain("whole numbers");
    expect(why("a.ts:99999999999")).toContain("whole numbers");
    expect(why("a.ts:1-501")).toContain("more than 500");
    expect(why("a.ts:1-500")).toBe("ok");
    expect(why("a.ts:12#top")).toContain("both lines and an anchor");
    expect(why("data.csv:3")).toContain("only a Markdown file and a source file");
    expect(why("pic.png:3")).toContain("only a Markdown file and a source file");
    expect(why("a.ts:")).not.toBe("ok");
    expect(why("a.ts:1:2")).not.toBe("ok");
    expect(why("a.ts:-3")).not.toBe("ok");
  });

  test("F12: lines never open a way to a scheme, a dot file or a lock file", () => {
    expect(why("javascript:1")).not.toBe("ok");
    expect(why("file:1")).not.toBe("ok");
    expect(why("../a.ts:1")).toContain("leaves the project");
    expect(why(".env.json:1")).not.toBe("ok");
    expect(why("package-lock.json:1")).not.toBe("ok");
  });
});
