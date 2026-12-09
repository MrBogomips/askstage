// Whether a document writes a target as an address (page contract, section 3.1; threat model T-16,
// F9). The session process asks it of each document on the way before it follows a target, and the
// shell can ask it of the document it shows. No parser runs: the text is scanned for the target and
// each place it stands in is looked at, so the target must stand right after the `(` of a link or a
// picture or the `]:` of a reference, with only blanks and at most one `<` between, and be ended by
// `)`, `>`, `#`, a blank or the end of the text. A blank is a space, a tab or a line end, and a `\r`
// is a line end. An address written so inside a code block counts: nothing here knows a block. One
// written with a backslash escape or a character reference is not found as the parser reads it.
//
// The scan takes no pattern from the target. It reads the text once (the target is searched for
// with a failure table, so no text makes it go back) and looks at the blanks before each place the
// target stands in; those runs are disjoint, since a target does not begin with a blank. Its cost is
// the length of the text and of the target. Pure ECMAScript.

const isBlank = (char: string | undefined): boolean =>
  char === " " || char === "\t" || char === "\n" || char === "\r";

// What may follow the target: the end of the text, `)`, `>`, `#` or a blank.
const endsAddress = (char: string | undefined): boolean =>
  char === undefined || char === ")" || char === ">" || char === "#" || isBlank(char);

// The position just before the blanks that end at `from` (exclusive of `from`).
const beforeBlanks = (text: string, from: number): number => {
  let at = from;
  while (at >= 0 && isBlank(text[at])) at -= 1;
  return at;
};

// The failure table of the target: for each prefix, the length of its longest proper prefix that is
// also its suffix (Knuth, Morris, Pratt), so the scan of the text never goes back.
const failureTable = (target: string): number[] => {
  const table: number[] = [0];
  let held = 0;
  for (let at = 1; at < target.length; at += 1) {
    while (held > 0 && target[at] !== target[held]) held = table[held - 1] as number;
    if (target[at] === target[held]) held += 1;
    table.push(held);
  }
  return table;
};

// Whether the place the target ends at (exclusive) stands as an address: what follows ends one, and
// what comes before is a `(` or a `]:` through blanks and at most one `<`.
const standsAsAddress = (text: string, from: number, end: number): boolean => {
  if (!endsAddress(text[end])) return false;
  let at = beforeBlanks(text, from - 1);
  if (text[at] === "<") at = beforeBlanks(text, at - 1);
  return text[at] === "(" || (text[at] === ":" && text[at - 1] === "]");
};

/** Whether `text` writes `target` as the address of a link, a picture or a reference. */
export const documentWritesTarget = (text: string, target: string): boolean => {
  // An address that begins or ends with a blank cannot be told from the blanks around it.
  if (target === "" || isBlank(target[0]) || isBlank(target[target.length - 1])) return false;
  const table = failureTable(target);
  let matched = 0;
  for (let at = 0; at < text.length; at += 1) {
    while (matched > 0 && text[at] !== target[matched]) matched = table[matched - 1] as number;
    if (text[at] === target[matched]) matched += 1;
    if (matched === target.length) {
      if (standsAsAddress(text, at + 1 - target.length, at + 1)) return true;
      matched = table[matched - 1] as number;
    }
  }
  return false;
};
