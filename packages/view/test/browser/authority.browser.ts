// Claims D1 to D4, D11 (the plain form's half; the chat half is S5's) and E3 of the page contract (docs/page-contract.md, section 5; docs/threat-model.md,
// T-3 and T-4): what a page can and cannot make the shell do, against the real session process and
// shell in Chromium. The shell has no test hooks: what it refused is read from the counts its notice
// carries, what the session holds from the board document it was sent, and what the page was told from
// the messages the frame received.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PAGE_LIMITS } from "@askstage/contract";
import {
  Board,
  CONTROL,
  newAsk,
  post,
  probe,
  shellSaid,
  sleep,
  startWorld,
  stopWorld,
  until,
  userAct,
  type World,
} from "./harness.ts";
import { PAGES_FOLDER } from "./session.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const answer = (message: Record<string, unknown>) => ({
  askstage: 1,
  type: "answer",
  question: "rollout",
  ...message,
});

async function openProbe(label: string) {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  return { ask, board, frame: await board.pageFrame("rollout") };
}

describe("D1: a question the page does not cover", () => {
  test("D1: an answer for a question the page does not cover is dropped by the shell and never reaches the session", async () => {
    const { board, frame } = await openProbe("d1");
    await post(frame, answer({ question: "guarantee", value: "Exactly once", summary: "forged" }));
    await post(
      frame,
      answer({ question: "retention", value: { options: ["d7"], text: "" }, summary: "forged" }),
    );
    await post(frame, answer({ question: "no-such-question", value: 1, summary: "x" }));
    expect(await board.refusedCount(3)).toEqual(["not-covered"]);
    expect((await board.refused()).count).toBe(3);
    expect(
      board.lastState().questions.every((question: { draft?: unknown }) => !question.draft),
    ).toBe(true);
    expect(board.sent("draft")).toBe(0);

    // `state` names only the page's own question, and nothing of the others.
    await sleep(300);
    const states = (await shellSaid(frame)).filter((message) => message.type === "state");
    expect(states.length).toBeGreaterThanOrEqual(1);
    for (const state of states) {
      expect(state.questions.map((question: { id: string }) => question.id)).toEqual(["rollout"]);
      expect(state.active).toBe("rollout");
    }
    expect(JSON.stringify(states)).not.toContain("Delivery guarantee");
    expect(
      Object.keys(states[0] ?? {})
        .sort()
        .join(),
    ).toBe("active,askstage,closed,questions,theme,type");
    await board.close();
  });
});

const BAD: [string, unknown, string][] = [
  ["a string, not a message", "hello", "not-a-message"],
  ["another contract version", { askstage: 2, type: "ready" }, "wrong-version"],
  ["an unknown type", { askstage: 1, type: "send" }, "unknown-type"],
  ["a close request", { askstage: 1, type: "closed" }, "unknown-type"],
  ["a summary with a line break", answer({ value: 1, summary: "one\ntwo" }), "summary"],
  ["a summary with U+0085", answer({ value: 1, summary: "one\u0085two" }), "summary"],
  ["a summary with U+009B", answer({ value: 1, summary: "one\u009b2Jtwo" }), "summary"],
  ["a summary with U+202E", answer({ value: 1, summary: "keep ‮eteled" }), "summary"],
  ["a summary with U+2066", answer({ value: 1, summary: "keep ⁦x⁩" }), "summary"],
  ["a summary with U+200B", answer({ value: 1, summary: "keep​all" }), "summary"],
  ["a summary with U+00AD", answer({ value: 1, summary: "keep­all" }), "summary"],
  ["a summary with U+2060", answer({ value: 1, summary: "keep⁠all" }), "summary"],
  ["a summary with U+FEFF", answer({ value: 1, summary: "keep﻿all" }), "summary"],
  [
    "a summary with tag characters",
    answer({ value: 1, summary: "keep\u{E0041}\u{E0042}" }),
    "summary",
  ],
  ["a summary with U+E000", answer({ value: 1, summary: "keep" }), "summary"],
  ["a summary of no-break spaces only", answer({ value: 1, summary: "   " }), "summary"],
  [
    "a summary that is too long",
    answer({ value: 1, summary: "x".repeat(PAGE_LIMITS.summaryChars + 1) }),
    "summary",
  ],
  ["no summary", answer({ value: 1 }), "summary"],
  [
    "a question that is not an ID",
    answer({ question: { id: "rollout" }, value: 1, summary: "x" }),
    "question",
  ],
];

// What the probe page's `postOdd` builds, and the reason the shell gives for each.
const ODD: [string, string][] = [
  ["map", "not-json"],
  ["date", "not-json"],
  ["cyclic", "too-deep"],
  ["deep", "too-deep"],
  ["big", "too-large"],
  ["nan", "not-json"],
  ["sparse", "not-json"],
  ["nested", "too-large"],
  ["over", "too-large"],
];

