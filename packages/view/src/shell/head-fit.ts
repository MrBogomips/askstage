// The page's head gives way in an order the file's length would break if the widths alone decided
// (DESIGN.md, section 6, "Page frame"; EXPERIENCE.md, section 1, "Page frame"): the revision first,
// then the long words for short ones, then those words themselves, and only then the file, cut at its
// start with an ellipsis. The shell tries the levels from the whole head down and keeps the first at
// which the file is not cut; at the last the file shrinks. `page-head.css` reads the level from
// `data-fit` on the head. Only the head's own boxes are measured; nothing here moves a control.

/** The levels: 0 shows every part, 3 shows the least. */
export const LAST_FIT_LEVEL = 3;

/**
 * Sets `data-fit` on `head` to the first level at which its file is whole, or the last. True when the
 * level changed.
 */
export const fitHead = (head: HTMLElement): boolean => {
  const file = head.querySelector<HTMLElement>(".as-fh-file");
  const before = head.dataset.fit;
  let level = 0;
  head.dataset.fit = "0";
  while (file !== null && level < LAST_FIT_LEVEL && file.scrollWidth > file.clientWidth) {
    level += 1;
    head.dataset.fit = String(level);
  }
  return head.dataset.fit !== before;
};

/** Keeps the head fitted when its width changes and when it is drawn again. */
export const keepHeadFit = (head: HTMLElement): (() => void) => {
  const fit = (): void => void fitHead(head);
  fit();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(head);
  if (typeof MutationObserver !== "undefined") {
    new MutationObserver(fit).observe(head, { childList: true });
  }
  return fit;
};
