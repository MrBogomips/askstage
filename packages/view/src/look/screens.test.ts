import { describe, expect, test } from "bun:test";
import { ACTIVATION, BOARD_ENTRANCE, CLOSING, endOf } from "./schedule.ts";
import { type ClosingOptions, motionOn, showActivation, showClosing } from "./screens.ts";
import { type FakeElem, fakeClock, fakeDoc } from "./testing/fake.ts";
import { MAX_STOPS } from "./way.ts";

const setup = () => {
  const doc = fakeDoc();
  const clock = fakeClock();
  const board = doc.createElement("div") as FakeElem;
  doc.body.append(board);
  return { doc, clock, board, env: { doc, clock }, host: doc.body };
};

const screenIn = (host: FakeElem): FakeElem | undefined => host.all("as-brand")[0];

describe("motion is on only when the setting and the system both allow it (#4)", () => {
  test.each([
    [true, false, true],
    [true, true, false],
    [false, false, false],
    [false, true, false],
  ])("animation %p, reduced motion %p: %p", (animation, reduced, expected) => {
    expect(motionOn(animation, reduced)).toBe(expected);
  });
});

describe("the activation screen", () => {
  const TOTAL = ACTIVATION.liftAt + ACTIVATION.lift;

  test("it shows the mark, the wordmark, the band and the prompt", () => {
    const { env, host } = setup();
    showActivation(env, host, { questions: 5, animate: true });
    const screen = screenIn(host) as FakeElem;
    expect(screen.attributes.get("data-screen")).toBe("activation");
    expect(screen.attributes.get("data-phase")).toBe("run");
    const mark = screen.one("as-mark-logo");
    expect(mark.attributes.get("viewBox")).toBe("0 0 96 96");
    expect(mark.attributes.get("aria-hidden")).toBe("true");
    expect(mark.children.map((shape) => (shape as FakeElem).attributes.get("class"))).toEqual([
      "as-mark-square",
      "as-mark-circle",
      "as-mark-quarter",
    ]);
    expect(screen.one("as-display").text()).toBe("AskStage");
    expect(screen.one("as-display").children.map((part) => (part as FakeElem).text())).toEqual([
      "Ask",
      "Stage",
    ]);
    expect(screen.one("as-band").children).toHaveLength(3);
    expect(screen.one("as-visually-hidden").text()).toBe(
      "~/askstage $ 5 questions from your agent",
    );
  });

  test.each([
    [1, "1 question from your agent"],
    [2, "2 questions from your agent"],
    [0, "0 questions from your agent"],
  ])("%i: the prompt says %p", (questions, line) => {
    const { env, host, clock } = setup();
    showActivation(env, host, { questions, animate: true });
    clock.advance(ACTIVATION.prompt.delay + ACTIVATION.prompt.duration + 20);
    expect((screenIn(host) as FakeElem).one("as-typed").text()).toBe(line);
  });

  test("the prompt is typed between its two times", () => {
    const { env, host, clock } = setup();
    showActivation(env, host, { questions: 5, animate: true });
    const typed = (screenIn(host) as FakeElem).one("as-typed");
    clock.advance(ACTIVATION.prompt.delay);
    expect(typed.text()).toBe("");
    clock.advance(ACTIVATION.prompt.duration / 2);
    expect(typed.text().length).toBeGreaterThan(0);
    expect(typed.text().length).toBeLessThan("5 questions from your agent".length);
  });

  test("it lifts at its time, the board enters, and it is gone within 2.35 s", async () => {
    const { env, host, clock, board } = setup();
    let lifted = 0;
    const screen = showActivation(env, host, {
      questions: 5,
      animate: true,
      board,
      onLift: () => lifted++,
    });
    // The board is inert from the first moment (T-4): nothing under the screen takes a click.
    expect(board.attributes.has("inert")).toBe(true);
    clock.advance(ACTIVATION.liftAt - 1);
    expect(screenIn(host)?.attributes.get("data-phase")).toBe("run");
    expect(lifted).toBe(0);
    clock.advance(1);
    expect(screenIn(host)?.attributes.get("data-phase")).toBe("lift");
    // While it lifts, the screen still takes the clicks on it and the board stays inert.
    expect(screenIn(host)?.attributes.has("inert")).toBe(false);
    expect(board.attributes.has("inert")).toBe(true);
    expect(board.attributes.has("data-entering")).toBe(true);
    expect(lifted).toBe(0);
    clock.advance(ACTIVATION.lift);
    expect(screenIn(host)).toBeUndefined();
    expect(board.attributes.has("inert")).toBe(false);
    expect(lifted).toBe(1);
    expect(clock.now()).toBe(TOTAL);
    expect(TOTAL).toBeLessThanOrEqual(2350);
    await screen.done;
    clock.advance(endOf(BOARD_ENTRANCE));
    expect(board.attributes.has("data-entering")).toBe(false);
    expect(clock.pending()).toBe(0);
  });

  test.each(["keydown", "pointerdown"])("a %s lifts it at once, and only once", (type) => {
    const { env, host, clock, doc } = setup();
    let lifted = 0;
    showActivation(env, host, { questions: 5, animate: true, onLift: () => lifted++ });
    const screen = screenIn(host) as FakeElem;
    clock.advance(200);
    (type === "keydown" ? doc : screen).fire(type);
    expect(screen.attributes.get("data-phase")).toBe("lift");
    expect(lifted).toBe(0);
    doc.fire("keydown");
    screen.fire("pointerdown");
    clock.advance(ACTIVATION.liftAt);
    expect(lifted).toBe(1);
    expect(screenIn(host)).toBeUndefined();
    expect(clock.now()).toBeLessThan(TOTAL);
    expect(doc.listeners.get("keydown")?.size).toBe(0);
    expect(clock.pending()).toBe(0);
  });

  test("skip() lifts it; remove() takes it away at once", () => {
    const first = setup();
    const lifted = showActivation(first.env, first.host, { questions: 1, animate: true });
    lifted.skip();
    expect(screenIn(first.host)?.attributes.get("data-phase")).toBe("lift");
    const second = setup();
    showActivation(second.env, second.host, { questions: 1, animate: true }).remove();
    expect(screenIn(second.host)).toBeUndefined();
    expect(second.clock.pending()).toBe(0);
    expect(second.doc.listeners.get("keydown")?.size).toBe(0);
  });

  test("skip() while it runs lifts it at the lift's own time, leaving focus to onLift once", () => {
    const { env, host, clock, board } = setup();
    let lifted = 0;
    const screen = showActivation(env, host, {
      questions: 2,
      animate: true,
      board,
      onLift: () => lifted++,
    });
    clock.advance(300);
    screen.skip();
    screen.skip();
    expect(screenIn(host)?.attributes.get("data-phase")).toBe("lift");
    expect(board.attributes.has("inert")).toBe(true);
    expect(lifted).toBe(0);
    clock.advance(ACTIVATION.lift - 1);
    expect(lifted).toBe(0);
    clock.advance(1);
    expect(screenIn(host)).toBeUndefined();
    expect(board.attributes.has("inert")).toBe(false);
    expect(lifted).toBe(1);
    // The time it was due to lift at passes: nothing more happens.
    clock.advance(ACTIVATION.liftAt);
    expect(lifted).toBe(1);
    expect(clock.pending()).toBe(0);
  });

  test("skip() after it lifted by itself changes nothing", () => {
    const { env, host, clock, board } = setup();
    let lifted = 0;
    const screen = showActivation(env, host, {
      questions: 2,
      animate: true,
      board,
      onLift: () => lifted++,
    });
    clock.advance(ACTIVATION.liftAt);
    clock.advance(ACTIVATION.lift);
    expect(lifted).toBe(1);
    screen.skip();
    clock.advance(ACTIVATION.lift);
    expect(lifted).toBe(1);
    expect(screenIn(host)).toBeUndefined();
    expect(clock.pending()).toBe(0);
  });

  test("after remove() nothing lifts: no call, no entrance of the board, no timer", async () => {
    const { env, host, clock, board, doc } = setup();
    let lifted = 0;
    const screen = showActivation(env, host, {
      questions: 1,
      animate: true,
      board,
      onLift: () => lifted++,
    });
    screen.remove();
    screen.skip();
    doc.fire("keydown");
    await screen.done;
    expect(lifted).toBe(0);
    expect(board.attributes.has("inert")).toBe(false);
    expect(board.attributes.has("data-entering")).toBe(false);
    expect(clock.pending()).toBe(0);
  });

  test("without motion it is not shown: the board is there at once", async () => {
    const { env, host, clock, board } = setup();
    let lifted = 0;
    const screen = showActivation(env, host, {
      questions: 5,
      animate: false,
      board,
      onLift: () => lifted++,
    });
    expect(screenIn(host)).toBeUndefined();
    expect(lifted).toBe(1);
    expect(board.attributes.has("data-entering")).toBe(false);
    expect(clock.pending()).toBe(0);
    await screen.done;
    screen.skip();
    screen.remove();
    expect(lifted).toBe(1);
  });
});

