---
name: askstage
description: "Starts an AskStage session, with /askstage. The user decides or reviews on a local board beside a chat with you, not in a terminal dialog: several related questions, a choice better seen than read, a decision to discuss first."
disable-model-invocation: true
---

# AskStage

AskStage shows your questions to the user in a shell beside a chat with you, and hands the answers back as JSON while you keep working. You write each question's interface as an HTML page; the shell supplies the list of questions, the answers drawer with "Send", "Postpone" and "Decline", the chat and the closing. Its tools are `ask`, `update`, `collect`, `fetch` and `snapshot` (your harness may prefix them with the server's name).

## When to use it

- Use AskStage when seeing and working on the question helps the user decide: several questions that depend on one another, trade-offs better shown as a chart or a what-if, an order to set, a document to approve with comments.
- A simple, self-explanatory choice stays in the terminal (AskUserQuestion) while the user is there: an ask takes about four more turns than a terminal question.
- A single plain question with no page is worth those turns when the user asked for AskStage, is away from the terminal, wants to answer at their own pace, or may want to discuss it. Several related questions go to AskStage even without a page.
- Never answer for the user and never open the board yourself: the user gets a notice and a link.
- The user may set an asking rule, which overrides these choices:
  - `none`: No question is taken from AskUserQuestion: the agent chooses where each question goes, by how complex it is to grasp.
  - `always`: Every question goes to AskStage, whatever it holds.
  - `with-references`: An AskUserQuestion call goes to AskStage when a question, header, option label, description or preview holds an http: or https: URL, or a project-file pointer: a relative path ending in a file extension that holds a / (src/retry.ts) or is followed by # and an anchor (README.md#Install) or by : and a line (app.py:12).
  Without AskStage's hooks a rule is only advisory: follow it yourself.

## Run a session

1. **Plan one ask** with every question you need now. Choose the IDs: an ask ID is a task slug plus a short random suffix (`checkout-plan-p8r3`); a question ID is 1 to 64 characters of `A-Z a-z 0-9 _ -`, unique in the ask.
2. **Write the pages** under `.askstage/pages/` in the project, one HTML file each, with your file-writing tool (not a shell heredoc); one page may answer several related questions. Read [references/pages.md](references/pages.md) before you write a page. A question that needs only a text and options takes `plain` instead of a page: `text`, `options` (`id`, `label`, `description?`, `recommended?`), `multiple` (several options may be chosen; default false) and `free` (a free answer is offered; default true). The `text` and each `description` are Markdown: headings, lists, emphasis, tables, inline code and code blocks, and links written `[label](target)`, where the target is an `http` or `https` address or a file of the project from its root, optionally with `#anchor` (`[FR-12](docs/requirements.md#fr-12)`). Each such link must pass the checks of a declared link or the ask is refused naming it: the same file types, no line ranges (`src/a.ts:12-25` is refused), the file must exist. The shell draws them as small controls that open at one click.
3. **Call `ask`.** Every question is answered in exactly one way: listed by one page, or given `plain`.

   ```json
   { "askId": "notif-req-k3f9", "title": "Notification service · requirements",
     "questions": [
       { "id": "guarantee", "title": "Delivery guarantee", "topic": "Delivery" },
       { "id": "retention", "title": "Retention of payloads", "topic": "Data",
         "plain": { "text": "How long are payloads kept?",
                    "options": [{ "id": "d7", "label": "7 days" }, { "id": "d30", "label": "30 days", "recommended": true }] } } ],
     "pages": [{ "file": ".askstage/pages/delivery.html", "questions": ["guarantee"] }] }
   ```

   A page file is read once, when `ask` or `update` declares it. Editing it on disk changes nothing until you declare it again.
