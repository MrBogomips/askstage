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
  "as-wall": ["from", "clip-path: inset(0 100% 0 0)"],
  "as-fade": ["from", "opacity: 0"],
  "as-enter-left": ["from", "opacity: 0", "transform: translateX(-32px)"],
  "as-enter-right": ["from", "opacity: 0", "transform: translateX(32px)"],
  "as-enter-up": ["from", "opacity: 0", "transform: translateY(24px)"],
  "as-pulse": ["50%", "opacity: 0.3"],
};

/**
 * The activation screen: the dot writes the question mark and falls under it, the screen holds, then it
 * lifts. 2.35 s in all.
 */
export const ACTIVATION = {
  /** The dot's way along the line, then its fall, by timers. */
  write: { delay: 100, duration: 1100 },
  fall: { delay: 1200, duration: 250 },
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

/** How far the dot has fallen, from 0 to 1: faster and faster. */
export const fallenAt = (elapsed: number, duration: number): number =>
  progress(elapsed, duration) ** 2;

/** The figure to show when `share` of the way is behind: whole, and its value only at the end. */
export const countAt = (value: number, share: number): number =>
  share >= 1 ? value : Math.floor(value * Math.max(0, share));
