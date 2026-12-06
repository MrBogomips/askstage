# Carry-over from AskBoard

Status: done. The record of what came over from AskBoard, what was left behind, and where the page
contract and the shell plug in.

## What was measured

AskBoard 0.1.0 (MIT, same owner; copied without history) has seven packages. The parts Askstage keeps live in
`server` and `mod`; both reach everything else through `contract`.

| Package | Source lines | Test lines |
|---|---:|---:|
| `server` | 18,030 | 53,114 |
| `mod` | 1,846 | 3,887 |
| `contract` | 33,091 | 40,051 |
| `compute`, `widgets`, `view`, `bench` | about 200,000 with tests | — |

What `server` and `mod` import across packages:

- From `compute`, one file: `core/graph-check.ts` (formula graph of widgets).
- From `view`, one file: `snapshot/page.ts` (renders a snapshot as a board page).
- From `contract`, 255 distinct symbols in about 120 files. Followed through relative imports, they reach 331
  contract files and about 25,500 lines, among them every widget folder, the formula grammar, molecules, the
  keyboard map and the locale tables. The schemas carry the coupling: the ask input's question props, the answer
  event's `choice`, `changes`, `results` and `derived`, the board document and the fetch result all `$ref` into
  widget, molecule or formula schemas.

## The cut

The cut is in the contract. An item is an opaque JSON object with an `id` until the page contract
(`docs/page-contract.md`, stream S1) is frozen. An answer is an opaque JSON value with an optional one-line
summary. Nothing in Askstage knows a widget type.

### Carried, close to as written

- The security envelope: board tokens, `Host` and `Origin` gate, `127.0.0.1` listener with a port range, the
  plain pages and their content security policy, the per-user session folder and socket path checks, and the
  session token of the local API.
- The local API for the hooks and the mod: session file, poll, records, stop block, teammates, notices.
- The hooks (`PreToolUse`, `PostToolUse`, `SubagentStop`) and the fallback client.
- The mod (push delivery into the conversation), with its build into one hooks module.
- The notifier (the notice and the link when an ask opens).
- The MCP server wiring and the five tools: `ask`, `update`, `collect`, `fetch`, `snapshot`.
- The launcher script, the plugin manifest, `hooks.json`, the bundle build, `setup.sh`, Biome, TypeScript and
  the Bun test setup with its coverage floor.

### Carried and reduced

- ask-core keeps epochs, the per-ask event log, cursors, the `received` watermark, reads after a cursor, ask
  states, closing, discarding and the grace period. Its item model is rewritten for opaque items: add, change,
  delete and close from the agent; answer, decline, postpone and follow-up from the board; reply from the agent.
- The board protocol keeps `connect` with the token, one live tab with takeover, receipts, refusals, state,
  closed and discarded, presence, origin and agent status. Drafts, settings rows, the source view, the editor
  and the snapshot request go.
- The configuration keeps the user and project files with the keys `askingRule` and `snapshotFolder`.
- `snapshot` writes the ask's state as JSON; the board page rendering goes with the view.
- The agent-facing texts (server instructions, tool descriptions, asking-rule texts) are reduced to neutral
  wording; the plugin's skill (stream S7) writes the real ones.

### Left behind

- `compute`, `widgets`, `view`, `bench`, the widget registry, molecules, the formula language, keyboard maps,
  locales and languages, presentations and delivery modes, per-widget schemas and checks, excerpts and pointers
  into project files, the source view and editor launch, board-side settings writes, drafts.
- Tooling for the left-behind parts: the view build, chunking, styles, tokens, contrast and font checks, licence
  scans of the view, the skills build and check, the agent check, Playwright runs and the conformance suite.
- Every reference to AXFX.

## What came over, measured

Lines of TypeScript and JSON, sources and tests apart, after the carry-over:

| Package | Source lines | Test lines | AskBoard source | AskBoard tests |
|---|---:|---:|---:|---:|
| `contract` | 4,682 | 4,028 | 33,091 | 40,038 |
| `server` | 9,533 | 21,728 | 18,030 | 53,096 |
| `mod` | 1,827 | 3,879 | 1,846 | 3,887 |
| `tools` (build, release, checks) | 2,829 | 4,593 | 8,776 | 17,454 |

Beside them: `scripts/askstage` (the start script), `hooks/hooks.json`, `setup.sh`,
`.claude-plugin/plugin.json`, `CHANGELOG.md`. Three packages instead of seven.

- **Tests.** 2,703 tests guard the carried behaviour, with line coverage near 99%. Most were
  carried and adapted; ask-core's item model, the board commands and the slim board protocol have
  new ones. An end-to-end test (`packages/server/test/e2e/bundle.test.ts`) builds the bundle, starts
  it through `scripts/askstage`, lists the five tools, creates an ask, and checks that the board
  refuses a request without the token, with a wrong token, or with a foreign `Host` or `Origin`.
- **Tooling.** `bun run check` runs types, Biome, the import-boundary check
  (`tools/check-imports.ts`), the licence check (`tools/check-licences.ts`) and the tests with an
  80% coverage floor. `bun run build` writes `dist/askstage.mjs` and `hooks/askstage-mod.js`.
- **Release tools.** `tools/release/{assemble,tool-names,smoke,package}.ts` build the plugin tree,
  smoke it on Node and write `askstage-<version>.mjs`, `askstage-<version>.zip` and `SHA256SUMS`,
  as `.github/workflows/release.yml` calls them on a version tag. AskBoard's dispatched-workflow
  steps (preflight, version-bump commit, tagging the release commit) were not carried.

