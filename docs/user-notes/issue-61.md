# Issue #61: the tokens a page receives

These notes say what a page author can rely on in `state.theme.tokens`. The docsite is written from them.

## What a page receives

- **Colours.** `ground`, `surface`, `line`, `edge`, `text`, `body`, `muted`, `warn`, `ink-1`, `on-ink`, for the theme and mode the board shows. As before.
- **Fonts.** `font-sans`, `font-mono`, `font-brand`: a list of font family names, for example `"Inter", system-ui, -apple-system, "Segoe UI", sans-serif`. The board writes each family as a quoted name, or as a bare keyword for a generic one (`system-ui`, `sans-serif`), whatever the token file wrote.
- **Radii.** `radius-control` (default `6px`) and `radius-panel` (default `8px`), from `0px` to `24px`.
- **Spaces.** `space-1` to `space-6` (default `4px`, `8px`, `12px`, `16px`, `20px`, `24px`), each from `0px` to one and a half times its default.
- The values are those of the board now: the theme, the mode, and the user's and the project's token files applied. When one changes (a theme or a mode switch, a token file read again), the page gets `state` again.

## What a page does not receive

- The type sizes, the line height, the tracking, the easing, the durations, the target size, the shadow and `animation`. A page writes its own.
- A font file, a `@font-face` rule or an address. A font token is family names and nothing more.

## Fonts the page cannot use

AskStage's own fonts (Hanken Grotesk and Spline Sans Mono) are part of the board's own document and are not available inside the page's frame. A page that names `font-brand`, or `font-sans` or `font-mono` on a machine that has not installed their first names, gets the next family of the list. End every font stack with a generic family outside the `var()` (`var(--font-sans, system-ui), sans-serif`), as the example pages do. Which fonts show also depends on the fonts installed on the user's machine.

## Checks and fallbacks

- The board checks every value again before it sends it: a colour is `#RGB` or `#RRGGBB`, a radius and a space are a number of pixels within the bounds above, a font is up to 8 family names. A value that fails is left out of `state`, never passed through. The board's own token-file checks already stop such values; the second check is a guard.
- So a page writes each use with a fallback, `var(--space-2, 8px)`, which is also what shows before the first `state`.

## What can go wrong

- A page that sets `--space-2` for its own purpose is overwritten when it applies every token of `state.theme.tokens`. Use another name for a value of the page's own, or apply only the tokens the page uses.
- A page that names a font in its CSS other than through these tokens gets what the user's machine has: the shell's fonts are not there.
