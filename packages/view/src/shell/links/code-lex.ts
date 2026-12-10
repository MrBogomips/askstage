// The shell's own lexer for a source file read beside the question (EXPERIENCE.md, "Links";
// DESIGN.md, the code view; page contract 3.1, source files; threat model T-16): keywords, comments
// and strings only, by the file's type family, in three tokens; anything it does not know is plain
// text. No library. It returns rows of segments, each a text and a token, and builds no node and no
// markup: the view puts each text in a text node, so what a file holds is never read as markup.
//
// Bounds: one pass, each character looked at once, so the cost is the file's length. A file over
// `CODE_COLOUR_CHARS` is not coloured, and a line over `CODE_LINE_CHARS` is plain (the state a
// comment or a string carries over the line is kept). A block comment and a template or triple-quoted
// string carry across lines; a quoted string ends at its line's end when it has no closing quote.

import { CODE_COLOUR_CHARS, CODE_LINE_CHARS, linkFileExtension } from "@askstage/contract";

/** The three tokens of the ink family: a keyword, a comment, a string; `plain` is everything else. */
export type CodeToken = "k" | "c" | "s" | "plain";

export type CodeSegment = { readonly token: CodeToken; readonly text: string };

/** One line of the file: its segments, which together are its text. */
export type CodeRow = readonly CodeSegment[];

type Family = {
  readonly keywords: ReadonlySet<string>;
  /** Markers that begin a comment to the line's end. */
  readonly line: readonly string[];
  /** A block comment's opener and closer, when the family has one. */
  readonly block?: readonly [string, string];
  /** The quotes that open a string. */
  readonly quotes: string;
  /** Quotes that open a string running over lines: a backtick, or a triple quote. */
  readonly multi: readonly string[];
};

const words = (list: string): ReadonlySet<string> => new Set(list.split(" "));

const C_LIKE = { line: ["//"], block: ["/*", "*/"], quotes: "\"'" } as const;

const FAMILIES: Readonly<Record<string, Family>> = {
  js: {
    ...C_LIKE,
    quotes: "\"'`",
    multi: ["`"],
    keywords: words(
      "import export from as default const let var function return if else for while do switch case break continue class extends new try catch finally throw async await yield type interface enum implements public private protected readonly static typeof instanceof of in void delete null undefined true false this super",
    ),
  },
  jvm: {
    ...C_LIKE,
    multi: [],
    keywords: words(
      "import package class interface enum extends implements public private protected internal static final abstract override fun val var let func struct protocol extension return if else for while do switch case when break continue new try catch finally throw throws using namespace void null true false this super",
    ),
  },
  c: {
    ...C_LIKE,
    multi: [],
    keywords: words(
      "include define ifdef ifndef endif typedef struct union enum class template typename namespace using static const extern inline return if else for while do switch case default break continue sizeof void null nullptr true false new delete public private protected virtual",
    ),
  },
  go: {
    ...C_LIKE,
    quotes: "\"'`",
    multi: ["`"],
    keywords: words(
      "package import func var const type struct interface map chan return if else for range switch case default break continue go defer select fallthrough goto nil true false",
    ),
  },
  rs: {
    ...C_LIKE,
    multi: [],
    keywords: words(
      "use mod pub fn let mut const static struct enum impl trait type where as return if else for while loop match break continue move ref self Self crate super async await unsafe dyn true false",
    ),
  },
  py: {
    line: ["#"],
    quotes: "\"'",
    multi: ['"""', "'''"],
    keywords: words(
      "import from as def class return if elif else for while try except finally raise with lambda pass break continue yield async await global nonlocal assert del in not and or is None True False",
    ),
  },
  rb: {
    line: ["#"],
    quotes: "\"'",
    multi: [],
    keywords: words(
      "require def class module end return if elsif else unless for while until do begin rescue ensure raise yield case when then in not and or self nil true false",
    ),
  },
  sh: {
    line: ["#"],
    quotes: "\"'",
    multi: [],
    keywords: words(
      "if then elif else fi for while until do done case esac in function select return exit export local readonly set unset source",
    ),
  },
  sql: {
    line: ["--"],
    block: ["/*", "*/"],
    quotes: "\"'",
    multi: [],
    keywords: words(
      "select from where group by order having join left right inner outer on as insert into values update set delete create alter drop table index view primary key foreign references null not and or in is like limit offset union all distinct case when then else end begin commit rollback",
    ),
  },
  data: {
    line: ["#"],
    quotes: "\"'",
    multi: [],
    keywords: words("true false null yes no"),
  },
  json: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: '"',
    multi: [],
    keywords: words("true false null"),
  },
  css: { line: ["//"], block: ["/*", "*/"], quotes: "\"'", multi: [], keywords: words("") },
  markup: { line: [], block: ["<!--", "-->"], quotes: "", multi: [], keywords: words("") },
  ini: { line: [";", "#"], quotes: "\"'", multi: [], keywords: words("true false") },
};