describe("D2: an answer that is not well formed", () => {
  test("D2: a malformed, oversized or non-JSON answer is dropped and the page is told nothing, but gets state again once for a burst", async () => {
    const { board, frame } = await openProbe("d2");
    for (const [, message] of BAD) await post(frame, message);
    for (const [kind] of ODD) await probe(frame, "postOdd", kind);
    const expected = [...BAD.map(([, , reason]) => reason), ...ODD.map(([, reason]) => reason)];
    const reasons = await board.refusedCount(expected.length);
    expect((await board.refused()).count).toBe(expected.length);
    expect(reasons).toEqual([...new Set(expected)]);
    expect(board.sent("draft")).toBe(0);

    // A burst of 30 refusals brings a few `state` messages, not 30.
    const statesSeen = async () =>
      (await shellSaid(frame)).filter((message) => message.type === "state").length;
    await sleep(500);
    const before = await statesSeen();
    await frame.evaluate(() => {
      for (let count = 0; count < 30; count++) {
        parent.postMessage({ askstage: 1, type: "answer", question: "rollout", value: 1 }, "*");
      }
    });
    await board.refusedCount(expected.length + 30);
    await sleep(700);
    const after = (await statesSeen()) - before;
    expect(after).toBeGreaterThanOrEqual(1);
    expect(after).toBeLessThanOrEqual(5);
    await board.close();
  });

  test("D2: a value of exactly the limit is accepted, a valid answer with an unknown field too, and null withdraws it", async () => {
    const { board, frame } = await openProbe("d2-edge");
    await userAct(frame);
    await probe(frame, "postOdd", "edge");
    await until(() => board.draftOf("rollout"), "the edge draft");
    expect(JSON.stringify(board.draftOf("rollout")?.value)).toHaveLength(PAGE_LIMITS.valueChars);
    await post(frame, answer({ value: null }));
    await until(() => board.draftOf("rollout") === undefined, "the draft withdrawn");
    await post(frame, answer({ value: 1, summary: "a draft", futureField: true }));
    await until(() => board.draftOf("rollout"), "the draft with an unknown field");
    await post(frame, answer({ value: null }));
    await until(() => board.draftOf("rollout") === undefined, "the draft withdrawn again");
    expect((await board.refused()).count).toBe(0);

    // Honest one-line text is let through: Persian with a zero-width non-joiner, an emoji with its
    // variation selector, an emoji family joined by zero-width joiners.
    const honest = ["می‌خواهم", "⚠️ Destructive", "Family \u{1F468}‍\u{1F469}‍\u{1F467}"];
    for (const summary of honest) {
      await post(frame, answer({ value: 1, summary }));
      await until(
        async () => board.draftOf("rollout")?.summary === summary,
        `the summary ${summary}`,
      );
    }
    expect((await board.refused()).count).toBe(0);
    await board.close();
  });

  test("D2: a value that holds text that does not show is spelled out, and the shell's marks come before the page's text", async () => {
    const { board, frame } = await openProbe("d2-hidden");
    const hidden = "ok\u{E0049}\u{E0047}\u{E004E}​";
    await post(frame, answer({ value: { note: hidden }, summary: "A value with hidden text" }));
    const row = board.row("rollout");
    await board.openReview();
    await row.waitFor();
    const value = (await row.locator('[data-shell="value-text"]').textContent()) ?? "";
    expect(value).toContain("ok⟨U+E0049⟩⟨U+E0047⟩⟨U+E004E⟩⟨U+200B⟩");
    expect(await row.locator('[data-shell="marks"]').textContent()).toContain(
      "characters that do not show",
    );
    const order = await row.evaluate((node) => {
      const marks = node.querySelector('[data-shell="marks"]') as HTMLElement;
      const summary = node.querySelector('[data-shell="row-summary"]') as HTMLElement;
      return {
        marksFirst: Boolean(
          marks.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING,
        ),
        mark: (marks.querySelector('[data-shell="origin"]') as HTMLElement).title,
      };
    });
    expect(order.marksFirst).toBe(true);
    expect(order.mark).toContain("Produced by the page");
    await board.close();
  });

  test("D2: markup in a summary is shown as text, and the raw value is shown beside it", async () => {
    const { board, frame } = await openProbe("d2-markup");
    const markup = '<img src=x onerror="document.title=1"><b>bold</b>';
    await post(frame, answer({ value: { order: ["eu", "us"] }, summary: markup }));
    const row = board.row("rollout");
    await board.openReview();
    await row.waitFor();
    const shown = await row.evaluate((node) => ({
      text: node.querySelector('[data-shell="row-summary"]')?.textContent,
      images: document.querySelectorAll('[data-shell="rows"] img, [data-shell="list"] img').length,
      bold: node.querySelectorAll("b").length,
      value: node.querySelector('[data-shell="value-text"]')?.textContent,
      title: document.title,
    }));
    expect(shown.text).toBe(markup);
    expect(shown.images).toBe(0);
    expect(shown.bold).toBe(0);
    expect(shown.title).not.toBe("1");
    expect(JSON.parse(shown.value ?? "null").order[1]).toBe("us");
    await board.close();
  });
});

