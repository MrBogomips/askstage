# The session process, the tools and the security envelope

What runs on the user's machine besides the shell, why it is shaped as it is, and where each part
lives. The rules are in the binding documents (`docs/spine.md`, `docs/page-contract.md`,
`docs/threat-model.md`); this note maps them onto the code.

## The packages

| Package | Holds |
|---|---|
| `contract` | The schemas of every message, the tool definitions, the routes and the limits: what the agent, the shell and a page may send each other |
| `server` | The session process: the MCP tools, the event log, the board host, the hooks' local API, the notifier, the configuration, the preferences and the activation state (`state.json`, `server/src/activation-state.ts`) |
| `mod` | Push delivery into the agent's conversation, built into one hooks module (`hooks/askstage-mod.js`) |
| `view` | The shell, built into one bundle and inlined into the session process's bundle (`docs/spine.md`, AD-17) |

`server` and `mod` reach each other only through `contract`; `tools/check-imports.ts` holds the
boundaries.

## The session process

One local process per agent session (AD-4), started by `scripts/askstage`, which checks the Node
version first. It speaks MCP to the agent over standard input and output, and HTTP and WebSocket to
the board on `127.0.0.1`.

- **The event log.** Each ask has an append-only log with epochs and cursors (`packages/server/src/core/`).
  A tool reads after a cursor; an ask unknown to the current epoch is `discarded`, never "no answer
  yet" (NFR-4). The `Ask` aggregate (`packages/server/src/core/ask.ts`) holds the questions at
  wording numbers, the pages at revision numbers, the drafts, the thread and the closing.
- **The five tools** (`ask`, `update`, `collect`, `fetch`, `snapshot`; FR-6). Their definitions and
  the server instructions are in `packages/contract/src/tools.ts` and
  `packages/contract/src/server-instructions.ts`, written neutral on purpose: the plugin's skill
  teaches how to use them.
- **The answer.** `packages/contract/src/schemas/output/answer-event.json` holds `value`, `summary`
  and `source` (`page` or `plain`). The board's requests (`draft`, `send`, `postpone`, `decline`,
  `chat`, `close`) reach the core as commands; drafts live in the session process, and no tool reads
  them.
- **Bounds.** A question's declaration and an answer's value each hold at most 12,000 characters of
  JSON (`packages/contract/src/page/limits.ts`), so one `fetch` result, holding both, stays under the
  30,000-character result limit (`RESULT_MAX_CHARS`).
- **Configuration.** A per-user file and a project file; the keys include `askingRule`,
  `snapshotFolder` and, in the per-user file only, `lan` (`packages/server/src/core/config/`).
  No key is reachable from the board or a page (threat model, T-11).
