// The look the token files give, as the session process sends it (the `look` message).

import type { LookMessage } from "@askstage/contract";
import { type Look, PRESETS, type Theme } from "../look/tokens.ts";

/** The look the files give, from the session process's message: the presets, then the added themes. */
export const lookOf = (message: LookMessage): Look => ({
  themes: [
    ...PRESETS,
    ...message.themes.map((theme): Theme => ({ ...theme, preset: false }) as Theme),
  ],
  colours: message.colours,
  scalars: message.scalars as Look["scalars"],
  animation: message.animation,
});

/** The theme a stored name means: a name the look does not know shows the first theme. */
export const themeNamed = (look: Look, name: string): Theme =>
  look.themes.find((theme) => theme.name === name) ?? (look.themes[0] as Theme);
