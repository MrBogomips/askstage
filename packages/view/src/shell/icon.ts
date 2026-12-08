// An icon of the set (`icons.ts`) as an element, drawn in the document. Kept apart from the markup,
// which the session process's build also reads and which has no document to draw in.

import { type IconName, type IconSize, iconMarkup } from "./icons.ts";

/** The icon as an element. */
export const icon = (name: IconName, size?: IconSize): SVGSVGElement => {
  const box = document.createElement("template");
  box.innerHTML = iconMarkup(name, size);
  return box.content.firstElementChild as SVGSVGElement;
};