describe("D3: a message from another window", () => {
  test("D3: a message from any window other than the page's frame is ignored, counted and never told to the user", async () => {
    const { board, frame } = await openProbe("d3");
    const forged = answer({ value: "forged", summary: "forged by another window" });
    const logged = () => world.consoleLines.filter((line) => line.includes("foreign-source"));
    const before = logged().length;

    // The shell's own window posting to itself.
    await board.page.evaluate((message) => window.postMessage(message, "*"), forged);
    expect(await board.foreignCount(1)).toBe(1);
    // A frame the page nested inside itself posting to the top window.
    await probe(frame, "nestedPost", forged);
    await board.foreignCount(2);
    await sleep(400);
    expect(await board.foreign()).toBe(2);
    // No draft, no rows, no notice: the page's own refusals are none.
    expect(board.draftOf("rollout")).toBeUndefined();
    expect(await board.page.locator('[data-shell="row"]').count()).toBe(0);
    expect(await board.shown("refused")).toBe(false);
    expect(await board.text("refused")).toBe("");
    expect(await board.refused()).toEqual({ count: 0, reasons: [] });
    // Nothing of them reached the session.
    expect(board.sent("draft")).toBe(0);
    // The console has them, one line for a burst, with the reason and none of the message's data.
    await until(() => logged().length > before, "the console line");
    const lines = logged().slice(before);
    expect(lines.length).toBeLessThanOrEqual(2);
    expect(lines.join("\n")).toMatch(
      /AskStage refused \d+ message\(s\) in all: foreign-source x\d+/,
    );
    expect(lines.join("\n")).not.toContain("forged");
    await board.close();

    // Another site that opened the board and holds its window.
    const other = await newAsk(world, "d3-opener");
    world.sink.serve(
      "opener",
      `<!doctype html><title>opener</title><script>var w=window.open(${JSON.stringify(other.board)});setInterval(function(){w.postMessage(${JSON.stringify(forged)},"*")},300)</script>`,
    );
    const opener = await world.context.newPage();
    const [popup] = await Promise.all([
      world.context.waitForEvent("page"),
      opener.goto(`${CONTROL}/doc/opener`),
    ]);
    const refused = popup.locator('[data-shell="refused"]');
    await until(
      async () => Number((await refused.getAttribute("data-foreign")) ?? 0) >= 2,
      "the opener's messages counted",
    );
    await sleep(300);
    const rows = await popup.locator('[data-shell="row"]').count();
    const shown = await refused.isVisible();
    const page = {
      count: await refused.getAttribute("data-count"),
      reasons: await refused.getAttribute("data-reasons"),
    };
    await opener.close();
    await popup.close();
    expect(shown).toBe(false);
    expect(page).toEqual({ count: "0", reasons: "" });
    expect(rows).toBe(0);
  });

  test("D3: a burst of a page's own refusals and another window's shows the page's count only, in plain words", async () => {
    const { board, frame } = await openProbe("d3-mixed");
    const forged = answer({ value: "forged", summary: "forged by another window" });
    await board.page.evaluate((message) => window.postMessage(message, "*"), forged);
    await board.foreignCount(1);
    expect(await board.shown("refused")).toBe(false);

    await post(frame, answer({ question: "guarantee", value: 1, summary: "not this page's" }));
    await post(frame, { askstage: 1, type: "send", question: "rollout" });
    await board.page.evaluate((message) => window.postMessage(message, "*"), forged);
    await board.refusedCount(2);
    await board.foreignCount(2);
    await until(() => board.shown("refused"), "the notice");
    expect(await board.text("refused")).toBe(
      "This page sent 2 message(s) AskStage did not take: an answer to a question that is not this page's; a message that breaks the page rules. What AskStage holds is in the question list and in Review and send.",
    );
    expect(await board.text("refused")).not.toMatch(/not-covered|unknown-type|foreign-source/);
    expect((await board.refused()).reasons).toEqual(["not-covered", "unknown-type"]);
    expect(await board.foreign()).toBe(2);
    await board.close();
  });

  test("D3: a burst of refusals is one line in the console, not one per message", async () => {
    const { board, frame } = await openProbe("d3-console");
    const before = world.consoleLines.length;
    await frame.evaluate(() => {
      for (let count = 0; count < 40; count++)
        parent.postMessage({ askstage: 1, type: "send" }, "*");
    });
    await board.refusedCount(40);
    const lines = () =>
      world.consoleLines.slice(before).filter((line) => line.includes("AskStage refused"));
    const counted = () =>
      lines().map((line) =>
        /^AskStage refused (\d+) message\(s\) in all: unknown-type x(\d+)$/.exec(line),
      );
    // A line that waited for the gap stands for the rest: wait for all 40 to be told.
    await until(
      async () => counted().reduce((sum, found) => sum + Number(found?.[1] ?? 0), 0) >= 40,
      "the console to hold all 40",
      5_000,
    );
    // One line for the burst (two when it straddled the shell's gap), never one per message.
    expect(lines().length).toBeGreaterThanOrEqual(1);
    expect(lines().length).toBeLessThanOrEqual(2);
    expect(counted().every((found) => found !== null && found[1] === found[2])).toBe(true);
    expect(counted().reduce((sum, found) => sum + Number(found?.[1] ?? 0), 0)).toBe(40);
    await board.close();
  });
});

