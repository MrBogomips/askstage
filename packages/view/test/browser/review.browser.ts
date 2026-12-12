// Issues #204, #205 and #208 on the real board (EXPERIENCE.md, Layout, Answering; DESIGN.md,
// section 1; threat model, T-4): one Send. The header's "Review and send (n)" always opens the
// review, which is the only place that sends; the page frame keeps its height and nothing of the
// shell is drawn over the page; Postpone and Decline… are two icon buttons in the page's head line.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Board,
  newAsk,
  post,
  postBare,
  startWorld,
  stopWorld,
  until,
  userAct,
  type World,
} from "./harness.ts";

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
    expect(await board.part("send-all").locator(".as-btn-label").textContent()).toBe(
      "Review and send",
    );
    expect(await board.part("send-all").isDisabled()).toBe(true);
    await post(frame, answer("keep"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await until(
      async () =>
        (await board.part("send-all").locator(".as-btn-label").textContent()) ===
        "Review and send (1)",
      "the count",
    );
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
    expect(await row.locator('[data-shell="origin"]').getAttribute("title")).toBe(
      "Produced by the page",
    );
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
    // The focus coming to a control of the shell is the user's own act that arms the silent keys
    // (the page frame's keys are the page's).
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

describe("the silent Send and what a page or the typing can do to it (Issue #206; threat model, R-15)", () => {
  const settled = async (ask: Awaited<ReturnType<typeof newAsk>>) => (await events(ask)).length;
  const draftText = (board: Board, id: string) =>
    (board.draftOf(id)?.value as { text?: string } | undefined)?.text;

  test("a plain answer being typed is never sent as the older text, and the box keeps what was typed", async () => {
    count += 1;
    const ask = await newAsk(world, `review-typing-${count}`);
    const board = await Board.open(world, ask);
    await board.select("retention");
    await board.part("plain-free").click();
    await board.page.keyboard.type("Use SQLite");
    await until(async () => draftText(board, "retention") === "Use SQLite", "the first draft");
    // Rewritten, and the keys at once: before the pause hands the new text over.
    await board.part("plain-free").fill("Use Postgres");
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await board.page.waitForTimeout(300);
    expect(await settled(ask)).toBe(0);
    expect(await board.text("send-note")).toContain("still being typed");
    expect(await board.part("plain-free").inputValue()).toBe("Use Postgres");
    // The text reaches the session by itself, and is what it holds.
    await until(async () => draftText(board, "retention") === "Use Postgres", "the new draft");
    expect(await board.part("plain-free").inputValue()).toBe("Use Postgres");
    await board.close();
  });

  test("a plain answer typed and sent within the pause is refused with a note, not silently", async () => {
    count += 1;
    const ask = await newAsk(world, `review-fresh-${count}`);
    const board = await Board.open(world, ask);
    await board.select("retention");
    await board.part("plain-free").click();
    await board.page.keyboard.type("Seven days");
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await board.page.waitForTimeout(200);
    expect(await settled(ask)).toBe(0);
    expect(await board.text("send-note")).toContain("still being typed");
    await board.close();
  });

  const postedAndWaited = async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer({ keep: true }, "Keep it"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    // Past the hold, so that only the arming can stop the keys.
    await board.page.waitForTimeout(1_300);
    await frame.evaluate(() => {
      const input = document.createElement("input");
      document.body.append(input);
    });
    await frame.click("input");
    return { ask, board, frame };
  };

  const noSilentSend = async (ask: Awaited<ReturnType<typeof newAsk>>, board: Board) => {
    await board.page.waitForTimeout(500);
    expect(await settled(ask)).toBe(0);
    // Not a Send: the review opened instead, where Send still has its hold and its rows to see.
    await board.part("list-dialog").waitFor({ state: "visible" });
    expect(await board.text("send-note")).not.toContain("Sent");
  };

  test("a page that pulls the focus into the shell on a timer cannot make the silent keys send", async () => {
    const { ask, board, frame } = await postedAndWaited();
    await frame.evaluate(() => setTimeout(() => parent.focus(), 150));
    await board.page.waitForTimeout(400);
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await noSilentSend(ask, board);
    await board.close();
  });

  test("nor one that pulls it on the modifier's own keydown", async () => {
    const { ask, board, frame } = await postedAndWaited();
    await frame.evaluate(() =>
      addEventListener("keydown", (event) => {
        const { key } = event as KeyboardEvent;
        if (key === "Control" || key === "Meta") parent.focus();
      }),
    );
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await noSilentSend(ask, board);
    await board.close();
  });

  test("the focus the shell moves after a page's answer (Issue #230) does not arm the silent keys", async () => {
    count += 1;
    const ask = await newAsk(world, `review-focus-${count}`);
    const board = await Board.open(world, ask, { advance: true });
    const frame = await board.pageFrame("rollout");
    await post(frame, answer({ keep: true }, "Keep it"));
    await until(
      async () =>
        (await board.page.evaluate(() => document.activeElement?.getAttribute("data-question"))) ===
        "retention",
      "the focus to move to the list item",
    );
    await board.page.waitForTimeout(1_300);
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await noSilentSend(ask, board);
    await board.close();
  });

  test("the move after a page's answer does not chain through the pages that follow (X-1, Issue #230)", async () => {
    count += 1;
    const ask = await newAsk(world, `review-chain-${count}`);
    const board = await Board.open(world, ask, { advance: true });
    const current = () =>
      board.page.evaluate(() =>
        document
          .querySelector('[data-shell="question"][aria-current="true"]')
          ?.getAttribute("data-question"),
      );
    const first = await board.pageFrame("guarantee");
    // One real click in page A, and A answers both its questions on it.
    await userAct(first);
    for (const [question, value] of [
      ["guarantee", "exactly-once"],
      ["retries", "backoff"],
    ] as const) {
      await first.evaluate(
        (message) => parent.postMessage(message, "*"),
        answer(value, value, question),
      );
    }
    await until(async () => (await current()) === "rollout", "the move to page B");
    // The user's next click, meant for A, lands in B's frame within the activation: B answers.
    const second = await board.readyFrame("rollout");
    await second.locator("body").click({ position: { x: 4, y: 4 } });
    await postBare(second, answer({ keep: true }, "Keep it"));
    await until(async () => board.draftOf("rollout") !== undefined, "B's answer taken");
    await board.page.waitForTimeout(900);
    expect(await current()).toBe("rollout");
    await board.close();
  });

  test("a click in the shell afterwards arms the keys again", async () => {
    const { ask, board, frame } = await postedAndWaited();
    await frame.evaluate(() => setTimeout(() => parent.focus(), 150));
    await board.page.waitForTimeout(400);
    await board.part("composer-text").click();
    await board.part("send-all").focus();
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await until(async () => (await settled(ask)) > 0, "the agent to be told");
    await board.close();
  });

  test("with the chat shown in place of the list, in a narrow window, nothing is sent and the board comes back", async () => {
    const { ask, board, frame } = await open(600, 800);
    await post(frame, answer({ keep: true }, "Keep it"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await board.page.waitForTimeout(1_300);
    await board.part("chat-toggle").click();
    expect(await board.page.locator('[data-chat="open"]').count()).toBe(1);
    await board.part("composer-text").click();
    await board.page.keyboard.press("ControlOrMeta+Shift+Enter");
    await board.page.waitForTimeout(300);
    expect(await settled(ask)).toBe(0);
    expect(await board.text("send-note")).toContain("behind the chat");
    // The note is said where it is read: the main area is back, and its holds start again.
    await until(
      async () => (await board.page.locator('[data-chat="open"]').count()) === 0,
      "the board to come back",
    );
    await board.close();
  });
});

describe("the compact review and its note for the agent (Issue #231)", () => {
  test("the note goes with the Send: kept by Cancel, Enter is a new line, Ctrl+Enter in the field sends through the Send's own rules, and collect returns it after the answer", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer({ keep: true }, "Keep it"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await board.openReview();
    expect(await board.part("list-count").textContent()).toBe("1 answer");
    // Closed until asked for; the row is compact: number, title, origin by its icon and word.
    expect(await board.part("note-box").isVisible()).toBe(false);
    const row = board.row("rollout");
    expect(await row.locator('[data-shell="row-no"]').textContent()).toBe("Q3");
    expect(await row.locator('[data-shell="origin"]').textContent()).toBe("page");
    expect(await row.locator('[data-shell="origin"]').getAttribute("title")).toBe(
      "Produced by the page",
    );
    await board.part("note-open").click();
    await board.part("note-field").pressSequentially("Ship it.");
    await board.page.keyboard.press("Enter");
    await board.page.keyboard.type("Then tell me.");
    expect(await board.part("note-field").inputValue()).toBe("Ship it.\nThen tell me.");
    // Enter was a new line: nothing was sent.
    expect(await board.page.locator('[data-shell="list-dialog"][open]').count()).toBe(1);
    await board.part("list-cancel").click();
    await board.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
    expect((await events(ask)).length).toBe(0);
    // The next review opens with the field open, holding what was typed.
    await board.openReview();
    expect(await board.part("note-field").inputValue()).toBe("Ship it.\nThen tell me.");
    // Inside the second after the opening the key does nothing; after it, it sends.
    await board.part("note-field").focus();
    await board.page.keyboard.press("ControlOrMeta+Enter");
    expect(await board.page.locator('[data-shell="list-dialog"][open]').count()).toBe(1);
    await board.waitSendFree();
    await board.part("note-field").focus();
    await board.page.keyboard.press("ControlOrMeta+Enter");
    await board.page.locator('[data-shell="list-dialog"]').waitFor({ state: "detached" });
    await until(async () => (await events(ask)).length > 1, "the agent to be told");
    const log = (await events(ask)) as { type: string; [key: string]: unknown }[];
    expect(log.map((event) => event.type)).toEqual(["answer", "note"]);
    expect(log[1]).toMatchObject({
      text: "Ship it.\nThen tell me.",
      questionIds: ["rollout"],
    });
    // A Send done clears it: the next review has no note.
    await board.close();
  });

  test("a blank note is not sent, and a Send without one logs the answer alone", async () => {
    const { ask, board, frame } = await open();
    await post(frame, answer({ keep: true }, "Keep it"));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await board.openReview();
    await board.part("note-open").click();
    await board.part("note-field").fill("  \n ");
    await board.clickSend();
    await until(async () => (await events(ask)).length > 0, "the agent to be told");
    expect(((await events(ask)) as { type: string }[]).map((event) => event.type)).toEqual([
      "answer",
    ]);
    // The blank text is let go with the Send: the next review has the note closed.
    await board.select("retention");
    await board.part("plain-free").click();
    await board.page.keyboard.type("Seven days");
    await until(async () => board.draftOf("retention") !== undefined, "the second draft");
    await board.page.waitForTimeout(1_200);
    await board.openReview();
    expect(await board.part("note-box").isVisible()).toBe(false);
    expect(await board.part("note-field").inputValue()).toBe("");
    await board.part("list-cancel").click();
    await board.close();
  });

  test("a long unbroken summary stays in its row, at 360 px wide and with the note open at 360x420: nothing is wider than the rows' box and Send stays in the window (Issue #222; T-4)", async () => {
    const { board, frame } = await open(360, 420);
    await post(frame, answer({ keep: true }, "x".repeat(200)));
    await until(async () => board.draftOf("rollout") !== undefined, "the draft");
    await board.openReview();
    await board.part("note-open").click();
    const measured = await board.page.evaluate(() => {
      const box = document.querySelector(".as-answers") as HTMLElement;
      const row = document.querySelector('[data-shell="row"]') as HTMLElement;
      const summary = document.querySelector('[data-shell="row-summary"]') as HTMLElement;
      const send = document.querySelector('[data-shell="list-send"]') as HTMLElement;
      const cancel = document.querySelector('[data-shell="list-cancel"]') as HTMLElement;
      return {
        boxScrollWidth: box.scrollWidth,
        boxClientWidth: box.clientWidth,
        rowScrollWidth: row.scrollWidth,
        rowClientWidth: row.clientWidth,
        summaryCut: summary.scrollWidth > summary.clientWidth,
        sendBottom: send.getBoundingClientRect().bottom,
        cancelBottom: cancel.getBoundingClientRect().bottom,
        sendRight: send.getBoundingClientRect().right,
        windowHeight: innerHeight,
        windowWidth: innerWidth,
      };
    });
    console.log(`#222 measure: ${JSON.stringify(measured)}`);
    expect(measured.boxScrollWidth).toBeLessThanOrEqual(measured.boxClientWidth);
    expect(measured.rowScrollWidth).toBeLessThanOrEqual(measured.rowClientWidth);
    expect(measured.summaryCut).toBe(true);
    expect(measured.sendBottom).toBeLessThanOrEqual(measured.windowHeight);
    expect(measured.cancelBottom).toBeLessThanOrEqual(measured.windowHeight);
    expect(measured.sendRight).toBeLessThanOrEqual(measured.windowWidth);
    // A hidden character in the note: its warning is one line and the buttons stay in the window and
    // in the dialog, whatever the note holds (T-4, X-2).
    for (const text of [
      "a\u200bb",
      "a\u200b\u200c\u200d\u202e\u2060\u2061\u2062\u2063\u2064\ufeff b",
    ]) {
      await board.part("note-field").fill(text);
      const feet = await board.page.evaluate(() => {
        const dialog = document.querySelector('[data-shell="list-dialog"]') as HTMLElement;
        const line = document.querySelector('[data-shell="note-problem"]') as HTMLElement;
        const bottom = (name: string) =>
          (document.querySelector(`[data-shell="${name}"]`) as HTMLElement).getBoundingClientRect()
            .bottom;
        return {
          warned: !line.hidden && line.scrollHeight <= line.clientHeight + 1,
          lineHeight: line.getBoundingClientRect().height,
          send: bottom("list-send"),
          cancel: bottom("list-cancel"),
          dialog: dialog.getBoundingClientRect().bottom,
          window: innerHeight,
        };
      });
      console.log(`X-2 measure: ${JSON.stringify(feet)}`);
      expect(feet.warned).toBe(true);
      expect(feet.lineHeight).toBeLessThan(30);
      for (const bottom of [feet.send, feet.cancel]) {
        expect(bottom).toBeLessThanOrEqual(feet.dialog);
        expect(bottom).toBeLessThanOrEqual(feet.window);
      }
    }
    await board.part("note-field").fill("");
    // The row counts as shown: Send comes free.
    await board.waitSendFree();
    await board.part("list-cancel").click();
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
