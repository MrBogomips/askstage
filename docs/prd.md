# AskStage: product requirements

AskStage is a local shell where a coding agent asks the user questions on pages it writes itself, and gets the answers back as typed values while it keeps working. It ships as one Claude Code plugin.

This document says what AskStage does. How it is built is in `spine.md`; the ask, the page and the messages between them are in `page-contract.md`; how it looks and how it works are in `DESIGN.md` and `EXPERIENCE.md`. Each item cites the decision it comes from (B, Q and D keys) in the decisions log of the 1.0.0 design (`drafts/decisions-1.0.0.md`, removed at the 1.0.0 release; commit `ef1daad` on `main` is the last that holds it), which is provenance only.

IDs are stable: an item is amended in place, a new one takes the next number, a dropped one stays marked "Withdrawn" with the reason.

## 1. Purpose and users

- **User:** a developer working with a coding agent in a terminal, who has to take decisions the agent cannot take alone: choices with trade-offs, priorities, reviews of a plan.
- **Agent:** the coding agent of the user's session. It writes the question pages, asks through the MCP tools, reads the answers, and rewrites pages on request.
- **Problem:** a terminal dialog fits a simple choice; it does not fit several related questions, a choice whose consequences are better seen than read, or a question the user wants to discuss before answering.
- **Approach (B1):** the agent supplies the question's interface as a page; AskStage supplies the shell around it: the list of questions, the frame, the answers, the chat, the closing.

## 2. Functional requirements

### Asking and answering

