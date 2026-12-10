# Issue #159: Ask changes

These notes say how a user asks the agent to change a question from the chat. The docsite is written from them.

## What a user can do

- **"Ask changes" stands in the chat's composer,** before Send: a pencil and the words, reachable with the Tab key. It is the one way to ask for a change; the page's head no longer has "Ask for a change".
- **Pressing it binds a note to the question on screen.** The box shows one reference above the text: a pencil, "Q3 · <title>" and a cross. The focus goes to the text, the caret under the reference, and the box asks "What should change on question 3?". While a note is bound the button looks pressed.
- **Removing the reference.** The cross, or Backspace with the caret at the very start of the text, removes the reference whole; the message is then a plain chat message. Its name, a button, shows the question again.
- **Sending.** With the reference the agent gets a change request, as before, and the thread shows "You · change asked on question 3"; without it, a plain chat message.
- **Another question selected meanwhile** leaves the note on its question. Pressing "Ask changes" again binds the question now on screen.
- **A question already sent or declined** can be bound too; the agent replies as it did to a change request.
- **Under 700 px wide** the chat shows on request, with the header's "Chat" button; "Ask changes" is in it.

## What can go wrong

- **"Not sent: …"** under the box: the session refused the message; the text and the reference stay (`issue-80.md`).
- **After the agent closed the session** the composer, and "Ask changes" with it, go.
