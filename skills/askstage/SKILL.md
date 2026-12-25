---
name: askstage
description: "Starts an AskStage session, with /askstage. The user decides or reviews on a local board beside a chat with you, not in a terminal dialog: several related questions, a choice better seen than read, a decision to discuss first."
argument-hint: "[deep] [what to decide or review]"
disable-model-invocation: true
---

# AskStage

AskStage shows your questions on a board beside a chat with you and returns the answers as JSON while you keep working. A question is an HTML page you write, or plain Markdown; the shell supplies the list, "Send", "Postpone", "Decline", the chat and the closing. Its tools are `ask`, `update`, `collect`, `fetch` and `snapshot`.

## When to use it

- Use AskStage when seeing helps: a chart, an order, a document to approve.
- A simple choice stays in the terminal (AskUserQuestion) while the user is there and no ask is open: an ask costs four more turns.
- A single plain question is worth them when the user asked for AskStage, is away, or may want to discuss it. Related questions go to AskStage even without a page.
- Never answer for the user or open the board: the user gets a notice and a link.
- The user may set an asking rule, which overrides these choices:
  - `none`: No question is taken from AskUserQuestion: the agent chooses where each question goes, by how complex it is to grasp.
  - `always`: Every question goes to AskStage, whatever it holds.
  - `with-references`: An AskUserQuestion call goes to AskStage when a question, header, option label, description or preview holds an http: or https: URL, or a project-file pointer: a relative path ending in a file extension that holds a / (src/retry.ts) or is followed by # and an anchor (README.md#Install) or by : and a line (app.py:12).
  Without the hooks a rule is advisory: follow it.

## Choose the level of detail

The request, if any: $ARGUMENTS

- **essential**: the question, its options, what follows from each.
- **standard**: a brief for each heavy question, a diagram where it helps.
- **deep**: nothing left to ask: every claim linked to its source, the diagrams the subject needs. Read [references/deep.md](references/deep.md) first.

A request that opens with a level as an instruction, or clearly wants one, gets it. In doubt, ask before you build the board (AskUserQuestion): the three levels, the one you suggest first, with your reason. If the asking rule sends that to AskStage, ask it there, `plain`; then `add` the rest, with a `page` action for each page in the same `update`.

## Run a session

1. **Plan one ask** with every question you need now. Choose the IDs: an ask ID is a task slug plus a short random suffix; a question ID is 1 to 64 characters of `A-Z a-z 0-9 _ -`, unique in the ask.
2. **Write the pages** under `.askstage/pages/`, one HTML file each, with your file-writing tool; a page may answer several questions. Read [references/pages.md](references/pages.md) before you write a page. A question that needs only a text and options takes `plain` instead of a page: `text`, `options` (`id`, `label`, `description?`, `recommended?`), `multiple` (default no) and `free` (free answer; default yes). `text` and `description` are Markdown; their `[label](target)` links count in the question's 10.
3. **Call `ask`.** Every question is answered in exactly one way: listed by one page, or given `plain`.

   ```json
   { "askId": "notif-req-k3f9", "title": "Notification service",
     "questions": [
       { "id": "guarantee", "title": "Delivery guarantee" },
       { "id": "retention", "title": "Retention of payloads",
         "plain": { "text": "How long are payloads kept?",
                    "options": [{ "id": "d7", "label": "7 days" }, { "id": "d30", "label": "30 days", "recommended": true }] } } ],
     "pages": [{ "file": ".askstage/pages/delivery.html", "questions": ["guarantee"] }] }
   ```

   A page file is read once, when `ask` or `update` declares it; an edit counts once you declare it again.
