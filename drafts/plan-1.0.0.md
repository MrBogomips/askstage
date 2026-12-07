# Plan: Askstage 1.0.0

The decisions are in `drafts/decisions-1.0.0.md`; the layout and motion are shown by `drafts/prototype-shell.html`. One session coordinates and starts the others; each stream works in its own worktree and branch and ends with a pull request.

## Defaults taken for an unattended run

- The repository is private until the first release. Going public, the release and every action on the AskBoard repository come last.
- While the repository is private, a stream merges its own pull request once CI is green and its review has no open finding of medium or higher severity.
- The PO asked for a fully unattended run (2026-12-06): a decision that belongs to the PO is taken by the coordinating session as its recommended default, recorded on the Issue, which keeps `needs-po` so the PO can overturn it. A stream does not wait for the PO on such a decision once the coordinator has given the default.
- Reviews of an important pull request (the page contract, and every stream of waves 2 and 3), by the PO's rule of 2026-12-06: the stream runs a code review at low effort, then one at medium, and fixes what they find; the last review before the merge is done by a separate agent on the `fable` model at medium effort. The security review stays where the threat model asks for it.
- No spec-driven framework: the backlog is the Issues, the binding documents are `docs/` (PRD, spine, DESIGN.md, EXPERIENCE.md, the page contract), and a change is one Issue and one pull request.
- Code comes from AskBoard (`MrBogomips/askboard`, MIT, same owner) by copy, with no history.

## Done, for every stream

- The checks pass; new behaviour has tests written first.
- `docs/user-notes/<stream>.md` says what a user can now do, the settings, the messages and what can go wrong.
- The binding documents the stream touches are updated in the same pull request.

## Wave 1 (parallel; nothing else starts before S1 is frozen)

| Stream | Owner | Output | Done when |
|---|---|---|---|
| S1 Contract spike and threat model | one session | `docs/page-contract.md`, `docs/threat-model.md`, a working spike under `spike/` (a real page file in a real frame, driven in Chromium) | The questions below are answered with evidence, a security review has no open finding, and the contract is marked frozen |
| S2 Carry-over | one session | The session process, the MCP tools, the security envelope, the hooks, the mod and the packaging copied from AskBoard, building and tested, with no import of widgets, compute or the catalogue | `docs/carry-over.md` lists what came, what was left and line counts; the checks pass |
| S3 Repository harness | one session | `AGENTS.md` with its `CLAUDE.md` link, `docs/DESIGN.md`, `docs/EXPERIENCE.md`, `docs/prd.md`, `docs/spine.md` (short), project agents and skills for building and maintaining, a skill for triage and work on Issues, CI | A fresh session can pick an Issue and deliver it by the instructions alone |

### What S1 must answer

1. How a page with inline script reaches an opaque-origin frame: what serves it, and what authorises that request when the frame holds no token.
2. Whether a page can send data out: by navigating itself, or in the path or query of a CDN address. State what holds and correct the decisions log if "cannot send anything" is false.
3. What breaks over plain HTTP on a LAN besides screen capture.
4. Whether a page can answer a question it does not cover, or name a file outside the allowed folder.
5. What the chat and the activity line do without the mod, and which tool carries closing, activity text and the board-level chat.
6. What `snapshot` and `fetch` mean for pages.

## Wave 2 (the contract is frozen: `docs/page-contract.md`, merged 2026-12-06)

First, in parallel:

| Stream | Output |
|---|---|
| S4 Core | The frozen contract working end to end in `packages/`: the ask's declaration, page delivery by single-use ticket with its CSP and sandbox, `ready`, `answer`, `state`, `closed`, the plain question, sending, postponing, declining, closing by user and by agent, and a plain shell that shows it. The spike's claims become its tests; `spike/` is deleted at the end |
| S6 Look | Tokens, the neutral board's styles, five themes in dark and light, the activation and closing screens and their motion, as a module of the view with a demo page, plugged into the shell after S4 |
| S7 The agent's side | The plugin's skill that teaches an agent to write pages and run a session, with example pages checked against the contract |

Then, after S4 is merged:

| Stream | Output |
|---|---|
| S5 Chat and activity | The board-level thread, the agent's state and activity line, change requests, preferences kept by the session process (#2), LAN access |
| S6b Look in the shell | Rail and strip, resizing, theme and mode selectors, token override files, the brand screens wired in, reduced motion (#4), closing with unsent answers (#3) |
| S8 Feedback | The Help menu, the agent-drafted Issue in the fixed format, the session picture |

## Wave 3

Wave 2 closed on 2026-12-07 (S4 #26, S5 #43, S6 #21, S6b #40, S7 #17, S8 #32). Running: S9 without the release itself, S10 under `site/`, and a fix stream for the shell's layout Issues (#47 blocks the release). The release, the public repository and S11 wait for the PO's confirmation.

- S9 End-to-end pass, benchmark against a plain terminal question, first release, repository public.
- S10 Docsite on the MrBogomips web platform, written from `docs/user-notes/`, and its entry in the platform's registry.
- S11 Retirement of AskBoard: notice, Issues on widgets and molecules closed as not planned, references to unrelated projects removed, repository archived.

## Backlog after 1.0.0

- Publication on the web through a port mapper, with TLS.