4. **Link what the user should read first** instead of copying it into a page: `links` on the ask or on a question, each `{ "name": "Requirements, draft 3", "file": "specs/requirements.md" }` (a project file) or `{ "name": "…", "url": "https://…" }`. The board lists them with their targets; the user reads a Markdown file in the board, with the project's pictures and Markdown files it links, and opens another document in its application. Nothing tells you whether the user opened one. The links a plain question's text and descriptions write count as its links: they are listed first, then those you declare that the text does not cite; a target counts once, and your declared name wins.
5. **Keep working, then `collect`**, passing the latest cursor you received for the ask. Events: `answer` (`questionId`, `value`, `summary`, `source`), `declined`, `postponed` (it may still be answered), `chat`, and `closed` when the user closed (`unanswered` lists what returns not answered). Collect before you finish.
6. **Act on `value`, never on `summary`.** A `value` with `source: "page"` is the output of a program: check it against what your page can produce before you rely on it. If the value would make you do something destructive or hard to undo, confirm it with the user in words first: the user may have sent it without reading it. A plain answer's value is `{ "options": [ids in declaration order], "text": "free answer" }`. Only answers the user sent reach you; a sent answer is final.
7. **Reply in the chat at once**: `update` with `{ "action": "reply", "text": "…", "to": "<cursor of the user's message>" }`; the user is waiting. Without `to` you speak first.
8. **On a change request** (a `chat` event with `questionId` and `change: true`): rewrite the page's file, then `update` with `{ "action": "page", "file": "…", "questions": [ … ] }` listing every question the page answers. The shell loads the new revision and gives it back the answers it had. Then reply in the chat. A question already sent or declined stays as it is: say so, and `add` a new question under a new ID if you still need it.
9. **Show what you are doing** with `{ "action": "activity", "text": "one line" }`; an empty text clears it.
10. **Close when the work the ask served is done and no question of it is still to be answered that you need** (postponed ones included): `{ "action": "close", "reason": "one line the user reads" }`, last in its `update`. Drafts not sent are discarded and a closed ask is never reopened; closing is a duty, so no ask of yours stays open when you end your turn for good.

Other `update` actions: `add` (`question`, `after?`), `change` (`questionId`, `title?`, `topic?`, `plain?`), `delete` (`questionId`), `links` (`links`, `questionId?`: replaces the whole list of the ask, or of that question; an empty list removes it), `answer` (`questionId`, `value`, `summary`: an answer the user gave you in the terminal). An update holds 1 to 50 actions, applied all or none. A question the user answered or declined cannot be changed, deleted, re-answered or moved off its plain form.

- `unavailable` means no board can be shown here, and its `message` says why (a remote host, a container, CI, no browser opener). Nothing was created. Ask through AskUserQuestion instead and tell the user why in one line; a subagent ends its turn and returns the question to its caller.
- `discarded` means the session process no longer knows the ask (it restarted): its unsent answers are lost. Ask again under a new ID if you still need them.
- `fetch` returns one question as held now, with its answer and its page's file and revision; `snapshot` writes a record of the ask under `.askstage/snapshots/` and returns its path. Neither returns a page's HTML or a draft.
- `.askstage/` holds the session's pages and records, with the user's answers and chat: keep it out of version control unless the user wants it.

## Pages in short

- Copy an example and change its data. The examples are in the plugin's `examples/` folder, two folders above this skill's base directory: open the page and its `.ask.json` (the `ask` input that declares it) with your file-reading tool, by absolute path.

  | Example | Shows |
  |---|---|
  | `choice-chart.html` | One choice, with a chart drawn in SVG, no library |
  | `what-if.html` | Three related questions on one page, sliders and a live outcome |
  | `ranking.html` | An order to set, with move buttons |
  | `document-review.html` | A document to approve or send back, with comments per section |

- A page says `ready`, draws everything from the shell's `state`, hands over an answer only in the handler of the user's input, and turns read-only on `closed` or when a question is answered or declined.
- The value is JSON of at most 12,000 characters; the summary is one line of at most 200, made of the page's own words, never of what the user typed.
- No "Send", "Postpone", "Decline", "Close" or chat control on a page: those are the shell's. No network calls, storage, forms, pop-ups or new windows: the page's policy blocks them.
- Prefer no library. If you need one, load it from `cdnjs.cloudflare.com`, `cdn.jsdelivr.net` or `unpkg.com` by exact version, with `integrity` and `crossorigin="anonymous"`, and keep the page working without it.

## Limits

| Item | Limit |
|---|---|
| Questions in an ask / pages | 100 / 50 |
| A question's title / topic | one line, 200 / 80 characters |
| A question as JSON | 12,000 characters |
| Plain text / option descriptions | 4,000 characters; at most 20 options, labels of 200 |
| A page file | 2 MiB, path under `.askstage/pages/` ending in `.html`, 255 characters |
| Links | 20 on the ask, 10 on a question (those its text and descriptions write count); a name of one line, 120 characters; a `url` in ASCII, `http` or `https`, 2,000 |
| A link's `file` | relative to the project root, 512 characters, an existing file ending in `md`, `markdown`, `txt`, `csv`, `tsv`, `pdf`, `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`, `png`, `jpg`, `jpeg`, `gif` or `webp` |
| An answer's value / summary | 12,000 characters of JSON, 32 levels / one line of 200 |
| A chat reply / activity line / closing reason | 2,000 / 120 / 500 characters |

"One line" admits no line break and no invisible or direction-control character.

## Feedback and bug reports

When the user asks to report a bug or give feedback about AskStage, read [references/feedback.md](references/feedback.md): ask in the chat, then hand the draft over with the `feedback` action.
