import { describe, expect, test } from "bun:test";
import type { UpdateAction } from "@askstage/contract";
import { created, createdPaged, DELIVERY, openView } from "./fakes.ts";

// The links a plain question writes in its text and its options' descriptions (page contract, 3.1,
// added in 1.3): one derived set per question, the cited links in order, then the declared ones
// not cited; each cited link held to the rules of a declared link, files through the same check; at
// most ten; replacing the text or the links derives the set again with new numbers (F7); and what
// the agent reads back is what it declared, never the derived set.

const NOTES = { name: "Notes", file: "docs/notes.md" };
const WEB = { name: "At-least-once", url: "https://example.com/delivery#at-least-once" };

const ask = (plain: object, links?: object[], extra: object = {}) =>
  created({
    questions: [
      { id: "q", title: "Q", plain, ...(links === undefined ? {} : { links }), ...extra },
    ] as never,
  });

type Fixture = Awaited<ReturnType<typeof ask>>;
const linksOf = (fixture: Pick<Fixture, "core" | "askId">) =>
  openView(fixture.core.board(fixture.askId)).document.questions[0]?.links;
const update = (fixture: Pick<Fixture, "core" | "askId">, ...actions: UpdateAction[]) =>
  fixture.core.update({ askId: fixture.askId, actions });

describe("the derived set", () => {
  test("the text's links in order, then the options' descriptions', then the declared ones not cited, numbered from 1", async () => {
    const fixture = await ask(
      {
        text: "See [the spec](docs/spec.pdf) and [notes](docs/notes.md#risks).",
        options: [
          { id: "a", label: "A", description: "Per [FR-12](docs/requirements.md#fr-12)." },
          { id: "b", label: "B", description: "No link." },
        ],
      },
      [WEB, { name: "Figures", file: "docs/delivery figures.xlsx" }],
    );
    expect(linksOf(fixture)).toEqual([
      { key: 1, name: "the spec", kind: "document", file: "docs/spec.pdf" },
      { key: 2, name: "notes", kind: "markdown", file: "docs/notes.md" },
      { key: 3, name: "FR-12", kind: "markdown", file: "docs/requirements.md" },
      { key: 4, name: WEB.name, kind: "web", url: WEB.url },
      { key: 5, name: "Figures", kind: "document", file: "docs/delivery figures.xlsx" },
    ]);
  });

  test("a target counts once: the first citation, in the text or a description, gives the place, the declared name wins", async () => {
    const fixture = await ask(
      {
        text: "[a](docs/notes.md#x) then [b](docs/notes.md#y) and [c](https://example.com/p)",
        options: [{ id: "o", label: "O", description: "[again](https://example.com/p)" }],
      },
      [{ name: "Declared notes", file: "docs/notes.md" }],
    );
    expect(linksOf(fixture)).toEqual([
      { key: 1, name: "Declared notes", kind: "markdown", file: "docs/notes.md" },
      { key: 2, name: "c", kind: "web", url: "https://example.com/p" },
    ]);
  });

  test("declared links of one target are not merged with each other (as in 1.2); a cited one takes the first's name", async () => {
    const twice = [
      { name: "Notes, first", file: "docs/notes.md" },
      { name: "Notes, again", file: "docs/notes.md" },
    ];
    // A page question: its declared links stay two, as 1.2 kept them.
    const paged = await createdPaged({
      questions: [
        { id: "guarantee", title: "G", links: twice },
        { id: "retries", title: "R" },
        { id: "rollout", title: "O" },
      ] as never,
      pages: [{ file: DELIVERY, questions: ["guarantee", "retries", "rollout"] }] as never,
    });
    expect(
      openView(paged.core.board(paged.askId)).document.questions[0]?.links?.map(({ name }) => name),
    ).toEqual(["Notes, first", "Notes, again"]);
    const cited = await ask({ text: "[n](docs/notes.md)" }, twice);
    expect(linksOf(cited)?.map(({ name }) => name)).toEqual(["Notes, first", "Notes, again"]);
  });

  test("a link written in a code span or a fenced block is no link, and a picture is none", async () => {
    const fixture = await ask({
      text: "`[a](javascript:alert(1))`\n\n```\n[b](docs/gone.md)\n```\n\n![pic](docs/gone.png) [ok](docs/notes.md)",
    });
    expect(linksOf(fixture)?.map(({ name }) => name)).toEqual(["ok"]);
  });

  test("fetch returns what the agent declared and never the derived set, and the declaration fed back asks the same", async () => {
    const plain = { text: "[n](docs/notes.md)" };
    const fixture = await ask(plain, [WEB]);
    const fetched = fixture.core.question(fixture.askId, "q");
    expect(fetched).toMatchObject({ kind: "question", question: { plain, links: [WEB] } });
    const none = await ask(plain);
    const bare = none.core.question(none.askId, "q");
    if (bare.kind === "question") expect("links" in bare.question).toBe(false);
  });
});

