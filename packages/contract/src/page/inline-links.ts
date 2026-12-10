// The links written inside a plain question's text and its options' descriptions (page contract,
// sections 3 and 3.1, added in 1.3; threat model T-10 and T-16): `[label](target)`, where the
// target is an `http` or `https` address or a file of the project, optionally followed by `#anchor`.
// The session process finds them with `scanInlineLinks`, holds each to the rules of a declared
// link with `inlineLinkOf`, and the shell makes a citation of a link its Markdown renderer finds
// only when the link's target is one of the derived list: the two readings need not agree to be
// safe, since the shell acts on the list and never on what a text says (T-16).
//
// What is a link here: a `[label](target)` outside a fenced code block and a code span, whose
// target holds no blank or control character, with balanced parentheses and no title. A picture
// (`![alt](target)`) is not a link. An indented code block is not told from a paragraph, so a link
// written in one counts. Pure ECMAScript: no `URL`, no runtime API. A pass over the text for the
// code, one for the brackets and one for the parentheses, each a stack that never looks back, so a
// text costs its length (T-16, "the parser's work": the session process scans a text only within
// the limits of its question).

import { LINK_LINE_MAX, LINK_LINES_SPAN, PAGE_LIMITS } from "./limits.ts";
import { type CitationReason, type LinkLines, resolveCitation } from "./link-citation.ts";
import { checkLink, type LinkInput, linkFileFault, linkUrlFault } from "./links.ts";

/** A link as the text writes it: the words between the brackets and the target between the parentheses. */
export type WrittenLink = { readonly label: string; readonly target: string };

// A fence opens with three backticks or tildes; the info string of a backtick fence holds no
// backtick, else the line is a code span's opening and no fence.
const FENCE_OPEN = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;

// Whether `line` closes a fence of `mark` repeated `length` times at least: the same mark, then
// only blanks.
const closesFence = (line: string, mark: string, length: number): boolean => {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return match !== null && match[1]?.[0] === mark && (match[1]?.length ?? 0) >= length;
};

const isBlank = (char: string | undefined): boolean =>
  char === " " || char === "\t" || char === "\n" || char === "\r";

const isTargetBreak = (char: string): boolean => {
  const code = char.charCodeAt(0);
  return isBlank(char) || code < 0x20 || code === 0x7f;
};

type Pair = { readonly open: number; readonly close: number; readonly image: boolean };

// The paired brackets of a paragraph, in the order their `[` stand: a backslash takes the next
// character out, a code span takes everything it holds out, and an unpaired bracket pairs with none.
const pairsOf = (text: string): Pair[] => {
  const pairs: Pair[] = [];
  const stack: { open: number; image: boolean }[] = [];
  // A length of backtick run for which no closing run was found after some point: none is found later.
  const noCloser = new Set<number>();
  let at = 0;
  while (at < text.length) {
    const char = text[at];
    if (char === "\\") {
      at += 2;
      continue;
    }
    if (char === "`") {
      let run = at;
      while (text[run] === "`") run += 1;
      const length = run - at;
      let found = -1;
      if (!noCloser.has(length)) {
        let look = run;
        while (look < text.length) {
          if (text[look] !== "`") {
            look += 1;
            continue;
          }
          let end = look;
          while (text[end] === "`") end += 1;
          if (end - look === length) {
            found = end;
            break;
          }
          look = end;
        }
        if (found < 0) noCloser.add(length);
      }
      at = found < 0 ? run : found;
      continue;
    }
    if (char === "[") stack.push({ open: at, image: text[at - 1] === "!" });
    else if (char === "]") {
      const top = stack.pop();
      if (top !== undefined) pairs.push({ open: top.open, close: at, image: top.image });
    }
    at += 1;
  }
  return pairs.sort((a, b) => a.open - b.open);
};

// For each `(` of a paragraph, the position of the `)` that closes it, in one pass: a stack of the
// open parentheses that a blank or a control character empties (a target holds none), and a `)` that
// closes none is no one's. A `(` that closes nowhere has no entry.
const closersOf = (text: string): Map<number, number> => {
  const closers = new Map<number, number>();
  let open: number[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at] as string;
    if (isTargetBreak(char)) open = [];
    else if (char === "(") open.push(at);
    else if (char === ")") {
      const opened = open.pop();
      if (opened !== undefined) closers.set(opened, at);
    }
  }
  return closers;
};

