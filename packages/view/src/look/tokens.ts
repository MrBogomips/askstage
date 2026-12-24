// The look's tokens: the neutral greys, the five presets, the shape, spacing and fonts, and the
// brand's fixed values. One table: the style sheet (css.ts), the page's tokens and the tests are
// all made from it. Names are the ones `docs/DESIGN.md` lists and `docs/page-contract.md` hands to
// a page.

import { HOVER_MS } from "./schedule.ts";

export const MODES = ["dark", "light"] as const;
export type Mode = (typeof MODES)[number];

export const COLOUR_TOKENS = [
  "ground",
  "surface",
  "line",
  "edge",
  "text",
  "body",
  "muted",
  "warn",
  "ink-1",
  "on-ink",
] as const;
export type ColourToken = (typeof COLOUR_TOKENS)[number];
export type Colours = Readonly<Record<ColourToken, string>>;
export type SomeColours = Readonly<Partial<Record<ColourToken, string>>>;

export const FONT_TOKENS = ["font-sans", "font-mono", "font-brand"] as const;
export const RADIUS_TOKENS = ["radius-control", "radius-panel"] as const;
export const SPACE_TOKENS = [
  "space-1",
  "space-2",
  "space-3",
  "space-4",
  "space-5",
  "space-6",
] as const;
export const SCALAR_TOKENS = [...FONT_TOKENS, ...RADIUS_TOKENS, ...SPACE_TOKENS] as const;
export type FontToken = (typeof FONT_TOKENS)[number];
export type RadiusToken = (typeof RADIUS_TOKENS)[number];
export type SpaceToken = (typeof SPACE_TOKENS)[number];
export type ScalarToken = (typeof SCALAR_TOKENS)[number];
export type Scalars = Readonly<Record<ScalarToken, string>>;

/** A token a file may set and a page receives: a colour or a scalar. */
export type Token = ColourToken | ScalarToken;
export type Tokens = Readonly<Record<Token, string>>;

type ThemeColours = Readonly<Record<Mode, SomeColours>>;
export type Theme = ThemeColours & {
  /** The value of the root element's `data-theme`. */
  readonly id: string;
  /** What the selector shows. */
  readonly name: string;
  /** A preset comes with the shell; any other theme comes from a token file. */
  readonly preset: boolean;
};

/** The neutral greys every theme shares, with the Neutral theme's ink. */
export const NEUTRALS: Readonly<Record<Mode, Colours>> = {
  dark: {
    ground: "#09090B",
    surface: "#18181B",
    line: "#27272A",
    edge: "#6B6B76",
    text: "#FAFAFA",
    body: "#D4D4D8",
    muted: "#A1A1AA",
    warn: "#FBBF24",
    "ink-1": "#FAFAFA",
    "on-ink": "#18181B",
  },
  light: {
    ground: "#FFFFFF",
    surface: "#F4F4F5",
    line: "#E4E4E7",
    edge: "#85858F",
    text: "#09090B",
    body: "#3F3F46",
    muted: "#6E6E77",
    warn: "#92400E",
    "ink-1": "#18181B",
    "on-ink": "#FAFAFA",
  },
};

const ON_INK_DARK = "#0B0D14";
const ON_INK_LIGHT = "#FFFFFF";

const preset = (name: string, dark?: string, light?: string): Theme => ({
  id: name.toLowerCase(),
  name,
  preset: true,
  dark: dark === undefined ? {} : { "ink-1": dark, "on-ink": ON_INK_DARK },
  light: light === undefined ? {} : { "ink-1": light, "on-ink": ON_INK_LIGHT },
});

/** The five presets, in the selector's order. A preset sets only the ink and the text on it. */
export const PRESETS: readonly Theme[] = [
  preset("Neutral"),
  preset("Violet", "#A78BFA", "#6D28D9"),
  preset("Blue", "#60A5FA", "#1D4ED8"),
  preset("Green", "#4ADE80", "#15803D"),
  preset("Rose", "#FB7185", "#BE123C"),
];

export const DEFAULT_THEME = "neutral";

export const SCALARS: Scalars = {
  "font-sans": 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  "font-mono": '"Spline Sans Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  "font-brand": '"Hanken Grotesk", system-ui, sans-serif',
  "radius-control": "6px",
  "radius-panel": "8px",
  "space-1": "4px",
  "space-2": "8px",
  "space-3": "12px",
  "space-4": "16px",
  "space-5": "20px",
  "space-6": "24px",
};

