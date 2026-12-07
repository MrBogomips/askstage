# AskStage: the shell's seams

What later streams build on in the shell (`packages/view/src/shell/`): the names its elements carry, the custom properties its layout reads, the attributes that say its state, and where chat, activity, themes and the brand screens plug in. It also lists which test holds each claim of the page contract. The look's own names are in `DESIGN.md`, section 6; where this file and that section disagree on a name the shell puts on an element, this file wins (DESIGN.md says so).

The shell is layout only: `shell.css` places the parts and sets no look beyond a readable default. The look (`packages/view/src/look/`) styles the parts by their classes.

## 1. How the shell is built and served

- `packages/view/build/shell-bundle.ts` bundles `src/shell/index.ts` for the browser, reads `src/shell/shell.css`, and returns the document (`src/shell/document.ts`) with both inline, and the SHA-256 of each. It refuses a script holding `</script` or a style holding `</style`.
- The session process's entry point imports it as a Bun macro, so the Node bundle holds plain strings (`docs/spine.md`, AD-17). The board host serves the document at `/b/<askId>?t=<token>` under `boardPagePolicy` (`packages/contract/src/hash.ts`): the hash of each inline script and style, and `frame-src http://<Host>/p/`, the request's own origin, a loopback name or, with LAN access on, the configured LAN address or name (claims B5, C2).
- **The look's style sheets.** `packages/view/build/look-css.ts` makes one text of `packages/view/src/look/css/look.css` and the sheets it imports, with the two fonts under `look/fonts/` inline as `data:` addresses. `shellAssets` puts it in a second `<style>`, after the shell's layout, and adds its hash. The policy admits fonts from `data:` only (`font-src data:`): no font is fetched and no route serves one.

## 2. The parts

Every part carries `data-shell="<name>"`, which the shell's script finds it by, and the look's class. A name here is stable: a stream that needs another part adds one, and a part is never renamed.