// The target of the link whose `(` stands at `open`, and the position after its `)`, or undefined
// when a blank or the end of the text comes first or the target is empty.
const targetAt = (
  text: string,
  open: number,
  closers: ReadonlyMap<number, number>,
): { readonly target: string; readonly end: number } | undefined => {
  const close = closers.get(open);
  return close === undefined || close === open + 1
    ? undefined
    : { target: text.slice(open + 1, close), end: close + 1 };
};

// The links of one paragraph.
const linksOfParagraph = (text: string): WrittenLink[] => {
  const found: WrittenLink[] = [];
  let resume = 0;
  const closers = closersOf(text);
  for (const pair of pairsOf(text)) {
    if (pair.open < resume || text[pair.close + 1] !== "(") continue;
    const target = targetAt(text, pair.close + 1, closers);
    if (target === undefined) continue;
    resume = target.end;
    if (pair.image) continue;
    found.push({ label: text.slice(pair.open + 1, pair.close), target: target.target });
  }
  return found;
};

/**
 * The links `text` writes, in order. The text is split into paragraphs (blank lines) and fenced
 * code blocks, which hold no link.
 */
export const scanInlineLinks = (text: string): readonly WrittenLink[] => {
  const found: WrittenLink[] = [];
  let paragraph: string[] = [];
  const flush = (): void => {
    if (paragraph.length > 0) found.push(...linksOfParagraph(paragraph.join("\n")));
    paragraph = [];
  };
  let fence: { readonly mark: string; readonly length: number } | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (fence !== undefined) {
      if (closesFence(line, fence.mark, fence.length)) fence = undefined;
      continue;
    }
    const opening = FENCE_OPEN.exec(line);
    if (opening !== null) {
      flush();
      fence = { mark: opening[1]?.[0] ?? "`", length: opening[1]?.length ?? 3 };
      continue;
    }
    if (line.trim() === "") flush();
    else paragraph.push(line);
  }
  flush();
  return found;
};

/**
 * The words a link's label gives its name in the Links list: the label with its backslash escapes
 * resolved and the backticks of a code span dropped. Nothing else is read: `*` and `_` stay.
 */
