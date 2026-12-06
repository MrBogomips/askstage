# Contract spike

Throwaway code that proves the claims behind `docs/page-contract.md` and `docs/threat-model.md`. It is not product code, it is not built or checked by CI, and it is deleted once the shell's own tests cover the same claims.

| Path | What it is |
|---|---|
| `CLAIMS.md` | The claims, written before the contract |
| `RESULTS.md` | What the last full run observed; written by the runner |
| `src/` | A minimal session process: the policies, the page file reader, the session state, the five tools as functions, the HTTP server with its gate and tickets, and a sink that stands in for the internet |
| `shell/` | A minimal shell: the frame, the message bridge, the answers bar, the chat |
| `pages/delivery.html` | A real page: two questions, what-if controls, a CDN script and style |
| `pages/probe.html` | A hostile page: every way out a page could try, one probe at a time |
| `run.ts`, `run/` | The runner: drives Chromium and asserts each claim |
| `run/racer.ts` | A second process that swaps a page file, or a folder on its path, for a link while the reader runs (claim D5) |

## Running it

```sh
bun install
bun run.ts          # every claim; writes RESULTS.md
bun run.ts B D      # some groups; RESULTS.md is left alone
```

It needs the Chromium that Playwright 1.65.2 installs (`bunx playwright install chromium`) and `openssl` on the path. It exits non-zero when a claim fails. It ran on macOS only: the page-file reader has a Linux branch that was written and not run.

## How it observes

- Chromium is started with resolver rules that send every host on ports 80 and 443 to the sink on loopback, so a request "to the internet" is logged with its host, path and query, and no packet leaves the machine. The CDN hosts are the sink too.
- `askstage.lan` resolves to loopback: an origin that is not a secure context, standing in for a LAN address.
- Every probe that must be blocked runs twice: in the sandboxed page, where the sink must see nothing, and in a control document with no policy and no sandbox, where the sink must see it. A probe whose control does not get through proves nothing and fails.
- The five tools are functions over the session state, not MCP calls: group E shows that the shapes hold together.
