// Issues #204, #205 and #208 on the real board (EXPERIENCE.md, Layout, Answering; DESIGN.md,
// section 1; threat model, T-4): one Send. The header's "Review and send (n)" always opens the
// review, which is the only place that sends; the page frame keeps its height and nothing of the
// shell is drawn over the page; Postpone and Decline… are two icon buttons in the page's head line.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, newAsk, post, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const answer = (value: unknown, summary = "Keep the customer data", question = "rollout") => ({
  askstage: 1,
  type: "answer",
  question,
  value,
  summary,
});

let count = 0;
async function open(width = 1280, height = 800) {
  count += 1;
  const ask = await newAsk(world, `review-${count}`);
  const board = await Board.open(world, ask);
  await board.page.setViewportSize({ width, height });
  return { ask, board, frame: await board.pageFrame("rollout") };
}

const events = async (ask: Awaited<ReturnType<typeof newAsk>>) =>
  (await world.session.collect(ask)).events;

describe("one Send, no drawer", () => {
  test("nothing of an answers drawer is in the board; the page frame keeps its height whatever is ready", async () => {
    const { board, frame } = await open();
    for (const name of ["answers", "drawer-tab", "drawer-panel", "actions"]) {
      expect(await board.page.locator(`[data-shell="${name}"]`).count()).toBe(0);
    }
    const heightOf = () =>
      board.page.evaluate(
        () =>
          (document.querySelector('[data-shell="page"]') as HTMLElement).getBoundingClientRect()
            .height,
      );
    const before = await heightOf();
    await post(frame, answer("keep"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await board.openReview();
    expect(await heightOf()).toBe(before);
    await board.close();
  });

  test("the header's button reads 'Review and send', off with nothing ready; with an answer it counts them and opens the review", async () => {
    const { board, frame } = await open();
    expect(await board.text("send-all")).toBe("Review and send");
    expect(await board.part("send-all").isDisabled()).toBe(true);
    await post(frame, answer("keep"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await until(async () => (await board.text("send-all")) === "Review and send (1)", "the count");
    expect(await board.part("send-all").isDisabled()).toBe(false);
    await board.openReview();
    expect(await board.page.locator('[data-shell="list-dialog"][open]').count()).toBe(1);
    await board.close();
  });
});

describe("the review: the only place that sends", () => {
  test("each answer with its mark of origin and its value on request; Send waits out its second and the reading, and sends exactly what was listed", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer({ keep: true }, "Keep it"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await board.openReview();
    const row = board.row("rollout");
    expect(await row.locator('[data-shell="origin"]').textContent()).toBe("Produced by the page");
    expect(await row.locator('[data-shell="row-summary"]').textContent()).toBe("Keep it");
    // The value is there on request, as text.
    await row.locator("summary").click();
    expect(await row.locator('[data-shell="value-text"]').textContent()).toContain('"keep": true');
    // A click at once does nothing: the second after the opening is held, in the button and in its handler.
    await board.clickNow("list-send");
    expect(await board.page.locator('[data-shell="list-dialog"][open]').count()).toBe(1);
    expect(await board.sendHeld()).toBe(true);
    await board.clickSend();
    await until(async () => (await events(ask)).length > 0, "the agent to be told");
    const sent = board.lastState().questions.find((q: { id: string }) => q.id === "rollout") as {
      status: string;
    };
    expect(sent.status).toBe("answered");
    await board.close();
  });

  test("a click anywhere else on the board does not send: the header's button sends nothing by itself", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer("keep"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await board.part("send-all").click();
    await board.part("list-dialog").waitFor({ state: "visible" });
    await board.part("list-cancel").click();
    await board.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
    expect((await events(ask)).length).toBe(0);
    await board.close();
  });
});

describe("the keyboard's way to a Send (Issue #206)", () => {
  const keyedDraft = async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer({ keep: true }, "Keep it"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    // The focus is in the shell: a key inside the page's frame never reaches it.
    await board.part("send-all").focus();
    return { ask, board };
  };

  test("Cmd+Enter (Ctrl+Enter) opens the review and sends nothing; in it, the same keys send once the hold is over", async () => {
    const { ask, board } = await keyedDraft();
    await board.page.keyboard.press("ControlOrMeta+Enter");
    await board.part("list-dialog").waitFor({ state: "visible" });
    // Inside the hold the key does nothing, as a click does nothing.
    await board.page.keyboard.press("ControlOrMeta+Enter");
    expect(await board.page.locator('[data-shell="list-dialog"][open]').count()).toBe(1);
    expect((await events(ask)).length).toBe(0);
    await board.waitSendFree();
    await board.page.keyboard.press("ControlOrMeta+Enter");
    await until(async () => (await events(ask)).length > 0, "the agent to be told");
    await board.close();
  });

  test("Cmd+Shift+Enter (Ctrl+Shift+Enter) sends the ready answer with no review, and the shell says what it sent", async () => {
    const { ask, board } = await keyedDraft();
    // An answer a page changed a second ago is not sent: wait it out first.
    await board.page.waitForTimeout(1_300);
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await until(async () => (await events(ask)).length > 0, "the agent to be told");
    expect(await board.page.locator('[data-shell="list-dialog"]').count()).toBe(0);
    expect(await board.text("send-note")).toContain("Sent 1 answer without the review");
    await board.close();
  });
});

describe("Postpone and Decline… in the page's head line", () => {
  test("two icon buttons before Links, each with a name and a tooltip; no row is added and the page keeps its height", async () => {
    const { board } = await open();
    const places = await board.page.evaluate(() => {
      const box = (name: string) =>
        (document.querySelector(`[data-shell="${name}"]`) as HTMLElement).getBoundingClientRect();
      const bar = box("page-bar");
      const postpone = box("postpone");
      const decline = box("decline");
      return {
        sameRow:
          postpone.top >= bar.top - 1 &&
          postpone.bottom <= bar.bottom + 1 &&
          decline.top >= bar.top - 1 &&
          decline.bottom <= bar.bottom + 1,
        order: postpone.right <= decline.left + 1,
        width: postpone.width,
        height: bar.height,
      };
    });
    expect(places.sameRow).toBe(true);
    expect(places.order).toBe(true);
    expect(places.width).toBeCloseTo(44, 0);
    expect(places.height).toBeLessThan(60);
    expect(await board.part("postpone").getAttribute("aria-label")).toBe(
      "Postpone this page's open questions",
    );
    expect(await board.part("decline").getAttribute("data-tip")).toBe(
      "Decline this page's open questions…",
    );
    // The tooltip shows on hover and takes no input.
    await board.part("decline").hover();
    const tip = await board.part("decline").evaluate((node) => {
      const style = getComputedStyle(node, "::after");
      return { content: style.content, input: style.pointerEvents };
    });
    expect(tip.content).toContain("Decline this page");
    expect(tip.input).toBe("none");
    await board.close();
  });

  test("Postpone acts on the page's open questions at once; Decline… opens its dialog first and declines only on its button", async () => {
    const { ask, board } = await open();
    await board.command("postpone");
    await until(
      async () =>
        board.lastState().questions.some((q: { status: string }) => q.status === "postponed"),
      "the questions to be postponed",
    );
    await board.command("decline");
    await board.part("decline-dialog").waitFor({ state: "visible" });
    expect((await events(ask)).some((event: { type?: string }) => event.type === "declined")).toBe(
      false,
    );
    await board.part("decline-cancel").click();
    await board.page.locator('[data-shell="decline-dialog"][open]').waitFor({ state: "detached" });
    await board.close();
  });
});
