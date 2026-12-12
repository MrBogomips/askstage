// The question list and the page's head on the real board (Issues #78 and #79; EXPERIENCE.md,
// section 1, "Question list" and "Page frame", and section 2; docs/shell-seams.md, section 2): the
// rail's item and the strip's step, the strip that shows the step of the page in view, the page's
// head in one row and the plain question's label. The layout rule's sweep is layout-sweep.browser.ts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES } from "@askstage/contract";
import { Board, startWorld, stopWorld, until, type World } from "./harness.ts";

let world: World;
beforeAll(async () => {
  world = await startWorld();
});
afterAll(async () => {
  await stopWorld(world);
});

const LONG = "A very long answer that no list item can hold on one line of its own";

/** Preferences are kept by the session process: a test that needs Auto asks for it. */
const defaults = (board: Board) =>
  board.request({
    type: "preferences",
    set: {
      theme: "Neutral",
      mode: "system",
      list: "auto",
      animation: "on",
      advance: "off",
      widths: DEFAULT_PREFERENCES.widths,
    },
  });

let count = 0;
const plain = (id: string, title: string, topic?: string, label = "Yes") => ({
  id,
  title,
  ...(topic === undefined ? {} : { topic }),
  plain: { text: "Which?", options: [{ id: "a", label, recommended: true }], free: true },
});

const open = async (
  questions: readonly Record<string, unknown>[],
  width: number,
  height: number,
  pages: readonly Record<string, unknown>[] = [],
) => {
  count += 1;
  const ask = await world.session.ask({ askId: `list-${count}`, title: "List", questions, pages });
  const board = await Board.open(world, ask);
  await defaults(board);
  await board.page.setViewportSize({ width, height });
  return board;
};

const item = (board: Board, id: string) =>
  board.page.locator(`[data-shell="question"][data-question="${id}"]`);

/** The user answers a plain question with its one option. */
const choose = async (board: Board, id: string) => {
  await board.select(id);
  await board.page.click('[data-shell="plain-options"] .as-option');
  await until(async () => board.draftOf(id) !== undefined, `the draft of ${id}`);
};

const box = async (locator: ReturnType<Board["part"]>) => {
  const found = await locator.first().boundingBox();
  if (found === null) throw new Error("no box");
  return found;
};

const sixInOneTopic = () =>
  [1, 2, 3, 4, 5, 6].map((n) => plain(`q${n}`, `Question number ${n} with a long title`, "One"));

