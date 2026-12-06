# Askstage: design

How Askstage looks: the neutral board, the themes, the tokens and their override files, the brand screens, and motion. How it behaves is in `EXPERIENCE.md`. The reference rendering is `drafts/prototype-shell.html` (prototype 3); where it and this document differ, this document wins. Requirements: FR-15 to FR-19 and NFR-10 in `prd.md`; decisions AD-10, AD-11 and AD-15 in `spine.md`.

Two registers, kept apart (Q22):

- **The board** (header, question list, page frame, answers bar, chat, dialogs) is neutral and minimal, in the style of shadcn/ui, and follows the chosen theme.
- **The brand** (activation screen, closing screen, the header's wordmark) follows the MrBogomips web platform: dark blue-black ground, three inks, square shapes, the mark.

## 1. The board

- **Surfaces.** Three levels: `ground` (the page background, the list, the chat, the page frame and the answers bar), `surface` (options, chat messages, menus, dialogs) and `line` (1 px borders and splitters). No shadows on the board except menus and dialogs (`0 12px 32px rgba(0,0,0,.28)`).
- **Shape.** Radius 6 px on controls (buttons, options, list items, chat messages, inputs, the status chip); 8 px on panels (the page frame, the answers bar, menus, dialogs). No offset shadows, no pills.
- **Accent.** One ink, `ink-1`, set by the theme: the primary button's fill, the selected list item's left edge, a selected option's ring, the status dot, focus and hover borders, splitters on hover. The board never shows the brand's three-ink band.
- **Primary button.** Filled with `ink-1`, text in `on-ink`, weight 600; hover lowers opacity to .88. Other buttons are transparent with a `line` border, `ink-1` border on hover.
- **Targets.** Every control is at least 44 px high.
- **Type.** The board's sans is the system stack (`Inter, system-ui, -apple-system, "Segoe UI", sans-serif`): no font file is shipped for it. Body 15 px, line height 1.45; small 13 px; the page title 24 px weight 600. Labels (topic headers, the page head, chat authors, figure captions) use the mono font at 11 to 12 px, letter spacing .04em, upper case.
- **Status.** A status is never shown by colour alone: a list item says "Ready to send", "Sent", "Postponed", "Change asked · being rewritten" in words, and the colour (`ink-1`, `warn`) only reinforces it.
- **Read-only.** When the session is closed, the page body and the answers bar drop to 50% opacity, and the composer and answer buttons are hidden.

## 2. Themes

Five themes, each dark and light (Q21). Every theme shares the neutral greys; a theme sets only `ink-1` and `on-ink`. The first theme is Neutral, in the mode the system prefers; the choice is kept per user (D8).

| Token | Dark | Light |
|---|---|---|
| `ground` | #09090B | #FFFFFF |
| `surface` | #18181B | #F4F4F5 |
| `line` | #27272A | #E4E4E7 |
| `text` | #FAFAFA | #09090B |
| `body` | #D4D4D8 | #3F3F46 |
| `muted` | #A1A1AA | #6E6E77 |
| `warn` | #FBBF24 | #92400E |

| Theme | `ink-1` dark | `on-ink` dark | `ink-1` light | `on-ink` light |
|---|---|---|---|---|
| Neutral | #FAFAFA | #18181B | #18181B | #FAFAFA |
| Violet | #A78BFA | #0B0D14 | #6D28D9 | #FFFFFF |
| Blue | #60A5FA | #0B0D14 | #1D4ED8 | #FFFFFF |
| Green | #4ADE80 | #0B0D14 | #15803D | #FFFFFF |
| Rose | #FB7185 | #0B0D14 | #BE123C | #FFFFFF |

- **Contrast (NFR-10).** Every text token and every `ink-1` meets 4.5:1 on `ground` and `surface` in its mode, and `on-ink` meets 4.5:1 on `ink-1`. The lowest pairs are light Green on `surface` (4.56:1) and light `muted` on `surface` (4.59:1).
- **Deviation from the prototype.** The prototype's light `muted`, #71717A, gives 4.40:1 on the light `surface`; this document darkens it to #6E6E77, same hue.
- A theme and a mode are attributes on the root element (`data-theme`, `data-mode`), so switching needs no reload (AD-10).

## 3. Tokens and their override files

The shell's look is a set of CSS custom properties (AD-10). The tokens a user or a project can override (Q14):

| Group | Tokens |
|---|---|
| Colour | `ground`, `surface`, `line`, `text`, `body`, `muted`, `warn`, `ink-1`, `on-ink`, per mode |
| Font | `font-sans`, `font-mono`, `font-brand` (families only; no font file is loaded from an address) |
| Shape | `radius-control` (6 px), `radius-panel` (8 px) |
| Spacing | `space-1` to `space-6` (4, 8, 12, 16, 20, 24 px) |
| Motion | `animation` (on or off) |

- **Files.** A per-user file applies to every project; an optional file in the project wins over it. Both hold tokens only: no CSS, no script, no selectors. Their locations sit beside the configuration files carried over from AskBoard and are named in the user notes of the stream that builds them.
- **Order.** The shell's defaults, then the per-user file, then the project file. A value that fails validation (an unknown token, a colour that is not a colour) is ignored and named in the shell's diagnostics; the rest still applies.
- **Shape of a file:**

  ```json
  {
    "tokens": { "radius-control": "4px", "animation": "off" },
    "dark": { "ink-1": "#F59E0B" },
    "light": { "ink-1": "#B45309" },
    "themes": {
      "Amber": { "dark": { "ink-1": "#F5B942", "on-ink": "#0B0D14" }, "light": { "ink-1": "#8A5A00", "on-ink": "#FFFFFF" } }
    }
  }
  ```

  `themes` adds a theme to the five presets, shown last in the selector (D8). `dark` and `light` override the colours of every theme in that mode.
- **Pages.** A page may read the shell's tokens to match it (FR-18). The values reach the page as described in `page-contract.md`; a page that ignores them is valid.
- The agent passes no tokens (Q14).

## 4. The brand screens

The activation and closing screens, and the wordmark, follow the MrBogomips web platform (Q16, Q22). They do not follow the board's theme: they are always on the brand's dark ground.

| Brand value | |
|---|---|
| Ground | #0B0D14 |
| Text, body, muted | #F3F4F8, #C3C7D6, #8E94AB |
| Line | #272C3F |
| Inks | violet #9B7BFF, blue #5B9BFF, amber #F5B942 (provisional: see Open points) |
| Type | Hanken Grotesk for the wordmark and headings, Spline Sans Mono for the prompt and labels, both shipped with the plugin (SIL Open Font License) |
| Shape | radius 0 to 2 px; the primary link has a solid offset shadow in the second ink |

- **Wordmark.** "Ask" in weight 200 and "stage" in weight 900, no space, in Hanken Grotesk. In the header it is 20 px, in the board's `text` colour.
- **Mark.** Three shapes in a 96 px square field: a violet square bottom-left, a blue circle top-right, an amber quarter circle bottom-right, each 56 px; the circle and the quarter circle blend over the square with `mix-blend-mode: screen`.
- **Ink band.** Three equal 3 px segments in the three inks.
- **Activation screen.** The mark, the wordmark at display size (44 to 88 px, fluid), the ink band, and a typed prompt: `~/askstage $ <n> questions from your agent`.
- **Closing screen.** The mark; "That's a **wrap**." with the highlighter stroke in violet under "wrap"; the ink band; one line on why the session ended (agent closed, user closed); three figures counting up (answers sent, pages built, minutes from start to finish; D7); the tagline ("Askstage is the stage where your coding agent asks, and you decide. Local, open source, yours."); links: Star it on GitHub (primary), Read the docs, Give feedback, Report a bug; the signed line `~/mrbogomips $ Made with LOVE for the next generation of builders!`.

## 5. Motion

One easing curve, `cubic-bezier(.2,.8,.2,1)`, for every timed movement.

| Moment | What moves | Timing |
|---|---|---|
| Activation | The mark's three shapes fly in from left, top and right; the wordmark rises; the band draws; the highlighter strokes; the prompt types | 0 to 1.3 s |
| Lift | The activation screen slides up and away | starts at 1.45 s, 0.5 s long: under 2 s in all (Q17) |
| Board entrance | The list slides from the left, the chat from the right, the main area rises | 0.4 s each, staggered 0, 0.1 and 0.2 s |
| Closing | The board fades, then the closing screen's parts rise in turn and the figures count up | entrance under 2 s; the screen then stays |
| Status dot | Pulses while the agent works | 1.6 s loop, the only looping animation on the board |
| Hover | Borders and opacity | 0.15 s |

- **Limits.** The activation, lift included, and the closing screen's entrance stay under 2 s, as approved in prototype 3 (Q17); every other animation stays under 1 s (D6). No animation delays keyboard use: any key or click on the activation screen lifts it at once, and the board takes focus as soon as it is there.
- **The setting.** Animation on is the default; the `animation` token in a token file turns it off. Off means no transition and no keyframe anywhere: screens appear and disappear at once, the prompt shows in full, the figures show their final values.

## 6. Open points

- **Final brand inks.** Violet, blue and amber are assumed until Askstage has its number in the web platform's registry; then the mark and band take the registry's inks.
- **Reduced motion.** No decision covers the system's reduced-motion preference; until one does, only Askstage's own setting turns animation off.
