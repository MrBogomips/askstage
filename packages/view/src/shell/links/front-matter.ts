// The block of settings at the head of some Markdown files (front matter). The parser does not know
// it: the view splits it off before lexing and shows it as code (EXPERIENCE.md, "Links", 5).

export type Split = {
  /** What lies between the two lines, or `undefined` when the text has no front matter. */
  readonly front: string | undefined;
  /** The text to lex: all of it without front matter, what follows the closing line with it. */
  readonly rest: string;
};

/**
 * Front matter is a first line `---` and a later line `---` or `...` that closes it. A text that
 * does not start with that line, or whose block nothing closes, has none.
 */
export const splitFrontMatter = (text: string): Split => {
  const start = text.startsWith("﻿") ? text.slice(1) : text;
  const lines = start.split("\n");
  if ((lines[0] ?? "").trimEnd() !== "---") return { front: undefined, rest: text };
  const end = lines.findIndex(
    (line, index) => index > 0 && (line.trimEnd() === "---" || line.trimEnd() === "..."),
  );
  if (end < 0) return { front: undefined, rest: text };
  return {
    front: lines
      .slice(1, end)
      .map((line) => line.replace(/\r$/, ""))
      .join("\n"),
    rest: lines.slice(end + 1).join("\n"),
  };
};
