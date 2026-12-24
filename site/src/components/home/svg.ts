// What the drawings of this home add to the shared line: labels, named tracks and the frame, as SVG text.
import { path, round, route } from "@mrbogomips/components/line/drawing";

export { path, round, route };
export type Point = readonly [x: number, y: number, radius?: number];

export const escape = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export const ring = (x: number, y: number, r: number, cls = "st", extra = ""): string =>
  `<circle class="${cls}" cx="${round(x)}" cy="${round(y)}" r="${round(r)}" ${extra}/>`;

/** The dot a script sends along a track. */
export const traveller = (x: number, y: number, r: number): string => ring(x, y, r, "dot", "data-dot");

/** An invisible path the dot can follow, by the name a script asks for. */
export const track = (name: string, d: string): string => `<path class="run" data-run="${name}" d="${d}"/>`;

export const label = (x: number, y: number, text: string, anchor: "start" | "middle" | "end" = "middle", cls = ""): string =>
  `<text class="fig__t ${cls}" x="${round(x)}" y="${round(y)}" text-anchor="${anchor}">${escape(text)}</text>`;

/** What stands on the wall, in a drawing that also crosses a page. */
export const onWall = (body: string): string => `<g class="on-wall">${body}</g>`;

interface Frame {
  readonly width: number;
  readonly height: number;
  readonly weight: number;
  readonly cls: string;
  /** What the drawing shows, for those who do not see it; without it the drawing is hidden from them. */
  readonly description?: string;
}

export const frame = (body: string, { width, height, weight, cls, description }: Frame): string =>
  `<svg class="fig ${cls}" viewBox="0 0 ${width} ${height}" style="--fw:${weight}" ${description ? `role="img" aria-label="${escape(description)}"` : 'aria-hidden="true"'}>${body}</svg>`;

/** The radius of the corner under the hook. */
const BEND = 14;

/**
 * AskStage's question mark on a line that runs at `level`: its hook, the way on from the corner under it, where that comes back
 * to the level, and the place of the dot below. The shape is the project's figure, the one the board draws when it opens and closes.
 */
export function question(x: number, level: number, scale: number): { readonly hook: readonly Point[]; readonly on: readonly Point[]; readonly end: number; readonly dot: Point } {
  const at = (dx: number, dy: number): Point => [x + dx * scale, level + dy * scale];
  const [x1, y1] = at(55, 35);
  return {
    hook: [at(0, 0), at(0, -85), at(100, -85), at(100, -15), at(55, -15), [x1, y1 - BEND]],
    on: [[x1, y1, BEND], at(180, 35), at(180, 0)],
    end: x + 180 * scale,
    dot: at(55, 83),
  };
}