export const plainLabel = (label: string): string => {
  let out = "";
  for (let at = 0; at < label.length; at += 1) {
    const char = label[at] as string;
    if (char === "\\" && at + 1 < label.length && /[!-/:-@[-`{-~]/.test(label[at + 1] as string)) {
      at += 1;
      out += label[at];
    } else if (char !== "`") out += char;
  }
  return out;
};

/** What an inline link names, or why it is refused. */
export type InlineLink =
  | {
      readonly ok: true;
      readonly link: LinkInput;
      /** The text after the first `#` of a file's target, as written; none for a web address. */
      readonly anchor?: string;
      /** The lines a Markdown or source file's target names (added in 1.4); never with an anchor. */
      readonly lines?: LinkLines;
    }
  | { readonly ok: false; readonly reason: string };

const WEB = /^https?:/i;

// The path of a file target as written: before its `#` and before the lines it may end in.
const fileOf = (target: string): string =>
  (target.split("#")[0] ?? "").replace(/:[0-9]+(?:-[0-9]+)?$/, "");

// Whether an anchor, as written and with its percent-escapes resolved, is a name a link may have.
export const anchorShows = (anchor: string): boolean => {
  const forms = [anchor];
  try {
    forms.push(decodeURIComponent(anchor));
  } catch {
    // A malformed escape: the anchor as written is what is looked at.
  }
  return forms.every((form) => checkLink({ name: form, url: "https://a" })?.field !== "name");
};

/** The checks a project file's target takes, worded for a refusal. */
const FILE_REASONS = {
  text: "is not text of 1 to 1,024 characters without a control character",
  "not-in-project":
    "is neither an http or https address nor a path of the project: a scheme other than http and https, a // or a / first, a # alone, a ? and a backslash are never a link's target",
  segment:
    "has an empty segment, or a percent-escape that is not UTF-8 or decodes to a /, a backslash or a control character",
  outside: "leaves the project with ..",
} as const;

/** The checks a citation's lines take, worded for a refusal (page contract, 3.1, added in 1.4). */
const LINES_REASONS: Readonly<Record<CitationReason, string>> = {
  lines: `has lines that are not whole numbers from 1 to ${LINK_LINE_MAX}, written :12 or :12-25 with the first no later than the last`,
  span: `names more than ${LINK_LINES_SPAN} lines: cite a passage, or the whole file`,
  "lines-and-anchor": "has both lines and an anchor: a target takes one of them",
  "lines-kind": "has lines, which only a Markdown file and a source file take",
};

/**
 * Holds one written link to the rules of a declared link: the label is the name (one line of 1 to
 * 120 characters), and the target is a web address (the grammar of `url`) or a path of the project
 * relative to its root, optionally followed by `#anchor`, with the extension and the segments a
 * link's `file` takes. A file's target is percent-decoded once, a segment at a time, as a Markdown
 * document's targets are.
 */
export const inlineLinkOf = (written: WrittenLink): InlineLink => {
  const name = plainLabel(written.label);
  // The label is the name: it takes the rule of a link's name, worded for a label.
  if (checkLink({ name, url: "https://a" })?.field === "name") {
    return {
      ok: false,
      reason: `has a label that is not one line of 1 to ${PAGE_LIMITS.linkNameChars} characters that shows something, with no control, format or invisible character`,
    };
  }
  if (WEB.test(written.target)) {
    const fault = linkUrlFault(written.target);
    return fault === undefined
      ? { ok: true, link: { name, url: written.target } }
      : { ok: false, reason: fault };
  }
  const resolved = resolveCitation(written.target);
  if (!resolved.ok) {
    if (resolved.reason in LINES_REASONS) {
      return { ok: false, reason: LINES_REASONS[resolved.reason as CitationReason] };
    }
    if (resolved.reason === "grammar") {
      return {
        ok: false,
        reason:
          linkFileFault(fileOf(written.target)) ??
          "is not a file name a link may name: each segment of its path is one line with nothing that does not show, and the last ends in an extension of the list",
      };
    }
    return { ok: false, reason: FILE_REASONS[resolved.reason as keyof typeof FILE_REASONS] };
  }
  // An anchor is held to what a link's name is: it is shown, in a title and in the dialog's row.
  if (resolved.fragment !== undefined && !anchorShows(resolved.fragment)) {
    return {
      ok: false,
      reason: `has an anchor that is not one line of 1 to ${PAGE_LIMITS.linkNameChars} characters that shows something, with no control, format or invisible character`,
    };
  }
  return {
    ok: true,
    link: { name, file: resolved.file },
    ...(resolved.fragment === undefined ? {} : { anchor: resolved.fragment }),
    ...(resolved.lines === undefined ? {} : { lines: resolved.lines }),
  };
};

/** Where a plain question writes links: its text, then each option's description, in order. */
export type LinkSite = {
  /** `text`, or `options[3].description`. */
  readonly field: string;
  /** The index of the option whose description it is; none for the text. */
  readonly option?: number;
  readonly written: WrittenLink;
};

/** Every link a plain question writes, in the order the list takes them. */
export const linkSitesOf = (plain: {
  readonly text?: unknown;
  readonly options?: unknown;
}): readonly LinkSite[] => {
  const sites: LinkSite[] = [];
  const add = (field: string, text: unknown, option?: number): void => {
    if (typeof text !== "string" || text.length > PAGE_LIMITS.plainTextChars) return;
    for (const written of scanInlineLinks(text)) {
      sites.push({ field, ...(option === undefined ? {} : { option }), written });
    }
  };
  add("text", plain.text);
  if (Array.isArray(plain.options)) {
    plain.options.forEach((option: unknown, index) => {
      if (typeof option === "object" && option !== null) {
        add(
          `options[${index}].description`,
          (option as { description?: unknown }).description,
          index,
        );
      }
    });
  }
  return sites;
};

/** How a link's target is told apart from another: a web address as written, a file by its path. */
export const linkTargetKey = (link: { readonly url?: string; readonly file?: string }): string =>
  link.url !== undefined ? `url:${link.url}` : `file:${link.file ?? ""}`;
