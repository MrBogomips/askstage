# AskStage: experience

How AskStage works for the user: the layout, the states of a question, and the flows from activation to closing. How it looks is in `DESIGN.md`; the messages between page and shell are in `page-contract.md`. The reference rendering is `drafts/prototype-shell.html`; where it and this document differ, this document wins. Requirements: FR-1 to FR-28 in `prd.md`.

## 1. Layout

```text
┌ header: wordmark · session title · progress · Send n answers · View · Help │ Close session ┐
│         (under 1440 px wide the progress has the header's second row)                       │
├ strip of steps (the list on top only) ──────────────────────────────────────────────────────┤
│ list by topic │┃│ main area                                                │┃│ chat          │
│               │┃│ [notice, when the agent closes]                          │┃│ agent's status│
│               │┃│ page frame: head (Page by the agent · Sandboxed · file · │┃│ messages      │
│               │┃│       question · revision · Links · Ask for a change)    │┃│               │
│               │┃│             page body                                    │┃│ composer      │
│               │┃│ answers bar: summaries · Decline · Postpone · Send these answers │┃│       │
└───────────────┴─┴──────────────────────────────────────────────────────────┴─┴───────────────┘
```

- **Header.** In this order at every width: the wordmark; the session's title; the progress; the primary "Send n answers", the header's one filled control (with no answer ready it reads "Send answers", outlined and off); View; Help; then, after a rule, "Close session". View, Help and "Close session" are quiet controls, each an icon and a word. When the board is reached over the network, the header also shows, for as long as that lasts, that it is on the network and unencrypted (threat model, T-8).
- **Progress.** What the user has answered, the first thing after the title, in three parts:
  - the count of sent answers in full weight, "3 of 8 sent", with a tick once every question is sent or declined;
  - a meter of one segment for each question, in the list's order: a full block is sent, a hollow one ready to send, two bars postponed, a dash declined, the bare track open or not answered. Pointing at a segment names its question and state ("Question 4 · Ready to send"), and a click on it selects that question, as a click in the list does (Issue #91); the list stays the keyboard's path, so a segment is not a stop of the Tab key. Past 16 questions a segment is too thin for a shape and the meter is one bar, which selects nothing;
  - every other state that has a question, as a figure and a word with the state's icon: "2 ready · 1 open · 1 postponed · 1 declined", and "not answered" once the session is closed.

  The count shows at every window size. "What the marks mean", in the Help menu, is the legend of the segments and the icons (Help and the legend, below).
