// What the user has had in view of the review's rows (EXPERIENCE.md, "Send only what was shown";
// threat model, T-4): a row counts whole, or, for a row taller than the rows' box, a part at a time
// as the user scrolls through it. Pure: the rectangles come from the DOM, and what they say is
// decided here.

export type Rect = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** A stretch of a row, from its top, in px. */
export type Span = { readonly from: number; readonly to: number };

/** Sub-pixel rounding is not a gap. */
const SLACK = 1.5;

/**
 * The stretch of a row that lies inside every window (the rows' box, the dialog, the window), in the
 * row's own coordinates; none when the row is not in view, has no height, or is cut at its side
 * (the rows never scroll sideways).
 */
export const visibleSpan = (card: Rect, windows: readonly Rect[]): Span | undefined => {
  if (card.bottom - card.top <= 0 || card.right - card.left <= 0) return undefined;
  let { left, top, right, bottom } = card;
  for (const window of windows) {
    left = Math.max(left, window.left);
    top = Math.max(top, window.top);
    right = Math.min(right, window.right);
    bottom = Math.min(bottom, window.bottom);
  }
  if (bottom - top <= 0) return undefined;
  if (left > card.left + SLACK || right < card.right - SLACK) return undefined;
  return { from: top - card.top, to: bottom - card.top };
};

export class ShownRecord {
  /** For each row (the question and the draft number), the stretches of it that were in view. */
  readonly #spans = new Map<string, Span[]>();

  /** Notes a stretch of a row that was in view while the review was open and uncovered. */
  add(key: string, span: Span): void {
    const merged = [...(this.#spans.get(key) ?? []), span].sort((a, b) => a.from - b.from);
    const joined: Span[] = [];
    for (const next of merged) {
      const last = joined.at(-1);
      if (last !== undefined && next.from <= last.to + SLACK) {
        joined[joined.length - 1] = { from: last.from, to: Math.max(last.to, next.to) };
      } else joined.push(next);
    }
    this.#spans.set(key, joined);
  }

  /** Whether the whole of a row of this height has been in view. */
  shown(key: string, height: number): boolean {
    const spans = this.#spans.get(key);
    if (spans === undefined) return false;
    const first = spans[0];
    return (
      spans.length === 1 && first !== undefined && first.from <= SLACK && first.to >= height - SLACK
    );
  }

  /** How many of these rows have not been in view. */
  unshown(cards: readonly { readonly key: string; readonly height: number }[]): number {
    return cards.filter((card) => !this.shown(card.key, card.height)).length;
  }

  /** A review opened again: the count starts over. */
  reset(): void {
    this.#spans.clear();
  }
}