const FAMILY_OF: Readonly<Record<string, keyof typeof FAMILIES>> = {
  ts: "js",
  tsx: "js",
  js: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  java: "jvm",
  kt: "jvm",
  swift: "jvm",
  cs: "jvm",
  c: "c",
  h: "c",
  cpp: "c",
  hpp: "c",
  go: "go",
  rs: "rs",
  py: "py",
  rb: "rb",
  sh: "sh",
  bash: "sh",
  zsh: "sh",
  sql: "sql",
  yaml: "data",
  yml: "data",
  toml: "data",
  json: "json",
  jsonc: "json",
  css: "css",
  scss: "css",
  html: "markup",
  xml: "markup",
  ini: "ini",
};

/** The family of a file's type, or none: a Markdown file, a type the lexer does not know. */
export const familyOf = (file: string): string | undefined =>
  FAMILY_OF[linkFileExtension(file.split("/").at(-1) ?? "") ?? ""];

const isWordStart = (char: string): boolean => /[A-Za-z_]/.test(char);
const isWordChar = (char: string): boolean => /[A-Za-z0-9_]/.test(char);

/** What a scan carries from one line to the next. */
type Carry = { readonly closer: string; readonly token: "c" | "s" } | undefined;

type Pending = { token: CodeToken; text: string };

/** Adds `text` to the row, joined to the segment before it when the token is the same. */
const push = (row: Pending[], token: CodeToken, text: string): void => {
  if (text === "") return;
  const last = row.at(-1);
  if (last !== undefined && last.token === token) last.text += text;
  else row.push({ token, text });
};

// The index just after `closer` at or beyond `from` in `line`, or the line's length when it has
// none, with whether it was found. A backslash in a string takes the next character out.
const closeAt = (
  line: string,
  from: number,
  closer: string,
  escapes: boolean,
): { readonly end: number; readonly found: boolean } => {
  let at = from;
  while (at < line.length) {
    if (escapes && line[at] === "\\") {
      at += 2;
      continue;
    }
    if (line.startsWith(closer, at)) return { end: at + closer.length, found: true };
    at += 1;
  }
  return { end: line.length, found: false };
};

const scanLine = (
  line: string,
  family: Family,
  carried: Carry,
): { readonly row: Pending[]; readonly carry: Carry } => {
  const row: Pending[] = [];
  let at = 0;
  let carry = carried;
  if (line.length > CODE_LINE_CHARS) {
    // Too long to colour: plain, and the state it carries goes on unchanged.
    return { row: [{ token: "plain", text: line }], carry };
  }
  if (carry !== undefined) {
    const { end, found } = closeAt(line, 0, carry.closer, carry.token === "s");
    push(row, carry.token, line.slice(0, end));
    at = end;
    if (found) carry = undefined;
  }
  while (at < line.length && carry === undefined) {
    const char = line[at] as string;
    const comment = family.line.find((marker) => line.startsWith(marker, at));
    if (comment !== undefined) {
      push(row, "c", line.slice(at));
      at = line.length;
    } else if (family.block !== undefined && line.startsWith(family.block[0], at)) {
      const [open, close] = family.block;
      const { end, found } = closeAt(line, at + open.length, close, false);
      push(row, "c", line.slice(at, end));
      at = end;
      if (!found) carry = { closer: close, token: "c" };
    } else if (family.multi.find((quote) => line.startsWith(quote, at)) !== undefined) {
      const quote = family.multi.find((each) => line.startsWith(each, at)) as string;
      const { end, found } = closeAt(line, at + quote.length, quote, true);
      push(row, "s", line.slice(at, end));
      at = end;
      if (!found) carry = { closer: quote, token: "s" };
    } else if (family.quotes.includes(char)) {
      const { end } = closeAt(line, at + 1, char, true);
      push(row, "s", line.slice(at, end));
      at = end;
    } else if (isWordStart(char)) {
      let end = at + 1;
      while (end < line.length && isWordChar(line[end] as string)) end += 1;
      const word = line.slice(at, end);
      push(row, family.keywords.has(word) ? "k" : "plain", word);
      at = end;
    } else {
      push(row, "plain", char);
      at += 1;
    }
  }
  if (at < line.length) push(row, carry?.token ?? "plain", line.slice(at));
  return { row, carry };
};

/** The lines of `text`, as a file's own line ends divide them (`\n`, `\r\n` and a lone `\r`). */
export const linesOf = (text: string): readonly string[] => {
  const lines = text.split(/\r\n|\r|\n/);
  // A final line end does not start another line.
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines;
};

/**
 * The rows of `text`, coloured by the family of `file`'s type; plain rows for a type the lexer does
 * not know and for a file over the bound. Each row's segments, put together, are the line's text.
 */
export const lexCode = (text: string, file: string): readonly CodeRow[] => {
  const name = familyOf(file);
  const family = name === undefined ? undefined : FAMILIES[name];
  const lines = linesOf(text);
  if (family === undefined || text.length > CODE_COLOUR_CHARS) {
    return lines.map((line): CodeRow => (line === "" ? [] : [{ token: "plain", text: line }]));
  }
  const rows: CodeRow[] = [];
  let carry: Carry;
  for (const line of lines) {
    const scanned = scanLine(line, family, carry);
    carry = scanned.carry;
    rows.push(scanned.row);
  }
  return rows;
};
