// The control in the page's head (EXPERIENCE.md, section 1, "Page frame"; "Links", 1): "Links" with
// the number of links the dialog will list and a link's icon. The button is in the shell's document
// (`document.ts`), before "Ask for a change"; this says whether it shows and what it counts.

/** Shows the control with `count`, or hides it when there is no link. */
export const drawLinksControl = (button: HTMLElement, count: number): void => {
  button.hidden = count === 0;
  const number = button.querySelector(".as-links-count");
  if (number !== null) number.textContent = String(count);
  button.setAttribute("aria-label", `Links ${count}`);
};

/** An ended board has no links to open: the control goes. */
export const hideLinksControl = (button: HTMLElement): void => {
  button.hidden = true;
};
