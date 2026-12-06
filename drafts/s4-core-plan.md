# S4 Core: plan

Stream S4 of `drafts/plan-1.0.0.md`: the frozen page contract (`docs/page-contract.md`) working end to end
in `packages/`, a plain shell in `packages/view`, the spike's 39 claims as tests of the real packages, then
`spike/` deleted. Issue #14 is fixed on the way. A draft: it records the plan and never overrides `docs/`.

## Architecture

```text
 agent ─MCP─► mcp-tools ─► core (Ask: questions, pages, wordings, revisions, drafts, thread, closing)
                              │  reads a declared page file once, through its `pages` port
                              │  (page-file reader, confined open, at the server's entry level)
                 ▼
            board-host ── /b/<askId>?t=<token>   the shell document, script and style inline, by hash
                       ── /o/<ticket>            the launch link (S2)
                       ── /p/<ticket>            a page revision, once, with the page policy
                       ── /ws/<askId>            the board protocol: connect with the token, then requests
```

- **One transport for the shell.** The carried WebSocket board protocol is kept and its messages are
  replaced. The socket is served nothing until `connect` carries the token, and its upgrade passes the
  `Host` and `Origin` checks: a ticket request over it meets section 4.2, step 1. The routes are not frozen.
  - Shell to process: `connect`, `ticket {file}`, `draft {questionId, wording, page?, value, summary?}`
    (`value: null` withdraws), `send {answers: [{questionId, draft}]}`, `postpone`, `decline`, `chat`,
    `close`. Each request carries an `id`, and the process answers it with `done` or `refused {reason}`.
  - Process to shell: `board`, a complete view sent after `connect` and after every change. It holds the
    questions, the pages with file and revision, the drafts (the only reader of the draft record), the
    thread, the activity line, the agent's state and the closing. Also `ticket`, `done`, `refused`,
    `discarded` and `moved`.
- **Drafts live in the session process**, as the spike keeps them (contract section 9). "Send" names, for
  each answer, the draft number the bar showed, and the process refuses a send whose draft has changed
  since [D8].
- **Core.** The `Ask` aggregate keeps its epochs, its event log, its cursors, `received`, the grace
  period, discarding and push delivery. Its item model gives way to:
  - questions in order, each at a wording number;
  - pages, each with its file, revision, questions and bytes;
  - the revision and wording numbers given, never given again;
  - the drafts, the thread, the activity line, and the closing with its count of discarded drafts.

  The log holds what the user did (`answer`, `declined`, `postponed`, `chat`, `closed`) and the carried
  `discarded`. Core never touches the file system: it reads the files an `ask` or `update` names
  through its `pages` port (`PageFiles`), which the session process fills with the page-file reader,
  and an unreadable file refuses the whole call. (Built this way in place of mcp-tools reading the
  files first: the core decides when a file is read, which is once, when it is declared.)
- **Shared checks in `contract`**, used by both the session process and the shell: `isOneLine`,
  `readJsonValue`, `plainValueOf`, the limits and the policies. They are pure TypeScript.
- **Page file reader.** A port of `spike/src/files.ts` at the server's entry level, with the darwin flag
  `O_NOFOLLOW_ANY` and the Linux path through `/proc/self/fd`. CI on Linux runs the Linux branch for the
  first time.
- **Page tickets.** `PageTickets` in board-host. A ticket is 128 bits, bound to an ask, a file and a
  revision, single use, and expires after 60 s. Expired tickets are swept, and the number live per ask is
  capped. Used, expired, unknown and outdated tickets get one and the same refusal.
- **The shell.** `packages/view/src/shell/`:
  - pure modules, tested with `bun test`: the bridge validator, the hold and the marks, the 150 ms
    trickle, the value view's spelling, the plain form's value;
  - a DOM module: the list, the frame, the answers bar, the plain renderer, and the chat column as an
    empty placeholder;
  - `shell.css`, layout only, its hooks as custom properties and `data-` attributes, listed in
    `docs/shell-seams.md`.

  The bundle is made by a Bun macro: `Bun.spawnSync` runs `bun build` for the browser at bundle time, so
  the Node bundle holds the shell as plain strings. Only the server's entry unit imports `@askstage/view`,
  and board-host gets the shell as an option. The import rule goes into `docs/spine.md`.
- **Issue #14.** A replayed launch link becomes its own diagnostic in actionable words, instead of
  `the board host failed: Error`. The spent-link page says what to do, and the agent learns it in the
  next tool result's notice.

## Claims to tests

Unit tests run in `bun run check`. Browser tests (`*.browser.ts`, outside `bun test`'s glob) run the composed session process in
process: an MCP client drives the agent side and Playwright's Chromium drives the shell. They run in
`bun run test:browser`, which CI runs after the checks, with Chromium installed by Playwright (pinned).
The outbound claims use a port of the spike's sink (HTTP, HTTPS and UDP on loopback, with Chromium's
resolver rules).

