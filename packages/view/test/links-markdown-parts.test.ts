import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { splitFrontMatter } from "../src/shell/links/front-matter.ts";
import { Headings, slugOf } from "../src/shell/links/slug.ts";

// The small pure parts of the Markdown view's builder: the slug of a heading as GitHub makes it, the
// map from slugs to headings with its duplicates and its percent-decoded targets, and the front
// matter that the parser does not know (EXPERIENCE.md, "Links", 5; Issue #82, points 2 and 12).

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const heading = (): HTMLElement => window.document.createElement("h2") as unknown as HTMLElement;

describe("the slug of a heading", () => {
  test("is the text in lower case, spaces turned into hyphens", () => {
    expect(slugOf("Delivery Guarantee")).toBe("delivery-guarantee");
  });

  test("drops what is not a letter, a mark, a digit, a space, a hyphen or an underscore", () => {
    expect(slugOf("What's new? (v2.0) & more!")).toBe("whats-new-v20--more");
    expect(slugOf("snake_case-and-kebab")).toBe("snake_case-and-kebab");
  });

  test("keeps letters and marks of any script", () => {
    expect(slugOf("Città è così")).toBe("città-è-così");
    expect(slugOf("Привет мир")).toBe("привет-мир");
    expect(slugOf("école")).toBe("école");
  });

  test("is made from the text trimmed", () => {
    expect(slugOf("  Spaced out  ")).toBe("spaced-out");
  });
});

describe("the map of headings", () => {
  test("finds a heading by the target that names it", () => {
    const headings = new Headings();
    const one = heading();
    headings.add("Install", one);
    expect(headings.find("#install")).toBe(one);
    expect(headings.size).toBe(1);
  });

  test("gives a slug already used -1, -2 and so on, never a slug that is taken", () => {
    const headings = new Headings();
    const [a, b, c, d] = [heading(), heading(), heading(), heading()];
    headings.add("Notes", a);
    headings.add("Notes", b);
    headings.add("Notes 1", c);
    headings.add("Notes", d);
    expect(headings.find("#notes")).toBe(a);
    expect(headings.find("#notes-1")).toBe(b);
    expect(headings.find("#notes-2")).toBe(d);
    // "Notes 1" has the slug "notes-1", taken by the second: it goes on to "notes-1-1".
    expect(headings.find("#notes-1-1")).toBe(c);
  });

  test("decodes a percent-encoded target before it compares", () => {
    const headings = new Headings();
    const one = heading();
    headings.add("Città vecchia", one);
    expect(headings.find("#citt%C3%A0-vecchia")).toBe(one);
    expect(headings.find("#citt%C3%A0%20vecchia")).toBeUndefined();
  });

  test("a decoding that fails matches nothing", () => {
    const headings = new Headings();
    headings.add("100%", heading());
    expect(headings.find("#%E0%A4%A")).toBeUndefined();
    expect(headings.find("#%")).toBeUndefined();
  });

  test("matches nothing when no heading has the slug, or the target is empty", () => {
    const headings = new Headings();
    headings.add("Install", heading());
    headings.add("!!!", heading());
    expect(headings.find("#usage")).toBeUndefined();
    expect(headings.find("#")).toBeUndefined();
    expect(headings.size).toBe(1);
  });

  test("compares the target as written: a capital letter is another slug", () => {
    const headings = new Headings();
    headings.add("Install", heading());
    expect(headings.find("#Install")).toBeUndefined();
  });
});

describe("the front matter", () => {
  test("is split off when a first line --- is closed by a later line --- or ...", () => {
    expect(splitFrontMatter("---\ntitle: A\ntags: [b]\n---\n# Body\n")).toEqual({
      front: "title: A\ntags: [b]",
      rest: "# Body\n",
    });
    expect(splitFrontMatter("---\r\na: 1\r\n...\r\ntext")).toEqual({ front: "a: 1", rest: "text" });
  });

  test("is not there when the text does not start with the line, or nothing closes it", () => {
    expect(splitFrontMatter("# Title\n---\na\n---\n")).toEqual({
      front: undefined,
      rest: "# Title\n---\na\n---\n",
    });
    expect(splitFrontMatter("---\na: 1\nno end")).toEqual({
      front: undefined,
      rest: "---\na: 1\nno end",
    });
    expect(splitFrontMatter("----\na\n---\n")).toEqual({
      front: undefined,
      rest: "----\na\n---\n",
    });
  });

  test("an empty block is split off and shows nothing; a byte-order mark does not hide it", () => {
    expect(splitFrontMatter("---\n---\nbody")).toEqual({ front: "", rest: "body" });
    expect(splitFrontMatter("﻿---\na: 1\n---\nbody")).toEqual({ front: "a: 1", rest: "body" });
  });
});
