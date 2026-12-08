// The closing notice's floor (threat model, T-4; docs/shell-seams.md, Layout rule). After the agent
// closed, `notice-box` holds the notice and the countdown's row, and when the window is short it
// gives way before the page does: the notice to one line, the countdown whole. A browser gives a
// grid no such minimum by itself: its automatic minimum is its whole height, so a box that cannot
// shrink pushes the main area's top out of view, and one allowed to shrink without a floor drops the
// countdown's buttons. The floor is what the box never gives up, which only a measure of the
// countdown's row gives, since it wraps with the width: the shell sets it as `--notice-floor`, and
// the look's rule reads it (`min-height: var(--notice-floor, auto)`; with none set, the box keeps its
// own minimum, the whole notice, and cuts no button).

/** The pixels of what the box keeps, whatever room it has. */
export type Kept = {
  /** The box's borders and padding, above and below. */
  readonly frame: number;
  /** One line of the notice. */
  readonly line: number;
  /** The gap between the notice's row and the countdown's. */
  readonly gap: number;
  /** The countdown's row, whole; 0 when it is not shown. */
  readonly bar: number;
};

/** The least height of the box: with no countdown row there is no gap either. */
export const floorOf = ({ frame, line, gap, bar }: Kept): number =>
  frame + line + (bar > 0 ? gap + bar : 0);

type Seams = {
  readonly style?: (element: Element) => CSSStyleDeclaration;
  readonly observer?: typeof ResizeObserver | undefined;
};

const px = (value: string): number => Number.parseFloat(value);

/** The most lines the reason keeps (EXPERIENCE.md, "Closing by the agent"). */
const MOST_LINES = 3;

/**
 * The whole lines of the reason that `room` holds, from one to three: the reason is cut at the end
 * of a line, where its ellipsis shows, never through one. Half a pixel is forgiven.
 */
export const reasonLinesOf = (room: number, line: number): number =>
  Math.min(MOST_LINES, Math.max(1, Math.floor((room + 0.5) / line)));

/**
 * Sets `--notice-lines`, the lines the reason keeps: the box is laid out with the reason at its
 * three lines, which is the room the box has once the page has given up its own, and the reason is
 * given the whole lines that room holds beside the sentence, the counts and the countdown. Left to
 * the flex layout it would take any height between one line and three, and be cut through a glyph.
 */
const snapReason = (
  box: HTMLElement,
  notice: HTMLElement,
  kept: Kept,
  style: (element: Element) => CSSStyleDeclaration,
): void => {
  box.style.removeProperty("--notice-lines");
  const reason = notice.querySelector(".as-notice-reason");
  if (reason === null) return;
  const others = [...notice.children]
    .filter((child) => child !== reason && style(child).display !== "none")
    .reduce((sum, child) => sum + child.getBoundingClientRect().height, 0);
  const rows = kept.bar > 0 ? kept.gap + kept.bar : 0;
  const room = box.getBoundingClientRect().height - kept.frame - others - rows;
  box.style.setProperty("--notice-lines", String(reasonLinesOf(room, kept.line)));
};

/**
 * Sets `--notice-floor` on `box` from what is measured now, and again whenever the countdown's row
 * changes size (it wraps with the width, and a small window narrows its padding). Returns the
 * measure, for the caller to run when it shows the box or the look changes its spacing. A line height
 * that is not a length leaves the property unset.
 */
export const keepNoticeFloor = (
  box: HTMLElement,
  notice: HTMLElement,
  bar: HTMLElement,
  seams: Seams = {},
): (() => void) => {
  const style = seams.style ?? ((element: Element) => getComputedStyle(element));
  const measure = (): void => {
    const own = style(box);
    const line = px(style(notice).lineHeight);
    const parts = [
      own.borderTopWidth,
      own.borderBottomWidth,
      own.paddingTop,
      own.paddingBottom,
    ].map(px);
    if (Number.isNaN(line) || parts.some(Number.isNaN)) {
      box.style.removeProperty("--notice-floor");
      return;
    }
    const frame = parts.reduce((sum, part) => sum + part, 0);
    const kept = {
      frame,
      line,
      gap: px(own.rowGap) || 0,
      bar: bar.getBoundingClientRect().height,
    };
    box.style.setProperty("--notice-floor", `${floorOf(kept)}px`);
    snapReason(box, notice, kept, style);
  };
  measure();
  const Observer = "observer" in seams ? seams.observer : globalThis.ResizeObserver;
  if (Observer !== undefined) {
    const watching = new Observer(measure);
    watching.observe(bar);
    // The main area's own size does not follow the notice's: it is the room the box shares.
    if (box.parentElement !== null) watching.observe(box.parentElement);
  }
  return measure;
};
