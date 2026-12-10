// When the plain question pins its foot (EXPERIENCE.md, "The plain question", step 4; Issue #162,
// D12): a short question is drawn as it always was, the whole form scrolling in its frame. Only a
// text that is long, more than the room the foot leaves it, scrolls in its own box with the options
// and the free answer pinned under it, at most 58% of the frame. The form says which it is in
// `data-long`, which the look reads.

/** The share of the frame the pinned foot may take. */
const FOOT_SHARE = 0.58;

/**
 * Sets `data-long` on the form while its text is taller than what the pinned foot would leave it and
 * the whole form does not fit its frame. The heights read are the content's own (`scrollHeight`),
 * which are the same pinned or not, so the answer does not move the form it measures.
 */
export const pinWhenLong = (form: HTMLElement): void => {
  const measure = (): void => {
    const brief = form.querySelector<HTMLElement>('[data-shell="plain-brief"]');
    const foot = form.querySelector<HTMLElement>('[data-shell="plain-foot"]');
    if (brief === null || foot === null) return;
    const room = form.clientHeight;
    const text = brief.scrollHeight;
    const long = room > 0 && text > room * (1 - FOOT_SHARE) && text + foot.scrollHeight > room;
    form.toggleAttribute("data-long", long);
  };
  measure();
  // The frame is resized (a window, a splitter) and the content changes (fonts arriving): look again.
  if (typeof ResizeObserver === "undefined") return;
  const watching = new ResizeObserver(() => {
    if (!form.isConnected) {
      watching.disconnect();
      return;
    }
    measure();
  });
  for (const part of [
    form,
    ...form.querySelectorAll("[data-shell=plain-brief],[data-shell=plain-foot]"),
  ]) {
    watching.observe(part);
  }
};