/** Custom properties of the shell that no file sets and no page receives. */
export const FIXED: Readonly<Record<string, string>> = {
  "text-body": "15px",
  "text-small": "13px",
  "text-label": "11.5px",
  "text-title": "24px",
  leading: "1.45",
  tracking: "0.04em",
  target: "44px",
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  "time-hover": `${HOVER_MS}ms`,
  "shadow-raised": "0 12px 32px rgba(0, 0, 0, 0.28)",
  // What comes from the agent is recessed (DESIGN.md, section 1, Shadows): the page frame's body on
  // its four edges, and the wells that hold an answer's summary and value. The shade is in `SHADE`.
  "recess-line": "color-mix(in srgb, var(--text) 10%, transparent)",
  "recess-edge": "color-mix(in srgb, var(--shade) 55%, transparent)",
  // One shadow to a line, as the formatter keeps a list of shadows in a generated sheet.
  "shadow-recess": `
    inset 0 3px 9px var(--shade),
    inset 0 -2px 7px var(--recess-edge),
    inset 3px 0 7px var(--recess-edge),
    inset -3px 0 7px var(--recess-edge),
    inset 0 0 0 1px var(--recess-line)`,
  "shadow-well": "inset 0 2px 5px var(--shade), inset 0 0 0 1px var(--recess-line)",
};

/** The shade of the recess, by mode: black at 65% in dark, at 16% in light. */
export const SHADE: Readonly<Record<Mode, string>> = {
  dark: "rgba(0, 0, 0, 0.65)",
  light: "rgba(0, 0, 0, 0.16)",
};

/** The look after the token files: what the shell applies, and what a page's tokens come from. */
export type Look = {
  /** The presets, then the themes the files added, in the selector's order. */
  readonly themes: readonly Theme[];
  /** Colours the files set for every preset, by mode. */
  readonly colours: ThemeColours;
  readonly scalars: Readonly<Partial<Scalars>>;
  readonly animation: boolean;
};

export const DEFAULT_LOOK: Look = {
  themes: PRESETS,
  colours: { dark: {}, light: {} },
  scalars: {},
  animation: true,
};

/** The theme of that ID, or Neutral when the look has none: a stale choice never breaks the board. */
export const themeOf = (look: Look, id: string): Theme =>
  look.themes.find((theme) => theme.id === id) ?? (PRESETS[0] as Theme);

/**
 * The colours of a theme in a mode: the neutral greys, then the theme, then what the files set
 * for every theme in that mode. A theme a file added keeps its own colours over those.
 */
export const coloursOf = (look: Look, themeId: string, mode: Mode): Colours => {
  const theme = themeOf(look, themeId);
  const layers = theme.preset
    ? [theme[mode], look.colours[mode]]
    : [look.colours[mode], theme[mode]];
  return { ...NEUTRALS[mode], ...layers[0], ...layers[1] };
};

/** Every token a page may read, with its value for a theme and a mode (FR-18). */
export const tokensOf = (look: Look, themeId: string, mode: Mode): Tokens => ({
  ...coloursOf(look, themeId, mode),
  ...SCALARS,
  ...look.scalars,
});

/** The activation screen's values. The brand screens carry their own and read none of the board's tokens. */
export const BRAND = {
  ground: "#0B0D14",
  text: "#F3F4F8",
  body: "#C3C7D6",
  muted: "#8E94AB",
  line: "#272C3F",
  violet: "#9B7BFF",
  blue: "#5B9BFF",
  amber: "#F5B942",
} as const;
export type BrandColour = keyof typeof BRAND;

/** What the brand screens draw as text or as a shape that carries meaning, and on what. */
export const BRAND_PAIRS: readonly { fore: BrandColour; back: BrandColour; limit: number }[] = [
  { fore: "text", back: "ground", limit: 4.5 },
  { fore: "body", back: "ground", limit: 4.5 },
  { fore: "muted", back: "ground", limit: 4.5 },
  { fore: "violet", back: "ground", limit: 3 },
  { fore: "blue", back: "ground", limit: 3 },
  { fore: "amber", back: "ground", limit: 3 },
  // The primary link: the brand ground as text on the first ink.
  { fore: "ground", back: "violet", limit: 4.5 },
];

/**
 * The closing screen's values: the wall of AskStage's room in the MrBogomips design. Copied from the web
 * platform's tokens, `roomColour("light", <name>, 356)` and `themeColour("light", "signal")`
 * (packages/tokens/src/room.ts), which never become a dependency (NFR-7).
 */
export const WALL = {
  wall: "#7E3052",
  /** A recess in the wall (`wall-2`): the text on a chalk button, the edge of the dot. */
  recess: "#6A2443",
  chalk: "#FEF4F7",
  /** `chalk-2`, chalk at 76%, laid on the wall: the edge of a button, never text. */
  soft: "#DFC5CF",
  /** The one yellow: the dot that travels. */
  signal: "#F8E035",
} as const;
export type WallColour = keyof typeof WALL;

/** What the wall carries as text or as a shape with a meaning, and on what. */
export const WALL_PAIRS: readonly { fore: WallColour; back: WallColour; limit: number }[] = [
  { fore: "chalk", back: "wall", limit: 4.5 },
  { fore: "recess", back: "chalk", limit: 4.5 },
  { fore: "soft", back: "wall", limit: 3 },
  { fore: "signal", back: "wall", limit: 3 },
];
