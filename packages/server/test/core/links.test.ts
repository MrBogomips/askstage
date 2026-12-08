import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS, type QuestionInput, type UpdateAction } from "@askstage/contract";
import { AskCore } from "../../src/core/index.ts";
import { gatherSnapshot, SNAPSHOT_DATA_VERSION } from "../../src/core/snapshot/gather.ts";
import {
  ASK_ID,
  act,
  answer,
  asTheAskShows,
  CLOSE,
  coreWith,
  created,
  createdPaged,
  draft,
  draftNumber,
  openView,
  pagedAskOf,
  plainOf,
} from "./fakes.ts";

// Links (page contract, section 3.1; AD-18): kept with the ask's body, each with a key from one
// counter per ask that never goes back; replaced whole by the `links` action; checked at the
// declaration through the link files' port; and part of nothing the agent reads but the question's
// declaration.

const REQUIREMENTS = { name: "Requirements, draft 3", file: "docs/requirements.md" };
const FIGURES = { name: "Delivery figures", file: "docs/delivery figures.xlsx" };
const SPEC = { name: "Specification", file: "docs/spec.pdf" };
const NOTES = { name: "Notes", file: "docs/notes.md" };
const WEB = { name: "At-least-once", url: "https://example.com/delivery#at-least-once" };

const DATABASE_FORM = {
  text: "Which?",
  options: [{ id: "postgres", label: "PostgreSQL" }],
};

type Fixture = Awaited<ReturnType<typeof created>>;

const askWithLinks = () =>
  created({
    links: [REQUIREMENTS, WEB],
    questions: [
      {
        id: "database",
        title: "Which database?",
        plain: DATABASE_FORM,
        links: [FIGURES, SPEC],
      },
      { id: "region", title: "Which region?", plain: { text: "Where?" } },
    ],
  });

const view = (fixture: Pick<Fixture, "core" | "askId">) =>
  openView(fixture.core.board(fixture.askId)).document;
const linksOf = (fixture: Pick<Fixture, "core" | "askId">, questionId?: string) =>
  questionId === undefined
    ? view(fixture).links
    : view(fixture).questions.find(({ id }) => id === questionId)?.links;

const update = (fixture: Pick<Fixture, "core" | "askId">, ...actions: UpdateAction[]) =>
  fixture.core.update({ askId: fixture.askId, actions });

describe("the board's document", () => {
  test("lists the ask's links and each question's, each with its key, name, kind and target", async () => {
    const fixture = await askWithLinks();
    expect(linksOf(fixture)).toEqual([
      { key: 1, name: REQUIREMENTS.name, kind: "markdown", file: REQUIREMENTS.file },
      { key: 2, name: WEB.name, kind: "web", url: WEB.url },
    ]);
    expect(linksOf(fixture, "database")).toEqual([
      { key: 3, name: FIGURES.name, kind: "document", file: FIGURES.file },
      { key: 4, name: SPEC.name, kind: "document", file: SPEC.file },
    ]);
  });

  test("leaves `links` out where there are none", async () => {
    const fixture = await created();
    expect("links" in view(fixture)).toBe(false);
    for (const question of view(fixture).questions) expect("links" in question).toBe(false);
    const withSome = await askWithLinks();
    expect("links" in (view(withSome).questions[1] ?? {})).toBe(false);
  });

  test("an ask with pages and a plain question both take links", async () => {
    const fixture = await createdPaged({
      links: [REQUIREMENTS],
      questions: pagedAskOf().questions.map((question) =>
        question.id === "guarantee" || question.id === "retention"
          ? { ...question, links: [WEB] }
          : question,
      ) as [QuestionInput, ...QuestionInput[]],
    });
    expect(linksOf(fixture, "guarantee")).toHaveLength(1);
    expect(linksOf(fixture, "retention")).toHaveLength(1);
    expect(linksOf(fixture, "retries")).toBeUndefined();
  });

  test("keys are numbered from 1, the ask's links first, and the lookup finds a link by its key", async () => {
    const fixture = await askWithLinks();
    const { core, askId } = fixture;
    expect(core.link(askId, 1)).toEqual({
      kind: "link",
      link: { key: 1, name: REQUIREMENTS.name, kind: "markdown", file: REQUIREMENTS.file },
    });
    expect(core.link(askId, 2)).toMatchObject({ kind: "link", link: { url: WEB.url } });
    expect(core.link(askId, 4)).toMatchObject({ kind: "link", link: { file: SPEC.file } });
    expect(core.link(askId, 5)).toEqual({ kind: "unknown" });
    expect(core.link(askId, 0)).toEqual({ kind: "unknown" });
    expect(core.link("no-such-ask", 1)).toEqual({ kind: "unknown" });
  });
});

