// An icon of the set (`icons.ts`) as an element, drawn in the document. Kept apart from the markup,
// which the session process's build also reads and which has no document to draw in.

import { type IconName, type IconSize, iconMarkup, type MarkName, markMarkup } from "./icons.ts";

/** The icon as an element. */
export const icon = (name: IconName, size?: IconSize): SVGSVGElement => {
  const box = document.createElement("template");
  box.innerHTML = iconMarkup(name, size);
  return box.content.firstElementChild as SVGSVGElement;
};

/** What a link is drawn with: a mark of the set, or the globe. */
export type LinkMark = MarkName | "globe";

/** The mark as an element, for a link's kind: the globe is an icon of the set, the others are marks. */
export const markIcon = (mark: LinkMark, size?: IconSize): SVGSVGElement => {
  if (mark === "globe") return icon("globe", size);
  const box = document.createElement("template");
  box.innerHTML = markMarkup(mark, size);
  return box.content.firstElementChild as SVGSVGElement;
};
