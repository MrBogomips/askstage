// The focus leaves the page's frame before a dialog opens for a page's citation (Issue #165; threat
// model, T-16). A modal dialog records the element that holds the focus when it opens and gives the
// focus back to it when it closes (Firefox does; Chromium was measured not to): were that the page's
// frame, the user's click on Close would hand the page the focus together with a live user
// activation, which is all a page needs for its next citation. The head's "Links" control stands in
// its place: it is the shell's own, and the one the dialogs return to at any rate.

/** Moves the focus off the page's frame, to the head's Links control. */
export const leavePage = (): void => {
  document.querySelector<HTMLElement>('[data-shell="links-open"]')?.focus({ preventScroll: true });
};
