# Issue #197: the file view, enlarged, and talking to the agent about a passage

These notes say what a user can do with a file the agent linked once it is read in the board: cited lines of a Markdown file shown formatted, an enlarged view, and two ways to talk to the agent about the file. The docsite is written from them. The binding texts are `docs/EXPERIENCE.md` ("Links", steps 7, 11 and 12), `docs/DESIGN.md` (the Markdown view and the enlarged view), `docs/page-contract.md` (1.7: `about` and `thread`, claim F14) and `docs/threat-model.md` (T-16).

## What a user sees

- **Cited lines of a Markdown file are formatted.** A citation such as `epics.md:548-560` shows the document's blocks that touch those lines as the whole document is shown: headings, paragraphs, lists, tables, code. The cited blocks have a heavy edge at their left; the blocks a few lines either side stay, dimmed; the rest is folded under a line ("⋯ lines 1–542 folded"). A block cited in part, two rows of a table, is shown whole. No line numbers stand in the margin.
- **"Formatted | Source".** The head has the choice, Formatted by default. Source shows the numbered lines of the file's own text, uncoloured, as a source file does. "Cited lines | Whole file" works as before: Whole file, formatted, marks the cited blocks and scrolls to the first. A source file keeps its numbered rows.
- **Enlarge.** In the pane beside the question the head has a control, two arrows. It opens the same file in a large window, up to 1,100 px wide and 88% of the height, with the text at a comfortable width. The place in the file, the choices and the controls come with it. The control becomes "Back to the side view"; so do Escape and Close, and the focus returns to the control. It works for Markdown and source files. Where the view is already a dialog, under 700 px wide, there is no such control.
- **A column at the right of the enlarged view**, with a control in the head to show or hide it and a switch "Chat | Threads":
  - **The chat** is the ask's chat, the same messages as the board's. Its composer shows "About: <path>:<lines>", starting at the part the citation named. Clicking a block narrows it to that block's lines; selecting text narrows it to the lines the selection touches and shows the selected text under it, which goes with the next message (at most 1,000 characters; the row says when it was cut). The cross removes the reference, and the next message goes as a plain one. Nothing is sent until you press Send, and a click on a block sends its lines, never its text.
  - **A question pinned to a passage.** Choose a passage (click a block, or select text); a button "Ask the agent about this" appears. It opens a small box beside the passage; Send makes a thread. A number appears in the margin of the passage, and the Threads tab shows a card with your question and, when it comes, the agent's reply. The reply is in the board's chat too. The threads are kept in the session's chat, so they are still there if you load the board again.
  - **Moved.** When you press Reload and the lines of a thread no longer hold what they held when you asked, the card stays in the column, marked "Moved", and its number leaves the margin. The shell compares in its own memory; it sends nothing for that.
- **In the board's chat** a message about a file begins with "About <path>:<lines>" and quotes the passage you selected.

## What the agent receives

The `chat` event gains an optional `about`: the path of the link, the lines or the heading, the text you selected, and, for a thread, its ID. The agent's `reply` may name the thread, which is what pins the reply to the passage. An agent that knows nothing of `about` still receives the message and replies in the chat as before. The skill tells the agent how to use both.

## Settings and limits

- No setting. The column's visibility is kept while the board is open, not across reloads.
- A thread keeps its number while the board is open. After the board is loaded again, the column lists the threads of the last 50 chat messages only, numbered from there.
- At most 1,000 characters of selected text go with a message; the message itself is 2,000 characters, as always.
- Talk is for the file the link names. A file reached by following a link inside a document has no column: it is not a link the agent declared.

## What can go wrong

- **"Not sent: the session is closed"** or the connection is lost: the text stays in the box. A closed session shows no composer in the column.
- **"Not sent: that file is no longer one of the session's links"**: the agent replaced its links while you read. Close the view and open the file from the Links list.
- **A reply never comes in the card.** The agent may have answered in the chat only (it did not name the thread); the answer is in the board's chat.
- **The pin is not where you expect.** Pins show at the first block of the passage and only where that block is drawn: with "Cited lines" chosen, a thread outside the shown lines has its card but no pin until you choose "Whole file".
- **Moved.** The agent rewrote the file. Ask again from the passage where it is now.

## For an agent's author

See `tools/build/skill/askstage/references/chat-about.md`: the shape of `about`, reading the file instead of trusting `quote`, and replying with `thread`.
