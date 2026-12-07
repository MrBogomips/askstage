# Issue #44: the name of a theme in a token file

These notes say what a theme's name may hold. The docsite is written from them.

## What works

- **A theme's name holds letters, digits, spaces and `-`**, 1 to 24 characters, starting with a letter and not ending with a space. It is the same set of characters the header's theme selector can keep as your choice, so every theme the board lists can be chosen.
- **A theme named with anything else is ignored and said under "Token files"**, for example `My_Theme`: the header's "Token files" note says "Expected a theme name of 1 to 24 letters, digits, spaces and - that starts with a letter, so the theme was ignored." and names the place as `themes.#0` (the theme's position in the file, never the name). Write `My Theme` or `My-Theme` instead.
- **Names are compared without case, and spaces and `-` count as the same**, so `My Theme` and `my-theme` are one theme: the project file's replaces the per-user file's.

## What can go wrong

- A file written before this change with a theme named with `_` loses that theme: it is listed under "Token files" as ignored. Rename it.
