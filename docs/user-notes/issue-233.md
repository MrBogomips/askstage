# Issue #233: characters that do not show, in the chat and in a decline's reason

These notes say what the chat and the Decline dialog do with text that holds characters you cannot see. The docsite is written from them.

## What a user sees

- **The chat names a character you cannot see.** Text pasted from a web page or a document can hold characters that do not show: zero-width spaces, direction controls, tag characters. When a message in the chat's box holds one, a line under the box names it, spelled out as the review's value view spells it ("Holds a character that does not show: ⟨U+200B⟩. Remove it to send."; with more than two, the first two and "and n more"). Send and Enter send nothing until it is gone. Your text is never changed: delete the character, or type the message again.
- **The same in "Ask changes" and in the file view.** A change request and a message about a passage follow the same rule.
- **A decline's reason too.** In the Decline dialog, a reason that holds such a character is named under the field, and "Decline n" stays off until it is removed.
- **What is allowed.** Line breaks, tabs and emoji, the joined ones included (👩‍💻, ❤️). The rule is the one the review's note follows.

## Settings

None.

## What can go wrong

- **Send in the chat does nothing, and a line names a character.** Remove the character it names. It is often where you pasted; retyping the words around it is the sure way.
- **The session refused a message.** A browser that does not know a character the session knows can let it through the box; the session then refuses the message and the chat says so. Your text stays in the box: remove the character, or type it again.

## Why

A page can ask you to paste a text into the chat. Characters you cannot see would reach the agent as your words, and the agent reads them. Now nothing reaches the agent from you that you could not see.
