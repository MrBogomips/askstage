// A link's checks (page contract, section 3.1): the kind, the web address's fixed ASCII grammar and
// the project file's path grammar [F1], and the limits (section 9).

import { describe, expect, test } from "bun:test";
import {
  checkLink,
  isIworkBytes,
  LINK_EXTENSIONS,
  LINK_VIEW_BYTES,
  linkFileFault,
  linkFileSegments,
  linkKind,
  linkUrlFault,
  MARKDOWN_EXTENSIONS,
  PAGE_LIMITS,
  SOURCE_EXTENSIONS,
} from "../../src/page/index.ts";
import { BLANK_ONE } from "../../src/page/text.ts";

describe("the limits", () => {
  test("F1: 20 links an ask, 10 a question, 120 characters a name, 2,000 an address, 512 a path", () => {
    expect(PAGE_LIMITS.askLinks).toBe(20);
    expect(PAGE_LIMITS.questionLinks).toBe(10);
    expect(PAGE_LIMITS.linkNameChars).toBe(120);
    expect(PAGE_LIMITS.linkUrlChars).toBe(2_000);
    expect(PAGE_LIMITS.linkFileChars).toBe(512);
    expect(LINK_VIEW_BYTES).toBe(512 * 1024);
  });

  test("F1: the extensions are the listed ones, two of them Markdown", () => {
    expect([...LINK_EXTENSIONS]).toEqual([
      "md",
      "markdown",
      "txt",
      "csv",
      "tsv",
      "pdf",
      "docx",
      "xlsx",
      "pptx",
      "odt",
      "ods",
      "odp",
      "numbers",
      "pages",
      "key",
      "png",
      "jpg",
      "jpeg",
      "gif",
      "webp",
      ...SOURCE_EXTENSIONS,
    ]);
    expect([...MARKDOWN_EXTENSIONS]).toEqual(["md", "markdown"]);
  });
});

