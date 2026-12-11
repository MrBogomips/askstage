// Issue #81: the notice of a session the agent closed, and the note of a board that ended
// (EXPERIENCE.md, "Closing by the agent"; DESIGN.md, section 6, "Notice"; docs/shell-seams.md,
// section 2): the shell's sentence, the agent's reason in quotes and the counts in the words the
// document gives, the countdown and its two buttons inside the notice's box, under a rule, the
// counts said short and the reason on one line in a small window, and the controls and a line of
// the counts in view at the sizes where the layout rule is tested (threat model, T-4).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BOARD_PROTOCOL_VERSION } from "@askstage/contract";
import { Board, newAsk, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const LONG_REASON = "I have what I need. ".repeat(20).trim();

/** A board whose agent closed the ask with the reason, one draft unsent, at the window's size. */
const closedBy = async (label: string, width: number, height: number, reason = "Done here.") => {
  const ask = await newAsk(world, label);
  const board = await Board.open(world, ask);
  await board.page.setViewportSize({ width, height });
  await board.select("retention");
  await board.page.click('[data-option="d30"]');
  await until(async () => board.draftOf("retention") !== undefined, "the draft");
  await world.session.update(ask.askId, [{ action: "close", reason }]);
  await until(() => board.shown("closing-bar"), "the countdown");
  return board;
};

const visibleText = (board: Board, selector: string) =>
  board.page.evaluate((query) => {
    const node = document.querySelector<HTMLElement>(query);
    return node === null || getComputedStyle(node).display === "none"
      ? null
      : (node.textContent ?? "");
  }, selector);

describe("the notice the agent closed", () => {
  test("is a box with the notice and the countdown, the sentence in strong and the reason in quotes", async () => {
    const board = await closedBy("notice-shape", 1280, 800, "I have what I need.");
    const found = await board.page.evaluate(() => {
      const box = document.querySelector('[data-shell="notice-box"]') as HTMLElement;
      const notice = document.querySelector('[data-shell="notice"]') as HTMLElement;
      const bar = document.querySelector('[data-shell="closing-bar"]') as HTMLElement;
      return {
        tag: box.tagName,
        boxClass: box.className,
        noticeClass: notice.className,
        role: notice.getAttribute("role"),
        boxRole: box.getAttribute("role"),
        children: [...box.children].map((child) => child.getAttribute("data-shell")),
        strong: notice.querySelector("strong")?.textContent,
        reason: notice.querySelector("q.as-notice-reason > bdi")?.textContent,
        quoted: getComputedStyle(notice.querySelector("q") as Element, "::before").content,
        ownBorder: getComputedStyle(notice).borderTopWidth,
        barParent: bar.parentElement?.getAttribute("data-shell"),
      };
    });
    expect(found.tag).toBe("DIV");
    expect(found.boxClass).toBe("as-notice as-notice-box");
    expect(found.noticeClass).toBe("as-notice-text");
    expect(found.role).toBe("status");
    expect(found.boxRole).toBeNull();
    expect(found.children).toEqual(["notice", "closing-bar"]);
    expect(found.strong).toBe("The agent closed this session.");
    expect(found.reason).toBe("I have what I need.");
    expect(found.quoted).not.toBe("none");
    expect(found.ownBorder).toBe("0px");
    expect(found.barParent).toBe("notice-box");
    await board.close();
  });

  test("says the counts in the document's words, and reads them off the board", async () => {
    const board = await closedBy("notice-counts", 1280, 800);
    expect(await visibleText(board, ".as-notice-long")).toBe(
      "0 answers were received. 1 answer was not sent and is discarded: the agent will not see it. The page is read-only.",
    );
    expect(await visibleText(board, ".as-notice-short")).toBeNull();
    await board.close();
  });

  test("the countdown and its two buttons are in the box, under a rule, beside the notice", async () => {
    const board = await closedBy("notice-bar", 1280, 800);
    const found = await board.page.evaluate(() => {
      const rect = (name: string) =>
        (document.querySelector(`[data-shell="${name}"]`) as HTMLElement).getBoundingClientRect();
      const bar = document.querySelector('[data-shell="closing-bar"]') as HTMLElement;
      return {
        rule: getComputedStyle(bar).borderTopWidth,
        noticeBottom: rect("notice").bottom,
        barTop: rect("closing-bar").top,
        box: rect("notice-box"),
        keep: rect("closing-keep"),
        now: rect("closing-now"),
        count: rect("closing-countdown"),
        gap: rect("notice-box").bottom - rect("closing-bar").bottom,
      };
    });
    expect(found.rule).toBe("1px");
    expect(found.barTop).toBeGreaterThanOrEqual(found.noticeBottom);
    for (const part of [found.keep, found.now, found.count]) {
      expect(part.top).toBeGreaterThanOrEqual(found.box.top);
      expect(part.bottom).toBeLessThanOrEqual(found.box.bottom);
      expect(part.left).toBeGreaterThanOrEqual(found.box.left);
      expect(part.right).toBeLessThanOrEqual(found.box.right);
    }
    // One notice: the buttons are no farther from the words than the box's own padding.
    expect(found.barTop - found.noticeBottom).toBeLessThan(40);
    await board.close();
  });

  for (const size of [
    { width: 699, height: 720 },
    { width: 1280, height: 519 },
  ]) {
    test(`at ${size.width}x${size.height} the reason keeps one line and the counts are short`, async () => {
      const board = await closedBy(
        `notice-short-${size.width}`,
        size.width,
        size.height,
        LONG_REASON,
      );
      expect(await visibleText(board, ".as-notice-long")).toBeNull();
      expect(await visibleText(board, ".as-notice-short")).toBe(
        "0 answers received · 1 unsent answer discarded.",
      );
      const reason = await board.page.evaluate(() => {
        const node = document.querySelector(".as-notice-reason") as HTMLElement;
        const css = getComputedStyle(node);
        return {
          lines: Math.round(
            node.getBoundingClientRect().height / Number.parseFloat(css.lineHeight),
          ),
          nowrap: css.whiteSpace,
        };
      });
      expect(reason.lines).toBe(1);
      expect(reason.nowrap).toBe("nowrap");
      await board.close();
    });
  }

  test("a window with room shows the long counts and a reason that wraps", async () => {
    const board = await closedBy("notice-long", 800, 700, LONG_REASON);
    expect(await visibleText(board, ".as-notice-short")).toBeNull();
    const lines = await board.page.evaluate(() => {
      const node = document.querySelector(".as-notice-reason") as HTMLElement;
      return (
        node.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(node).lineHeight)
      );
    });
    expect(lines).toBeGreaterThan(1.5);
    await board.close();
  });

  test("the user's close keeps its words and has no countdown", async () => {
    const ask = await newAsk(world, "notice-user");
    const board = await Board.open(world, ask);
    await board.part("close").click();
    await board.page.locator('.as-brand[data-screen="closing"]').waitFor();
    expect(await board.text("notice")).toBe("You closed this session. The page is read-only.");
    expect(await board.shown("closing-bar")).toBe(false);
    expect(await board.part("notice").locator("strong, q").count()).toBe(0);
    await board.close();
  });
});

