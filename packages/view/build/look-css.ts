// The look's style sheets as one text for the shell's document: `look.css` with each of its imports
// in place, and the two font files inline as `data:` addresses. The board page's policy admits
// fonts from `data:` only (`boardPagePolicy`), so no font is fetched and no route serves one.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CSS_FOLDER = new URL("../src/look/css/", import.meta.url);
const IMPORT = /^@import "\.\/([a-z-]+\.css)";\n?/gm;
const FONT = /url\("(\.\.\/fonts\/[A-Za-z-]+\.woff2)"\)/g;

const read = (name: string): string =>
  readFileSync(fileURLToPath(new URL(name, CSS_FOLDER)), "utf8");

/** The whole look: tokens, fonts, base, board, brand and motion, in the order `look.css` names. */
export function lookCss(): string {
  const whole = read("look.css").replace(IMPORT, (_, name: string) => `${read(name)}\n`);
  if (whole.includes("@import"))
    throw new Error("the look imports a sheet this build cannot place");
  return whole.replace(FONT, (_, path: string) => {
    const bytes = readFileSync(fileURLToPath(new URL(path, CSS_FOLDER)));
    return `url("data:font/woff2;base64,${bytes.toString("base64")}")`;
  });
}
