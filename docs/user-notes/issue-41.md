# Issue 41: the document-review example keeps a typed comment

What changes for a user: in the `document-review` example page, a comment typed in a section stays in its field when you leave the field before the shell has echoed your answer back; before, the field could go back to the earlier text and drop what you typed. Once the shell echoes the answer, the page shows the shell's copy as before.

If the shell never takes the comment (it refused or lost the answer, and sends the board's state again with another answer), the page stops holding your text and shows what the shell holds. So it does when the question becomes answered or declined, or the session closes: a final field shows only what the shell kept.

For authors of example pages (not a setting): the repository's example checker accepts "Send a reminder" or "Close the account" as options, and refuses the shell's own labels as whole phrases: "Send", "Send answers", "Send n answers", "Send these (n) answers", "Close", "Close session", "Close now", "Chat", "Chat with the agent", "Postpone" and "Decline", with marks or variation selectors before or after ("Send \u2713"). It reads a control's text, value, `aria-label` and `title`. Its known limits are in the header of `tools/examples/check-page.ts`.

What can go wrong: a comment typed while a state with an older answer arrives before the shell echoes the newer one is shown as the shell holds it.
