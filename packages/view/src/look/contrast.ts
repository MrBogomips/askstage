// WCAG 2.2 contrast between two colours, and the pairs the look must keep (NFR-10).

import type { Colours, ColourToken } from "./tokens.ts";

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Whether a value is a colour the look accepts: `#RGB` or `#RRGGBB`, nothing else. */
export const isHexColour = (value: unknown): value is string =>
  typeof value === "string" && HEX.test(value);

const channels = (colour: string): [number, number, number] => {
  if (!isHexColour(colour)) throw new TypeError(`not a colour: ${JSON.stringify(colour)}`);
  const digits = colour.slice(1);
  const long = digits.length === 3 ? [...digits].map((d) => d + d).join("") : digits;
  const value = Number.parseInt(long, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

const linear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (colour: string): number => {
  const [r, g, b] = channels(colour);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

/** The contrast ratio of two colours, from 1 to 21. Throws on a value that is not a colour. */
export const contrast = (a: string, b: string): number => {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

export type Pair = { fore: ColourToken; back: ColourToken; limit: number };

const TEXT_LIMIT = 4.5;
const GRAPHIC_LIMIT = 3;
const SURFACES = ["ground", "surface"] as const;
const TEXT_COLOURS = ["text", "body", "muted", "warn", "ink-1"] as const;

/** Every pair the board draws: text on both surfaces, the primary button's text, a field's border. */
export const PAIRS: readonly Pair[] = [
  ...TEXT_COLOURS.flatMap((fore) => SURFACES.map((back) => ({ fore, back, limit: TEXT_LIMIT }))),
  { fore: "on-ink", back: "ink-1", limit: TEXT_LIMIT },
  ...SURFACES.map((back) => ({ fore: "edge" as const, back, limit: GRAPHIC_LIMIT })),
];

export type Finding = Pair & { ratio: number };

/** The pairs of a set of colours that fall under their limit, with the ratio found. */
export const findings = (colours: Colours): Finding[] =>
  PAIRS.map((pair) => ({
    ...pair,
    ratio: contrast(colours[pair.fore], colours[pair.back]),
  })).filter((found) => found.ratio < found.limit);
