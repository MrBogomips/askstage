// The drawings of the home, all on the shared line. Solid is what happened, dotted what is not there yet, and the dot is the
// question under way.
import { GHOST } from "@mrbogomips/components/line/drawing";
import { daysOf, stairs, stairsPath, START, type Field } from "./rollout";
import { frame, label, onWall, path, question, ring, route, track, traveller, type Point } from "./svg";
import type { HomeText } from "./text";

/** Further than any window is wide. */
const FAR = 4000;

/* ---------- the opening: a question becomes a page ---------- */

/** The page starts here on a wide screen: the grid of the opening has the same share (home.css). */
const ACROSS = { width: 1320, height: 336, page: 640, level: 300, radius: 14 } as const;
const FIELD_ACROSS: Field = { left: ACROSS.page, right: 1276, base: ACROSS.level, top: 46, radius: ACROSS.radius };
const FIELD_DOWN: Field = { left: 0, right: 326, base: 176, top: 26, radius: 9 };

/** The fields a script redraws, by the name on the drawing. */
export const FIELDS: Readonly<Record<string, Field>> = { across: FIELD_ACROSS, down: FIELD_DOWN };

const footOf = (field: Field, day: string, every: number, y: number): string =>
  daysOf(field).map(({ day: n, x }) => path(`M${x} ${field.base + 8} v7`, "ln ln--hair") + (n % every === 0 || n === 1 ? label(x, y, n === 1 ? `1 ${day}` : String(n), "middle", "fig__t--foot") : "")).join("");

const stairsOf = (field: Field, r: number): string =>
  path(stairsPath(field, START), "ln", "data-stairs") + ring(field.right, field.top, r, "st", "data-end");

/** From under the hook, along the hook's end and the stairs, to the end of the page. */
export const climb = (dot: Point, hook: Point, after: readonly Point[], field: Field, settings = START): string =>
  `M${dot[0]} ${dot[1]} L${hook[0]} ${hook[1]} ${route([hook, ...after, ...stairs(field, settings)], field.radius).replace(/^M/, "L")}`;

const MARK_ACROSS = question(96, ACROSS.level, 1.42);
/** What the dot goes through before the stairs, which a script needs to redraw its way. */
export const CLIMBS: Readonly<Record<string, (settings: typeof START) => string>> = {
  across: (settings) => climb(MARK_ACROSS.dot, MARK_ACROSS.hook.at(-1)!, MARK_ACROSS.on, FIELD_ACROSS, settings),
  down: (settings) => route([[-24, FIELD_DOWN.base], ...stairs(FIELD_DOWN, settings)], FIELD_DOWN.radius),
};

export function openingAcross({ scene, day }: HomeText["opening"]): string {
  const { hook, on, dot } = MARK_ACROSS;
  const { width, height, page, level } = ACROSS;
  const body =
    onWall(way([[-FAR, level], ...hook], [...on, [page, level]], 26)) +
    footOf(FIELD_ACROSS, day, 1, level + 34) +
    path(`M${FIELD_ACROSS.right} ${FIELD_ACROSS.top} H${FAR}`, GHOST) + stairsOf(FIELD_ACROSS, 13) +
    track("climb", CLIMBS.across!(START)) + traveller(dot[0], dot[1], 15);
  return frame(body, { width, height, weight: 9, cls: "only-l open__line", description: scene }).replace("<svg ", '<svg data-field="across" ');
}

/** The question mark, and the way on: dotted until the question is answered. */
const way = (hook: readonly Point[], on: readonly Point[], radius: number): string => {
  const after = route([hook.at(-1)!, ...on], radius);
  return path(after, GHOST) + path(after, "ln ln--butt", "data-answered") + path(route(hook, radius));
};

/** On a narrow screen the question leaves by one edge and comes back in on the page below. */
export function openingLead(): string {
  const mark = question(60, 118, 1.05);
  const [x, y] = mark.hook.at(-1)!;
  const body = way([[-FAR, 118], ...mark.hook], [...mark.on, [FAR, 118]], 20) +
    track("out", `M${mark.dot[0]} ${mark.dot[1]} L${x} ${y} ${route([[x, y], ...mark.on, [1200, 118]], 20).replace(/^M/, "L")}`) +
    traveller(mark.dot[0], mark.dot[1], 12);
  return onWall(body);
}
export const openingLeadFrame = (): string => frame(openingLead(), { width: 390, height: 224, weight: 7, cls: "only-sm open__mark" });