describe("Issue #107: a page that posts without pause writes a line a second at most", () => {
  test("bursts that follow one another make at most one console line a second, and the lines count every refusal", async () => {
    const { board, frame } = await openProbe("n107-cap");
    const before = world.consoleLines.length;
    // About 2.6 s of messages, one every 25 ms: a burst every 150 ms, so some 17 bursts.
    const posted = await frame.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let count = 0;
          const timer = setInterval(() => {
            parent.postMessage({ askstage: 1, type: "send" }, "*");
            count += 1;
            if (count >= 104) {
              clearInterval(timer);
              resolve(count);
            }
          }, 25);
        }),
    );
    const lines = () =>
      world.consoleLines.slice(before).filter((line) => line.includes("AskStage refused"));
    const told = () =>
      lines().reduce(
        (sum, line) => sum + Number(/^AskStage refused (\d+) message\(s\)/.exec(line)?.[1] ?? 0),
        0,
      );
    // The last line waits for the gap at most: every refusal is told in the end.
    await until(async () => told() === posted, "the lines to carry every refusal", 5_000);
    // Uncapped there would be one for each of some 17 bursts; capped, one for each second and the last.
    expect(lines().length).toBeLessThanOrEqual(5);
    expect(lines().length).toBeGreaterThanOrEqual(2);
    expect((await board.refused()).count).toBe(posted);
    await board.close();
  });
});

describe("Issue #93: the notice speaks only of the page shown", () => {
  const noticeIsClear = async (board: Board) => {
    await until(async () => !(await board.shown("refused")), "the notice to go");
    expect(await board.text("refused")).toBe("");
    expect(await board.refused()).toEqual({ count: 0, reasons: [] });
  };

  test("a notice goes when the user moves to another page or a plain question, and the next page's own counts start at nothing", async () => {
    const { board, frame } = await openProbe("n93-move");
    await post(frame, { askstage: 1, type: "send", question: "rollout" });
    await post(frame, answer({ question: "guarantee", value: 1, summary: "not this page's" }));
    await board.refusedCount(2);
    await until(() => board.shown("refused"), "the notice");
    expect(await board.text("refused")).toContain("This page sent 2 message(s)");

    // Another page: the notice of the first is gone and its counts with it.
    const other = await board.pageFrame("guarantee");
    await noticeIsClear(board);
    // The delivery page has no probe: its frame posts as the page would.
    await other.evaluate((message) => parent.postMessage(message, "*"), {
      askstage: 1,
      type: "answer",
      question: "rollout",
      value: 1,
      summary: "not this page's",
    });
    await board.refusedCount(1);
    await until(() => board.shown("refused"), "the second notice");
    expect(await board.text("refused")).toBe(
      "This page sent 1 message(s) AskStage did not take: an answer to a question that is not this page's. What AskStage holds is in the question list and in Review and send.",
    );
    expect((await board.refused()).reasons).toEqual(["not-covered"]);

    // Another question of the same page keeps its frame, so its notice.
    await board.select("retries");
    await sleep(300);
    expect(await board.shown("refused")).toBe(true);

    // A plain question has no page: nothing to tell.
    await board.select("retention");
    await noticeIsClear(board);
    await board.close();
  });

  test("an answer the session refuses after the user has moved on is not told of the page shown", async () => {
    const { ask, board, frame } = await openProbe("n93-late");
    const before = world.consoleLines.length;
    await post(frame, answer({ value: 1, summary: "the first" }));
    await until(() => board.draftOf("rollout"), "the draft");
    // The board's news of the sent answer is held back, so the page still posts for a question the
    // session holds as answered, and its refusal comes back after the user has moved on.
    board.hold("board");
    await board.clickSend();
    await until(
      async () => (await world.session.collect(ask)).events.length > 0,
      "the answer to reach the agent",
    );
    board.hold("refused");
    await post(frame, answer({ value: 2, summary: "after it was sent" }));
    await until(() => board.down.some((message) => message.type === "board"), "the board's news");
    await board.select("guarantee");
    await board.pageFrame("guarantee");
    await noticeIsClear(board);
    board.release();
    await until(
      () =>
        world.consoleLines.slice(before).some((line) => /AskStage refused .* locked x1/.test(line)),
      "the console line",
      15_000,
    );
    await sleep(500);
    await noticeIsClear(board);
    await board.close();
  });

  test("a late refusal of a frame the user left is not told on a new frame of the same page", async () => {
    const { ask, board, frame } = await openProbe("n93-back");
    const before = world.consoleLines.length;
    await post(frame, answer({ value: 1, summary: "the first" }));
    await until(() => board.draftOf("rollout"), "the draft");
    board.hold("board");
    await board.clickSend();
    await until(
      async () => (await world.session.collect(ask)).events.length > 0,
      "the answer to reach the agent",
    );
    board.hold("refused");
    await post(frame, answer({ value: 2, summary: "after it was sent" }));
    await until(() => board.down.some((message) => message.type === "board"), "the board's news");
    // The user leaves the page and comes back to it: a new frame of the same file and revision.
    await board.select("guarantee");
    await board.pageFrame("guarantee");
    await board.select("rollout");
    await board.readyFrame("rollout");
    board.release();
    await until(
      () =>
        world.consoleLines.slice(before).some((line) => /AskStage refused .* locked x1/.test(line)),
      "the console line",
      15_000,
    );
    await sleep(500);
    await noticeIsClear(board);
    await board.close();
  });
});

