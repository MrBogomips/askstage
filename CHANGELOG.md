# Changelog

All notable changes to AskStage are listed here, newest first. Each release has a section headed
`## <version>`, which the release requires and publishes as its notes.

## 1.10.0

### Added

- **AskStage runs in Codex and in Antigravity CLI**, with the same board, pages and tools. When you
  send answers or write on the board, the idle agent wakes, reads what you sent and updates the
  board, as in Claude Code. Install it with `codex plugin marketplace add MrBogomips/claude-plugins`
  and `codex plugin add askstage@mrbogomips`, or with
  `agy plugin install https://github.com/MrBogomips/askstage/tree/release`; start it with
  `$askstage` in Codex and `/askstage` in Antigravity. The asking rule's hooks and the list of asks
  above the prompt stay with Claude Code. Tested on macOS with Codex 0.177.4 and `agy` 1.6.4.

## 1.9.1

### Added

- **`/askstage deep …` prepares a deep session.** Before asking, the agent reads the code, the
  decision records, the documents and the Issues or tickets the decision rests on, links every
  claim that matters to its source, and draws the diagrams that fit the subject, at more than one
  level when one is not enough, with elements that cite their sources on the board. Without `deep`
  it works out the level from your request, or asks first between **essential**, **standard** and
  **deep**, suggesting one with its reason. When the `artifacts` plugin is installed, the agent can
  use its diagrams for a picture to explore, comment on and approve; the plugin is not required.

### Changed

- **The skill annotates questions at every level**: an acronym or a reference (an RFC, a
  requirement, a ticket) is itself the link to the part that matters, and says in brackets what
  that part holds the first time it appears in a question.

## 1.8.0

### Changed

- **The closing screen has a new design and a new animation.** The session is drawn as one line: a
  question mark, a stop for each answer you sent (eight at most) and the end, where a yellow dot
  rests while the figures reach their values. What it says and its four actions are the same. With
  the animation off, or reduced motion, it shows whole at once.
- **The activation screen and the AskStage name follow the same design**: the line stops at the
  question mark and the dot falls under it. The earlier three-shape mark is gone, and the name is
  one word in one weight.
- **The `font-brand` token names Funnel Display** in place of Hanken Grotesk, which no longer ships
  with the plugin. A page or a token file that names `font-brand` needs no change; as before, the
  board's fonts are not available inside a page's frame.

## 1.7.0

### Changed

- **The reference beside the question follows a page's citations.** Each click in a page that cites
  another file or another place replaces the reference at once, so a diagram whose boxes cite their
  sources shows each one as it is clicked; there is no longer a wait of a few seconds between two
  citations. In the pane the focus stays in the page, and a screen reader hears what the pane now
  shows. A reference the page asked for that you close stays closed: the page's citations are heard
  again after about five seconds with no click or key (page contract 1.12).
- **The agent's skill shows a diagram whose elements cite their sources**: one declared link for each
  file, the narrowest place, the caller and the handler in turn on repeated clicks, with the limits
  of a citation stated first. The `brief.html` example does it.

## 1.6.0

### Added

- **Zoom a page** from its head line: **−** and **+** step from 40% to 200%, the percentage goes
  back to 100%, and **Width** and **Whole page** fit the page to its frame. The page is scaled as a
  whole and its file never changes; the scale stays with the page for as long as the board is
  loaded. Width and Whole page need the page to report its size, which the plugin's pages do (page
  contract 1.11).

### Changed

- **Characters you cannot see are named before they reach the agent** in a chat message, from every
  composer, in a decline's reason and in a plain question's free answer, as the review's note
  already did: a line names each one, spelled out, and nothing is sent until you remove it. Line
  breaks, tabs and emoji, the joined ones and the England, Scotland and Wales flags included, are
  kept (page contract 1.10).

### Fixed

- A joiner or an emoji's variation selector beside a line break or a tab no longer passes as part
  of an emoji in the review's note.

## 1.5.0

### Added

- **A note for the agent** with your answers: in the review, **＋ Add a note for the agent** opens a
  field of up to 2,000 characters that goes with the Send; the agent reads it beside those answers
  (page contract 1.9). A note that holds a character you cannot see is named in the field, and
  Send waits until you remove it.
- **A status bar** at the foot of the board: where the board is reached, and **AskStage <version>**
  with whether a newer version is already installed ("restart the session"), found without any
  network connection. A click on the version offers the release notes and a check for updates in
  your browser.
- **Keyboard shortcuts** for the board: move between questions (J/K, ⌥⌘↓/↑, 1–9, N), postpone (P),
  open Links (L), reach the chat (C, A), show or hide the sides ([ and ]), and a **Keyboard
  shortcuts** dialog (? or ⌘/). **Review and send** and the review's Send show their key.

### Changed

