// What the builder reads of the parser's token list: the text a token stands for, with the few
// character references the parser leaves in it. Pure; nothing here makes a node.

import type { Token, Tokens } from "marked";

/** The character references the view resolves in a run of text; the parser resolves the numeric ones itself. */
const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** The text of a run, with `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;` and `&nbsp;` as the characters they name. */
export const decodeEntities = (text: string): string =>
  text.replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "");

/** The inline tokens of a token that has some, or none. */
export const childrenOf = (token: Token): readonly Token[] | undefined =>
  "tokens" in token ? (token.tokens as readonly Token[] | undefined) : undefined;

/** The plain text of inline tokens, as a reader sees it: no markup, no address, no task box. */
export const plainOf = (tokens: readonly Token[]): string =>
  tokens
    .map((token): string => {
      switch (token.type) {
        case "escape":
        case "codespan":
          return (token as Tokens.Escape).text;
        case "br":
          return " ";
        case "html":
        case "checkbox":
          return "";
        case "image":
          return (token as Tokens.Image).text;
        default: {
          const inner = childrenOf(token);
          return inner === undefined
            ? decodeEntities((token as Tokens.Text).text ?? "")
            : plainOf(inner);
        }
      }
    })
    .join("");
