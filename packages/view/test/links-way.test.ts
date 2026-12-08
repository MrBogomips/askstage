import { describe, expect, test } from "bun:test";
import { LINK_FOLLOW_DEPTH } from "@askstage/contract";
import {
  arrived,
  backTo,
  cutTo,
  decide,
  extend,
  fileOf,
  leaving,
  nameOf,
  startWay,
  targetWithoutFragment,
  viaOf,
  type Way,
} from "../src/shell/links/way.ts";

// The way through documents (EXPERIENCE.md, "Links", 5; page contract, 3.1): the declared link's
// file, then the target of each file followed, as the document before it wrote it, and where the
// user left each. Pure: what a press on a link does to it, decided in the name only.

const chain = (count: number): Way => {
  let way = startWay("docs/a.md");
  for (let index = 1; index <= count; index += 1) {
    way = extend(leaving(way, 10 * index), { target: `f${index}.md`, file: `docs/f${index}.md` });
  }
  return way;
};

describe("the way", () => {
  test("starts at the declared link's file, with no target", () => {
    const way = startWay("docs/a.md");
    expect(way).toEqual([{ target: undefined, file: "docs/a.md", scroll: 0 }]);
    expect(fileOf(way)).toBe("docs/a.md");
    expect(viaOf(way)).toBeUndefined();
  });

  test("has the targets of the files followed as its via, in order, and the last file as its file", () => {
    const way = chain(2);
    expect(viaOf(way)).toEqual(["f1.md", "f2.md"]);
    expect(fileOf(way)).toBe("docs/f2.md");
  });

  test("keeps where the user left each file when it goes on, and leaves the earlier ones as they were", () => {
    const way = chain(2);
    expect(way.map((frame) => frame.scroll)).toEqual([10, 20, 0]);
  });

  test("is cut back to a file on it, or by one step", () => {
    const way = chain(3);
    expect(cutTo(way, 1).map((frame) => frame.file)).toEqual(["docs/a.md", "docs/f1.md"]);
    expect(backTo(way).map((frame) => frame.file)).toEqual([
      "docs/a.md",
      "docs/f1.md",
      "docs/f2.md",
    ]);
    expect(backTo(startWay("x.md"))).toEqual(startWay("x.md"));
  });

  test("takes the file as the session process named it, for the file shown only", () => {
    const way = arrived(chain(2), "docs/other.md");
    expect(way.map((frame) => frame.file)).toEqual(["docs/a.md", "docs/f1.md", "docs/other.md"]);
    expect(way[2]?.target).toBe("f2.md");
  });

  test("names a file by its last segment", () => {
    expect(nameOf("docs/deep/risks.md")).toBe("risks.md");
    expect(nameOf("risks.md")).toBe("risks.md");
  });

  test("sends a target without its # part", () => {
    expect(targetWithoutFragment("plan.md#risks")).toBe("plan.md");
    expect(targetWithoutFragment("plan.md")).toBe("plan.md");
    expect(targetWithoutFragment("a#b#c.png")).toBe("a");
  });
});

describe("what a press on a link of the document does to the way", () => {
  test("a Markdown file of the project is followed, from the folder of the file shown", () => {
    expect(decide(startWay("docs/a.md"), "../notes/risks.md#top")).toEqual({
      kind: "follow",
      file: "notes/risks.md",
      target: "../notes/risks.md",
      fragment: "top",
    });
    expect(decide(chain(1), "g.md")).toMatchObject({ kind: "follow", file: "docs/g.md" });
  });

  test("a file already on the way is gone back to, the link's own file included", () => {
    expect(decide(chain(3), "a.md")).toEqual({ kind: "cut", index: 0, file: "docs/a.md" });
    expect(decide(chain(3), "./f2.md#x")).toEqual({
      kind: "cut",
      index: 2,
      file: "docs/f2.md",
      fragment: "x",
    });
    expect(decide(chain(3), "f3.md")).toEqual({ kind: "cut", index: 3, file: "docs/f3.md" });
  });

  test("the ninth file in a row is not followed, though a file on the way still is gone back to", () => {
    const full = chain(LINK_FOLLOW_DEPTH);
    expect(decide(full, "new.md")).toEqual({ kind: "deep", file: "docs/new.md" });
    expect(decide(full, "f4.md")).toEqual({ kind: "cut", index: 4, file: "docs/f4.md" });
    expect(decide(chain(LINK_FOLLOW_DEPTH - 1), "new.md")).toMatchObject({ kind: "follow" });
  });

  test("anything that is not a Markdown file of the project is refused", () => {
    for (const target of [
      "img/a.png",
      "data.csv",
      "../../x.md",
      "mailto:a@b.co",
      "javascript:1",
      "/abs.md",
      "https://example.test/a.md",
      "#here",
      "",
    ]) {
      expect(decide(startWay("docs/a.md"), target)).toEqual({ kind: "refused" });
    }
  });
});