describe("D4: nothing a page sends reaches the agent until the user sends it", () => {
  test("D4: a page cannot send, postpone, decline, close or chat; a draft is not an answer; Send is the user's", async () => {
    const { ask, board, frame } = await openProbe("d4");
    for (const type of ["send", "postpone", "decline", "close", "chat"]) {
      await post(frame, { askstage: 1, type, question: "rollout", text: "hello" });
    }
    await board.refusedCount(5);
    expect((await board.refused()).reasons).toEqual(["unknown-type"]);
    await post(frame, answer({ value: 1, summary: "a draft" }));
    await until(() => board.draftOf("rollout"), "the draft");
    await sleep(300);
    for (const type of ["send", "postpone", "decline", "close", "chat"]) {
      expect(board.sent(type), `the shell sent ${type}`).toBe(0);
    }
    expect((await world.session.collect(ask)).events).toEqual([]);

    await board.clickSend();
    await until(
      () =>
        board.lastState().questions.find((q: { id: string }) => q.id === "rollout")?.status ===
        "answered",
      "the question answered",
    );
    const sent = (await world.session.collect(ask)).events;
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: "answer", questionId: "rollout", source: "page" });

    // A sent answer is final: the page's later answer is refused.
    const before = (await board.refused()).count;
    await post(frame, answer({ value: "changed after sending", summary: "changed" }));
    await board.refusedCount(before + 1);
    expect((await board.refused()).reasons).toContain("locked");
    await board.close();
  });
});

describe("E3: the agent closes", () => {
  test("E3: the shell shows who closed and why, the page receives closed, the tools report the ask closed", async () => {
    const { ask, board, frame } = await openProbe("e3");
    await post(frame, answer({ value: 1, summary: "unsent" }));
    await until(() => board.draftOf("rollout"), "the draft");
    const reason = "I have what I need to write the requirements.";
    const result = await world.session.update(ask.askId, [{ action: "close", reason }]);
    expect(result.state).toBe("closed");
    await board.part("notice").waitFor({ state: "visible" });
    const notice = await board.text("notice");
    expect(notice).toContain("The agent closed this session");
    expect(notice).toContain(reason);
    expect(notice).toContain("1 answer was not sent and is discarded: the agent will not see it.");
    expect(await board.part("root").getAttribute("data-closed-by")).toBe("agent");
    // Nothing to send, postpone or decline, and nothing to close, once the session is closed.
    for (const name of ["send-all", "postpone", "decline"]) {
      expect([name, await board.shown(name)]).toEqual([name, false]);
    }
    // The header holds no Close once the session is closed (EXPERIENCE.md, section 1).
    expect(await board.shown("close")).toBe(false);
    expect(await board.part("frame").evaluate((node) => node.hasAttribute("inert"))).toBe(true);

    const told = await until(async () => {
      const said = await shellSaid(frame);
      return said.find((message) => message.type === "closed");
    }, "closed to reach the page");
    expect(told).toEqual({ askstage: 1, type: "closed", by: "agent", reason });
    expect(
      (await shellSaid(frame)).filter((message) => message.type === "state").at(-1)?.closed,
    ).toEqual({
      by: "agent",
      reason,
    });
    const collected = await world.session.collect(ask);
    expect(collected.state).toBe("closed");
    expect(collected.closed).toEqual({ by: "agent" });
    // What the agent hears says nothing of the discarded draft: a page could signal by how many.
    expect(JSON.stringify(collected)).not.toContain("iscarded");
    expect(
      (await world.session.update(ask.askId, [{ action: "activity", text: "still here" }])).outcome,
    ).toBe("closed");
    await board.close();
  });
});