describe("a window where the notice gives way: a line of the counts and both buttons stay in view", () => {
  // The sizes where today's notice keeps a line (T-4): the four of the sweep's close, and the ones
  // under 520 px high and under 700 px wide where the counts used to scroll out of view.
  const SIZES = [
    { width: 700, height: 520 },
    { width: 760, height: 530 },
    { width: 700, height: 420 },
    { width: 480, height: 420 },
    { width: 360, height: 420 },
    { width: 1280, height: 600 },
    { width: 900, height: 420 },
  ];
  for (const size of SIZES) {
    test(`at ${size.width}x${size.height}, with a long reason`, async () => {
      const board = await closedBy(
        `notice-fit-${size.width}x${size.height}`,
        size.width,
        size.height,
        LONG_REASON,
      );
      const found = await board.page.evaluate(() => {
        const rect = (selector: string) =>
          (document.querySelector(selector) as HTMLElement).getBoundingClientRect();
        const box = rect('[data-shell="notice-box"]');
        const inside = (selector: string) => {
          const node = rect(selector);
          return (
            node.height > 0 &&
            node.top >= box.top - 0.5 &&
            node.bottom <= box.bottom + 0.5 &&
            node.top >= 0 &&
            node.bottom <= innerHeight + 0.5
          );
        };
        const counts = document.querySelector(".as-notice-short, .as-notice-long");
        const visibleCounts = [
          ...document.querySelectorAll(".as-notice-short, .as-notice-long"),
        ].find((node) => getComputedStyle(node).display !== "none") as HTMLElement;
        const noticeNode = document.querySelector('[data-shell="notice"]') as HTMLElement;
        const line = Number.parseFloat(getComputedStyle(noticeNode).lineHeight);
        const keep = document.querySelector('[data-shell="closing-keep"]') as HTMLElement;
        const hit = document.elementFromPoint(
          keep.getBoundingClientRect().left + keep.getBoundingClientRect().width / 2,
          keep.getBoundingClientRect().top + keep.getBoundingClientRect().height / 2,
        );
        return {
          counts: counts !== null,
          keep: inside('[data-shell="closing-keep"]'),
          now: inside('[data-shell="closing-now"]'),
          countdown: inside('[data-shell="closing-countdown"]'),
          keepCovered: hit !== keep,
          textLine: noticeNode.clientHeight >= line - 0.5,
          // The counts' first line: the top of the visible counts is inside the box's clip.
          countsTop: visibleCounts.getBoundingClientRect().top,
          countsLineBottom:
            visibleCounts.getBoundingClientRect().top +
            Number.parseFloat(getComputedStyle(visibleCounts).lineHeight),
          boxBottom: box.bottom,
          barTop: rect('[data-shell="closing-bar"]').top,
          mainScroll: (document.querySelector('[data-shell="main"]') as HTMLElement).scrollHeight,
        };
      });
      expect(found.keep).toBe(true);
      expect(found.now).toBe(true);
      expect(found.countdown).toBe(true);
      expect(found.keepCovered).toBe(false);
      expect(found.textLine).toBe(true);
      await board.close();
    });
  }

  // At every size a line of the counts is whole above the countdown: the reason keeps one line in a
  // small window and at most three in a window with room (EXPERIENCE.md, "Closing by the agent").
  for (const size of [
    { width: 360, height: 420, reason: LONG_REASON },
    { width: 700, height: 420, reason: LONG_REASON },
    { width: 699, height: 720, reason: LONG_REASON },
    { width: 1280, height: 800, reason: LONG_REASON },
    { width: 700, height: 520, reason: LONG_REASON },
    { width: 700, height: 520, reason: "Done here." },
  ]) {
    test(`at ${size.width}x${size.height} the counts' first line is whole above the countdown`, async () => {
      const board = await closedBy(
        `notice-counts-${size.width}x${size.height}`,
        size.width,
        size.height,
        size.reason,
      );
      const found = await board.page.evaluate(() => {
        const visibleCounts = [
          ...document.querySelectorAll(".as-notice-short, .as-notice-long"),
        ].find((node) => getComputedStyle(node).display !== "none") as HTMLElement;
        const text = document.querySelector('[data-shell="notice"]') as HTMLElement;
        const bar = document.querySelector('[data-shell="closing-bar"]') as HTMLElement;
        const counts = visibleCounts.getBoundingClientRect();
        const clip = text.getBoundingClientRect();
        const firstLine = (visibleCounts.getClientRects()[0] as DOMRect).bottom;
        return {
          top: counts.top,
          firstLineBottom: firstLine,
          clipTop: clip.top,
          clipBottom: clip.bottom,
          barTop: bar.getBoundingClientRect().top,
        };
      });
      expect(found.top).toBeGreaterThanOrEqual(found.clipTop - 0.5);
      expect(found.firstLineBottom).toBeLessThanOrEqual(found.clipBottom + 0.5);
      expect(found.firstLineBottom).toBeLessThanOrEqual(found.barTop + 0.5);
      await board.close();
    });
  }
});

