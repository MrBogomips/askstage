// The brand screens: the activation screen and the closing screen (DESIGN.md, sections 4 and 5).
// They are built as elements with text, never from markup, and timed by schedule.ts.

import { type Clock, type Doc, type Elem, el, svg } from "./dom.ts";
import {
  ACTIVATION,
  BOARD_ENTRANCE,
  CLOSING,
  countAt,
  endOf,
  travelledAt,
  typedAt,
} from "./schedule.ts";
import { answersAt, way } from "./way.ts";

export type Env = { readonly doc: Doc; readonly clock: Clock };

export type Screen = {
  /** Settles when the screen's entrance is over: for the activation, when it is gone. */
  readonly done: Promise<void>;
  /** The activation lifts at once; the closing screen has nothing to skip. */
  skip(): void;
  /** Takes the screen away at once and stops its timers. */
  remove(): void;
};

/** Motion runs only when the `animation` setting is on and the system does not ask for less (#4). */
export const motionOn = (animation: boolean, reducedMotion: boolean): boolean =>
  animation && !reducedMotion;

// A screen's timers and frames, so that leaving it stops all of them.
const scheduler = (clock: Clock) => {
  const timers = new Set<unknown>();
  const frames = new Set<unknown>();
  const after = (ms: number, run: () => void): void => {
    const handle = clock.setTimeout(() => {
      timers.delete(handle);
      run();
    }, ms);
    timers.add(handle);
  };
  // Calls `draw` with the time since now on every frame, until `duration` has passed.
  const during = (duration: number, draw: (elapsed: number) => void): void => {
    const start = clock.now();
    const frame = (): void => {
      const elapsed = clock.now() - start;
      draw(elapsed);
      if (elapsed >= duration) return;
      const handle = clock.requestAnimationFrame(() => {
        frames.delete(handle);
        frame();
      });
      frames.add(handle);
    };
    frame();
  };
  const stop = (): void => {
    for (const handle of timers) clock.clearTimeout(handle);
    for (const handle of frames) clock.cancelAnimationFrame(handle);
    timers.clear();
    frames.clear();
  };
  return { after, during, stop };
};

/** The mark: a square bottom-left, a circle top-right, a quarter circle bottom-right, in 96. */
export const mark = (doc: Doc): Elem =>
  svg(
    doc,
    "svg",
    { class: "as-mark-logo", viewBox: "0 0 96 96", "aria-hidden": "true", focusable: "false" },
    svg(doc, "rect", { class: "as-mark-square", x: "0", y: "40", width: "56", height: "56" }),
    svg(doc, "circle", { class: "as-mark-circle", cx: "68", cy: "28", r: "28" }),
    svg(doc, "path", { class: "as-mark-quarter", d: "M96 40V96H40A56 56 0 0 1 96 40Z" }),
  );

/** The wordmark: "Ask" light, "Stage" black, no space. */
export const wordmark = (doc: Doc, tag = "span", className = "as-wordmark"): Elem =>
  el(doc, tag, { class: className }, el(doc, "i", {}, "Ask"), el(doc, "b", {}, "Stage"));

/** The product's name as the closing screen writes it: one word, one weight. */
const name = (doc: Doc, tag: string): Elem => el(doc, tag, { class: "as-brand-name" }, "AskStage");

const band = (doc: Doc): Elem =>
  el(
    doc,
    "div",
    { class: "as-band", "aria-hidden": "true" },
    ...[1, 2, 3].map(() => el(doc, "span")),
  );

const brandScreen = (doc: Doc, screen: string, phase: string, ...parts: Elem[]): Elem =>
  el(
    doc,
    "div",
    { class: "as-brand", "data-screen": screen, "data-phase": phase },
    el(doc, "div", { class: "as-brand-box" }, ...parts),
  );

// What moves on screen is hidden from a screen reader, which gets the final text once.
const spoken = (doc: Doc, text: string): Elem =>
  el(doc, "span", { class: "as-visually-hidden" }, text);