describe("the refusals, which name the link", () => {
  const refused = async (plain: object, links?: object[]) => {
    const { core } = await created();
    const outcome = await core.ask({
      askId: "refused-1",
      questions: [{ id: "q", title: "Q", plain, ...(links === undefined ? {} : { links }) }],
    } as never);
    if (outcome.kind !== "invalid") throw new Error(`not invalid: ${JSON.stringify(outcome)}`);
    return outcome.problems.map(({ message }) => message).join("\n");
  };

  test("a scheme other than http and https", async () => {
    expect(await refused({ text: "[x](javascript:alert(1))" })).toContain(
      "[x](javascript:alert(1))",
    );
    expect(await refused({ text: "[x](mailto:a@b.c)" })).toContain("mailto:a@b.c");
  });

  test("a path outside the project, a // and an anchor alone", async () => {
    expect(await refused({ text: "[x](../secret.md)" })).toContain("leaves the project");
    expect(await refused({ text: "[x](/etc/passwd.md)" })).toContain("/etc/passwd.md");
    expect(await refused({ text: "[x](#heading)" })).toContain("#heading");
  });

  test("a type not on the list, and a line range", async () => {
    expect(await refused({ text: "[x](src/a.exe)" })).toContain("must end in one of");
    expect(await refused({ text: "[x](src/a.exe:12-25)" })).toContain("src/a.exe:12-25");
  });

  test("a web address that breaks the grammar, and a label that is not one line", async () => {
    expect(await refused({ text: "[x](http://user@example.com/)" })).toContain("user name");
    expect(await refused({ text: "[a\nb](docs/notes.md)" })).toContain("label");
  });

  test("the option's description is named by its own field", async () => {
    const message = await refused({
      text: "ok",
      options: [{ id: "a", label: "A", description: "[x](src/a.exe)" }],
    });
    expect(message).toContain("options[0].description");
  });

  test("a file that is not there, cited in the text or a description", async () => {
    expect(await refused({ text: "[gone](docs/gone.md)" })).toContain("docs/gone.md");
    expect(
      await refused({
        text: "ok",
        options: [{ id: "a", label: "A", description: "[gone](docs/gone.pdf)" }],
      }),
    ).toContain("docs/gone.pdf");
  });

  test("more than ten links, cited and declared together; a target twice counts once", async () => {
    const cite = (count: number) =>
      Array.from({ length: count }, (_, at) => `[l${at}](https://example.com/${at})`).join(" ");
    expect(await refused({ text: cite(11) })).toContain("more than the 10 allowed");
    expect(
      await refused({ text: cite(6) }, [
        ...Array.from({ length: 5 }, (_, at) => ({
          name: `d${at}`,
          url: `https://example.com/d${at}`,
        })),
      ]),
    ).toContain("11 links");
    const fixture = await ask({ text: `${cite(10)} ${cite(10)}` });
    expect(linksOf(fixture)).toHaveLength(10);
    const same = await ask({ text: cite(10) }, [{ name: "z", url: "https://example.com/3" }]);
    expect(linksOf(same)).toHaveLength(10);
  });
});

