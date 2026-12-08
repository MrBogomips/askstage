# Issue #2: board preferences that last

What a user gets: the choices made on the board (theme, light or dark, the list as a rail or a strip, the width of the list and of the chat, animation on or off) are remembered. A new session opens on them, whatever port its board listens on. The View menu and the splitters change them (`issue-74.md`); this note is about what keeps them.

## What works

- **One file per user.** AskStage keeps the board's preferences in `preferences.json`, in the same folder as the user's `config.json`: `$XDG_CONFIG_HOME/askstage/` when `XDG_CONFIG_HOME` is an absolute path, else `~/.config/askstage/`. AskStage is the only writer. `config.json` is never touched, and neither is a token file.
- **Read when a board opens.** A change made in another session shows in this one after its board reconnects, not live.
- **Written a moment after a change.** A change is shown at once and written within a quarter of a second; changes that arrive meanwhile are written together, the last value of each preference winning. Two sessions that change different preferences keep each other's, unless both write in the same instant, when one change can be lost; for the same preference the last write wins.
- **No folder, no file.** With neither an absolute `XDG_CONFIG_HOME` nor an absolute `HOME`, the preferences are kept in memory for that session only.
- **Safe to edit by hand.** A user may edit or delete the file while no board is open. Keys AskStage does not know are kept when it writes the file again.
- **The file is private.** AskStage writes a temporary file readable by the user alone in the same folder and renames it over `preferences.json`; the folder is created readable by the user alone. A link left at `preferences.json` is replaced, never written through.
- **Only these values can change.** The board can set the theme (a name of 1 to 40 letters, digits, spaces and hyphens), the mode (`dark`, `light`, `system`), the list (`rail`, `strip`, `auto`), the width of the rail (190 to 480) and of the chat (230 to 560), animation (`on`, `off`) and, since Issue #91, Next question after Send (`advance`: `on`, `off`). It can set nothing else: no configuration key, no LAN access, no folder.

## Messages the user may see

On AskStage's standard error (the session process's diagnostics), each once per session:

- **`AskStage: preferences.json at "…": "mode" is not valid and is ignored; the rest applies.`** A value in the file is out of range or of the wrong type. That key takes its default, the others apply.
- **`AskStage: preferences.json at "…" is not applied (not JSON); the defaults apply.`** The file is not JSON, is of another major version, or cannot be read (the reason is named). The defaults apply, and the next change replaces the file.
- **`AskStage: the preferences could not be saved (EACCES); they stay in memory for this session.`** The folder or file cannot be written. The board keeps working with the values in memory; they are written again with the next change.

## What can go wrong

- A theme name the look does not know shows the Neutral theme; the stored name is kept, so the theme comes back when its token file does.
- A file that is a link to another file is ignored on reading and replaced on the first change: keep the preferences in the file itself.
- The session length shown on the closing screen counts from `state.startedAt`, the time the ask was created.