- **View.** One menu for how the board looks: the themes, each with a dot of its ink; the mode, as Light, Dark and System; the question list, as Side (the rail), Top (the strip) and Auto (the shell's choice), with a line saying what Auto does and which form it took; Animation, on or off; and "Next question after Send", on or off (off by default): when it is on and a Send that covers the page shown leaves the question shown no longer open to answer (sent or declined), the shell selects the next question in the list's order that is open or postponed, wrapping to the first, and stays where it is when none is left (Issue #91); the move is announced once, politely, to a screen reader, with the question's number and title ("Question 2 · Which?"), and focus stays where it was (Issue #111). Every value of a group is in view and the current one is ringed; a choice applies at once and is kept (Settings).
- **The agent's status.** A dot and the agent's state with one line of activity, e.g. "Agent working: rewriting the page of question 4", at the head of the chat, on up to two lines. Under 700 px wide, where the chat is behind its button, it stands in the header's second row, on one line.
- **Question list** (FR-7). Two forms of the same list:
  - the **rail**, a column grouped by topic, each topic with its count ("0 / 2 sent"), each question with its number, title and state;
  - the **strip**, a row of steps under the header, one per question, for few questions on one topic; the steps of the questions one page answers are marked together.

  The shell picks the strip for one topic and up to six questions, the rail otherwise; the questions without a topic form one group, headed "Questions" in the rail, which counts as a topic in that choice (Issue #87); "Question list" in the View menu overrides it (Side, Top) or gives the choice back to the shell (Auto), and the choice is kept (Q11). Questions answered by the same page are selected together. A strip that scrolls shows the step of the page in view: selecting a question brings its step into the strip's own box, and moves nothing else. The rail does the same for its item: a question the shell selects itself (after a Send, or by a click on the meter) is brought into the rail's own box (Issue #91).
- **Main area.** The closing notice when there is one; the page frame; the answers bar. There is no title above the page: the list and the page itself say it (Issue #79).
- **Page frame.** A head of one row, then the agent's page. The head holds "Page by the agent", "Sandboxed", the page's file in its own case, the question it answers ("Question 4", "Questions 4, 5") and the revision, in mono labels, and at the row's end "Links" with their number, a quiet control with a link's icon that shows only while the ask or a question in view has links (Links, below), and "Ask for a change", a quiet control with a pencil. Who made the page, "Sandboxed" and the question are always there; where the row is short the rest gives way in this order: the revision, then the file (cut at its start first, so its name stays), then the long words, one at a time ("Change", then "Agent page", then "Q 4"), and last the two buttons keep their icons alone, Links with its number, each with its name for a screen reader. The label names the mechanism and promises no more: a page can still send out what it sees (threat model, T-3), and the help says so. A question with no page shows the built-in plain renderer here, under the head "Plain question · drawn by the shell": the text, its options (the one the agent recommends tagged "Recommended"), and a free answer labelled "Or write your own answer" (FR-4).
- **Answers bar.** One line per question of the current page: the shell's marks first (where the answer came from: "Produced by the page" or "Typed in the shell"; "produced by an earlier version of the page"; "changed since you read the value"), then the summary the page returned, and on request the exact value the agent will receive. The mark of origin and the value view are not optional (threat model, T-4). Then Decline, Postpone and "Send these answers" (FR-5).
- **Chat** (FR-11). Always present: at the side, or in a narrow window behind the header's "Chat" button (below). The agent's status at its head; the thread with the agent, newest last (an empty one says what the chat is for: "Ask the agent about a question, or tell it what to change."); and the composer: the box ("Ask or tell the agent"), the hint "Enter to send / Shift+Enter for a new line" and Send, an outlined button.
- **Resizing** (FR-8). The splitters between list, main area and chat move with the pointer or with the arrow keys (16 px a press). The rail ranges from 190 to 480 px, the chat from 230 to 560 px; the main area keeps at least 280 px. Widths are kept per user across sessions (AD-11).
- **A narrow or short window.** The controls that send, postpone, decline and close are inside the window at every size from 360x420 px up; what informs gives way first.
  - *Under 1440 px wide* the progress has a row of its own under the header's controls, whole and in words, and the first row keeps its order: wordmark, title, Send, View, Help, Close. A window under 520 px high that is 900 px wide or more keeps one row instead: the title, the meter and the figures' words give their room, and Close is one word.
  - *Under 700 px wide* the three areas no longer fit side by side, so the chat leaves the side. The header gains a "Chat" button: it shows the chat in place of the list and the main area, and "Chat" again (or Escape, or a window widened to 700 px) brings the list, the page and its answers back. The button carries a dot while the thread holds a message the user has not seen, and its name says so ("Chat, new message"); the chat opens on its newest message. A note about a Send or a Close the session did not take brings the main area back, so it is never said out of view. An ended board has no "Chat" button. "Ask for a change" opens the chat with the composer bound to the question. When the answers come back into view, an answer a page handed over meanwhile is held again before it can be sent (threat model, T-4).
  - *Under 700 px wide* the header also drops the wordmark, the rule before Close and the icons of its controls, which are words in a border; "Close session" reads "Close", "Ask for a change" reads "Change", the agent's status joins the progress in the second row, and the figures beside the meter keep their icons and lose their words. *Under 600 px wide* the title is not shown.
  - *Under 700 px wide, or under 520 px high,* the spacing of the header, the main area and the answers is fixed, and the agent's closing notice says its counts short (Closing by the agent).
  - *Under 480 px wide* the question list shows as the strip, whatever form is kept; the kept choice is not changed and applies again in a wider window. View is not shown, at any height: the kept theme, mode and list still apply. The meter and the "open" figure are not shown, and the agent's status keeps its state and drops the activity.
  - *Under 480 px wide, or under 520 px high,* the controls are 36 px high in place of 44 and the strip is one compact row, its steps 28 px high.
  - *What gives way.* When the window is short, the parts above the answers' controls give way in this order, each to one line and scrolling for the rest: the token files' line and the strip, the notices, the answers' rows. The page gives way last, except to the agent's closing notice: it prefers the smaller of 120 px and a fifth of the window's height, and has no floor of its own, and the closing notice keeps its text while the page has any room to give. When the page has none left, the closing notice gives way above the countdown, which stays whole: its reason first, to one line, and its counts stay in view; only where the main area cannot hold the sentence, one line of the reason, the counts and the countdown together do the counts scroll, and the sentence's first line stays in view all the same: "Keep it on screen" and "Close now" are never given up, and the first line of the notice is never cut at the main area's top, at every size of the layout sweep from 360 px wide, in each of its seven token sets, three of which name a symbol face.
  - *Under 700 px wide, or under 520 px high,* the header's type is drawn smaller when a token file names a face in which the header's own words are wider than in the board's, until they are as wide, so that a symbol face does not add rows above the main area; a face whose words are narrower keeps its size, and the wordmark and the menus' labels keep theirs. What this does not cover is in the threat model, R-14.
  - The header's rows break by the window's width and height alone, never by what a part says: the title, the progress and the status take the room the controls leave and are cut there, and the connection's words and the network notice each have a row of their own while they show.
  - The answers' actions are two rows of two: Decline with its reason, then Postpone with "Send these answers". Tab reaches them in that order.

## 2. The states of a question

| State | Shown in the list as | How it is reached |
|---|---|---|
| Open | the title only | the ask arrives |
| Ready to send | an arrow in a circle and "Ready to send" | the page returned an answer that is not sent yet |
| Sent | a tick in a circle and "Sent · <summary>" | the user sent it; the agent can collect it |
| Change asked | a pencil and "Change asked · rewriting", in place of the state | the user asked for a change; the agent has not rewritten the page yet |
| Postponed | a pause in a circle and "Postponed", in `warn` | the user postponed it |
| Declined | a cross in a circle and "Declined" | the user declined it |
| Not answered | a dashed circle and "Not answered" | the session closed while it was open |

In the rail the number has a column of its own, and the state is one line under the title, cut with an ellipsis. In a strip's step the state follows the title; a step too narrow for both keeps the title and the state's icon, and the words stay in the step's accessible name.

A page may return a new answer for a question any number of times before it is sent; the last one is what "Send" sends. "Send" sends what the answers bar shows: when a page changes an answer, the row is marked as changed and "Send" is held for a moment (threat model, T-4). A sent answer is final in that session.

## 3. Flows

### Activation

The activation screen shows the mark, the wordmark, the band and the prompt "~/askstage $ <n> questions from your agent", then lifts and the board enters (`DESIGN.md`, Motion). Any key or click lifts it at once; with animation off, the board shows directly. Until the screen is gone the board under it takes no key and no click, so a second click meant for the screen does nothing on the board.

### Answering

1. The user picks a question in the list, or the first open one is selected.
2. The page loads in the frame; the shell sends it the current state, so a page reopened shows the answers it had.
3. The user works on the page; each answer the page returns shows in the answers bar and turns its question "Ready to send". When the shell does not take something the page sent, a notice above the answers says so in words about what was sent (an answer to a question already sent, an answer too large to keep, a message that breaks the page rules, and so on) and that the answers shown are what AskStage holds. The notice speaks of the page shown: it goes as soon as the user selects a question of another page, whether or not that page loads, or a plain question, or the page is loaded again (another question of the same page keeps it), and a refusal that comes back after the user has left the page is written to the console only. On a closed board the notice does not show, so the closing notice's buttons stay where a click finds them; the refusals are still counted and written to the console. An answer the page sent that is lost because the connection dropped is told by the "Connection lost" line, not blamed on the page; one the session could not keep for another cause that is not the page's says "AskStage could not keep an answer of this page. The answers below are what AskStage holds." A message from another window, such as one a browser extension posts, is ignored without a notice; a page's author finds every refusal, with the contract's reason, in the browser's console.
4. "Send these answers" sends the current page's ready answers; "Send n answers" in the header sends every ready answer of the board. It lists the answers first, each with its mark of origin and its value on request; an answer a page changed a moment ago is left out of that Send and named, and the list does not change while it is open. A Send that finds the View or the Help menu still open closes the menu and sends nothing: it says "Not sent: a menu was open over the answers. Read the answers above, then send again.", or the hold's own notice when an answer is held. Postpone and Decline apply to the current page's open questions, each at the wording the user sees: when the agent has reworded one meanwhile, the click is refused as a whole, the user is told, and the new wording is shown.

### Change requests (FR-10)

1. "Ask for a change" opens the composer bound to the current question: above the box it says "Change to question 4" with Cancel beside it, and the box asks "What should change on question 4?". The message goes with `change` set and shows in the chat as "You · change asked on question 4".
2. The question turns "Change asked · rewriting"; the agent's status says the agent is rewriting it.
3. The agent rewrites the page file, and may reply in the chat ("Doing it now…").
4. The shell reloads the page and sends it the state, so the answers it had come back; the revision in the page head goes up by one.

The agent may also change which questions share a page; the list and the strip follow.

### Chat (FR-11)

A message typed in the composer goes to the agent as a follow-up for the whole board; the agent's replies show in the thread with an "Agent" label. The chat shows no terminal and no transcript of the agent's work: only what the user and the agent say to each other here.

### Closing by the user (FR-12)

"Close session" ends the session. With answers ready and not sent it asks first, "Send <n> ready answers before closing?", listing them as "Send n answers" does, with Cancel, Close without sending, and Send and close; a Send the session refuses closes nothing. The closing screen's line says: "You closed the session. <n> questions stay open: your agent knows they are not answered." The open questions reach the agent as not answered.

### Closing by the agent (FR-13)

1. A notice appears above the page, bordered in `warn`: "**The agent closed this session.** “<reason>”", then the counts: "<n> answers were received. <m> answers were not sent and are discarded: the agent will not see them. The page is read-only.", each in the singular for one. The reason keeps at most three lines in the notice: it is whole in the chat. In a window under 700 px wide or under 520 px high it keeps one line and the counts are said short, "<n> answers received · <m> unsent answers discarded.", so that what was discarded does not scroll away. When the main area has less room than the whole notice, the reason gives way first, by whole lines down to one, its last line ending in the ellipsis, and the counts stay in view. Only where it cannot hold the sentence, one line of the reason, the counts and the whole countdown together (for example at 700x520 on a board with the most above the answers' controls, where the long wording still shows) do the counts scroll inside the notice: its first line and the countdown with its two buttons stay in view (Issue #123).
2. The chat gets the reason as "Agent · closed the session"; the agent's status says "Agent closed the session".
3. The page and the answers bar turn read-only; the composer and the answer buttons go, and so do the header's "Send n answers" and "Close session": a closed session has nothing to send and nothing to close.
4. A countdown runs in the notice, "Closing in 15 s", with "Keep it on screen" (stops the countdown; the board stays, read-only) and "Close now". When the window is so short that the page has no room left, the notice gives way, its reason first, to one line, and scrolls for what does not fit, and the countdown with its two buttons stays whole below it, wrapped or not. In a window under 700 px wide with the chat showing in place of the list and the main area, the notice and the countdown with its two buttons show above the chat.
5. At zero or on "Close now", the closing screen: "Your agent has what it needs and is back at work."

A closed session is never reopened; a new ask starts a new session. A board that has ended in this tab (opened in another tab, a session that is over, a link that is not this session's) shows its notice with "You can close this tab.", keeps the wordmark, the title and Help, and shows no progress, no status of the agent, no Send, no Close and no View (its choices go through the connection, which has ended). A closed session keeps View: its connection still works.

### Closing screen (FR-14)

The mark with the "AskStage" wordmark beside it, "That's a wrap.", the line on why it ended, three figures counting up (answers sent; pages built for you, which is the number of pages the ask has at the end, a rewritten page counted once; minutes, from when the agent asked to the close; each label in the singular for one: "1 answer sent", "1 page built for you", "1 minute, start to finish"), the tagline, and the links: Star it on GitHub, Read the docs, Give feedback, Report a bug.

### Feedback and bug reports (FR-20 to FR-23)

1. Help, in the header, opens a menu of three groups, each item with an icon (Help and the legend, below). Its Feedback group says first what its items do: "Your agent asks you a few questions in the chat and drafts the Issue. You read it and post it yourself." Then "Open your drafted Issue", which opens the dialog again and shows only while the agent's draft exists, "Report a bug" and "Give feedback".
2. Report a bug or Give feedback sends the agent a chat message in fixed words ("I want to report a bug in AskStage." or "I want to give feedback on AskStage."), and the menu says "Sent to your agent. It will ask you a few questions in the chat." The agent asks what it needs there, usually one or two questions. Once the session is closed, or the board has ended in this tab, nobody can answer: both items open GitHub's new-Issue page with the empty format, in a new tab, and the group's line says so: "Each opens GitHub's form in a new tab."
3. The agent drafts the Issue in the fixed format, and a dialog opens: "Issue drafted by your agent". It holds the title and the body in fields that can be edited in place, with the note "Edit it here or ask the agent to change it." The Session section holds counts the session process took, never content. When the agent sends a new draft:
   - if the user has not edited, the new draft replaces the old one;
   - if the user has edited, the edits stay, and the note "Your agent sent a new draft." comes with "Use the new draft"; a closed dialog opens again to show it.

   Close or Escape hides the dialog, and "Open your drafted Issue" in the Help menu brings it back with the edits.
4. **Picture.** Capture asks the browser for permission and takes one picture of a tab, the board's being the one the browser offers first. The dialog steps aside while the picture is taken, so that it shows the board, and comes back after. The browser's sharing stops at once, and a sharing that gives no picture within 5 seconds is stopped too. Only a tab is kept: a window or the screen would show the board's address, so the dialog says "No picture: share this tab, not a window or the screen, which would show the board's address and its token." The dialog previews the picture with the warning "It shows your questions and answers. Look at it before you attach it: the repository is public." "Full size" shows it at its own size in a box that scrolls, to be read, and "Smaller" puts it back. Remove drops it, and Capture again replaces it. While a picture is kept, the Pictures section says "1 picture, attached by the reporter." There is no Capture button over LAN, outside a secure context, or in a browser without screen capture; a browser that cannot share a tab gets no picture.
5. "Continue on GitHub ↗" opens GitHub's new-Issue page in a new tab, with the title and the body filled in. Then the picture, if one is kept, is saved in the project's `.askstage/media/` folder, and the dialog says where: "Drop the picture saved at .askstage/media/<name>.png into the Issue." The dialog says: "Nothing is sent from here."
   - Continue refuses, with a note saying why, when the title is empty, when the address would be over 8,000 characters, when the title or the body holds the board's link, its token, its address or a path into the session folder, or when it holds a character that does not show. Blanks at the end of a line are dropped from the address.
   - A picture removed or taken again while it was being saved is not the kept one: the dialog says "The picture you removed was saved at <path>: delete it there if you do not want it." (or "replaced"), until the next save. A Continue that came after the change saves the kept picture once that save ends; a picture is never saved without a Continue made while it was kept.
   - Beside that line, once the picture is saved, "Show in Finder" (macOS) or "Open its folder" (Linux) asks the session process to show the file it just saved: Finder opens with the picture selected, or the file manager opens `.askstage/media/`, so the user can drag it onto the Issue. For one second after it appears the control is dimmed and a press on it does nothing, as a link's control is, since it can appear where Continue was pressed. The control is absent where the session process has no way to do it (Linux without a desktop opener, WSL); the line with the path stays. If the file manager cannot be started the dialog says "The folder could not be opened. The picture is at .askstage/media/<name>.png." and keeps the control. The control names the picture the session process saved and nothing else; a picture removed or replaced has no control. (Issue #92)
   - Nothing the user does in the dialog reaches the agent: neither the edits nor the picture.

The format of an Issue (FR-22):

```markdown
[bug] <one line>            or   [feedback] <one line>

## What happened             (feedback: ## What I would change, and why)
## What I expected
## Steps
## Environment               AskStage version · harness and version · browser · system · local or LAN access
## Session                   counts only: questions, pages, rewrites; never content
## Pictures                  how many the reporter attached
```

### Links (FR-26 to FR-28)

The agent may attach named links to the ask and to a question: a web page, a Markdown file of the project, or another document of the project.

1. **The control.** While the ask or a question in view has links, the page's head shows "Links 3": the word, the number of links it opens, and a link's icon. It is there for a page and for a plain question alike, and on a closed session, whose links can still be read; an ended board has none.
2. **The dialog.** "Links" opens a dialog of that name. First the links of the questions in view, under "For question 4" (one group a question when the page answers several), then the ask's own, under "For the whole session". Each link is a row:
   - its kind's icon and its name, as the agent wrote it, shown as text;
   - its kind in a mono label: "Web page", "Markdown file", "Document";
   - its target, whole, in the mono font, wrapped and never cut: the address, or the file's path in the project;
   - then its controls, by kind: "Open in a new tab ↗" for a web page; "Read here" and "Open in its application" for a Markdown file; "Open in its application" for a document.

   Nothing opens before the user presses one of them, and the controls of the rows are held for a second from each opening of the dialog (dimmed, and a click does nothing), so that the second click of a double click on "Links" lands on nothing. Close or Escape shuts the dialog and the focus goes back to "Links".
3. **A web page** opens in a new browser tab, at the address the row shows. Its control is an ordinary link that the user's own click or key follows: the new tab has no way back to the board and is told no address of it, and the board never opens it by itself. The shell makes the control only for an address of the contract's grammar that the browser reads as the host written. Where the browser would read another host (a number written in another base, for one) the row has no control and says "Not opened from here: your browser reads this address as another host."; for an address the grammar does not take, "Not opened from here: AskStage opens web addresses only."
4. **"Open in its application"** asks the session process to open the file with the application the system has for it. Under the row the dialog then says "Asked your system to open it.", or why not:
   - "Not opened: the file is no longer there, or is no longer a plain file of the project."
   - "Not opened: nothing on this machine can open files for AskStage. The file is <path>, in your project."
   - "Not opened: the system could not start an application for it. The file is <path>, in your project."
   - "Not opened: another file is being opened. Try again in a moment."
   - "Not opened: on this system AskStage opens only files whose path is made of letters, digits, spaces, dots, hyphens and underscores. The file is <path>, in your project.", under WSL, when the file's path holds another character (the system's opener there reads some of them); the file is not opened.
   - "Not opened: the board lost its connection to the session.", when the connection closed before the session answered (the file may or may not have been opened: look at the screen).
   - "Not opened: the session refused it (<reason>).", for any other refusal, with the session's reason in words as the board protocol names it.
   - "These links changed. Here are the current ones.", when the agent replaced the links meanwhile: the line shows under the title and the dialog is drawn again from the current links, so a press never opens what the row no longer names. A press that came as the links changed is answered with this line, not with an outcome. The controls of the rows drawn again are held for a second, as "Send" is after a page's change: each reads as unavailable (`aria-disabled`, the dimmed look) and a click or a key on it does nothing, so a click aimed at the row that was there never lands on the one that is there now; the link of a web row is held the same, a middle click on it too. When the links in view become none, the dialog closes.

   On a board reached over the network the control is not shown, and the dialog says once, above the links: "Files open in an application only on the machine that runs the session. This board is reached over the network." "Read here" and web pages work there too. The same words show under a row when the session refuses an opening the shell offered, as not local: the shell takes its own address for a local one, and the session judges the connection.
5. **"Read here"** opens the Markdown view over the Links dialog, a dialog as large as the window allows: the link's name as its title, the file's path under it, then "Reload", "Open in its application" (not over the network) and Close, and under them the document, which scrolls, with the bar (below) at its foot. The outcome of "Open in its application" shows under the head's controls in the words of step 4, and, when the agent replaced the links meanwhile, as "This link is no longer one of the session's links. Close to see the current ones." While the file's text is on its way the view says "Reading…".
   - The document shows formatted: headings, paragraphs, emphasis, lists and task lists (each task a drawn box, checked or not, never a control), quotations, code in the mono font, tables with the file's alignment, rules. A block of settings at the head of the file (front matter) shows as code. A file with nesting deeper than the view builds (32 levels) shows what lies deeper as its text; a file the view cannot format at all shows its own text unformatted under "This file could not be formatted. Here is its text." So that a file built to take long cannot keep the tab busy, a file with a line that starts with more than 128 columns of blanks (a tab counting as 4) or with more than 32 container markers (quotation marks, list bullets and list numbers, with blanks between them) shows its own text unformatted under the same line, and a paragraph, heading or table cell of more than 16 KiB, or whatever is left of the file once formatting has taken 1.5 seconds, shows as its text, with "Part of this file is shown unformatted: it would take too long to format." above the document.
   - Markup written in the file shows as text, never as a page.
   - A picture of the project shows in the document: one whose address is a path relative to the document's folder that stays inside the project and ends in `png`, `jpg`, `jpeg`, `gif` or `webp`. The session process reads it when the document is drawn; until it arrives, and when it cannot be shown (the browser cannot decode it, too), its place holds "Picture not shown: <its words> (<its address>)", or "Picture not shown (<its address>)" when it has no words. It is never wider than the document. A picture from the web, one outside the project, one of another type (an SVG, say), one over 2 MiB or larger than 8,192 pixels on a side or 16 million pixels in all, an animated one (a GIF of more than one image, an animated WebP or PNG), one whose content is not of its type, and every picture after the first 32 of a document, once the document's pictures add up to 16 MiB, and the one that would take the pictures drawn past 64 million pixels in all, keeps those words, as does every picture after it (none is asked for); nothing is fetched from the web to draw a document. A picture the session refuses for asking too fast (`link-busy`) is asked for again after about a second, three times at most, and then keeps its words too.
   - A link in the document is underlined. Pressing it opens nothing and sends nothing. For an `http` or `https` address the shell can open, a bar at the foot of the view says "This link goes to <address>", the address in full, with "Open in a new tab ↗" and Dismiss. For a Markdown file of the project (a path relative to the document's folder that stays inside the project and ends in `md` or `markdown`) the bar says "This link goes to <path>, a file of your project.", the path from the project's root, with "Read here" and Dismiss; "Read here" is held for a second like the bar's other control. It reads that file in the view, in place of the document: the title is the file's name, its path is under it, and "Back" in the head returns to the document the user came from, at the place they left it where it can (a picture that arrives above that place moves the text, so the place is set again as each picture loads, until the user scrolls; a heading the link names is kept in view the same way); "Open in its application" is offered only for the link's own file, not for one a document led to, and it is held for a second each time it comes back, as at the view's opening. A link that also names a heading (`plan.md#risks`) scrolls there once the file is drawn; when the file has no such heading it shows from its top and the bar says "This document has no heading for #risks." with Dismiss only. A file already on the way (the link's own, or one the user came through) is gone back to, not read as a further one, so two documents that link to each other never add up: the way is cut back to it and the file is read again, from its top or at the heading the link names; after eight files in a row the bar says "Not followed: this would be the ninth file in a row from the session's link. Go back, or open the file from a link of its own." with Dismiss only. When the document writes a link's address in a form the session process does not read (with a backslash escape, as `a\_b.md`), the bar says "Not followed: this document writes the address of <path> in a form AskStage does not read. Write it plainly, with no backslash and no character reference." with Dismiss only, the path shown as the other bar's is; a picture written so is not asked for and keeps its words. A character reference (`a&amp;b.md`) is not decoded: the literal name is the target, which is offered and followed like any other, and the session says the file is missing. When the session refuses (the file is gone, is too large, is not text, the document no longer names it), the view says so in place of the document, in the words of the last point below or "The document no longer links to this file.", and "Back" returns. For anything else (a file of another type, a path that leaves the project, a mail address, `javascript:`, an address the grammar does not take or the browser reads as another host) the bar says "Not opened from here: <target>. AskStage opens web addresses and the project's Markdown files only." with Dismiss only. The focus moves to Dismiss, which hides the bar and gives the focus back to the link. The bar's "Open in a new tab ↗" is held for a second after the bar shows or changes its address, in the same way, so the second click of a double-click, which lands where the bar has risen, opens nothing, nor does a middle click; Dismiss works at once.
   - A link to a heading of the same document (the target starts with `#`) scrolls the view to that heading and moves the focus there; it shows no bar and sends no request. The heading is named as GitHub names it: its text in lower case, every character that is not a letter, a mark, a digit, a space, `-` or `_` dropped, each space a `-`, a heading that repeats an earlier name numbered `-1`, `-2`; a target is read with its percent-encoding resolved. When no heading has that name the bar says "This document has no heading for <target>." with Dismiss only.
   - "Reload" reads the file shown again, from the session's link through the files the user came by, and keeps the place where it can: the view shows "Reading…", then the text as it is now at the same scroll offset, as far as the new text reaches.
   - When the file cannot be shown, the view says why in place of the document: "This file is no longer there, or is no longer a plain file of the project.", "This file is larger than the 512 KiB the view reads. Open it in its application." (over the network, and for a file the document led to, without the last sentence, as there is no application to open it in), "This file is not UTF-8 text.", "This link is no longer one of the session's links. Close to see the current ones." (the agent replaced the links), "The board lost its connection to the session." (Reload reads again), for `link-busy`, the session's count of the ask's requests for linked files being spent, "The session is busy reading linked files. Reload in a moment." (the view says "Reading…" and asks again after about a second, three times at most, before it shows these words, and Reload reads again), and for any other refusal "The session refused to read it (<reason>).".
   - Close or Escape shuts the view and empties it (its text and its pictures are gone, so a closed view holds nothing of the document; opening it again reads the file again) and brings the Links dialog back, drawn again from the current links, under the line "These links changed. Here are the current ones." when the agent replaced them while the view covered it (once: a later return with nothing changed shows no line), the focus on that link's "Read here", its controls held for a second (dimmed, and a click does nothing) so that the second click of a double click on Close lands on nothing; the view's own "Open in its application" is held the same second from the view's opening; a second Escape shuts the dialog. When the board ends, or the links in view become none, the view and the dialog close together.
6. Nothing the user does with a link reaches the agent, and a page is told nothing about links.

When the Links dialog or the view closes, an answer a page handed over meanwhile is held again before it can be sent (threat model, T-4).

### Help and the legend

The Help menu's groups, in this order:

- **Learn.** "How AskStage works ↗", the documentation in a new tab, and "What the marks mean", the legend.
- **Feedback.** As in Feedback and bug reports, step 1.
- **About.** "Source on GitHub ↗" and the wordmark with the version ("AskStage 1.0.0"), the product's name in its own case.

Escape or a click outside closes the menu, a click inside the page included.

"What the marks mean" opens a dialog, the one legend of the board: for each state, its segment in the meter, its icon in the list, its name and one line on what it means.

| State | Meaning shown |
|---|---|
| Sent | Your agent has it. A sent answer is final. |
| Ready to send | Answered here, not sent yet. |
| Open | Waiting for your answer. |
| Not answered (in place of Open once the session is closed) | The session closed before it was answered. |
| Postponed | Set aside. You can still answer it in this session. |
| Declined | You chose not to answer it. |
| Change asked (the list only) | The agent is rewriting the page. The question keeps its state. |

Under them: "The meter has one segment for each question, in the list's order. Point at a segment to see its question." The dialog opens at its top; Close or Escape shuts it and the focus goes back to Help.

## 4. Settings

| Setting | Default | Where |
|---|---|---|
| Theme and mode (Light, Dark, System) | Neutral, System: as the system prefers | the View menu; kept per user across sessions (AD-11) |
| Question list (Side: the rail; Top: the strip; Auto) | Auto: chosen by the shell | the View menu; kept per user across sessions (AD-11) |
| Area widths | rail 280 px, chat 330 px | the splitters; kept per user across sessions (AD-11) |
| Next question after Send | off | the View menu; kept per user across sessions (AD-11) |
| Animation | on | the View menu, a preference kept per user across sessions (AD-11), or the `animation` token in a token file (`DESIGN.md`, Tokens); either one turns it off |
| Tokens and an own theme | none | the per-user and project token files |
| LAN access | off (`127.0.0.1` only) | the `lan` key of the per-user configuration file only, never the project's (`docs/user-notes/S5.md`); the docs warn that the board then travels in plain HTTP |

## 5. Keyboard

Every control is reachable with Tab in reading order: header, strip or rail, main area, answers bar, chat. Enter or Space activates; Escape closes a menu (View, Help) and gives the focus back to its button, closes a dialog (from the Markdown view back to the Links dialog, then to the board), and in a narrow window brings the main area back from the chat; the splitters take Left and Right. On the button of a menu, Down opens it on its first item and Up on its last; in an open menu Down and Up (and Right and Left) move from item to item and wrap, Home and End go to the first and the last, and Tab closes the menu and moves on. One menu is open at a time. In the composer, Enter sends and Shift+Enter starts a new line. Focus inside the page frame belongs to the page; Tab leaves it to the answers bar.

## 6. Open points

- **Closing with answers ready but not sent.** Q13 says the open questions return as not answered; it does not say whether Close first offers to send the ready ones. Built as the default of Issue #3 (Closing by the user, above), open to the PO.