describe("replacing the text or the links derives the set again (F7)", () => {
  test("change with a new plain form gives new numbers and retires the old; a change of title keeps them", async () => {
    const fixture = await ask({ text: "[n](docs/notes.md)" }, [WEB]);
    expect(linksOf(fixture)?.map(({ key }) => key)).toEqual([1, 2]);
    update(fixture, { action: "change", questionId: "q", title: "Retitled" });
    expect(linksOf(fixture)?.map(({ key }) => key)).toEqual([1, 2]);
    update(fixture, {
      action: "change",
      questionId: "q",
      plain: { text: "[s](docs/spec.pdf) and [n](docs/notes.md)" },
    });
    expect(linksOf(fixture)).toEqual([
      { key: 3, name: "s", kind: "document", file: "docs/spec.pdf" },
      { key: 4, name: "n", kind: "markdown", file: "docs/notes.md" },
      { key: 5, name: WEB.name, kind: "web", url: WEB.url },
    ]);
    expect(fixture.core.link(fixture.askId, 1)).toEqual({ kind: "unknown" });
    expect(fixture.core.link(fixture.askId, 2)).toEqual({ kind: "unknown" });
  });

  test("the links action replaces the declared ones and keeps the cited, with new numbers", async () => {
    const fixture = await ask({ text: "[n](docs/notes.md)" }, [WEB]);
    update(fixture, { action: "links", questionId: "q", links: [] });
    expect(linksOf(fixture)).toEqual([
      { key: 3, name: "n", kind: "markdown", file: "docs/notes.md" },
    ]);
    update(fixture, { action: "links", questionId: "q", links: [NOTES, WEB] });
    expect(linksOf(fixture)).toEqual([
      { key: 4, name: "Notes", kind: "markdown", file: "docs/notes.md" },
      { key: 5, name: WEB.name, kind: "web", url: WEB.url },
    ]);
  });

  test("a refused change or links action changes nothing, and names the link", async () => {
    const fixture = await ask({ text: "[n](docs/notes.md)" });
    const bad = update(fixture, {
      action: "change",
      questionId: "q",
      plain: { text: "[x](docs/gone.md)" },
    });
    expect(bad).toMatchObject({ kind: "refused" });
    expect(JSON.stringify(bad)).toContain("docs/gone.md");
    // A link that breaks a rule of the grammar is refused at the contract, before the ask is looked at.
    const grammar = update(fixture, {
      action: "change",
      questionId: "q",
      plain: { text: "[x](src/a.exe)" },
    });
    expect(grammar).toMatchObject({ kind: "invalid" });
    expect(JSON.stringify(grammar)).toContain("src/a.exe");
    const many = update(fixture, {
      action: "links",
      questionId: "q",
      links: Array.from({ length: 10 }, (_, at) => ({
        name: `d${at}`,
        url: `https://example.com/d${at}`,
      })),
    });
    expect(many).toMatchObject({ kind: "refused" });
    expect(JSON.stringify(many)).toContain("11 links");
    expect(linksOf(fixture)?.map(({ key }) => key)).toEqual([1]);
  });

  test("a question moved to a page loses the links its text cited and keeps the declared ones, renumbered", async () => {
    const fixture = await ask({ text: "[n](docs/notes.md)" }, [WEB]);
    update(fixture, { action: "page", file: DELIVERY, questions: ["q"] });
    expect(linksOf(fixture)).toEqual([{ key: 3, name: WEB.name, kind: "web", url: WEB.url }]);
  });

  test("an added question is derived like an asked one, and refused for a link that breaks a rule", async () => {
    const fixture = await ask({ text: "x" });
    const added = update(fixture, {
      action: "add",
      question: { id: "r", title: "R", plain: { text: "[n](docs/notes.md)" } },
    });
    expect(added).toMatchObject({ kind: "updated" });
    expect(
      update(fixture, {
        action: "add",
        question: { id: "s", title: "S", plain: { text: "[n](docs/gone.md)" } },
      }),
    ).toMatchObject({ kind: "refused" });
  });
});

describe("a source file and its lines (1.4)", () => {
  test("F12: a citation with lines is a link of the kind source, one link for one file whatever the lines", async () => {
    const fixture = await created(
      {
        questions: [
          {
            id: "q",
            title: "Q",
            plain: {
              text: "See [retry](src/delivery/retry.ts:12-25), [again](src/delivery/retry.ts:40) and [notes](docs/notes.md:3-4).",
            },
          },
        ] as never,
        // The files the fake project holds.
      },
      { linkFiles: ["src/delivery/retry.ts", "docs/notes.md"] },
    );
    expect(linksOf(fixture)).toEqual([
      { key: 1, name: "retry", kind: "source", file: "src/delivery/retry.ts" },
      { key: 2, name: "notes", kind: "markdown", file: "docs/notes.md" },
    ]);
  });

  test("F12: a range or a type the contract refuses makes the ask invalid, naming the link", async () => {
    for (const target of ["src/a.ts:0", "src/a.ts:1-9999", "data.csv:3", "src/.env.ts:3"]) {
      const outcome = await created(
        { questions: [{ id: "q", title: "Q", plain: { text: `[x](${target})` } }] as never },
        { linkFiles: ["src/a.ts", "data.csv"] },
      ).then(
        () => "created",
        (error: unknown) => String(error),
      );
      expect({ target, outcome: outcome === "created" }).toEqual({ target, outcome: false });
    }
  });
});