## Changes made while carrying

- **Opaque items.** `ask` takes items of the form `{id, ...}`; Askstage checks only the ID's
  uniqueness, each item's size and its depth. `update` adds (after an item), changes (raising
  `rev`), deletes, replies and closes, all or none. A deleted ID is never reused, and the last item
  cannot be deleted. A change or delete is refused while the item holds an answer the agent has not
  collected; the refusal names the cursor to collect.
- **Board commands.** The board page sends `answer` (an opaque value and an optional summary) or
  `act` (decline with an optional note, postpone, follow-up with its text). ask-core stamps the
  time. An answered or declined item takes no other answer, decline or postpone at that revision;
  a follow-up is always taken. Each command appends exactly one event.
- **Bounds.** An item and an answer's value each hold at most 12,000 characters of JSON, so one
  `fetch` result, holding both, stays under the 30,000-character result limit. `fetch` has no
  pagination.
  An item keeps its latest 10 replies, so a board's opening has a largest size, and a board's
  socket may hold that opening unsent (about 20 MB, computed from the bounds): a board within the
  bounds always opens, and a socket ended for holding more is reported.
- **Snapshots** are the ask's state and log as JSON, for the agent; the board no longer requests
  them.
- **Takeover.** A second tab takes the ask's socket at once: the old tab gets `moved` and close
  code 4409. There are no drafts to flush.
- **Defaults kept from AskBoard.** The push schemas' field `openQuestions` keeps its name, though
  it now counts open items. A postponed item counts as settled, but postpones alone never make an
  ask answered.
- **Launch link.** The system opener no longer receives the board's link, whose token any local
  account could read in the process's arguments. It receives a launch link,
  `http://127.0.0.1:<port>/o/<ticket>`: a random ticket of 16 bytes, drawn apart from the token,
  one live per ask, used once and living 60 seconds (`LAUNCH_TICKET_LIFETIME_MS`). A GET redirects
  it once (303) to the board's link; a used, expired or unknown ticket gets the spent-link page
  (410) and no redirect, and a used one presented again is reported on stderr, once; within the ticket's minute, also after a fresh ticket replaced it. HEAD and other
  methods spend nothing. Each opening, the automatic one for a new ask and a notification's click,
  mints a fresh ticket. A process that reads the ticket and fetches it before the browser still
  gets the token: that race is inherent to anything passed in arguments.
- **References.** Comments and schema descriptions no longer cite AskBoard's planning documents
  (architecture decisions, requirement IDs, epics, tasks, review findings); they state the rule.
  The group-of-events machinery in push delivery (`commandsOf`, event groups in the poll and the
  stop block) is kept although every command now logs one event; it can be simplified later.

## Seams

Where the page contract (S1) and the shell (wave 2) plug in:

- **The item.** `packages/contract/src/schemas/input/item.json` (`urn:askstage:input:item`) is the
  opaque item, and `Item` in `schemas/input/index.ts` its type. The page contract replaces the
  schema; ask-core stores the content as sent, in `ItemModel`
  (`packages/server/src/core/lifecycle/items.ts`), and never reads past the ID.
- **The answer.** `schemas/output/answer-event.json` holds `value` (any JSON) and `summary`.
  `BoardCommand` (`packages/server/src/core/ask.ts`) is the core's input from the board, and
  `boardCommandOf` (`packages/server/src/board-host/boards.ts`) maps the protocol's `answer` and
  `act` messages onto it. `ANSWER_VALUE_MAX_CHARS` and `ITEM_MAX_CHARS` in
  `packages/contract/src/constants.ts` bound both.
- **The board protocol.** `packages/contract/src/schemas/board-protocol/` holds the messages
  (`connect`, `answer`, `act`, `board`, `state`, `refused`, `closed`, `discarded`, `moved`) and
  `BoardDocument` and `ItemStatus`, what the shell renders from.
- **The board page.** `packages/server/src/board-host/board-page.ts` is a placeholder: inline style
  and script, served under `BOARD_PAGE_POLICY`, which `boardPagePolicy` (`packages/contract/src/hash.ts`)
  builds from the SHA-256 of each inline script and style. The shell replaces the page and keeps
  the policy's construction.
- **Single-use tickets.** `LaunchTickets` (`packages/server/src/board-host/tickets.ts`) holds one
  random, single-use, expiring ticket per ask, compared in constant time, with its lifetime as an
  option. The route is `BOARD_ROUTES.launch` and its answers `BOARD_RESPONSES.launched` and
  `spentLaunch` in `packages/contract/src/routes.ts`. A page's single-use ticket can share the store
  with its own lifetime and route.
- **`fetch` and `snapshot`.** `FetchItem` (`schemas/tool-envelopes/index.ts`) and `SnapshotData`
  (`packages/server/src/core/snapshot/gather.ts`, version `1.0`) are what the agent gets back; S1
  decides what they mean for pages.
- **Agent-facing text.** `packages/contract/src/server-instructions.ts` and the tool descriptions
  in `packages/contract/src/tools.ts` are short and neutral until the plugin's skill is written.
- **The plugin tree.** `tools/release/assemble.ts` lists the files and folders the release ships;
  `skills/` is copied when it exists.
