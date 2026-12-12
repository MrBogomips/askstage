# Issue 230: the next question after an answer

These notes say what the View switch now does. It was "Next question after Send". The docsite is written from them.

## What a user sees

- **The switch is "Next question after an answer", and it is on.** It moves you on when the question on screen gets its answer from one act, not when you Send. A Send moves nothing.
- **A plain question that takes one option moves on at the click.** Click an option while the free answer is empty and, about 0.4 seconds later, the board selects the next question in the list's order that is open or postponed, going back to the first after the last. The list shows the question as ready first.
- **Some answers stay put.** Text typed in the free answer, a question that takes several options, and an answer you change after it was ready do not move you: only the first time a question becomes ready does.
- **A page moves on at its confirm act,** when none of its questions is still open. With one still open, you stay on the page. A question you postponed on it does not hold you back.
- **When none is left** (every other question is sent, declined or ready) the board stays where it is.
- **The move is announced and takes the focus.** A screen reader says once, politely, "Question 5 · Region". The focus goes to the new question's item in the list, not into a text box, so a key meant for the list works at once.
- **The move gives way to you.** If you select another question, open a dialog or a menu, or the session closes within that 0.4 seconds, the board does not move.
- **The holds start again** on the new question, as for a click in the list: its controls that open something wait a second.

## Settings

| Setting | Default | Where |
|---|---|---|
| Next question after an answer | on | View; kept per user in `preferences.json` as `advance` (`on` or `off`), with the other preferences (`issue-2.md`) |

A file that already holds `"advance": "off"` keeps it off; a file that does not name the key now reads as on. Nothing needs changing by hand.

## What can go wrong

- **The board stays put after an answer.** The question takes several options, you typed text, the page has a question still open, or no other question is open or postponed.
- **The board moved and you wanted to stay.** Turn the switch off in View.
- **The board did not move while a menu or a dialog was open,** or after you had selected another question: that is meant.
