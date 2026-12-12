// The message by which a page reports the size of its content (page contract, section 5.8, added in
// 1.11; threat model, T-4): `{ askstage: 1, type: "size", width, height }`, in CSS pixels at the
// page's current layout. The shell uses it for one thing, to choose the scale of the page's own frame
// when the user presses "Width" or "Whole page". This is the shape check only; a size is a program's
// output, so it is bounded here and bounded again by the scale's own limits.
//
// The fields are exact: a field this message does not name refuses it (page contract, section 1, the
// clause on security), as for `cite`.

import { PAGE_LIMITS } from "./limits.ts";

const FIELDS: ReadonlySet<string> = new Set(["askstage", "type", "width", "height"]);

/** What the shell takes of a size message: whole CSS pixels, each 1 to `PAGE_LIMITS.sizeMax`. */
export type PageSize = { readonly width: number; readonly height: number };

// A finite number from 1 to the limit, kept as a whole number. Anything else, a string and a
// number object included, is not a dimension.
const dimension = (value: unknown): number | undefined =>
  typeof value === "number" && value >= 1 && value <= PAGE_LIMITS.sizeMax
    ? Math.round(value)
    : undefined;

/**
 * Reads a size message that already passed the envelope's checks (a plain object of version 1 and
 * type `size`). `ok: false` for every other shape: a field it does not name, a width or height that is
 * not a number, is not finite (NaN and the infinities fail the range), or lies outside 1 to 100,000.
 * Constant work for any message: it reads four keys.
 */
export const checkSizeMessage = (
  data: Readonly<Record<string, unknown>>,
): { readonly ok: true; readonly size: PageSize } | { readonly ok: false } => {
  for (const key of Object.keys(data)) if (!FIELDS.has(key)) return { ok: false };
  const width = dimension(data.width);
  const height = dimension(data.height);
  return width === undefined || height === undefined
    ? { ok: false }
    : { ok: true, size: { width, height } };
};