export function openingDown({ scene, day }: HomeText["opening"]): string {
  const f = FIELD_DOWN;
  const body = path(`M-${FAR} ${f.base} H0`) + footOf(f, day, 3, f.base + 30) + stairsOf(f, 9) +
    track("climb", CLIMBS.down!(START)) + traveller(-60, f.base, 10);
  return frame(body, { width: 340, height: 214, weight: 6, cls: "only-sm open__down", description: scene }).replace("<svg ", '<svg data-field="down" ');
}

/* ---------- the flow whose steps cite their source ---------- */

/** The stops of the flow, in the order the page lists them. */
export const STEPS = ["price", "risk", "authorise", "confirm"] as const;
export type Step = (typeof STEPS)[number];
export type Variant = "inline" | "deferred";

interface FlowSize {
  readonly width: number;
  readonly height: number;
  readonly stops: readonly number[];
  readonly level: number;
  readonly low: number;
  readonly r: number;
  readonly radius: number;
  readonly weight: number;
  readonly cls: string;
}
export type FlowSizeName = "wide" | "narrow";
const FLOW: Readonly<Record<FlowSizeName, FlowSize>> = {
  wide: { width: 620, height: 222, stops: [70, 230, 390, 550], level: 60, low: 146, r: 12, radius: 26, weight: 8, cls: "only-ml" },
  narrow: { width: 340, height: 190, stops: [36, 126, 216, 304], level: 50, low: 124, r: 9, radius: 18, weight: 6, cls: "only-s" },
};
const between = (a: number, b: number): number => (a + b) / 2;

/** Where a step stands. In the deferred variant the check leaves the line and runs below it, once the payment is under way. */
export function placeOf(size: FlowSizeName, variant: Variant, step: Step): readonly [number, number] {
  const { stops: [first, second, third, fourth], level, low } = FLOW[size];
  if (variant === "inline") return [FLOW[size].stops[STEPS.indexOf(step)]!, level];
  return step === "risk" ? [between(third!, fourth!), low] : [{ price: first!, authorise: second!, confirm: third! }[step], level];
}

function flowOf(size: FlowSizeName, variant: Variant, names: Readonly<Record<Step, string>>, voided: string): string {
  const { stops, level, low, width, r, radius, weight } = FLOW[size];
  const late = variant === "deferred";
  const [leaves, end] = [late ? between(stops[1]!, stops[2]!) : between(stops[2]!, stops[3]!), width - 20];
  const aside = route([[leaves, level], [leaves, low], [end, low]], radius);
  const branch = late ? path(aside, "ln ln--alt ln--mid") + path(`M${end} ${low - 1.6 * weight} v${3.2 * weight}`, "ln ln--alt ln--mid") : path(aside, GHOST);
  const rings = STEPS.map((step) => {
    const [x, y] = placeOf(size, variant, step);
    const below = late && step === "risk";
    return ring(x, y, r, below ? "st st--alt" : "st", `data-step="${step}"`) + label(x, below ? y + r + 28 : y - r - 16, names[step], "middle", "fig__t--strong");
  }).join("");
  return `<g data-variant-part="${variant}">${branch}${path(`M-${FAR} ${level} H${FAR}`)}${rings}${late ? label(end, low - r - 14, voided, "end") : ""}</g>`;
}

export function flowScene({ scene, steps, voided }: HomeText["evidence"], size: FlowSizeName): string {
  const { width, height, r, weight, cls } = FLOW[size];
  const [x, y] = placeOf(size, "inline", "risk");
  const body = flowOf(size, "inline", steps, voided) + flowOf(size, "deferred", steps, voided) + traveller(x, y, r * 0.75);
  return frame(body, { width, height, weight, cls: `flow__fig ${cls}`, description: scene }).replace("<svg ", `<svg data-size="${size}" `);
}

/* ---------- the message that goes to the agent and comes back as a page ---------- */

