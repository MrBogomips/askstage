import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { documentWritesTarget } from "@askstage/contract";
import { Window } from "happy-dom";
import { renderMarkdown } from "../src/shell/links/markdown.ts";

// What the shell sends as a target (page contract, 3.1; threat model, T-16, F9): the address of a
// link or a picture as the parser gives it, which the session process looks for in the document's
// text as an address. For each form of address, the target sent and whether the document writes it
// as one: all do but an address written with a backslash escape, which the parser reads without the
// backslash, so the session refuses it (`link-not-named`) and the link is not followed.

const window = new Window();
const globals = globalThis as unknown as { document?: unknown };
beforeAll(() => {
  globals.document = window.document;
});
afterAll(() => {
  delete globals.document;
});
const doc = window.document as unknown as Document;

const sent = (text: string): { links: string[]; pictures: string[] } => {
  const links: string[] = [];
  const out = renderMarkdown(
    text,
    (target) => void links.push(target),
    undefined,
    undefined,
    "d/a.md",
  );
  const box = doc.createElement("div");
  box.append(...out.nodes);
  for (const button of box.querySelectorAll("button")) (button as HTMLButtonElement).click();
  return { links, pictures: out.pictures.map((slot) => slot.target) };
};

const FORMS: { name: string; text: string; link?: string; picture?: string; written: boolean }[] = [
  { name: "a plain address", text: "[a](plan.md)", link: "plan.md", written: true },
  {
    name: "an address in angle brackets",
    text: "[a](<my plan.md>)",
    link: "my plan.md",
    written: true,
  },
  { name: "an address with a title", text: '[a](plan.md "title")', link: "plan.md", written: true },
  { name: "a space written %20", text: "[a](my%20plan.md)", link: "my%20plan.md", written: true },
  { name: "a heading part", text: "[a](plan.md#risks)", link: "plan.md#risks", written: true },
  { name: "blanks and a line break", text: "[a](\n  plan.md )", link: "plan.md", written: true },
  { name: "a reference", text: "[a][r]\n\n[r]: plan.md", link: "plan.md", written: true },
  {
    name: "a reference in angle brackets with a title",
    text: '[a][r]\n\n[r]: <my plan.md> "t"',
    link: "my plan.md",
    written: true,
  },
  { name: "parentheses in angle brackets", text: "[a](<a(1).md>)", link: "a(1).md", written: true },
  { name: "a character reference", text: "[a](a&amp;b.md)", link: "a&amp;b.md", written: true },
  { name: "CRLF line ends", text: "[a](plan.md\r\n)", link: "plan.md", written: true },
  { name: "a plain picture", text: "![p](img/a.png)", picture: "img/a.png", written: true },
  {
    name: "a picture with a title",
    text: '![p](img/a.png "caption")',
    picture: "img/a.png",
    written: true,
  },
  {
    name: "a picture in angle brackets",
    text: "![p](<img/a b.png>)",
    picture: "img/a b.png",
    written: true,
  },
  {
    name: "a picture by reference",
    text: "![p][r]\n\n[r]: img/a.png",
    picture: "img/a.png",
    written: true,
  },
  {
    name: "accented characters as written",
    text: "[a](città.md)",
    link: "città.md",
    written: true,
  },
  {
    name: "accented characters percent-encoded",
    text: "[a](citt%C3%A0.md)",
    link: "citt%C3%A0.md",
    written: true,
  },
  {
    name: "an accented picture as written",
    text: "![p](img/schéma.png)",
    picture: "img/schéma.png",
    written: true,
  },
  {
    name: "an accented picture percent-encoded",
    text: "![p](img/sch%C3%A9ma.png)",
    picture: "img/sch%C3%A9ma.png",
    written: true,
  },
  { name: "a backslash escape", text: "[a](a\\_b.md)", link: "a_b.md", written: false },
  { name: "an escaped parenthesis", text: "[a](a\\(1\\).md)", link: "a(1).md", written: false },
  {
    name: "a picture with a backslash escape",
    text: "![p](pic\\_1.png)",
    picture: "pic_1.png",
    written: false,
  },
];

describe("what the shell sends for an address", () => {
  for (const form of FORMS) {
    test(`${form.name}: the parser's address, which the document ${form.written ? "writes" : "does not write"} as an address`, () => {
      const result = sent(form.text);
      const target = form.link ?? form.picture ?? "";
      expect(form.link === undefined ? result.pictures : result.links).toEqual([target]);
      expect(documentWritesTarget(form.text, target)).toBe(form.written);
    });
  }
});