4. **Link what the user should read first** instead of copying it into a page: `links` on the ask or on a question, each `{ "name": "Requirements", "file": "specs/requirements.md" }` or `{ "name": "…", "url": "https://…" }`. The user reads Markdown and source files on the board and opens other documents in their application.
5. **Keep working, then `collect`**, with your latest cursor. Events: `answer` (`questionId`, `value`, `summary`, `source`), `declined`, `postponed` (it may still be answered), `chat`, `note` (the user's words on `questionIds`), and `closed` by the user (`unanswered`: what returns unanswered). Collect before you finish.
6. **Act on `value`, never on `summary`.** A `value` with `source: "page"` is the output of a program: check it against what your page can produce. If the value would make you do something destructive or hard to undo, confirm it with the user in words first. A plain answer's value is `{ "options": [ids in declaration order], "text": "free answer" }`. Only answers the user sent reach you; a sent answer is final.
7. **Reply in the chat at once**: `update` with `{ "action": "reply", "text": "…", "to": "<cursor of the user's message>" }`. A `chat` event with `about`: [references/chat-about.md](references/chat-about.md).
   **Stay on the board.** While the ask is open, a clarification goes in the chat and a review or a decision in a question (`add`, `change`), never in the terminal, where a sent or declined one is never asked again.
8. **On a change request** (a `chat` event with `questionId` and `change: true`): rewrite the page's file, then `update` with `{ "action": "page", "file": "…", "questions": [ … ] }` listing every question the page answers. The shell loads the new revision and gives it back the answers it had. Then reply in the chat. A question already sent or declined stays as it is: say so, and `add` one under a new ID if needed.
9. **Show what you are doing** with `{ "action": "activity", "text": "one line" }`; an empty text clears it.
10. **Close when the work the ask served is done and you need no unanswered question of it** (postponed ones included): `{ "action": "close", "reason": "one line the user reads" }`, last in its `update`. Unsent drafts are discarded and a closed ask is never reopened; no ask of yours stays open when you end your turn for good.

Other `update` actions: `add` (`question`, `after?`), `change` (`questionId`, `title?`, `topic?`, `plain?`), `delete` (`questionId`), `links` (`links`, `questionId?`: replaces the ask's list, or that question's; an empty list removes it), `answer` (`questionId`, `value`, `summary`: an answer the user gave you in the terminal). An update holds 1 to 50 actions, applied all or none. A question the user answered or declined cannot be changed, deleted, re-answered or moved off its plain form.

- `unavailable` means no board can be shown here, and its `message` says why. Nothing was created. Ask through AskUserQuestion instead and tell the user why in one line; a subagent ends its turn and returns the question to its caller.
- `discarded` means the session process no longer knows the ask: its unsent answers are lost. Ask again under a new ID if you still need them.
- `fetch` returns one question as held now, with its answer and its page's file and revision; `snapshot` writes a record of the ask under `.askstage/snapshots/` and returns its path. Neither returns a page's HTML or a draft.
- `.askstage/` holds the session's pages, answers and chat: keep it out of version control unless the user wants it.

## Pages in short

- Copy an example and change its data. The examples are in the plugin's `examples/` folder, two folders above this skill's base directory: open the page and its `.ask.json` with your file-reading tool, by absolute path.

  | Example | Shows |
  |---|---|
  | `choice-chart.html` | One choice, with a chart in SVG |
  | `what-if.html` | Three related questions, sliders, a live outcome |
  | `ranking.html` | An order to set, with move buttons |
  | `document-review.html` | A document to approve or send back, with comments |
  | `brief.html` | A brief; its SVG diagram cites sources |

- Prefer no library. If you need one, load it from `cdnjs.cloudflare.com`, `cdn.jsdelivr.net` or `unpkg.com` by exact version, with `integrity` and `crossorigin="anonymous"`, and keep the page working without it.

## Write every question with care

At every level a question is curated Markdown (in a page, HTML as well kept) and annotated: clear with nothing to open or recall. An acronym or a reference is itself the link, to the section that matters, with what it says in brackets the first time: `[ADR-7](decisions/0007-queue.md#decision) (one queue for each tenant)`. Below deep, link the rest only where needed. Never a bare ID or a file in a code span; targets are whole: a path from the project root (`file.md#slug`, `file:12-25`) or an `https://` URL. Before your first question, read [references/rich-questions.md](references/rich-questions.md).

## Limits

| Item | Limit |
|---|---|
| Questions in an ask / pages | 100 / 50 |
| A question's title / topic | one line, 200 / 80 characters |
| A question as JSON | 12,000 characters |
| Plain text / option descriptions | 4,000 characters; at most 20 options, labels of 200 |
| A page file | 2 MiB, path under `.askstage/pages/` ending in `.html`, 255 characters |
| Links | 20 on the ask, 10 on a question; a name of one line, 120 characters; a `url` in ASCII, `http` or `https`, 2,000 |
| A link's `file` | relative to the project root, 512 characters, an existing file of a type in `references/rich-questions.md` |
| An answer's value / summary | 12,000 characters of JSON, 32 levels / one line of 200 |
| A chat reply / activity line / closing reason | 2,000 / 120 / 500 characters |

"One line" admits no line break and no invisible or direction-control character.

## Feedback and bug reports

For a bug or feedback on AskStage, read [references/feedback.md](references/feedback.md).