- **FR-1 Ask.** The agent opens a set of questions with one ask: each question has an ID and a title, and may have a topic, which the rail groups by; each page names its file and the question IDs it answers. A page may answer several related questions at once. (Q12, Q7b; Issue #87)
- **FR-2 Pages.** A page is one HTML document with inline script, written by the agent to a file under `.askstage/pages/` that the ask points to; the file is read when the agent declares it. It may load libraries from the allowed CDNs. The shell shows it as it is. (Q1, D1)
- **FR-3 Answers from a page.** A page reports that it is ready and hands each answer to the shell: the question ID, a JSON value and one line of summary. The shell tells the page the current state. The exact messages are in `page-contract.md`. (Q12, D2)
- **FR-4 Plain questions** *(amended on 2026-12-10, Issue #162)*. A question with no page is shown by one built-in renderer: a text, options, a free answer. The text and each option's description are Markdown, drawn by the Markdown view's builder (FR-27), and may write links to web addresses and to files of the project, each held to the rules of a link (FR-26); a long text scrolls in its own box, and what asks stays in view. (Q5; Issues #160, #162) Was: a text, options, a free answer, with the text shown as plain text.
- **FR-5 Sending, postponing, declining.** The shell, not the page, sends answers to the agent, postpones a question or declines it. Only answers the user sent reach the agent. (Q12)
- **FR-6 Tools.** The agent works through five MCP tools: `ask`, `update`, `collect`, `fetch` and `snapshot`. What each means for pages is in `page-contract.md`. (D3, Q10)

### The shell

- **FR-7 Question list.** The questions are listed in one of two forms: a rail grouped by topic, or a strip of steps. The shell chooses the strip for one topic and up to six questions, the rail otherwise; the questions without a topic form one group, headed "Questions", which counts as a topic in that choice (Issue #87); the user can choose either form in the View menu, or give the choice back to the shell, and the choice is kept. In a window under 480 px wide the list is the strip and the View menu is not shown; the kept choice applies again in a wider window (*Default*, Issue #48). (Q7, Q11)
- **FR-8 Areas.** The list, the main area and the chat can be resized; the widths are remembered per user, across sessions (AD-11). (Q7, D5; Issue #2)
- **FR-9 Progress.** The shell shows how many questions are sent and ready, the agent's state and one line of the agent's activity. In a window under 480 px wide the state is shown without the activity line (*Default*, Issue #75). A click on a segment of the progress meter selects that question, as the list does (Issue #91). (B4, Q3)
- **FR-25 Next question after Send.** A switch in the View menu, off by default and kept per user, makes the shell select the next question still to answer after a Send that covers the page shown, in the list's order and wrapping to the first, when the question shown is no longer open to answer; "Send and close" moves nothing. (Issue #91)
- **FR-10 Change requests.** The user can ask for a change to a question's page. The agent rewrites the page; the shell reloads it and gives it back the answers it had. The shell never edits a page itself. (B4, Q3, D5)
- **FR-11 Chat.** A chat with the session's agent is always present: beside the page, or in a window under 700 px wide behind a button in the header, in place of the page (*Default*, Issue #48). One thread for the whole board, carried by the follow-up mechanism. AskStage calls no model. (B4, Q2)

### Closing

- **FR-12 Closing by the user.** The user can close the session at any time; the questions still open return to the agent as not answered. (Q13)
- **FR-13 Closing by the agent.** The agent can close the session with a reason. The reason shows in a notice above the page, in the chat and in the state indicator; the page turns read-only; answers not sent are discarded; a countdown the user can stop precedes the closing screen. A closed session is never reopened. (Q13)
- **FR-14 Closing screen.** The closing screen shows three figures of the session, taken from the board's last state (the answers sent, the pages the ask has at the end, rewrites not counted, and the minutes since the ask started), and links to the source, the documentation and feedback. (Q16, Q17, D7)

### Look

- **FR-15 Activation and closing animation.** The shell opens and closes with an animation; the opening animation shows at the first board of each local calendar day only (Issue #171). A setting turns it off. Was: the shell opens and closes with an animation at every board. (Q9b, Q17)
- **FR-16 Themes.** The board is neutral and minimal, in five themes (Neutral, Violet, Blue, Green, Rose), each in dark and light. The header's View menu holds the themes and the mode (light, dark, or as the system says); in a window under 480 px wide it is not shown, and the kept choices apply (*Default*, Issue #48). The first theme is Neutral, dark or light as the system says; the choice is kept per user. (Q21, D8)
- **FR-17 Token overrides.** The shell's design tokens (colours, fonts, radii, spacing, animation on or off) can be overridden by a per-user file and by an optional project file, which wins. A file may add a theme of its own. The agent passes no tokens. (Q9c, Q14, D8)
- **FR-18 Tokens for pages.** A page may read the shell's tokens to match it, and need not. (D6)
- **FR-19 Brand.** The activation and closing screens and the header's wordmark follow the MrBogomips brand; the board follows the chosen theme. (Q16, Q22)

### Help and feedback

- **FR-20 Help menu.** The shell offers feedback and bug reports, a link to the source, a link to the documentation and the version. (Q15)
- **FR-21 Agent-drafted Issue.** For feedback or a bug, the agent asks the user what it needs in the chat and drafts an Issue in the fixed format of FR-22, which opens in the shell's dialog (`update`, action `feedback`); the user edits it there, and the browser opens GitHub with the Issue filled in for the user to post. The shell sends nothing, and nothing the user does in the dialog reaches the agent. (Q18, Q18b; Issue #19)
- **FR-22 Issue format.** Title `[bug]` or `[feedback]` and one line. Sections: What happened, What I expected, Steps, Environment (AskStage version, harness and its version, browser, system, local or LAN access), Session (counts only, never content), Pictures. A feedback Issue merges the first three sections into "What I would change, and why". (Q19)
- **FR-23 Session picture.** A Capture button takes a picture of the session after the browser asks permission; the picture is saved in the project's `.askstage/media/` folder and previewed with a warning that it shows questions and answers; the user drops it into the Issue. Once it is saved, a control beside its name shows it in the system's file manager (the file selected in Finder on macOS, its folder on Linux), so the user can drag it onto the Issue; the control is absent where the session process cannot do that. No Capture button over LAN. (Q20; Issue #92)

### Links

- **FR-26 Named links** *(amended on 2026-12-10, Issues #162 and #165)*. The agent can attach links to an ask or to a question: each has a name, which the board shows, and a target, which is a web address (`http` or `https`) or a file of the project. The shell lists them with the question they belong to, each with its kind and its target in full, and opens one only when the user asks. Nothing about a link's number, path or address reaches a page, and nothing the user does with one reaches the agent; a page may ask the shell to show one of its question's declared links by name (FR-29). Was: nothing about a link reached a page. The fields and the limits are in `page-contract.md` (section 3.1). A question's links are one set: the links its text and its options' descriptions write as `[label](target)`, in order, then the declared ones not cited, at most ten. A link of a web page or of a document for its application, cited in the text, opens at one click on the user's act, with its whole target in the control's title and in the list, and the board says what it did. (Issues #82, #162) Was: links only declared, each opened from the list, one control at a time.
- **FR-27 Markdown view** *(amended on 2026-12-08, Issue #124)*. A linked Markdown file can be read inside the board, in a built-in formatted view: headings, lists, tables, code, quotations. The view shows the file's text and runs nothing of it: markup in the file shows as text, and an address the document links to is shown before the browser opens it. A picture of the project that the document names is shown, read by the session process; a picture from the web is not loaded. A link to another Markdown file of the project is followed inside the view, on the user's act, with a way back. It reads the file again on request. From 700 px wide it is read in a pane beside the question, under that in a dialog; a file of a listed source type is read there too (FR-29). Was: the view was a dialog only, and showed Markdown files only. (Issues #82, #99, #124) Was: no image is loaded, and a link to another file is not followed.
- **FR-28 Opening in the system's application.** A linked file of the project (a Markdown file, a text, a PDF, an office document, a picture) can be opened in the application the system has for it. The session process does the opening, on the machine that runs it, and only for the types the page contract lists: never a program or a script, and never a source file (FR-29). It is not offered on a board reached over the network. When nothing can open the file, the board says so and names the file. (Issue #82)
- **FR-29 Source files, lines and the reference pane** *(added on 2026-12-10, Issue #163; amended on 2026-12-10, Issue #165)*. A linked file of a listed source type (code, configuration, markup; never a secret, a file named for one, a dotfile or a lock file) is read in the board beside the question as numbered text with three inks, and never opened in an application. A target of a Markdown file or of a source file may end in lines, `:12` or `:12-25`: the view shows them first, marked, with the whole file one choice away. From 700 px wide a Markdown or source file is read in a pane between the question and the chat, with the question still usable; the chat and the question list collapse to rails, by the user's hand at any time and by themselves while a reference is open, and come back when it closes. A citation in an agent's page opens at one click, through one message of the bridge by which the page names a declared link of its question: a Markdown or source file in the same pane, marked "Asked by the page"; a web address or a document only brings up the Links dialog, and nothing is opened from the page's message. The shell acts only when the user has just acted in the page, and the page is told nothing of the outcome. (Issues #160, #163, #165)

### Access

- **FR-24 LAN access.** An explicit setting makes the board reachable from the local network. (Q6a, Q6)

## 3. Non-functional requirements

- **NFR-1 Local by default.** The board listens on `127.0.0.1`. Only an explicit setting listens on a LAN interface. There is no TLS; the risk of plain HTTP on an untrusted network is documented for the user. (Q6, Q6a)
- **NFR-2 Every request authorised.** Every request carries the board's token or one of two single-use credentials the session process mints: a ticket for a page's document, and a launch link, which is what the session process hands to the browser so that the token never sits on a command line. A WebSocket upgrade carries the token too, as a subprotocol value, and is refused without it before a socket is held, so a process without the token cannot take the sockets a board needs; the connection is then served nothing until its first message carries the token (*amended on 2026-12-09, Issue #9*). The `Host` and `Origin` checks apply, extended to the configured LAN address and host name when LAN access is on. (Q6, Q10)
- **NFR-3 Pages are isolated.** A page runs in an opaque-origin frame that holds no token. It cannot call the shell's API, act for the user, or see anything of the session but its own questions; its script cannot use `fetch`, navigate, open windows, submit forms or download, and it loads libraries only from the CDN allowlist. Isolation limits what a page can do, not what its code can send: a page can still send what it sees to the CDN hosts and, through WebRTC, to any host. The exact limits and the evidence are in `page-contract.md` (4.3 to 4.5) and `threat-model.md` (T-3, R-1). (Q1, S1-1)
- **NFR-4 Fail closed.** AskStage never returns an answer the user did not give. An ask unknown to the current epoch is `discarded`, never "no answer yet". (D3)
- **NFR-5 No telemetry.** AskStage's own code makes no outbound connection. Feedback reaches GitHub only through the user's browser and the user's own action. (Q18)
- **NFR-6 No model call.** AskStage holds no keys and calls no model; the chat goes through the session's agent. (Q2)
- **NFR-7 Minimal runtime.** No library set served by the shell, no pre-built widgets beyond the plain question, no infrastructure the four jobs of B4 do not need. The Markdown view of FR-27 is the one other thing the shell draws itself, asked for by the PO after 1.0.0: it shows a document and takes no answer, so it is not a widget for questions. (B2, B3; Issue #82)
- **NFR-8 Licence.** MIT. Dependencies are pinned exactly. (plan, "Defaults taken"; Q10) *Default.*
- **NFR-9 Platforms.** macOS and Linux; Windows through WSL. In a container, a devcontainer included, the plugin runs but shows no board: an ask returns `unavailable` and the agent asks in the terminal. The browser is the user's own. (Q10) *Default.*
- **NFR-10 Keyboard and contrast.** No animation delays keyboard use (D6). Every control of the shell works from the keyboard, and text meets WCAG 2.2 AA contrast in every theme. (*Default*: every control and every theme, not best effort; the PO may relax it.)
- **NFR-11 Privacy of feedback.** A feedback Issue carries counts of the session, never its content. A picture is taken only by the user's explicit act and never leaves the machine except by the user's hand. (Q19, Q20)

## 4. Non-goals

- Pre-built widgets, diagrams, plans or review panels: the agent writes what a question needs. The Markdown view (FR-27) reads a document; it is no review panel: it takes no comment and no answer. (B2; Issue #82)
- A terminal or a transcript in the board: the chat is a side channel to the agent. (Q2)
- Editing a page's HTML from the shell. (Q3)
- Editing a linked document in the board, a viewer for other formats than Markdown, or a file browser: a link opens one file the agent named. (Issue #82)
- Publication on the web; it is deferred to after 1.0.0, with TLS. (Q6b)
