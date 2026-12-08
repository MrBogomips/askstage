// The bar at the foot of the Markdown view (EXPERIENCE.md, "Links", 5; threat model, T-16): what a
// press on a link of the document shows. Nothing opens from the document itself. A web address gets
// "This link goes to <address>", with the address whole and, for the user's own click, the one
// control the shell makes for a web address; any other target is said not to open from here. The
// target is the document's own text: it is shown apart, in a `bdi`, and never becomes an attribute.
// The control that opens the address is held for a second after the bar shows or changes its
// address (`hold.ts`): the bar rises at the foot, where the link may have been, and the second click
// of a double-click must not land on it (threat model, T-16, F3). Dismiss is never held.

import { el } from "../dom.ts";
import { Hold, type HoldClock } from "./hold.ts";
import { webAddressOf, webControl } from "./web-control.ts";
import {
  BAR_GOES_TO,
  BAR_NO_HEADING_AFTER,
  BAR_NO_HEADING_BEFORE,
  BAR_NOT_OPENED,
  BAR_WEB_ONLY,
  DISMISS,
} from "./words.ts";

/** What the bar says of a link, before it is drawn. */
export type BarSaying =
  | { readonly kind: "goes"; readonly address: string }
  | { readonly kind: "not-opened"; readonly target: string }
  | { readonly kind: "no-heading"; readonly target: string };

/** What the bar says of a link that is not to a heading: where it goes, or that it does not open. */
export const sayingFor = (target: string): BarSaying => {
  const checked = webAddressOf(target);
  return checked.ok ? { kind: "goes", address: checked.address } : { kind: "not-opened", target };
};

const words = (saying: BarSaying): HTMLElement => {
  switch (saying.kind) {
    case "goes":
      return el(
        "p",
        {},
        BAR_GOES_TO,
        el("span", { class: "as-doc-address" }, el("bdi", {}, saying.address)),
      );
    case "not-opened":
      return el("p", {}, BAR_NOT_OPENED, el("bdi", {}, saying.target), BAR_WEB_ONLY);
    case "no-heading":
      return el("p", {}, BAR_NO_HEADING_BEFORE, el("bdi", {}, saying.target), BAR_NO_HEADING_AFTER);
  }
};

/**
 * Draws `saying` in `bar` and shows it; returns Dismiss, which the caller focuses. The control that
 * opens a web address is made from the very string the bar shows, and is held for a second.
 */
export const showBar = (
  bar: HTMLElement,
  saying: BarSaying,
  dismissed: () => void,
  clock?: HoldClock,
): HTMLButtonElement => {
  const control = saying.kind === "goes" ? webControl(saying.address) : undefined;
  if (control !== undefined) {
    const hold = new Hold(clock);
    // The browser opens the tab on this click: the hold cancels it.
    control.addEventListener("click", (event) => void hold.blocks(event));
    hold.start([control]);
  }
  const dismiss = el(
    "button",
    { type: "button", class: "as-btn", "data-action": "dismiss" },
    DISMISS,
  );
  dismiss.addEventListener("click", dismissed);
  bar.replaceChildren(
    words(saying),
    el(
      "div",
      { class: "as-doc-bar-actions" },
      ...(control === undefined ? [] : [control]),
      dismiss,
    ),
  );
  bar.hidden = false;
  return dismiss;
};

export const hideBar = (bar: HTMLElement): void => {
  bar.hidden = true;
  bar.replaceChildren();
};
