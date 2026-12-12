# Issue #248: characters that do not show, in a plain question's free answer

These notes say what the plain form does with a free answer that holds characters you cannot see. The docsite is written from them.

## What a user sees

- **The field names a character you cannot see.** Text pasted into a plain question's free answer can hold zero-width spaces, direction controls or tag characters. When it does, a line under the field names them, spelled out ("Holds a character that does not show: ⟨U+200B⟩. Remove it to send."; with more than two, the first two and "and n more").
- **No answer is ready meanwhile.** The text stays as you typed it, but the question is not "Ready to send" until the character is gone: nothing reaches the agent from the field while the line shows, by the review or by the silent send.
- **Blank letters only.** A free answer made only of characters that show nothing (blank letters, pasted) is held back the same way, with "Holds nothing that shows. Type some words, or leave it empty."
- **What is allowed.** Line breaks, tabs and emoji, the joined ones included, as in the chat and the review's note.

## Settings

None.

## What can go wrong

- **The question does not turn "Ready to send".** Read the line under the free answer: remove the character it names, or type the words again.

## Why

A page can ask you to paste a code into a plain question. Characters you cannot see would reach the agent as your answer. Now the chat, a decline's reason, the review's note and a plain answer all follow one rule.
