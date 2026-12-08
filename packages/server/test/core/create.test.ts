import { describe, expect, test } from "bun:test";
import { PAGE_LIMITS } from "@askstage/contract";
import { validateAgainst } from "@askstage/contract/validate";
import { EPOCH_LENGTH, UNKNOWN_USER } from "../../src/core/index.ts";
import {
  ASK_ID,
  act,
  answer,
  askOf,
  coreWith,
  created,
  createdPaged,
  DELIVERY,
  LINK,
  openView,
  PROBE,
  pagedAskOf,
  QUESTIONS,
} from "./fakes.ts";

describe("creating an ask", () => {
  test("is created waiting, with its first cursor and its board's link", async () => {
    const { core, calls } = coreWith({ git: "Ada Lovelace" });
    const outcome = await core.ask(askOf());
    expect(outcome).toEqual({
      kind: "created",
      ask: { askId: ASK_ID, state: "waiting", cursor: `${core.epoch}.0`, board: LINK(ASK_ID) },
    });
    expect(calls).toContain("check");
    expect(calls).toContain(`link ${ASK_ID}`);
  });

  test("the board shows the questions as sent, each at wording 1; title and agent name default", async () => {
    const { core, askId } = await created();
    const view = openView(core.board(askId));
    expect(view.document).toEqual({
      askId,
      title: askId,
      agentName: "Agent",
      questions: QUESTIONS.map(({ links: _, ...question }) => ({ ...question, wording: 1 })),
      pages: [],
    });
    expect(view.status.questions).toEqual([
      { id: "database", status: "open" },
      { id: "region", status: "open" },
    ]);
  });

  test("its pages are read once, when it is created, each at revision 1", async () => {
    const { core, askId, pageFiles } = await createdPaged();
    expect(pageFiles.reads).toEqual([DELIVERY, PROBE]);
    expect(openView(core.board(askId)).document.pages).toEqual([
      { file: DELIVERY, rev: 1, questions: ["guarantee", "retries"] },
      { file: PROBE, rev: 1, questions: ["rollout"] },
    ]);
    core.board(askId);
    core.page(askId, DELIVERY);
    expect(pageFiles.reads).toHaveLength(2);
  });

  test("a title the agent gives is kept", async () => {
    const { core, askId } = await created({ title: "Storage choices" });
    expect(openView(core.board(askId)).document.title).toBe("Storage choices");
  });

  test("an invalid request is refused with its problems and nothing is created", async () => {
    const { core, calls } = coreWith();
    const outcome = await core.ask({ askId: ASK_ID, questions: [] });
    expect(outcome.kind).toBe("invalid");
    expect(calls).not.toContain(`link ${ASK_ID}`);
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("questions with duplicate IDs, and an `items` field, are refused", async () => {
    const { core } = coreWith();
    const first = QUESTIONS[0];
    expect((await core.ask(askOf({ questions: [first, first] }))).kind).toBe("invalid");
    expect((await core.ask({ askId: ASK_ID, items: [{ id: "a" }] })).kind).toBe("invalid");
  });

  test(`more than ${PAGE_LIMITS.questions} questions, or ${PAGE_LIMITS.pages} pages, are refused`, async () => {
    const { core } = coreWith();
    const questions = Array.from({ length: PAGE_LIMITS.questions + 1 }, (_, i) => ({
      id: `q${i}`,
      title: `Q${i}`,
      plain: { text: "?" },
    }));
    expect((await core.ask(askOf({ questions: questions as never }))).kind).toBe("invalid");
    const ids = Array.from({ length: PAGE_LIMITS.pages + 1 }, (_, i) => `p${i}`);
    const pages = ids.map((id) => ({ file: `.askstage/pages/${id}.html`, questions: [id] }));
    const paged = askOf({ questions: ids.map((id) => ({ id, title: id })) as never, pages });
    expect((await core.ask(paged)).kind).toBe("invalid");
  });

  test("a question with neither a plain form nor a page is refused", async () => {
    const { core } = coreWith();
    const outcome = await core.ask(pagedAskOf({ pages: [] }));
    expect(outcome.kind).toBe("invalid");
  });

  test("where no board can be shown, the ask is unavailable and nothing is created", async () => {
    const showing = { showable: false, reason: "remote-host", detail: "SSH_CONNECTION is set" };
    const { core, calls } = coreWith({ showing: showing as never });
    const outcome = await core.ask(askOf());
    expect(outcome).toEqual({
      kind: "unavailable",
      askId: ASK_ID,
      reason: "remote-host",
      detail: "SSH_CONNECTION is set",
    });
    expect(calls).not.toContain(`link ${ASK_ID}`);
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("a link that cannot be made rejects, and nothing is created", async () => {
    const { core } = coreWith({ linkFails: true });
    await expect(core.ask(askOf())).rejects.toThrow("no free port");
    expect(core.board(ASK_ID)).toBeUndefined();
  });

  test("an identical resend returns the same ask; a different request under the ID is refused", async () => {
    const { core, summary } = await created();
    expect(await core.ask(askOf())).toEqual({ kind: "resent", ask: summary });
    expect(await core.ask(askOf({ title: "Other" }))).toEqual({ kind: "in-use", askId: ASK_ID });
  });

  test("two concurrent requests for one ID create one ask", async () => {
    const { core, calls } = coreWith();
    const [first, second] = await Promise.all([core.ask(askOf()), core.ask(askOf())]);
    expect(first.kind).toBe("created");
    expect(second.kind).toBe("resent");
    expect(calls.filter((call) => call === `link ${ASK_ID}`)).toHaveLength(1);
  });

  test("the epoch is eight random characters, and it and the cursor validate against the contract", async () => {
    const { core } = coreWith({ bytes: [0xde, 0xad, 0xbe, 0xef] });
    expect(core.epoch).toHaveLength(EPOCH_LENGTH);
    expect(validateAgainst("urn:askstage:output:epoch", core.epoch).ok).toBe(true);
    const outcome = await core.ask(askOf());
    if (outcome.kind !== "created") throw new Error("not created");
    expect(validateAgainst("urn:askstage:output:cursor", outcome.ask.cursor).ok).toBe(true);
  });
});

describe("who answers", () => {
  test("the expected user the ask names", async () => {
    const { core, askId } = await created({ expectedUser: "Grace Hopper" });
    expect(answer(core, askId, "database").who).toBe("Grace Hopper");
  });

  test("else the git user name, else the login name, else an unknown user", async () => {
    const whoOf = async (options: { git?: string; login?: string }) => {
      const { core } = coreWith(options);
      await core.ask(askOf());
      return act(core, ASK_ID, { kind: "postpone", questionId: "region" }).who;
    };
    expect(await whoOf({ git: "Ada", login: "ada" })).toBe("Ada");
    expect(await whoOf({ login: "ada" })).toBe("ada");
    expect(await whoOf({})).toBe(UNKNOWN_USER);
  });

  test("a lookup that throws is reported and counts as no name", async () => {
    const { core, ports, reported } = coreWith({ login: "ada" });
    ports.identity.gitUserName = async () => {
      throw new Error("git is missing");
    };
    await core.ask(askOf());
    expect(act(core, ASK_ID, { kind: "postpone", questionId: "region" }).who).toBe("ada");
    expect(reported).toHaveLength(1);
  });
});
