# Issues 132 and 111: a steady Send button, and a spoken move

## What a user can do

- **"Send n answers" keeps its width.** The header's Send button no longer widens as the count of ready answers changes, whichever face a project's token file gives the board: the shell measures the face's widest digit and reserves the width for three of it. Nothing to set. It measures again when a look arrives and when the fonts have loaded.
- **A move after Send is announced.** With "Next question after Send" on (View menu), when a Send moves the selection by itself, a screen reader says once, politely, "Question 2 · Which?" (the question's number and title). Focus stays where it was. A question you choose yourself in the list is not announced.

## Settings

None new. "Next question after Send" is the existing View choice (off by default).

## What can go wrong

- A face the browser cannot measure keeps the old width reserved (three "8"s), as before.
- If the next question has the same number and title as the one announced last, and nothing else was selected between, a screen reader may not repeat the words.
