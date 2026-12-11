// Links in the ask and in the update (page contract, sections 3.1 and 6.2): the schema's shape and
// limits, then the checks a schema cannot express, each naming the link and the rule [F1].

import { describe, expect, test } from "bun:test";
import Ajv2020 from "ajv/dist/2020";
import { INPUT_FORMAT_VERSION, PAGE_LIMITS, SCHEMA_IDS, TOOL_DEFINITIONS } from "../src/index.ts";
import {
  type RequestProblem,
  validateAgainst,
  validateAskRequest,
  validateUpdateRequest,
} from "../src/validate.ts";

const WEB = { name: "At-least-once delivery", url: "https://example.com/delivery#at-least-once" };
const DOC = { name: "Delivery figures", file: "docs/delivery figures.xlsx" };
const MD = { name: "Requirements, draft 3", file: "docs/requirements.md" };

const ask = (members: Record<string, unknown> = {}, question: Record<string, unknown> = {}) => ({
  askId: "notif-req-k3f9",
  questions: [
    { id: "guarantee", title: "Delivery guarantee", plain: { text: "Which?" }, ...question },
  ],
  ...members,
});
const update = (...actions: readonly object[]) => ({ askId: "notif-req-k3f9", actions });

const problemsOf = (checked: { ok: boolean; problems?: readonly RequestProblem[] }) =>
  checked.ok ? [] : (checked.problems ?? []);
const askProblems = (value: unknown) => problemsOf(validateAskRequest(value));
const updateProblems = (value: unknown) => problemsOf(validateUpdateRequest(value));

describe("the input format at 1.3", () => {
  test("F1: the version is 1.3 and a link has a schema of its own", () => {
    expect(INPUT_FORMAT_VERSION).toBe("1.3");
    expect(validateAgainst(SCHEMA_IDS.link, WEB).ok).toBe(true);
    expect(validateAgainst(SCHEMA_IDS.link, DOC).ok).toBe(true);
    expect(validateAgainst(SCHEMA_IDS.link, { name: "x", kind: "web", url: "u" }).ok).toBe(false);
  });

  test("F1: the limits", () => {
    expect(PAGE_LIMITS.askLinks).toBe(20);
    expect(PAGE_LIMITS.questionLinks).toBe(10);
  });
});