describe("the declaration", () => {
  test("F2: an ask whose link names a file that is not there is invalid, naming the link, and creates nothing", async () => {
    const fixture = coreWith({ git: "Ada Lovelace" });
    const outcome = await fixture.core.ask({
      askId: ASK_ID,
      questions: [
        {
          id: "q",
          title: "Q",
          plain: { text: "?" },
          links: [REQUIREMENTS, { name: "Gone", file: "docs/gone.md" }],
        },
      ],
      links: [{ name: "Gone too", file: "docs/gone-too.pdf" }],
    });
    expect(outcome).toMatchObject({ kind: "invalid" });
    if (outcome.kind !== "invalid") return;
    expect(outcome.problems.map(({ path }) => path)).toEqual([
      "/links/0/file",
      "/questions/0/links/1/file",
    ]);
    expect(outcome.problems[0]).toMatchObject({ field: "links[0].file" });
    expect(outcome.problems[0]?.message).toContain("docs/gone-too.pdf");
    expect(outcome.problems[1]).toMatchObject({ questionId: "q", field: "links[1].file" });
    expect(outcome.problems[1]?.message).toContain('question "q", links[1].file');
    expect(fixture.core.board(ASK_ID)).toBeUndefined();
  });

  test("F2: the refusal is the same for a file that is not there and one the open refuses (a link, a folder, a second name)", async () => {
    const fixture = coreWith({ git: "Ada Lovelace" });
    fixture.linkChecks.refuse("docs/notes.md", "not-a-file");
    const refused = (file: string) =>
      fixture.core.ask({
        askId: `ask-${file.length}`,
        questions: [{ id: "q", title: "Q", plain: { text: "?" }, links: [{ name: "L", file }] }],
      });
    const gone = await refused("docs/gone.md");
    const planted = await refused("docs/notes.md");
    for (const outcome of [gone, planted]) expect(outcome).toMatchObject({ kind: "invalid" });
    const detail = (outcome: Awaited<ReturnType<typeof refused>>) =>
      outcome.kind === "invalid"
        ? (outcome.problems[0]?.message ?? "").replace(/docs\/\S+/, "")
        : "";
    expect(detail(gone)).toBe(detail(planted));
  });

  test("a web address is never checked against a file, and an ask with no link port refuses a file link", async () => {
    const fixture = coreWith({ git: "Ada Lovelace" });
    const { links: _, ...ports } = fixture.ports;
    const core = new AskCore(ports);
    const web = await core.ask({
      askId: "web-only",
      links: [WEB],
      questions: [{ id: "q", title: "Q", plain: { text: "?" } }],
    });
    expect(web).toMatchObject({ kind: "created" });
    const file = await core.ask({
      askId: "with-file",
      links: [REQUIREMENTS],
      questions: [{ id: "q", title: "Q", plain: { text: "?" } }],
    });
    expect(file).toMatchObject({ kind: "invalid" });
  });

  test("an identical ask sent again is a resend: its files are not checked again", async () => {
    const fixture = await askWithLinks();
    const before = fixture.linkChecks.checked.length;
    const again = await fixture.core.ask({
      askId: fixture.askId,
      links: [REQUIREMENTS, WEB],
      questions: [
        {
          id: "database",
          title: "Which database?",
          plain: DATABASE_FORM,
          links: [FIGURES, SPEC],
        },
        { id: "region", title: "Which region?", plain: { text: "Where?" } },
      ],
    });
    expect(again).toMatchObject({ kind: "resent" });
    expect(fixture.linkChecks.checked.length).toBe(before);
  });
});

