# Issue #116: the agent's closing notice in a short window

These notes say what the closing notice does when the window is short. The docsite is written from them.

## What a user sees

- **The first line of the notice is always in view.** When the window is so short that the page below the notice has no room left, the notice gives way: first its reason, by whole lines down to one, ending in an ellipsis (the chat holds it whole), while the counts of what was received and discarded stay in view. Only in a window where the sentence "The agent closed this session.", one line of the reason, the counts and the countdown do not fit together, such as 700x520 with a lot above the answers' controls, do the counts scroll inside the notice; scroll it to read them. While the page has room to give, the notice keeps its whole text.
- **The countdown stays whole.** "Closing in 15 s", "Keep it on screen" and "Close now" are never cut or covered, in every window size the layout sweep runs from 360 px wide and 420 px high, with the default spacing, none, the widest, and a tall font set by a token file, and whether the board is reached from this machine or over the network.

## What can go wrong

- **The counts are not in view.** The window is very short, or the main area narrow: make the window taller or wider, or scroll the notice to the counts of what was received and discarded. Its first line and the countdown stay in view.
