import { describe, expect, test } from "bun:test";
import {
  ERROR_TEXT_MAX_CHARS,
  PAGE_LIMITS,
  RESULT_MAX_CHARS,
  RESULT_VERSIONS,
  SCHEMA_IDS,
} from "@askstage/contract";
import { type RequestProblem, validateAgainst } from "@askstage/contract/validate";
import { BoardSetupError } from "../../src/core/index.ts";
import {
  ASK_ID,
  connect,
  depsWith,
  EPOCH,
  fakeCore,
  jsonOf,
  LINK,
  memoryPages,
  pageText,
  plainAsk,
  plainQuestion,
  quietPorts,
  realCore,
  textOf,
} from "./helpers.ts";

const call = async (core: Parameters<typeof depsWith>[0], args: unknown) => {
  const { deps, written } = depsWith(core);
  const { client, close } = await connect(deps);
  const result = await client.callTool({ name: "ask", arguments: args as never });
  await close();
  return { result, written };
};

const QUESTIONS_MAX = PAGE_LIMITS.questions;
const QUESTION_MAX_CHARS = PAGE_LIMITS.questionChars;

const problem = (n: number, questionId = "database"): RequestProblem => ({
  path: `/questions/${n}/id`,
  questionId,
  field: "id",
  expected: "an ID of 1 to 64 characters from A-Z, a-z, 0-9, _ and -",
  message: `question "${questionId}", questions[${n}].id must be an ID of 1 to 64 characters`,
});

describe("the ask result", () => {
  test("a created ask returns at once its versions, epoch, state, first cursor and board", async () => {
    const { result } = await call(fakeCore(), plainAsk());
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: EPOCH,
      askId: ASK_ID,
      state: "waiting",
      cursor: `${EPOCH}.0`,
      board: LINK,
      warnings: [{ code: "no-hooks", message: expect.any(String) }],
    });
    expect(validateAgainst(SCHEMA_IDS.askResult, json).ok).toBe(true);
  });

  test("the no-hooks warning says what is unavailable and that the agent must collect", async () => {
    const { result } = await call(fakeCore(), plainAsk());
    const [warning] = (jsonOf(result) as { warnings: { message: string }[] }).warnings;
    expect(warning?.message).toMatch(/pushed/);
    expect(warning?.message).toMatch(/ownership/);
    expect(warning?.message).toMatch(/stop guard/);
    expect(warning?.message).toMatch(/collect.*before you finish/);
  });

  test("an ask bound to its agent record carries no warnings", async () => {
    const core = fakeCore({ owners: { [ASK_ID]: { ownerKey: "owner-1" } } });
    const json = jsonOf((await call(core, plainAsk())).result) as Record<string, unknown>;
    expect(json).not.toHaveProperty("warnings");
    expect(validateAgainst(SCHEMA_IDS.askResult, json).ok).toBe(true);
  });

  test("a resend returns the same result", async () => {
    const resent = fakeCore({
      ask: async () => ({
        kind: "resent",
        ask: { askId: ASK_ID, state: "answered", cursor: `${EPOCH}.0`, board: LINK },
      }),
    });
    expect(jsonOf((await call(resent, plainAsk())).result)).toMatchObject({
      state: "answered",
      cursor: `${EPOCH}.0`,
      board: LINK,
    });
  });

  test("absent arguments are validated as an empty ask", async () => {
    const seen: unknown[] = [];
    const core = fakeCore({
      ask: async (request) => {
        seen.push(request);
        return { kind: "invalid", problems: [problem(0)] };
      },
    });
    await call(core, undefined);
    expect(seen).toEqual([{}]);
  });

  test("over the real core, the title defaults to the ask ID and the first cursor is the epoch's 0", async () => {
    const core = realCore();
    const { result } = await call(core, plainAsk());
    const json = jsonOf(result) as { cursor: string; epoch: string; state: string };
    expect(json).toMatchObject({ askId: ASK_ID, state: "waiting", epoch: core.epoch });
    expect(json.cursor).toBe(`${core.epoch}.0`);
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.document.title).toBe(ASK_ID);
  });
});

