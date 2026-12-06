// A page's `file` (page contract, section 4.1): a relative path under the pages folder. The
// session process opens it without following a link; this is only the shape of the name.

import { PAGE_LIMITS, PAGES_FOLDER } from "./limits.ts";

const SEGMENT = /^[A-Za-z0-9._-]+$/;

/** A relative path that starts with the pages folder, ends in `.html`, with no `.`, `..` or odd segment. */
export const isPagePath = (file: unknown): file is string => {
  if (typeof file !== "string" || file.length > PAGE_LIMITS.fileChars) return false;
  if (!file.startsWith(`${PAGES_FOLDER}/`) || !file.endsWith(".html")) return false;
  return file
    .split("/")
    .every((segment) => SEGMENT.test(segment) && segment !== "." && segment !== "..");
};
