// The page's zoom as a model (EXPERIENCE.md, section 1, "Page frame"; page contract, 5.8): the scale
// of a page's frame, in whole percent from 40 to 200, and the size the page last reported. Pure: the
// shell keeps one state for each page file, and the controls in `page-zoom.ts` only draw it.
//
// The scale is the user's. A size the page reports never changes it: it is read only when the user
// presses "Width" or "Whole page", and a later size does not fit again.
//
// What a size says. A page reports `documentElement.scrollWidth` and `scrollHeight`, which are never
// less than the page's viewport, and the viewport is the frame's box divided by the scale (the frame
// lays the page out at box/scale). A dimension that is no more than the viewport (and a pixel for
// rounding) is therefore "no overflow", and says nothing about how large the content wants to be. An
// axis that overflows is the only one that constrains a fit. When none does, the page already fits
// the frame at the scale it was measured at, and the fit goes to 100%: from a zoomed-out start that
// can take a second press, because the content's width is not known while it hides under the
// viewport.

export const ZOOM_STEPS = [40, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200] as const;
export const ZOOM_MIN = 40;
export const ZOOM_MAX = 200;
export const ZOOM_HOME = 100;

/** The frame's box, in CSS pixels as the shell lays it out (before the scale). */
export type FrameBox = { readonly width: number; readonly height: number };

/** A valid size a page reported and the scale of the frame when it arrived (which it describes). */
export type ReportedSize = {
  readonly width: number;
  readonly height: number;
  readonly percent: number;
};

export type Fit = "width" | "page";

export type ZoomState = { readonly percent: number; readonly size?: ReportedSize };

export const HOME: ZoomState = { percent: ZOOM_HOME };

/** The nearest step strictly above `percent`, or none at the top. */
export const stepAbove = (percent: number): number | undefined =>
  ZOOM_STEPS.find((step) => step > percent);

/** The nearest step strictly below `percent`, or none at the bottom. */
export const stepBelow = (percent: number): number | undefined =>
  [...ZOOM_STEPS].reverse().find((step) => step < percent);

const clamp = (percent: number): number =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(percent)));

/** The pixel a rounded size may exceed its viewport by and still count as fitting. */
const SLACK_PX = 1;

/**
 * The scale, in whole percent within 40 to 200 and not snapped to a step, at which `kind` fits the
 * frame: "width" fits the content's width, "page" the width and the height, whichever needs the
 * smaller scale. An axis that does not overflow the viewport it was measured in constrains nothing,
 * and with none left the fit is 100%.
 */
export const fitPercent = (kind: Fit, box: FrameBox, size: ReportedSize): number => {
  const scale = size.percent / 100;
  const ratios: number[] = [];
  if (size.width > box.width / scale + SLACK_PX) ratios.push(box.width / size.width);
  if (kind === "page" && size.height > box.height / scale + SLACK_PX) {
    ratios.push(box.height / size.height);
  }
  return ratios.length === 0 ? ZOOM_HOME : clamp(Math.min(...ratios) * 100);
};

/** The size the page reported, at the scale the frame has now. A later size replaces it, nothing more. */
export const reported = (
  state: ZoomState,
  size: { readonly width: number; readonly height: number },
): ZoomState => ({ ...state, size: { ...size, percent: state.percent } });

/** A frame was loaded: what the last one reported says nothing of this one, the scale is kept. */
export const loaded = (state: ZoomState): ZoomState => ({ percent: state.percent });

/** One step in (+1) or out (-1); the state itself at the end of the range. */
export const stepped = (state: ZoomState, way: 1 | -1): ZoomState => {
  const next = way === 1 ? stepAbove(state.percent) : stepBelow(state.percent);
  return next === undefined ? state : { ...state, percent: next };
};

/** Back to 100%. */
export const homed = (state: ZoomState): ZoomState => ({ ...state, percent: ZOOM_HOME });

/** Whether "Width" and "Whole page" can work: the page has reported a size. */
export const canFit = (state: ZoomState): boolean => state.size !== undefined;

/** The state after "Width" or "Whole page"; the state itself when no size was reported. */
export const fitted = (state: ZoomState, kind: Fit, box: FrameBox): ZoomState =>
  state.size === undefined ? state : { ...state, percent: fitPercent(kind, box, state.size) };

/** Whether the scale can go no further out, or no further in. */
export const atEnd = (state: ZoomState, way: 1 | -1): boolean =>
  (way === 1 ? stepAbove(state.percent) : stepBelow(state.percent)) === undefined;

/** The most valid sizes a second that are not counted in the console as a flood (`SizeRate`). */
export const SIZE_PER_SECOND = 10;

/**
 * Counts the valid sizes of one frame in the last second. It decides what the console is told and
 * nothing else: every valid size is kept, the last one wins, and no size ever changes the scale.
 */
export class SizeRate {
  readonly #times: number[] = [];

  /** Notes one more size at `now` (ms); false when it is over the second's limit. */
  within(now: number): boolean {
    while (this.#times.length > 0 && now - (this.#times[0] as number) >= 1000) this.#times.shift();
    if (this.#times.length >= SIZE_PER_SECOND) return false;
    this.#times.push(now);
    return true;
  }
}
