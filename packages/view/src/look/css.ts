// The two generated style sheets: the tokens (from tokens.ts) and the motion (from schedule.ts).
// The files under css/ are these functions' output, kept in step by css.test.ts.

import {
  ACTIVATION,
  BOARD_ENTRANCE,
  CLOSING,
  KEYFRAMES,
  STATUS_PULSE_MS,
  type Step,
  TAB_PULSE_MS,
  TAB_PULSES,
} from "./schedule.ts";
import {
  BRAND,
  COLOUR_TOKENS,
  FIXED,
  type Mode,
  NEUTRALS,
  PRESETS,
  SCALARS,
  SHADE,
  type SomeColours,
} from "./tokens.ts";

const HEADER =
  "/* Generated from %s by css.ts: change the table, then run the test with LOOK_WRITE=1. */";

const rule = (selector: string, declarations: readonly string[], indent = ""): string =>
  [`${indent}${selector} {`, ...declarations.map((d) => `${indent}  ${d};`), `${indent}}`].join(
    "\n",
  );

const lightOnly = (block: string): string => `@media (prefers-color-scheme: light) {\n${block}\n}`;

const custom = (values: Readonly<Record<string, string>>, prefix = ""): string[] =>
  // A value that starts on its own line (a list of shadows) has no space left after the colon.
  Object.entries(values).map(([name, value]) =>
    `--${prefix}${name}: ${value}`.replace(": \n", ":\n"),
  );

// Biome writes colours in lower case; so does this, to leave the generated files as formatted.
const colours = (values: SomeColours): string[] =>
  COLOUR_TOKENS.filter((token) => values[token] !== undefined).map(
    (token) => `--${token}: ${(values[token] as string).toLowerCase()}`,
  );

const scheme = (mode: Mode, values: SomeColours): string[] => [
  `color-scheme: ${mode}`,
  ...colours(values),
  `--shade: ${SHADE[mode]}`,
];

// With no `data-mode` on the root, the system's preference picks the mode, so the first paint is
// right before any script runs. Dark is the base; light is stated twice, by attribute and by
// preference.
const themeRules = (): string[] =>
  PRESETS.filter((theme) => colours(theme.dark).length > 0).flatMap((theme) => {
    const root = `:root[data-theme="${theme.id}"]`;
    return [
      rule(root, colours(theme.dark)),
      rule(`${root}[data-mode="light"]`, colours(theme.light)),
      lightOnly(rule(`${root}:not([data-mode])`, colours(theme.light), "  ")),
    ];
  });

const brand = (): string[] =>
  Object.entries(BRAND).map(([name, value]) => `--b-${name}: ${value.toLowerCase()}`);

/** The tokens as custom properties: the fixed ones, the scalars, the two modes, the presets. */
export const tokensCss = (): string =>
  [
    HEADER.replace("%s", "tokens.ts"),
    rule(":root", [...custom(FIXED), ...custom(SCALARS), ...scheme("dark", NEUTRALS.dark)]),
    rule(':root[data-mode="light"]', scheme("light", NEUTRALS.light)),
    lightOnly(rule(":root:not([data-mode])", scheme("light", NEUTRALS.light), "  ")),
    ...themeRules(),
    "/* The brand screens carry their own values and read none of the board's. */",
    rule(".as-brand", brand()),
    "",
  ]
    .join("\n\n")
    .replace(/\n\n$/, "\n");

const keyframes = (): string[] =>
  Object.entries(KEYFRAMES).map(([name, [stop = "", ...declarations]]) =>
    [`@keyframes ${name} {`, rule(stop, declarations, "  "), "}"].join("\n"),
  );

const animation = (step: Step): string =>
  `animation: ${step.keyframes} ${step.duration}ms var(--ease) ${step.delay}ms both`;

const steps = (scope: string, list: readonly Step[]): string[] =>
  list.map((step) =>
    rule(`${scope}${step.selector === "" ? "" : ` ${step.selector}`}`, [animation(step)]),
  );

// Stopping motion must win over every rule, whatever its weight.
const IGNORE =
  "/* biome-ignore-all lint/complexity/noImportantStyles: stopping motion wins over every rule */";
const STILL = ["animation: none !important", "transition: none !important"];
const everything = (root: string): string =>
  [`${root} *`, `${root} *::before`, `${root} *::after`].join(",\n");

/** The motion: every timed movement of the screens and the board, and the two ways to stop it. */
export const motionCss = (): string =>
  [
    `${HEADER.replace("%s", "schedule.ts")}\n${IGNORE}`,
    ...keyframes(),
    ...steps('.as-brand[data-screen="activation"][data-phase="run"]', ACTIVATION.steps),
    rule('.as-brand[data-phase="lift"]', [
      "transform: translateY(-100%)",
      `transition: transform ${ACTIVATION.lift}ms var(--ease)`,
    ]),
    ...steps('.as-brand[data-screen="closing"][data-phase="run"]', CLOSING.steps),
    ...steps("[data-entering]", BOARD_ENTRANCE),
    rule('.as-status[data-agent="working"] .as-status-dot', [
      `animation: as-pulse ${STATUS_PULSE_MS}ms ease-in-out infinite`,
    ]),
    rule(".as-drawer-tab[data-pulse]", [
      `animation: as-tab-pulse ${TAB_PULSE_MS}ms ease-in-out ${TAB_PULSES}`,
    ]),
    "/* Animation off (the `animation` token), or the system asks for reduced motion (#4). */",
    rule(everything(':root[data-animation="off"]'), STILL),
    `@media (prefers-reduced-motion: reduce) {\n${rule(everything(":root").replaceAll("\n", "\n  "), STILL, "  ")}\n}`,
    "",
  ]
    .join("\n\n")
    .replace(/\n\n$/, "\n");