/** The contract's greatest reason: 500 characters (page-contract.md, "close"). */
const GREATEST_REASON =
  `${"I have what I need to write the requirements and the plan. ".repeat(9)}Done here.`.slice(
    0,
    500,
  );

/** Where the controls that must not move are, or null where one is not shown. */
const placesOf = (board: Board) =>
  board.page.evaluate(() =>
    Object.fromEntries(
      ["decline", "postpone", "send", "send-all", "view", "help", "close", "chat-toggle"].map(
        (name) => {
          const node = document.querySelector<HTMLElement>(`[data-shell="${name}"]`);
          const r = node?.getBoundingClientRect();
          return [
            name,
            r === undefined || r.width === 0 ? null : [r.x, r.y, r.width, r.height].map(Math.round),
          ];
        },
      ),
    ),
  );

describe("the reason of the greatest length (Issue #81)", () => {
  for (const size of [
    { width: 700, height: 520, reason: GREATEST_REASON },
    { width: 1280, height: 800, reason: GREATEST_REASON },
    // One word of 500 wide letters, which no space breaks.
    { width: 700, height: 520, reason: "W".repeat(500) },
  ]) {
    test(`at ${size.width}x${size.height}${size.reason === GREATEST_REASON ? "" : ", one unbroken word,"} keeps three lines, the counts and both buttons in view, and moves no control`, async () => {
      const short = await closedBy(`notice-gr-short-${size.width}`, size.width, size.height);
      const before = await placesOf(short);
      await short.close();

      const board = await closedBy(
        `notice-gr-${size.width}-${size.reason.length}-${size.reason[0]}`,
        size.width,
        size.height,
        size.reason,
      );
      const found = await board.page.evaluate(() => {
        const rect = (selector: string) =>
          (document.querySelector(selector) as HTMLElement).getBoundingClientRect();
        const text = document.querySelector('[data-shell="notice"]') as HTMLElement;
        const reason = document.querySelector(".as-notice-reason") as HTMLElement;
        const box = rect('[data-shell="notice-box"]');
        const clip = text.getBoundingClientRect();
        const counts = [...document.querySelectorAll(".as-notice-long, .as-notice-short")].find(
          (node) => getComputedStyle(node).display !== "none",
        ) as HTMLElement;
        const lastLine = [...counts.getClientRects()].at(-1) as DOMRect;
        const within = (node: DOMRect, outer: DOMRect) =>
          node.height > 0 &&
          node.top >= outer.top - 0.5 &&
          node.bottom <= outer.bottom + 0.5 &&
          node.left >= outer.left - 0.5 &&
          node.right <= outer.right + 0.5;
        return {
          lines:
            reason.getBoundingClientRect().height /
            Number.parseFloat(getComputedStyle(reason).lineHeight),
          cut: reason.scrollHeight > reason.clientHeight + 1,
          bdi: reason.querySelector("bdi")?.textContent?.length,
          quote: getComputedStyle(reason, "::before").content,
          countsWhole:
            within(counts.getBoundingClientRect(), clip) && lastLine.bottom <= clip.bottom + 0.5,
          noScroll: text.scrollHeight <= text.clientHeight + 1,
          keep: within(rect('[data-shell="closing-keep"]'), box),
          now: within(rect('[data-shell="closing-now"]'), box),
          countdown: within(rect('[data-shell="closing-countdown"]'), box),
          inWindow: box.bottom <= innerHeight + 0.5 && box.top >= 0,
        };
      });
      expect(found.lines).toBeLessThanOrEqual(3.05);
      expect(found.lines).toBeGreaterThan(1.5);
      expect(found.cut).toBe(true);
      expect(found.bdi).toBe(size.reason.length);
      expect(found.quote).not.toBe("none");
      expect(found.countsWhole).toBe(true);
      expect(found.noScroll).toBe(true);
      expect(found.keep).toBe(true);
      expect(found.now).toBe(true);
      expect(found.countdown).toBe(true);
      expect(found.inWindow).toBe(true);
      expect(await placesOf(board)).toEqual(before);
      await board.close();
    });
  }
});

