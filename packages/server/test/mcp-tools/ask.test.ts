import { describe, expect, test } from "bun:test";
import {
  ERROR_TEXT_MAX_CHARS,
  ITEM_MAX_CHARS,
  ITEMS_MAX,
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
  plainAsk,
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

const problem = (n: number, itemId = "database"): RequestProblem => ({
  path: `/items/${n}/id`,
  itemId,
  field: "id",
  expected: "an ID of 1 to 64 characters from A-Z, a-z, 0-9, _ and -",
  message: `item "${itemId}", items[${n}].id must be an ID of 1 to 64 characters`,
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
  test("name the item ID and the expected shape, under 4,000 characters", async () => {
    const core = fakeCore({ ask: async () => ({ kind: "invalid", problems: [problem(1)] }) });
    const { result } = await call(core, plainAsk());
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toStartWith("The ask was not created");
    expect(text).toContain('item "database", items[1].id');
    expect(text).toContain("must be an ID of 1 to 64 characters");
  });

  test("with many problems, the first come first and a count stands for the rest", async () => {
    const many = Array.from({ length: 200 }, (_, n) => problem(n));
    const core = fakeCore({ ask: async () => ({ kind: "invalid", problems: many }) });
    const text = textOf((await call(core, plainAsk())).result);
    expect(text.length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
    const lines = text.split("\n");
    expect(lines[1]).toContain("items[0].id");
    expect(lines[2]).toContain("items[1].id");
    const shown = lines.filter((line) => line.startsWith("- item")).length;
    expect(lines.at(-1)).toStartWith(`- and ${200 - shown} more problems`);
  });

  test("one very long problem does not crowd out the others", async () => {
    const long = { ...problem(0), message: `item "database", ${"x".repeat(10_000)}` };
    const core = fakeCore({ ask: async () => ({ kind: "invalid", problems: [long, problem(1)] }) });
    const text = textOf((await call(core, plainAsk())).result);
    expect(text.length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
    expect(text).toContain("items[1].id");
  });

  test("a request the real core refuses names the item and why, and creates nothing", async () => {
    const core = realCore();
    const twice = {
      askId: ASK_ID,
      items: [
        { id: "q1", text: "First" },
        { id: "q1", text: "Second" },
      ],
    };
    const { result } = await call(core, twice);
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toStartWith("The ask was not created");
    expect(text).toContain('the ID "q1" is used twice');
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("an item without an ID, and an ask without items, are refused naming the field", async () => {
    const core = realCore();
    const noId = textOf((await call(core, { askId: ASK_ID, items: [{ text: "No ID" }] })).result);
    expect(noId).toContain("items[0].id is required");
    const noItems = textOf((await call(core, { askId: ASK_ID, items: [] })).result);
    expect(noItems).toContain(`items must be a list of 1 to ${ITEMS_MAX} items`);
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("an item over the size bound is refused naming it", async () => {
    const huge = { askId: ASK_ID, items: [{ id: "big", text: "x".repeat(ITEM_MAX_CHARS) }] };
    const { result } = await call(realCore(), huge);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('item "big"');
    expect(textOf(result)).toContain(`more than the ${ITEM_MAX_CHARS} allowed`);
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
    const other = { askId: ASK_ID, items: [{ id: "database", text: "Another question" }] };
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

  test("a failure inside Askstage is an error that creates nothing, and stderr names no content", async () => {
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
    expect(text).toContain("rebuild or reinstall Askstage");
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

describe("the largest ask the contract admits", () => {
  // An item of exactly the size bound: its JSON holds ITEM_MAX_CHARS characters.
  const fullItem = (n: number) => {
    const id = `i${String(n).padStart(3, "0")}`;
    const base = JSON.stringify({ id, text: "" }).length;
    return { id, text: "a".repeat(ITEM_MAX_CHARS - base) };
  };

  test("is created, and its result stays far under the result limit", async () => {
    const items = Array.from({ length: ITEMS_MAX }, (_, n) => fullItem(n));
    expect(JSON.stringify(items[0]).length).toBe(ITEM_MAX_CHARS);
    const askId = "a".repeat(64);
    const core = realCore();
    const { result } = await call(core, { askId, title: "t".repeat(256), items });
    expect(result.isError).toBeFalsy();
    expect(textOf(result).length).toBeLessThan(RESULT_MAX_CHARS / 10);
    const json = jsonOf(result);
    expect(validateAgainst(SCHEMA_IDS.askResult, json).ok).toBe(true);
    expect(core.board(askId)).toMatchObject({ state: "waiting" });
  });

  test("an ask over the item count bound is refused naming the bound", async () => {
    const items = Array.from({ length: ITEMS_MAX + 1 }, (_, n) => ({ id: `i${n}`, text: "?" }));
    const { result } = await call(realCore(), { askId: ASK_ID, items });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`a list of 1 to ${ITEMS_MAX} items`);
    expect(textOf(result).length).toBeLessThan(ERROR_TEXT_MAX_CHARS);
  });
});