describe("D11: the plain form keeps what the user did", () => {
  async function openPlain(label: string) {
    const ask = await world.session.ask({
      askId: `${label}-1`,
      questions: [
        {
          id: "regions",
          title: "Regions",
          plain: {
            text: "Which regions?",
            options: [
              { id: "eu", label: "EU" },
              { id: "us", label: "US" },
              { id: "ap", label: "AP" },
            ],
            multiple: true,
            free: true,
          },
        },
        { id: "rollout", title: "Rollout order" },
      ],
      pages: [{ file: `${PAGES_FOLDER}/probe.html`, questions: ["rollout"] }],
    });
    const board = await Board.open(world, ask);
    await board.select("regions");
    await board.page.waitForSelector('[data-option="us"]');
    return { ask, board };
  }
  const chosen = (board: Board) =>
    board.page.evaluate(() =>
      [...document.querySelectorAll('[data-option][aria-pressed="true"]')].map(
        (button) => button.getAttribute("data-option") as string,
      ),
    );
  /** What the session holds of the answer to "regions": its summary, and the wait for it to come or go. */
  const bar = (board: Board) => ({
    textContent: async () => (board.draftOf("regions")?.summary as string | undefined) ?? null,
    waitFor: ({ state }: { state: "attached" | "detached" }) =>
      until(
        () => (board.draftOf("regions") !== undefined) === (state === "attached"),
        `the answer to be ${state === "attached" ? "held" : "gone"}`,
      ),
  });
  const marked = (board: Board) =>
    board.page.evaluate(() => {
      (
        document.querySelector('[data-shell="plain-free"]') as HTMLElement & { same?: boolean }
      ).same = true;
    });
  const unchanged = (board: Board) =>
    board.page.evaluate(() => {
      const box = document.querySelector('[data-shell="plain-free"]') as HTMLElement & {
        same?: boolean;
      };
      return { same: box.same === true, focused: document.activeElement === box };
    });

  test("D11: a chosen option can be unchosen, and the form is not built again under the pointer", async () => {
    const { board } = await openPlain("d11-choose");
    await board.page.evaluate(() => {
      (
        document.querySelector('[data-option="us"]') as HTMLElement & { sameNode?: boolean }
      ).sameNode = true;
    });
    await board.page.click('[data-option="eu"]');
    await bar(board).waitFor({ state: "attached" });
    await sleep(300);
    const kept = await board.page.evaluate(
      () =>
        (document.querySelector('[data-option="us"]') as HTMLElement & { sameNode?: boolean })
          .sameNode === true,
    );
    expect(kept, "the form was built again under the user's hand").toBe(true);
    expect(await chosen(board)).toEqual(["eu"]);

    await board.page.click('[data-option="us"]');
    await board.page.click('[data-option="us"]');
    await until(async () => {
      const text = (await bar(board).textContent()) ?? "";
      return text.includes("EU") && !text.includes("US");
    }, "the row to say EU only");
    expect(board.draftOf("regions")?.value.options).toEqual(["eu"]);
    expect(await chosen(board)).toEqual(["eu"]);

    await board.page.click('[data-option="eu"]');
    await bar(board).waitFor({ state: "detached" });
    expect(board.draftOf("regions")).toBeUndefined();
    expect(await chosen(board)).toEqual([]);
    await board.close();
  });

  test("D11: typing in the free box and pausing puts the answer in the bar, without leaving the box", async () => {
    const { board } = await openPlain("d11-pause");
    await marked(board);
    await board.part("plain-free").focus();
    await board.page.keyboard.type("hello");
    await sleep(600);
    await until(
      async () => ((await bar(board).textContent()) ?? "").includes("hello"),
      "the typed answer in the bar",
    );
    expect(board.draftOf("regions")?.value).toEqual({ options: [], text: "hello" });
    expect(await unchanged(board)).toEqual({ same: true, focused: true });
    await board.close();
  });

  test("D11: typing, pausing and typing more keeps all the typed text and the focus", async () => {
    const { board } = await openPlain("d11-more");
    await marked(board);
    await board.part("plain-free").focus();
    await board.page.keyboard.type("abc");
    await sleep(600);
    await until(
      async () => ((await bar(board).textContent()) ?? "").includes("abc"),
      "the first part in the bar",
    );
    await board.page.keyboard.type("def");
    await sleep(700);
    expect(await board.part("plain-free").inputValue()).toBe("abcdef");
    expect(await unchanged(board)).toEqual({ same: true, focused: true });
    await until(() => board.draftOf("regions")?.value.text === "abcdef", "the whole text held");
    expect(await board.part("plain-free").inputValue()).toBe("abcdef");
    await board.close();
  });

  test("D11: a free answer with a right-to-left mark is named and not saved; without it, it is saved", async () => {
    const { board } = await openPlain("d11-mark");
    const typed = `keep${String.fromCodePoint(0x200f)}this`;
    await board.part("plain-free").fill(typed);
    await board.part("plain-free").press("Tab");
    await until(
      async () => ((await board.part("plain-note").textContent()) ?? "").includes("U+200F"),
      "the line naming the mark",
    );
    // The shell withheld the draft: the session refused nothing (a refusal would have answered by
    // now), and the box holds what was typed.
    await board.page.waitForTimeout(300);
    expect(await board.shown("send-note")).toBe(false);
    expect(await board.part("plain-free").inputValue()).toBe(typed);
    expect(board.draftOf("regions")).toBeUndefined();
    await board.part("plain-free").fill("keepthis");
    await board.part("plain-free").press("Tab");
    await until(() => board.draftOf("regions"), "the draft");
    expect(board.draftOf("regions")?.value.text).toBe("keepthis");
    expect(await board.shown("plain-note")).toBe(false);
    await board.close();
  });

  test("D11: a long summary is cut between characters", async () => {
    const { board } = await openPlain("d11-long");
    await board.page.click('[data-option="eu"]');
    await bar(board).waitFor({ state: "attached" });
    const emoji = String.fromCodePoint(0x1f600);
    await board.part("plain-free").fill(`${"x".repeat(197)}${emoji}${emoji}`);
    await board.part("plain-free").press("Tab");
    await until(
      async () => ((await bar(board).textContent()) ?? "").includes("xxx"),
      "the long answer",
    );
    const cut = board.draftOf("regions")?.summary as string;
    expect(cut.length).toBeLessThanOrEqual(PAGE_LIMITS.summaryChars);
    expect(cut.replace(/[\ud800-\udbff][\udc00-\udfff]/g, "")).not.toMatch(/[\ud800-\udfff]/);
    await board.close();
  });

  test("D11: an answer the session refuses is said, and the form goes back to the answer that is held", async () => {
    const { ask, board } = await openPlain("d11-refused");
    await board.page.click('[data-option="eu"]');
    await bar(board).waitFor({ state: "attached" });
    // The agent rewords the question, and the board document that says so is held back from the
    // shell: its form still shows the earlier wording, so its next answer names that wording.
    board.hold("board");
    await world.session.update(ask.askId, [
      {
        action: "change",
        questionId: "regions",
        plain: {
          text: "Which regions now?",
          options: [
            { id: "eu", label: "EU" },
            { id: "us", label: "US" },
          ],
          multiple: true,
        },
      },
    ]);
    await until(
      () =>
        board.down.some(
          (message) => message.type === "board" && message.document.questions[0].wording === 2,
        ),
      "the reworded board",
    );
    await board.page.click('[data-option="us"]');
    await until(async () => board.shown("send-note"), "the notice of a refused answer");
    expect(await board.text("send-note")).toContain("Not saved");
    expect(board.draftOf("regions")).toBeUndefined();
    // The form shows the held answer, which is none.
    expect(await chosen(board)).toEqual([]);
    board.release();
    await board.page.waitForFunction(
      () =>
        document.querySelector('[data-shell="plain-text"]')?.textContent === "Which regions now?",
    );
    await board.close();
  });

  test("D11: after Postpone the form shows what the session holds, none, and the next click chooses", async () => {
    const { board } = await openPlain("d11-postpone");
    for (const [step, held] of [
      ["choose", true],
      ["unchoose", false],
      ["choose again", true],
    ] as const) {
      await board.page.click('[data-option="eu"]');
      await until(() => (board.draftOf("regions") !== undefined) === held, `${step} to be held`);
    }
    expect(await chosen(board)).toEqual(["eu"]);
    await board.command("postpone");
    await until(
      () =>
        board.lastState().questions.find((q: { id: string }) => q.id === "regions")?.status ===
          "postponed" && board.draftOf("regions") === undefined,
      "the postponement without a draft",
    );
    await bar(board).waitFor({ state: "detached" });
    await until(async () => (await chosen(board)).length === 0, "the form to show no option");
    // One click chooses; it does not unchoose an option the session no longer holds.
    await board.page.click('[data-option="eu"]');
    await until(() => board.draftOf("regions")?.value.options?.[0] === "eu", "eu to be held");
    expect(await chosen(board)).toEqual(["eu"]);
    await board.close();
  });

  test("D11: a free answer over the value limit is kept in the box, said, and never sent", async () => {
    const { board } = await openPlain("d11-limit");
    const free = board.part("plain-free");
    const typed = async (text: string) => {
      await free.fill(text);
      await free.blur();
    };
    await board.page.click('[data-option="eu"]');
    await bar(board).waitFor({ state: "attached" });
    const paste = "x".repeat(20_000);
    await typed(paste);
    await until(async () => board.shown("plain-note"), "the notice that the answer is too long");
    expect(await board.text("plain-note")).toContain("Too long");
    // What was typed stays, whatever the session holds: nothing is held, and nothing was refused.
    await sleep(300);
    expect(await free.inputValue()).toBe(paste);
    expect(board.draftOf("regions")).toBeUndefined();
    expect(await board.shown("send-note")).toBe(false);
    // No board message of the shell holds the text, and the socket is still open.
    const drafts = board.up.filter((message) => message.type === "draft");
    expect(JSON.stringify(drafts)).not.toContain("xxxxxxxxxx");
    expect(Math.max(...board.up.map((message) => JSON.stringify(message).length))).toBeLessThan(
      PAGE_LIMITS.valueChars,
    );
    // Moving to another question and back does not lose the unsent text: the form shows it again,
    // with the notice, and the session still holds no answer.
    await board.page.evaluate(() =>
      (
        document.querySelector('[data-shell="question"][data-question="rollout"]') as HTMLElement
      ).click(),
    );
    await board.pageFrame("rollout");
    await board.page.evaluate(() =>
      (
        document.querySelector('[data-shell="question"][data-question="regions"]') as HTMLElement
      ).click(),
    );
    await until(async () => (await free.inputValue()) === paste, "the unsent text to come back");
    await until(async () => board.shown("plain-note"), "the notice to come back");
    expect(board.draftOf("regions")).toBeUndefined();
    // Quotes are two characters in the value: half the limit's worth is already too long.
    await typed('"'.repeat(7_000));
    await until(async () => board.shown("plain-note"), "the notice for the escaped text");
    expect(await free.inputValue()).toBe('"'.repeat(7_000));
    // Shortened, it is saved and the notice goes.
    await typed("short");
    await until(
      () => board.draftOf("regions")?.value.text === "short",
      "the short text to be held",
    );
    expect(await board.shown("plain-note")).toBe(false);
    expect(await free.inputValue()).toBe("short");
    // The limit itself is taken.
    const room = PAGE_LIMITS.valueChars - JSON.stringify({ options: ["eu"], text: "" }).length;
    await typed("y".repeat(room));
    await until(() => board.draftOf("regions")?.value.text?.length === room, "the full text");
    expect(await board.shown("plain-note")).toBe(false);
    await board.close();
  });

  test("D11: when the user leaves a page for a plain question, what the page handed over and the shell had not passed on is dropped", async () => {
    const { board } = await openPlain("d11-leave");
    const frame = await board.pageFrame("rollout");
    await probe(frame, "flood", 200);
    await board.page.evaluate(() =>
      (
        document.querySelector('[data-shell="question"][data-question="regions"]') as HTMLElement
      ).click(),
    );
    await sleep(600);
    const late = board.draftOf("rollout");
    expect(
      late === undefined || late.value !== 199,
      `a queued answer reached the session: ${JSON.stringify(late)}`,
    ).toBe(true);
    await board.close();
  });
});

