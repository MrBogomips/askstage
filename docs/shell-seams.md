# Askstage: the shell's seams

What later streams build on in the shell (`packages/view/src/shell/`): the names its elements carry, the custom properties its layout reads, the attributes that say its state, and where chat, activity, themes and the brand screens plug in. It also lists which test holds each claim of the page contract. The look's own names are in `DESIGN.md`, section 6; where this file and that section disagree on a name the shell puts on an element, this file wins (DESIGN.md says so).

The shell is layout only: `shell.css` places the parts and sets no look beyond a readable default. The look (`packages/view/src/look/`) styles the parts by their classes.

## 1. How the shell is built and served

- `packages/view/build/shell-bundle.ts` bundles `src/shell/index.ts` for the browser, reads `src/shell/shell.css`, and returns the document (`src/shell/document.ts`) with both inline, and the SHA-256 of each. It refuses a script holding `</script` or a style holding `</style`.
- The session process's entry point imports it as a Bun macro, so the Node bundle holds plain strings (`docs/spine.md`, AD-17). The board host serves the document at `/b/<askId>?t=<token>` under `boardPagePolicy` (`packages/contract/src/hash.ts`): the hash of each inline script and style, and `frame-src http://<Host>/p/`, the request's own loopback origin (claim B5).
- **Adding the look's style sheets.** Bundle `packages/view/src/look/css/look.css` (it `@import`s the rest) with `bun build` in `shellAssets` and put its output in the same `<style>`, or in a second one: the hashes are computed from what is inlined, so the policy follows. The fonts under `look/fonts/` are files: serving them needs a route and a `font-src` source in the shell's policy, which is a change to `boardPagePolicy` and to `threat-model.md` in the same pull request.

## 2. The parts

Every part carries `data-shell="<name>"`, which the shell's script finds it by, and the look's class. A name here is stable: a stream that needs another part adds one, and a part is never renamed.

