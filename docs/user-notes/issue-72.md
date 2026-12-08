# Issues #71 and #72: the example pages at the bounds of the tokens

These notes say what changes for someone who uses the example pages or writes pages from the skill's reference. The docsite is written from them.

## What works

- **The example pages keep their padding whatever the spacing.** A project's token file may set a space to `0px` and a radius to `24px`; the comment fields, buttons, rows and boxes of the four examples keep at least 6 px of padding where it follows a space token, so text no longer touches a border or is clipped by a round corner. Their gaps keep at least 4 px, so rows and buttons do not touch.
- **A token the board stops sending is dropped.** The examples' `applyTheme`, and the one the skill's reference shows, remove a token that the latest `state` leaves out, so the page falls back to its own default instead of keeping the old value.
- **The examples are checked with what the shell sends.** Their checker builds its theme from the shell's own code, and runs each page again with the spacing at `0px`, the radii at `24px`, a font of one family and a token left out.

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| A page of your own loses its padding with a token file that sets the spacing to `0px` | Its padding follows the space tokens with no floor | Give the padding of text fields, controls and bordered boxes a floor, and the gaps one of 4 px, as the skill's reference shows: `max(var(--space-2, 8px), 6px)` |
