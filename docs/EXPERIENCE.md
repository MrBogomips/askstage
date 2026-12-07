# Askstage: experience

How Askstage works for the user: the layout, the states of a question, and the flows from activation to closing. How it looks is in `DESIGN.md`; the messages between page and shell are in `page-contract.md`. The reference rendering is `drafts/prototype-shell.html`; where it and this document differ, this document wins. Requirements: FR-1 to FR-24 in `prd.md`.

## 1. Layout

```text
┌ header: wordmark · session title · status · progress · theme · light/dark · rail/strip · Send n · Close · Help ┐
├ strip of steps (strip form only) ─────────────────────────────────────────────────────────────────────────────┤
│ rail by topic │┃│ main area: title · Ask for a change                                     │┃│ chat         │
│               │┃│ [notice, when the agent closes]                                         │┃│ messages     │
│               │┃│ page frame: head (Page by the agent · file · rev · questions · Sandboxed)│┃│              │
│               │┃│             page body                                                   │┃│ composer     │
│               │┃│ answers bar: summaries · Decline · Postpone · Send these answers        │┃│              │
└───────────────┴─┴─────────────────────────────────────────────────────────────────────────┴─┴──────────────┘
```

- **Header.** The wordmark; the session's title; the status chip (a dot and the agent's state with one line of activity, e.g. "Agent working: rewriting the page of question 4"); progress ("1 of 5 sent · 2 ready"); the theme selector; the Light/Dark switch; the Rail/Strip switch; the primary "Send n answers"; Close; Help. When the board is reached over the network, the header also shows, for as long as that lasts, that it is on the network and unencrypted (threat model, T-8).
- **Question list** (FR-7). Two forms of the same list:
  - the **rail**, a column grouped by topic, each topic with its count ("0 / 2 sent"), each question with its number, title and state;
  - the **strip**, a row of steps under the header, one per question, for few questions on one topic; the steps of the questions one page answers are marked together.

  The shell picks the strip for one topic and up to six questions, the rail otherwise; the switch in the header overrides it, and the choice is kept (Q11). Questions answered by the same page are selected together.
- **Main area.** The current page's title and "Ask for a change"; the closing notice when there is one; the page frame; the answers bar.
- **Page frame.** A head in mono labels ("Page by the agent", the file name, the revision, the question numbers it answers, "Sandboxed"), then the agent's page. The label names the mechanism and promises no more: a page can still send out what it sees (threat model, T-3), and the help says so. A question with no page shows the built-in plain renderer here: the text, its options, a free answer (FR-4).
- **Answers bar.** One line per question of the current page: the shell's marks first (where the answer came from: "Produced by the page" or "Typed in the shell"; "produced by an earlier version of the page"; "changed since you read the value"), then the summary the page returned, and on request the exact value the agent will receive. The mark of origin and the value view are not optional (threat model, T-4). Then Decline, Postpone and "Send these answers" (FR-5).
- **Chat** (FR-11). Always present: at the side, or in a narrow window behind the header's "Chat" button (below). The thread with the agent, newest last, and the composer ("Ask or tell the agent", Send).
- **Resizing** (FR-8). The splitters between list, main area and chat move with the pointer or with the arrow keys (16 px a press). The rail ranges from 190 to 480 px, the chat from 230 to 560 px; the main area keeps at least 280 px. Widths are kept per user across sessions (AD-11).
- **A narrow or short window.** The controls that send, postpone, decline and close are inside the window at every size from 360x420 px up; what informs gives way first.
  - *Under 700 px wide* the three areas no longer fit side by side, so the chat leaves the side. The header gains a "Chat" button: it shows the chat in place of the list and the main area, and "Chat" again (or Escape, or a window widened to 700 px) brings the list, the page and its answers back. The button carries a dot while the thread holds a message the user has not seen, and its name says so ("Chat, new message"); the chat opens on its newest message. A note about a Send or a Close the session did not take brings the main area back, so it is never said out of view. An ended board has no "Chat" button. "Ask for a change" opens the chat with the composer bound to the question. When the answers come back into view, an answer a page handed over meanwhile is held again before it can be sent (threat model, T-4).
  - *Under 700 px wide, or under 520 px high,* the page's title and "Ask for a change" share one row, and the spacing of the header, the main area and the answers is fixed. In a window under both, the theme selector and the Light/Dark switch are not shown: the kept choices still apply.
  - *Under 480 px wide* the question list shows as the strip, whatever form is kept; the kept choice is not changed and applies again in a wider window, and the Rail/Strip switch is not shown. The theme selector and the Light/Dark switch are not shown either, at any height.
  - *Under 480 px wide, or under 520 px high,* the controls are 36 px high in place of 44 and the strip is one compact row, its steps 28 px high.
  - *What gives way.* When the window is short, the parts above the answers' controls give way in this order, each to one line and scrolling for the rest: the token files' line and the strip, the notices, the answers' rows (the one measured case where a notice is cut is R-10 of the threat model). The page gives way last: it prefers the smaller of 120 px and a fifth of the window's height, and has no floor of its own.
  - The header wraps by the window's width alone, at any width: the title, the progress and the status take the room the controls leave, and the connection's words and the network notice each have a row of their own while they show.
  - The answers' actions are two rows of two: Decline with its reason, then Postpone with "Send these answers". Tab reaches them in that order.

