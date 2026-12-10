// A target as a document writes it, resolved from the document's folder (page contract, section
// 3.1; threat model T-16). The session process enforces it on a `read` with `via` and on a
// `picture`; the shell shows the path with the same function. Pure ECMAScript: no `URL`, no runtime
// API, and the name only: nothing is looked up on a disk, so a link on the path is the open's to refuse.

import { LINK_TARGET_CHARS } from "./limits.ts";
import {
  LINK_PICTURE_TYPES,
  linkFileExtension,
  linkFileSegments,
  MARKDOWN_EXTENSIONS,
  SOURCE_EXTENSIONS,
} from "./links.ts";

/**
 * What a file reached by a target is to the view: text to follow, a picture to show, a source file
 * (read as a citation's target, never followed from a document) or neither.
 */
export type LinkTargetKind = "markdown" | "picture" | "source" | "document";

/**
 * Why a target is refused, a closed set:
 * - `text`: not text of 1 to `LINK_TARGET_CHARS` characters, or it holds a control character;
 * - `not-in-project`: it is no path of the project (a scheme, a `//`, a `/` or a `#` first, a `?`
 *   or a backslash anywhere), or it names no file before its `#`;
 * - `segment`: an empty segment, a malformed escape, or an escape that decodes to a `/`, a
 *   backslash or a control character;
 * - `outside`: a `..` would leave the project;
 * - `grammar`: the result (or the document's own path) is not a link file's path: its characters,
 *   its lengths or its extension.
 */
export type LinkTargetReason = "text" | "not-in-project" | "segment" | "outside" | "grammar";

/** The file the target names, from the project's root, its kind, and its `#` part when it has one. */
export type LinkTarget =
  | {
      readonly ok: true;
      readonly file: string;
      readonly kind: LinkTargetKind;
      /** What follows the first `#`, as written (not decoded); left out when empty. */
      readonly fragment?: string;
    }
  | { readonly ok: false; readonly reason: LinkTargetReason };

const refuse = (reason: LinkTargetReason): LinkTarget => ({ ok: false, reason });

// A control character: C0, DEL and C1.
const CONTROL = /\p{Cc}/u;
// What starts a target that is a scheme's address, not a path of the project.
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

// Characters as the board protocol's schema counts them: code points.
const withinChars = (text: string): boolean => {
  if (text.length === 0 || text.length > 2 * LINK_TARGET_CHARS) return false;
  let count = 0;
  for (const _ of text) {
    count += 1;
    if (count > LINK_TARGET_CHARS) return false;
  }
  return true;
};

const notPath = (target: string): boolean =>
  SCHEME.test(target) ||
  target.startsWith("//") ||
  target.startsWith("/") ||
  target.startsWith("#") ||
  target.includes("?") ||
  target.includes("\\");

// One segment, percent-decoded once; undefined when an escape is malformed (a lone `%`, a non-hex
// digit, bytes that are no UTF-8) or the result holds a `/`, a backslash or a control character.
const decoded = (segment: string): string | undefined => {
  let text: string;
  try {
    text = decodeURIComponent(segment);
  } catch {
    return undefined;
  }
  return text.includes("/") || text.includes("\\") || CONTROL.test(text) ? undefined : text;
};

const kindOf = (file: string): LinkTargetKind => {
  const extension = linkFileExtension(file.split("/").at(-1) ?? "") ?? "";
  if ((MARKDOWN_EXTENSIONS as readonly string[]).includes(extension)) return "markdown";
  if (Object.hasOwn(LINK_PICTURE_TYPES, extension)) return "picture";
  return (SOURCE_EXTENSIONS as readonly string[]).includes(extension) ? "source" : "document";
};

/**
 * The file a document at project path `from` names with `target`, written as the document writes
 * it. `from` is a link file's path. The rules, in order: the text; not a path of the project; the
 * fragment from the first `#`; the segments, each percent-decoded once; `.` and `..` followed in
 * the name, refused when `..` would leave the project; the result held to the grammar of a link's
 * file. It says which of Markdown, a picture or another listed type the file is, or why not.
 */
export const resolveLinkTarget = (from: string, target: string): LinkTarget => {
  if (typeof target !== "string" || !withinChars(target) || CONTROL.test(target)) {
    return refuse("text");
  }
  if (notPath(target)) return refuse("not-in-project");
  const hash = target.indexOf("#");
  const path = hash < 0 ? target : target.slice(0, hash);
  const fragment = hash < 0 ? "" : target.slice(hash + 1);
  const fromSegments = linkFileSegments(from);
  if (fromSegments === undefined) return refuse("grammar");
  const resolved = fromSegments.slice(0, -1);
  for (const raw of path.split("/")) {
    if (raw === "") return refuse("segment");
    const segment = decoded(raw);
    if (segment === undefined) return refuse("segment");
    if (segment === ".") continue;
    if (segment === "..") {
      if (resolved.pop() === undefined) return refuse("outside");
      continue;
    }
    resolved.push(segment);
  }
  const file = resolved.join("/");
  if (linkFileSegments(file) === undefined) return refuse("grammar");
  return { ok: true, file, kind: kindOf(file), ...(fragment === "" ? {} : { fragment }) };
};