describe("EXPERIENCE: Answering", () => {
  test("EXPERIENCE: Postpone applies to every open question of the shown page, and Decline too", async () => {
    const ask = await newAsk(world, "postpone");
    const board = await Board.open(world, ask);
    await board.pageFrame("guarantee");
    await board.command("postpone");
    await until(
      async () => (await world.session.collect(ask)).events.length >= 2,
      "both questions of the page to be postponed",
    );
    const events = (await world.session.collect(ask)).events;
    expect(events.map((event: { type: string }) => event.type)).toEqual(["postponed", "postponed"]);
    expect(events.map((event: { questionId: string }) => event.questionId).sort()).toEqual([
      "guarantee",
      "retries",
    ]);
    // The question on the other page is untouched.
    expect(
      board.lastState().questions.find((question: { id: string }) => question.id === "rollout")
        ?.status,
    ).toBe("open");

    const declining = await newAsk(world, "decline");
    const second = await Board.open(world, declining);
    await second.pageFrame("guarantee");
    // Decline… asks first, in a dialog that takes the reason and holds "Decline n" for a second.
    await second.command("decline");
    // A reason that holds a character that does not show is named on the buttons' row, which does
    // not move, and keeps "Decline n" off (Issue #233).
    const before = await second.part("decline-confirm").boundingBox();
    await second.part("decline-reason").fill("Not\u200b needed");
    expect(await second.part("decline-problem").isVisible()).toBe(true);
    expect(await second.part("decline-confirm").boundingBox()).toEqual(before);
    await new Promise((done) => setTimeout(done, 1_100));
    expect(await second.part("decline-confirm").getAttribute("aria-disabled")).toBe("true");
    await second.part("decline-reason").fill("Not needed");
    await until(
      async () => (await second.part("decline-confirm").getAttribute("aria-disabled")) === "false",
      "the dialog's second to end",
    );
    await second.part("decline-confirm").click();
    await until(
      async () => (await world.session.collect(declining)).events.length >= 2,
      "both questions of the page to be declined",
    );
    const declined = (await world.session.collect(declining)).events;
    expect(declined.map((event: { type: string }) => event.type)).toEqual(["declined", "declined"]);
    await board.close();
    await second.close();
  });
});
