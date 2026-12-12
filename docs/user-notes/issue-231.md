# Issue #231: a compact review, and a note for the agent with the Send

These notes say what changed in "Review and send" and what the optional note does. The docsite is written from them.

## What a user sees

- **A compact review.** The head reads "Review and send" with the number of answers beside it ("3 answers"), quieter. Each ready answer is one row: the question's number ("Q4"), its title and, at the right, where the answer came from, as an icon and a word: "page" or "typed" ("earlier page" when an earlier version of the page produced it). Point at the mark, or reach it with a screen reader, for the whole sentence ("Produced by the page", "Typed in the shell", "Produced by an earlier version of the page"). Under the title, the summary on one line, cut with "…" when it is long; under that, "▸ Value the agent will receive", which opens the exact value. "changed · read again" is a tag after the title.
- **Nothing the review guaranteed is gone.** The origin and the value are on every row; an answer a page changed a moment ago is left out and named under the rows; Send waits a second and stays off, with its note, until every row has been in view; Cancel and Escape send nothing. A long unbroken summary stays inside its row and is cut, however narrow the window.
- **A note for the agent.** Under the rows, "＋ Add a note for the agent" opens a field, "Note for the agent (optional)", with a counter ("0 / 2000"). It takes up to 2,000 characters; Enter is a new line. The note goes with the Send: the agent reads it beside those answers, with the questions they answered. Cmd+Enter (Ctrl+Enter) in the field sends, as it does anywhere in the review, only once the review's second is over and every row has been in view.
- **The note is kept until it is sent.** Cancel, Escape, a refused Send and a dropped connection keep what you typed: the next review opens with the field open and the text in it. A Send that is done clears it. A note of spaces and line breaks only is not sent.
- **What carries no note.** The silent Send (Cmd+Shift+Enter) has no review and carries none; neither does "Send and close". A note alone is not a Send: to tell the agent something with no answers, use the chat.

## Settings

None. The limit of 2,000 characters is fixed.

## What can go wrong

- **"Holds a character that does not show: ⟨U+200B⟩. Remove it to send."** The field says so, under its label, while the note holds a character that does not show (a zero-width space, a direction control, a control character), naming each as the value view spells it, and Send stays dimmed and does nothing until it is gone. Your text is never changed: delete the character (pasting through a plain-text editor does it). A line break, a tab and the characters an emoji needs are fine.
- **"Not sent: the note holds a character that does not show, or is too long. Nothing was sent; open the review again to change it."** The session checks the note again and refuses the whole Send, answers included, if it still finds one; the review's own check should have caught it first. Nothing was sent and the note is kept for the next review.
- **Send is dimmed.** As before: within a second of the review opening, or while a row has not been in view. With the note open the rows' box is shorter: scroll it.
- **The note did not arrive.** It travels with a Send only: if the Send was refused or the connection dropped, nothing reached the agent, and the note is still in the next review.