describe("a board that has ended", () => {
  test("says why and that the tab can close, in the notice's own note, with no agent status", async () => {
    const board = await Board.open(world, await newAsk(world, "ended-note"));
    board.tell({ version: BOARD_PROTOCOL_VERSION, type: "discarded", reason: "session-exit" });
    await until(
      async () => (await board.part("root").getAttribute("data-ended")) === "discarded",
      "the board to end",
    );
    const note = board.part("ended");
    expect(await note.getAttribute("class")).toBe("as-notice as-ended-note");
    expect(await note.getAttribute("role")).toBe("alert");
    expect(await note.textContent()).toBe(
      "This session is over: the agent's session ended or it was left too long. Unsent answers are lost; the agent can ask again. You can close this tab.",
    );
    const margin = await note.evaluate((node) => getComputedStyle(node).marginLeft);
    expect(Number.parseFloat(margin)).toBeGreaterThan(0);
    // No status of the agent is drawn, and none is announced: a live region that is not shown is silent.
    const silent = await board.page.evaluate(() =>
      ["status", "chat-status", "progress"].map((name) => {
        const node = document.querySelector(`[data-shell="${name}"]`) as HTMLElement;
        return node.getClientRects().length === 0 || getComputedStyle(node).display === "none";
      }),
    );
    expect(silent).toEqual([true, true, true]);
    await board.close();
  });
});