- **The review is compact**: one row per answer with its number, title and origin ("page" or
  "typed"), the summary on one line, and the exact value, with the whole summary, on request.
- **Next question after an answer**, on by default: after the question shown gets its answer from
  one act, the board moves to the next open question. A Send no longer moves the selection; the
  View setting turns it off.

### Fixed

- A long unbroken summary no longer spills out of its row in the review.

## 1.4.0

### Added

- Keyboard shortcuts to send: **Cmd+Enter** (Ctrl+Enter elsewhere) opens the review, and in the
  review confirms Send; **Cmd+Shift+Enter** sends the ready answers at once, without the review. The
  silent Send works only after your own click or key in the board, refuses while a plain answer is
  still being typed, and leaves out an answer a page changed in the last second.

### Changed

- One place to send: the answers drawer is gone. **Review and send (n)** in the header opens a
  review of every answer the agent will receive, from every page; its Send waits a second and needs
  every row to have been in view.
- **Postpone** and **Decline…** are icon buttons on the page's head line, beside Links, and the head
  line stays one row at any width. They hold for a moment whenever they move, so nothing can slide
  one under the pointer.
- A page's answer counts only when you make it: the board takes an answer from a page only right
  after your click or key in that page, at most one answer to each question per act. Pages answer
  from a Confirm control; the skill and the examples follow (page contract 1.8).

### Fixed

- The drawer's flicker on hover, its empty opening, and its staying open across questions, with the
  drawer itself.

## 1.3.0

### Added

- Citations and the rows of the Links dialog say what a link is: a known service (GitHub, GitLab,
  Jira, Confluence, Azure DevOps, Bitbucket, Linear, Google Docs, Microsoft 365, iCloud) shows its
  mark and a type word (PR, ISSUE, MR…), a Markdown file the Markdown mark, any other file a word for
  its language or format; a tooltip shows the repository, the path and the lines.
- Apple iWork documents (`numbers`, `pages`, `key`) can be linked and opened in their application.
- Cited lines of a Markdown file are shown formatted, with a few lines of context; **Source** shows
  them as written.
- **Enlarge the view** opens a cited file in a large window, with the chat beside it: a message there
  tells the agent which file, lines and passage you mean, and a question can be pinned to a passage,
  with the agent's answer in its thread. For Markdown and source files alike.

### Changed

- The skill writes every reference as a whole link (a path from the project root, or a full
  `https://` address) and prefers a heading anchor to line numbers.
- While an ask is open, the skill keeps the follow-up on the board: a clarification goes in the chat
  and a review or a decision in a question, never in the terminal.

### Fixed

- A `key` file opens in its application only when it is a real Keynote document, and a web address
  whose path the browser rewrites (`..` segments) no longer shows another object's type or number
  (security).

## 1.2.0

### Added

- A plain question's text is Markdown, and a citation of one of its links opens the link one click
  from the sentence.
- A reference document is read beside the question, and a source file opens at its cited lines; a
  citation in a page opens a declared link beside the question.
- The chat and the list of questions collapse to give the page more room.
- The answers drawer replaces the answers bar: a drawer of the page frame, opened from a tab whose
  one control pins, closes and restores it.
- "Ask changes" is in the chat composer, in place of the page head's button.
- The skill writes to the weight of the question and closes the board when done.

### Changed

- The activation screen shows once a day, 0.5 s longer.

## 1.1.1

### Fixed

- The board's connection to its session carries the token: a connection without it is refused
  before it holds a place, so a local process can no longer fill the waiting connections and keep
  boards out (security).
- The browser opener, desktop notices and the programs they start are found only in absolute PATH
  folders; `BROWSER` is used as a full path or looked up by name, and a relative path is refused
  (security).
- Waiting for a page file to settle no longer stops the session process, and a page refused for
  changing too often is reported with its own reason.
- The "Send n answers" button keeps its width in any font, and an automatic move to the next
  question is announced to screen readers.
- The document-review example keeps a comment typed before the shell echoes it, and the example
  checker matches the shell's labels as whole phrases.

## 1.1.0

### Added

- Named links on an ask and on a question. A link to a Markdown file opens in a built-in Markdown
  view, with the project's pictures and links between Markdown files; other files open in their
  application.
- A click on a segment of the progress meter selects its question, and "Next question after Send"
  in the View menu moves on by itself once you send.
- The feedback dialog shows the saved session picture in the file manager (Finder on macOS, the
  media folder on Linux).

### Fixed

- The page-file reader refuses a hard link added and removed during a read (security).
- In a short window, the agent's closing notice keeps its first line and its countdown in view.
- A symbol font named by a token file no longer cuts the main area or the countdown in a small
  window.
- A message from another window is ignored without a notice, and a page's refusals are told in
  plain words.
