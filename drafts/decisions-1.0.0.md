# Decisions: AskBoard as a local shell for agent-authored question pages

Reviewed: the PO's brief of 2026-12-06 (redesign of the UI/UX and of the approach) · Mode: interview · Updated: 2026-12-06 · Prototype: `drafts/prototype-shell.html`

## Decided

- **B1 The agent supplies the question UI** (from the brief): AskBoard is a shell that shows pages the agent writes. Overrides NFR-5, AD-8, FR-11, PRD §1 ("never markup").
- **B2 The pre-built use cases go** (from the brief): WBS, diagrams, Markdown review and the other widgets and molecules are removed. Overrides FR-11 to FR-15, FR-12/AD-13 (compute), AD-9, and the PO's answer on #278 (Tree, Gantt and Table stay editable).
- **B3 Minimal runtime** (from the brief): no gold plating in the execution infrastructure.
- **B4 The contract's four jobs** (from the brief): track the questions, edit the questions, show the activity's progress, chat with the underlying model from the board.
- **Q4 Timing**: the redesign becomes 1.0.0; the Issues on widgets and molecules close as not planned; the benchmark (#132) and the UX test proposal are rewritten on the new model. No work goes into code the redesign deletes.
- **Q4b AXFX is out of scope**: AskBoard is independent and takes no account of AXFX; every reference to AXFX is removed from the project's context (PRD, spine, AGENTS.md, skills). Overrides PRD line 14 (the FR-36 to FR-41 mapping), FR-31's wording and the "widgets AXFX needs come first" build order.
- **Q6a Reachable beyond the machine**: the board may be reached over the LAN. Overrides NFR-3, NFR-4 and AD-11 ("listen on `127.0.0.1`"). How (opt-in, token, transport) is Q6.
- **Q6b Publication on the web through a port mapper**: wanted, deferred; an Issue is opened for it at the end of this session.
- **Q1 Page format and network** *(amended by S1 on 2026-12-06, see "Corrections from the contract spike")*: the artifact page format, one HTML document with inline script and the same CDN allowlist; the view stays an opaque-origin frame with no token, where script cannot use `fetch`, navigate, open windows, submit forms or download. A page is confined in what it can do, not in what its code can send: see S1-1. Overrides NFR-9's wording (the browser reaches the CDNs) and AD-8's hash-only CSP.
- **Q2 Chat**: through the session's agent, as a board-level thread on the follow-up mechanism; AskBoard calls no model. The non-goal narrows to "shows no terminal and no transcript".
- **Q3 Readings**: "edit the questions" is the user asking for a change and the agent rewriting the page, the shell never edits HTML; "progress" is the answering progress plus the agent's state and one line of activity.
- **Q5 Questions with no page**: one built-in plain renderer (text, options, free answer); everything else is the agent's page.
- **Q6 LAN, how** *(amended by S1 on 2026-12-06)*: `127.0.0.1` by default; an explicit setting listens on a LAN interface with the same token and the `Host` and `Origin` checks extended; no TLS. The risk is named, not only documented: see S1-2.
- **D1 Page delivery**: a file on disk the ask points to. *Default.*
- **D2 Answer**: a JSON value the page hands to the shell through a message bridge. *Default.* The user sends it: there is no immediate delivery (S1-4).
- **D3 Kept**: the session process, the five MCP tools, the event log, the hooks, the mod, fail closed. *Default.*
- **Q8a New plugin**: the shell is built anew as a plugin with a new name, reusing AskBoard's work; AskBoard is retired afterwards. Name, repository and what is carried over are Q8 to Q10.
- **P1 Prototypes are local files**: no hosted artifact service; the prototype is `drafts/prototype-shell.html`.
- **Q7 Layout**: one shell with two forms of the question list: a rail grouped by topic for many questions on several topics, a strip of steps for few questions on one topic. The chat is always present at the side. The areas can be resized.
- **Q7b The main area is the agent's canvas**: a page may hold several related questions at once and what-if controls; the contract covers only the flow of questions back and forth and the state the shell keeps.
- **Q8 Repository**: a new, clean one; AskBoard gets a retirement notice and is archived after the new plugin's first release.
- **Q10 Carried over**: the session process with its event log and epochs, the five MCP tools, the token and the `Host` and `Origin` checks, the hooks, the mod, the plugin packaging, the board's frame; the PRD and the spine are rewritten short.
- **D4 Documents in English; AskBoard 0.1.0 stays installable until the new plugin's first release.** *Default.*
- **Q9 Name**: Askstage (free on npm; one two-star repository of that name on GitHub).
- **Q9b Activation and deactivation animation**: the shell opens and closes with an animation, which a setting turns off.
- **Q9c Design tokens**: the shell's design tokens can be overridden by a local configuration.
- **Q11 Rail or strip**: the shell chooses (strip for one topic and up to six questions, rail otherwise); the user can switch and the choice is kept.
- **Q12 The page contract**: the ask declares the questions (ID, title, topic) and, for each page, its file and the question IDs it answers; the page sends `ready` and `answer` (question ID, JSON value, one line of summary); the shell sends `state`; sending, postponing, declining, change requests and chat stay with the shell. Closing is signalled too, by the user and by the agent (details: Q13).
- **D5 Area widths are remembered per user in the browser; a rewritten page reloads and gets its answers back through `state`.** *Default.*
- **Q14 Token override**: a per-user configuration file for every project, and an optional one in the project that wins; tokens only (colours, fonts, radii, spacing, animations on or off). The agent passes no tokens.
- **D6 (inks: superseded by Q21's themes for the board)** A page may read the shell's tokens to match it, and need not; the animation lasts under a second and never delays keyboard use.** *Default.*
- **Q13 Closing**: the user closes and the open questions return as not answered; the agent closes with a reason, shown in a notice above the page, in the chat and in the state indicator, the page turns read-only on `closed`, unsent answers are discarded, a countdown the user can stop precedes the closing screen; a closed session is not reopened.
- **Q15 Feedback, source and docs in the shell**: the shell offers feedback and bug reports that open an Issue on GitHub, and links to the source and to the docsite; the docsite is created at the end, aligned with and managed through the MrBogomips web platform.
- **Q16 Look**: the activation and closing screens and the shell follow the MrBogomips web platform's brand, with a more promotional closing screen and better animations.
- **Q17 Animation and closing screen**: approved as in prototype 3, with the activation under 2 s.
- **Q18 Feedback Issue**: the browser opens GitHub with the Issue prefilled and the user posts it; the shell sends nothing.
- **Q18b Agent-guided feedback**: the agent prepares the Issue in a fixed format, then the user is sent to GitHub; pictures of the session can go with it (format and pictures: Q19, Q20).
- **Q21 Inner board look**: neutral and minimal, in the style of shadcn/ui; a preset of coloured themes, each dark and light; a dark/light switch and a theme selector in the shell.
- **D7 The three figures of the closing screen come from the session's event log.** *Default.*
- **Q19 The Issue format**: title `[bug]` or `[feedback]` and one line; sections What happened, What I expected, Steps, Environment (Askstage version, harness and version, browser, system, local or LAN access), Session (counts only, never content), Pictures; a feedback merges the first three into "What I would change, and why".
- **Q20 Pictures of the session**: a Capture button, the browser asks permission, the picture is saved in the session's local folder and previewed with a warning that it shows questions and answers; the user drops it into the Issue. No button over LAN.
- **Q22 Where the brand lives**: the MrBogomips brand on the activation and closing screens and in the header's wordmark; the board is neutral and follows the chosen theme; the docsite follows the web platform in full.
- **D8 Theme and mode are remembered per user; the first theme is Neutral, dark or light as the system says; a local token file may add a theme of its own to the five presets.** *Default.*

## Corrections from the contract spike (S1, 2026-12-06)

What the spike showed false or unsafe in the decisions above, with the smallest correction. The evidence is in `spike/RESULTS.md`; the binding text is in `docs/page-contract.md` and `docs/threat-model.md`.

- **S1-1 "The page cannot send anything" is false (Q1).** `fetch`, `XMLHttpRequest`, `WebSocket`, navigation, forms, windows and downloads are stopped. Two roads stay open: the path and query of an address on the three CDN hosts, and WebRTC, which reaches any host and carries data. Chromium does not implement the one policy directive that would stop WebRTC, and no other browser setting does. **Correction:** Q1 keeps the page format and the CDNs; its promise becomes "a page cannot act for the user and sees only its own questions", not "a page cannot send". What can leak is what one page sees: the questions on it and what the user enters there. The product and its documents never say that a page is cut off from the network. This is a residual the PO accepts (R-1), not a choice between fixes: dropping the CDNs would close only the first road.
- **S1-2 LAN access lets a stranger instruct the agent (Q6).** Over plain HTTP the token travels in the clear. Whoever reads it can answer and chat as the user, and the agent reads the chat as the user's instruction. **Correction:** Q6 stands; the shell shows that it is reached over the network and unencrypted while it is, and the user notes say the setting is for a network the user trusts (R-4). Stronger options are left to the PO: no chat over LAN, or events marked with how they arrived.
- **S1-3 The page is a document of its own, not `srcdoc` (Q1, D1).** A frame filled by the shell inherits the shell's hash-only policy, so inline script would not run. The page is served at a single-use ticket address with its own policy; the ticket is what authorises a frame that holds no token.
- **S1-4 No immediate delivery (D2, Q12).** AskBoard's `delivery: "immediate"` would let a page's answer reach the agent with no act of the user. It is removed: an answer waits for "Send".
- **S1-5 The page file is read once (D1).** The session process reads the file when `ask` or `update` declares it, from `.askstage/pages/` only, and serves those bytes; a rewritten page takes effect when the agent declares it again, which is also what raises its revision (D5).
- **S1-6 Which tool carries what (Q2, Q13, B4).** `update` carries the agent's closing with its reason, the activity line and the agent's chat replies; `collect` carries the user's chat and change requests. Without the mod the chat works through `collect`; the shell cannot then know that the agent stopped, and shows a message as not read until a `collect` returns it.
- **S1-7 A sent answer is final, and the agent is not told about unsent ones (Q13).** There is no reopening in a session. On closing, drafts are discarded and the agent learns neither their content nor their number: a count would let a page signal the agent without the user.
- **S1-8 "The user sends it" needs the shell to hold what the user saw (D2).** Found by the security review of the contract: a page could replace an answer between the user's last look and the click on "Send". **Correction:** "Send" names the answers as the answers bar shows them and nothing is sent if the session holds another by then; after a page changes an answer "Send" is off for a second and the row is marked; an unsent answer is dropped when the agent changes its question or moves it to another page. What stays with the user is reading a row that is marked (`threat-model.md`, R-2).
- **S1-9 "Every request carries the token" has two exceptions (Q10).** A page's document is fetched by a frame that holds no token: a single-use ticket, minted through a request that carries the token, authorises it. And the browser is started with a single-use launch link instead of the board link, so that the token is not on a command line where other accounts read it (Issue #8). NFR-2 and AD-6 say so now; the two credentials are one mechanism of two kinds (`threat-model.md`, T-15).
- **S1-10 A value and a question are bounded by what one tool result carries (Q5, Q13).** The first version of the contract allowed a value of 64 KiB and a chat message of 4,000 characters. The code carried from AskBoard returns an answer whole in one `collect` or `fetch` result, holds a result to 30,000 characters, and therefore a value and an item to 12,000 characters each and a chat text to 2,000. A frozen limit can be raised and never lowered. **Correction:** the contract takes the carried bounds: 12,000 characters of JSON text for a value and for a question's declaration, 2,000 for a chat message or a reply, 64 KiB for a request of the shell.

## Discarded

- **Q4 Finish the current 1.0.0, shell as 2.0**: it spends work on code the redesign deletes.

- **Q1 No CDN, or libraries served by the shell**: an artifact that uses a CDN would not run as it is; a served library set is infrastructure the brief rules out.
- **Q2 A direct model call from the shell**: keys, outbound connections and a second context that knows nothing of the session.
- **Q5 Every question needs a page**: plain questions already cost 7.6 times AskUserQuestion.
- **Q6 TLS with a self-signed certificate; listening on every interface by default**: certificate handling for little gain before web publication; exposure the user did not ask for.

- **Q7 Three fixed panes only; conversation as the spine**: the page needs the width, and the chat is a side channel, not the main view.
- **Q8 Rewrite in place**: pruning 105k source lines and 240k of tests costs more than starting clean.
- **Q10 Rewrite everything**: the session, security and delivery parts are proven and do not depend on widgets.

- **Q9 Parley, Colloquy, Lectern, Askshell**: taken on npm or by close projects.
- **Q11 The agent or only the user chooses the list's form**: one more field for the agent; no sensible default for the user.
- **Q20 A picture taken automatically when feedback opens; no capture at all**: the first photographs private content without an explicit act; the second drops what the PO asked for.

## Open

- **Final inks of the brand screens**: assumed violet, blue and amber until Askstage has its number in the web platform's registry.
- **Issue for web publication through a port mapper (Q6b)**: to be opened in the new repository's backlog once it exists.