## 2. The states of a question

| State | Shown in the list as | How it is reached |
|---|---|---|
| Open | the title only | the ask arrives |
| Ready to send | "Ready to send" | the page returned an answer that is not sent yet |
| Sent | "Sent · <summary>" | the user sent it; the agent can collect it |
| Change asked | "Change asked · being rewritten", in `ink-1` | the user asked for a change; the agent has not rewritten the page yet |
| Postponed | "Postponed", in `warn` | the user postponed it |
| Declined | "Declined" | the user declined it |
| Not answered | "Not answered" | the session closed while it was open |

A page may return a new answer for a question any number of times before it is sent; the last one is what "Send" sends. "Send" sends what the answers bar shows: when a page changes an answer, the row is marked as changed and "Send" is held for a moment (threat model, T-4). A sent answer is final in that session.

## 3. Flows

### Activation

The activation screen shows the mark, the wordmark, the band and the prompt "~/askstage $ <n> questions from your agent", then lifts and the board enters (`DESIGN.md`, Motion). Any key or click lifts it at once; with animation off, the board shows directly. Until the screen is gone the board under it takes no key and no click, so a second click meant for the screen does nothing on the board.

### Answering

1. The user picks a question in the list, or the first open one is selected.
2. The page loads in the frame; the shell sends it the current state, so a page reopened shows the answers it had.
3. The user works on the page; each answer the page returns shows in the answers bar and turns its question "Ready to send".
4. "Send these answers" sends the current page's ready answers; "Send n answers" in the header sends every ready answer of the board. It lists the answers first, each with its mark of origin and its value on request; an answer a page changed a moment ago is left out of that Send and named, and the list does not change while it is open. Postpone and Decline apply to the current page's open questions, each at the wording the user sees: when the agent has reworded one meanwhile, the click is refused as a whole, the user is told, and the new wording is shown.

### Change requests (FR-10)

1. "Ask for a change" opens the composer bound to the current question; the message goes with `change` set and shows in the chat as "You · change asked on question 4".
2. The question turns "Change asked · being rewritten"; the status chip says the agent is rewriting it.
3. The agent rewrites the page file, and may reply in the chat ("Doing it now…").
4. The shell reloads the page and sends it the state, so the answers it had come back; the revision in the page head goes up by one.

The agent may also change which questions share a page; the list and the strip follow.

### Chat (FR-11)

A message typed in the composer goes to the agent as a follow-up for the whole board; the agent's replies show in the thread with an "Agent" label. The chat shows no terminal and no transcript of the agent's work: only what the user and the agent say to each other here.

### Closing by the user (FR-12)

Close ends the session. With answers ready and not sent it asks first, "Send <n> ready answers before closing?", listing them as "Send n answers" does, with Cancel, Close without sending, and Send and close; a Send the session refuses closes nothing. The closing screen's line says: "You closed the session. <n> questions stay open: your agent knows they are not answered." The open questions reach the agent as not answered.

### Closing by the agent (FR-13)

1. A notice appears above the page, bordered in `warn`: "**The agent closed this session.** “<reason>”", then the counts: "<n> answers were received. <m> answers were not sent and are discarded: the agent will not see them. The page is read-only."
2. The chat gets the reason as "Agent · closed the session"; the status chip says "Agent closed the session".
3. The page and the answers bar turn read-only; the composer and the answer buttons go.
4. A countdown runs in the notice, "Closing in 15 s", with "Keep it on screen" (stops the countdown; the board stays, read-only) and "Close now". In a window under 700 px wide with the chat showing in place of the list and the main area, the notice and the countdown with its two buttons show above the chat.
5. At zero or on "Close now", the closing screen: "Your agent has what it needs and is back at work."

A closed session is never reopened; a new ask starts a new session.

### Closing screen (FR-14)

"That's a wrap.", the line on why it ended, three figures counting up (answers sent; pages built for you, which is the number of pages the ask has at the end, a rewritten page counted once; minutes, from when the agent asked to the close), the tagline, and the links: Star it on GitHub, Read the docs, Give feedback, Report a bug.

