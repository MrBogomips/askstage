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
  "as-wall": ["from", "clip-path: inset(0 100% 0 0)"],
  "as-fade": ["from", "opacity: 0"],
  "as-enter-left": ["from", "opacity: 0", "transform: translateX(-32px)"],
  "as-enter-right": ["from", "opacity: 0", "transform: translateX(32px)"],
  "as-enter-up": ["from", "opacity: 0", "transform: translateY(24px)"],
  "as-pulse": ["50%", "opacity: 0.3"],
};

const MARK: readonly Omit<Step, "delay">[] = [
  { selector: ".as-mark-square", keyframes: "as-from-left", duration: 450 },
  { selector: ".as-mark-circle", keyframes: "as-from-top", duration: 450 },
  { selector: ".as-mark-quarter", keyframes: "as-from-right", duration: 450 },
];
const MARK_STAGGER = 70;
const markFrom = (start: number): Step[] =>
  MARK.map((shape, index) => ({ ...shape, delay: start + index * MARK_STAGGER }));

/** The activation screen: its parts arrive, it holds, then it lifts. 2.35 s in all. */
export const ACTIVATION = {
  steps: [
    ...markFrom(0),
    { selector: ".as-display", keyframes: "as-rise", delay: 260, duration: 450 },
    { selector: ".as-band", keyframes: "as-draw", delay: 420, duration: 450 },
    { selector: ".as-prompt", keyframes: "as-fade", delay: 600, duration: 150 },
  ] as readonly Step[],
  /** The prompt is typed by a timer, a whole character at a time. */
  prompt: { delay: 650, duration: 550 },
  liftAt: 1900,
  lift: 450,
} as const;

/**
 * The closing screen: its wall opens over the board from the left, every word on it already in place,
 * and the dot writes the line to its end. 1.7 s in all.
 */
export const CLOSING = {
  steps: [{ selector: "", keyframes: "as-wall", delay: 0, duration: 300 }] as readonly Step[],
  /** The dot's way, by a timer; the figures count with it, in the same time whatever their value. */
  travel: { delay: 250, duration: 1450 },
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

/** When the last of some steps ends. */
export const endOf = (steps: readonly Step[]): number =>
  Math.max(0, ...steps.map((step) => step.delay + step.duration));

const progress = (elapsed: number, duration: number): number =>
  duration <= 0 ? 1 : Math.min(1, Math.max(0, elapsed / duration));

/** How far along its line the dot is, from 0 to 1: it sets off and arrives gently. */
export const travelledAt = (elapsed: number, duration: number): number => {
  const share = progress(elapsed, duration);
  return share * share * (3 - 2 * share);
};

/** The figure to show when `share` of the way is behind: whole, and its value only at the end. */
export const countAt = (value: number, share: number): number =>
  share >= 1 ? value : Math.floor(value * Math.max(0, share));

/** The part of `text` typed `elapsed` ms in: whole characters, all of them at the end. */
export const typedAt = (text: string, elapsed: number, duration: number): string => {
  const characters = [...text];
  const shown = Math.floor(characters.length * progress(elapsed, duration));
  return characters.slice(0, shown).join("");
};
