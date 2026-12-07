# S6b: the look on the board

Stream S6b (Issue #31) puts the look of S6 on the real board. These notes say what a user can do with it; the docsite is written from them.

## What works

- **The board has its look.** The shell shows in the AskStage look, with its two fonts, which come with the board: nothing is fetched from a font service.
- **Themes.** The header's selector lists Neutral, Violet, Blue, Green and Rose, then any theme a token file adds. The button beside it switches between light and dark; until you choose, the board follows the system.
- **Rail or strip.** The questions show as a rail grouped by topic, or as a strip of steps under the header. AskStage picks the strip for one topic and up to six questions, the rail otherwise; the button in the header (it says "Strip" or "Rail", the form a click gives) switches.
- **Resizing.** Drag the line between the list and the main area, or between the main area and the chat. With the keyboard: Tab to the line, then Left and Right, 16 px a press. The list goes from 190 to 480 px, the chat from 230 to 560 px, and the main area keeps at least 280 px.
- **Send n answers.** The header's button sends every ready answer of the board, from every page. It first lists them, each with where it came from ("Produced by the page", "Typed in the shell") and the exact value on request. An answer a page changed in the last second is left out and named: send it from the list again. The list does not change while it is open.
- **Close asks first.** With answers ready and not sent, Close asks "Send n ready answers before closing?", lists them, and offers Cancel, Close without sending, and Send and close. An answer you do not send is discarded: the agent never sees it. With nothing ready, Close closes at once.
- **The activation screen.** When the board opens, the brand screen shows for under two seconds; any key or click lifts it at once.
- **The closing screen.** When you close, the closing screen says how many questions stay open, and shows the answers sent, the pages built and the minutes. When the agent closes, the board first stays, read-only, with the agent's reason and a countdown of 15 seconds: "Keep it on screen" stops the countdown, "Close now" goes to the closing screen.

## Settings

| Setting | Default | Where |
|---|---|---|
| Theme, light or dark | Neutral, as the system prefers | the header |
| Rail or strip | chosen by AskStage | the header |
| Widths of the list and the chat | 280 px and 330 px | the splitters |
| Animation | on | `"animation": "off"` under `tokens` in a token file |
| Tokens and themes of your own | none | the token files, below |

The header's choices (theme, mode, the list's form) and the widths are kept for you, per user: they are back after a reload and in the next session, whatever port it listens on (Issue #2). While the connection is lost a change is not kept and the control goes back.

On a board reached over the network, the header shows "On the network · unencrypted" whole at every width, on a row of its own under the controls.

## The token files

Two files, both optional, both named `tokens.json`:

| File | Where | Applies to |
|---|---|---|
| Yours | `$XDG_CONFIG_HOME/askstage/tokens.json`, or `~/.config/askstage/tokens.json` | every project |
| The project's | `.askstage/tokens.json` in the project folder | that project; it wins over yours, value by value |

Their format is in the notes of S6 (`S6.md`, The token file). AskStage reads them each time a board opens or is reloaded, and never writes them. Edit a file and reload the board to see the change.

A file is ignored whole when it is larger than 64 KiB, cannot be read, is not a regular file, or can be written by other users of the machine (the file or its folder: `chmod go-w` both).

## Messages

- "Token files: n problems", under the header. Open it for the list: each line names the file ("Your token file", "The project's token file"), where in it, and what was ignored. A value is never repeated in a message.
- "The file is larger than 64 KiB, so all of it was ignored."
- "This is not a regular file, so all of it was ignored."
- "The file could not be read, so all of it was ignored."
- "Other users of this machine can write this file or its folder, so all of it was ignored."
- "Not in this Send, because a page changed them a moment ago: …", in the list of "Send n answers".
- "Not sent: an answer changed while the list was open. Nothing was sent; open the list again to read it."
- "Not done: closing was refused (…)."

## What can go wrong

- **A theme of yours is gone from the selector.** Its token file was ignored, or the theme's name changed. The board shows Neutral.
- **The colours of a file do not apply.** Colours that would make any text of the board too faint are ignored for that mode, whichever file they are in; the list under "Token files" says which pair.
- **The activation screen does not show.** Animation is off in a token file, or the system asks for reduced motion. The closing screen then shows whole at once.
- **"Give feedback" and "Report a bug" on the closing screen** do what the Help menu's entries do. The session is closed by then, so they open the Issue form on GitHub directly, with no draft from the agent.
- **The minutes on the closing screen** count from when the agent asked.
- **A narrow window.** The list and the chat narrow first, then the main area. Under 900 px the header drops the wordmark, the title and the progress; at any width its controls wrap onto another row when they do not fit (`issue-47.md` has the narrow and short window as it is now). Close and "Send n answers" stay in view. On a board reached over the network the header has more rows: the notice and the connection's words each have their own, at every width, and under 900 px wide the agent's status has one too.
- **A short window.** Under 520 px high the strip is one compact row that scrolls, the spacing is tighter and fixed, and a notice keeps one line: the answers and their controls stay in view.
- **A spacing value is ignored.** Each of `space-1` to `space-6` goes from `0px` to one and a half times its default (`6px`, `12px`, `18px`, `24px`, `30px`, `36px`).
- **A token file that is a link.** The file it points to is read as a token file: the list under "Token files" then names the keys it does not know, never a value.