| `data-shell` | Element | Class | What it holds |
|---|---|---|---|
| `root` | `div`, the body's only child | | everything below |
| `header` | `header` | `as-header` | the header row |
| `header-info` | `div` | `as-head-info` | first in the header: `wordmark`, `title`, `header-facts`; under 1440 px wide it takes no box of its own (`display: contents`), so the header's two rows are laid out from its children |
| `wordmark` | `span` | `as-wordmark` | `<i>Ask</i><b>Stage</b>` |
| `title` | `h1` | `as-session-title` | the ask's title, in a `bdi` |
| `header-facts` | `div` | `as-head-facts` | `progress` and `header-slot`; the header's second row under 1440 px wide; hidden once the board has ended |
| `progress` | `span`, `role=status` | `as-progress` | `progress-count` (`as-progress-count`: a check icon once every question is sent or declined, and "n of m sent"), `progress-meter` (`as-meter`: one `i[data-state]` a question, `title` "Question n · <state>", `data-dense` past 16 questions, its width through the custom property `--segments`) and `progress-rest` (`as-progress-rest`: an `as-count[data-state]` for each other state present, with its icon, a `b` and the word, `as-count-word`); the three are `aria-hidden` and the part's `aria-label` says the whole sentence ("2 of 6 sent, 1 ready, 1 open, 1 postponed"); hidden with no questions and once the board has ended |
| `connection` | `span`, `role=status` | `as-net` | empty while live; "Connection lost: trying again…" |
| `header-slot` | `span` | | in `header-facts`; holds `status` in a window under 700 px wide, and is empty and not shown otherwise |
| `chat-status` | `p` | `as-chat-status` | after `chat-head`; holds `status` from 700 px wide; hidden once the board has ended |
| `status` | `span`, `role=status` | `as-status` | the agent's state and the activity line, one element that `chat.ts` moves between `chat-status` and `header-slot` when the window crosses 700 px (`statusStandsIn`, `narrow-model.ts`): `status-dot` (`as-status-dot`) and `status-text` (`as-status-text`) holding `status-state` (`as-status-state`: "Agent working", "Agent waiting for you", "Agent closed the session", or "Session closed" when the user or AskStage closed) and, while the agent works on something, `status-activity` (`as-status-activity`: ": " and the activity in a `bdi`); `data-agent` is `working`, `idle` or `closed` (S5) |
| `network` | `span`, `role=status` | `as-net` | shown only when the board is reached over the network: "On the network · unencrypted" (S5; threat model, T-8) |
| `send-all` | `button` | `as-btn[data-variant="primary"]` | `as-btn-row` (the send icon) and `as-btn-label`: "Send n answers": every ready answer of the board, listed first (Issue #24); "Send answers" and `disabled` with none, and hidden once closed; its fixed-width sizer counts the icon |
| `view-host` | `span` | `as-menu-host as-view-host` | `view` and `view-menu`; not shown under 480 px wide |
| `view` | `button` | `as-btn as-quiet` | the sliders icon and "View" (`as-btn-label`); `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; `aria-label` "View: <theme> theme, <mode> mode" |
| `view-menu` | `div`, `role=menu` | `as-menu as-view-menu` | `theme`, `mode`, `list-form`, `list-note`, a rule and `animation`; `hidden` when shut; a choice applies at once through the preferences request and the menu stays open |
| `theme` | `div`, `role=group` | `as-swatches` | one `theme-item` a theme: `button`, `role=menuitemradio`, `as-menu-item`, `data-theme` its name, `aria-checked`, `as-swatch` (its colour through `--swatch`, the theme's `ink-1` in the mode shown, from the look's validated values) and the name in a `bdi`: the five presets, then those a token file adds |
| `mode` | `div`, `role=group` | `as-seg` | `mode-item`s: `role=menuitemradio`, `data-mode` `light`, `dark` or `system`, `aria-checked` on the kept preference |
| `list-form` | `div`, `role=group` | `as-seg` | `list-form-item`s: `role=menuitemradio`, `data-list` `rail` ("Side"), `strip` ("Top"), `auto` ("Auto"), `aria-checked` on the kept preference |
| `list-note` | `p` | `as-menu-text` | "Auto: on top for a short list, at the side for a long one.", and while the preference is `auto` " Now on top." or " Now at the side." |
| `animation` | `button`, `role=menuitemcheckbox` | `as-menu-item as-check-item` | a box (`as-box`) and "Animation"; `aria-checked` while the preference is `on` |
| `help-host` | `span` | `as-menu-host` | `help` and `help-menu` |
| `help` | `button` | `as-btn as-quiet` | the help icon and "Help" (`as-btn-label`); `aria-haspopup="menu"`, `aria-expanded` |
| `help-menu` | `div`, `role=menu` | `as-menu as-help-menu` | three groups, each a label (`as-menu-label`) and its items: Learn (`help-item` `docs`, `legend`), Feedback (`help-how`, then `help-item` `draft`, `bug`, `feedback`, then `help-note`) and About (`help-item` `source`, then `help-version`); `hidden` when shut. Opens, moves and closes by the board's one menu behaviour |
| `help-item` | `button` or `a`, `role=menuitem` | `as-menu-item` | an icon of the set (`help-item`'s first child), then the words; `data-help`: `docs` ("How AskStage works", the product's name in `as-name`), `legend` ("What the marks mean"; closes the menu and opens `legend`), `draft` ("Open your drafted Issue": hidden while there is no draft, and in the same place, before `bug`, when there is), `bug` ("Report a bug"), `feedback` ("Give feedback"), `source` ("Source on GitHub"); `docs` and `source` are links that open a new tab, with the out arrow (`as-icon[data-size="s"]`) and a visually hidden " (opens a new tab)" |
| `help-how` | `p` | `as-menu-text` | what the Feedback items do: while the agent can answer, "Your agent asks you a few questions in the chat and drafts the Issue. You read it and post it yourself."; once the session is closed or the board has ended, when `bug` and `feedback` open GitHub's form: "Each opens GitHub's form in a new tab." Said again at each drawing of the board and when it ends |
| `help-note` | `p`, `role=status` | `as-menu-text as-menu-done` | the confirmation of a click on `bug` or `feedback`, with the check icon: "Sent to your agent. It will ask you a few questions in the chat."; without the icon, "Not sent to the agent (<why>)." for a message the session refused; hidden until a click and again when the menu closes |
| `help-version` | `p` | `as-menu-about` | the wordmark (`as-wordmark`: `<i>Ask</i><b>Stage</b>`) and the version number the build read from the package manifest; the product's name is never in capitals |
| `legend` | `dialog`, made when needed | `as-dialog as-legend` | "What the marks mean" (`aria-labelledby` its title, `as-dialog-title`): a table (`as-legend-table`) with the heads Meter, List and State and a row for each state in EXPERIENCE.md's order, each a segment (`as-meter as-legend-mark` holding one `i[data-state]`; a dash in `as-legend-none` for Change asked), the list's icon (`as-state as-legend-icon[data-state]`) and the name and meaning (`as-legend-word`, `as-legend-meaning`); the foot line (`as-legend-foot`) and `legend-close` ("Close", `as-btn`). Opened by `help-item[data-help="legend"]` with `showModal`, scrolled to its top and the focus on its title, never on Close; Escape or Close shuts it and the focus returns to `help`. It is made once and its rows are drawn at each opening, so the third row is "Open" while the session is open and "Not answered" once it is closed. It works on a closed and on an ended board, and shuts when the closing screen comes over the board. `legend.ts` exports `legendRows(closed)`, the rows as elements, for another part that shows the same legend |
| `chat-toggle` | `button` | `as-btn as-chat-toggle` | "Chat": shown under 700 px wide only; `aria-pressed` while the chat shows in place of `main`; `data-unread` while the thread holds a message that came with the chat out of view, with `aria-label` "Chat, new message"; `hidden` once the board has ended |
| `head-rule` | `span`, `aria-hidden` | `as-head-rule` | the rule before `close`; hidden once closed |
| `close` | `button` | `as-btn as-quiet as-close` | the x icon, `as-close-long` "Close session" and `as-close-short` "Close"; `aria-label` "Close session"; closes the session; hidden once closed |
| `look-note` | `details` | `as-look-note` | what the token files got wrong: `look-note-summary` ("Token files: n problems") and `look-note-list`; hidden with none |
| `strip` | `nav` | `as-strip` | the questions as a strip of steps, when the list shows as a strip; each step is a `question` part with the class `as-step` |
| `work` | `div` | `as-work` | list, main area and chat; hidden when the board ends |
| `list` | `nav` | `as-rail` | the questions, by topic; empty while the list shows as a strip |
| `list-splitter`, `chat-splitter` | `div`, `role=separator`, focusable | `as-splitter` | between the list and the main area, and between the main area and the chat: moved by the pointer or by Left and Right, 16 px a press; `data-for` is `rail` or `chat`, `aria-valuenow` the width |
| `topic` | `section` | | one topic: `data-topic` holds its name, absent for questions with none |
| `topic-head` | `h2` | `as-topic` | the topic's name, or "Questions", and `topic-count` ("n / m sent") |
| `question` | `button` | `as-question` in the rail, `as-step` in the strip | one question. Rail: `question-number` (`as-q-no`, a column of its own) and `as-q-body`, which holds the title (`as-q-title`, a `bdi`) and, under it, one line of state: `question-state` (`as-state as-q-state`, `data-state`: the state's icon and `as-q-words`, "Ready to send", "Sent · " and `question-summary` (`as-q-sum`, the summary in a `bdi`), "Postponed", "Declined", "Not answered"), cut with an ellipsis; an open question has no `question-state`. `question-change` (`as-state as-q-state`, `data-state="change"`: the pencil and "Change asked · rewriting") stands in place of the state from the user's change request until the question's page revision or wording changes or the board closes; the shell keeps it in memory, a reload forgets it (S5). Strip: `question-title` (`as-step-title`: `as-q-no` and the title in a `bdi`), then the same state line without the summary, or `question-change` in its place; in a small window a step too narrow for its title and the state's words keeps the title and the icon, and the words stay for a screen reader. The button's name is its text: the number, the title and the state in words. No text of the agent or a page is in a `title` or `aria-label` |
| `main` | `main` | `as-main` | `notice-box`, page and answers bar |
| `notice-box` | `div` | `as-notice as-notice-box` | after a closing, the one box of the notice and the countdown: `notice` and `closing-bar`, in a grid of two rows (the notice, then the countdown's) whose least height is a line of the notice and the countdown's row, wrapped or not; hidden while the session is open |
| `notice` | `p`, `role=status` | `as-notice-text` | in `notice-box`. After the agent closed: `strong` ("The agent closed this session."), the reason in a `q` (`as-notice-reason`) holding a `bdi` set with `textContent`, then `as-notice-long` ("<n> answers were received. <m> answers were not sent and are discarded: the agent will not see them. The page is read-only.", each clause in the singular for one, the discarded one only when m > 0) and `as-notice-short` ("<n> answers received · <m> unsent answers discarded."); the counts are the board's (the questions answered; the drafts discarded), never read from text, and the look shows one of the two (`display: none` on the other, so a screen reader hears one): the long one, and a reason that keeps at most three lines (`-webkit-line-clamp`, cut with an ellipsis; it is whole in the chat, as "Agent · closed the session"), from 700 px wide and 520 px high; the short one, and a reason on one line cut with an ellipsis, under either. After the user or AskStage closed it keeps its own words ("You closed this session. 2 unsent answers were discarded. The page is read-only.") and `notice-box` has no countdown. `closed-notice.ts` builds it (`drawClosedNotice`) |
| `closing-bar` | `div` | `as-closing-bar` | in `notice-box`, under a rule (a border above), after the agent closed: `closing-countdown` (`as-countdown`, "Closing in n s", in the board's sans at small size; under 480 px wide it has a row of its own), `closing-keep` ("Keep it on screen") and `closing-now` ("Close now"), both `as-btn`. As tall as it is, whatever it wraps to, and never given up when the notice gives way |
| `page` | `section` | `as-frame` | the shown question's page or plain form |
| `page-bar` | `div` | `as-page-bar` | the page's head row, one row at every size: `page-head` and `ask-change`; a size container (`bar`) for the button's words |
| `page-head` | `p` | `as-frame-head` | for a page: `as-fh-label` ("Page by the agent" in `as-fh-long`, "Agent page" in `as-fh-short`), `as-frame-sandbox` ("Sandboxed"), `as-fh-file` (the file's path in its own case, in a `bdi dir="ltr"` inside an element that runs right to left, so a long path is cut at its start), `as-fh-questions` ("Question 4" or "Questions 4, 5" in `as-fh-qlong`; "Q 4" or "Q 4, 5" in `as-fh-qshort`) and `as-fh-revision` ("revision 2"); for a plain question, `as-fh-label` "Plain question" and `as-fh-meta` "drawn by the shell". Once the session is closed it also holds `as-frame-readonly` ("Read-only", in `warn`) after `as-frame-sandbox` (after the label for a plain question), at every drawing of the board; `page-head.ts` exports `markReadOnly`. It is none of the parts that give way: with it the ladder's rungs are 76 px higher (the revision under 596 px, the file under 516, the long words under 416, the question's under 366), by the row's own width. Of each pair the look shows one (`display: none` on the other, so a screen reader hears one); it is a size container, and its parts give way by its own width: the revision under 520 px, the file under 440 px, the long words under 340 px (the question's under 290 px) |
| `page-trouble` | `div`, `role=alert` | `as-warn` | the page did not start, navigated or could not load, with `reload` |
| `reload` | `button` | `as-btn` | loads the page again at a new ticket |
| `page-body` | `div` | `as-frame-body` | the `frame` or the `plain` form |
| `frame` | `iframe` | | the page, `sandbox="allow-scripts"`, `referrerpolicy="no-referrer"` |
| `plain` | `div` | `as-plain` | the plain form: `plain-text` (`as-plain-text`), `plain-options` (`as-options`), `plain-free-label` (`label`, `as-free-label`, "Or write your own answer", `for` the id of `plain-free`) and `plain-free` (`as-free as-field`), `plain-note` (`as-warn`, `role=status`: shown while the free answer is too long to save) |
| (option) | `button` in `plain-options` | `as-option` | `data-option`, `aria-pressed`; the label in `as-option-title`, `recommended` (`as-tag`, "Recommended"), `option-description` (`as-option-note`) |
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
| `actions` | `div` | `as-actions` | `decline`, `decline-reason` (`as-field`), `postpone`, `send` (`data-variant="primary"`), all `as-btn`, in that order (the grid's two rows read as the Tab order does); the last thing in `main` |
| `chat` | `aside` | `as-chat` | the chat column (S5) |
| `chat-head` | `h2` | `as-chat-head` | "Chat with the agent" |
| `thread` | `ol` | `as-thread` | one `msg` per message, newest last; while it holds none and the session is open, one `thread-empty` (`li`, `as-thread-empty`: "Ask the agent about a question, or tell it what to change."), which goes with the first message and is not drawn once the session is closed |
| `msg` | `li` | `as-msg` | `msg-author` (`as-msg-author`: "You", "You · on question n", "You · change asked on question n", "Agent"), then the text in a `bdi` with no text node between the two, then on a message of the user `msg-unread` (`as-msg-unread`, no `as-label`: "Not read by the agent yet" in sentence case, small and muted, hidden once a `collect` returned it); `data-from`, `data-question`, `data-change`, `data-closing`. `chat-parts.ts` builds it (`messageNode`), the empty line (`threadEmptyNode`), the foot and the target row |
| `composer` | `form` | `as-composer` | in a column, a size container (`composer-hint` shows whole under it or not at all: hidden under 260 px of its own width): `composer-target` (`as-target-row`, a row above the box, shown only while the composer is bound to a question: `composer-target-text` (`as-target-mark`: the pencil and "Change to question n", or "On question n" for a binding that asks for no change, which nothing makes today) and `composer-clear` (`as-btn as-quiet as-target-cancel`, "Cancel", 12 px lower than the other controls)), `composer-text` (`textarea`, `as-field`; "Ask or tell the agent", and while bound for a change request "What should change on question n?"; Enter sends, Shift+Enter starts a new line, a key that ends a composition does neither), `composer-foot` (`div`, `as-composer-foot`) under it with `composer-hint` (`as-composer-hint`, two lines: "Enter to send", "Shift+Enter for a new line") and `composer-send` (`button` of type submit, `as-btn`, no `data-variant`, with an `edge` border: "Send" and the send icon), and `composer-note` (`p`, `as-warn`, `role=status`: why a message was not sent; the text stays in the box) |
| `ask-change` | `button` | `as-btn as-quiet` | the pencil, `as-ask-long` "Ask for a change" and `as-ask-short` "Change" (the short word under 700 px wide and in a `page-bar` under 540 px; neither in one under 330 px, where the pencil stands alone); `aria-label` "Ask for a change". On the shown question, in `page-bar`: binds the composer to it as a change request (FR-10) and moves the focus to `composer-text`; hidden once the board is closed |
| `ended` | `div`, `role=alert` | `as-notice as-ended-note` | why the board ended, then " You can close this tab."; shown alone, in from the window's edge. An ended board shows no status of the agent and announces none (`status`, `chat-status` and `progress` are hidden) |
| `list-dialog` | `dialog`, made when needed | `as-dialog` | the list before a Send that covers answers not on screen, and the question before closing: `list-rows` (rows as the bar draws them), `list-held` (the answers left out), and its buttons `list-cancel`, `list-send`, `list-close` |
| `feedback` | `dialog` | `as-dialog` | "Issue drafted by your agent" (`as-dialog-body`, `as-dialog-title`, `as-dialog-actions`): `feedback-newer` with `feedback-use-newer`, `feedback-title` (`as-field`), `feedback-body` (`textarea`, `as-field as-draft`), `shot`, `feedback-note` (`as-warn`), `feedback-saved`, `feedback-close`, `feedback-continue` (`data-variant="primary"`) |
| `shot` | `div` | `as-shot` | the picture: `shot-preview` (`canvas`, `as-shot-preview`), `shot-warning`, `capture`, `shot-zoom` and `shot-remove` (`as-btn`); `shot-zoom` ("Full size" or "Smaller", with `aria-pressed`) sets `data-zoom` on `shot-preview`, which the shell's own style shows at the picture's own size in a `shot` box that scrolls; the look's thumbnail must not override that state; `capture` is hidden where the browser cannot capture, outside a secure context or loopback, and when the root has `data-network="lan"`; it reads "Capture again" while a picture is kept |

**Layout rule (threat model, T-4).** `actions` is the last part of `main`, `main` does not scroll, and `page` fills what is left, so `actions` sits at the foot of `main` at every window height. Everything above it can shrink: what grows (the notices, `rows`, an open `value`) takes room from `page`, which prefers the smaller of 120 px and 20% of the viewport, then scrolls within its own box (`refused` up to 6em, `rows` up to 30% of the viewport; `notice-box` has no cap of its own and gives way as below). The parts give way in order: `look-note` and the strip, then `notice-box`, `refused` and `send-note` (`refused` and `send-note` each to its border, its padding above and one line; `notice-box`, whose rows are the notice and the countdown's, to its border, its padding, a line of `notice` and the whole of `closing-bar`: `notice` scrolls for the rest, and no button of the countdown is ever given up), then `rows` (to 24 px), and `page` last; `page` has no minimum height, so in a window too small for all of them it is `page` that loses room, and `main` lays its parts out from the foot, so what does not fit leaves at the top and `actions` stays where it is. A page's message therefore never moves Decline, Postpone or Send under the pointer, nor out of reach. A look keeps this rule: it must not make `main` scroll or give `page` a larger minimum height. The look does keep it (Issue #25), and adds two things of its own to the same end: the header does not wrap by what a part says, and every control of `actions` and "Send n answers" has a width that no label changes, so a count a page's message changes moves no control. The strip keeps to two rows of steps (one compact row in a window under 480 px wide or under 520 px high) and scrolls past them, each step's title on one line; the shell keeps the step of the shown question inside the strip's own box when a question is selected, when the list is drawn and when the window is resized, by scrolling that box (`strip-scroll.ts`) and nothing else, never `scrollIntoView`. A notice, and `send-note`, give way before `rows` does, down to one line; the closing notice's box gives up its text first, and its countdown row stays whole; in the long wording the reason keeps three lines at most, so that the counts and the countdown are in view at every size (`notice.browser.ts` runs a reason of the contract's 500 characters at 700x520 and 1280x800, and the controls stay where a short reason leaves them). In a window under 700 px wide or under 520 px high the spacing of the header, `main` and `answers` is fixed, whatever the tokens say. `page-head` is one row at every size, its parts giving way by its own width (its row, above), and `ask-change` is a quiet button of the controls' height. The header wraps by the window and the controls alone, and no count, word or state changes its number of rows. From 1440 px wide it is one row: `header-info` (the wordmark, the title and `header-facts`), `send-all`, `view-host`, `help-host` and `close`. Under 1440 px, and in any window under 900 px wide, `header-info` gives up its box (`display: contents`) and `header-facts` has a second row of its own, whole and in words, after the controls; a window 900 px wide or more and under 520 px high keeps one row instead, where the title, `progress-meter` and the words of `progress-rest` give way and `close` reads "Close". `title` starts from no width and shares what the controls leave, and `connection` and `network` (never cut: threat model, T-8) each have a row of their own after the controls while they show. Under 700 px wide `status` stands in `header-slot` (`chat-status` is behind the chat's button), the figures keep their icons and lose their words, `close` reads "Close", and the wordmark, `head-rule` and the controls' icons go; under 700 px wide or 520 px high the header's spacing is fixed. Under 600 px wide `title` goes; under 480 px wide `view-host`, `progress-meter`, the "open" figure and `status-activity` go. A closed board hides `send-all`, `close` and `head-rule`; an ended one (`root[data-ended]`) also `header-facts`, `chat-status`, `header-slot` and `chat-toggle`, and keeps the wordmark, the title, `view-host` and `help-host`. `actions` is a grid of two rows (`decline` with `decline-reason`, then `postpone` with `send`), the second column taking what is left: it does not wrap. Under 700 px wide `chat` is not a column: it shows in place of `main` while the root has `data-chat="open"`, which `chat-toggle` and `ask-change` set and `chat-toggle`, Escape, a window widened to 700 px, a `send-note` that shows or the board's end clears; the list (`list`, its splitter and the strip) is hidden with `main`; when `main` comes back the holds start again, as after the activation screen. While `closing-bar` shows, `notice-box` (the notice and `closing-bar`) shows above the open chat, and nothing else of `main` does. Under 480 px wide the list is the strip whatever is kept, and `view-host` is hidden (the list form and the theme stay as they were kept). Under 480 px wide or under 520 px high the controls are 36 px high. The tests run the rule as rail, as strip with the longest titles, and with every space token at its largest, at 1280x800, 1280x600, 900x420, 700x420, 480x420 and 360x420, on this machine and with the root marked as reached over the network; at each size `page` keeps a height the test names. A sweep runs 319 sizes from 320x420 to 1440x800, among them both sides of 1440 (1439 and 1440 at 800 and at 519 high) and 1000x519, in four token sets with the worst content above the controls: a board of 18 questions (the dense meter), all five figures of `progress-rest`, a three-digit count and the longest activity; from 360x420 up no control leaves the window, is covered or moves, and each notice keeps a line. The agent's close is run as well, with a reason of 400 characters and the countdown running, at 700x520, 760x530, 700x420, 360x420, 480x420, 699x700, 900x420, 1439x519 and 1280x600: `closing-keep` and `closing-now` are in the window and take a click, and `notice` keeps a line inside `notice-box`, above `closing-bar`. `header-sweep.browser.ts` runs the header alone over those sizes and asserts that no count changes its row count. Its one excused case is R-10 of the threat model.

The body carries `as-shell`, and `data-starting` until the shell has drawn the board once and knows the look: the board is not shown before, so no other theme flashes. With no board at all after a second and a half, `data-starting` goes anyway (a board that has come by then shows by its own start), so what the shell has to say (the connection is lost) shows. Text from the agent or a page is always in a `bdi` or under `dir="auto"` (threat model, T-10).

## 3. State attributes

The look reads state from attributes and never from text.

| Where | Attribute | Values |
|---|---|---|
| `html` | `data-mode` | `dark`, `light`; absent: as the system prefers. Set by the look; the shell reads it for `state.theme` |
| `html` | `data-closed` | present once the ask has closed |
| `html` | `data-theme`, `data-animation`, `data-list` | the theme's ID; `off` when nothing may move; `rail` or `strip`. Set by the look's wiring |
| `root` | `data-state` | the ask's state: `waiting`, `partly-answered`, `answered`, `closed` |
| `root` | `data-closed-by` | `user`, `agent`, `askstage`, once closed |
| `root` | `data-connection` | `live`, `lost` |
| `root` | `data-chat` | `open` while, in a window under 700 px wide, the chat shows in place of `main`; absent otherwise |
| `root` | `data-network` | `lan` while the board is reached over the network (its host is not loopback); absent otherwise (S5) |
| `status` | `data-agent` | `working`, `idle` (waiting for the user), `closed` (S5); the element stands in `chat-status` from 700 px wide and in `header-slot` under it |
| `progress-meter` | `data-dense` | present past 16 questions: the segments are thinner and have no gap |
| `progress-meter` > `i` | `data-state` | the look's names, as `question-state`'s: `ready`, `sent`, `postponed`, `declined`, `unanswered`, and `open` |
| `progress-rest` > `as-count` | `data-state` | the same names, for each state present besides sent |
| `view`, `help` | `aria-expanded` | `true` while the menu shows; one menu of the board shows at a time |
| `theme-item`, `mode-item`, `list-form-item`, `animation` | `aria-checked` | the kept preference: `true` on one item of a group, and on `animation` while it is `on` |
| `send-all` | `disabled` | with no answer ready: the pale fill of a disabled primary button, which in the header is an outline |
| `msg` | `data-from` | `user`, `agent`; `data-change` on a change request, `data-closing` on the agent's closing reason (S5) |
| `root` | `data-ended` | `moved` (open in another tab), `discarded` (the session is over), `token` (the link is not this session's); the header then hides `header-facts`, `chat-status` and `chat-toggle` |
| `question` | `data-question`, `data-state`, `aria-current` | the question's ID; the shell's list state (`open`, `ready`, `sent`, `postponed`, `declined`, `not-answered`); `true` for the shown question |
| `question` in the strip | `data-shown` | present on the steps of the questions the shown page answers |
| `question-state` | `data-state` | the look's names: `ready`, `sent`, `postponed`, `declined`, `unanswered` (`change` on `question-change`) |
| `row` | `data-question`, `data-origin` | the question's ID; `plain`, `page`, `outdated` |
| `origin` | `data-mark` | the look's names: `shell` (typed in the shell), `page`, `earlier` (an earlier revision of the page) |
| `mark` | `data-mark` | `changed`, `fresh`, `hidden-text` |
| `send` | `disabled`, `aria-disabled` | disabled with no answer or once closed; `aria-disabled="true"` during the hold, when a click is answered by `send-note` |
| `page-body` | `data-plain` | internal: which form is drawn. Not a seam |

## 4. Custom properties

`shell.css` declares them on `:root` with a dark default; the look sets the same names (`DESIGN.md`, section 3).

- Colours: `--ground`, `--surface`, `--line`, `--edge`, `--text`, `--body`, `--muted`, `--warn`, `--ink-1`, `--on-ink`.
- Type: `--font-sans`, `--font-mono`; the look adds `--font-brand`.
- Space: `--space-1`, `--space-2`, `--space-3`; the look adds `--space-4` to `--space-6` and the radii `--radius-control` and `--radius-panel`.
- The shell sends the colours, the fonts, the radii and the spaces to the page in `state.theme.tokens` (`shell/tokens.ts`), read from the root's computed style and each checked again, so whatever theme and token files the look applies reach the page; a value that fails is left out.
- Layout: `--list-width` (the list's width), `--chat-width` (the chat's width), `--main-min-width`. The splitters set `--as-rail-width` and `--list-width` together, and `--as-chat-width` and `--chat-width`, on the body.

## 5. Seams for later streams

- **Chat (S5).** The chat column fills `chat` (section 2): the board-level thread, the composer, change requests bound to a question, and the chat half of claim D11 (a refused message stays in the box with a notice). The feedback flow (S8) runs through the same thread and composer.
- **"Send n answers" (Issue #24) and the question before closing (Issue #3).** Built in `board-extras.ts` and `answer-list.ts`: the list is drawn once and does not change while it is open; an answer a page changed within the hold is left out and named (`changes.ts` keeps when each unsent answer of the board last changed); the Send names each answer by its draft number, and the session refuses a stale one, so nothing is sent. A value read in the list counts as read in the bar: both use the bar's record. "Send these answers" (`send`) stays the bar's.
- **Activity and the agent's state (S5).** `state` carries the activity line and, from minor 1.2, the agent's state (`state.agent`: `working` or `waiting`). The `status` part draws both, in `chat-status` from 700 px wide and in `header-slot` under it.
- **The look's wiring.** `shell.ts` makes one `BoardExtras` (`board-extras.ts`) and calls it when it draws the board, when the `look` message comes, when the user clicks Close and when the board ends; everything the look adds hangs from there, in files of its own (`appearance.ts`, `strip-view.ts`, `splitters.ts`, `brand.ts`, `answer-list.ts`). The token files reach the shell as the `look` message (`contract/src/push/look.json`), sent at each connect after `state`: checked values and what was ignored, never a file's text.
- **Themes and preferences.** The look sets `data-theme` and `data-mode` on `html` and the colour properties of section 4; the shell sends the result to the page with its next `state`. The shell posts `state` again when the system's colour scheme changes or when `data-mode`, `data-theme` or the inline style of `html` changes, so a look that applies a theme there needs no call into the shell. The preferences themselves (theme, mode, list form, widths, animation) are kept by the session process: section 7.
- **Brand screens.** `brand.ts` shows them over the body: the activation screen once, when the board is first drawn open, and the closing screen once the ask has closed (at once when the user closed; after the countdown of `closing-bar`, or "Close now", when the agent did). While the activation screen shows, and until it is gone, `root` is inert: a click on the lifting screen reaches no control under it. When the board first comes into view (at once without animation, else when the screen is gone) and each time the tab comes back into view (`visibilitychange`), the holds on what a page handed over meanwhile start again (`AnswerMarks.shown`, `BoardChanges.shown`); at the first showing, focus then goes to the current question. `behind` is `root`, which the closing screen makes inert. A board waits 300 ms for the token files' look before it shows with the defaults; a look that comes later and says animation off lifts the activation screen at once, as a key would (`BrandScreens.liftActivation`), so the holds start and focus lands as after any lift. A list of answers still open when the ask closes is closed, and nothing is sent. A board that ended (`root[data-ended]`) shows its notice and no screen. The closing screen opens with the lockup (`as-lockup`: the mark at 64 px and the wordmark, `as-lockup-name`, side by side) above "That's a wrap."; it adds no step to the look's timings, so its entrance stays 1.8 s; each label of the three figures is in the singular when the figure is 1 ("answer sent", "page built for you", "minute, start to finish"), chosen from the figure's final value and not from the count on its way up. When the closing screen shows, an open legend is shut first. The closing screen's "Give feedback" and "Report a bug" raise the event `askstage:help` on `root`, with `detail.action` `feedback` or `bug`: the Help menu's stream listens. Its minutes count from `state.startedAt` when the state has one, else from when the tab opened the board.
- **Feedback (S8).** The Help menu (its three groups, what its items do, the confirmation) and the feedback dialog are `packages/view/src/shell/feedback/`; the legend it opens is `packages/view/src/shell/legend.ts`, made by `Feedback` and opened by the Help menu's `legend` item; `Feedback.refresh()` says what the Feedback group's items do now, at each drawing and when the board ends (an ended board has no agent to answer, so both items open GitHub's form); `state.feedback` carries the agent's draft with its revision (board protocol 1.1). The picture goes to `POST /m/<askId>` with the token in the `X-AskStage-Token` header, only when the user continues to GitHub. The Help code listens on `root` for `CustomEvent("askstage:help", { detail: { action: "bug" | "feedback" } })`, which the closing screen sends, and does what the menu item does; it reads `data-network="lan"` on `root` to hide Capture.
- **LAN (S5).** The shell builds its socket address from `location`, so a LAN origin needs no change to the connection. `network.ts` marks the root `data-network="lan"` and shows `network` when `location.hostname` is not `127.0.0.1`, `localhost` or `[::1]`. The shell uses no API of a secure context (`crypto.subtle`, `crypto.randomUUID`, the clipboard, screen capture, service workers, notifications): a later part that needs one must work without it or be left out over LAN (Capture is). The host's checks are in `server/src/board-host/gate.ts`; the board link the agent receives names the LAN host, the launch link stays on `127.0.0.1`.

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
| C2 | `lan.browser.ts` (the shell and a page in the ticket frame over a LAN name: not a secure context, the APIs missing, `getRandomValues`, the bridge and the live connection working; the network notice). Chromium keeps the `Notification` interface on an insecure origin but denies the permission (`default` on loopback): the test holds that | `view/test/network.test.ts` (the notice), `contract/test/lan.test.ts` |
| C3, the LAN half | `lan.browser.ts` (a configured name opens the board, an unconfigured name that resolves to it gets 403, and so does the name with LAN access off; a socket or state change needs the Origin of its Host) | `server/test/board-host/gate.test.ts`, `lan.test.ts` (the address and name added, nothing else; the listener on both addresses; the links), `server/test/core/config-lan.test.ts` (the user file only), `server/test/session-process-lan.test.ts`. The browser tests run on one loopback listener with a name Chromium maps to it; the second listener, on a real address, is held by `lan.test.ts` only, which skips when the machine has no second address it can bind. C3's loopback half: `server/test/board-host/page-route.test.ts`, `routes.test.ts` |
| D1 | `authority.browser.ts` | `contract/test/page/bridge.test.ts`, `view/test/model.test.ts`, `server/test/core/d10-drafts.test.ts` |
| D2 | `authority.browser.ts` | `contract/test/page/json-value.test.ts`, `contract/test/board-protocol.test.ts`, `contract/test/update-request.test.ts`, `server/test/core/board.test.ts`, `server/test/board-host/first-message.test.ts`, `protocol-fake-core.test.ts`, `view/test/values.test.ts`, `view/test/refusals.test.ts` |
| D3 | `authority.browser.ts` | |
| D4 | `authority.browser.ts` | `server/test/board-host/protocol.test.ts` (no request before the token), `contract/test/requests.test.ts` (no delivery mode) |
| D5 | | `server/test/page-file/read.test.ts`, `races.test.ts`, `server/test/core/d5-revisions.test.ts`, `server/test/e2e/bundle.test.ts` |
| D6 | `authority-pages.browser.ts` (the agent closes; the user closes) | `server/test/core/d6-closing.test.ts`, `view/test/model.test.ts` |
| D7 | `authority-pages.browser.ts` | `server/test/core/d7-rewrite.test.ts` |
| D8 | `authority-bar.browser.ts` | `server/test/core/d8-send.test.ts`, `view/test/answers.test.ts` |
| D9 | `authority-bar.browser.ts`; the chat leg (a flooded shell still sends a chat message): `chat.browser.ts` | `view/test/trickle.test.ts` |
| D10 | `authority-pages.browser.ts`; `settle-wording.browser.ts` (a Postpone or Decline that races a rewording is refused and said) | `server/test/core/d10-drafts.test.ts`, `settle-wording.test.ts`, `contract/test/board-protocol.test.ts` |
| D11, the plain form | `authority.browser.ts` (also: the form shows what the session holds after a Postpone; a free answer over the value limit stays in the box, with a notice, and is never sent) | `view/test/values.test.ts`, `plain-reading.test.ts`, `trickle.test.ts` |
| D11, the chat | `chat.browser.ts` (a refused message stays in the box with a notice) | `view/test/chat-model.test.ts` |
| E1, E2 | | `server/test/mcp-tools/collect-lifecycle.test.ts`, `server/test/core/update.test.ts`, `server/test/board-host/state-message.test.ts` |
| E3 | `authority.browser.ts` | `server/test/core/e3-agent-close.test.ts`, `server/test/mcp-tools/collect-lifecycle.test.ts`, `contract/test/update-request.test.ts` |
| E4 | | `server/test/core/fetch.test.ts` |
| E5 | | `server/test/core/snapshot-gathering.test.ts`, `server/test/mcp-tools/snapshot-core.test.ts` |
| E6 | | `contract/test/constants.test.ts` |
| E7 | | `server/test/core/e7-finals.test.ts`, `server/test/core/read.test.ts`, `contract/test/update-request.test.ts` |
| E8 | | `server/test/core/e8-plain.test.ts`, `view/test/values.test.ts` |

The Help menu's contents and the legend are held by `help.browser.ts` (the groups, the words, the confirmation, the product's name in its own case, the legend at its top at 360x420, on a closed and an ended board) with the unit tests `help-menu.test.ts` and `legend.test.ts`; the closing screen's lockup, the singular labels and the entrance by `closing.browser.ts` and `look/screens.test.ts`.

The look on the real board is in `look.browser.ts`: the fonts under the policy, themes and modes reaching the page, the token files (chosen in the View menu), the list's two forms, the splitters, "Send n answers" with the hold's exclusion and a stale answer, the question before closing, the agent's countdown, and the brand screens with motion, under reduced motion and with animation off. The browser tests ask for reduced motion unless a test says otherwise, so the activation screen, which takes the first click, is not in their way.

The header is held by `header.browser.ts` (the controls and their order, the View menu's choices and keys, the progress and its states, the status in its two places, the closed and ended boards) and `header-sweep.browser.ts` (its row count and the controls' places at every size, with the worst progress); the menus' behaviour, the icons, the progress model and the View menu's model are unit tests (`menu.test.ts`, `icons.test.ts`, `progress.test.ts`, `progress-view.test.ts`, `view-menu-model.test.ts`, `view-menu.test.ts`).

The shell's own duties, which the spike did not show, are browser tests too: the page that never says `ready` and the reload after a navigation (`authority-pages.browser.ts`); Postpone and Decline over a page's open questions (`authority-pages.browser.ts`); the T-4 layout rule as rail, as strip and with the widest spacing at 1280x800, 1280x600 and 900x420, with the look loaded and Close and "Send n answers" among the controls that must not move, and T-5's one redraw of the refusal notice per burst (`authority-bar.browser.ts`). `examples.browser.ts` runs every page under `examples/` in a real frame through `page-harness.ts`.

Paths in the third column are under `packages/`.

## 7. Preferences (Issue #2; S5)

The session process keeps the user's board preferences in a per-user file, so they survive a new session on another port. The shell reads them from `state` and changes them with one request. The look applies them (`data-theme` and `data-mode` on `html`, the list form, the widths) and draws the controls that change them. This section is the seam between the two: its names and shapes are stable as section 2's are.

### 7.1 The values

| Key | Values | Default | Notes |
|---|---|---|---|
| `theme` | a theme's name: 1 to 40 characters of letters, digits, spaces and `-` | `Neutral` | The five presets, or a theme a token file adds. A name the look does not know shows `Neutral`; the stored name is kept, so the theme comes back when its token file does. |
| `mode` | `dark`, `light`, `system` | `system` | `system` follows `prefers-color-scheme`. |
| `list` | `rail`, `strip`, `auto` | `auto` | `auto` is the shell's choice (FR-7): the strip for one topic and up to six questions, else the rail. |
| `widths.rail` | an integer from 190 to 480 (px) | 280 | EXPERIENCE.md, Resizing. |
| `widths.chat` | an integer from 230 to 560 (px) | 330 | The main area keeps at least 280 px: the look narrows the areas it draws, not the stored values. |
| `animation` | `on`, `off` | `on` | Animation is off when this says `off` **or** a token file's `animation` token says `off`, or the system asks for reduced motion (DESIGN.md, section 5). |

These five keys are the whole set. A board request can set nothing else: no configuration key (`askingRule`, LAN access, a folder) is ever reachable from the board.

### 7.2 On the board protocol (minor 1.2)

- **`state.preferences`**: every `state` carries the complete values, defaults filled in:
  ```json
  { "theme": "Neutral", "mode": "system", "list": "auto", "widths": { "rail": 280, "chat": 330 }, "animation": "on" }
  ```
- **`state.agent`** and **`state.startedAt`** (also minor 1.2, both required): `agent` is the ask's agent status, `working` or `waiting`, `working` when the session has none. `startedAt` is when the ask was created (an RFC 3339 UTC time from ask-core's clock, which stamps the event log too; the log holds no entry for the creation itself, so ask-core keeps the time on the ask); it never changes, and the closing screen's length is measured from it.
- **The `preferences` request** carries the keys to change, any subset, and nothing else:
  ```json
  { "version": "1.2", "type": "preferences", "id": 7, "set": { "mode": "dark", "widths": { "chat": 360 } } }
  ```
  - It is answered with `done`, and the next `state` carries the new values.
  - A value out of its range or of the wrong type refuses the whole request (`refused`, reason `invalid`) and changes nothing.
  - To go back to a default, set the default value (`"system"`, `"auto"`, the default width).
- **Postpone and Decline name the wording** (also minor 1.2; Issue #27). The shell's `postpone` and `decline` carry `questions`, one entry for each open question of the page shown, each with the `wording` the shell drew it at (a `questionId` and an integer from 1), and a decline its `reason` once for all of them:
  ```json
  { "version": "1.2", "type": "decline", "id": 8, "questions": [{ "questionId": "guarantee", "wording": 2 }, { "questionId": "retries", "wording": 1 }], "reason": "Not needed" }
  ```
  - Exactly one of `questions` (1 to 100 entries) and `questionId` is given. The 1.0 form, one `questionId` alone, is unchanged and holds the question to no wording; a receiver of 1.0 refuses `questions`, and the shell always sends it.
  - The session process checks every question before it changes any. One that is unknown, final or named twice, or at another wording than the one named, refuses the whole request: reason `outdated-question` for a wording, nothing applies, and the shell says so and draws the board from the `board` and `state` that follow.
  - Each question applied logs its own `postponed` or `declined` event, in the order named, and the question's draft goes with it.
- **The cost of a request.** Each one is a write of a small file. A splitter therefore sends its width when the drag ends (pointer up, or 400 ms after the last arrow key), never on every move. The session process writes at most once every 250 ms and coalesces what arrives meanwhile, the last value of each key winning.

### 7.3 In the browser: `packages/view/src/shell/preferences.ts`

The module exports one store, `preferenceStore`, which the shell binds to its connection when it starts. The look imports it and never calls into the shell:

```ts
type Preferences = {
  readonly theme: string;
  readonly mode: "dark" | "light" | "system";
  readonly list: "rail" | "strip" | "auto";
  readonly widths: { readonly rail: number; readonly chat: number };
  readonly animation: "on" | "off";
};
type PreferencePatch = Partial<Omit<Preferences, "widths">> & { readonly widths?: Partial<Preferences["widths"]> };

preferenceStore.current: Preferences | undefined;               // undefined until the first state
preferenceStore.subscribe(listener: (now: Preferences) => void): () => void; // called at once if known, then on each change; with the defaults when a first change is refused before any state
preferenceStore.set(patch: PreferencePatch): Promise<"saved" | "refused">;  // applied to `current` at once, rolled back if refused
```

The module also exports `DEFAULT_PREFERENCES` and `PREFERENCE_LIMITS`, the defaults and ranges of section 7.1. The values are known from the first `state`, which comes right after connect. Until then the look shows the defaults, the mode following the system.

### 7.4 The file

- **Where.** `preferences.json` beside the configuration file: `$XDG_CONFIG_HOME/askstage/preferences.json` when `XDG_CONFIG_HOME` is absolute, else `$HOME/.config/askstage/preferences.json`. With neither, preferences live in the session process's memory for that session only.
- **Who writes it.** AskStage only. It is never the user's `config.json` and never the token file: AskStage does not rewrite a file the user edits by hand. A user may still edit or delete it while no board is open.
- **Format.**
  ```json
  { "version": "1.0", "theme": "Violet", "mode": "dark", "list": "rail", "widths": { "rail": 300, "chat": 360 }, "animation": "on" }
  ```
  - Every key but `version` is optional; an absent key takes its default.
  - A value that fails section 7.1 is ignored, key by key, and named once in the session process's diagnostics.
  - A key this version does not define is kept when the file is written again.
- **How it is written.** AskStage reads the file again, merges the change and writes a temporary file in the same folder, mode `0600`, then renames it over `preferences.json`. The folder is created with mode `0700` if it is missing. Two sessions that write one after the other each keep every key the other did not change; for one key, the last write wins. There is no lock: if two sessions read the file before either renames its own, the later rename drops the other's change.
- **How it is read.** Through one descriptor, opened without following a link and without waiting on a FIFO: a link reads as no file; a folder, a FIFO, a file another account owns or others can write, or one past 1 MiB is unreadable, named in the diagnostics, and replaced by the next write.
- **When it is read.** When a board connects. A change another session makes shows in this one's next `state` after its board reconnects, not live.

### 7.5 Tests

`contract/test/preferences.test.ts` (values, request, file, merging); `server/test/core/preferences.test.ts` (reading, coalescing, failed writes), `server/test/preferences-file.test.ts` (the adapter), `server/test/board-host/preferences.test.ts` (the request, the state's new fields); `view/test/preferences.test.ts` (the store); `view/test/browser/issue-2.browser.ts` (a preference set in the page comes back in the first `state` of a new session).
