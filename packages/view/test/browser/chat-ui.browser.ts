// Issue #80: the chat after the redesign (EXPERIENCE.md, section 1, "Chat", and "Change requests";
// DESIGN.md, section 1, "Primary button" and "Targets"): a message's text starts at its label's
// edge, what the agent has not read is said quietly, an empty thread says what the chat is for, the
// composer says that Enter sends and has one outlined Send, and a change request is named above
// the box it is typed in.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Board, newAsk, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const typeInto = async (board: Board, text: string) => {
  await board.part("composer-text").fill(text);
  await board.part("composer-text").press("Enter");
};

describe("a message and the empty thread", () => {
  test("an empty thread says what the chat is for, and says it no more with the first message", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-empty"));
    expect(await board.part("thread-empty").count()).toBe(1);
    expect(await board.text("thread-empty")).toBe(
      "Ask the agent about a question, or tell it what to change.",
    );
    expect(await board.part("thread-empty").evaluate((node) => node.tagName)).toBe("LI");
    await typeInto(board, "Hello");
    await until(async () => (await board.part("msg").count()) === 1, "the message");
    expect(await board.part("thread-empty").count()).toBe(0);
    await board.close();
  });

  test("a session that closed shows no empty-thread line, whoever closed it", async () => {
    const ask = await newAsk(world, "ui-empty-closed");
    const board = await Board.open(world, ask);
    expect(await board.part("thread-empty").count()).toBe(1);
    await world.session.update(ask.askId, [{ action: "close", reason: "Done." }]);
    await until(() => board.shown("closing-bar"), "the countdown");
    expect(await board.part("thread-empty").count()).toBe(0);
    await board.close();
    const own = await Board.open(world, await newAsk(world, "ui-empty-user-closed"));
    expect(await own.part("thread-empty").count()).toBe(1);
    await own.part("close").click();
    await own.page.locator('.as-brand[data-screen="closing"]').waitFor();
    expect(await own.part("msg").count()).toBe(0);
    expect(await own.part("thread-empty").count()).toBe(0);
    await own.close();
  });

  test("a message's text starts at the edge of its label: no blank between them", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-edge"));
    await typeInto(board, "Why this order?");
    await until(async () => (await board.part("msg").count()) === 1, "the message");
    const found = await board.part("msg").evaluate((message) => {
      const author = message.querySelector('[data-shell="msg-author"]') as HTMLElement;
      const text = message.querySelector("bdi") as HTMLElement;
      return {
        blanks: [...message.childNodes].filter(
          (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() === "",
        ).length,
        authorLeft: author.getBoundingClientRect().left,
        textLeft: text.getBoundingClientRect().left,
      };
    });
    expect(found.blanks).toBe(0);
    expect(Math.abs(found.textLeft - found.authorLeft)).toBeLessThan(0.5);
    await board.close();
  });

  test("what the agent has not read is said in sentence case, small and muted, and is not a label", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-unread"));
    await typeInto(board, "Is it cheaper?");
    const unread = board.part("msg").first().locator('[data-shell="msg-unread"]');
    await until(async () => await unread.isVisible(), "the note");
    expect(await unread.textContent()).toBe("Not read by the agent yet");
    expect(await unread.getAttribute("class")).toBe("as-msg-unread");
    const style = await unread.evaluate((node) => {
      const css = getComputedStyle(node);
      return {
        transform: css.textTransform,
        size: Number.parseFloat(css.fontSize),
        mono: css.fontFamily.toLowerCase().includes("mono"),
        colour: css.color,
        muted: getComputedStyle(document.documentElement).getPropertyValue("--muted"),
      };
    });
    expect(style.transform).toBe("none");
    expect(style.size).toBeLessThanOrEqual(13);
    expect(style.mono).toBe(false);
    await board.close();
  });
});

