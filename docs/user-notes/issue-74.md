# Issue #74: the header and the View menu

These notes say what the header of the board holds and what the View menu changes. The docsite is written from them.

## What a user sees

- **The header, in one order at every width.** The wordmark, the session's title, the progress (`issue-75.md`), "Send n answers", View, Help and, after a rule, "Close session". "Send n answers" is the header's one filled button; View, Help and "Close session" are quiet buttons, each an icon and a word. When the board is reached over the network the header also says "On the network · unencrypted" for as long as that lasts, and "Connection lost" while the connection is gone, each on a row of its own.
- **"Send n answers" says what it sends.** With three answers ready it reads "Send 3 answers", with one "Send 1 answer". With none ready it reads "Send answers", outlined and off. It sends every ready answer of the board, as before.
- **"Close session"** ends the session, as "Close" did, with the same question first when answers are ready and not sent. In a window under 700 px wide it reads "Close".
- **View is the one menu for how the board looks.** It replaces the theme selector, the Light/Dark button and the Rail/Strip button:
  - **Theme.** The five themes, and any theme a token file adds, each with a dot of its ink and its name. A long name is cut with an ellipsis.
  - **Mode.** Light, Dark or System. System follows your system's setting.
  - **Question list.** Side (the rail, a column at the left), Top (the strip, a row under the header) or Auto, which leaves the choice to AskStage. A line under the choice says what Auto does, "Auto: on top for a short list, at the side for a long one.", and, while Auto is kept, which form it took: "Now on top." or "Now at the side."
  - **Animation.** A switch, on or off.
  - Every value of a group shows at once and the one in force is ringed. A choice applies at once and is kept; the menu stays open, so you can try a theme and a mode together.
- **Keys.** On the View button Down opens the menu on its first item and Up on its last. In the open menu Down and Up (and Right and Left) go from item to item and wrap, Home and End go to the first and the last, Enter or Space chooses, and Escape closes the menu and gives the focus back to View. Tab closes it and moves on. A click outside closes it, and so does opening Help: one menu is open at a time.
- **The button's name for a screen reader** says what is kept: "View: Neutral theme, system mode".
- **A narrow window.** Under 700 px wide the header drops the wordmark, the rule and the icons, its buttons are words in a border, and "Close session" reads "Close". Under 600 px wide the title is not shown. Under 480 px wide View is not shown at all: the theme, the mode and the list's form you kept still apply, and the list is the strip whatever you kept. `issue-47.md` has the rest of the narrow and the short window.

## Settings

| Setting | Default | Where |
|---|---|---|
| Theme | Neutral | View, Theme |
| Mode | System | View, Mode |
| Question list | Auto | View, Question list |
| Animation | on | View, Animation; a token file's `animation` or a system that asks for reduced motion turns it off as well |

All four are kept per user, in `preferences.json` (`issue-2.md`), and apply again in the next session. Animation had no control before: only the file held it.

## What can go wrong

- **A theme of yours is not in the menu.** Its token file was ignored, or the theme's name changed. The board shows Neutral; the name you kept stays in the file, so the theme comes back with its file.
- **View is missing.** The window is under 480 px wide. Widen it.
- **Animation reads "on" and nothing moves.** A token file sets `animation` to `off`, or the system asks for reduced motion: either one wins over the switch.
- **A choice does not stay.** While the connection is lost a change is not kept and the control goes back.
- **Send waits a moment after you close a menu.** While the View menu, the Help menu, the legend or the feedback dialog is open it can cover your answers. An answer a page changed meanwhile is held again for a moment when you close it, and its row shows that it just changed, before it can be sent. A Send reached while a menu is still open closes the menu and sends nothing; it says "Not sent: a menu was open over the answers. Read the answers above, then send again."
