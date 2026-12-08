// What a page does at the bounds of the tokens it follows (docs/page-contract.md, section 5.3): a
// token file may set a space to 0px and a radius to 24px. There is no layout in the DOM the checker
// drives, so the check reads the computed padding: a bordered box or a control whose padding
// shrinks below a floor at the bounds, having more by default, has its text touching the border or
// clipped by the corner.

/** The least padding, in pixels, a bordered box or a control keeps at the bounds. */
export const PADDING_FLOOR = 6;

const SIDES = ["Top", "Right", "Bottom", "Left"] as const;
const CONTROLS = new Set(["BUTTON", "INPUT", "SELECT", "TEXTAREA"]);

type Sheet = { textContent: string | null };
type Styled = {
  tagName: string;
  id: string;
  className: unknown;
  getAttribute(name: string): string | null;
};
type Reader = { getComputedStyle(element: never): Record<string, string> };
type Page = {
  document: {
    querySelectorAll(selector: string): Styled[];
    querySelectorAll(selector: "style"): Sheet[];
    documentElement: { style: { getPropertyValue(name: string): string } };
  };
  window: Reader;
};

const VAR = /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*?))?\s*\)/g;
const LIMIT_CALL = /\b(max|min)\(([^()]*)\)/g;
const PIXELS = /^-?\d+(?:\.\d+)?(?:px)?$/;

/**
 * The CSS text as the page's tokens make it: each `var()` with the value of its custom property
 * on the root, else its fallback; then each `max()` and `min()` of plain pixel lengths as one
 * length. The DOM the checker drives computes neither `max()` nor a `var()` inside one.
 */
export function resolved(css: string, custom: (name: string) => string): string {
  let text = css;
  for (let pass = 0; pass < 8 && VAR.test(text); pass++) {
    VAR.lastIndex = 0;
    text = text.replace(VAR, (whole, name: string, fallback?: string) => {
      const value = custom(name).trim();
      return value !== "" ? value : (fallback ?? whole);
    });
  }
  VAR.lastIndex = 0;
  for (let pass = 0; pass < 8 && LIMIT_CALL.test(text); pass++) {
    LIMIT_CALL.lastIndex = 0;
    text = text.replace(LIMIT_CALL, (whole, fn: string, args: string) => {
      const parts = args.split(",").map((part) => part.trim());
      if (!parts.every((part) => PIXELS.test(part))) return whole;
      const numbers = parts.map((part) => Number.parseFloat(part));
      return `${fn === "max" ? Math.max(...numbers) : Math.min(...numbers)}px`;
    });
  }
  LIMIT_CALL.lastIndex = 0;
  return text;
}

/** A computed length in pixels: none set is 0; NaN when it is anything but pixels. */
export const pixelsOf = (text: string): number => {
  const value = text.trim();
  if (value === "") return 0;
  return PIXELS.test(value) ? Number.parseFloat(value) : Number.NaN;
};

const nameOf = (element: Styled, index: number): string => {
  const id = element.id ? `#${element.id}` : "";
  const klass =
    typeof element.className === "string" && element.className !== ""
      ? `.${element.className.split(/\s+/)[0]}`
      : "";
  return `${element.tagName}${id}${klass} (element ${index + 1})`;
};

type Box = { name: string; padding: number[] };

/**
 * The padding of each bordered box and each control, in the order of the document. The page's
 * style sheets are rewritten with their tokens resolved first, so the DOM can compute them: call
 * it once the page holds its theme, and on a page that is only measured.
 */
export function boxesOf(page: Page): Box[] {
  const boxes: Box[] = [];
  const root = page.document.documentElement.style;
  for (const sheet of page.document.querySelectorAll("style")) {
    sheet.textContent = resolved(sheet.textContent ?? "", (name) => root.getPropertyValue(name));
  }
  const all = page.document.querySelectorAll("body *");
  for (const [index, element] of all.entries()) {
    const style = page.window.getComputedStyle(element as never);
    const bordered = SIDES.every((side) => pixelsOf(style[`border${side}Width`] ?? "0") > 0);
    if (!bordered && !CONTROLS.has(element.tagName)) continue;
    boxes.push({
      name: nameOf(element, index),
      padding: SIDES.map((side) => pixelsOf(style[`padding${side}`] ?? "0")),
    });
  }
  return boxes;
}

/** What differs between a page at the defaults and the same page at the bounds. */
export function paddingProblems(atDefaults: readonly Box[], atBounds: readonly Box[]): string[] {
  const problems = new Set<string>();
  for (const [index, box] of atBounds.entries()) {
    const normal = atDefaults[index];
    if (normal === undefined) continue;
    const lost: string[] = [];
    for (const [side, bound] of box.padding.entries()) {
      const usual = normal.padding[side] ?? 0;
      const name = (SIDES[side] ?? "").toLowerCase();
      if (Number.isNaN(bound)) problems.add(`${box.name}: padding-${name} cannot be read`);
      else if (bound < PADDING_FLOOR && bound < usual) lost.push(`${name} ${bound}px (${usual}px)`);
    }
    if (lost.length > 0) {
      problems.add(
        `${box.name} keeps less than ${PADDING_FLOOR}px of padding at the bounds, so its text touches the border or the corner clips it: ${lost.join(", ")}, the default in brackets`,
      );
    }
  }
  return [...problems];
}
