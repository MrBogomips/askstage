# Issue #80: the chat

These notes say what the chat column shows and how a change request reads in it. The docsite is written from them.

## What a user sees

- **The agent's status is at the head of the chat,** under "Chat with the agent": a dot and the state, "Agent working", with the agent's one line of activity after a colon when it has one ("Agent working: rewriting the page of question 4"), on up to two lines; "Agent waiting for you"; "Agent closed the session", or "Session closed" when you or AskStage closed it. Under 700 px wide, where the chat is behind its "Chat" button, the status stands in the header's second row, on one line. An ended board shows no status.
- **An empty chat says what it is for:** "Ask the agent about a question, or tell it what to change."
- **The composer.** The box reads "Ask or tell the agent". Under it a hint, "Enter to send" and "Shift+Enter for a new line", and Send, an outlined button: the filled button of the board is the header's "Send n answers". Enter sends and Shift+Enter starts a new line, as before; a message is at most 2,000 characters.
- **"Not read by the agent yet"** is written in sentence case, quietly, under your message until the agent has read it.
- **A change request is named above the box.** "Ask for a change" binds the box to the question on screen: above it a line says "Change to question 3" with a pencil, with Cancel beside it (it was "On question 3" with Clear), and the box asks "What should change on question 3?". Cancel unbinds it. The message shows in the thread as "You · change asked on question 3".
- **After the agent closed the session** the thread gets "Agent · closed the session" with the reason; the box, Send and "Ask for a change" go.

## What can go wrong

- **"Not sent: …"** under the box: the session refused the message. Your text stays in the box; fix the cause and send again (`S5.md`).
- **The chat is not at the side.** Under 700 px wide it is behind the header's "Chat" button (`issue-47.md`).
