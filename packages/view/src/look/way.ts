// The closing screen's drawing: the session as one line. The dot writes it: the question mark, a
// stop for each answer sent, and the last stop, where the line ends and the dot rests (DESIGN.md,
// section 4).

import { type Doc, type Elem, svg } from "./dom.ts";
import { LEVEL, type Point, QUESTION, track } from "./line.ts";

/** The most stops the line holds apart; past it the figure alone says how many answers there are. */
export const MAX_STOPS = 8;

const FIELD = { width: 720, height: 144 } as const;
const END: Point = [692, LEVEL];
const WAY = track([[0, LEVEL], ...QUESTION, [270, 130], [270, LEVEL], END]);
/** The same line with its way in: longer than any window is wide, from past the wall's left edge. */
const LEAD = 6000;
const DRAWN = WAY.d.replace(/^M0/, `M${-LEAD}`);
/** The run the stops share: from the question mark's last bend to the end. */
const STOPS_LENGTH = END[0] - 294;

/** How far along the line each stop is: evenly between the question mark and the end. */
export const stopsFor = (answers: number): number[] => {
  const count = Math.min(MAX_STOPS, Math.max(0, answers));
  return Array.from(
    { length: count },
    (_, index) => WAY.length - STOPS_LENGTH + (STOPS_LENGTH * (index + 1)) / (count + 1),
  );
};

export type Way = {
  readonly element: Elem;
  /** Draws the line as far as `share` of its length, from 0 to 1, with the stops it has passed. */
  draw(share: number): void;
};

const at = ([x, y]: Point): { cx: string; cy: string } => ({ cx: x.toFixed(2), cy: y.toFixed(2) });

/** The drawing for that many answers sent, drawn whole. */
export const way = (doc: Doc, answers: number): Way => {
  const stops = stopsFor(answers).map((distance) => ({
    distance,
    ring: svg(doc, "circle", { class: "as-way-stop", ...at(WAY.at(distance)), r: "11" }),
  }));
  const line = svg(doc, "path", { class: "as-way-line", d: DRAWN });
  const dot = svg(doc, "circle", { class: "as-way-dot", r: "13" });
  const element = svg(
    doc,
    "svg",
    {
      class: "as-way",
      viewBox: `0 0 ${FIELD.width} ${FIELD.height}`,
      preserveAspectRatio: "xMinYMid meet",
      "aria-hidden": "true",
      focusable: "false",
    },
    line,
    ...stops.map((stop) => stop.ring),
    svg(doc, "circle", { class: "as-way-end", ...at(END), r: "22" }),
    dot,
  );
  const draw = (share: number): void => {
    const distance = WAY.length * share;
    line.setAttribute(
      "stroke-dasharray",
      `${(LEAD + distance).toFixed(2)} ${Math.ceil(WAY.length)}`,
    );
    const { cx, cy } = at(WAY.at(distance));
    dot.setAttribute("cx", cx);
    dot.setAttribute("cy", cy);
    for (const stop of stops) {
      if (stop.distance <= distance) stop.ring.removeAttribute("data-ahead");
      else stop.ring.setAttribute("data-ahead", "");
    }
  };
  draw(1);
  return { element, draw };
};

/** The answers counted when the line is drawn as far as `share`: one at each stop it has passed. */
export const answersAt = (answers: number, share: number): number => {
  if (share >= 1) return answers;
  const stops = stopsFor(answers);
  const passed = stops.filter((distance) => distance <= WAY.length * share).length;
  return stops.length === 0 ? 0 : Math.floor((answers * passed) / stops.length);
};