describe("links in an ask", () => {
  test("F1: the ask and its questions, a page's and a plain question's, may carry links", () => {
    const value = {
      askId: "notif-req-k3f9",
      links: [MD],
      questions: [
        { id: "guarantee", title: "Delivery guarantee", links: [DOC, WEB] },
        { id: "retention", title: "Retention", plain: { text: "How long?" }, links: [MD] },
      ],
      pages: [{ file: ".askstage/pages/delivery.html", questions: ["guarantee"] }],
    };
    expect(validateAskRequest(value)).toEqual({ ok: true, value: value as never });
    expect(validateAgainst(SCHEMA_IDS.ask, value).ok).toBe(true);
  });

  test("F1: an ask without links still passes, and an empty list passes", () => {
    expect(validateAskRequest(ask()).ok).toBe(true);
    expect(validateAskRequest(ask({ links: [] }, { links: [] })).ok).toBe(true);
  });

  test("F1: at most 20 links an ask and 10 a question", () => {
    const many = (count: number) => Array.from({ length: count }, () => WEB);
    expect(askProblems(ask({ links: many(20) }))).toEqual([]);
    const onAsk = askProblems(ask({ links: many(21) }));
    expect(onAsk).toHaveLength(1);
    expect(onAsk[0]).toMatchObject({ path: "/links", field: "links" });
    expect(askProblems(ask({}, { links: many(10) }))).toEqual([]);
    const onQuestion = askProblems(ask({}, { links: many(11) }));
    expect(onQuestion).toHaveLength(1);
    expect(onQuestion[0]).toMatchObject({
      path: "/questions/0/links",
      questionId: "guarantee",
      field: "links",
    });
  });

  test("F1: a link with both targets or neither is refused, naming the link", () => {
    const both = askProblems(ask({ links: [MD, { ...WEB, file: "a.md" }] }));
    expect(both).toHaveLength(1);
    expect(both[0]).toMatchObject({ path: "/links/1", field: "links[1]" });
    expect(both[0]?.message).toContain("links[1] has both");
    const neither = askProblems(ask({}, { links: [{ name: "Spec" }] }));
    expect(neither[0]).toMatchObject({
      path: "/questions/0/links/0",
      questionId: "guarantee",
      field: "links[0]",
    });
    expect(neither[0]?.message).toContain('question "guarantee", links[0] has neither');
  });

  test("F1: a field a link does not take is refused", () => {
    const [problem, ...rest] = askProblems(ask({ links: [{ ...MD, kind: "markdown" }] }));
    expect(rest).toEqual([]);
    expect(problem).toMatchObject({ path: "/links/0/kind", field: "links[0].kind" });
    expect(problem?.message).toContain("is not accepted");
    expect(problem?.expected).toContain("name, url and file");
  });

  test("F1: a missing name is refused, and a name that is not one line", () => {
    expect(askProblems(ask({ links: [{ file: "a.md" }] }))[0]).toMatchObject({
      path: "/links/0/name",
      field: "links[0].name",
    });
    const [problem] = askProblems(ask({ links: [{ name: "two\nlines", file: "a.md" }] }));
    expect(problem).toMatchObject({ path: "/links/0/name" });
    expect(problem?.message).toContain("one line");
    expect(askProblems(ask({ links: [{ name: "x".repeat(121), file: "a.md" }] }))[0]).toMatchObject(
      { path: "/links/0/name" },
    );
  });

  test("F1: an address that breaks the grammar is refused with the rule it breaks", () => {
    const cases: [string, string][] = [
      ["ftp://example.com/", "http://"],
      ["https://user@example.com/", "user name"],
      ["https://example.com/é", "ASCII"],
      ["https://example.com/a b", "blank"],
      ["HTTPS://example.com/", "lower case"],
      [`https://example.com/${"a".repeat(2_000)}`, "2000"],
    ];
    for (const [url, rule] of cases) {
      const problems = askProblems(ask({}, { links: [WEB, { name: "Spec", url }] }));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatchObject({
        path: "/questions/0/links/1/url",
        questionId: "guarantee",
        field: "links[1].url",
      });
      expect(problems[0]?.message).toContain(rule);
      expect(problems[0]?.expected).toContain("web address");
    }
  });

  test("F1: a path that leaves the project or is not a listed file is refused with the rule", () => {
    const cases: [string, string][] = [
      ["/etc/hosts.txt", "relative"],
      ["../secrets.md", ".."],
      ["docs/a.php", "md, markdown"],
      ["docs/a.exe", "md, markdown"],
      ["docs\\a.md", "backslash"],
      ["docs//a.md", "empty"],
      ["docs/ a.md", "space"],
      ["docs/a\nb.md", "one line"],
      [`${"a".repeat(510)}.md`, "512"],
    ];
    for (const [file, rule] of cases) {
      const problems = askProblems(ask({ links: [{ name: "Spec", file }] }));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatchObject({ path: "/links/0/file", field: "links[0].file" });
      expect(problems[0]?.message).toContain(rule);
      expect(problems[0]?.expected).toContain("relative to the project root");
    }
  });

  test("F1: a link that is not an object is refused", () => {
    expect(askProblems(ask({ links: ["a.md"] }))[0]).toMatchObject({ path: "/links/0" });
  });

  test("F1: a question's links count inside its 12,000 characters", () => {
    const links = Array.from({ length: 10 }, (_, at) => ({
      name: `Link ${at} ${"n".repeat(100)}`,
      url: `https://example.com/${"a".repeat(1_100)}`,
    }));
    const fits = ask({}, { links: links.slice(0, 8) });
    expect(JSON.stringify(fits.questions[0]).length).toBeLessThan(PAGE_LIMITS.questionChars);
    expect(askProblems(fits)).toEqual([]);
    const over = ask({}, { links });
    expect(JSON.stringify(over.questions[0]).length).toBeGreaterThan(PAGE_LIMITS.questionChars);
    const problems = askProblems(over);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toContain("more than the 12000 allowed");
  });
});

