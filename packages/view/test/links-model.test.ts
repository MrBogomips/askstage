import { describe, expect, test } from "bun:test";
import type { BoardDocument, BoardLink } from "@askstage/contract";
import {
  linkCount,
  linkGroupsOf,
  linkSignature,
  linkTargetOf,
  WHOLE_SESSION,
} from "../src/shell/links/model.ts";

// What the Links dialog and the head's control list (EXPERIENCE.md, "Links"): the links of the
// questions in view, one group a question in the ask's order, then the ask's own; their number.

const web = (key: number, name = `Web ${key}`): BoardLink => ({
  key,
  name,
  kind: "web",
  url: `https://example.com/${key}`,
});
const note = (key: number): BoardLink => ({
  key,
  name: `Note ${key}`,
  kind: "markdown",
  file: `docs/note-${key}.md`,
});
const sheet = (key: number): BoardLink => ({
  key,
  name: `Sheet ${key}`,
  kind: "document",
  file: `docs/sheet-${key}.pdf`,
});

const documentOf = (
  ask: readonly BoardLink[] | undefined,
  questions: readonly (readonly BoardLink[] | undefined)[],
): BoardDocument => ({
  askId: "a",
  title: "t",
  agentName: "agent",
  questions: questions.map((links, index) => ({
    id: `q${index + 1}`,
    wording: 1,
    title: `Question ${index + 1}`,
    ...(links === undefined ? {} : { links }),
  })),
  pages: [],
  ...(ask === undefined ? {} : { links: ask }),
});

const ids = (count: number): string[] => Array.from({ length: count }, (_, i) => `q${i + 1}`);

describe("the groups", () => {
  test("one group for each question in view that has links, in the ask's order, then the ask's own", () => {
    const document = documentOf([web(9)], [[web(1)], undefined, [note(2), sheet(3)], [web(4)]]);
    // The page answers questions 4, 1 and 3: the groups follow the ask's order, not the page's.
    const groups = linkGroupsOf(document, ["q4", "q1", "q3"]);
    expect(groups.map((group) => group.heading)).toEqual([
      "For question 1",
      "For question 3",
      "For question 4",
      WHOLE_SESSION,
    ]);
    expect(groups.map((group) => group.links.map((link) => link.key))).toEqual([
      [1],
      [2, 3],
      [4],
      [9],
    ]);
  });

  test("a question out of view has no group, and a question with no links has none", () => {
    const document = documentOf(undefined, [[web(1)], [web(2)], undefined]);
    expect(linkGroupsOf(document, ["q2", "q3"]).map((group) => group.heading)).toEqual([
      "For question 2",
    ]);
  });

  test("the ask's own links show with no question in view that has any", () => {
    const document = documentOf([web(1), note(2)], [undefined]);
    const groups = linkGroupsOf(document, ["q1"]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.heading).toBe(WHOLE_SESSION);
  });

  test("no links anywhere is no group", () => {
    expect(linkGroupsOf(documentOf(undefined, [undefined, []]), ids(2))).toEqual([]);
    expect(linkGroupsOf(documentOf([], [[]]), ids(1))).toEqual([]);
  });

  test("a question of the page that is not in the document is left out", () => {
    expect(linkGroupsOf(documentOf([web(1)], [undefined]), ["gone", "q1"])).toHaveLength(1);
  });
});

describe("the count", () => {
  test("is the links the dialog will list: the ask's own and those of the questions in view", () => {
    const document = documentOf([web(9)], [[web(1), web(2)], [note(3)], [sheet(4)]]);
    expect(linkCount(linkGroupsOf(document, ["q1", "q2"]))).toBe(4);
    expect(linkCount(linkGroupsOf(document, ["q3"]))).toBe(2);
    expect(linkCount([])).toBe(0);
  });
});

describe("the signature", () => {
  const document = documentOf([web(9)], [[web(1), note(2)]]);
  const at = (doc: BoardDocument) => linkSignature(linkGroupsOf(doc, ["q1"]));

  test("is the same for the same links, whatever the object", () => {
    expect(at(document)).toBe(at(structuredClone(document)));
  });

  test("changes with a key, a name, a kind, an address, a path, the order or the group", () => {
    const base = at(document);
    const variants: BoardDocument[] = [
      documentOf([web(9)], [[web(1), note(5)]]),
      documentOf([web(9)], [[web(1, "Renamed"), note(2)]]),
      documentOf([web(9)], [[note(2), web(1)]]),
      documentOf([{ ...web(9), url: "https://example.com/other" }], [[web(1), note(2)]]),
      documentOf(undefined, [[web(1), note(2)]]),
      documentOf([web(9), web(1), note(2)], [undefined]),
      documentOf([web(9)], [[web(1), { ...note(2), file: "docs/other.md" }]]),
    ];
    for (const variant of variants) expect(at(variant)).not.toBe(base);
  });

  test("a name that looks like the separator cannot make two lists the same", () => {
    const a = documentOf(undefined, [[{ ...web(1), name: 'a","b' }]]);
    const b = documentOf(undefined, [[web(1, "a"), web(1, "b")]]);
    expect(at(a)).not.toBe(at(b));
  });
});

describe("the target", () => {
  test("is the address of a web page and the path of a file, whole", () => {
    expect(linkTargetOf(web(1))).toBe("https://example.com/1");
    expect(linkTargetOf(note(2))).toBe("docs/note-2.md");
  });
});