| Claim | Test | Where |
|---|---|---|
| A1 `srcdoc` inherits the shell's policy | browser | `view/test/browser/delivery` |
| A2 `blob:` inherits it | browser | delivery |
| A3 a ticketed frame runs in an opaque origin | browser | delivery |
| A4 ticket rules | unit: `PageTickets`, the `/p/` route, the `ticket` request needs `connect`; browser: a second GET is refused | `server/test/board-host/page-tickets`, delivery |
| A5 a top-level ticket address stays sandboxed | browser | delivery |
| A6 no token visible to a page | browser | delivery |
| A7 no shell API from a page | browser; unit: the socket serves nothing before `connect` (carried) | delivery |
| A8 no foreign framing | browser (a sink page frames the board and a ticket); unit: headers | delivery |
| B1 to B5, B7, B8 outbound refused | browser, with the sink | `view/test/browser/outbound` |
| B6, B9 expected leaks | browser, asserting the leak: a failure means the browser closed the road (R-1) | outbound |
| C1 secure context on 127.0.0.1 | browser | delivery |
| C2 plain HTTP on a LAN | **moves to S5** (LAN is not S4's), in one Issue with the claim's text verbatim (master, 2026-12-06) | — |
| C3 Host and Origin checks | unit: the carried gate tests plus the `/p/` route; the LAN half moves to S5 | `server/test/board-host` |
| D1 not-covered | unit (bridge); browser | `view/test/bridge`, `view/test/browser/authority` |
| D2 malformed, size, one line, value view, a refusal answered by `state` | unit (bridge, value view); browser (markup shown as text, one `state` per burst) | bridge, authority |
| D3 foreign source | browser | authority |
| D4 a page cannot send, postpone, decline, close or chat | browser; unit: protocol without the token | authority |
| D5 confinement, links, the four races, revision never reused | unit, the races run on the CI's Linux and on macOS | `server/test/page-file`, core |
| D6 closing | unit (core); browser | core, authority |
| D7 a rewrite reloads with its answers | unit (core); browser | core, authority |
| D8 hold, marks, a stale send | unit (view model, core); browser | `view/test/answers`, core, authority |
| D9 trickle | unit (fake clock); browser (a flooding page; Postpone still works) | `view/test/trickle`, authority |
| D10 drafts dropped on change or move; outdated refusals; the plain form redrawn | unit (core); browser | core, authority |
| D11 the plain form keeps what the user did | browser; the chat half moves to S5 with the chat column | authority |
| E1 chat without the mod | integration: the socket's `chat` reaches `collect`, a waiting `collect` returns, a reply reaches the board | `server/test/session-process-contract` |
| E2 activity and the agent's state from tool calls | integration | same |
| E3 the agent closes | integration; browser (notice, `closed` to the page) | same, authority |
| E4 `fetch` | integration | same |
| E5 `snapshot` | integration (JSON record: no draft, no page content, no link followed) | same |
| E6 bounds fit one result | unit | `contract/test` |
| E7 finals, `discarded`, wordings, limits | unit (core), integration | core, same |
| E8 the plain value and the sources | unit (contract, core), integration | contract, core |

Shell duties outside the claims, with tests too: "the page did not start" (5.1) and the offer to reload
after a frame navigates (5.5), both in the browser. The bundle's end-to-end test on Node also refuses an
`ask` that names a symbolically linked page file, because production runs on Node and the reader's unit
tests run on Bun.

S7 gets a small harness that can run an example page: it loads a page file and drives `ready`, `answer`,
`state` and `closed`. It sits beside the browser tests. A claim-to-test table goes into
`docs/shell-seams.md`.

When the browser and unit tests above pass against `packages/`, `spike/` is deleted. The spike's results stay
in git history, and the claim IDs stay in the test names so that the contract's citations still lead somewhere.

## Order of work

1. Contract: limits, policies, shared checks, the schemas of `ask`, `update`, the events, the board
   protocol, `fetch` and the snapshot record. Tests first.
2. Core: the `Ask` model rewritten. The carried core tests are adapted, and new tests cover D5 to D10,
   E3, E4, E7 and E8.
3. Page file reader, page tickets and the `/p/` route, the board protocol, mcp-tools, push and the mod
   (where events changed), snapshot.
4. View: the pure modules, then the DOM shell, then the macro bundle and its policy.
5. Browser tests and the CI job.
6. Issue #14, the documents (`docs/shell-seams.md`, `docs/user-notes/S4.md`, carry-over, spine), and the
   deletion of `spike/`.
7. Reviews: a code review at low effort, then one at medium, the security review (T-1 to T-7 and T-15
   paths), and a final review on `fable` at medium effort. Then the PR, CI and the merge.

## Defaults taken (for the PR)

- One transport, the WebSocket, for every request of the shell; no JSON-over-HTTP API.
- The snapshot stays JSON, as carried (the contract leaves the format to the session process).
- C2, the LAN half of C3, and the chat half of D11 move to S5 with LAN and chat.
- The board document is sent whole after every change. Its thread keeps the latest messages in a
  window, and the socket's send-buffer bound is computed again from the new bounds, as S2 did.
- The page-file reader is injected into core as a port (`PageFiles`); core stays free of the file system.
- The shell carries the look's classes and state values (`DESIGN.md`, section 6) beside its `data-shell` names; it does not load the look's style sheets, which the stream that integrates the look adds (`docs/shell-seams.md`, section 1).
- A launch link opened again is reported once per link: a line on stderr and a notice appended to the agent's next tool result, whatever the tool (Issue #14).
- The agent's state is in the board document so that S5 can draw it; S4 draws nothing of it.