| `data-shell` | Element | Class | What it holds |
|---|---|---|---|
| `root` | `div`, the body's only child | | everything below |
| `header` | `header` | `as-header` | the header row |
| `wordmark` | `span` | `as-wordmark` | `<i>Ask</i><b>stage</b>` |
| `title` | `h1` | `as-session-title` | the ask's title, in a `bdi` |
| `progress` | `span`, `role=status` | `as-progress` | "n of m sent · k ready" |
| `connection` | `span`, `role=status` | `as-net` | empty while live; "Connection lost: trying again…" |
| `header-slot` | `span` | `as-grow` | empty: the seam for the agent's state and the activity line (section 5) |
| `help-host` | `span` | `as-menu-host` | `help` and `help-menu` |
| `help` | `button` | `as-btn` | "Help"; `aria-haspopup="menu"`, `aria-expanded` |
| `help-menu` | `div`, `role=menu` | `as-menu` | `help-item`s, `help-note` and `help-version` (both `as-menu-note`); `hidden` when shut |
| `help-item` | `button` or `a`, `role=menuitem` | `as-menu-item` | `data-help`: `bug`, `feedback`, `draft` (hidden while there is no draft), `docs`, `source`; the last two are links that open a new tab |
| `close` | `button` | `as-btn` | closes the session; disabled once closed |
| `work` | `div` | `as-work` | list, main area and chat; hidden when the board ends |
| `list` | `nav` | `as-rail` | the questions, by topic |
| `topic` | `section` | | one topic: `data-topic` holds its name, absent for questions with none |
| `topic-head` | `h2` | `as-topic` | the topic's name, or "Questions", and `topic-count` ("n / m sent") |
| `question` | `button` | `as-question` | one question: `question-number`, its title, `question-state`, and `question-summary` once sent |
| `main` | `main` | `as-main` | notice, page and answers bar |
| `notice` | `p`, `role=status` | `as-notice` | who closed the session, why, and how many unsent answers it discarded |
| `page` | `section` | `as-frame` | the shown question's page or plain form |
| `page-head` | `p` | `as-frame-head` | "Page by the agent · file · revision · questions · Sandboxed", or "Plain question · drawn by Askstage" |
| `page-trouble` | `div`, `role=alert` | `as-warn` | the page did not start, navigated or could not load, with `reload` |
| `reload` | `button` | `as-btn` | loads the page again at a new ticket |
| `page-body` | `div` | `as-frame-body` | the `frame` or the `plain` form |
| `frame` | `iframe` | | the page, `sandbox="allow-scripts"`, `referrerpolicy="no-referrer"` |
| `plain` | `div` | `as-plain` | the plain form: `plain-text` (`as-plain-text`), `plain-options` (`as-options`), `plain-free` (`as-free as-field`) |
| (option) | `button` in `plain-options` | `as-option` | `data-option`, `aria-pressed`; the label in `as-option-title`, `recommended` (`as-tag`), `option-description` (`as-option-note`) |
| `refused` | `p`, `role=status` | `as-warn` | how many messages from the page or another window the shell refused, and the reasons |
| `answers` | `section` | `as-answers` | the answers bar |
| `rows` | `ul` | `as-answer-list` | one `row` per ready answer of the shown questions |
| `row` | `li` | `as-answer` | `marks`, `row-title`, `row-summary`, `value` |
| `marks` | `span` | `as-answer-marks` | `origin` first, then any `mark` |
| `origin` | `span` | `as-mark` | the mark of origin, in words |
| `mark` | `span` | `as-mark` | "changed since you read the value", "just changed", or "holds characters that do not show" |
| `row-summary` | `span` | `as-answer-summary` | the page's summary, in a `bdi`; `data-empty` when it is empty |
| `value` | `details` | `as-value` | "Value the agent will receive", and `value-text` (`pre`), the value with hidden characters spelled out |
| `send-note` | `p`, `role=status` | `as-warn` | why a click did nothing: the hold, a stale answer, a refusal |
| `actions` | `div` | `as-actions` | `postpone`, `decline-reason` (`as-field`), `decline`, `send` (`data-variant="primary"`), all `as-btn`; the last thing in `main` |
| `chat` | `aside` | `as-chat` | empty: the seam for the chat (section 5) |
| `ended` | `div`, `role=alert` | `as-notice` | why the board ended; shown alone |
| `feedback` | `dialog` | `as-dialog` | "Issue drafted by your agent" (`as-dialog-body`, `as-dialog-title`, `as-dialog-actions`): `feedback-newer` with `feedback-use-newer`, `feedback-title` (`as-field`), `feedback-body` (`textarea`, `as-field as-draft`), `shot`, `feedback-note` (`as-warn`), `feedback-saved`, `feedback-close`, `feedback-continue` (`data-variant="primary"`) |
| `shot` | `div` | `as-shot` | the picture: `shot-preview` (`canvas`, `as-shot-preview`), `shot-warning`, `capture`, `shot-zoom` and `shot-remove` (`as-btn`); `shot-zoom` ("Full size" or "Smaller", with `aria-pressed`) sets `data-zoom` on `shot-preview`, which the shell's own style shows at the picture's own size in a `shot` box that scrolls; the look's thumbnail must not override that state; `capture` is hidden where the browser cannot capture, outside a secure context or loopback, and when the root has `data-network="lan"`; it reads "Capture again" while a picture is kept |

**Layout rule (threat model, T-4).** `actions` is the last part of `main`, `main` does not scroll, and `page` fills what is left, so `actions` sits at the foot of `main` at every window height. Everything above it can shrink: what grows (the notices, `rows`, an open `value`) takes room from `page`, down to the smaller of 120 px and 20% of the viewport, then scrolls within its own box (`notice` and `refused` up to 6em, `rows` up to 30% of the viewport). A page's message therefore never moves Decline, Postpone or Send under the pointer, nor out of reach. A look keeps this rule: it must not make `main` scroll or give `page` a larger minimum height. (The look's `board.css` does both today, with `.as-main { overflow: auto }` and `.as-frame { min-height: 220px }`; the stream that loads it in the shell fixes that first.)

The body carries `as-shell`. Text from the agent or a page is always in a `bdi` or under `dir="auto"` (threat model, T-10).

## 3. State attributes

The look reads state from attributes and never from text.