### Feedback and bug reports (FR-20 to FR-23)

1. Help, in the header, opens a menu: Report a bug, Give feedback, Documentation ↗, Source on GitHub ↗, and the version ("Askstage 1.0.0"). While the agent's draft exists, the menu also has "Drafted Issue", which opens the dialog again. Escape or a click outside closes the menu.
2. Report a bug or Give feedback sends the agent a chat message in fixed words ("I want to report a bug in Askstage." or "I want to give feedback on Askstage."), and the menu says "Your agent will ask you a few questions in the chat." The agent asks what it needs there, usually one or two questions. Once the session is closed, or the board has ended in this tab, nobody can answer: both items open GitHub's new-Issue page with the empty format, in a new tab.
3. The agent drafts the Issue in the fixed format, and a dialog opens: "Issue drafted by your agent". It holds the title and the body in fields that can be edited in place, with the note "Edit it here or ask the agent to change it." The Session section holds counts the session process took, never content. When the agent sends a new draft:
   - if the user has not edited, the new draft replaces the old one;
   - if the user has edited, the edits stay, and the note "Your agent sent a new draft." comes with "Use the new draft"; a closed dialog opens again to show it.

   Close or Escape hides the dialog, and "Drafted Issue" in the Help menu brings it back with the edits.
4. **Picture.** Capture asks the browser for permission and takes one picture of a tab, the board's being the one the browser offers first. The dialog steps aside while the picture is taken, so that it shows the board, and comes back after. The browser's sharing stops at once, and a sharing that gives no picture within 5 seconds is stopped too. Only a tab is kept: a window or the screen would show the board's address, so the dialog says "No picture: share this tab, not a window or the screen, which would show the board's address and its token." The dialog previews the picture with the warning "It shows your questions and answers. Look at it before you attach it: the repository is public." "Full size" shows it at its own size in a box that scrolls, to be read, and "Smaller" puts it back. Remove drops it, and Capture again replaces it. While a picture is kept, the Pictures section says "1 picture, attached by the reporter." There is no Capture button over LAN, outside a secure context, or in a browser without screen capture; a browser that cannot share a tab gets no picture.
5. "Continue on GitHub ↗" opens GitHub's new-Issue page in a new tab, with the title and the body filled in. Then the picture, if one is kept, is saved in the project's `.askstage/media/` folder, and the dialog says where: "Drop the picture saved at .askstage/media/<name>.png into the Issue." The dialog says: "Nothing is sent from here."
   - Continue refuses, with a note saying why, when the title is empty, when the address would be over 8,000 characters, when the title or the body holds the board's link, its token, its address or a path into the session folder, or when it holds a character that does not show. Blanks at the end of a line are dropped from the address.
   - A picture removed or taken again while it was being saved is not the kept one: the dialog says "The picture you removed was saved at <path>: delete it there if you do not want it." (or "replaced"), until the next save. A Continue that came after the change saves the kept picture once that save ends; a picture is never saved without a Continue made while it was kept.
   - Nothing the user does in the dialog reaches the agent: neither the edits nor the picture.

The format (FR-22):

```markdown
[bug] <one line>            or   [feedback] <one line>

## What happened             (feedback: ## What I would change, and why)
## What I expected
## Steps
## Environment               Askstage version · harness and version · browser · system · local or LAN access
## Session                   counts only: questions, pages, rewrites; never content
## Pictures                  how many the reporter attached
```

## 4. Settings

| Setting | Default | Where |
|---|---|---|
| Theme and Light/Dark | Neutral, as the system prefers | the header; kept per user across sessions (AD-11) |
| Rail or strip | chosen by the shell | the header; kept per user across sessions (AD-11) |
| Area widths | rail 280 px, chat 330 px | the splitters; kept per user across sessions (AD-11) |
| Animation | on | a preference kept per user across sessions (AD-11), or the `animation` token in a token file (`DESIGN.md`, Tokens); either one turns it off |
| Tokens and an own theme | none | the per-user and project token files |
| LAN access | off (`127.0.0.1` only) | the `lan` key of the per-user configuration file only, never the project's (`docs/user-notes/S5.md`); the docs warn that the board then travels in plain HTTP |

## 5. Keyboard

Every control is reachable with Tab in reading order: header, strip or rail, main area, answers bar, chat. Enter or Space activates; Escape closes the Help menu and the feedback dialog, and in a narrow window brings the main area back from the chat; the splitters take Left and Right. Focus inside the page frame belongs to the page; Tab leaves it to the answers bar.

## 6. Open points

- **Closing with answers ready but not sent.** Q13 says the open questions return as not answered; it does not say whether Close first offers to send the ready ones. Built as the default of Issue #3 (Closing by the user, above), open to the PO.
