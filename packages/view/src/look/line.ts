// The drawn line of the MrBogomips design: straight runs joined by quarter circles, one weight,
// round ends. The rule and AskStage's figure, a line that bends into a question mark, are copied
// from the web platform (packages/tokens/src/line-drawing.ts; `askstage` in
// fixtures/reference/src/lib/figures.ts), which never becomes a dependency (NFR-7).

export type Point = readonly [x: number, y: number];

/** A line and where each distance along it is. */
export type Track = {
  /** The line as SVG path data. */
  readonly d: string;
  readonly length: number;
  /** The point `distance` along the line, held to its two ends. */
  at(distance: number): Point;
};

type Piece = { readonly length: number; at(distance: number): Point };

const RADIUS = 24;
const round = (value: number): number => +value.toFixed(2);
const pair = ([x, y]: Point): string => `${round(x)} ${round(y)}`;
const gap = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** The point `distance` from `a` towards `b`. */
const towards = (a: Point, b: Point, distance: number): Point => {
  const share = distance / gap(a, b);
  return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
};

const straight = (from: Point, to: Point): Piece => {
  const length = gap(from, to);
  return { length, at: (distance) => (length === 0 ? from : towards(from, to, distance)) };
};

// A quarter circle at the corner `b`, from the run a-b to the run b-c.
const bend = (from: Point, corner: Point, to: Point, radius: number): Piece => {
  const centre: Point = [from[0] + to[0] - corner[0], from[1] + to[1] - corner[1]];
  return {
    length: (Math.PI / 2) * radius,
    at: (distance) => {
      const angle = distance / radius;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      return [
        centre[0] + (from[0] - centre[0]) * cos + (to[0] - centre[0]) * sin,
        centre[1] + (from[1] - centre[1]) * cos + (to[1] - centre[1]) * sin,
      ];
    },
  };
};

/** The line through `points`, whose runs are horizontal or vertical and turn at every corner. */
export const track = (points: readonly Point[]): Track => {
  const [first, ...rest] = points;
  const end = rest.at(-1);
  if (first === undefined || end === undefined) throw new TypeError("a line needs two points");
  const pieces: Piece[] = [];
  let d = `M${pair(first)}`;
  let last = first;
  rest.slice(0, -1).forEach((corner, index) => {
    const before = points[index] as Point;
    const after = rest[index + 1] as Point;
    const radius = Math.min(RADIUS, gap(before, corner) / 2, gap(corner, after) / 2);
    const from = towards(corner, before, radius);
    const to = towards(corner, after, radius);
    const turn =
      (corner[0] - before[0]) * (after[1] - corner[1]) -
      (corner[1] - before[1]) * (after[0] - corner[0]);
    pieces.push(straight(last, from), bend(from, corner, to, radius));
    d += ` L${pair(from)} A${round(radius)} ${round(radius)} 0 0 ${turn > 0 ? 1 : 0} ${pair(to)}`;
    last = to;
  });
  pieces.push(straight(last, end));
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  return {
    d: `${d} L${pair(end)}`,
    length,
    at: (distance) => {
      if (distance >= length) return end;
      let left = Math.max(0, distance);
      for (const piece of pieces) {
        if (left <= piece.length) return piece.at(left);
        left -= piece.length;
      }
      return end;
    },
  };
};

/** The level the line runs at, in the drawing's units. */
export const LEVEL = 95;
/** AskStage's question mark, from where the line leaves its level to the end of the hook. */
export const QUESTION: readonly Point[] = [
  [90, LEVEL],
  [90, 10],
  [190, 10],
  [190, 80],
  [145, 80],
  [145, 130],
];