- The notice of a page's refused messages clears when the next page fails or loads slowly, an
  answer lost with the connection is no longer told as a refusal, an endless poster of refused
  messages no longer floods the console, and after the agent's close a refused message no longer
  moves "Close now" under the pointer.
- The look message's theme name follows the view's rule.
- The example pages hold at the bounds of the design tokens.
- The release branch is pushed with a deploy key, and a ruleset refuses updates to everyone else.

## 1.0.0

The first release. Your coding agent asks you questions on a local board in your browser, writes
each question's interface as a web page, and gets your answers back as JSON while it keeps working.

### Install

AskStage is installed from the owner's `mrbogomips` plugin marketplace:

```text
/plugin marketplace add MrBogomips/claude-plugins
/plugin install askstage@mrbogomips
```

From a shell: `claude plugin marketplace add MrBogomips/claude-plugins`, then
`claude plugin install askstage@mrbogomips`. Restart Claude Code after installing.

### Asking

- One ask holds a set of questions, each with a title and, optionally, a topic. A question gets a
  page the agent writes (one HTML file, which may answer several questions) or a plain form: a
  text, options and a free answer.
- Answers reach the agent only when you send them. You can also postpone a question or decline it.
  An answer you send is final, and AskStage never returns an answer you did not give.
- The agent works through five tools: `ask`, `update`, `collect`, `fetch` and `snapshot`.

### The board

- The questions are listed as a rail grouped by topic or as a strip of steps, each with the icon
  and the word of its state. The answers bar shows what is ready, with Send, Postpone and Decline.
- The header shows your progress: a meter with one segment for each question, how many are sent out
  of the total, and how many are ready, open, postponed or declined. "Send n answers" sends every
  ready answer of the board after listing them.
- A chat with the agent sits beside the page, with the agent's state and one line of what it is
  doing at its head (in the header, in a window under 700 px wide).
- Ask for a change to a page: the agent rewrites it, and the new revision gets back the answers you
  had given.
- Closing, from either side. The agent closes with a reason, shown in a notice and the chat: the
  page turns read-only and answers not sent are discarded, and a countdown you can stop leads to the
  closing screen. You can close at any time, and the questions still open go back as not answered.
  The closing screen shows what the session came to.
- Five themes (Neutral, Violet, Blue, Green, Rose), each dark and light. Design tokens can be
  overridden by a per-user file and a project file. Pages may read the board's design tokens to
  match it: the colours, the font families (names only; the board's own fonts are not available in
  a page's frame), the radii and the spacing steps, with the token files applied. Each value is
  checked before it is sent.
- A narrow or short window. Under 700 px wide the chat opens from a button in the header, with a
  dot when the agent wrote; under 480 px the questions are a strip; under 480 px wide or 520 px
  high the controls are smaller, and under 480 px wide the View menu and the meter give way. Send,
  Postpone and Decline stay inside the window at every size, down to 360 by 420 px, the smallest
  tested.
- A View menu sets the theme, the mode, the list form and the animation. These and the column
  widths are remembered across sessions, whatever port a board uses.
- A Help menu, in three groups: how AskStage works and a legend of the meter's segments and the
  states' icons, feedback, and the source and version. Both menus work from the keyboard.
- Report a bug or give feedback with the agent's help. The agent drafts the Issue, you
  read and edit it in a dialog, and your browser opens GitHub with it filled in. The draft carries
  counts of the session, never its content. A Capture button takes a picture of the session for you
  to attach.
- LAN access, off by default and set only in the per-user configuration file, opens the board to
  another device on your network. The board then travels without encryption: read the documentation
  before you turn it on.

### The agent's side

- A skill that teaches the agent when to use AskStage, how to write a page against the page
  contract, how to collect answers, reply in the chat, rewrite a page on request and close with a
  reason.
- Four example pages to copy from: a choice with a chart, related settings with what-if sliders, a
  ranking, and a document to approve section by section.
- When no board can be shown (over SSH, in a container, on CI without `BROWSER`, with no browser
  opener), `ask` says so and creates nothing, and the agent asks in the terminal.

### Security and privacy

- The board listens on `127.0.0.1` only, unless you turn on LAN access. Every request needs the
  board's token or a single-use credential made from it, and the `Host` and `Origin` checks apply.
- A page runs in a sandboxed, opaque-origin frame that holds no token. It can load scripts only from
  three CDN hosts. The sandbox limits what a page can do, not what its code can send: the
  [threat model](https://github.com/MrBogomips/askstage/blob/main/docs/threat-model.md) says what
  remains open.
- AskStage's own code calls no model, makes no outbound connection and keeps no telemetry.

### Requirements

Claude Code 2.1.311 or later, Node.js 24.22.1 or later, macOS or Linux (Windows through WSL), and a browser on the
same machine.

## 0.0.0

The carry-over from the predecessor project (MIT, same owner), before the first release: the
session process, the board host, the push delivery and the mod. Never released.