describe("the links action", () => {
  test("F7: replaces the ask's whole list with new keys, and an empty list removes them", async () => {
    const fixture = await askWithLinks();
    expect(update(fixture, { action: "links", links: [NOTES] })).toEqual({
      kind: "updated",
      askId: fixture.askId,
      state: "waiting",
      applied: [{ action: "links" }],
    });
    expect(linksOf(fixture)).toEqual([
      { key: 5, name: NOTES.name, kind: "markdown", file: NOTES.file },
    ]);
    // The question's links are the question's own.
    expect(linksOf(fixture, "database")).toHaveLength(2);
    update(fixture, { action: "links", links: [] });
    expect("links" in view(fixture)).toBe(false);
  });

  test("F7: replaces a question's list with questionId, minting keys on the ask's one counter", async () => {
    const fixture = await askWithLinks();
    expect(update(fixture, { action: "links", questionId: "database", links: [NOTES] })).toEqual({
      kind: "updated",
      askId: fixture.askId,
      state: "waiting",
      applied: [{ action: "links", questionId: "database" }],
    });
    expect(linksOf(fixture, "database")).toEqual([
      { key: 5, name: NOTES.name, kind: "markdown", file: NOTES.file },
    ]);
    expect(linksOf(fixture)).toHaveLength(2);
    // A list that is given again is replaced all the same: its keys are new.
    update(fixture, { action: "links", questionId: "database", links: [NOTES] });
    expect(linksOf(fixture, "database")?.[0]?.key).toBe(6);
    // A question that had none takes some.
    update(fixture, { action: "links", questionId: "region", links: [WEB, NOTES] });
    expect(linksOf(fixture, "region")?.map(({ key }) => key)).toEqual([7, 8]);
  });

  test("F7: a key is never used twice in an ask: a replaced key is unknown and the counter does not go back", async () => {
    const fixture = await askWithLinks();
    const { core, askId } = fixture;
    update(fixture, { action: "links", links: [] });
    expect(core.link(askId, 1)).toEqual({ kind: "unknown" });
    expect(core.link(askId, 2)).toEqual({ kind: "unknown" });
    update(fixture, { action: "links", links: [NOTES, WEB] });
    expect(linksOf(fixture)?.map(({ key }) => key)).toEqual([5, 6]);
    // Deleting the question takes its links, and their keys with them.
    update(fixture, { action: "delete", questionId: "database" });
    expect(core.link(askId, 3)).toEqual({ kind: "unknown" });
    update(fixture, {
      action: "add",
      question: { id: "database", title: "Again", plain: { text: "?" }, links: [SPEC] },
    });
    expect(linksOf(fixture, "database")).toEqual([
      { key: 7, name: SPEC.name, kind: "document", file: SPEC.file },
    ]);
  });

  test("F7: it is no new wording: the question keeps its wording number and its draft", async () => {
    const fixture = await askWithLinks();
    const { core, askId } = fixture;
    expect(draft(core, askId, "database", plainOf(["postgres"])).ok).toBe(true);
    const number = draftNumber(core, askId, "database");
    const wording = view(fixture).questions[0]?.wording;
    update(fixture, { action: "links", questionId: "database", links: [NOTES] });
    expect(view(fixture).questions[0]?.wording).toBe(wording);
    expect(draftNumber(core, askId, "database")).toBe(number);
    expect(openView(core.board(askId)).status.questions[0]?.draft?.value).toEqual(
      plainOf(["postgres"]),
    );
    // Nor does the ask's own list touch a draft.
    update(fixture, { action: "links", links: [] });
    expect(draftNumber(core, askId, "database")).toBe(number);
  });

  test("F7: it is refused for a question the user answered or declined, naming the question, and changes nothing", async () => {
    const fixture = await askWithLinks();
    const { core, askId } = fixture;
    answer(core, askId, "database", plainOf(["postgres"]), "PostgreSQL");
    act(core, askId, { kind: "decline", questionId: "region", reason: "No" });
    for (const questionId of ["database", "region"]) {
      const before = core.board(askId);
      const outcome = update(fixture, { action: "links", questionId, links: [NOTES] });
      expect(outcome).toMatchObject({ kind: "refused", index: 0, questionId });
      expect((outcome as { detail: string }).detail).toContain("final");
      expect(core.board(askId)).toEqual(before as never);
    }
    // The ask's own links can still be replaced, and a final question keeps its links.
    expect(update(fixture, { action: "links", links: [NOTES] })).toMatchObject({
      kind: "updated",
    });
    expect(linksOf(fixture, "database")).toHaveLength(2);
  });

  test("a question that is not there is refused, deleted or never held", async () => {
    const fixture = await askWithLinks();
    expect(update(fixture, { action: "links", questionId: "nope", links: [] })).toMatchObject({
      kind: "refused",
      index: 0,
      questionId: "nope",
    });
    update(fixture, { action: "delete", questionId: "region" });
    const outcome = update(fixture, { action: "links", questionId: "region", links: [] });
    expect(outcome).toMatchObject({ kind: "refused", questionId: "region" });
    expect((outcome as { detail: string }).detail).toContain("deleted");
  });

  test("F2: a file that is not there refuses the whole update, naming the link, and changes nothing", async () => {
    const fixture = await askWithLinks();
    const before = fixture.core.board(fixture.askId);
    fixture.heard.length = 0;
    const outcome = update(
      fixture,
      { action: "activity", text: "Linking" },
      { action: "links", links: [NOTES, { name: "Gone", file: "docs/gone.md" }] },
    );
    expect(outcome).toMatchObject({ kind: "refused", index: 1 });
    const detail = (outcome as { detail: string }).detail;
    expect(detail).toContain("links[1]");
    expect(detail).toContain("docs/gone.md");
    expect(fixture.core.board(fixture.askId)).toEqual(before as never);
    expect(fixture.heard).toEqual([]);
  });

  test("F2: the same for a question's links, and for a question added with a link to a file that is not there", async () => {
    const fixture = await askWithLinks();
    const gone = { name: "Gone", file: "docs/gone.md" };
    expect(
      update(fixture, { action: "links", questionId: "database", links: [gone] }),
    ).toMatchObject({ kind: "refused", index: 0, questionId: "database" });
    const added = update(fixture, {
      action: "add",
      question: { id: "budget", title: "Budget?", plain: { text: "?" }, links: [gone] },
    });
    expect(added).toMatchObject({ kind: "refused", index: 0, questionId: "budget" });
    expect((added as { detail: string }).detail).toContain("links[0]");
    expect(view(fixture).questions.map(({ id }) => id)).toEqual(["database", "region"]);
  });

  test("a question added with links carries them, with keys", async () => {
    const fixture = await created();
    update(fixture, {
      action: "add",
      question: { id: "budget", title: "Budget?", plain: { text: "?" }, links: [REQUIREMENTS] },
    });
    expect(linksOf(fixture, "budget")).toEqual([
      { key: 1, name: REQUIREMENTS.name, kind: "markdown", file: REQUIREMENTS.file },
    ]);
  });

  test("it is heard as a document change and a state change, and refused on a closed ask", async () => {
    const fixture = await askWithLinks();
    fixture.heard.length = 0;
    update(fixture, { action: "links", links: [NOTES] });
    expect(fixture.heard).toEqual([
      { type: "document", askId: fixture.askId },
      { type: "state", askId: fixture.askId },
    ]);
    update(fixture, CLOSE);
    expect(update(fixture, { action: "links", links: [] })).toEqual({
      kind: "closed",
      askId: fixture.askId,
    });
  });

  test("the question's declaration counts its links inside its 12,000 characters", async () => {
    const fixture = await created();
    const long = (at: number) => ({
      name: `Link ${at} ${"n".repeat(100)}`,
      url: `https://example.com/${"a".repeat(1_100)}`,
    });
    const big = {
      text: "t".repeat(PAGE_LIMITS.plainTextChars),
      options: [{ id: "a", label: "A", description: "d".repeat(PAGE_LIMITS.plainTextChars) }],
    };
    // Eight long links alone fit.
    const eight = Array.from({ length: 8 }, (_, at) => long(at));
    expect(update(fixture, { action: "links", questionId: "region", links: eight })).toMatchObject({
      kind: "updated",
    });
    // A form that fits beside no links does not fit beside them: the change is refused.
    const changed = update(fixture, { action: "change", questionId: "region", plain: big });
    expect(changed).toMatchObject({ kind: "refused", questionId: "region" });
    expect((changed as { detail: string }).detail).toContain("12000");
    // And links that fit beside no form are refused beside the large one.
    expect(update(fixture, { action: "change", questionId: "database", plain: big })).toMatchObject(
      {
        kind: "updated",
      },
    );
    const over = update(fixture, {
      action: "links",
      questionId: "database",
      links: Array.from({ length: 10 }, (_, at) => long(at)),
    });
    expect(over).toMatchObject({ kind: "refused", index: 0, questionId: "database" });
    expect((over as { detail: string }).detail).toContain("12000");
    expect(linksOf(fixture, "database")).toBeUndefined();
  });
});

