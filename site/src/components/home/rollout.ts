// The first question of the home: a rollout in waves. The sum and the shape of its line, for the build and for the reader's
// hand. The settings and the figures are those of examples/what-if.html, a page that ships with the plugin.
import { route, type Point } from "./svg";

export interface Settings {
  /** Share of the users each wave adds. */
  readonly percent: number;
  /** Hours between two waves. */
  readonly hours: number;
}

export const PERCENT = { min: 10, max: 50, step: 5, start: 20 } as const;
export const HOURS = { min: 2, max: 24, step: 2, start: 18 } as const;
export const START: Settings = { percent: PERCENT.start, hours: HOURS.start };

const DAILY_USERS = 180_000;
const DAY = 24;
/** The longest rollout the settings allow, which the drawing has room for. */
const LONGEST_HOURS = (Math.ceil(100 / PERCENT.min) - 1) * HOURS.max;

export interface Outcome {
  readonly waves: number;
  readonly hours: number;
  readonly days: number;
  /** Users a day who meet a defect that the first wave carries. */
  readonly exposed: number;
}

export function outcomeOf({ percent, hours }: Settings): Outcome {
  const waves = Math.ceil(100 / percent);
  const total = (waves - 1) * hours;
  return { waves, hours: total, days: Math.round((total / DAY) * 10) / 10, exposed: Math.round((DAILY_USERS * percent) / 100) };
}

/** Where the staircase stands in its drawing. */
export interface Field {
  readonly left: number;
  readonly right: number;
  /** The level of nobody, and that of everybody. */
  readonly base: number;
  readonly top: number;
  readonly radius: number;
}

const LEAD = 0.05;

const xOf = ({ left, right }: Field, hours: number): number => {
  const width = right - left;
  return left + width * LEAD + (width * (1 - 2 * LEAD) * hours) / LONGEST_HOURS;
};

/** The corners of the line, from the field's left edge to its right one. The settings may be between two steps, on the way. */
export function stairs(field: Field, { percent, hours }: Settings): Point[] {
  const { left, right, base, top } = field;
  const points: Point[] = [[left, base]];
  let level = base;
  for (let wave = 1; level > top; wave++) {
    const x = xOf(field, (wave - 1) * hours);
    const next = base - ((base - top) * Math.min(100, percent * wave)) / 100;
    points.push([x, level], [x, next]);
    level = next;
  }
  return [...points, [right, top]];
}

export const stairsPath = (field: Field, settings: Settings): string => route(stairs(field, settings), field.radius);

/** One mark a day along the foot of the drawing. */
export const daysOf = (field: Field): readonly { readonly day: number; readonly x: number }[] =>
  Array.from({ length: Math.floor(LONGEST_HOURS / DAY) }, (_, i) => ({ day: i + 1, x: xOf(field, (i + 1) * DAY) }));