describe("the closing screen", () => {
  const options = (extra: Partial<ClosingOptions> = {}): ClosingOptions => ({
    reason: "Your agent has what it needs and is back at work.",
    figures: { answers: 3, pages: 2, minutes: 12 },
    links: { star: "https://github.com/MrBogomips/askstage", docs: "https://example.org/docs" },
    onFeedback: () => {},
    onBug: () => {},
    animate: true,
    ...extra,
  });
  const figuresOf = (screen: FakeElem): string[] =>
    screen.all("as-figure-value").map((value) => value.text());

  test("it says that's a wrap, why, the three figures, the tagline, the four actions and the signed line", () => {
    const { env, host } = setup();
    showClosing(env, host, options());
    const screen = screenIn(host) as FakeElem;
    expect(screen.attributes.get("data-screen")).toBe("closing");
    expect(screen.one("as-headline").text()).toBe("That’s a wrap.");
    expect(screen.one("as-reason").text()).toBe(
      "Your agent has what it needs and is back at work.",
    );
    expect(screen.all("as-figure").map((figure) => figure.one("as-brand-label").text())).toEqual([
      "answers sent",
      "pages built for you",
      "minutes, start to finish",
    ]);
    expect(screen.one("as-tagline").text()).toBe(
      "AskStage is the stage where your coding agent asks, and you decide. Local, open source, yours.",
    );
    const links = screen.all("as-brand-link");
    expect(links.map((link) => link.text())).toEqual([
      "Star it on GitHub ↗",
      "Read the docs ↗",
      "Give feedback",
      "Report a bug",
    ]);
    expect(links.map((link) => link.tag)).toEqual(["a", "a", "button", "button"]);
    expect(links[0]?.attributes.get("data-variant")).toBe("primary");
    expect(links[0]?.attributes.get("href")).toBe("https://github.com/MrBogomips/askstage");
    expect(links[1]?.attributes.get("rel")).toBe("noopener noreferrer");
    expect(links[2]?.attributes.get("type")).toBe("button");
    expect(screen.one("as-signed").text()).toBe(
      "~/mrbogomips $ Made with LOVE for the next generation of builders!",
    );
  });

  test("it signs with the name above the headline, and the line follows the reason", () => {
    const { env, host } = setup();
    showClosing(env, host, options());
    const box = (screenIn(host) as FakeElem).children[0] as FakeElem;
    const order = box.children.map((child) => (child as FakeElem).attributes.get("class"));
    expect(order.slice(0, 5)).toEqual([
      "as-brand-name",
      "as-headline",
      "as-reason",
      "as-way",
      "as-figures",
    ]);
    expect((box.children[0] as FakeElem).text()).toBe("AskStage");
  });

  test.each([
    [0, 0],
    [1, 1],
    [5, 5],
    [MAX_STOPS, MAX_STOPS],
    [100000, MAX_STOPS],
  ])("for %i answers the line has %i stops, then its end with the one dot", (answers, stops) => {
    const { env, host } = setup();
    showClosing(env, host, options({ animate: false, figures: { answers, pages: 2, minutes: 1 } }));
    const drawing = (screenIn(host) as FakeElem).one("as-way");
    expect(drawing.attributes.get("aria-hidden")).toBe("true");
    const rings = drawing.all("as-way-stop");
    expect(rings).toHaveLength(stops);
    expect(rings.some((ring) => ring.attributes.has("data-ahead"))).toBe(false);
    const [dot, end] = [drawing.one("as-way-dot"), drawing.one("as-way-end")];
    expect(dot.attributes.get("cx")).toBe(end.attributes.get("cx") as string);
    expect(dot.attributes.get("cy")).toBe(end.attributes.get("cy") as string);
  });

  test("the answers count one at each stop the dot leaves behind", () => {
    const { env, host, clock } = setup();
    showClosing(env, host, options({ figures: { answers: 5, pages: 2, minutes: 12 } }));
    const screen = screenIn(host) as FakeElem;
    const seen = new Set<number>();
    for (let at = 0; at <= 1700; at += 16) {
      const passed = screen
        .all("as-way-stop")
        .filter((ring) => !ring.attributes.has("data-ahead")).length;
      expect(figuresOf(screen)[0]).toBe(String(passed));
      seen.add(passed);
      clock.advance(16);
    }
    expect([...seen]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test.each([
    [
      { answers: 1, pages: 1, minutes: 1 },
      ["answer sent", "page built for you", "minute, start to finish"],
    ],
    [
      { answers: 0, pages: 2, minutes: 12 },
      ["answers sent", "pages built for you", "minutes, start to finish"],
    ],
    [
      { answers: 1, pages: 3, minutes: 1.9 },
      ["answer sent", "pages built for you", "minute, start to finish"],
    ],
  ])("each label is singular for the figure 1, counting up or not: %p", (figures, labels) => {
    for (const animate of [true, false]) {
      const { env, host } = setup();
      showClosing(env, host, options({ figures, animate }));
      const screen = screenIn(host) as FakeElem;
      expect(screen.all("as-figure").map((f) => f.one("as-brand-label").text())).toEqual(labels);
    }
  });

  test("the reason is text, whatever it holds", () => {
    const { env, host } = setup();
    showClosing(env, host, options({ reason: "<img src=x onerror=alert(1)>" }));
    const reason = (screenIn(host) as FakeElem).one("as-reason");
    expect(reason.children).toEqual(["<img src=x onerror=alert(1)>"]);
  });

  test("the two buttons call the shell; the screen takes focus", () => {
    const { env, host } = setup();
    const calls: string[] = [];
    showClosing(
      env,
      host,
      options({ onFeedback: () => calls.push("feedback"), onBug: () => calls.push("bug") }),
    );
    const screen = screenIn(host) as FakeElem;
    const [, , feedback, bug] = screen.all("as-brand-link");
    feedback?.fire("click");
    bug?.fire("click");
    expect(calls).toEqual(["feedback", "bug"]);
    expect(screen.focused).toBe(1);
    expect(screen.attributes.get("tabindex")).toBe("-1");
  });

  test("the figures count up from 0 and the entrance is over in under 2 s", async () => {
    const { env, host, clock } = setup();
    const closing = showClosing(
      env,
      host,
      options({ figures: { answers: 3, pages: 2, minutes: 100000 } }),
    );
    const screen = screenIn(host) as FakeElem;
    expect(screen.attributes.get("data-phase")).toBe("run");
    expect(figuresOf(screen)).toEqual(["0", "0", "0"]);
    clock.advance(CLOSING.travel.delay + CLOSING.travel.duration / 2);
    expect(Number(figuresOf(screen)[2])).toBeGreaterThan(0);
    expect(Number(figuresOf(screen)[2])).toBeLessThan(100000);
    clock.advance(CLOSING.travel.duration / 2 + 16);
    expect(figuresOf(screen)).toEqual(["3", "2", "100000"]);
    clock.advance(16);
    await closing.done;
    expect(clock.pending()).toBe(0);
    expect(clock.now()).toBeLessThan(2000);
    // What a screen reader gets never counts: the final value, once.
    expect(screen.all("as-figure").map((f) => f.one("as-visually-hidden").text())).toEqual([
      "3",
      "2",
      "100000",
    ]);
    expect(screenIn(host)).toBe(screen);
  });

  test("without motion it is whole at once, the figures at their values", async () => {
    const { env, host, clock } = setup();
    const closing = showClosing(env, host, options({ animate: false }));
    const screen = screenIn(host) as FakeElem;
    expect(screen.attributes.get("data-phase")).toBe("still");
    expect(figuresOf(screen)).toEqual(["3", "2", "12"]);
    expect(clock.pending()).toBe(0);
    await closing.done;
  });

  test("the board behind it is inert while it shows, and usable again after remove()", () => {
    const { env, host, board } = setup();
    const closing = showClosing(env, host, { ...options(), behind: [board] });
    expect(board.attributes.get("inert")).toBe("");
    closing.remove();
    expect(board.attributes.has("inert")).toBe(false);
  });

  test("remove() takes it away, stops the count and settles done", async () => {
    const { env, host, clock } = setup();
    const closing = showClosing(env, host, options());
    clock.advance(CLOSING.travel.delay + 50);
    closing.remove();
    await closing.done;
    expect(screenIn(host)).toBeUndefined();
    expect(clock.pending()).toBe(0);
  });

  test.each([
    "http://github.com/x",
    "javascript:alert(1)",
    "//evil.example",
    "data:text/html,x",
    "",
    " https://x",
  ])("a link that is not https is refused: %p", (href) => {
    const { env, host } = setup();
    expect(() => showClosing(env, host, options({ links: { star: href, docs: href } }))).toThrow(
      TypeError,
    );
    expect(screenIn(host)).toBeUndefined();
  });

  test.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "a figure of %p shows as a whole number, never under 0",
    (bad) => {
      const { env, host } = setup();
      showClosing(
        env,
        host,
        options({ animate: false, figures: { answers: bad, pages: 2, minutes: 1 } }),
      );
      expect(figuresOf(screenIn(host) as FakeElem)[0]).toBe(bad === 1.5 ? "1" : "0");
    },
  );
});