export function loopScene({ you, agent, loop }: HomeText["talk"]): string {
  const [left, right, top, middle, low] = [84, 316, 14, 46, 78];
  const way = route([[left, middle], [left, top], [right, top], [right, low], [left, low], [left, middle]], 32);
  const body = path(way) + ring(left, middle, 12) + ring(right, middle, 12) +
    label(left - 26, middle + 5, you, "end", "fig__t--strong") + label(right + 26, middle + 5, agent, "start", "fig__t--strong") +
    track("loop", way) + traveller(left, middle, 9);
  return frame(body, { width: 400, height: 92, weight: 6, cls: "talk__loop", description: loop });
}

/* ---------- three retry policies: a stop for each attempt, a run for each wait ---------- */

const RETRY = { width: 420, height: 46, left: 14, seconds: 90 } as const;

/** `waits` are the seconds before each new attempt. */
export function retryScene(waits: readonly number[]): string {
  const { width, height, left, seconds } = RETRY;
  const scale = (width - 2 * left) / seconds;
  let time = 0;
  const attempts = [0, ...waits.map((wait) => (time += wait))].map((at) => left + at * scale);
  const y = height / 2;
  const last = attempts.at(-1)!;
  return frame(
    path(`M${left} ${y} H${width - left}`, GHOST) + (waits.length ? path(`M${left} ${y} H${last}`) : "") + attempts.map((x) => ring(x, y, 9)).join(""),
    { width, height, weight: 6, cls: "retry__fig" },
  );
}

/* ---------- the session, as the board draws it when it closes ---------- */

export const MAX_ANSWERS = 3;
const SESSION = { across: { width: 1320, height: 252, x: 40, level: 130, scale: 1.18, end: 1240, r: 13 }, down: { width: 350, height: 146, x: 4, level: 70, scale: 0.72, end: 330, r: 8 } } as const;

/** The line with room for each answer: a stop shows once its answer is sent. */
export function sessionScene(size: keyof typeof SESSION, description: string): string {
  const { width, height, x, level, scale, end, r } = SESSION[size];
  const mark = question(x, level, scale);
  const hook = mark.hook.at(-1)!;
  const radius = size === "across" ? 24 : 15;
  const after = route([hook, ...mark.on, [end, level]], radius);
  const stops = Array.from({ length: MAX_ANSWERS }, (_, i) => mark.end + ((end - mark.end) * (i + 1)) / (MAX_ANSWERS + 1));
  const body =
    path(after, GHOST) + path(route([[-FAR, level], ...mark.hook], radius)) + path(after, "ln", 'data-sent-line pathLength="1"') +
    stops.map((at, i) => ring(at, level, r, "st", `data-answer="${i}"`)).join("") +
    ring(end, level, r * 1.7, "st", "data-session-end") +
    track("session", `M${mark.dot[0]} ${mark.dot[1]} L${hook[0]} ${hook[1]} ${after.replace(/^M/, "L")}`) +
    traveller(mark.dot[0], mark.dot[1], r * 1.15);
  return frame(body, { width, height, weight: size === "across" ? 9 : 6, cls: `session__fig ${size === "across" ? "only-ml" : "only-s"}`, description });
}

/* ---------- what stays on the machine: a line that turns round before the edge ---------- */

const LOCAL = {
  wide: { width: 620, height: 270, stops: [110, 290], top: 70, low: 200, turn: 470, r: 13, weight: 10, gap: 32, cls: "only-ml" },
  narrow: { width: 400, height: 220, stops: [60, 180], top: 56, low: 156, turn: 312, r: 10, weight: 7, gap: 24, cls: "only-s" },
} as const;

export function localScene({ scene, stops, network }: HomeText["local"], size: keyof typeof LOCAL): string {
  const { width, height, stops: [first, second], top, low, turn, r, weight, gap, cls } = LOCAL[size];
  const middle = (top + low) / 2;
  const [agent, board, browser] = stops;
  const body = path(route([[-FAR, top], [turn, top], [turn, low], [-FAR, low]], (low - top) / 2)) + path(`M${turn + gap} ${middle} H${width}`, GHOST) +
    ring(first, top, r) + ring(second, top, r) + ring(second, low, r) +
    label(first, top - gap, agent!, "middle", "fig__t--strong") + label(second, top - gap, board!, "middle", "fig__t--strong") + label(second, low + gap + 12, browser!, "middle", "fig__t--strong") +
    label(width, middle - 18, network, "end") + traveller(turn, middle, r * 1.15);
  return frame(body, { width, height, weight, cls: `local__fig ${cls}`, description: scene });
}