- **Links** (page contract, 3.1; threat model, T-16). The checks of a link and the lists of its
  extensions are `packages/contract/src/page/links.ts`; ask-core numbers each link when the ask
  or an `update` declares it and keeps the numbers (`core/lifecycle/links.ts`), and checks a file's
  look through the `LinkChecks` port. The port's adapter is `packages/server/src/link-files.ts`:
  it opens a file the way the page-file reader does (`page-files.ts`) and gives the check, the text
  for the view (up to `LINK_VIEW_BYTES`, UTF-8), the bytes of a picture (`readBytes`, up to
  `LINK_PICTURE_BYTES`, no UTF-8 check) and the absolute path for the opener, each time from a
  fresh look. The reading of a file, a page's or a link's, is `readOpened` in `page-files.ts`; the change-time rule that refuses a hard link added and removed during the read (the clock before the open, the margin, the wait, `settled`) and the machine it takes from the system (the descriptor's attributes, the read, the clock, the wait) are in `packages/server/src/file-looks.ts`, which a test replaces to give the reader a coarse clock (threat model, T-6 and R-6). A read waits for a file that was changed a moment ago, at least the margin, 60 ms and a few more (up to about 1.2 s on a file system with whole-second stamps), and the wait does not stop the process (Issue #127): each attempt to read (the clock, the open, the looks, the read and the looks after it) is one synchronous run, and only the sleep between two attempts is asynchronous (`Looks.sleep`, a timer; `settled` is an `async` function), so the board's host, the tools and the timers go on meanwhile. Every read of a file's content has it: a page (`readPageFile`), a linked Markdown file, one a link in it leads to, and a picture's bytes (`read` and `readBytes` of `link-files.ts`); `check` and `absolutePath` read nothing and have none. A wait is shared by the reads that belong together (`WaitBudget`, `callBudget`): `pageFilesOf(...).forCall()` gives each `ask` and each `update` its own, and `linkFilesOf(...).forRequest()` gives each `read` and `picture` request of the view its own, for the documents on its walk and the picture. Ask-core stays synchronous where it applies an update, so that nothing falls between its first read and its change: the wait is made before. The call's `prepare(files)` reads the page files the call names, one after the other, and keeps what it read; `AskCore.ask` calls it before `#bodyOf`, and the `update` tool calls `AskCore.readyPages(request)` and hands the result to `update(request, pages)` (`mcp-tools/update.ts`); the call's `read` then answers from what `prepare` read. A `read` that no `prepare` came before (the port's own, and a file a call did not name) never waits: a page too young is refused. A refusal of a file that kept changing (still young after the wait, a change time ahead of the clock, or a change time that moved during the read of one file with one name) is `not-a-file` with `changing: true` on the refusal (`PageFileRead`, `LinkFileRead`, `LinkFileBytes`; Issue #128): ask-core words it for the agent as `pageReadDetail` in `core/lifecycle/updates.ts` (it kept changing, and to write the file once, then declare it again), and the board host's refusal for the view keeps `link-missing` with a detail that says so (`board-host/link-requests.ts`; the view words `link-missing` itself). A file with a second name, a folder, a link and a changed file are `not-a-file` with no `changing`. A request of the view is answered when its reads end, through `#answerLater` (`board-host/boards.ts`), and only if the connection is still the ask's live board. An ask's `read` and `picture` requests are answered one at a time, in the order they came (`#linkRequest` chains them per ask): each takes its token from the ask's count when it starts and is charged for its bytes when it ends, so a read that waits lets no burst past the count (`link-budget.ts`). At most `LINK_BUDGET_CAPACITY` (64) requests of an ask wait at once: a request that comes when that many wait is refused as `link-busy` on arrival, and one whose socket closed or whose ask was discarded while it waited is dropped, counting and reading nothing (`LinkQueue` in `board-host/boards.ts`). After its reads, a request checks that its link is still the same number with the same file, else it is refused as `unknown-link` (`unlessReplaced` in `board-host/link-requests.ts`): a link the agent replaced while a read waited takes its documents with it. What a document names (Issue #124): `resolveLinkTarget`
  (`packages/contract/src/page/link-target.ts`) resolves a target in the name only,
  `documentWritesTarget` (`packages/contract/src/page/link-written.ts`) says whether a document's text
  writes a target as an address, and `board-host/link-requests.ts` walks from the declared link on each
  request; a picture's header is
  read by `packages/server/src/board-host/picture-header.ts`, which also refuses an animated picture and
  gives the size the `picture` answer carries. Nothing about a link is told to the agent or a
  page, but what the user says in a chat message about a file (`about`, Issue #197): `shell-commands.ts` (`aboutOf`) turns the link's number into its path, holds the parts to a citation's grammar (`contract/src/page/about.ts`) and logs the event; `log.ts` indexes the thread IDs a reply may name (`updates.ts`). `snapshot` lists links by name and target.
- **The update state** (Issue #229; board protocol 1.10). `packages/server/src/installed-versions.ts`
  tells whether a newer version of the plugin is already on the machine, for the status bar,
  with no request: it is the session process's only look into the plugin's install area, a
  listing of names, never of content. The entry point gives the running bundle's own path
  (`import.meta.url`; no environment variable or argument reaches it). Only when the bundle is at
  `<root>/dist/` and the root's folder is named for the running version does it list the root's
  parent: one directory handle, at most `ENTRIES_MAX` (256) entries, real folders whose names are three
  plain numbers, the running version's own among them; anything else, or any error, is "not known"
  and the state is left out. `AskCore` and the board host never see a path: the board host asks a
  function once for each connect, and the opening state's `update` carries `current` or `newer` with a
  version (`board-host/boards.ts`, `#openingState`).
- **`snapshot`** writes a JSON record of the session under `.askstage/snapshots/`, or the folder the
  `snapshotFolder` key names: the questions with their status and the answers sent, the pages by
  file and revision, the chat thread. It holds no script, page content or draft (page contract,
  6.5).

## The board host

`packages/server/src/board-host/` serves the shell, the pages and the board's WebSocket.

- **The envelope.** A board token per ask; the `Host` and `Origin` gate (`gate.ts`); the listener on
  `127.0.0.1` in a port range and, when the `lan` setting is on, also on that one address, never on
  it alone (`listener.ts`; the launch link stays on loopback); three content security policies: the shell's own on the board's link (`boardPagePolicy`, with
  the request's origin in `frame-src`), the page policy of the page contract, section 4, on
  `/p/<ticket>` (`PAGE_POLICY`), and a plain policy on everything else (`PLAIN_POLICY`).
- **Single-use credentials** (threat model, T-15). `TicketStore` (`ticket-store.ts`) holds launch
  links and page tickets by digest, each of its kind. The browser opener (`notifier/detect.ts`,
  `index.ts`) is found by the same rule as the document opener, only in the absolute folders of
  `PATH` outside the project (`locateOnPath`, `on-path.ts`; `/usr/bin/open` on macOS when it exists),
  and is started by the absolute file found, never by a bare name (Issue #113). Its child gets the
  session's environment with a `PATH` of only those folders (`childPathOf`; `/usr/bin:/bin` when none
  is left) and the working folder `/` (Issue #140). An absolute `BROWSER` is the user's own
  command and is taken as written; a bare `BROWSER` is looked up by the same rule, and a relative
  path such as `./x` is refused, since the child starts in `/`; a board cannot be shown
  (`no-browser`) when it is refused or not found (Issue #140). The system notification's notifier
  (`notifier/notices.ts`: `notify-send` on Linux, `osascript` on macOS) is found by the same rule,
  with the project's root the entry point gives, and is started, its `--help` run included, by the
  absolute file found; without one a single diagnostic is written and nothing starts (Issue #140).
  The system opener receives a launch link,
  `/o/<ticket>`, never the board's link, whose token any local account could read in a process's
  arguments: one live per ask, used once, living `LAUNCH_TICKET_LIFETIME_MS` (60 seconds), redirected
  once to the board's link. A page's document is served once at `/p/<ticket>`, with up to
  `PAGE_TICKETS_PER_ASK` (100) live tickets per ask.
- **The upgrade's token** (Issue #9). The shell opens `/ws/<askId>` offering the subprotocols
  `askstage` and `askstage.t.<token>` (`boardSocketProtocols`, `contract/src/routes.ts`; the token is
  base64url, a valid subprotocol token). After the `Host` and `Origin` gate, `handleUpgrade`
  (`board-host/http.ts`) compares the token with the ask's in constant time (`BoardTokens.opens`)
  and answers 403 to a missing or wrong one, to an unknown ask and to an offer without `askstage`,
  before the upgrade, so no socket is held and `WAITING_SOCKETS_MAX` cannot be filled without the
  token; the host selects `askstage` (`handleProtocols`, `board-host/index.ts`). The header's value is
  read and never written to a log or a report. A browser shows a refused upgrade only as a close
  that never opened, so `BoardConnection` (`view/src/shell/connection.ts`) then asks the host about
  the board's own link with a `HEAD` of it (`probe`, from `shell.ts`): a 403 means the link is not
  this session's, and the shell ends with the refusal for the token as a refused `connect` does;
  once the host has answered, no more is asked in that run of failures, and a failed request keeps
  the retry and is asked again. The board protocol's version is unchanged: the upgrade is not one of
  its messages.
- **The board protocol** (`packages/contract/src/schemas/board-protocol/`). The first message,
  `connect`, carries the token again; every request after it carries an `id` and is answered by `done`,
  `issued` (for `ticket`) or `refused`. The process also sends, among others, `board`, `state`,
  `closed`, `discarded`, `moved`, `presence` and `agent` (`index.ts` lists them all). One tab holds an ask's socket: a second takes it at once, and the first
  gets `moved` and close code 4409.
- **A link's requests** (board protocol 1.3 and 1.4; `board-host/link-requests.ts`). `read` answers
  `document` with a Markdown file's text as it is now, and with `via` the text of the file a walk
  from the declared link reaches (each document read at that moment, each target held by its
  text as written and resolved from its folder); `picture` answers the bytes of a picture such a
  document names, as base64 data; `open` asks the system's opener to open a
  file, and is refused unless the connection came to a loopback address with a loopback `Host`
  (`isLocalConnection`, `http.ts`). `read` and `picture` are counted for each ask
  (`board-host/link-budget.ts`, on the host's clock, shared by the ask's connections and kept at a
  takeover, dropped with the ask) and refused `link-busy` beyond the count before any file is read. Both name a link by its number, look at the ask's links as they
  are now and work on a closed ask. The opener is `packages/server/src/notifier/document-open.ts`:
  the platform's own (`detect.ts`, never `$BROWSER`), started by an absolute file (`/usr/bin/open`
  on macOS when it exists, else a file found in an absolute folder of `PATH`; a relative folder is
  never looked in, nor a folder whose real path is the project's root or lies under it, nor a file
  whose own real path does, looked at again at every opening, so a program of the project is never
  the opener; `on-path.ts`), one absolute path as its only argument, no shell, the session's
  environment without `BROWSER` and with a `PATH` of only the session's absolute folders outside
  the project (the rule of the opener's own search, `childPathOf`; `/usr/bin:/bin` when none is
  left), started in `/` and not in the project, since `xdg-open` and `wslview` are scripts that start
  helpers by bare name; WSL is known by `WSL_DISTRO_NAME`, `WSL_INTEROP` or, on Linux, a kernel
  release that names Microsoft (`os.release()`, which the entry point gives); under WSL, whichever opener was found, a path with a character other than a letter, mark,
  digit, space, `.`, `_`, `-` or `/` is refused as `link-name` before anything starts (`wslview`
  gives the name to PowerShell, and `xdg-open` there may hand it to a Windows program); one opening at a time and a second between two. The entry point gives the host both
  (`session-process.ts`).
- **A saved picture's showing** (board protocol 1.5, Issue #92; `board-host/reveal.ts`). The
  picture store (`snapshot/pictures.ts`) numbers each session picture it writes for an ask, from 1,
  and keeps the numbers in memory for the run; the picture route answers `{path}` and, when the
  opener can show a picture (`revealAs`), the number and how it is shown. The board's `reveal`
  request names a picture by that number only. It is refused unless the connection came to a
  loopback address with a loopback `Host`, as `open`; the file is looked at again by
  `composePictures` (`snapshot-composition.ts`: `openConfined` from the session project root, no
  link at any position, a regular file by its descriptor) before the one opener
  (`notifier/document-open.ts`, whose one-at-a-time and one-second state the links share) is asked:
  `open -R <picture>` on macOS, `xdg-open <the .askstage/media folder>` on Linux, nothing under WSL
  or where no opener is found. Nothing of it is told to the agent. A showing that fails (the opener
  could not start or exited with a failure) writes one line to standard error under a label of its
  own, `askstage: showing a saved picture failed: OpenerFailedError (OPENER_FAILED)`, where a link's
  is `opening a linked file failed` (`reportReveal` of the opener); neither names a path (threat
  model, T-13, T-14).

## Codex and Antigravity

`packages/server/src/agent-hosts/` (spine, the decision on agent hosts; threat model, T-17):

- `identify.ts` reads the host from the client's name, and the thread, the program and the folder from a call.
- `index.ts` is the adapter the tool server calls before and after each tool (`AgentHost` in
  `mcp-tools/ports.ts`). The first call from a folder makes `session-process.ts` compose units of its
  own over it: one process may serve several Codex sessions.
- `doorbell.ts` decides when to ring, from ask-core's events; `codex-queue.ts` and `bell-files.ts`
  are the two bells. `scripts/askstage wait <bell> <number>` is the command Antigravity's agent runs.

## The hooks and push delivery

- **The hooks** (`hooks/hooks.json`: `PreToolUse`, `PostToolUse`, `SubagentStop`) run
  `scripts/askstage hook <event>` and talk to the session process through its local API: the
  session file and a Unix socket with owner-only rights, and their own token (threat model, T-11).
  `PreToolUse` records each AskStage call and applies the asking rule to `AskUserQuestion`;
  `PostToolUse` shows the user the board's link; `SubagentStop` hands a stopping subagent its
  undelivered events (`packages/server/src/hooks/`).
- **The mod** polls the local API and pushes the board's events (answers, chat, change requests)
  into the agent's conversation, its subagents and teammates included (`packages/mod/src/`).
- **Grouping.** The poll and the stop block group an ask's unreceived events by command
  (`commandsOf` in `packages/server/src/board-host/local-api/poll.ts`). The push schemas' field
  `openQuestions` counts the ask's open questions.

## Building and checking

- `bun run check` runs the types, Biome, the import boundaries (`tools/check-imports.ts`), the
  licences of the dependencies (`tools/check-licences.ts`) and the tests, with coverage reported and
  no floor (`bunfig.toml`). An end-to-end test (`packages/server/test/e2e/bundle.test.ts`) builds the
  bundle, starts it through `scripts/askstage`, lists the five tools, creates an ask and checks that
  the board refuses a request without the token, with a wrong one, or with a foreign `Host` or
  `Origin`.
- `bun run build` writes `dist/askstage.mjs` and `hooks/askstage-mod.js`.
- **The release.** `tools/release/{assemble,tool-names,smoke,package}.ts` build the plugin tree,
  smoke it on Node and write `askstage-<version>.mjs`, `askstage-<version>.zip` and `SHA256SUMS`, as
  `.github/workflows/release.yml` calls them on a version tag. `tools/release/assemble.ts` lists what
  the release ships.
- The shell's own seams are in `docs/shell-seams.md`.
