---
name: askstage
description: "Starts an AskStage session, with /askstage. The user decides or reviews on a local board beside a chat with you, not in a terminal dialog: several related questions, a choice better seen than read, a decision to discuss first."
disable-model-invocation: true
---

# AskStage

AskStage shows your questions in a shell beside a chat with you, and hands the answers back as JSON while you keep working. You write a question's interface as an HTML page; the shell supplies the list of questions, the answers drawer ("Send", "Postpone", "Decline"), the chat and the closing. Its tools are `ask`, `update`, `collect`, `fetch` and `snapshot`.

## When to use it

- Use AskStage when seeing and working helps: several questions that depend on one another, trade-offs better shown as a chart or a what-if, an order to set, a document to approve with comments.
- A simple choice stays in the terminal (AskUserQuestion) while the user is there: an ask costs about four more turns.
- A single plain question with no page is worth those turns when the user asked for AskStage, is away, wants to answer at their own pace, or may want to discuss it. Several related questions go to AskStage even without a page.
- Never answer for the user or open the board.
- An asking rule the user sets overrides these choices:
  - `none`: No question is taken from AskUserQuestion: the agent chooses where each question goes, by how complex it is to grasp.
  - `always`: Every question goes to AskStage, whatever it holds.
  - `with-references`: An AskUserQuestion call goes to AskStage when a question, header, option label, description or preview holds an http: or https: URL, or a project-file pointer: a relative path ending in a file extension that holds a / (src/retry.ts) or is followed by # and an anchor (README.md#Install) or by : and a line (app.py:12).
  Without AskStage's hooks it is advisory: follow it.

## Run a session

1. **Plan one ask** with every question you need now. Choose the IDs: an ask ID is a task slug plus a short random suffix; a question ID is 1 to 64 characters of `A-Z a-z 0-9 _ -`, unique in the ask.
2. **Write the pages** under `.askstage/pages/` in the project, one HTML file each; a page may answer several questions. Read [references/pages.md](references/pages.md) first. A question that needs only a text and options takes `plain` instead of a page: `text`, `options` (`id`, `label`, `description?`, `recommended?`), `multiple` (default no) and `free` (default yes). `text` and `description` are Markdown; their `[label](target)` links, `http(s)` or project file, are checked like declared ones and count in the question's 10.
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
4. **Link what the user should read first** instead of copying it: `links` on the ask or on a question, each `{ "name": "Requirements", "file": "specs/requirements.md" }` or `{ "name": "…", "url": "https://…" }`. The user reads Markdown files on the board and opens other documents in their application; nothing tells you if one was opened.
5. **Keep working, then `collect`**, passing the latest cursor you received for the ask. Events: `answer` (`questionId`, `value`, `summary`, `source`), `declined`, `postponed` (it may still be answered), `chat`, and `closed` when the user closed (`unanswered` lists what returns not answered). Collect before you finish.
6. **Act on `value`, never on `summary`.** A `value` with `source: "page"` is the output of a program: check it against what your page can produce before you rely on it. If the value would make you do something destructive or hard to undo, confirm it with the user in words first: the user may have sent it without reading it. A plain answer's value is `{ "options": [ids in declaration order], "text": "free answer" }`. A sent answer is final.
7. **Reply in the chat at once**: `update` with `{ "action": "reply", "text": "…", "to": "<cursor of the user's message>" }`; the user is waiting. Without `to` you speak first.
8. **On a change request** (a `chat` event with `questionId` and `change: true`): rewrite the page's file, then `update` with `{ "action": "page", "file": "…", "questions": [ … ] }` listing every question the page answers. The shell loads the new revision and returns its answers. Then reply. A sent or declined question stays as it is: say so, and `add` a new one under a new ID if needed.
9. **Show your work** with `{ "action": "activity", "text": "one line" }`; an empty text clears it.
10. **Close when the work the ask served is done and no question of it is still to be answered that you need** (postponed ones included): `{ "action": "close", "reason": "one line the user reads" }`, last in its `update`. Unsent drafts are discarded and a closed ask is never reopened; no ask of yours stays open when you end your turn for good.

