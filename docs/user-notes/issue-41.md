# Issue 41: the document-review example keeps a typed comment

What changes for a user: in the `document-review` example page, a comment typed in a section stays in its field when you leave the field before the shell has echoed your last answer back. Before, the field could go back to the earlier text and drop what you typed. Once the shell echoes the answer, the page shows the shell's copy as before.

For authors of example pages (not a setting): the repository's example checker now treats a label such as "Send a reminder" as an option, not as an imitation of the shell's "Send". It refuses the shell's labels as whole phrases ("Send", "Send 3 answers", "Postpone", "Decline", "Close", "Chat", with an optional mark before them) in a control's text, value, `aria-label` or `title`. Its known limits are in the header of `tools/examples/check-page.ts`.

What can go wrong: nothing new. A comment typed on a page whose decision is not yet taken stays in the field until the shell drops an answer.