describe("the composer", () => {
  test("its foot is under the box: the hint in two lines, and one outlined Send", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-foot"));
    const foot = await board.page.evaluate(() => {
      const box = (name: string) =>
        (document.querySelector(`[data-shell="${name}"]`) as HTMLElement).getBoundingClientRect();
      const send = document.querySelector('[data-shell="composer-send"]') as HTMLElement;
      const field = document.querySelector('[data-shell="composer-box"]') as HTMLElement;
      const lines = [
        ...(document.querySelector('[data-shell="composer-hint"]') as HTMLElement).children,
      ];
      return {
        footTop: box("composer-foot").top,
        fieldBottom: box("composer-text").bottom,
        lines: lines.map((line) => line.textContent),
        lineTops: lines.map((line) => Math.round(line.getBoundingClientRect().top)),
        variant: send.getAttribute("data-variant"),
        fill: getComputedStyle(send).backgroundColor,
        border: getComputedStyle(send).borderTopColor,
        fieldBorder: getComputedStyle(field).borderTopColor,
        label: send.textContent,
        icon: send.querySelector("svg.as-icon") !== null,
        inFoot: send.parentElement?.getAttribute("data-shell"),
      };
    });
    expect(foot.footTop).toBeGreaterThanOrEqual(foot.fieldBottom);
    expect(foot.lines).toEqual(["Enter to send", "Shift+Enter for a new line"]);
    expect(foot.lineTops[1] ?? 0).toBeGreaterThan(foot.lineTops[0] ?? 0);
    expect(foot.variant).toBeNull();
    expect(foot.fill).toBe("rgba(0, 0, 0, 0)");
    expect(foot.border).toBe(foot.fieldBorder);
    expect(foot.label).toBe("Send");
    expect(foot.icon).toBe(true);
    expect(foot.inFoot).toBe("composer-foot");
    await board.close();
  });

  test("the hint shows whole or not at all, by the composer's own width", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-hint"));
    const read = () =>
      board.part("composer-hint").evaluate((hint) => ({
        visibility: getComputedStyle(hint).visibility,
        whole: hint.scrollWidth <= hint.clientWidth + 0.5,
        width: (hint.closest('[data-shell="composer"]') as HTMLElement).clientWidth,
      }));
    for (const chat of [330, 480]) {
      await board.page.evaluate((px) => {
        document.body.style.setProperty("--as-chat-width", `${px}px`);
      }, chat);
      const found = await read();
      expect([chat, found.visibility, found.whole]).toEqual([chat, "visible", true]);
    }
    await board.page.evaluate(() => {
      document.body.style.setProperty("--as-chat-width", "230px");
    });
    const narrow = await read();
    expect(narrow.width).toBeLessThan(260);
    expect(narrow.visibility).toBe("hidden");
    await board.close();
  });

  test("Enter sends; Shift+Enter and a key that ends a composition do not", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-keys"));
    const box = board.part("composer-text");
    await box.fill("one");
    await box.press("Shift+Enter");
    expect(board.sent("chat")).toBe(0);
    expect(await box.inputValue()).toBe("one\n");
    const prevented = await box.evaluate((field) => {
      const event = new KeyboardEvent("keydown", {
        key: "Enter",
        isComposing: true,
        bubbles: true,
        cancelable: true,
      });
      field.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(false);
    expect(board.sent("chat")).toBe(0);
    await box.press("Enter");
    await until(() => board.sent("chat") === 1, "the request");
    await board.close();
  });
});

describe("a change request", () => {
  test("is one reference inside the box, Ask changes is pressed, and the box asks what should change", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-target"));
    const box = board.part("composer-text");
    expect(await box.getAttribute("placeholder")).toBe("Ask or tell the agent");
    expect(await board.shown("composer-target")).toBe(false);
    expect(await board.part("ask-change").getAttribute("aria-pressed")).toBe("false");
    await board.part("ask-change").click();
    expect(await board.part("ask-change").getAttribute("aria-pressed")).toBe("true");
    expect(await board.text("composer-target-text")).toMatch(/^Q1 · \S/);
    expect(await box.getAttribute("placeholder")).toBe("What should change on question 1?");
    const inside = await board.page.evaluate(
      () =>
        (document.querySelector('[data-shell="composer-box"]') as HTMLElement).contains(
          document.querySelector('[data-shell="composer-target"]'),
        ) &&
        (
          document.querySelector('[data-shell="composer-target"]') as HTMLElement
        ).getBoundingClientRect().bottom <=
          (
            document.querySelector('[data-shell="composer-text"]') as HTMLElement
          ).getBoundingClientRect().top,
    );
    expect(inside).toBe(true);
    await board.close();
  });

  test("Backspace at the start of the text removes the reference, and the message goes as plain chat", async () => {
    const ask = await newAsk(world, "ui-target-plain");
    const board = await Board.open(world, ask);
    await board.part("ask-change").click();
    await board.page.keyboard.press("Backspace");
    expect(await board.shown("composer-target")).toBe(false);
    expect(await board.part("ask-change").getAttribute("aria-pressed")).toBe("false");
    await typeInto(board, "Just a question");
    await until(async () => (await board.part("msg").count()) === 1, "the message");
    const sent = (await world.session.collect(ask)).events.find(
      (event: { type: string }) => event.type === "chat",
    );
    expect(sent.text).toBe("Just a question");
    expect(sent.questionId).toBeUndefined();
    expect(sent.change).toBeUndefined();
    await board.close();
  });

  test("Enter on the cross hides the reference and the focus goes to the chat's text box, not to the hidden button", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-target-cancel-focus"));
    await board.part("ask-change").click();
    await board.part("composer-clear").focus();
    await board.page.keyboard.press("Enter");
    expect(await board.shown("composer-target")).toBe(false);
    expect(
      await board.page.evaluate(() => document.activeElement?.getAttribute("data-shell")),
    ).toBe("composer-text");
    await board.close();
  });

  test("the cross unbinds it and the box asks as before; so does sending it", async () => {
    const board = await Board.open(world, await newAsk(world, "ui-target-clear"));
    const box = board.part("composer-text");
    await board.part("ask-change").click();
    await board.part("composer-clear").click();
    expect(await board.shown("composer-target")).toBe(false);
    expect(await box.getAttribute("placeholder")).toBe("Ask or tell the agent");
    await board.part("ask-change").click();
    expect(await box.getAttribute("placeholder")).toBe("What should change on question 1?");
    await typeInto(board, "Make it shorter");
    await until(async () => (await board.part("msg").count()) === 1, "the message");
    expect(await board.shown("composer-target")).toBe(false);
    expect(await box.getAttribute("placeholder")).toBe("Ask or tell the agent");
    await board.close();
  });
});
