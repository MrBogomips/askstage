# Issue #93: messages the board did not take

These notes say what the board shows when it does not take something a page sent. The docsite is written from them.

## What works

- **A page's message the board does not take is said in plain words.** A notice above the answers reads, for example, "This page sent 2 message(s) AskStage did not take: an answer to a question already sent or declined. What AskStage holds is in the question list and in Review and send." The answer the notice names was not kept; the answers bar and the list show exactly what the board holds, and the agent is told nothing.
- **A message from another window is ignored without a notice.** A browser extension, another tab or a window that opened the board can post to it. The board ignores such a message as before, and no longer shows a notice the user cannot act on.
- **A page's author finds every refusal in the browser's console**, one line for each burst, with the count and the reasons the page contract names (`foreign-source`, `not-covered`, `too-large` and the others). The console never shows what a message held.

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| "This page sent n message(s) AskStage did not take" | The page sent something the contract does not allow, or an answer the board can no longer take (the question already sent, the session closed, an older version of the page), or the connection dropped while an answer was on its way. The notice speaks of the page shown and goes when you move to a question of another page or to a plain question; an answer lost with the connection is answered again once the board is back | Nothing, as a user: the answers shown are what is held. As a page's author: read the reasons in the browser's console |