describe("a question of the rail", () => {
  test("has its number apart from the title, the state on one line under it, and no state while open", async () => {
    const board = await open(
      [
        plain("open", "Open one", "Delivery"),
        plain("ready", "Ready one", "Delivery"),
        plain("sent", "Sent one", "Planning", LONG),
        plain("later", "Later one", "Planning"),
      ],
      1280,
      800,
    );
    await choose(board, "sent");
    await board.clickSend();
    await until(
      async () => (await item(board, "sent").getAttribute("data-state")) === "sent",
      "sent",
    );
    await choose(board, "ready");
    await board.select("later");
    await board.command("postpone");
    await until(
      async () => (await item(board, "later").getAttribute("data-state")) === "postponed",
      "postponed",
    );

    for (const id of ["open", "ready", "sent", "later"]) {
      const number = await box(item(board, id).locator('[data-shell="question-number"]'));
      const title = await box(item(board, id).locator(".as-q-title"));
      expect(number.x + number.width).toBeLessThanOrEqual(title.x);
      expect(number.y).toBeLessThanOrEqual(title.y + 1);
    }
    expect(await item(board, "open").locator('[data-shell="question-state"]').count()).toBe(0);
    expect(await item(board, "open").textContent()).toBe("1Open one");

    const ready = item(board, "ready").locator('[data-shell="question-state"]');
    expect(await ready.locator(".as-icon").isVisible()).toBe(true);
    const title = await box(item(board, "ready").locator(".as-q-title"));
    expect((await box(ready)).y).toBeGreaterThanOrEqual(title.y + title.height - 1);

    // A sent answer's summary is cut with an ellipsis on one line; the state's words stay whole.
    const words = item(board, "sent").locator(".as-q-words");
    const lineHeight = await words.evaluate((node) =>
      Number.parseFloat(getComputedStyle(node).lineHeight),
    );
    expect((await box(words)).height).toBeLessThan(lineHeight * 1.5);
    expect(await words.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    expect(await words.evaluate((node) => getComputedStyle(node).textOverflow)).toBe("ellipsis");

    // No agent text is a tooltip, and the button's name says number, title and state. The one
    // named control of the list is the shell's own: the control that collapses it (Issue #163).
    expect(
      await board.page
        .locator('[data-shell="list"] [title], [data-shell="list"] [aria-label]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-shell"))),
    ).toEqual(["list-collapse"]);
    expect(await item(board, "ready").ariaSnapshot()).toContain(
      'button "2 Ready one Ready to send"',
    );
    expect(await item(board, "open").ariaSnapshot()).toContain('button "1 Open one"');
    expect(await item(board, "sent").ariaSnapshot()).toContain(
      `button "3 Sent one Sent · ${LONG}"`,
    );
    await board.close();
  });

  test("keeps a topic's count whole and cuts the topic's name", async () => {
    const board = await open(
      [
        plain("a", "A", "A topic with a name too long to fit the narrowest the rail goes to"),
        plain("b", "B", "Short"),
      ],
      1280,
      800,
    );
    await board.part("list-splitter").focus();
    for (let press = 0; press < 8; press += 1) await board.page.keyboard.press("ArrowLeft");
    const head = board.page.locator('[data-shell="topic-head"]').first();
    const count = head.locator('[data-shell="topic-count"]');
    const name = head.locator("bdi");
    const lineHeight = await count.evaluate((node) =>
      Number.parseFloat(getComputedStyle(node).lineHeight),
    );
    expect((await box(count)).height).toBeLessThan(lineHeight * 1.5);
    expect(await name.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    const rail = await box(board.part("list"));
    const counted = await box(count);
    expect(counted.x + counted.width).toBeLessThanOrEqual(rail.x + rail.width);
    expect(await count.textContent()).toBe("0 / 1 sent");
    await board.close();
  });
});

describe("a step of the strip", () => {
  test("keeps the title and the state's icon in a compact row, and the state's words for a screen reader", async () => {
    const board = await open(sixInOneTopic(), 360, 420);
    await choose(board, "q2");
    const step = item(board, "q2");
    const words = step.locator(".as-q-words");
    expect((await box(words)).width).toBeLessThanOrEqual(1);
    expect(await step.locator('[data-shell="question-state"] .as-icon').isVisible()).toBe(true);
    expect(await step.locator(".as-step-title bdi").isVisible()).toBe(true);
    expect(await step.ariaSnapshot()).toContain("Ready to send");
    await board.close();
  });

  test("shows the state's words where the step is wide enough", async () => {
    const board = await open(sixInOneTopic().slice(0, 3), 1280, 800);
    await choose(board, "q2");
    expect(await board.shown("strip")).toBe(true);
    const words = item(board, "q2").locator(".as-q-words");
    expect(await words.isVisible()).toBe(true);
    expect((await box(words)).width).toBeGreaterThan(40);
    await board.close();
  });
});

// The controls at rest: they stay where they are when the strip scrolls.
const CONTROLS = ["send-all", "close"];
const placesOf = async (board: Board) =>
  Object.fromEntries(
    await Promise.all(CONTROLS.map(async (name) => [name, await box(board.part(name))] as const)),
  );

/** The user's own click on a step, without the scrolling Playwright's click does to reach it. */
const pick = (board: Board, id: string) =>
  item(board, id).evaluate((node) => (node as HTMLElement).click());

/**
 * Whether the step is inside the strip's box, read in one turn of the page on the live DOM. The shell
 * draws the strip again when the window crosses 480 px, which replaces its steps: a step that a
 * locator resolved before that is detached when its box is asked for (no box), so the two boxes are
 * never taken through Playwright's round trips. A step that is not there yet is "not inside".
 */
const insideStrip = (board: Board, id: string) =>
  board.page.evaluate((question) => {
    const strip = document
      .querySelector<HTMLElement>('[data-shell="strip"]')
      ?.getBoundingClientRect();
    const step = document
      .querySelector<HTMLElement>(`[data-shell="strip"] [data-question="${question}"]`)
      ?.getBoundingClientRect();
    if (strip === undefined || step === undefined || strip.width === 0 || step.width === 0) {
      return false;
    }
    return (
      step.top >= strip.top - 0.5 &&
      step.bottom <= strip.bottom + 0.5 &&
      step.left >= strip.left - 0.5 &&
      step.right <= strip.right + 0.5
    );
  }, id);

describe("the strip shows the step of the page in view", () => {
  test("selecting the fifth question of a board of several rows brings its step into the strip's box and moves nothing else", async () => {
    const board = await open(sixInOneTopic(), 360, 420);
    expect(await board.shown("strip")).toBe(true);
    const before = await placesOf(board);
    await pick(board, "q5");
    await until(
      async () => (await item(board, "q5").getAttribute("aria-current")) === "true",
      "q5",
    );
    expect(await insideStrip(board, "q5")).toBe(true);
    expect(await placesOf(board)).toEqual(before);
    expect(
      await board.page.evaluate(() => [
        document.scrollingElement?.scrollTop,
        (document.querySelector('[data-shell="main"]') as HTMLElement).scrollTop,
      ]),
    ).toEqual([0, 0]);
    // Back to the first: its step is in view again.
    await pick(board, "q1");
    await until(
      async () => (await item(board, "q1").getAttribute("aria-current")) === "true",
      "q1",
    );
    expect(await insideStrip(board, "q1")).toBe(true);
    await board.close();
  });

  test("a window made smaller keeps the current step in the strip", async () => {
    const board = await open(sixInOneTopic(), 1000, 700);
    expect(await board.shown("strip")).toBe(true);
    await pick(board, "q5");
    await until(
      async () => (await item(board, "q5").getAttribute("aria-current")) === "true",
      "q5",
    );
    await board.page.setViewportSize({ width: 360, height: 420 });
    await until(() => insideStrip(board, "q5"), "the fifth step inside the compact strip");
    await board.close();
  });

  test("never scrolls an element into view: the page's scroll position stays where the board left it", async () => {
    const board = await open(sixInOneTopic(), 360, 420);
    const calls = await board.page.evaluate(() => {
      let seen = 0;
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (...args) {
        seen += 1;
        return original.apply(this, args);
      };
      (window as unknown as { seenScrolls: () => number }).seenScrolls = () => seen;
      return seen;
    });
    expect(calls).toBe(0);
    await pick(board, "q5");
    await until(
      async () => (await item(board, "q5").getAttribute("aria-current")) === "true",
      "q5",
    );
    expect(
      await board.page.evaluate(() =>
        (window as unknown as { seenScrolls: () => number }).seenScrolls(),
      ),
    ).toBe(0);
    await board.close();
  });
});

describe("the page's head, one row", () => {
  const widths = [1920, 1440, 1100, 900, 700, 600, 480, 360];

  test("keeps the file in its own case, the label upper-case, and one row at every width, giving way by the row's own width", async () => {
    const source = await Bun.file(new URL("./pages/probe.html", import.meta.url)).text();
    const file = world.session.writePage("Head.html", source);
    const board = await open(
      [{ id: "p1", title: "One page", topic: "A" }, plain("q2", "Two", "B")],
      1280,
      800,
      [{ file, questions: ["p1"] }],
    );
    await board.pageFrame("p1");
    for (const width of widths) {
      await board.page.setViewportSize({ width, height: 800 });
      await board.page.waitForTimeout(80);
      const state = await board.page.evaluate(() => {
        const head = document.querySelector('[data-shell="page-head"]') as HTMLElement;
        const shown = (selector: string) => {
          const node = head.querySelector(selector) as HTMLElement | null;
          return node !== null && getComputedStyle(node).display !== "none";
        };
        const rect = (node: Element) => node.getBoundingClientRect();
        const kids = [...head.children].filter((c) => getComputedStyle(c).display !== "none");
        return {
          width:
            head.clientWidth -
            Number.parseFloat(getComputedStyle(head).paddingLeft) -
            Number.parseFloat(getComputedStyle(head).paddingRight),
          revision: shown(".as-fh-revision"),
          file: shown(".as-fh-file"),
          cut: (() => {
            const file = head.querySelector(".as-fh-file") as HTMLElement;
            return file.scrollWidth > file.clientWidth;
          })(),
          label: shown(".as-fh-label"),
          questions: shown(".as-fh-questions"),
          long: shown(".as-fh-long"),
          short: shown(".as-fh-short"),
          qlong: shown(".as-fh-qlong"),
          qshort: shown(".as-fh-qshort"),
          sandbox: shown(".as-frame-sandbox"),
          fileCase: getComputedStyle(head.querySelector(".as-fh-file") as Element).textTransform,
          labelCase: getComputedStyle(head.querySelector(".as-fh-label") as Element).textTransform,
          // Every part of the row overlaps every other in height: no part has wrapped under another.
          oneRow:
            Math.max(...kids.map((c) => rect(c).top)) <
            Math.min(...kids.map((c) => rect(c).bottom)),
          overflow: kids
            .filter((c) => !c.classList.contains("as-fh-file"))
            .some((c) => rect(c).right > rect(head).right + 0.5),
        };
      });
      const at = `at ${width} px (head ${state.width})`;
      expect([at, state.fileCase]).toEqual([at, "none"]);
      expect([at, state.labelCase]).toEqual([at, "uppercase"]);
      expect([at, state.oneRow]).toEqual([at, true]);
      expect([at, state.overflow]).toEqual([at, false]);
      expect([at, state.sandbox]).toEqual([at, true]);
      // The ladder (`head-fit.ts`): the words give way before the file is cut, so a cut file means
      // the revision and the words are gone, and the file is never taken away.
      expect([at, state.file]).toEqual([at, true]);
      expect([at, state.sandbox]).toEqual([at, true]);
      if (state.cut) {
        expect([at, [state.revision, state.label, state.questions]]).toEqual([
          at,
          [false, false, false],
        ]);
      }
      expect([at, state.long === state.qlong]).toEqual([at, true]);
      expect([at, state.short === state.qshort]).toEqual([at, true]);
      expect([at, state.long !== state.short || !state.label]).toEqual([at, true]);
    }
    await board.close();
  });

  test("a screen reader hears one of each pair of words", async () => {
    const source = await Bun.file(new URL("./pages/probe.html", import.meta.url)).text();
    const file = world.session.writePage("Head2.html", source);
    const board = await open(
      [{ id: "p1", title: "One page", topic: "A" }, plain("q2", "Two", "B")],
      1280,
      800,
      [{ file, questions: ["p1"] }],
    );
    await board.pageFrame("p1");
    await board.page.setViewportSize({ width: 1700, height: 800 });
    // The zoom group (Issue #155) takes room from the head at 1280 px, so the head was fitted narrow:
    // it is fitted again, on the next frame, once the window is wide.
    await board.page.waitForFunction(
      () => document.querySelector('[data-shell="page-head"]')?.getAttribute("data-fit") === "0",
    );
    const wide = await board.part("page-head").ariaSnapshot();
    expect(wide).toContain("Page by the agent");
    expect(wide).toContain("Question 1");
    expect(wide).not.toContain("Agent page");
    expect(wide).not.toContain("Q 1");
    // Where the head gives way to the short forms (`data-fit` 2), they are heard instead.
    let narrow = "";
    // From 1900 px: the zoom group (Issue #155) leaves the head less room than it had at 1200.
    for (let width = 1900; width >= 320 && narrow === ""; width -= 10) {
      await board.page.setViewportSize({ width, height: 600 });
      await board.page.waitForTimeout(40);
      const fit = await board.part("page-head").getAttribute("data-fit");
      if (fit === "2") narrow = await board.part("page-head").ariaSnapshot();
    }
    expect(narrow).toContain("Agent page");
    expect(narrow).toContain("Q 1");
    expect(narrow).not.toContain("Page by the agent");
    await board.page.setViewportSize({ width: 700, height: 800 });
    await board.page.waitForTimeout(80);
    const sandbox = await box(board.part("page-head").locator(".as-frame-sandbox"));
    const head = await box(board.part("page-head"));
    expect(sandbox.x + sandbox.width).toBeLessThanOrEqual(head.x + head.width);
    await board.close();
  });

  test("the head of a plain question says it is drawn by the shell, and the main area has no title above the page", async () => {
    const board = await open([plain("p1", "Only one")], 1280, 800);
    expect((await board.text("page-head")).replace(/\s+/g, " ")).toContain("Plain question");
    expect(await board.text("page-head")).toContain("drawn by the shell");
    expect(await board.page.locator('[data-shell="main"] h1, [data-shell="main"] h2').count()).toBe(
      0,
    );
    await board.close();
  });
});

describe('the page\'s head once the session is closed (DESIGN.md, section 1, "Read-only")', () => {
  /** What the head shows: each part's text, whether it is whole inside the head, and its order. */
  const headOf = (board: Board) =>
    board.page.evaluate(() => {
      const head = document.querySelector('[data-shell="page-head"]') as HTMLElement;
      const inner =
        head.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(head).paddingRight);
      const parts = [...head.children].filter((node) => getComputedStyle(node).display !== "none");
      return {
        order: parts.map((node) => node.className.split(" ")[0]),
        readOnly: head.querySelector(".as-frame-readonly")?.textContent ?? null,
        shown: [".as-fh-label", ".as-frame-sandbox", ".as-frame-readonly", ".as-fh-questions"].map(
          (selector) => {
            const node = head.querySelector(selector);
            return node !== null && getComputedStyle(node).display !== "none";
          },
        ),
        whole: parts.every((node) => node.getBoundingClientRect().right <= inner + 0.5),
        previous: head.querySelector(".as-frame-readonly")?.previousElementSibling?.className,
        colour: getComputedStyle(head.querySelector(".as-frame-readonly") ?? head).color,
        warn: getComputedStyle(document.documentElement).getPropertyValue("--warn").trim(),
      };
    });

  test("an open board says nothing of it; once the agent closed, the head says Read-only after Sandboxed", async () => {
    const source = await Bun.file(new URL("./pages/probe.html", import.meta.url)).text();
    const file = world.session.writePage("ReadOnly.html", source);
    const board = await open(
      [
        { id: "p1", title: "One", topic: "A" },
        { id: "p2", title: "Two", topic: "A" },
      ],
      // Wide enough for the whole head beside the zoom group (Issue #155), revision included.
      1700,
      800,
      [{ file, questions: ["p1", "p2"] }],
    );
    await board.pageFrame("p1");
    expect((await headOf(board)).readOnly).toBeNull();
    await world.session.update(board.ask.askId, [{ action: "close", reason: "Done." }]);
    await until(async () => (await headOf(board)).readOnly !== null, "Read-only in the head");
    const found = await headOf(board);
    expect(found.readOnly).toBe("Read-only");
    expect(found.previous).toBe("as-frame-sandbox");
    expect(found.order).toEqual([
      "as-fh-label",
      "as-frame-sandbox",
      "as-frame-readonly",
      "as-fh-file",
      "as-fh-meta",
      "as-fh-meta",
    ]);
    await board.close();
  });

  for (const width of [1920, 1100, 700, 600, 360]) {
    test(`it never gives way: at ${width} px wide Sandboxed and Read-only are whole, and where the row has room the label and the question too`, async () => {
      const source = await Bun.file(new URL("./pages/probe.html", import.meta.url)).text();
      const file = world.session.writePage("ReadOnlyWide.html", source);
      const board = await open(
        [
          { id: "p1", title: "One", topic: "A" },
          { id: "p2", title: "Two", topic: "A" },
        ],
        width,
        800,
        [{ file, questions: ["p1", "p2"] }],
      );
      await board.pageFrame("p1");
      await world.session.update(board.ask.askId, [{ action: "close", reason: "Done." }]);
      await until(async () => (await headOf(board)).readOnly !== null, "Read-only in the head");
      await board.page.waitForTimeout(80);
      const found = await headOf(board);
      const at = `at ${width} px`;
      expect([at, found.whole]).toEqual([at, true]);
      expect([at, found.shown.slice(1, 3)]).toEqual([at, [true, true]]);
      if (width >= 1100) expect([at, found.shown]).toEqual([at, [true, true, true, true]]);
      expect([at, found.colour]).toEqual([at, expect.stringMatching(/^rgb/)]);
      await board.close();
    });
  }

  test("with the splitters at their least the main area is 280 px: the row stays one row, Sandboxed whole, and only its end is cut", async () => {
    const source = await Bun.file(new URL("./pages/probe.html", import.meta.url)).text();
    const file = world.session.writePage("ReadOnlyLeast.html", source);
    const board = await open(
      [
        { id: "p1", title: "One", topic: "A" },
        { id: "p2", title: "Two", topic: "B" },
      ],
      700,
      800,
      [{ file, questions: ["p1", "p2"] }],
    );
    await board.pageFrame("p1");
    await board.page.evaluate(() => {
      document.body.style.setProperty("--as-rail-width", "480px");
      document.body.style.setProperty("--as-chat-width", "560px");
    });
    await world.session.update(board.ask.askId, [{ action: "close", reason: "Done." }]);
    await until(async () => (await headOf(board)).readOnly !== null, "Read-only in the head");
    await board.page.waitForTimeout(80);
    const found = await board.page.evaluate(() => {
      const head = document.querySelector('[data-shell="page-head"]') as HTMLElement;
      const inner =
        head.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(head).paddingRight);
      const whole = (selector: string) => {
        const node = head.querySelector(selector) as HTMLElement;
        return node.getBoundingClientRect().right <= inner + 0.5;
      };
      return {
        main: (document.querySelector('[data-shell="main"]') as HTMLElement).getBoundingClientRect()
          .width,
        label: whole(".as-fh-label"),
        sandbox: whole(".as-frame-sandbox"),
        oneRow:
          (head.querySelector(".as-frame-readonly") as HTMLElement).getBoundingClientRect().top <
          (head.querySelector(".as-frame-sandbox") as HTMLElement).getBoundingClientRect().bottom,
        question:
          (head.querySelector(".as-fh-questions") as HTMLElement).getBoundingClientRect().right <=
          inner + 0.5,
      };
    });
    expect(found.main).toBe(280);
    expect([found.sandbox, found.oneRow]).toEqual([true, true]);
    await board.close();
  });

  test("a plain question says it after the label", async () => {
    const board = await open([plain("p1", "Only one")], 1280, 800);
    expect((await headOf(board)).readOnly).toBeNull();
    await world.session.update(board.ask.askId, [{ action: "close", reason: "Done." }]);
    await until(async () => (await headOf(board)).readOnly !== null, "Read-only in the head");
    const found = await headOf(board);
    expect(found.previous).toBe("as-fh-label");
    expect(found.order).toEqual(["as-fh-label", "as-frame-readonly", "as-fh-meta"]);
    expect(found.whole).toBe(true);
    await board.close();
  });
});

describe("the plain question", () => {
  test("tags the recommended option and labels the free answer, which the label finds", async () => {
    const board = await open([plain("p1", "Only one")], 1280, 800);
    expect(await board.text("recommended")).toBe("Recommended");
    const label = board.part("plain-free-label");
    expect(await label.textContent()).toBe("Or write your own answer");
    expect(await label.isVisible()).toBe(true);
    await board.page.getByLabel("Or write your own answer").fill("Something else");
    expect(await board.part("plain-free").inputValue()).toBe("Something else");
    expect(await board.part("plain-free").getAttribute("aria-label")).toBeNull();
    const free = await box(board.part("plain-free"));
    const named = await box(label);
    expect(named.y + named.height).toBeLessThanOrEqual(free.y + 1);
    await board.close();
  });
});
