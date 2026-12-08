# Issue #76: the Help menu

These notes say what the Help menu offers and how it asks the agent for a report. The docsite is written from them. The dialog that holds the agent's draft is in `S8.md`.

## What a user sees

- **Three groups, each item an icon and words.**
  - **Learn.** "How AskStage works ↗", the documentation, in a new tab; and "What the marks mean", the legend of the meter and the list (`issue-75.md`).
  - **Feedback.** A line first on what its items do: "Your agent asks you a few questions in the chat and drafts the Issue. You read it and post it yourself." Then "Open your drafted Issue", which shows only while the agent's draft exists and opens the dialog again with your edits; "Report a bug"; "Give feedback".
  - **About.** "Source on GitHub ↗", in a new tab; and the wordmark with the version, "AskStage 1.0.0".
- **Choosing "Report a bug" or "Give feedback"** sends the agent a chat message in fixed words ("I want to report a bug in AskStage." or "I want to give feedback on AskStage."), and the menu confirms: "Sent to your agent. It will ask you a few questions in the chat." The agent's questions come in the chat.
- **Once nobody can answer** (the session is closed, or the board has ended in this tab) the group's line reads "Each opens GitHub's form in a new tab." and both items open GitHub's new-Issue page with the empty format, as before.
- **Keys.** The same as in View: on the Help button Down opens the menu on its first item and Up on its last; in the menu Down and Up go from item to item and wrap, Home and End go to the first and the last, Escape closes it and gives the focus back to Help, Tab closes it and moves on. A click outside closes it, and opening View closes it.
- **Names that changed.** "Open your drafted Issue" is what "Drafted Issue" was, and "How AskStage works ↗" is what "Documentation ↗" was: the same pages, which the closing screen's "Read the docs" opens too.

## What can go wrong

- **"Not sent to the agent (…)."** The session refused the chat message. Try again, or write to the agent in the terminal.
- **"How AskStage works" answers 404.** The documentation site is missing when its last Pages run failed or none has deployed it yet; it is published from `main` (`S10.md`).
- **"Open your drafted Issue" is not there.** The agent has not sent a draft yet, or the board has ended. Ask the agent in the chat to draft it, or choose "Report a bug" or "Give feedback" to start.
