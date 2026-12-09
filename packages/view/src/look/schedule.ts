// When each thing moves. One table: the motion style sheet (css.ts), the screens' timers
// (screens.ts) and the tests are all made from it. Times are in milliseconds.

export type Step = {
  /** What moves, as a selector under the step's scope. */
  readonly selector: string;
  readonly keyframes: string;
  readonly delay: number;
  readonly duration: number;
};

/** The keyframes, by name. Each animation runs from its keyframe to the element's own style. */
export const KEYFRAMES: Readonly<Record<string, readonly string[]>> = {
  "as-from-left": ["from", "opacity: 0", "transform: translateX(-250%) rotate(-90deg)"],
  "as-from-top": ["from", "opacity: 0", "transform: translateY(-250%) scale(0.3)"],
  "as-from-right": ["from", "opacity: 0", "transform: translateX(250%) rotate(90deg)"],
  "as-rise": ["from", "opacity: 0", "transform: translateY(28px)"],
  "as-draw": ["from", "transform: scaleX(0)"],
  "as-stroke": ["from", "background-size: 0 0.22em"],
  "as-fade": ["from", "opacity: 0"],
  "as-enter-left": ["from", "opacity: 0", "transform: translateX(-32px)"],
  "as-enter-right": ["from", "opacity: 0", "transform: translateX(32px)"],
  "as-enter-up": ["from", "opacity: 0", "transform: translateY(24px)"],
  "as-pulse": ["50%", "opacity: 0.3"],
  /** The answers drawer's tab, when a new answer becomes ready while the drawer is closed. */
  "as-tab-pulse": [
    "50%",
    "box-shadow: 0 0 0 5px color-mix(in srgb, var(--ink-1) 35%, transparent)",
  ],
};

const MARK: readonly Omit<Step, "delay">[] = [
  { selector: ".as-mark-square", keyframes: "as-from-left", duration: 450 },
  { selector: ".as-mark-circle", keyframes: "as-from-top", duration: 450 },
  { selector: ".as-mark-quarter", keyframes: "as-from-right", duration: 450 },
];
const MARK_STAGGER = 70;
const markFrom = (start: number): Step[] =>
  MARK.map((shape, index) => ({ ...shape, delay: start + index * MARK_STAGGER }));

/** The activation screen: its parts arrive, it holds, then it lifts. 1.85 s in all. */
export const ACTIVATION = {
  steps: [
    ...markFrom(0),
    { selector: ".as-display", keyframes: "as-rise", delay: 260, duration: 450 },
    { selector: ".as-band", keyframes: "as-draw", delay: 420, duration: 450 },
    { selector: ".as-prompt", keyframes: "as-fade", delay: 600, duration: 150 },
  ] as readonly Step[],
  /** The prompt is typed by a timer, a whole character at a time. */
  prompt: { delay: 650, duration: 550 },
  liftAt: 1400,
  lift: 450,
} as const;

const FADE = 300;
const PARTS_FROM = FADE + 500;
const PART_STAGGER = 100;
const PARTS = [".as-reason", ".as-figures", ".as-tagline", ".as-links", ".as-signed"];

/** The closing screen: it fades in over the board, then its parts arrive. 1.8 s in all. */
export const CLOSING = {
  steps: [
    { selector: "", keyframes: "as-fade", delay: 0, duration: FADE },
    ...markFrom(FADE),
    { selector: ".as-display", keyframes: "as-rise", delay: FADE + 200, duration: 450 },
    { selector: ".as-band", keyframes: "as-draw", delay: FADE + 350, duration: 450 },
    { selector: ".as-hl", keyframes: "as-stroke", delay: FADE + 500, duration: 450 },
    ...PARTS.map((selector, index) => ({
      selector,
      keyframes: "as-rise",
      delay: PARTS_FROM + index * PART_STAGGER,
      duration: 600,
    })),
  ] as readonly Step[],
  /** The figures count up by a timer, in the same time whatever their value. */
  count: { delay: PARTS_FROM + 2 * PART_STAGGER, duration: 800 },
} as const;

/** The board's entrance, which starts with the lift. */
export const BOARD_ENTRANCE: readonly Step[] = [
  { selector: ".as-rail", keyframes: "as-enter-left", delay: 0, duration: 400 },
  { selector: ".as-strip", keyframes: "as-fade", delay: 0, duration: 400 },
  { selector: ".as-main", keyframes: "as-enter-up", delay: 100, duration: 400 },
  { selector: ".as-chat", keyframes: "as-enter-right", delay: 200, duration: 400 },
];

export const STATUS_PULSE_MS = 1600;
export const HOVER_MS = 150;
/** The answers drawer opens and closes by its height in this time, pushing the page frame. */
export const DRAWER_MS = 200;
/** The tab pulses twice, each pulse this long: 0.9 s in all. */
export const TAB_PULSE_MS = 450;
export const TAB_PULSES = 2;

/** When the last of some steps ends. */
export const endOf = (steps: readonly Step[]): number =>
  Math.max(0, ...steps.map((step) => step.delay + step.duration));

const progress = (elapsed: number, duration: number): number =>
  duration <= 0 ? 1 : Math.min(1, Math.max(0, elapsed / duration));

/** The figure to show `elapsed` ms into a count to `value`: quick at first, slower at the end. */
export const countAt = (value: number, elapsed: number, duration: number): number => {
  const eased = 1 - (1 - progress(elapsed, duration)) ** 3;
  return Math.min(value, Math.round(value * eased));
};

/** The part of `text` typed `elapsed` ms in: whole characters, all of them at the end. */
export const typedAt = (text: string, elapsed: number, duration: number): string => {
  const characters = [...text];
  const shown = Math.floor(characters.length * progress(elapsed, duration));
  return characters.slice(0, shown).join("");
};
