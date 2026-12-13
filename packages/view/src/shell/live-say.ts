// Says words in a polite live region that is in the document before the first one (a region made
// together with its text is often not read). The words go in as text, never as markup (threat model,
// T-10). The region is cleared first and filled a moment later, so that the same words said twice in
// a row are read again.

/** How long the region stays empty between clearing and saying, so a screen reader sees a change. */
export const LIVE_SAY_DELAY_MS = 60;

/** A function that says words in `region`; empty words clear it. */
export const liveSayer = (region: () => HTMLElement): ((words: string) => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (words) => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    const element = region();
    element.textContent = "";
    if (words === "") return;
    timer = setTimeout(() => {
      timer = undefined;
      element.textContent = words;
    }, LIVE_SAY_DELAY_MS);
  };
};
