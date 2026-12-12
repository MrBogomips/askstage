# Issue #228: the board's keys, shown and extended

These notes say what a user can do with the keys of the board. The docsite is written from them.

## What works

- **The keys are on the buttons.** The header's "Review and send (n)" carries a chip with its key (`⌘↵` on a Mac, `Ctrl+Enter` elsewhere). Pointed at, or reached with Tab, it also shows a note of two lines: "Open the review ⌘↵" and "Send without the review ⌘⇧↵". The chip goes first when the header is tight (it is not drawn under 1100 px wide); the note stays at every width. In the review, "Send n answers" carries the same chip and Cancel carries `esc`.
- **Single keys, when no text field has the focus** (a box you type in: the chat's, a plain question's, the feedback dialog's):

  | Keys | What it does |
  |---|---|
  | `J` / `K` | Next / previous question, in the list's order, wrapping round |
  | `1` to `9` | Select question 1 to 9 (the number the list shows) |
  | `N` | The next question you can still answer (open or postponed; not sent, declined or ready) |
  | `P` | Postpone this page's open questions, as the Postpone button does: not in the first second after the page or a dialog closes, and not while the button is off |
  | `L` | Open the Links dialog, where there is a Links control |
  | `C` | Put the cursor in the chat's box (in a window under 700 px wide the chat is shown first) |
  | `A` | Ask changes to the question on screen: binds the chat's box to it, as "Ask changes" does |
  | `[` / `]` | Show or hide the question list / the chat, where the board has the control (the list from 480 px wide and only as the side list; the chat from 700 px wide) |
  | `?` | Open the "Keyboard shortcuts" list |

- **Chords, anywhere in the shell** (also in a text field), with Cmd on a Mac and Ctrl elsewhere: `⌥⌘↓` / `⌥⌘↑` (Ctrl+Alt+Down / Up) for the next and previous question, and `⌘/` (Ctrl+/) for the list of keys. `⌘↵` and `⌘⇧↵` are as before.
- **A key selects as a click in the list does**: the page changes, the holds on the page's controls start again, and the list or the strip scrolls to the question.
- **"Keyboard shortcuts"** is a dialog with the keys in groups (Move, Panels, Answer & send, Agent, Help), written for your system, a line on when single keys work and "How AskStage works ↗". Esc or × closes it and the focus goes back to where it was. Help → "Keyboard shortcuts ?" opens it; it replaces the two lines of the Help menu's Keyboard group.
- No key declines a question or closes the session.

## Limits

- No key acts while a dialog, a menu, the review or a screen (activation, closing) covers the board, except Esc and the dialog's own keys. With the chat shown in place of the list (under 700 px wide) only the keys that move between questions, write to the agent and open the list of keys act; a key that selects a question brings the page back first.
- Keys pressed inside an agent's page stay with the page (the page is isolated). Click the board or press Tab to leave it. A page can pull the focus into the board, so **P**, **L**, **C** and **A**, the single keys that postpone, open or write to the agent, wait for your own act in the board since a page last had the focus, as the silent Send does; before it, P does nothing.
- Modifier combinations that are not listed do nothing (Cmd+J, Alt+J). A held key repeats J, K and the digits but never P.
- The signs `[`, `]`, `?` and `/` are read as the layout types them: on a layout where they need Shift or Alt they work with it.
- The keys the first request named are not usable in a browser: Cmd+N opens a window, Cmd+H hides the browser on a Mac, Cmd+? opens the system's Help search, Cmd+P is print.

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| A letter key types in a box instead | The focus is in a text field | Press Esc or click outside it, then the key; the chords work in the box |
| A key does nothing | A dialog or menu is open, the focus is in a page, or the control it presses is off or not drawn at that width | Close the dialog, click the board or press Tab out of the page |
| `P`, `L`, `C` or `A` does nothing | No act of yours in the board since a page last had the focus, or the Postpone button is off or in its one-second hold | Click in the board, then press the key again |
| No chip on "Review and send" | The window is under 1100 px wide | Point at the button for the note, or open Help → Keyboard shortcuts |