describe("a web address", () => {
  test("F1: takes http and https, a host, a port, a path, a query and a fragment", () => {
    for (const url of [
      "http://example.com",
      "https://example.com/",
      "https://docs.example.com:8443/guide/delivery?at=1&b=%C3%A9#at-least-once",
      "https://xn--bcher-kva.example/a_b-c.d~e",
      "http://127.0.0.1:47300/x",
      "https://example.com/a@b",
      "https://example.com?q=[1]&r=(2)*+,;='!$",
      "https://example.com#",
      "http://0x7f.1/",
      "http://a:80/",
      "http://a:8080/",
      "http://a:1/",
      "https://a:65535/x",
      "http://a",
    ]) {
      expect({ url, fault: linkUrlFault(url) }).toEqual({ url, fault: undefined });
    }
  });

  test("F1: refuses what is not an address written as it is to be opened", () => {
    const refused: [string, string][] = [
      ["", "empty"],
      ["ftp://example.com/", "scheme"],
      ["javascript:alert(1)", "scheme"],
      ["data:text/html,x", "scheme"],
      ["file:///etc/passwd", "scheme"],
      ["//example.com/", "no scheme"],
      ["example.com", "no scheme"],
      ["HTTP://example.com/", "upper-case scheme"],
      ["Http://example.com/", "mixed-case scheme"],
      ["https://Example.com/", "upper-case host"],
      ["https://example.com:abc/", "port"],
      ["https://example.com:/", "empty port"],
      ["https://user@example.com/", "user name"],
      ["https://user:pw@example.com/", "password"],
      ["https://@example.com/", "empty user name"],
      ["https://example.com@evil.example/", "@ before the path"],
      ["https://example.com\\@evil.example/", "backslash"],
      ["https://example.com/a b", "blank"],
      ["https://example.com/a\tb", "tab"],
      ["https://example.com/a\nb", "line break"],
      ["https://example.com/a\\b", "backslash in the path"],
      ["https://bücher.example/", "non-ASCII host"],
      ["https://example.com/é", "non-ASCII path"],
      ["https://example.com/\u200b", "zero-width space"],
      ["https://example.com/a\u0000b", "NUL"],
      ["https://example.com/<x>", "angle bracket"],
      ['https://example.com/"', "quote"],
      ["https://example.com/{x}", "brace"],
      ["https://example.com/|", "bar"],
      ["https://example.com/^", "caret"],
      ["https://example.com/`", "backtick"],
      ["https://", "no host"],
      ["https:///path", "no host before the path"],
      ["https://[::1]/", "IPv6 literal"],
      ["https://exa_mple.com/", "underscore in the host"],
      ["https://example.com:80:80/", "two ports"],
    ];
    for (const [url, why] of refused) {
      expect({ url, why, refused: linkUrlFault(url) !== undefined }).toEqual({
        url,
        why,
        refused: true,
      });
    }
  });

  test("F1: a port is 1 to 65535 written without a leading zero, and the reason says so", () => {
    for (const port of ["080", "0", "00080", "65536", "99999", "000", "0443", "123456"]) {
      const fault = linkUrlFault(`http://a:${port}/`);
      expect({ port, fault: fault?.includes("port") }).toEqual({ port, fault: true });
      expect(fault).toContain("65535");
      expect(linkUrlFault(`https://a:${port}`)).toContain("65535");
    }
  });

  test("F1: names the rule a refused address breaks", () => {
    expect(linkUrlFault("ftp://example.com/")).toContain("http://");
    expect(linkUrlFault("https://user@example.com/")).toContain("user name");
    expect(linkUrlFault("https://example.com/é")).toContain("ASCII");
    expect(linkUrlFault("https://example.com/a b")).toContain("blank");
    expect(linkUrlFault("https://example.com\\x")).toContain("backslash");
    expect(linkUrlFault("")).toContain("2000");
    expect(linkUrlFault("https://Example.com/")).toContain("lower");
  });

  test("F1: holds the length at 2,000 characters", () => {
    const base = "https://example.com/";
    expect(linkUrlFault(base + "a".repeat(2_000 - base.length))).toBeUndefined();
    expect(linkUrlFault(base + "a".repeat(2_001 - base.length))).toContain("2000");
  });

  test("F1: a value that is not text is refused", () => {
    for (const value of [undefined, null, 3, ["https://example.com/"], {}]) {
      expect(linkUrlFault(value)).toBeDefined();
    }
  });

  test("F1: the grammar cannot be made to backtrack on a 2,000-character input", () => {
    const base = "https://";
    const hostile = [
      `${base}${"a".repeat(1_990)}!`,
      `${base}${"a.".repeat(995)}!`,
      `${base}a${"-".repeat(1_980)}:x`,
      `${base}a/${"%".repeat(1_980)}\u0001`,
      `${base}a/${"a?".repeat(990)} `,
      `${base}${":".repeat(1_990)}`,
    ].map((url) => url.slice(0, 2_000));
    const started = performance.now();
    for (const url of hostile) linkUrlFault(url);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe("a project file", () => {
  test("F1: takes a relative path of listed extensions, names with spaces and letters of any script", () => {
    for (const file of [
      "docs/requirements.md",
      "README.markdown",
      "docs/delivery figures.xlsx",
      "docs/Übersicht/Zusammenfassung.pdf",
      "文档/需求 草稿.docx",
      "a/b/c/d.TXT",
      "notes/data.Csv",
      "x/shots/screen.PNG",
      "a.tsv",
      "deck.pptx",
      "memo.odt",
      "sheet.ods",
      "slides.odp",
      "budget.numbers",
      "report.Pages",
      "talk.KEY",
      "docs/single.numbers",
      "pic.jpg",
      "pic.jpeg",
      "pic.gif",
      "pic.webp",
      ".md",
      "dir.with.dots/file.name.md",
    ]) {
      expect({ file, fault: linkFileFault(file) }).toEqual({ file, fault: undefined });
    }
  });

  test("F1: gives the segments of a path it takes", () => {
    expect(linkFileSegments("docs/delivery figures.xlsx")).toEqual([
      "docs",
      "delivery figures.xlsx",
    ]);
    expect(linkFileSegments("README.md")).toEqual(["README.md"]);
    expect(linkFileSegments("../x.md")).toBeUndefined();
  });

  test("F1: refuses a path that leaves the project or is not a clean relative path", () => {
    const refused: [string, string][] = [
      ["", "empty"],
      ["/etc/passwd.txt", "absolute"],
      ["/docs/a.md", "leading slash"],
      ["docs/../a.md", "parent segment"],
      ["../a.md", "leading parent"],
      ["./a.md", "dot segment"],
      ["docs/./a.md", "inner dot segment"],
      ["docs//a.md", "empty segment"],
      ["docs/a.md/", "trailing slash"],
      ["docs\\a.md", "backslash"],
      ["C:\\docs\\a.md", "windows path"],
      ["docs/ a.md", "leading space in a segment"],
      ["docs /a.md", "trailing space in a segment"],
      ["docs/a.md ", "trailing space"],
      [" docs/a.md", "leading space"],
      ["docs/a\nb.md", "line break"],
      ["docs/a\tb.md", "tab"],
      ["docs/a\u0000b.md", "NUL"],
      ["docs/a\u202eb.md", "direction control"],
      ["docs/a\u200bb.md", "zero-width space"],
      ["docs/\u00ad.md", "soft hyphen"],
      ["docs/ .md", "a blank segment stem"],
      ["docs/\u3164.md", "invisible filler"],
      ["docs/a.php", "php"],
      ["docs/a.svg", "svg"],
      ["docs/a.exe", "program"],
      ["docs/a.app", "application"],
      ["docs/a.docm", "macro format"],
      ["docs/a.xlsm", "macro format"],
      ["docs/a.exe", "program"],
      ["docs/a", "no extension"],
      ["docs/md", "no dot"],
      ["docs/a.md.exe", "listed extension not last"],
      ["docs/a.md.", "trailing dot"],
      ["docs/a.m d", "extension with a blank"],
      ["docs/a.mar\u212adown", "Kelvin sign, which lower-cases to k"],
      ["docs/a.\uff4dd", "full-width letter"],
      ["docs/.md/a", "listed extension in a folder name"],
    ];
    for (const [file, why] of refused) {
      expect({ file, why, refused: linkFileFault(file) !== undefined }).toEqual({
        file,
        why,
        refused: true,
      });
    }
  });

  test("F1: a segment holds nothing that does not show: no joiner, non-joiner or emoji selector anywhere", () => {
    for (const [file, why] of [
      ["docs/spec\u200c.md", "zero-width non-joiner at the end of a stem"],
      ["docs/sp\u200cec.md", "zero-width non-joiner inside"],
      ["docs/\u200cspec.md", "zero-width non-joiner at the start"],
      ["docs/sp\u200dec.md", "zero-width joiner"],
      ["docs/spec\u200d.md", "zero-width joiner at the end of a stem"],
      ["docs/spec\ufe0f.md", "variation selector after a letter"],
      // An emoji written with U+FE0F is refused, and the page contract says so: the agent writes the
      // name without the selector, or the name without the emoji.
      ["docs/\u2764\ufe0f.md", "an emoji written with its selector"],
      ["docs/\u{1f468}\u200d\u{1f469}.md", "an emoji sequence joined by a joiner"],
      ["\u200cdocs/a.md", "non-joiner in the first segment"],
    ] as const) {
      expect({ file, why, refused: linkFileFault(file) !== undefined }).toEqual({
        file,
        why,
        refused: true,
      });
    }
    expect(linkFileFault("docs/spec\u200c.md")).toContain("segment 2");
    expect(linkFileFault("docs/spec\u200c.md")).toContain("invisible");
  });

  test("K-2: a segment refuses the braille blank, the object replacement character and every default-ignorable code point", () => {
    const hidden: number[] = [0x2800, 0xfffc];
    for (let point = 0; point <= 0x10ffff; point += 1) {
      if (point >= 0xd800 && point <= 0xdfff) continue;
      if (/^\p{Default_Ignorable_Code_Point}$/u.test(String.fromCodePoint(point)))
        hidden.push(point);
    }
    // The set is not a handful: the ones named by the review are in it, and so are the tag characters.
    for (const point of [0x2800, 0xfffc, 0x3164, 0xffa0, 0x115f, 0x1160, 0x34f, 0xe0100, 0xe0001]) {
      expect(hidden).toContain(point);
    }
    const accepted = hidden.filter((point) => {
      const character = String.fromCodePoint(point);
      return [`docs/a${character}b.md`, `docs/${character}.md`, `${character}docs/a.md`].some(
        (file) => linkFileFault(file) === undefined,
      );
    });
    expect(accepted.map((point) => point.toString(16))).toEqual([]);
  });

  test("X-3: a segment refuses a letter or symbol that shows nothing, an unassigned code point, a noncharacter and a private-use one", () => {
    for (const [what, character] of [
      ["U+1D159, a musical symbol null notehead", "\u{1d159}"],
      ["U+16FE4, the Khitan small script filler", "\u{16fe4}"],
      ["U+0378, unassigned", "\u0378"],
      ["U+FFFF, a noncharacter", "\uffff"],
      ["U+FDD0, a noncharacter", "\ufdd0"],
      ["U+10FFFF, a noncharacter", "\u{10ffff}"],
      ["U+E000, private use", "\ue000"],
      ["U+F0000, private use of plane 15", "\u{f0000}"],
    ] as const) {
      for (const file of [
        `docs/plan${character}.md`,
        `docs/${character}plan.md`,
        `${character}/a.md`,
      ]) {
        expect({ what, file, fault: linkFileFault(file) === undefined }).toEqual({
          what,
          file,
          fault: false,
        });
      }
    }
    expect(linkFileFault("docs/plan\u{1d159}.md")).toContain("segment 2");
    expect(linkFileFault("docs/plan\u{1d159}.md")).toContain("does not show");
  });

  test("X-3: no code point that shows nothing by the contract's own lists, or is unassigned or private use, is taken in a segment", () => {
    const accepted: string[] = [];
    for (let point = 0; point <= 0x10ffff; point += 1) {
      if (point >= 0xd800 && point <= 0xdfff) continue;
      const character = String.fromCodePoint(point);
      if (!/^[\p{Cn}\p{Co}]$/u.test(character) && !BLANK_ONE.test(character) && point !== 0x16fe4) {
        continue;
      }
      if (linkFileFault(`docs/a${character}b.md`) === undefined) accepted.push(point.toString(16));
    }
    expect(accepted).toEqual([]);
  });

  test("X-3: names in several scripts, with marks and without joiners, are still taken", () => {
    for (const file of [
      "docs/Zürich café ñandú.md",
      "docs/e\u0301cole.md",
      "docs/Ελληνικά κείμενο.md",
      "docs/Русский текст.md",
      "docs/中文 文档 需求.docx",
      "docs/日本語のメモ.md",
      "docs/한국어 문서.md",
      "docs/نص عربي.md",
      "docs/עברית.md",
      "docs/हिन्दी पाठ.md",
      "docs/ไทย.md",
      "docs/\u{1f600}.md",
      "docs/\u{20000}\u{2a6df}.md",
    ]) {
      expect({ file, fault: linkFileFault(file) }).toEqual({ file, fault: undefined });
    }
  });

  test("K-2: letters, marks, digits, emoji without a selector and a plain space are still taken", () => {
    for (const file of [
      "docs/Zürich café.md",
      "docs/क्षत्र १२३.md",
      "docs/文档 需求.docx",
      "docs/\u2764.md",
    ]) {
      expect({ file, fault: linkFileFault(file) }).toEqual({ file, fault: undefined });
    }
  });

  test("F1: a blank other than the space never shows in a segment, inside or at an edge", () => {
    for (const blank of [
      "\u00a0",
      "\u1680",
      "\u2000",
      "\u2002",
      "\u2003",
      "\u2007",
      "\u2009",
      "\u200a",
      "\u202f",
      "\u205f",
      "\u3000",
    ]) {
      for (const file of [
        `docs${blank}/spec.md`,
        `docs/${blank}spec.md`,
        `docs/sp${blank}ec.md`,
        `docs/spec${blank}.md`,
        `docs/spec.md${blank}`,
        `${blank}docs/spec.md`,
        `docs/a${blank}${blank}b.md`,
      ]) {
        expect({ file, refused: linkFileFault(file) !== undefined }).toEqual({
          file,
          refused: true,
        });
      }
    }
    expect(linkFileFault("docs\u00a0/spec.md")).toContain("segment 1");
    expect(linkFileFault("docs/sp\u00a0ec.md")).toContain("blank");
  });

  test("F1: a space (U+0020) inside a segment stays, and so do letters, marks and digits of any script", () => {
    for (const file of [
      "docs/delivery figures.xlsx",
      "docs/a  b.md",
      "docs/spec 2 v1.md",
      "docs/\u0645\u0644\u0641 \u0639\u0631\u0628\u064a.pdf",
      "docs/\u0915\u094d\u0937\u0924\u094d\u0930.pdf",
      "docs/\u{1f44d}.md",
      "docs/caf\u00e9.md",
      "docs/cafe\u0301.md",
    ]) {
      expect({ file, fault: linkFileFault(file) }).toEqual({ file, fault: undefined });
    }
  });

  test("F1: a link's file with a hidden character is refused at the file field", () => {
    expect(checkLink({ name: "Spec", file: "docs/spec\u200c.md" })?.field).toBe("file");
    expect(checkLink({ name: "Spec", file: "docs\u00a0/spec.md" })?.field).toBe("file");
  });

  test("F1: names the rule a refused path breaks", () => {
    expect(linkFileFault("/a.md")).toContain("relative");
    expect(linkFileFault("a/../b.md")).toContain("..");
    expect(linkFileFault("a//b.md")).toContain("empty");
    expect(linkFileFault("a\\b.md")).toContain("backslash");
    expect(linkFileFault("a/b.php")).toContain("md, markdown");
    expect(linkFileFault("a/ b.md")).toContain("space");
    expect(linkFileFault("a/b\nc.md")).toContain("one line");
    expect(linkFileFault("")).toContain("512");
  });

  test("F1: holds the path at 512 characters and each segment to one line", () => {
    expect(linkFileFault(`${"a".repeat(509)}.md`)).toBeUndefined();
    expect(linkFileFault(`${"a".repeat(510)}.md`)).toContain("512");
    expect(linkFileFault(`${"a/".repeat(254)}b.md`)).toBeUndefined();
    expect(linkFileFault(`${"a/".repeat(255)}b.md`)).toContain("512");
  });

  test("F1: a value that is not text is refused", () => {
    for (const value of [undefined, null, 3, ["a.md"], {}]) {
      expect(linkFileFault(value)).toBeDefined();
      expect(linkFileSegments(value)).toBeUndefined();
    }
  });
});

describe("the kind", () => {
  test("F1: comes from the target: a url is a web page, .md and .markdown a Markdown file, the rest a document", () => {
    expect(linkKind({ name: "a", url: "https://example.com/" })).toBe("web");
    expect(linkKind({ name: "a", file: "docs/a.md" })).toBe("markdown");
    expect(linkKind({ name: "a", file: "docs/a.MARKDOWN" })).toBe("markdown");
    expect(linkKind({ name: "a", file: "docs/a.pdf" })).toBe("document");
    expect(linkKind({ name: "a", file: "docs/a.txt" })).toBe("document");
    expect(linkKind({ name: "a", file: "docs/a.png" })).toBe("document");
  });

  test("F1: a web address that ends in .md is still a web page", () => {
    expect(linkKind({ name: "a", url: "https://example.com/readme.md" })).toBe("web");
  });
});

describe("a link", () => {
  test("F1: has a one-line name and exactly one target", () => {
    expect(checkLink({ name: "Spec", url: "https://example.com/" })).toBeUndefined();
    expect(checkLink({ name: "Spec", file: "docs/a.md" })).toBeUndefined();
  });

  test("F1: a link with both targets, with neither or with another field is refused, and says which", () => {
    expect(checkLink({ name: "S", url: "https://example.com/", file: "a.md" })).toEqual({
      field: "link",
      reason: expect.stringContaining("both"),
    });
    expect(checkLink({ name: "S" })).toEqual({
      field: "link",
      reason: expect.stringContaining("neither"),
    });
    expect(checkLink({ name: "S", file: "a.md", kind: "markdown" })).toEqual({
      field: "kind",
      reason: expect.stringContaining("unknown"),
    });
    expect(checkLink({ name: "S", url: "https://example.com/", title: "x" })?.field).toBe("title");
  });

  test("F1: names the field that breaks a rule", () => {
    expect(checkLink({ name: "bad\nname", file: "a.md" })?.field).toBe("name");
    expect(checkLink({ name: "", file: "a.md" })?.field).toBe("name");
    expect(checkLink({ file: "a.md" })?.field).toBe("name");
    expect(checkLink({ name: "x".repeat(121), file: "a.md" })?.field).toBe("name");
    expect(checkLink({ name: "x".repeat(120), file: "a.md" })).toBeUndefined();
    expect(checkLink({ name: "S", url: "ftp://example.com/" })?.field).toBe("url");
    expect(checkLink({ name: "S", file: "a.exe" })?.field).toBe("file");
  });

  test("F1: a value that is not an object is no link", () => {
    for (const value of [null, undefined, "a.md", 3, ["a.md"]]) {
      expect(checkLink(value)?.field).toBe("link");
    }
  });
});

describe("a source file (1.4)", () => {
  test("F12: a file of a listed source type is the kind source, never a document", () => {
    for (const file of ["src/retry.ts", "a/b.PY", "x.json", "build/main.c", "q.sql"]) {
      expect({ file, fault: linkFileFault(file), kind: linkKind({ file }) }).toEqual({
        file,
        fault: undefined,
        kind: "source",
      });
    }
    // txt stays what it was in 1.2: a document an application shows.
    expect(linkKind({ file: "notes.txt" })).toBe("document");
    expect(linkKind({ file: "spec.md" })).toBe("markdown");
    expect(checkLink({ name: "Retry", file: "src/retry.ts" })).toBeUndefined();
  });

  test("F12: no secret, key, environment, dotfile or lock type is on the list", () => {
    const list = [...SOURCE_EXTENSIONS] as string[];
    for (const type of [
      "env",
      "pem",
      "key",
      "crt",
      "ini",
      "p12",
      "lock",
      "txt",
      "exe",
      "svg",
      "php",
    ]) {
      expect(list).not.toContain(type);
    }
    for (const file of ["a/server.pem", "a/.env", "yarn.lock", "x.env", "app.ini"]) {
      expect(linkFileFault(file)).toContain("must end in one of");
    }
  });

  test("Issue #196: numbers, pages and key are documents, never source: only the system's opener shows them", () => {
    for (const type of ["numbers", "pages", "key"]) {
      expect(LINK_EXTENSIONS as readonly string[]).toContain(type);
      expect(SOURCE_EXTENSIONS as readonly string[]).not.toContain(type);
      expect(linkKind({ file: `a/b.${type}` })).toBe("document");
      expect(linkKind({ file: `a/b.${type.toUpperCase()}` })).toBe("document");
    }
    expect(linkFileFault("talks/launch.key")).toBeUndefined();
  });

  test("Issue #196: an iWork name is held to a source file's name rules: no dotfile, no dot folder, no secret, no lock", () => {
    for (const file of [
      "secrets/deck.key",
      "credentials.pages",
      "a/service-account.numbers",
      "a/passwords.key",
      ".ssh/x.key",
      "a/.gnupg/x.key",
      ".hidden.numbers",
      "a/.deck.pages",
      "deck.lock.key",
    ]) {
      const fault = linkFileFault(file);
      expect({ file, refused: fault !== undefined }).toEqual({ file, refused: true });
    }
    expect(linkFileFault("secrets/deck.key")).toContain("an iWork document");
    // What the name does not say is left to the look at the file's first bytes, when it is opened.
    expect(linkFileFault("id_rsa.key")).toBeUndefined();
    expect(linkFileFault("keyboard.numbers")).toBeUndefined();
  });

  test("Issue #196: only a ZIP archive's first four bytes pass for an iWork document", () => {
    expect(isIworkBytes(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBe(true);
    for (const bytes of [
      new TextEncoder().encode("-----BEGIN PRIVATE KEY-----"),
      new Uint8Array(),
      Uint8Array.from([0x50, 0x4b, 0x03]),
      Uint8Array.from([0x50, 0x4b, 0x05, 0x06]),
    ]) {
      expect(isIworkBytes(bytes)).toBe(false);
    }
  });

  test("F12: a source file in a dotfile or a dot folder, or a lock file, is refused", () => {
    for (const file of [
      ".eslintrc.json",
      "src/.secrets.yaml",
      ".github/workflows/ci.yml",
      ".claude/settings.json",
      ".askstage/session.json",
      "package-lock.json",
      "ui/pnpm-lock.yaml",
      "npm-shrinkwrap.json",
      "a/deps.lock.toml",
    ]) {
      expect({ file, refused: linkFileFault(file) !== undefined }).toEqual({ file, refused: true });
    }
    // A name that only holds the letters is no lock file.
    expect(linkFileFault("src/block.ts")).toBeUndefined();
    expect(linkFileFault("src/clock.ts")).toBeUndefined();
    // Markdown under a dot folder keeps the 1.2 rule: the dotfile rule is the source types' own.
    expect(linkFileFault(".claude/skills/a.md")).toBeUndefined();
  });

  test("F12: a name that says it holds a secret is refused, by word and without case", () => {
    for (const file of [
      "credentials.json",
      "client_secret_x.json",
      "serviceAccountKey.json",
      "config/secrets.yml",
      "prod.env.yaml",
      "terraform.tfvars.json",
      "firebase-adminsdk-ab12.json",
      "secrets/app.ts",
      "db.PASSWORD.toml",
    ]) {
      expect({ file, refused: linkFileFault(file) !== undefined }).toEqual({ file, refused: true });
    }
    for (const file of [
      "keyboard.ts",
      "tokens.css",
      "environment.ts",
      "package.json",
      "src/env.ts",
    ]) {
      expect({ file, fault: linkFileFault(file) }).toEqual({ file, fault: undefined });
    }
  });
});
