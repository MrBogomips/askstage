// The focus leaves the page's frame before any modal dialog opens (threat model, T-4 and T-16; Issue
// #211, #165). A modal dialog records the element that holds the focus when it opens and, in Firefox
// (measured), gives the focus back to it when it closes. Were that the page's frame, the user's click
// on Close would hand the page the focus together with a live user activation, which is all a page's
// answer or citation needs of the shell's signal of the user's act (`page-act.ts`, `page-cite.ts`).

/**
 * Moves the focus off the page's frame, to the head's Links control (or, when that cannot take it, to
 * the document's body), and does nothing when the focus is elsewhere in the shell: a dialog the user
 * opened with a control gives the focus back to that control.
 */
export const leavePage = (): void => {
  if (document.activeElement?.tagName !== "IFRAME") return;
  document.querySelector<HTMLElement>('[data-shell="links-open"]')?.focus({ preventScroll: true });
  if (document.activeElement?.tagName === "IFRAME") (document.activeElement as HTMLElement).blur();
};
