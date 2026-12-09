# AskStage: design

How AskStage looks: the neutral board, the themes, the tokens and their override files, the brand screens, and motion. How it behaves is in `EXPERIENCE.md`. It is built as the look module, `packages/view/src/look/`, and shown without the shell by the demo page under `packages/view/demo/`; `drafts/prototype-shell.html` (prototype 3) is where it started. Where the prototype and this document differ, this document wins. Requirements: FR-15 to FR-19 and NFR-10 in `prd.md`; decisions AD-10, AD-11 and AD-15 in `spine.md`.

Two registers, kept apart (Q22):

- **The board** (header, question list, page frame, answers bar, chat, dialogs) is neutral and minimal, in the style of shadcn/ui, and follows the chosen theme.
- **The brand** (activation screen, closing screen, the header's wordmark) follows the MrBogomips web platform: dark blue-black ground, three inks, square shapes, the mark.

## 1. The board

- **Surfaces.** Three levels: `ground` (the page background, the list, the chat, the page frame and the answers bar), `surface` (options, chat messages, menus, dialogs) and `line` (1 px borders and splitters; decoration only: nothing is told by a border alone, so `line` has no contrast limit). A fourth colour, `edge`, draws the border of a field the user types in, at 3:1 or more on both surfaces, so that the field is found without its text (WCAG 1.4.11). No shadows on the board except menus and dialogs (`0 12px 32px rgba(0,0,0,.28)`).
- **Shape.** Radius 6 px on controls (buttons, options, list items, chat messages, inputs); 8 px on panels (the page frame, the answers bar, menus, dialogs, the frame of a segmented choice). No offset shadows, no pills. Two marks are not controls and keep a shape of their own: a theme's dot, a circle of its ink, and the meter's segments, 2 px.
- **Accent.** One ink, `ink-1`, set by the theme: the primary button's fill, the selected list item's left edge, a selected option's ring, the status dot, hover borders, splitters on hover. The board never shows the brand's three-ink band.
- **Primary button.** Filled with `ink-1`, text in `on-ink`, weight 600; hover adds a 3 px ring of the ink at 35% around it. The fill is never dimmed on hover: at .88, as in the prototype, the text of light Green fell to 4.05:1. A primary button that cannot act is never the ink dimmed, which reads as a slab: the header's "Send answers" is an outline in `line` with `muted` words, and "Send these answers" in the answers bar, where an outline beside the reason's field would be taken for another field, is a fill of `line` with `muted` words. One that only waits (the hold after a page's change, `aria-disabled`) keeps its ink, dimmed, so it does not flicker. Other buttons are transparent with a `line` border, `ink-1` border on hover; the composer's Send, which stands beside a field, has an `edge` border. A chosen option of the plain question has a ring in `ink-1` and a tick: a shape, not a colour alone.
- **Quiet buttons.** A control that is not an action on the answers (View, Help, "Close session", "Ask for a change", the composer's Cancel) is quiet: `body` text, no border, and a `surface` ground when pointed at or while its menu is open. The focus outline is the board's own. Under 700 px wide the header's quiet buttons are words in a `line` border, without their icons.
- **Menus and chosen values.** A menu's groups have mono labels; its items are an icon and words; a line of plain words in a menu is sentence case, `muted`, at the labels' edge. A group whose values exclude each other shows them all: the themes as a grid of two columns, each a dot and a name, the mode and the list's form as a segmented choice, three values in one frame. The chosen value has a 2 px ring in `ink-1` inside it and weight 600; a switch (Animation, Next question after Send) has a box with a tick. The same ring marks every chosen value, in every theme. In a window under 480 px wide a menu hangs from the header, 8 px from the window's edge, and not from its button, so it is whole inside the window wherever the button falls.
- **Icons.** One set drawn for the board, in `packages/view/src/shell/`: 16 px (14 px beside small text), one stroke of 1.5 px with round ends, the colour of the text beside it, inline in the document. No icon file is fetched and no icon library is adopted. An icon stands beside its words; it stands alone only on a control that keeps an accessible name (the page head's pencil in the shortest row). The states' icons are a tick in a circle (sent), an arrow up in a circle (ready), a pause in a circle (postponed), a cross in a circle (declined), a dashed circle (open, not answered) and a pencil (change asked).
- **Progress.** The count is `text` at body size, its figure in weight 700; the figures beside the meter are small, a figure in `text` and its word in `muted`, "ready" with its icon in `ink-1` and "postponed" in `warn`. The meter is 10 px high and at most 148 px wide. A segment says its state by its shape: a block of `ink-1` (sent), a 2 px outline of `ink-1` (ready), two bars of `warn` (postponed), a dash of `muted` (declined), the track in `line` (open, not answered). Past 16 questions it is one bar, sent full and ready striped.
- **Focus.** A control that has keyboard focus shows a 2 px outline in `ink-1`, 2 px away from it; inside a list item or a menu the outline sits inside the item. Focus is never shown by a border colour alone.
- **Targets.** Every control is at least 44 px high; 36 px in a window under 480 px wide or under 520 px high (Issue #48), where a step of the strip is 28 px. A value of a segmented choice is a control. The composer's Cancel, in the line above the box, is 12 px lower than the others. A segment of the meter is a pointer's shortcut to a question the list also reaches, and no stop of the Tab key: its area for a click is the meter's row, at least 24 px high, and as wide as the segment (Issue #91).
- **Type.** The board's sans is the system stack (`Inter, system-ui, -apple-system, "Segoe UI", sans-serif`): no font file is shipped for it. Body 15 px, line height 1.45; small 13 px; there is no page title above the page (the head carries the page's facts). Labels (topic headers, the page head, chat authors, figure captions, a menu's group labels) use the mono font at 11 to 12 px, letter spacing .04em, upper case. A label never changes the case of the product's name or of a file's path: the page's file and "AskStage" are written as they are. In a window under 700 px wide or under 520 px high the header's type is drawn smaller when a token file names a face in which the header's own words are wider than in the board's: by the factor that makes them as wide (`font-size-adjust` with `ch-width`, set by the shell from a measure of those words in both faces: `header-fit.ts`, `header.css`), so that the main area keeps its room (in most faces the header then wraps its rows as it does in the board's face; in a face as tall as Zapfino it can keep one row more in the narrowest windows) (threat model, T-4). A face whose words are narrower keeps its size, and so does the board's own.
- **Status.** A status is never shown by colour alone: a list item says "Ready to send", "Sent", "Postponed", "Change asked · rewriting" in words, with the state's icon before them, and the colour (`ink-1`, `warn`) only reinforces it; a segment of the meter says it by shape, and the figures beside the meter say it again in words.
- **Read-only.** When the session is closed, the agent's page drops to 50% opacity (a plain question keeps its contrast: it is the shell's own text), the composer and the answer buttons are hidden, and the page head says "Read-only". The answers bar keeps its full contrast: it is the shell's own text, and the user may still read what was and was not sent.
- **Marks.** The marks of the answers bar ("Produced by the page", "Typed in the shell", "From an earlier version of the page", "Changed since you read the value") are mono labels in a 1 px box: `line` and `muted` for the origin, `warn` for the two that ask for a second look. The exact value shows in the mono font on `surface`, wrapped, never cut.
- **Links.** A link's row in the Links dialog is the kind's icon and the name in `text` at body size, weight 600; the kind as a mono label in a 1 px box, like a mark of origin; the target in the mono font at small size on `surface`, wrapped, never cut; then its controls, ordinary buttons (a `line` border, `ink-1` on hover). The three kinds have an icon each: a globe (web page), a page with lines (Markdown file), a page with a folded corner (document); the head's "Links" has a chain link. An outcome under a row is small text, `muted` when it says the system was asked and `warn` when nothing opened. The head's "Links" is a quiet button like "Ask for a change": the chain link, the word and the number, which is mono and `muted`; where the page's bar is short the word goes and the icon and the number stay (`shell-seams.md`, section 2). The line that says the links changed, and the one shown over the network, are small text in a 1 px `line` box, `body`; they are one line of the dialog each and take no colour of their own.
- **The Markdown view.** A dialog that takes the window but for a 24 px margin, at most 920 px wide. The document is set in the board's own type on `ground`, in a column of at most 72 characters: headings in `text`, weight 600, from 22 px down to body size, the first two with a `line` rule under them; body in `body`; code in the mono font on `surface`, a block with the panel radius, scrolling sideways and never wrapped; a quotation with a 2 px `line` edge on its left, in `muted`; a table with `line` borders and a header row on `surface`, scrolling sideways when wider than the column; a task's box drawn as the menu's check box, not a control. A link in the document is `text`, underlined; what stands for a picture is small, `muted`, in a dashed `line` box, and a picture of the project that has arrived takes its place as itself: in proportion, never wider than the document, in the line it was written in. The bar at the foot is on `surface` with a `line` rule above it, and shows an address in the mono font, wrapped, never cut. The head is the title in `text`, the file's path under it in the mono font in `muted`, and the controls at its right ("Back" first, while the user has followed a link of the document to another file), which wrap under the title below 600 px wide; only the document scrolls, so the head and the bar keep their size. Under 480 px wide or 520 px high the margin is 12 px and the spacing closes up. The document follows the theme and the mode like the rest of the board, and a file changes nothing of the look: it brings no style.
- **Network notice.** The header's notice that the board is reached over the network and unencrypted is text in `warn` with a `warn` border, never an icon alone.

## 2. Themes

Five themes, each dark and light (Q21). Every preset shares the neutral greys; a preset sets only `ink-1` and `on-ink`. The first theme is Neutral, in the mode the system prefers; the choice is kept per user (D8).

| Token | Dark | Light |
|---|---|---|
| `ground` | #09090B | #FFFFFF |
| `surface` | #18181B | #F4F4F5 |
| `line` | #27272A | #E4E4E7 |
| `edge` | #6B6B76 | #85858F |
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

- **Contrast (NFR-10).** `text`, `body`, `muted`, `warn` and every `ink-1` meet 4.5:1 on `ground` and `surface` in their mode, and `on-ink` meets 4.5:1 on `ink-1`; `edge` meets 3:1 on both. The lowest text pairs are light Green on `surface` (4.56:1) and light `muted` on `surface` (4.59:1). The module's tests compute every pair from the values that ship, and fail under the limit.
- **Deviation from the prototype.** The prototype's light `muted`, #71717A, gives 4.40:1 on the light `surface`; this document darkens it to #6E6E77, same hue.
- A theme and a mode are attributes on the root element (`data-theme`, `data-mode`), so switching needs no reload (AD-10). With no `data-mode`, the mode is the one the system prefers, so the first paint is right before any script runs.

## 3. Tokens and their override files

The shell's look is a set of CSS custom properties (AD-10). The tokens a user or a project can override (Q14):

| Group | Tokens |
|---|---|
| Colour | `ground`, `surface`, `line`, `edge`, `text`, `body`, `muted`, `warn`, `ink-1`, `on-ink`, per mode |
| Font | `font-sans`, `font-mono`, `font-brand` (families only; no font file is loaded from an address) |
| Shape | `radius-control` (6 px), `radius-panel` (8 px) |
| Spacing | `space-1` to `space-6` (4, 8, 12, 16, 20, 24 px) |
| Motion | `animation` (on or off) |

The shell has more custom properties than these (the type sizes, the line height, the tracking, the easing curve, the durations, the target of 44 px, or 36 px in a small window, the shadow of menus and dialogs). They are fixed: a file cannot set them, and a page does not receive them.

- **Files.** A per-user file applies to every project; an optional file in the project wins over it. Both hold tokens only: no CSS, no script, no selectors. They are named `tokens.json` and sit beside the configuration files: the per-user file at `$XDG_CONFIG_HOME/askstage/tokens.json` (else `~/.config/askstage/tokens.json`), the project's at `.askstage/tokens.json` in the project folder. The session process reads and checks them each time a board connects, and sends the board the checked values and what it ignored, never a file's text; AskStage never writes them. A file that cannot be read, or that others on the machine can write, is ignored whole and named.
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

  `themes` adds a theme to the five presets, shown last among the View menu's themes, with a dot of its own ink (D8); a name longer than its cell is cut with an ellipsis. `dark` and `light` override the colours of every preset in that mode; a theme the files add keeps its own colours over them. A theme of the project file replaces a theme of the same name in the per-user file; names are compared without case, and with spaces and `-` taken as the same. A name holds letters, digits, spaces and `-`, as the kept preference does (`shell-seams.md`, section 7.1): a theme named otherwise is ignored and said under "Token files". A file's `dark` and `light` are checked before its own themes are read.
- **What a value may be** (threat model, T-14). Each value is checked on its own, and nothing else is accepted:

  | Token | Accepted |
  |---|---|
  | A colour | `#RGB` or `#RRGGBB`, nothing else: no names, no functions, no transparency |
  | A font | Up to 8 family names separated by commas; a name is letters, digits, spaces, `-` and `_`, starting with a letter, up to 64 characters, with or without quotes |
  | `radius-control`, `radius-panel` | A number of pixels from `0px` to `24px` |
  | `space-1` to `space-6` | A number of pixels from `0px` to one and a half times the token's default (`6px`, `12px`, `18px`, `24px`, `30px`, `36px`): up to there the board keeps the answers' controls and rows in view |
  | `animation` | `on` or `off` |
  | A theme's name | 1 to 24 letters, digits, spaces and `-`, starting with a letter and not ending with a space, not the name of a preset; at most 8 themes in all |

  A file is a JSON object of at most 64 KiB.
- **Colours are also checked together** (threat model, T-4 and T-8). The shell's own marks and notices are drawn in these colours, and a project file comes with a repository, not from the user. So the colours a file sets for a mode stand only if every theme then keeps every pair of section 2 at its limit; otherwise the colours of that mode are ignored whole, and the diagnostics name the first pair that would fail, with its ratio. The same holds for the colours of a theme a file adds: a mode that fails shows in the shared greys and ink. Whatever the files hold, every theme of the result meets NFR-10.
- **How they are applied.** The presets are a fixed style sheet. Values from a file are set one by one as custom properties on the root element, after validation; no style sheet is ever written from a file's text.
- **Pages.** A page may read the shell's tokens to match it (FR-18): the colours, the fonts, the radii and the spaces of the table above, not the fixed properties and not `animation`. The values reach the page as described in `page-contract.md`, each checked by shape again before it is sent. A font reaches a page as family names only: the shell's own two font files are inline in the shell's document and are not available in the page's frame, so a page that names `font-brand` or `font-mono` gets the fallback families of the list. A page that ignores the tokens is valid.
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

The screens carry these values themselves and read none of the board's tokens: a theme, a mode or a token file never reaches them, but for `animation`.

- **Wordmark.** "Ask" in weight 200 and "Stage" in weight 900, no space, in Hanken Grotesk. In the header it is 20 px, in the board's `text` colour.
- **Mark.** Three shapes in a square field of 96 units: a violet square bottom-left, a blue circle top-right, an amber quarter circle bottom-right, each 56 units; the circle and the quarter circle blend over the square with `mix-blend-mode: screen`. It is one drawing that scales: 96 px on the activation screen, 64 px beside the wordmark on the closing screen.
- **Ink band.** Three equal 3 px segments in the three inks.
- **Activation screen.** The mark, the wordmark at display size (44 to 88 px, fluid), the ink band, and a typed prompt: `~/askstage $ <n> questions from your agent` ("1 question" for one).
- **Closing screen.** The mark and the wordmark side by side, on one baseline (the mark 64 px, the wordmark 36 to 48 px, fluid, in the brand's text colour); "That's a **wrap**." with the highlighter stroke under "wrap" (the violet at 70% on the ground, #705AB9, so that the headline keeps 4.5:1 where it crosses the stroke); the ink band; one line on why the session ended (agent closed, user closed); three figures counting up (answers sent, pages built, minutes from start to finish, each label in the singular for one; D7); the tagline ("AskStage is the stage where your coding agent asks, and you decide. Local, open source, yours."); four actions: Star it on GitHub (primary), Read the docs, Give feedback, Report a bug; the signed line `~/mrbogomips $ Made with LOVE for the next generation of builders!`.

## 5. Motion

One easing curve, `cubic-bezier(.2,.8,.2,1)`, for every timed movement.

| Moment | What moves | Timing |
|---|---|---|
| Activation | The mark's three shapes fly in from left, top and right; the wordmark rises; the band draws; the prompt types | 0 to 1.2 s |
| Lift | The activation screen slides up and away | starts at 1.4 s, 0.45 s long: 1.85 s in all (Q17) |
| Board entrance | The list slides from the left, the chat from the right, the main area rises | 0.4 s each, staggered 0, 0.1 and 0.2 s |
| Closing | The board fades (0.3 s), then the mark assembles, the headline rises, the highlighter strokes, the closing screen's parts rise in turn and the figures count up | 1.8 s in all, the fade included; the screen then stays |
| Status dot | Pulses while the agent works | 1.6 s loop, the only looping animation on the board |
| Hover | Borders, backgrounds and the primary button's ring | 0.15 s |

- **Limits.** The activation, lift included, and the closing screen's entrance stay under 2 s, as approved in prototype 3 (Q17); every other animation stays under 1 s (D6). The timings are one table in the module, which its style sheet and its tests are both made from. The figures count up in a fixed 0.8 s whatever their value. No animation delays keyboard use: any key or click on the activation screen lifts it at once; while it lifts (0.45 s) the screen still takes the clicks on it and the board under it takes none, and the board takes focus when the screen is gone.
- **The setting.** Animation on is the default; the user's animation preference (`shell-seams.md`, section 7) or the `animation` token in a token file turns it off, either one. Off means no transition and no keyframe anywhere: the activation screen is not shown and the board shows directly; the closing screen appears at once, whole, with the figures at their final values.
- **Reduced motion** (#4). When the system asks for reduced motion, the shell behaves as with animation off, whatever the setting says. This differs from the MrBogomips web platform, which keeps its motion: the shell is a working tool opened many times a day.

## 6. What the shell puts on its elements

The look styles class names and reads state from attributes; it never asks for a class to say a state. The style sheets are `packages/view/src/look/css/` (entry `look.css`); the list below is what they expect.

| Where | Classes | State |
|---|---|---|
| Root element | | `data-theme`, `data-mode` (`dark`, `light`; absent: as the system prefers), `data-animation="off"`, `data-list` (`rail`, `strip`), `data-closed`; on the body, `data-starting` until the board is first drawn |
| Body | `as-shell` | |
| The board's element under the brand screens (the shell's `root`) | | `data-entering` during the board's entrance; `inert` while the activation screen shows; `data-chat="open"` while, in a window under 700 px wide, the chat shows in place of the list and the main area |
| Header | `as-header`; `as-head-info` (what informs: the wordmark, the title and `as-head-facts`); `as-wordmark` (`<i>Ask</i><b>Stage</b>`), `as-session-title`; `as-head-facts` (the progress and the status's slot); `as-net`; `as-btn`, with `as-quiet` on a quiet one and `as-btn-label` on its word; `as-head-rule`; `as-close` with `as-close-long` and `as-close-short`; `as-chat-toggle` on the button of that name | `as-btn[data-variant="primary"]`; `disabled` or `aria-disabled`; `[aria-expanded]` on a menu's button; `as-chat-toggle[data-unread]`, `[aria-pressed]` |
| Progress | `as-progress` with `as-progress-count`, `as-meter` (one `i` a question) and `as-progress-rest` of `as-count`s, each an icon, a `b` and `as-count-word` | `as-meter[data-dense]`; `as-meter > i[data-state]` and `as-count[data-state]`: `sent`, `ready`, `open`, `postponed`, `declined`, `unanswered`; the meter's width from the custom property `--segments` |
| Status | `as-status` with `as-status-dot` and `as-status-text` (`as-status-state`, `as-status-activity`); `as-chat-status` where it stands at the head of the chat | `as-status[data-agent]`: `working`, `idle`, `closed` |
| Icons | `as-icon` on an inline `svg` | `data-size="s"` (14 px) |
| Menus | `as-menu-host`, `as-menu` (`as-view-menu`, `as-help-menu`), `as-menu-label`, `as-menu-item`, `as-menu-text` (`as-menu-done` on a confirmation), `as-menu-rule`, `as-menu-about`; `as-swatches` with `as-swatch` and `as-theme-name`; `as-seg`; `as-check-item` with `as-box`; `as-name` (the product's name inside a label) | `hidden`; `aria-checked` on a `menuitemradio` or a `menuitemcheckbox` |
| List | `as-rail`, `as-topic`, `as-question` with `as-q-no`, `as-q-body` and `as-q-title`; `as-strip`, `as-step` (a question of the strip; `data-shown` on those the shown page answers), `as-step-title` (its number and title, on one line); `as-state as-q-state` (the state's icon and `as-q-words`, with `as-q-sum` for a sent answer's summary) | `aria-current="true"`; `as-state[data-state]`: `ready`, `sent`, `change`, `postponed`, `declined`, `unanswered` |
| Areas | `as-work`, `as-splitter`, `as-main`, `as-page-bar` (the page's head row: `as-frame-head` and "Ask for a change"), `as-chat` | `as-splitter[data-for="rail"]`; widths in `--as-rail-width` and `--as-chat-width` on the body |
| Notice | `as-notice`; after the agent closed, `as-notice-box` holding `as-notice-text` (`as-notice-reason`, `as-notice-long`, `as-notice-short`) and `as-closing-bar` with `as-countdown` and its two buttons; `as-ended-note` on an ended board's notice; `as-look-note` (what the token files got wrong, a `details` under the header) | `hidden` |
| Page frame | `as-frame`, `as-frame-head` with `as-fh-label` (`as-fh-long`, `as-fh-short`), `as-frame-sandbox`, `as-fh-file`, `as-fh-questions` (`as-fh-qlong`, `as-fh-qshort`), `as-fh-revision` and `as-fh-meta`; `as-frame-readonly`; `as-ask-long` and `as-ask-short` on the words of "Ask for a change"; `as-frame-body` (the frame, or the plain question) | |
| Plain question | `as-plain`, `as-plain-text`, `as-options`, `as-option` with `as-option-title`, `as-option-note`, `as-tag`; `as-free-label`, `as-free`, `as-field` | `aria-pressed` or `aria-checked` |
| Answers bar | `as-answers`, `as-answer-list`, `as-answer`, `as-answer-no`, `as-answer-marks`, `as-mark`, `as-answer-summary`, `as-value`, `as-actions` | `as-mark[data-mark]`: `page`, `shell`, `earlier`, `changed`; `as-answer-summary[data-empty]` |
| Chat | `as-chat-head`, `as-chat-status`, `as-thread`, `as-thread-empty`, `as-msg`, `as-msg-author`, `as-msg-unread`, `as-composer` with `as-target-row` (`as-target-mark`, `as-target-cancel`) and `as-composer-foot` (`as-composer-hint`, Send) | `as-msg[data-from]`: `user`, `agent` |
| Links | `as-links-open` on the head's button, with `as-links-word` and `as-links-count`; in the Links dialog `as-links` (on its `dialog`; the closing screen's own `as-links` row is scoped to `as-brand`, so the two never meet), `as-links-changed` (the line shown when the agent replaced the links under the open dialog), `as-links-groups` and `as-links-group`, `as-links-note` (the line shown over the network), `as-link` with `as-link-name`, `as-link-kind`, `as-link-target`, `as-link-actions` and `as-link-outcome`; the Markdown view: `as-doc` on its `dialog`, `as-doc-head` (`as-doc-title`, `as-doc-file`, `as-doc-actions`), `as-doc-body` (the document, or `as-doc-trouble` when it cannot be shown), `as-doc-link` (a link of the document), `as-doc-picture` (what stands for a picture that is not shown), `as-doc-img` (a picture of the project, an `img` the shell makes from the session process's answer), `as-doc-task` (a task's box), `as-doc-bar` (the bar at the foot, with `as-doc-bar-actions` for its controls) with `as-doc-address`; the view's title also carries `as-dialog-title`, and the outcome of its "Open in its application" is `as-link-outcome` in its head | `as-link[data-kind]`: `web`, `markdown`, `document`; `as-link[data-key]` (the link's number); `data-action` on a row's control: `web` (the `a`), `read`, `open`; `as-link-outcome[data-outcome]`: `asked`, `refused`; `as-doc-task[data-checked]` (`true`, `false`, with `role="img"` and its name "Done" or "Not done"); `data-align` on a table cell: `left`, `center`, `right`; the elements of a document carry no class: the view's rules reach them through `as-doc-body`; `data-action` in the view: `back`, `reload`, `open`, `dismiss`, `follow` (the bar's "Read here"); `hidden` on the bar |
| Dialogs | `as-dialog` on a `dialog` element, `as-dialog-body`, `as-dialog-title`, `as-dialog-actions`, `as-draft`, `as-shot`, `as-shot-preview`, `as-saved` (the row that holds the saved picture's line, an `as-notice`, and its "Show in Finder" or "Open its folder" `as-btn`); the legend: `as-legend`, `as-legend-table`, `as-legend-mark` (an `as-meter` of one segment; `as-legend-none` where a state has none), `as-legend-icon`, `as-legend-word`, `as-legend-meaning`, `as-legend-foot` | |
| Closing screen | `as-lockup` (the mark and the wordmark) with `as-lockup-name` | |
| Labels | `as-topic`, `as-frame-head`, `as-tag`, `as-mark`, `as-chat-head`, `as-msg-author`, `as-menu-label` and `as-countdown` are mono labels by themselves; `as-label` makes one of any other element. `as-fh-file` and `as-name` keep their own case inside one | |
| Helpers | `as-label`, `as-muted`, `as-small`, `as-warn`, `as-grow`, `as-visually-hidden` | |

Text that comes from the agent or from a page (titles, summaries, chat messages, the activity line) is isolated in direction by the shell, with `bdi` or `dir="auto"` (threat model, T-10): the look adds no rule for it.

The look keeps the shell's layout rule (`shell-seams.md`, section 2; threat model, T-4): the main area never scrolls, the page has no minimum height of the look's, the header does not wrap by what a part says, and no label sizes a control of the answers bar or the header's "Send n answers". In a narrow window the list and the chat give way first, down to their minimum, then the main area; under 700 px wide the chat leaves the side and shows in place of the list and the main area on request (`root[data-chat="open"]`), and under 480 px the list is the strip (`EXPERIENCE.md`, Layout). The header's rows break by the window alone and never by what a part says, on this machine and over the network alike: the controls have widths no text changes, and what informs (`as-head-info`: the wordmark, the title and `as-head-facts`) starts from no width, takes what the controls leave and is cut there, so no text in it moves a control. From 1440 px wide the header is one row. Under 1440 px `as-head-facts` has the second row, unless the window is under 520 px high and 900 px wide or more, which keeps one row without the title, the meter and the figures' words. Under 700 px the wordmark, the rule and the controls' icons go and the figures lose their words; under 600 px the title goes; under 480 px the View control, the meter, the "open" figure and the status's activity go. The connection's words and the network notice, which is never cut (threat model, T-8), each have a row of their own after the controls while they show. So a wide font of a token file wraps the controls onto another row and pushes none out of view; a theme's name is in the View menu and sizes nothing in the header. A menu and the legend are drawn over the board and move nothing; they open on a click or a key, never when pointed at. The answers' actions are a grid of two rows whose second column takes what is left, so no label places a control. Under 480 px wide, or under 520 px high, the controls are 36 px high (`--target`) and the strip is one compact row. The page's head is one row at every size, and its parts give way by the row's own width (a container query), in the order `EXPERIENCE.md` gives; "Links" is in that row, before "Ask for a change", and adds no row. Under 700 px wide, or under 520 px high, a notice keeps one line and the spacing of the header, the main area and the answers bar is fixed whatever the tokens say; under both, the header's buttons sit closer, so that they fit one row where the window allows. Under 480 px wide the View control is not shown at any height. The strip keeps to two rows of steps and scrolls past them, each title on one line. Above the answers' controls the parts give way in order, each to a floor of its own and scrolling for the rest: the token files' line and the strip, then the notices and the note of a click the session refused, then the answers' rows (to 24 px), and the page last, which prefers the smaller of 120 px and 20% of the viewport. After the agent closed, `as-closing-bar` is inside the notice's box (`as-notice-box`); while its countdown runs with the chat open in a narrow window, the box shows above the chat. `as-value` is a `details` element: its summary opens the value, drawn in a `pre`.

The brand screens are built by the module itself (`showActivation`, `showClosing`); the shell gives them a host element, and to the closing screen also the board's elements under it (`behind`), which are inert while it shows so that no key reaches a control the screen covers. These names stand until `docs/shell-seams.md` says otherwise.

## 7. Open points

- **Final brand inks, mark and band.** Violet, blue and amber are assumed until AskStage has its number in the web platform's registry; then the mark and band take the registry's inks. The registry number also sets the arrangement of the platform's mark (which shape sits at which corner, and overlaps drawn in the text colour instead of blended), and the platform's band has short gaps in the text colour between its inks: until the number exists, the mark and the band stay as approved in prototype 3.
