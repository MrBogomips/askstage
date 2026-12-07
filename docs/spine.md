# Askstage: architecture spine

The architecture decisions every change respects. What Askstage does is in `prd.md`; the ask, the page and the message bridge are in `page-contract.md`; threats and defences are in `threat-model.md`. Each decision cites the requirements it serves and its source in `drafts/decisions-1.0.0.md`.

IDs are stable: a decision is amended in place, a new one takes the next number, a dropped one stays marked "Withdrawn" with the reason. A change that alters a decision updates this file in the same pull request.

## Components

```text
 agent ──MCP (stdio)──► session process ──HTTP + WebSocket, token──► shell (browser)
   │                     │  event log, epochs                         │  rail or strip, answers bar,
   │ writes page files   │  serves the shell                          │  chat, notices, brand screens
   ▼                     ▼                                            ▼
 media folder ◄───── saves pictures                         page frame (opaque origin)
                                                               └─ message bridge ◄─► shell
 hooks and mod ── carry follow-ups (chat, change requests) to the agent

 How a page file reaches its frame, and which tool carries closing and activity: page-contract.md.
```

## Decisions

- **AD-1 Shell and pages.** The agent supplies each question's interface as a page; the shell supplies the list, the frame, the answers bar, the chat, the notices and the closing. The main area is the agent's canvas: a page may hold several related questions and what-if controls. The contract covers only the flow of questions and answers and the state the shell keeps. (FR-1, FR-2; B1, Q7b)
- **AD-2 Page format and frame.** A page is one HTML document with inline script, a file under `.askstage/pages/` named by the ask and read by the session process when the agent declares it. It is served as a document of its own at a single-use ticket address, with its own content policy, into a frame that is `sandbox="allow-scripts"` and nothing else: an opaque origin, holding no token. The policy allows inline script, and scripts, styles and fonts from the CDN allowlist; `connect-src 'none'` stops `fetch`, `XMLHttpRequest` and `WebSocket`, and the shell's `frame-src` stops the frame from navigating. The policy does not stop a page's code from sending what the page sees to the CDN hosts or, through WebRTC, to any host: pages are confined in what they can do, not in what they can send. The frame, the policy, the ticket and the evidence are fixed by `page-contract.md` (section 4) and `threat-model.md` (T-1, T-3). (FR-2, NFR-3; Q1, D1, S1-1, S1-3)
- **AD-3 Message bridge.** Page and shell talk only by messages across the frame boundary: the page sends `ready` and `answer`, the shell sends `state` and the closing. Sending, postponing, declining, change requests and chat belong to the shell, never to the page. The messages and their validation are in `page-contract.md`. (FR-3, FR-5; Q12, D2)
- **AD-4 Session process and event log.** One local process per session, carried over from AskBoard, holds the session's state in an append-only event log with epochs. It fails closed: an answer exists only if the user sent it, and an ask unknown to the current epoch is `discarded`. The closing screen's figures are read from the log. (FR-14, NFR-4; D3, D7, Q10)
- **AD-5 MCP tools.** The five tools carried over (`ask`, `update`, `collect`, `fetch`, `snapshot`) are the agent's only interface; their meaning for pages, closing and activity is in `page-contract.md`. (FR-6; D3, Q10)
- **AD-6 Security envelope.** The process listens on `127.0.0.1`; an explicit setting adds a LAN interface. Every request carries the board's token or a single-use credential minted by the session process, and passes the `Host` and `Origin` checks, extended to the LAN address when it is on. There are two such credentials, of one mechanism and not interchangeable: a ticket, minted with the token, opens one page's document (AD-2); a launch link, minted by the process when it starts the browser, redirects once to the board link (`threat-model.md`, T-15). A WebSocket's upgrade carries neither: the connection is served nothing until its first message carries the token. No TLS. The token never reaches a page frame. (NFR-1, NFR-2, FR-24; Q6, Q10)
- **AD-7 Chat and follow-ups.** The chat is one board-level thread delivered to the session's agent on the follow-up mechanism, through the hooks and the mod carried over from AskBoard. A change request is a follow-up tied to a question. What works without the mod is in `page-contract.md`. (FR-10, FR-11, NFR-6; Q2)
- **AD-8 The shell never edits a page.** State lives in the shell and the session process; a change to a page is the agent rewriting its file. A rewritten page takes effect when the agent declares its file again; it then reloads at a new revision and receives its answers back through `state`. (FR-10; Q3, D5, S1-5)
- **AD-9 One built-in renderer.** The plain question (text, options, free answer) is the only interface the shell draws itself. (FR-4, NFR-7; Q5, B2)
- **AD-10 Tokens and themes.** The shell's look is a set of CSS custom properties. A theme and a mode are attributes on the root element, so a change needs no reload. The tokens are merged in order: the shell's defaults, then the per-user file, then the project file; the files hold tokens only and may add a theme. The agent passes no tokens. The token names and files are in `DESIGN.md`. (FR-16, FR-17, FR-18; Q9c, Q14, Q21, D8)
- **AD-11 Preferences in the browser.** Theme, mode, list form and area widths are kept per user in the browser's storage. Storage is per origin: a preference survives a new session only if the board's origin (its port included) stays the same. See Open points. (FR-7, FR-8, FR-16; Q11, D5, D8)
- **AD-12 Feedback through the browser.** The shell opens GitHub's new-Issue page with the title and body in the address; the user posts it. A session picture is taken with the browser's screen-capture permission and written by the session process to the project's `.askstage/media/` folder, which Askstage's own `.gitignore` there keeps out of version control, with the snapshot writer's rules (inside the project, no link followed, nothing overwritten); capture needs a secure context and is not offered over LAN, and the session process refuses a picture that does not come from a loopback address. The agent drafts the Issue with the `update` action `feedback`, and the shell opens it in its dialog. Askstage itself sends nothing. (FR-21 to FR-23, NFR-5, NFR-11; Q18, Q19, Q20)
- **AD-13 Packaging and release.** One Claude Code plugin. `main` carries no build output; a version tag builds the plugin tree, and the release workflow commits it to the `release` branch, which the plugin's marketplace entry reads. (Q8a, Q10)
- **AD-14 Minimal runtime.** No library set served by the shell, no model call, no TLS, no pre-built widgets. A capability is added only when one of B4's four jobs needs it. (NFR-5 to NFR-7; B2, B3, Q1, Q2, Q6)
- **AD-15 Brand and board.** The MrBogomips brand is on the activation and closing screens and the header's wordmark only; the board is neutral and follows the chosen theme. Fonts ship with the plugin; nothing is loaded from a font service. (FR-19, NFR-5; Q16, Q22)
- **AD-16 Stack.** TypeScript built with Bun, shipped as a JavaScript bundle on Node, as carried over from AskBoard; the pins are in `package.json` and the inventory in `docs/carry-over.md`. (Q10)
- **AD-17 The shell is built into the session process's bundle.** The shell (`packages/view`) is one HTML document with its script and style inline, admitted by the hash of each in the board page's policy. Only the session process's entry point (`packages/server/src/session-entry.ts`) imports it, as a Bun macro (`with { type: "macro" }`): Bun runs the build while it bundles the server, and the Node bundle holds the document and its hashes as plain strings, with no Bun API left. The entry point hands the shell to the board host as an option, and with it the look's check of the token files (`lookFrom` of `@askstage/view/look`, plain code with no browser API), which the board host runs on the files' text; no unit of the server imports `@askstage/view`, and `view` imports only `contract` (`tools/check-imports.ts`). The look's style sheets join the same build when the shell takes them up (`docs/shell-seams.md`). Should the macro stop working, a generated module checked by `bun run check` takes its place, with the same rule. (FR-1, NFR-7, AD-14, AD-16)

## Open points

- **Preferences across sessions (AD-11).** The listener carried over from AskBoard takes a port from a range, so the board's origin, and with it the browser's stored preferences, can change between sessions. Options: a fixed port per user, keeping the preferences in a per-user file (which would widen Q14's "tokens only"), or accepting the loss. For the PO; until decided, preferences live in the browser and may be lost when the port changes.

## Deferred

- Publication on the web through a port mapper, with TLS (Q6b).
