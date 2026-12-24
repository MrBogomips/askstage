// The brand screens' two drawings, halves of one idea (DESIGN.md, section 4). On the activation screen the
// dot writes the question mark and falls under it, and the way ahead is dotted: the agent has asked. On
// the closing screen the dot goes on to the end, with a stop for each answer sent.

import { type Doc, type Elem, svg } from "./dom.ts";
import { LEVEL, type Point, QUESTION, track } from "./line.ts";

/** The most stops the line holds apart; past it the figure alone says how many answers there are. */
export const MAX_STOPS = 8;

const END: Point = [692, LEVEL];
const WAY = track([[0, LEVEL], ...QUESTION, [270, 130], [270, LEVEL], END]);
/** The same line with its way in: longer than any window is wide, from past the wall's left edge. */
const LEAD = 6000;
const withLead = (d: string): string => d.replace(/^M0/, `M${-LEAD}`);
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

const field = (doc: Doc, name: string, height: number, ...parts: Elem[]): Elem =>
  svg(
    doc,
    "svg",
    {
      class: "as-way",
      "data-way": name,
      viewBox: `0 0 720 ${height}`,
      preserveAspectRatio: "xMinYMid meet",
      "aria-hidden": "true",
      focusable: "false",
    },
    ...parts,
  );

// Shows the line as far as `distance`; its way in is always there.
const reveal = (line: Elem, distance: number, length: number): void =>
  line.setAttribute("stroke-dasharray", `${(LEAD + distance).toFixed(2)} ${Math.ceil(length)}`);

const place = (dot: Elem, point: Point): void => {
  const { cx, cy } = at(point);
  dot.setAttribute("cx", cx);
  dot.setAttribute("cy", cy);
};

const ASKED = track([[0, LEVEL], ...QUESTION]);
const HOOK = QUESTION.at(-1) as Point;
/** How far under the question mark's hook its dot hangs, as in the project's figure. */
const DROP = 48;
const AHEAD = track([HOOK, [270, HOOK[1]], [270, LEVEL], [LEAD, LEVEL]]);

export type Asked = {
  readonly element: Elem;
  /** Draws the question mark as far as `written`, then its dot as far down as `fallen`: 0 to 1 each. */
  draw(written: number, fallen: number): void;
};

/** The question the agent asks, not yet written. */
export const asked = (doc: Doc): Asked => {
  const line = svg(doc, "path", { class: "as-way-line", d: withLead(ASKED.d) });
  const dot = svg(doc, "circle", { class: "as-way-dot", r: "15" });
  const ahead = svg(doc, "path", { class: "as-way-line as-way-ahead", d: AHEAD.d });
  const draw = (written: number, fallen: number): void => {
    reveal(line, ASKED.length * written, ASKED.length);
    const [x, y] = ASKED.at(ASKED.length * written);
    place(dot, [x, y + DROP * fallen]);
  };
  draw(0, 0);
  return { element: field(doc, "asked", 200, ahead, line, dot), draw };
};

/** The drawing for that many answers sent, drawn whole. */
export const way = (doc: Doc, answers: number): Way => {
  const stops = stopsFor(answers).map((distance) => ({
    distance,
    ring: svg(doc, "circle", { class: "as-way-stop", ...at(WAY.at(distance)), r: "11" }),
  }));
  const line = svg(doc, "path", { class: "as-way-line", d: withLead(WAY.d) });
  const dot = svg(doc, "circle", { class: "as-way-dot", r: "13" });
  const element = field(
    doc,
    "answered",
    144,
    line,
    ...stops.map((stop) => stop.ring),
    svg(doc, "circle", { class: "as-way-end", ...at(END), r: "22" }),
    dot,
  );
  const draw = (share: number): void => {
    const distance = WAY.length * share;
    reveal(line, distance, WAY.length);
    place(dot, WAY.at(distance));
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
