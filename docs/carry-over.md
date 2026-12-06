# Carry-over from AskBoard

Status: in progress. This file starts as the cut list and becomes the record of what came over.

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

## Seams

To be filled when the code is in place.
