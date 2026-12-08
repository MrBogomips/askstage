import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS, type QuestionInput } from "@askstage/contract";
import {
  type Body,
  copyBody,
  coverageProblem,
  isFinal,
  newPage,
  newQuestion,
  pageOf,
  pushThread,
  type QuestionRecord,
  shownBy,
  sizeProblem,
  THREAD_KEPT,
  takeOff,
} from "../../src/core/lifecycle/body.ts";

// What a live ask holds besides its log: questions at their wordings, pages at their revisions,
// drafts and the thread, with the rules every update is checked against.

const BYTES = new TextEncoder().encode("<p>page</p>");
const plain = (id: string): QuestionInput => ({
  id,
  title: id.toUpperCase(),
  plain: { text: "?" },
});
const paged = (id: string): QuestionInput => ({ id, title: id.toUpperCase() });

const emptyBody = (): Body => ({
  links: [],
  linkCount: 0,
  questions: [],
  pages: [],
  wordings: new Map(),
  revisions: new Map(),
  deleted: new Set(),
  drafts: new Map(),
  draftCount: 0,
  thread: [],
  activity: "",
});

const bodyOf = (questions: QuestionInput[], pages: [string, string[]][] = []): Body => {
  const body = emptyBody();
  body.questions = questions.map((question) => newQuestion(body, question));
  body.pages = pages.map(([file, ids]) => newPage(body, file, ids, BYTES));
  return body;
};

describe("wordings and revisions", () => {
  test("a new question is open at the next wording of its ID, which a delete does not give back", () => {
    const body = emptyBody();
    expect(newQuestion(body, plain("a"))).toEqual({
      id: "a",
      wording: 1,
      title: "A",
      plain: { text: "?" },
      status: "open",
    });
    body.deleted.add("a");
    const again = newQuestion(body, plain("a"));
    expect(again.wording).toBe(2);
    expect(body.deleted.has("a")).toBe(false);
  });

  test("a page is at the next revision of its file, and two files count apart", () => {
    const body = emptyBody();
    expect(newPage(body, "p.html", ["a"], BYTES)).toEqual({
      file: "p.html",
      rev: 1,
      questions: ["a"],
      bytes: BYTES,
    });
    expect(newPage(body, "p.html", ["a"], BYTES).rev).toBe(2);
    expect(newPage(body, "q.html", ["a"], BYTES).rev).toBe(1);
  });
});

describe("a copy", () => {
  test("has lists and maps of its own: changing them leaves the original as it was", () => {
    const body = bodyOf([plain("a")], [["p.html", ["a"]]]);
    const copy = copyBody(body);
    copy.questions.push(newQuestion(copy, plain("b")));
    newPage(copy, "p.html", ["a"], BYTES);
    copy.deleted.add("z");
    copy.drafts.set("a", { number: 1, value: 1, summary: "s", source: "plain" });
    pushThread(copy, { from: "agent", text: "hi", when: "t" });
    expect(body.questions.map(({ id }) => id)).toEqual(["a"]);
    expect(body.wordings.get("b")).toBeUndefined();
    expect(body.revisions.get("p.html")).toBe(1);
    expect(body.deleted.size).toBe(0);
    expect(body.drafts.size).toBe(0);
    expect(body.thread).toEqual([]);
  });
});

describe("where a question is answered", () => {
  test("its page, else the plain form", () => {
    const body = bodyOf([paged("a"), plain("b")], [["p.html", ["a"]]]);
    expect(pageOf(body, "a")?.file).toBe("p.html");
    expect(pageOf(body, "b")).toBeUndefined();
    expect(shownBy(body, "a")).toBe("p.html");
    expect(shownBy(body, "b")).toBe("plain");
  });

  test("taking questions off pages removes a page left with none, and spares the one named", () => {
    const body = bodyOf(
      [paged("a"), paged("b"), paged("c")],
      [
        ["p.html", ["a", "b"]],
        ["q.html", ["c"]],
        ["r.html", ["a"]],
      ],
    );
    takeOff(body, ["a", "c"], "r.html");
    expect(body.pages.map(({ file, questions }) => [file, questions])).toEqual([
      ["p.html", ["b"]],
      ["r.html", ["a"]],
    ]);
  });

  test("a sent answer and a decline are final; a postpone is not", () => {
    const record = (status: QuestionRecord["status"]): QuestionRecord => ({
      id: "a",
      wording: 1,
      title: "A",
      status,
    });
    expect(isFinal(record("answered"))).toBe(true);
    expect(isFinal(record("declined"))).toBe(true);
    expect(isFinal(record("postponed"))).toBe(false);
    expect(isFinal(record("open"))).toBe(false);
  });
});

describe("the coverage rule: every question answered in exactly one way", () => {
  test("holds for a page question and a plain question", () => {
    expect(coverageProblem(bodyOf([paged("a"), plain("b")], [["p.html", ["a"]]]))).toBeUndefined();
  });

  test("a question with neither, with both, or listed by two pages is a problem", () => {
    expect(coverageProblem(bodyOf([paged("a")]))).toContain("neither a plain form nor a page");
    expect(coverageProblem(bodyOf([plain("a")], [["p.html", ["a"]]]))).toContain(
      "has a plain form and is listed",
    );
    const twice = bodyOf(
      [paged("a")],
      [
        ["p.html", ["a"]],
        ["q.html", ["a"]],
      ],
    );
    expect(coverageProblem(twice)).toContain('listed by the pages "p.html" and "q.html"');
  });
});

describe("the limits", () => {
  test(`at least one question, at most ${PAGE_LIMITS.questions} questions and ${PAGE_LIMITS.pages} pages`, () => {
    expect(sizeProblem(bodyOf([]))).toContain("at least one question");
    expect(sizeProblem(bodyOf([plain("a")]))).toBeUndefined();
    const many = Array.from({ length: PAGE_LIMITS.questions + 1 }, (_, n) => plain(`q${n}`));
    expect(sizeProblem(bodyOf(many))).toContain(`at most ${PAGE_LIMITS.questions} questions`);
    const pages = Array.from({ length: PAGE_LIMITS.pages + 1 }, (_, n): [string, string[]] => [
      `p${n}.html`,
      ["a"],
    ]);
    expect(sizeProblem(bodyOf([paged("a")], pages))).toContain(
      `at most ${PAGE_LIMITS.pages} pages`,
    );
  });

  test(`the thread keeps its latest ${THREAD_KEPT} messages`, () => {
    const body = emptyBody();
    for (let n = 0; n <= THREAD_KEPT; n += 1)
      pushThread(body, { from: "agent", text: `${n}`, when: "t" });
    expect(body.thread).toHaveLength(THREAD_KEPT);
    expect(body.thread[0]?.text).toBe("1");
  });
});