describe("the update action links", () => {
  test("F1: replaces the ask's links, or a question's with its ID, and an empty list removes them", () => {
    for (const action of [
      { action: "links", links: [MD, WEB] },
      { action: "links", links: [DOC], questionId: "guarantee" },
      { action: "links", links: [] },
      { action: "links", links: [], questionId: "guarantee" },
    ]) {
      const value = update(action);
      expect(validateUpdateRequest(value)).toEqual({ ok: true, value: value as never });
      expect(validateAgainst(SCHEMA_IDS.update, value).ok).toBe(true);
    }
  });

  test("F1: needs its links, takes no other field, and a questionId that is an ID", () => {
    expect(updateProblems(update({ action: "links" }))[0]).toMatchObject({
      path: "/actions/0/links",
      field: "actions[0].links",
    });
    expect(updateProblems(update({ action: "links", links: [], title: "x" }))[0]).toMatchObject({
      path: "/actions/0/title",
    });
    expect(
      updateProblems(update({ action: "links", links: [], questionId: "a b" }))[0],
    ).toMatchObject({ path: "/actions/0/questionId" });
  });

  test("F1: at most 20 links for the ask and 10 for a question", () => {
    const many = (count: number) => Array.from({ length: count }, () => WEB);
    expect(updateProblems(update({ action: "links", links: many(20) }))).toEqual([]);
    expect(updateProblems(update({ action: "links", links: many(21) }))[0]).toMatchObject({
      path: "/actions/0/links",
    });
    expect(updateProblems(update({ action: "links", links: many(10), questionId: "q" }))).toEqual(
      [],
    );
    const eleven = updateProblems(update({ action: "links", links: many(11), questionId: "q" }));
    expect(eleven).toHaveLength(1);
    expect(eleven[0]).toMatchObject({ path: "/actions/0/links", field: "actions[0].links" });
    expect(eleven[0]?.message).toContain("10");
  });

  test("F1: each link is checked, naming the action's index and the link's", () => {
    const problems = updateProblems(
      update(
        { action: "activity", text: "x" },
        { action: "links", links: [MD, { name: "Spec", url: "ftp://example.com/" }] },
      ),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      path: "/actions/1/links/1/url",
      field: "actions[1].links[1].url",
    });
    expect(problems[0]?.message).toContain("http://");
  });

  test("F1: a question added by an update carries links, checked as in an ask", () => {
    const added = {
      action: "add",
      question: { id: "q4", title: "Q4", plain: { text: "Q?" }, links: [MD] },
    };
    expect(updateProblems(update(added))).toEqual([]);
    const bad = {
      ...added,
      question: { ...added.question, links: [{ name: "Spec", file: "docs/a.exe" }] },
    };
    expect(updateProblems(update(bad))[0]).toMatchObject({
      path: "/actions/0/question/links/0/file",
      questionId: "q4",
      field: "links[0].file",
    });
  });

  test("F1: a change takes no links: they are replaced by the links action", () => {
    expect(
      updateProblems(update({ action: "change", questionId: "q", links: [MD] }))[0],
    ).toMatchObject({ path: "/actions/0/links" });
  });
});

describe("the tool definitions say what a link is", () => {
  const tool = (name: string) => {
    const found = TOOL_DEFINITIONS.find((each) => each.name === name);
    if (found === undefined) throw new Error(`no tool ${name}`);
    return found;
  };

  test("F1: ask and update take links, and update takes the links action", () => {
    const ajv = new Ajv2020({ strict: false });
    const asking = ajv.compile(tool("ask").inputSchema);
    expect(asking(ask({ links: [MD] }, { links: [DOC, WEB] })), JSON.stringify(asking.errors)).toBe(
      true,
    );
    const updating = ajv.compile(tool("update").inputSchema);
    for (const action of [
      { action: "links", links: [MD] },
      { action: "links", links: [DOC], questionId: "guarantee" },
      { action: "add", question: { id: "q", title: "Q", links: [MD] } },
    ]) {
      expect(updating(update(action)), JSON.stringify(updating.errors)).toBe(true);
    }
    expect(updating(update({ action: "links", links: ["docs/a.md"] }))).toBe(false);
  });

  test("F1: the descriptions name a link, its two targets and the kinds' limits", () => {
    expect(tool("ask").description).toContain("links");
    expect(tool("update").description).toContain("`links`");
    const text = JSON.stringify([tool("ask"), tool("update")]);
    expect(text).toContain("url");
    expect(text).toContain("file");
  });
});