export type ActivationOptions = {
  /** How many questions the agent asks. */
  readonly questions: number;
  /** `motionOn(...)`: when false the screen is not shown. */
  readonly animate: boolean;
  /**
   * The board's element. It is inert from the screen's first moment until the screen is gone, so
   * no key and no click reaches a control the screen still covers (threat model, T-4), and it gets
   * `data-entering` for its entrance.
   */
  readonly board?: Elem;
  /** Called once, when the screen is gone and the board is in use: the board takes focus here. */
  readonly onLift?: () => void;
};

const PROMPT_PATH = "~/askstage $ ";
const promptLine = (questions: number): string =>
  `${questions} ${questions === 1 ? "question" : "questions"} from your agent`;

const enterBoard = (clock: Clock, board: Elem | undefined): void => {
  if (!board) return;
  board.setAttribute("data-entering", "");
  clock.setTimeout(() => board.removeAttribute("data-entering"), endOf(BOARD_ENTRANCE));
};

const NOTHING: Screen = { done: Promise.resolve(), skip: () => {}, remove: () => {} };

/** Shows the activation screen over `host`; any key or click lifts it at once. */
export const showActivation = (env: Env, host: Elem, options: ActivationOptions): Screen => {
  if (!options.animate) {
    options.onLift?.();
    return NOTHING;
  }
  const { doc, clock } = env;
  const line = promptLine(options.questions);
  const typed = el(doc, "span", { class: "as-typed" });
  const prompt = el(
    doc,
    "p",
    { class: "as-prompt" },
    spoken(doc, PROMPT_PATH + line),
    el(
      doc,
      "span",
      { "aria-hidden": "true" },
      el(doc, "span", { class: "as-prompt-path" }, PROMPT_PATH),
      typed,
      el(doc, "span", { class: "as-cursor" }),
    ),
  );
  const screen = brandScreen(
    doc,
    "activation",
    "run",
    mark(doc),
    wordmark(doc, "p", "as-display"),
    band(doc),
    prompt,
  );
  const { after, during, stop } = scheduler(clock);
  let lifted = false;
  let gone = false;
  let finish = (): void => {};
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const leave = (): void => {
    gone = true;
    stop();
    doc.removeEventListener("keydown", lift);
    screen.removeEventListener("pointerdown", lift);
    screen.remove();
    options.board?.removeAttribute("inert");
    finish();
  };
  function lift(): void {
    if (lifted || gone) return;
    lifted = true;
    stop();
    doc.removeEventListener("keydown", lift);
    screen.removeEventListener("pointerdown", lift);
    // While it lifts the screen still takes the clicks that land on it, and the board under it
    // stays inert: a second click meant for the screen reaches no control of the board.
    screen.setAttribute("data-phase", "lift");
    enterBoard(clock, options.board);
    after(ACTIVATION.lift, () => {
      leave();
      options.onLift?.();
    });
  }
  doc.addEventListener("keydown", lift);
  screen.addEventListener("pointerdown", lift);
  after(ACTIVATION.prompt.delay, () =>
    during(ACTIVATION.prompt.duration, (elapsed) => {
      typed.textContent = typedAt(line, elapsed, ACTIVATION.prompt.duration);
    }),
  );
  after(ACTIVATION.liftAt, lift);
  options.board?.setAttribute("inert", "");
  host.append(screen);
  return { done, skip: lift, remove: leave };
};

export type ClosingOptions = {
  /** Why the session ended, in one line (EXPERIENCE.md, Closing). */
  readonly reason: string;
  /** The board's elements under the screen: inert while it shows, so no key reaches them unseen. */
  readonly behind?: readonly Elem[];
  /** From the session's event log (D7). */
  readonly figures: { readonly answers: number; readonly pages: number; readonly minutes: number };
  /** Where "Star it on GitHub" and "Read the docs" lead: `https://` addresses. */
  readonly links: { readonly star: string; readonly docs: string };
  readonly onFeedback: () => void;
  readonly onBug: () => void;
  /** `motionOn(...)`: when false the screen is whole at once. */
  readonly animate: boolean;
};

const TAGLINE =
  " is the stage where your coding agent asks, and you decide. Local, open source, yours.";
// Each figure's label, for one and for any other count.
const FIGURE_LABELS = [
  ["answer sent", "answers sent"],
  ["page built for you", "pages built for you"],
  ["minute, start to finish", "minutes, start to finish"],
] as const;
const SIGNED = "~/mrbogomips $ Made with LOVE for the next generation of builders!";