describe("validation errors", () => {
  test("name the question ID and the expected shape, under 4,000 characters", async () => {
    const core = fakeCore({ ask: async () => ({ kind: "invalid", problems: [problem(1)] }) });
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toStartWith("The ask was not created");
    expect(text).toContain('question "database", questions[1].id');
    expect(text).toContain("must be an ID of 1 to 64 characters");
  });

  test("with many problems, the first come first and a count stands for the rest", async () => {
    const many = Array.from({ length: 200 }, (_, n) => problem(n));
    const core = fakeCore({ ask: async () => ({ kind: "invalid", problems: many }) });
    const text = textOf((await call(core, plainAsk())).result);
    expect(text.length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
    const lines = text.split("\n");
    expect(lines[1]).toContain("questions[0].id");
    expect(lines[2]).toContain("questions[1].id");
    const shown = lines.filter((line) => line.startsWith("- question")).length;
    expect(lines.at(-1)).toStartWith(`- and ${200 - shown} more problems`);
  });

  test("one very long problem does not crowd out the others", async () => {
    const long = { ...problem(0), message: `question "database", ${"x".repeat(10_000)}` };
    const core = fakeCore({ ask: async () => ({ kind: "invalid", problems: [long, problem(1)] }) });
    const text = textOf((await call(core, plainAsk())).result);
    expect(text.length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
    expect(text).toContain("questions[1].id");
  });

  test("a request the real core refuses names the question and why, and creates nothing", async () => {
    const core = realCore();
    const twice = {
      askId: ASK_ID,
      questions: [plainQuestion("q1", "First"), plainQuestion("q1", "Second")],
    };
    const { result } = await call(core, twice);
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toStartWith("The ask was not created");
    expect(text).toContain('the ID "q1" is used twice');
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("a question without an ID, and an ask without questions, are refused naming the field", async () => {
    const core = realCore();
    const noId = textOf(
      (await call(core, { askId: ASK_ID, questions: [{ title: "No ID", plain: { text: "?" } }] }))
        .result,
    );
    expect(noId).toContain("questions[0].id is required");
    const none = textOf((await call(core, { askId: ASK_ID, questions: [] })).result);
    expect(none).toContain(`questions must be a list of 1 to ${QUESTIONS_MAX} questions`);
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("a question over the size bound is refused naming it", async () => {
    // Three options of the longest description, each under the field bound, pass the question's.
    const description = "x".repeat(PAGE_LIMITS.plainTextChars);
    const options = ["a", "b", "c", "d"].map((id) => ({ id, label: id, description }));
    const huge = {
      askId: ASK_ID,
      questions: [{ id: "big", title: "Big?", plain: { text: "Big?", options } }],
    };
    const { result } = await call(realCore(), huge);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('question "big"');
    expect(textOf(result)).toContain(`${QUESTION_MAX_CHARS}`);
  });

  test("a question answered in two ways, or in none, is refused naming it", async () => {
    const pages = memoryPages({ ".askstage/pages/db.html": pageText("Database") });
    const core = realCore({ pages });
    const both = {
      askId: ASK_ID,
      questions: [plainQuestion("database")],
      pages: [{ file: ".askstage/pages/db.html", questions: ["database"] }],
    };
    const twice = textOf((await call(core, both)).result);
    expect(twice).toStartWith("The ask was not created");
    expect(twice).toContain('"database"');
    const none = textOf(
      (await call(core, { askId: ASK_ID, questions: [{ id: "database", title: "Which?" }] }))
        .result,
    );
    expect(none).toStartWith("The ask was not created");
    expect(none).toContain('"database"');
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("once the session is ending, an ask is refused", async () => {
    const core = fakeCore({ ask: async () => ({ kind: "ending" }) });
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("ending");
  });

  test("an ID in use is refused, naming it", async () => {
    const core = fakeCore({ ask: async () => ({ kind: "in-use", askId: ASK_ID }) });
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`"${ASK_ID}" is in use`);
  });

  test("another request under the ID of a real ask is refused as in use, an identical one is not", async () => {
    const core = realCore();
    expect((await call(core, plainAsk())).result.isError).toBeFalsy();
    const other = { askId: ASK_ID, questions: [plainQuestion("database", "Another question")] };
    const refused = (await call(core, other)).result;
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain(`"${ASK_ID}" is in use`);
    const resent = (await call(core, plainAsk())).result;
    expect(resent.isError).toBeFalsy();
    expect(jsonOf(resent)).toMatchObject({ askId: ASK_ID, state: "waiting", board: LINK });
  });

  // Resending cannot get another agent's board, so the text sends the agent to a new ID rather
  // than into a retry loop.
  test("another agent's identical ask is refused as in use, telling the agent to choose a new ID", async () => {
    const core = fakeCore({ ask: async () => ({ kind: "other-owner", askId: ASK_ID }) });
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain(`"${ASK_ID}" is in use`);
    expect(text).toContain("another agent's ask");
    expect(text).toContain("choose a new ID");
    expect(text).not.toContain("send the identical request again");
  });

  test("a failure inside AskStage is an error that creates nothing, and stderr names no content", async () => {
    const core = fakeCore({
      ask: async () => {
        throw Object.assign(new Error(`no free port for ${LINK}`), { code: "EADDRINUSE" });
      },
    });
    const { result, written } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("created nothing");
    expect(written).toEqual(["askstage: ask failed: Error (EADDRINUSE)"]);
  });
});

describe("a board setup that cannot serve boards", () => {
  test("is its own error, which asks for a rebuild and not a resend, with class and code on stderr", async () => {
    class PageBuildError extends BoardSetupError {
      override readonly name = "PageBuildError";
    }
    const core = fakeCore({
      ask: async () => {
        throw new PageBuildError("PAGE_UNREADABLE", `cannot read ${LINK}`);
      },
    });
    const { result, written } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("installation is damaged");
    expect(text).toContain("rebuild or reinstall AskStage");
    expect(text).toContain("AskUserQuestion");
    expect(text).not.toContain("Send it again");
    expect(text).not.toContain(LINK);
    expect(written).toEqual(["askstage: ask failed: PageBuildError (PAGE_UNREADABLE)"]);
  });
});

describe("no board can be shown", () => {
  test("the result is unavailable with its reason, and the real core creates nothing", async () => {
    const opened: string[] = [];
    const links: string[] = [];
    const core = realCore(
      quietPorts({
        randomness: { bytes: (count) => new Uint8Array(count).fill(7) },
        showing: {
          check: async () => ({
            showable: false,
            reason: "remote-host",
            detail: "SSH_CONNECTION is set",
          }),
          open: (link) => opened.push(link),
        },
        address: {
          link: async (askId) => {
            links.push(askId);
            return LINK;
          },
        },
      }),
    );
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBeFalsy();
    const json = jsonOf(result);
    expect(json).toEqual({
      versions: RESULT_VERSIONS,
      epoch: core.epoch,
      askId: ASK_ID,
      outcome: "unavailable",
      reason: "remote-host",
      message: expect.stringContaining("remote host"),
    });
    expect((json as { message: string }).message).toContain("AskUserQuestion");
    expect(validateAgainst(SCHEMA_IDS.askUnavailable, json).ok).toBe(true);
    expect(core.board(ASK_ID)).toBeUndefined();
    expect(links).toEqual([]);
    expect(opened).toEqual([]);
  });

  test.each([
    ["container", "/.dockerenv exists", "container"],
    ["ci", "CI is set and BROWSER is not", "CI runner"],
    ["no-browser", "no opener on PATH", "browser"],
  ] as const)("the reason %s is worded for the agent", async (reason, detail, words) => {
    const core = fakeCore({
      ask: async () => ({ kind: "unavailable", askId: ASK_ID, reason, detail }),
    });
    const json = jsonOf((await call(core, plainAsk())).result) as {
      reason: string;
      message: string;
    };
    expect(json.reason).toBe(reason);
    expect(json.message).toContain(words);
    expect(json.message).toContain(detail);
  });
});

describe("refusals of push delivery", () => {
  test("an owned ask's resend from a call with no agent record may be retried, naming the ask", async () => {
    const core = fakeCore({ ask: async () => ({ kind: "no-record", askId: ASK_ID }) });
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`"${ASK_ID}"`);
    expect(textOf(result)).toContain("no agent record");
    expect(textOf(result)).toContain("again");
  });

  test("a Claude Code below the minimum is refused, naming both versions", async () => {
    const core = fakeCore({
      ask: async () => ({
        kind: "unsupported-version",
        askId: ASK_ID,
        version: "2.1.308",
        minimum: "2.1.311",
      }),
    });
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("2.1.311");
    expect(textOf(result)).toContain("2.1.308");
    expect(textOf(result)).toContain("nothing was created");
  });
});

describe("an ask's page files", () => {
  const PLAN = ".askstage/pages/plan.html";
  const RISKS = ".askstage/pages/risks.html";
  const paged = {
    askId: ASK_ID,
    questions: [
      { id: "plan", title: "Which plan?" },
      { id: "risks", title: "Which risks?" },
      plainQuestion("database"),
    ],
    pages: [
      { file: PLAN, questions: ["plan"] },
      { file: RISKS, questions: ["risks"] },
    ],
  };

  const watched = (pages: ReturnType<typeof memoryPages>) => {
    const links: string[] = [];
    const core = realCore(
      quietPorts({
        pages,
        address: {
          link: async (askId) => {
            links.push(askId);
            return LINK;
          },
        },
      }),
    );
    return { core, links };
  };

  test("are read when the ask is created, each page at revision 1", async () => {
    const pages = memoryPages({ [PLAN]: pageText("Plan"), [RISKS]: pageText("Risks") });
    const { core } = watched(pages);
    const { result } = await call(core, paged);
    expect(result.isError).toBeFalsy();
    expect(pages.reads).toEqual([PLAN, RISKS]);
    const view = core.board(ASK_ID);
    expect(view?.state !== "discarded" && view?.document.pages).toEqual([
      { file: PLAN, rev: 1, questions: ["plan"] },
      { file: RISKS, rev: 1, questions: ["risks"] },
    ]);
    expect(core.page(ASK_ID, RISKS)).toEqual({
      file: RISKS,
      rev: 1,
      bytes: new TextEncoder().encode(pageText("Risks")),
    });
  });

  test.each([
    ["missing", undefined, "does not exist"],
    ["too large", "too-large", `larger than ${PAGE_LIMITS.pageBytes} bytes`],
  ] as const)(
    "a %s page file refuses the ask at its file, creating nothing",
    async (_, held, why) => {
      const pages = memoryPages({ [PLAN]: pageText("Plan") });
      if (held !== undefined) pages.files.set(RISKS, held);
      const { core, links } = watched(pages);
      const outcome = await core.ask(paged);
      expect(outcome.kind).toBe("invalid");
      const problems = outcome.kind === "invalid" ? outcome.problems : [];
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatchObject({ path: "/pages/1/file", field: "pages[1].file" });
      expect(problems[0]?.message).toContain(why);
      const { result } = await call(core, paged);
      expect(result.isError).toBe(true);
      expect(textOf(result)).toStartWith("The ask was not created");
      expect(textOf(result)).toContain("pages[1].file");
      expect(textOf(result)).toContain(`"${RISKS}"`);
      expect(core.board(ASK_ID)).toBeUndefined();
      expect(core.overview()).toEqual([]);
      expect(links).toEqual([]);
      // Nothing holds the ID: once the file is readable, the same ask is created.
      pages.files.set(RISKS, pageText("Risks"));
      expect(await core.ask(paged)).toMatchObject({ kind: "created" });
      expect(links).toEqual([ASK_ID]);
    },
  );
});

describe("the largest ask the contract admits", () => {
  // A question of exactly the size bound: its JSON holds QUESTION_MAX_CHARS characters.
  const fullQuestion = (n: number) => {
    const id = `i${String(n).padStart(3, "0")}`;
    const description = "d".repeat(PAGE_LIMITS.plainTextChars);
    const options = ["a", "b"].map((option) => ({ id: option, label: option, description }));
    const base = JSON.stringify({ id, title: "t", plain: { text: "", options } }).length;
    return { id, title: "t", plain: { text: "a".repeat(QUESTION_MAX_CHARS - base), options } };
  };

  test("is created, and its result stays far under the result limit", async () => {
    const questions = Array.from({ length: QUESTIONS_MAX }, (_, n) => fullQuestion(n));
    expect(JSON.stringify(questions[0]).length).toBe(QUESTION_MAX_CHARS);
    const askId = "a".repeat(64);
    const core = realCore();
    const { result } = await call(core, { askId, title: "t".repeat(200), questions });
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS / 10);
    const json = jsonOf(result);
    expect(validateAgainst(SCHEMA_IDS.askResult, json).ok).toBe(true);
    expect(core.board(askId)).toMatchObject({ state: "waiting" });
  });

  test("an ask over the question count bound is refused naming the bound", async () => {
    const questions = Array.from({ length: QUESTIONS_MAX + 1 }, (_, n) =>
      plainQuestion(`i${n}`, "?"),
    );
    const { result } = await call(realCore(), { askId: ASK_ID, questions });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`a list of 1 to ${QUESTIONS_MAX} questions`);
    expect(textOf(result).length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
  });
});
