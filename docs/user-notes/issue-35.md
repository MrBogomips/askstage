# Issue #35: a token file that turns animation off on a slow machine

These notes say what a user sees when reading the token files takes longer than the board's short wait. The docsite is written from them.

## What works

- **`"animation": "off"` in a token file also applies when the files are slow to read.** The board waits 300 ms for the token files before it shows. On a slow disk or a network home folder the files can take longer: the board then shows with the default look, and the opening screen starts. When the token file's look arrives and says `"animation": "off"`, the opening screen lifts at once, as if you had pressed a key, and the board is ready: the focus is on the current question, and an answer a page handed over meanwhile is held for a moment before it can be sent, as after any opening screen.
- **The theme of the file applies as before.** It changes when the look arrives; the opening screen, which has its own colours, is not affected.

## What can go wrong

- On such a machine the board may show for a moment in the default theme before the file's theme applies. Only the opening screen is lifted; the theme is not held back.
- With animation on (the default) a late look changes nothing about the opening screen: it plays to its end.