const https = (href: string): string => {
  if (!/^https:\/\/[^\s/]/.test(href))
    throw new TypeError("a link of the closing screen is not an https address");
  return href;
};

const outside = (doc: Doc, href: string, label: string, primary = false): Elem =>
  el(
    doc,
    "a",
    {
      class: "as-brand-link",
      href: https(href),
      target: "_blank",
      rel: "noopener noreferrer",
      ...(primary ? { "data-variant": "primary" } : {}),
    },
    `${label} ↗`,
  );

const action = (doc: Doc, label: string, run: () => void): Elem => {
  const button = el(doc, "button", { class: "as-brand-link", type: "button" }, label);
  button.addEventListener("click", run);
  return button;
};

// A figure is a count: a fraction is cut to its whole part, anything else shows as 0.
const whole = (value: number): number =>
  Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

const figure = (
  doc: Doc,
  value: number,
  label: string,
  start: number,
): { element: Elem; shown: Elem } => {
  const shown = el(doc, "span", { class: "as-figure-value", "aria-hidden": "true" }, String(start));
  const element = el(
    doc,
    "div",
    { class: "as-figure" },
    el(doc, "dt", { class: "as-brand-label" }, label),
    el(doc, "dd", {}, spoken(doc, String(value)), shown),
  );
  return { element, shown };
};

/** Shows the closing screen over `host`. It stays until `remove()`. */
export const showClosing = (env: Env, host: Elem, options: ClosingOptions): Screen => {
  const { doc, clock } = env;
  const { answers, pages, minutes } = options.figures;
  const values = [answers, pages, minutes].map(whole);
  // A label is chosen from the figure's final value, never from the one counting up.
  const labels = FIGURE_LABELS.map(([one, many], index) => (values[index] === 1 ? one : many));
  const figures = values.map((value, index) =>
    figure(doc, value, labels[index] as string, options.animate ? 0 : value),
  );
  const session = way(doc, values[0] as number);
  if (options.animate) session.draw(0);
  const screen = brandScreen(
    doc,
    "closing",
    options.animate ? "run" : "still",
    name(doc, "p"),
    el(doc, "h1", { class: "as-headline" }, "That’s a wrap."),
    el(doc, "p", { class: "as-reason" }, options.reason),
    session.element,
    el(doc, "dl", { class: "as-figures" }, ...figures.map((f) => f.element)),
    el(doc, "p", { class: "as-tagline" }, name(doc, "span"), TAGLINE),
    el(
      doc,
      "div",
      { class: "as-links" },
      outside(doc, options.links.star, "Star it on GitHub", true),
      outside(doc, options.links.docs, "Read the docs"),
      action(doc, "Give feedback", options.onFeedback),
      action(doc, "Report a bug", options.onBug),
    ),
    el(doc, "p", { class: "as-signed" }, SIGNED),
  );
  screen.setAttribute("role", "region");
  screen.setAttribute("aria-label", "Session closed");
  screen.setAttribute("tabindex", "-1");
  const { after, during, stop } = scheduler(clock);
  let finish = (): void => {};
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const behind = options.behind ?? [];
  const remove = (): void => {
    stop();
    screen.remove();
    for (const element of behind) element.removeAttribute("inert");
    finish();
  };
  for (const element of behind) element.setAttribute("inert", "");
  host.append(screen);
  screen.focus?.();
  if (!options.animate) {
    finish();
    return { done, skip: () => {}, remove };
  }
  after(CLOSING.travel.delay, () =>
    during(CLOSING.travel.duration, (elapsed) => {
      const share = travelledAt(elapsed, CLOSING.travel.duration);
      session.draw(share);
      figures.forEach((f, index) => {
        const value = values[index] as number;
        // The answers count at the stops the dot passes, the pages and the minutes along the way.
        f.shown.textContent = String(index === 0 ? answersAt(value, share) : countAt(value, share));
      });
    }),
  );
  after(CLOSING.travel.delay + CLOSING.travel.duration, finish);
  return { done, skip: () => {}, remove };
};