| Where | Attribute | Values |
|---|---|---|
| `html` | `data-mode` | `dark`, `light`; absent: as the system prefers. Set by the look; the shell reads it for `state.theme` |
| `html` | `data-closed` | present once the ask has closed |
| `root` | `data-state` | the ask's state: `waiting`, `partly-answered`, `answered`, `closed` |
| `root` | `data-closed-by` | `user`, `agent`, `askstage`, once closed |
| `root` | `data-connection` | `live`, `lost` |
| `root` | `data-ended` | `moved` (open in another tab), `discarded` (the session is over), `token` (the link is not this session's) |
| `question` | `data-question`, `data-state`, `aria-current` | the question's ID; the shell's list state (`open`, `ready`, `sent`, `postponed`, `declined`, `not-answered`); `true` for the shown question |
| `question-state` | `data-state` | the look's names: `ready`, `sent`, `postponed`, `declined`, `unanswered` |
| `row` | `data-question`, `data-origin` | the question's ID; `plain`, `page`, `outdated` |
| `origin` | `data-mark` | the look's names: `shell` (typed in the shell), `page`, `earlier` (an earlier revision of the page) |
| `mark` | `data-mark` | `changed`, `fresh`, `hidden-text` |
| `send` | `disabled`, `aria-disabled` | disabled with no answer or once closed; `aria-disabled="true"` during the hold, when a click is answered by `send-note` |
| `page-body` | `data-plain` | internal: which form is drawn. Not a seam |

## 4. Custom properties

`shell.css` declares them on `:root` with a dark default; the look sets the same names (`DESIGN.md`, section 3).

- Colours: `--ground`, `--surface`, `--line`, `--edge`, `--text`, `--body`, `--muted`, `--warn`, `--ink-1`, `--on-ink`. The shell sends these to the page in `state.theme.tokens`, read from the root's computed style, so whatever theme the look applies reaches the page.
- Type: `--font-sans`, `--font-mono`.
- Space: `--space-1`, `--space-2`, `--space-3`.
- Layout: `--list-width` (the list's width), `--chat-width` (the chat's width), `--main-min-width`. The look's resizable areas use `--as-rail-width` and `--as-chat-width` on the body; a stream that adds the splitter maps one onto the other.

## 5. Seams for later streams

- **Chat (S5).** The `chat` part is empty. The board protocol already carries a `chat` request and the thread in `state`; the session process delivers it to `collect` (claim E1). The chat column fills `chat` with the look's `as-chat-head`, `as-thread`, `as-msg[data-from]` and `as-composer`, and adds the chat half of claim D11 (a refused message stays in the box with a notice).
- **"Send n answers" (Issue #24).** The header's send of every page's ready answers, with its list and the hold's exclusions (`EXPERIENCE.md`, Answering; `threat-model.md`, T-4), is not built. It goes in the header beside `close`, as an `as-btn[data-variant="primary"]`; "Send these answers" (`send`) stays the bar's.
- **Activity and the agent's state.** `state` carries the activity line and the agent's state; S4 draws neither. They go in `header-slot`, as the look's `as-status[data-agent]` with `as-status-dot` and `as-status-text`.
- **Themes and preferences.** The look sets `data-theme` and `data-mode` on `html` and the colour properties of section 4; the shell sends the result to the page with its next `state`. The shell posts `state` again when the system's colour scheme changes or when `data-mode`, `data-theme` or the inline style of `html` changes, so a look that applies a theme there needs no call into the shell. Preferences (AD-11) live in the browser and are not S4's.
- **Brand screens.** The look builds them (`showActivation`, `showClosing`). The closing screen's host can be `ended` or a new part beside it; `behind` is `header` and `work`, which the screen makes inert. `root[data-ended]` and `root[data-closed-by]` say which screen applies.
- **Feedback (S8).** The Help menu and the feedback dialog are `packages/view/src/shell/feedback/`; `state.feedback` carries the agent's draft with its revision (board protocol 1.1). The picture goes to `POST /m/<askId>` with the token in the `X-Askstage-Token` header, only when the user continues to GitHub. The Help code listens on `root` for `CustomEvent("askstage:help", { detail: { action: "bug" | "feedback" } })`, which the closing screen sends, and does what the menu item does; it reads `data-network="lan"` on `root` to hide Capture.
- **LAN (S5).** The shell builds its socket address from `location`, so a LAN origin needs no change in the shell; the host's checks and claim C2 are S5's.

## 6. Claims and their tests

The spike's claims (`spike/CLAIMS.md` in git history, commit `347a58b`) are held by these tests. Each browser test's name starts with its claim ID, as do most unit tests' names; the unit tests listed for E1, E2 and E5 cover their claims without naming them. Unit tests run in `bun run check`; browser tests run in Chromium with `bun run test:browser`, in CI after the checks.

Browser tests are in `packages/view/test/browser/`; the session process they drive is the real one (`packages/server/src/main.ts`, started as a child over MCP stdio), and the shell is the one it serves.

| Claim | Browser test (Chromium) | Unit and integration tests |
|---|---|---|
| A1, A2, A3, A5, A6, A7, A8 | `delivery.browser.ts` | A7: `server/test/board-host/gate.test.ts` (`Origin: null` refused) |
| A4 | `delivery.browser.ts` (a ticket opens once, used and unknown alike, an outdated revision, minted only after the token) | `server/test/board-host/page-tickets.test.ts`, `page-route.test.ts` (expiry); `server/test/e2e/bundle.test.ts` |
| B1 to B5, B7, B8 | `outbound.browser.ts` | B5: `server/test/board-host/routes.test.ts` (`frame-src` of the request's origin) |
| B6, B9 | `outbound.browser.ts`, asserted as the leaks R-1 records: a failure means the browser closed the road | |
| C1 | `delivery.browser.ts` | |
| C2, C3 (LAN) | | S5 (#22). C3's loopback half: `server/test/board-host/page-route.test.ts`, `routes.test.ts` |
| D1 | `authority.browser.ts` | `contract/test/page/bridge.test.ts`, `view/test/model.test.ts`, `server/test/core/d10-drafts.test.ts` |
| D2 | `authority.browser.ts` | `contract/test/page/json-value.test.ts`, `contract/test/board-protocol.test.ts`, `contract/test/update-request.test.ts`, `server/test/core/board.test.ts`, `server/test/board-host/first-message.test.ts`, `protocol-fake-core.test.ts`, `view/test/values.test.ts`, `view/test/refusals.test.ts` |
| D3 | `authority.browser.ts` | |
| D4 | `authority.browser.ts` | `server/test/board-host/protocol.test.ts` (no request before the token), `contract/test/requests.test.ts` (no delivery mode) |
| D5 | | `server/test/page-file/read.test.ts`, `races.test.ts`, `server/test/core/d5-revisions.test.ts`, `server/test/e2e/bundle.test.ts` |
| D6 | `authority-pages.browser.ts` (the agent closes; the user closes) | `server/test/core/d6-closing.test.ts`, `view/test/model.test.ts` |
| D7 | `authority-pages.browser.ts` | `server/test/core/d7-rewrite.test.ts` |
| D8 | `authority-bar.browser.ts` | `server/test/core/d8-send.test.ts`, `view/test/answers.test.ts` |
| D9 | `authority-bar.browser.ts` | `view/test/trickle.test.ts` |
| D10 | `authority-pages.browser.ts` | `server/test/core/d10-drafts.test.ts` |
| D11, the plain form | `authority.browser.ts` | `view/test/values.test.ts`, `trickle.test.ts` |
| D11, the chat | | S5 (#22) |
| E1, E2 | | `server/test/mcp-tools/collect-lifecycle.test.ts`, `server/test/core/update.test.ts`, `server/test/board-host/state-message.test.ts` |
| E3 | `authority.browser.ts` | `server/test/core/e3-agent-close.test.ts`, `server/test/mcp-tools/collect-lifecycle.test.ts`, `contract/test/update-request.test.ts` |
| E4 | | `server/test/core/fetch.test.ts` |
| E5 | | `server/test/core/snapshot-gathering.test.ts`, `server/test/mcp-tools/snapshot-core.test.ts` |
| E6 | | `contract/test/constants.test.ts` |
| E7 | | `server/test/core/e7-finals.test.ts`, `server/test/core/read.test.ts`, `contract/test/update-request.test.ts` |
| E8 | | `server/test/core/e8-plain.test.ts`, `view/test/values.test.ts` |

The shell's own duties, which the spike did not show, are browser tests too: the page that never says `ready` and the reload after a navigation (`authority-pages.browser.ts`); Postpone and Decline over a page's open questions (`authority-pages.browser.ts`); the T-4 layout rule at 1280x800 and 900x420, and T-5's one redraw of the refusal notice per burst (`authority-bar.browser.ts`). `examples.browser.ts` runs every page under `examples/` in a real frame through `page-harness.ts`.

Paths in the third column are under `packages/`.
