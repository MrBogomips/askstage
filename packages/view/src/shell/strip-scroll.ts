// The strip shows the step of the page in view (EXPERIENCE.md, section 1, "Question list"). A strip
// that scrolls (the compact row of a small window, or one past its two rows) is drawn again with its
// scroll at the start, so the step of the selected question can be out of its box. This scrolls the
// strip's own box, never the document or an ancestor: `scrollIntoView` would move what is outside
// it, and the layout rule keeps every control where it is (threat model, T-4). The rail is brought
// to its selected question the same way, after a move the user did not make (Issue #91).

/** One axis of the box: how far to scroll so `step` starts at the box's padding, or 0 if it is inside. */
const shift = (
  step: { start: number; size: number },
  box: { size: number; pad: number },
): number => {
  const inside = step.start >= 0 && step.start + step.size <= box.size;
  return inside ? 0 : step.start - box.pad;
};

/**
 * Brings the item with `aria-current="true"` (the strip's step, the rail's question) inside the
 * list's own box; nothing else moves, and it scrolls at once, whatever the animation preference.
 * True when the box has such an item.
 */
export const showCurrent = (strip: HTMLElement): boolean => {
  const current = strip.querySelector<HTMLElement>('[aria-current="true"]');
  if (current === null || strip.hidden) return false;
  const box = strip.getBoundingClientRect();
  const step = current.getBoundingClientRect();
  const style = getComputedStyle(strip);
  const top = shift(
    { start: step.top - box.top - strip.clientTop, size: step.height },
    { size: strip.clientHeight, pad: Number.parseFloat(style.paddingTop) || 0 },
  );
  const left = shift(
    { start: step.left - box.left - strip.clientLeft, size: step.width },
    { size: strip.clientWidth, pad: Number.parseFloat(style.paddingLeft) || 0 },
  );
  strip.scrollTo({
    top: strip.scrollTop + top,
    left: strip.scrollLeft + left,
    behavior: "instant",
  });
  return true;
};
