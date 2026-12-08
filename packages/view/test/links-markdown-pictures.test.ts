import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { renderMarkdown } from "../src/shell/links/markdown.ts";

// The builder marks the place of a picture whose address is a picture file of the project, from the
// folder of the document, so that the view can fill it with what the session process answers
// (EXPERIENCE.md, "Links", 5; threat model, T-16). It still makes the words for every picture and
// never an `img`, an address or a source.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;

const build = (text: string, from?: string) => {
  const out = renderMarkdown(text, () => undefined, undefined, undefined, from);
  const box = doc.createElement("div");
  box.append(...out.nodes);
  return { box, pictures: out.pictures };
};

describe("the places of pictures", () => {
  test("a picture of the project is listed with its address as written, its words and its place", () => {
    const { box, pictures } = build(
      "![A chart](img/flow.png) and ![](<../pics/a b.JPG>)",
      "docs/a.md",
    );
    expect(pictures.map(({ target, words }) => ({ target, words }))).toEqual([
      { target: "img/flow.png", words: "A chart" },
      { target: "../pics/a b.JPG", words: "" },
    ]);
    const places = [...box.querySelectorAll(".as-doc-picture")];
    expect(pictures.map((slot) => slot.place)).toEqual(places as HTMLElement[]);
    expect(places.map((place) => place.textContent)).toEqual([
      "Picture not shown: A chart (img/flow.png)",
      "Picture not shown (../pics/a b.JPG)",
    ]);
  });

  test("the four types, in any case, and a heading part, are pictures of the project", () => {
    const { pictures } = build(
      "![a](a.png) ![b](b.jpg) ![c](c.jpeg) ![d](d.gif) ![e](e.webp) ![f](F.PNG#x)",
      "a.md",
    );
    expect(pictures.map((slot) => slot.target)).toEqual([
      "a.png",
      "b.jpg",
      "c.jpeg",
      "d.gif",
      "e.webp",
      "F.PNG#x",
    ]);
  });

  test("from the document's folder: one that leaves the project has no place listed", () => {
    expect(build("![a](../a.png)", "a.md").pictures).toEqual([]);
    expect(build("![a](../a.png)", "docs/a.md").pictures).toHaveLength(1);
  });

  test("a picture from the web, of another type, outside the project or with no document folder has no place listed, and keeps its words", () => {
    const text = [
      "![w](http://evil.test/a.png)",
      "![s](pic.svg)",
      "![n](pic)",
      "![r](/abs/a.png)",
      "![h](//evil.test/a.png)",
      "![d](data:image/png;base64,AAAA)",
      "![m](mailto:a@b.co)",
      "![t](a.txt)",
    ].join("\n\n");
    const withFolder = build(text, "docs/a.md");
    expect(withFolder.pictures).toEqual([]);
    expect(withFolder.box.querySelectorAll(".as-doc-picture")).toHaveLength(8);
    expect(build("![a](a.png)").pictures).toEqual([]);
    expect(build("![a](a.png)").box.querySelectorAll(".as-doc-picture")).toHaveLength(1);
  });

  test("the places come in the document's order, from every kind of block", () => {
    const { pictures } = build(
      "# ![h](h.png)\n\n- ![l](l.png)\n\n> ![q](q.png)\n\n| a |\n|---|\n| ![t](t.png) |\n\n[![k](k.png)](x.md)\n",
      "a.md",
    );
    expect(pictures.map((slot) => slot.target)).toEqual([
      "h.png",
      "l.png",
      "q.png",
      "t.png",
      "k.png",
    ]);
  });

  test("the builder makes no img and no address of a picture", () => {
    const { box } = build("![a](a.png) ![b](http://evil.test/b.png)", "a.md");
    expect(box.querySelector("img")).toBeNull();
    expect(box.innerHTML).not.toContain("src=");
    expect(box.innerHTML).not.toContain("href=");
  });

  test("a file the builder gives up on lists no picture", () => {
    const out = renderMarkdown(
      "![a](a.png)",
      () => undefined,
      () => {
        throw new Error("lexer");
      },
      undefined,
      "a.md",
    );
    expect(out.pictures).toEqual([]);
  });
});