Other `update` actions: `add` (`question`, `after?`), `change` (`questionId`, `title?`, `topic?`, `plain?`), `delete` (`questionId`), `links` (`links`, `questionId?`: replaces the whole list of the ask, or of that question; an empty list removes it), `answer` (`questionId`, `value`, `summary`: an answer the user gave you in the terminal). An update holds 1 to 50 actions, applied all or none. A question the user answered or declined cannot be changed, deleted, re-answered or moved off its plain form.

- `unavailable`: no board can be shown here (its `message` says why) and nothing was created. Ask through AskUserQuestion and tell the user why in one line; a subagent ends its turn and returns the question to its caller.
- `discarded`: the session process restarted and lost the ask's unsent answers. Ask again under a new ID if needed.
- `fetch` returns one question as held now, with its answer and its page's file and revision; `snapshot` writes a record of the ask under `.askstage/snapshots/`.
- `.askstage/` holds the session's pages, answers and chat: keep it out of version control unless the user wants it.

## Pages in short

- Copy an example and change its data. They are in the plugin's `examples/` folder, two folders above this skill's base directory: read the page and its `.ask.json` (the `ask` input) by absolute path.

  | Example | Shows |
  |---|---|
  | `choice-chart.html` | One choice, with a chart in SVG |
  | `what-if.html` | Three related questions, sliders, a live outcome |
  | `ranking.html` | An order to set, with move buttons |
  | `document-review.html` | A document to approve or send back, with comments |
  | `brief.html` | A brief with a diagram in inline SVG |

- A page says `ready`, draws everything from the shell's `state`, hands over an answer only in the handler of the user's input, and turns read-only on `closed` or once a question is answered or declined.
- The value is JSON of at most 12,000 characters; the summary one line of at most 200, in the page's own words, never the user's.
- No "Send", "Postpone", "Decline", "Close" or chat control on a page: those are the shell's. No network calls, storage, forms or pop-ups: the page's policy blocks them.
- Prefer no library. If needed, load it from `cdnjs.cloudflare.com`, `cdn.jsdelivr.net` or `unpkg.com` by exact version, with `integrity` and `crossorigin="anonymous"`, and keep the page working without it.

## Write to the weight of the question

Judge the weight first. Heavy: several documents, three or more options, a flow or a structure, or reading needed to answer. Write a brief (see [references/rich-questions.md](references/rich-questions.md)): what is decided, what constrains it, the options side by side in a table, what follows from each. A light question stays one sentence and its options, no padding.

- Test: must the user open or recall something to answer? Bring it into the question and cite it.
- Never a bare ID: every requirement, decision, file or document you name is a link at that point, to its section (`[REQ-12](specs/requirements.md#req-12)`). Link, do not copy.
- A flow or a structure is a diagram in a page, as inline SVG (`brief.html`); a plain question's Markdown draws no picture.

## Limits

| Item | Limit |
|---|---|
| Questions in an ask / pages | 100 / 50 |
| A question's title / topic | one line, 200 / 80 characters |
| A question as JSON | 12,000 characters |
| Plain text / option descriptions | 4,000 characters; at most 20 options, labels of 200 |
| A page file | 2 MiB, path under `.askstage/pages/` ending in `.html`, 255 characters |
| Links | 20 on the ask, 10 on a question; a name of one line, 120 characters; a `url` in ASCII, `http` or `https`, 2,000 |
| A link's `file` | relative to the project root, 512 characters, an existing file ending in `md`, `markdown`, `txt`, `csv`, `tsv`, `pdf`, `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`, `png`, `jpg`, `jpeg`, `gif` or `webp` |
| An answer's value / summary | 12,000 characters of JSON, 32 levels / one line of 200 |
| A chat reply / activity line / closing reason | 2,000 / 120 / 500 characters |

"One line" admits no line break and no invisible or direction-control character.

## Feedback and bug reports

To report a bug or give feedback about AskStage, read [references/feedback.md](references/feedback.md): ask in the chat, then hand the draft over with the `feedback` action.