describe("a question's links come back to the agent as declared", () => {
  test("F6: fetch returns the name and the url or the file, with no key and no kind", async () => {
    const fixture = await askWithLinks();
    const fetched = fixture.core.question(fixture.askId, "database");
    expect(fetched).toMatchObject({ kind: "question" });
    if (fetched.kind !== "question") return;
    expect(fetched.question.links).toEqual([FIGURES, SPEC]);
    const none = fixture.core.question(fixture.askId, "region");
    if (none.kind === "question") expect("links" in none.question).toBe(false);
  });

  test("F6: the ask's own links are not in a fetch result", async () => {
    const fixture = await askWithLinks();
    const text = JSON.stringify(fixture.core.question(fixture.askId, "region"));
    expect(text).not.toContain(REQUIREMENTS.file);
  });

  test("a replaced list is what fetch returns afterwards", async () => {
    const fixture = await askWithLinks();
    update(fixture, { action: "links", questionId: "database", links: [WEB] });
    const fetched = fixture.core.question(fixture.askId, "database");
    expect(fetched).toMatchObject({ kind: "question", question: { links: [WEB] } });
  });
});

describe("what links never reach", () => {
  const LINK_TEXTS = [
    REQUIREMENTS.name,
    REQUIREMENTS.file,
    FIGURES.name,
    FIGURES.file,
    WEB.url,
    SPEC.file,
  ];

  test("F6: the event log, which collect reads, holds nothing of a link, whatever the user and the agent do", async () => {
    const fixture = await askWithLinks();
    const { core, askId } = fixture;
    update(fixture, { action: "links", links: [NOTES] });
    answer(core, askId, "database", plainOf(["postgres"]), "PostgreSQL");
    core.shellCommand(askId, { kind: "chat", text: "Which link is that?" });
    const read = core.read(askId, `${core.epoch}.0`);
    expect(read).toMatchObject({ kind: "events" });
    const text = JSON.stringify(read);
    for (const link of [...LINK_TEXTS, NOTES.name, NOTES.file]) expect(text).not.toContain(link);
    expect(text).not.toContain('"key"');
  });

  test("F6: a replaced list and an unknown key are no event: nothing is appended to the log", async () => {
    const fixture = await askWithLinks();
    const { core, askId } = fixture;
    update(fixture, { action: "links", links: [] });
    update(fixture, { action: "links", questionId: "database", links: [WEB] });
    core.link(askId, 99);
    const read = core.read(askId, `${core.epoch}.0`);
    expect(read).toMatchObject({ kind: "events", events: [] });
  });

  test("F6: the state the shell shows, which a page's `state` is made from, holds no link", async () => {
    const fixture = await askWithLinks();
    const status = openView(fixture.core.board(fixture.askId)).status;
    const text = JSON.stringify(status);
    for (const link of LINK_TEXTS) expect(text).not.toContain(link);
  });

  test("a link of a question that was answered stays on the board, as the user saw it", async () => {
    const fixture = await askWithLinks();
    answer(fixture.core, fixture.askId, "database", plainOf(["postgres"]), "PostgreSQL");
    expect(linksOf(fixture, "database")).toHaveLength(2);
    expect(fixture.core.link(fixture.askId, 3)).toMatchObject({ kind: "link" });
  });

  test("the lookup works on a closed ask, whose links can still be read", async () => {
    const fixture = await askWithLinks();
    update(fixture, CLOSE);
    expect(fixture.core.link(fixture.askId, 1)).toMatchObject({ kind: "link" });
    expect(asTheAskShows(fixture.core.board(fixture.askId)).document.links).toHaveLength(2);
  });

  test("a discarded ask has no link to look up", async () => {
    const fixture = await askWithLinks();
    fixture.core.discardAll("session-exit");
    expect(fixture.core.link(fixture.askId, 1)).toEqual({ kind: "unknown" });
  });
});

describe("the snapshot", () => {
  test("lists the links by name and target, with no key and no kind", async () => {
    const fixture = await askWithLinks();
    update(fixture, { action: "links", questionId: "region", links: [NOTES] });
    const data = gatherSnapshot({
      epoch: fixture.core.epoch,
      ask: asTheAskShows(fixture.core.board(fixture.askId)),
      log: [],
      takenAt: "2026-10-31T14:30:00Z",
    });
    // Listed by name and target: typed as the board's links, which they are not.
    expect(data.ask.document.links as unknown).toEqual([REQUIREMENTS, WEB]);
    expect(data.ask.document.questions.map(({ links }) => links as unknown)).toEqual([
      [FIGURES, SPEC],
      [NOTES],
    ]);
    expect(JSON.stringify(data)).not.toContain('"key"');
    expect(JSON.stringify(data)).not.toContain('"kind":"web"');
  });

  test("the data's version takes a minor: 1.1, for the links an ask or a question may hold", async () => {
    expect(SNAPSHOT_DATA_VERSION).toBe("1.1");
  });
});
