# Issue #81: a board the agent closed, and a board that ended

These notes say what the board shows after the agent closed the session, and what a board that has ended says. The docsite is written from them.

## What a user sees after the agent closed the session

- **One notice above the page,** with a border in the warning colour. It holds, in this order:
  - "The agent closed this session." in bold, and the agent's reason in quotes;
  - the counts: "3 answers were received. 1 answer was not sent and is discarded: the agent will not see it. The page is read-only." Each is in the singular for one, and the discarded part is left out when nothing was discarded;
  - the countdown, "Closing in 15 s", with "Keep it on screen" (stops it: the board stays, read-only) and "Close now" (goes to the closing screen), inside the same box.
- **The reason keeps three lines** in the notice; the chat holds it whole. In a window under 700 px wide or under 520 px high it keeps one line and the counts are said short, "3 answers received · 1 unsent answer discarded.", so that what was discarded does not scroll away, except in a window where the box cannot hold the sentence, a line of the reason, the counts and the countdown together (Issue #116).
- **The page's head says "Read-only"** after "Sandboxed", or after "Plain question" for a plain question. The page and the answers bar turn read-only; the composer and the answer buttons go.
- **The header has no "Send n answers" and no "Close session":** a closed session has nothing to send and nothing to close. View and Help stay.
- **The chat** gets the reason as "Agent · closed the session", and the status says "Agent closed the session". In a window under 700 px wide with the chat showing, the notice and the countdown show above the chat.
- **A session you or AskStage closed** keeps its own words in the notice: "You closed this session." or "This session closed: the agent that asked has finished", with the number of unsent answers discarded.

## What a user sees on a board that has ended

A board that ended in this tab (it was opened in another tab, the session is over, or the link is not this session's) shows its notice and then "You can close this tab." The header keeps the wordmark, the title and Help, and shows no progress, no status of the agent, no "Send n answers", no "Close session", no "Chat" button and no View: its choices go through the connection, which has ended, so it would offer a control that cannot act. A closed session still has View. Help opens GitHub's empty Issue form: nobody is there to answer in the chat.

## What can go wrong

- **The countdown runs out while you read.** Press "Keep it on screen" at any moment to stop it.
- **A long reason is cut in the notice.** Read it whole in the chat.
