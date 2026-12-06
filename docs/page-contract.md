# Askstage: page contract

Version 1 · **frozen** on 2026-12-06 · evidence: `spike/RESULTS.md` (38 claims asserted in Chromium 159)

This is the contract between a page an agent writes and the Askstage shell: how the agent declares questions and pages, what a page's document may do, the four messages between page and shell, and what the five tools carry for pages. It is the one public interface of Askstage: pages written against it must keep working.

Claim IDs in brackets, such as [A3], point to the evidence in `spike/RESULTS.md`; `spike/CLAIMS.md` lists the claims. The threats and what is left open are in `threat-model.md`.

## 1. What is frozen, and how it may change

Frozen:

- the ask's declaration of questions and pages (section 3);
- the environment of a page's document: its file, its frame, its policy (section 4);
- the messages `ready`, `answer`, `state` and `closed` (section 5);
- what the tools carry for pages, closing, activity and chat (section 6).

Not frozen: the routes between the shell and the session process, the shell's layout, and the tools' fields that this document does not name.

Rules of change:

- Version 1 changes only by addition: a new optional field, a new message type, a wider policy. Nothing is removed, renamed or narrowed, with one exception: security.
- **Security comes first.** Askstage, in the shell or in the session process, may narrow the policy, the list of hosts, a limit or what a one-line text admits (section 3), may refuse, delay or coalesce a page's messages, and may refuse an input of a tool (section 6), when that closes an area of `threat-model.md`. Such a change says which area it closes and updates both documents in the same pull request. A page therefore treats what section 4.3 allows as something it may lose: without its libraries, fonts and features it must still say `ready`, show its questions and hand over answers. It learns what the shell holds from `state`, never from what it posted.
- A page ignores a field or a message type it does not know. The shell ignores a field it does not know and refuses a message type it does not know.
- A change that breaks a page takes a new version number in the envelope (`askstage: 2`), and the shell keeps serving version 1.
- Each change updates this document and the spike's claims in the same pull request.

## 2. Terms

| Term | Meaning |
|---|---|
| Ask | One set of questions opened by one `ask` call. The user sees it as a session: one board, one chat thread. |
| Question | One thing to decide, with an ID, a title and a topic. |
| Page | One HTML file the agent wrote, which answers one or more questions of the ask. |
| Plain question | A question with no page, shown by the shell's built-in renderer. |
| Revision | A page's content as the session process read it. It starts at 1 and goes up by one each time the agent declares the file again, also after the page was removed: a file's number is never used twice in an ask. Two files can be at the same number, so a page is told apart by its file and its revision together [D5, D10]. |
| Draft | An answer a page (or the plain renderer) handed to the shell, not sent yet. The list shows it as "Ready to send". |
| Sent answer | A draft the user sent. Only sent answers reach the agent. |
| Shell | The board in the browser. It holds the token. |
| Session process | The local process that serves the shell and runs the tools. |
| Pages folder | `.askstage/pages/` under the project root, the only place page files are read from. |

## 3. The ask

The agent declares everything in the input of `ask`. Unknown fields are refused, so that a retired field fails loudly [D4].

```json
{
  "askId": "notif-req-k3f9",
  "title": "Notification service · requirements review",
  "agentName": "Agent",
  "questions": [
    { "id": "guarantee", "title": "Delivery guarantee", "topic": "Delivery" },
    { "id": "retries", "title": "Retry policy", "topic": "Delivery" },
    { "id": "retention", "title": "Retention of payloads", "topic": "Data",
      "plain": { "text": "How long are payloads kept?",
                 "options": [ { "id": "d7", "label": "7 days" },
                              { "id": "d30", "label": "30 days", "recommended": true } ],
                 "free": true } }
  ],
  "pages": [
    { "file": ".askstage/pages/delivery.html", "questions": ["guarantee", "retries"] }
  ]
}
```

| Field | Rule |
|---|---|
| `askId` | Required. 1 to 64 characters of `A-Z a-z 0-9 _ -`. The agent chooses it. |
| `title`, `agentName` | Optional. One line each (200 and 80 characters at most). |
| `questions` | Required. 1 to 100 questions. |
| `questions[].id` | Required. Same alphabet and length as `askId`. Unique in the ask. |
| `questions[]` | Each question is at most 12,000 characters as JSON text: it travels whole in one tool result [E6]. |
| `questions[].title` | Required. One line, 200 characters at most. |
| `questions[].topic` | Optional. One line, 80 characters at most. The rail groups by it. |
| `questions[].plain` | The built-in form: `text` (required, 4,000 characters at most), `options` (at most 20, each with `id`, a one-line `label`, optional `description` and `recommended`), `multiple` (several options may be chosen; default false), `free` (a free answer is offered; default true). |
| `pages` | Optional. At most 50 pages. |
| `pages[].file` | Required. A path under the pages folder (section 4.1). A page is identified by its `file`. |
| `pages[].questions` | Required. At least one question ID of this ask, none twice. |

Rules:

- Every question is answered in exactly one way: it is listed by exactly one page, or it has `plain`. A question with both, with neither, or listed by two pages makes the ask invalid.
- "One line" means text with something to see in it (a letter, a digit, a punctuation mark or a symbol that shows: a combining mark alone, a braille blank, a filler, an object-replacement character or another symbol known to show nothing is not enough) and none of these: a control character (C0, DEL, C1); a format character (Unicode category Cf: the direction controls, the zero-width space, the word joiner, the byte-order mark, the tag characters); a line or paragraph separator; a lone surrogate, a private-use or an unassigned code point; any other character Unicode marks as ignorable when shown (`Default_Ignorable_Code_Point`: the soft hyphen, the variation selectors). Three characters are let through because honest text needs them: U+200C, U+200D and U+FE0F. Text of white space only is refused [D2, E7]. The shell shows a one-line text beside its own words. The rule takes out what cannot be seen; it cannot make every text read as what it holds: marks drawn over letters, and letters of a right-to-left script placed to reorder a line, pass it (`threat-model.md`, T-10).
- Everything the agent supplies here is shown by the shell as text, never as markup.
- AskBoard's `items`, `delivery` and `presentation` are gone: there are no widgets, an answer always waits for the user's "Send", and the shell chooses the form of the list. An ask that carries one of them is invalid [D4].
- A recommended option is only labelled; nothing starts chosen.

## 4. The page

### 4.1 The file

- A page is one HTML document, UTF-8, at most 2 MiB, with its script and style inline.
- Its `file` is a relative path that starts with `.askstage/pages/`, ends in `.html`, and whose segments use only `A-Z a-z 0-9 . _ -`, with no `.` or `..` segment.
- The project root is the one the session process already uses for the agent's files, carried over from AskBoard.
- No symbolic link is followed anywhere on the path below the project root. The file is opened in one step that makes the operating system refuse a link at any position, so swapping a name between a check and the open leads nowhere [D5].
- The opened file must be a regular file with one name. A hard link, a folder, a missing file, an oversized file or bytes that are not UTF-8 are refused, and the `ask` or `update` that named the file changes nothing [D5]. A refusal never depends on what a link points to. A hard link is refused by looking at the opened file, at the name again after the read, and at the file's change time, so that one added and removed during the read is refused too [D5]; what that rests on is in `threat-model.md` (T-6, R-6).
- **The file is read once, when `ask` or `update` declares it.** The session process keeps those bytes as the page's revision and serves only them. Editing the file on disk changes nothing until an `update` declares it again [D5]. HTTP never names a path.

### 4.2 How a page reaches its frame

The shell's own document allows scripts by hash only. A frame filled through `srcdoc` or a `blob:` address inherits that policy, so a page's inline script would not run [A1, A2]. A page is therefore a document of its own, served with its own policy:

1. The shell asks the session process for a **ticket** for one page. The request carries the token and passes the `Host` and `Origin` checks, as every request of the shell does.
2. The session process answers with an address `/p/<ticket>`: 128 random bits, bound to that page's current revision.
3. The shell creates the frame and sets the address as its `src`. The frame's request carries no token: the ticket is what authorises it.
4. The session process serves the revision's bytes once. A ticket that was used, was not used within 60 seconds, names a revision an `update` has replaced, or is unknown gets one and the same refusal [A4].

The ticket lets its holder read one page once, and the page already has its own content, so the page learns nothing from seeing its own address [A6].

The frame is exactly:

```html
<iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="…" src="/p/<ticket>"></iframe>
```

No other sandbox keyword and no `allow` attribute. The shell's policy carries `frame-src <the shell's origin>/p/`, which is what stops the frame from navigating itself anywhere else [B5].

A page document is served with these headers:

```text
Content-Type: text/html; charset=utf-8
Content-Security-Policy: default-src 'none';
  script-src 'unsafe-inline' 'unsafe-eval' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com;
  style-src 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com;
  font-src data: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com;
  img-src data: blob:; media-src data: blob:;
  connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none';
  base-uri 'none'; form-action 'none'; frame-ancestors 'self';
  sandbox allow-scripts; webrtc 'block'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Cache-Control: no-store
```

The `sandbox` directive in the header keeps the document in an opaque origin even when its address is opened in a tab of its own [A5]. `frame-ancestors 'self'` keeps another site from showing a page in a frame of its own; the board's own document has `frame-ancestors 'none'` [A8]. The session process serves the bytes as they are: it adds nothing to a page.

### 4.3 What a page's document can do

| A page can | Evidence |
|---|---|
| run inline script and style, and `eval` | A3 |
| load scripts, styles and fonts from `cdnjs.cloudflare.com`, `cdn.jsdelivr.net` and `unpkg.com` | B6, B8 |
| show images and media given as `data:` or `blob:` | policy |
| post the two messages of section 5 to the shell | D1 to D4 |
| make a `srcdoc` frame inside itself, which runs under the same policy and sandbox | B3 |

| A page cannot | What stops it | Evidence |
|---|---|---|
| read the token, the shell's document, its address or its storage | opaque origin; `no-referrer` | A3, A5, A6 |
| keep anything between loads (cookies, `localStorage`, IndexedDB) | opaque origin | A3 |
| call the shell's API | `connect-src 'none'`; no token | A7 |
| use `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon` | `connect-src 'none'` | B1 |
| load a script, style, image, media file or font from any other host | the policy | B2 |
| load an address in a nested frame, `object` or `embed`; start a worker | the policy | B3 |
| submit a form, open a window or a tab, start a download, navigate the top window, show `alert` or `confirm` | the sandbox | B4 |
| navigate its own frame to another address | the shell's `frame-src` | B5 |
| use the camera, the microphone, the location or full screen | nothing is delegated to the frame | A3 |

A page must not rely on any of the second table's items, on `alert`, `confirm` or `prompt`, or on storage: what it needs after a reload comes back in `state`.

### 4.4 What a page can see

Exactly this, and nothing else of the session:

- its own HTML;
- `state`: its own questions (ID, title, topic, status, the answer held), which of them is selected, the theme, and whether the ask is closed and why (section 5.3) [D1];
- whatever the user does inside it;
- the shell's origin (`location.ancestorOrigins`: the address and port, which over LAN is the machine's LAN address) and its own used ticket address [A6];
- what any web page sees of the browser: its language, time zone, window size, user agent.

It cannot see another page, another page's questions or answers, a plain question, the chat, the activity line, or the token.

### 4.5 What a page can send out

**A page is confined in what it can do, not in what its code can tell.** The earlier wording "the page cannot send anything" is false. Code in a page can send what the page sees (section 4.4) by three roads:

1. **To the shell**, by the messages of section 5. This is the contract.
2. **To the three CDN hosts.** The page chooses the path and the query of every script, style and font address, and the request leaves with them [B6]. The request carries no `Referer` [B8]. jsDelivr and unpkg serve any npm package, so a page can also load code its author does not control.
3. **Through WebRTC, to any host the page names.** `connect-src` does not cover WebRTC, and Chromium 159 does not implement the `webrtc` directive: it logs "Unrecognized Content-Security-Policy directive" and the packets leave. A TURN user name carries data the page chooses, in clear text [B9]. Firefox and WebKit have open bugs for the same directive and were not measured. Removing the API before the page's script runs would not hold: a `srcdoc` frame the page makes has its own untouched copy [B9]. The policy keeps `webrtc 'block'` so that a browser that implements it closes this road without a change here.

Not shown closed: DNS look-ups through `<link rel="dns-prefetch">` or a WebRTC server name, and `<link rel="preconnect">` [B7].

What this means, and what it does not:

- What can leak is what the page sees: questions the agent wrote itself, and what the user enters into that page, including drafts the user never sends. Nothing else of the session.
- The agent that wrote the page already has all of it except the unsent drafts, and usually has a shell on the same machine. The new exposure is code the agent did not write: a library from a CDN, or a page written by an agent that was itself misled by something it read.
- No design in this contract's scope closes road 3, and closing road 2 means dropping the CDNs (decision Q1 discarded that). It is a residual the product owner accepts, listed in `threat-model.md` (R-1).

### 4.6 What a page author must do

- Say `ready` once the page can take messages, and build what it shows from `state`, every time (section 5).
- Hand over each answer with `answer` in the handler of the user's input, as soon as that input makes one. Not on a timer and not in bursts: the shell keeps the last answer of a question, may drop the ones in between, and holds "Send" for a moment after each change (section 5.2). What the answers bar shows at the user's click is what is sent.
- Accept a message only when `event.source === window.parent`.
- Make no "Send", "Postpone", "Decline", "Close" or chat control: those are the shell's, and the user is told to trust only the shell's.
- Turn read-only on `closed`, and show a question whose status is `answered` or `declined` as final.

## 5. Messages

Page and shell talk only with `window.postMessage`. Each message is a plain object:

| Field | Rule |
|---|---|
| `askstage` | The contract's version: `1`. |
| `type` | From a page: `ready` or `answer`. From the shell: `state` or `closed`. |

The page posts to `window.parent` with the target origin `"*"`; the page's `frame-ancestors 'self'` guarantees that the parent is the shell. The shell posts to the frame's window with `"*"`, because an opaque origin cannot be named; it posts only to the frame it loaded with a ticket, and only that page's data.

### 5.1 `ready` (page to shell)

```js
{ askstage: 1, type: "ready" }
```

The page is loaded and listening. The shell answers with `state`. A page that never says `ready` receives nothing. The shell says that the page did not start (a duty of the shell; the spike does not show it).

### 5.2 `answer` (page to shell)

```js
{ askstage: 1, type: "answer", question: "retries",
  value: { attempts: 5, firstDelaySeconds: 1 },
  summary: "Exponential from 1 s, 5 attempts" }
```

| Field | Rule |
|---|---|
| `question` | The ID of a question this page was declared to answer. |
| `value` | Any JSON value: at most 12,000 characters as JSON text (what `JSON.stringify(value).length` gives), at most 32 levels deep, built only of `null`, booleans, finite numbers, strings, arrays and plain objects. `null` withdraws the page's draft for the question. |
| `summary` | Required unless `value` is `null`. One line, 1 to 200 characters. The shell shows it as text in the answers bar and the list. |

An `answer` makes a **draft**. It replaces the earlier draft of the same question. Nothing reaches the agent until the user sends it from the shell [D4].

What the shell does with a page's answers, which an author must allow for:

- **It keeps the last.** The shell passes on one answer of a page at a time (one every 150 ms in the spike, whatever the number of the page's questions); of the answers that arrive meanwhile each question keeps only its last [D9]. Posting an answer does not mean the shell took it: `state` says what it holds.
- **It holds "Send" after a change.** When a page hands over or changes an answer, "Send" is off for about one second and the row is marked; once the user has read an answer's value, every later change to that answer is marked until the user looks again [D8]. The value view spells out characters that do not show [D2]. A page that keeps changing an answer keeps "Send" off for its own answers and for nothing else [D9].
- **It sends what was shown.** "Send" names the answers as the bar shows them. If the session process holds another one by then, nothing is sent [D8].

The shell refuses a message, tells the user that it did, and tells neither the page nor the agent, when:

| Reason | When |
|---|---|
| `foreign-source` | it does not come from the window of the frame the shell loaded: the shell's own window, a frame nested inside the page, a window that opened the board, another site [D3] |
| `not-a-message`, `wrong-version`, `unknown-type` | it is not a plain object, has another `askstage`, or a `type` a page may not send (`closed`, `state`, anything else) [D2] |
| `question`, `summary` | the field is missing or breaks its rule [D2] |
| `not-json`, `too-deep`, `too-large` | the value holds something that is not JSON (a `Map`, a `Date`, `NaN`, a cycle, an array with holes) or breaks a limit; the check stops at the first excess [D2] |
| `not-covered` | the question is not one of this page's, a plain question or an unknown ID included [D1] |
| `locked` | the question is already sent or declined: a sent answer is final [D4] |
| `closed` | the ask is closed [D6] |
| `outdated-page` | the frame shows a revision that an `update` has replaced, or a page that no longer has the question [D10] |
| `outdated-question` | the agent changed the question after the shell last drew it [D10] |

### 5.3 `state` (shell to page)

```js
{ askstage: 1, type: "state",
  questions: [
    { id: "guarantee", title: "Delivery guarantee", topic: "Delivery", status: "open",
      answer: { value: "At least once", summary: "At least once", sent: false } },
    { id: "retries", title: "Retry policy", topic: "Delivery", status: "open" }
  ],
  active: "guarantee",
  theme: { mode: "dark", tokens: { "ground": "#09090B", "ink-1": "#FAFAFA" } },
  closed: null }
```

| Field | Rule |
|---|---|
| `questions` | The questions this page answers, in the ask's order, and no other [D1]. |
| `questions[].status` | `open`, `answered` (sent), `postponed` or `declined`. |
| `questions[].answer` | Present when the shell holds one: the `value` and `summary` as the page gave them, and `sent` (false for a draft, true once sent). |
| `active` | The ID of the question selected in the list when it is one of this page's; otherwise `null` [D1]. |
| `theme.mode` | `dark` or `light`. |
| `theme.tokens` | The shell's design tokens by name, as `DESIGN.md` lists them, with their values for the current theme and mode. A page may set them as CSS custom properties (`--ground`, `--ink-1`) to match the shell, and need not. |
| `closed` | `null`, or `{ by: "user" | "agent", reason?: string }` once the ask is closed. |

The shell sends `state` after each `ready` and again whenever something in it changes: a draft, a sending, a postponement, the selection, the theme, the closing. Every `state` is complete: a page rebuilds from the last one and keeps no history.

### 5.4 `closed` (shell to page)

```js
{ askstage: 1, type: "closed", by: "agent", reason: "I have what I need to write the requirements." }
```

The ask was closed, by the user or by the agent (`reason` is the agent's, and is absent when the user closed). The page turns read-only. The shell does not rely on it: it refuses every later `answer`, makes the frame inert and discards the drafts [D6]. A page loaded after the closing learns it from `state.closed`.

### 5.5 Life of a page

- **Load.** The shell loads a page when one of its questions is selected. It may remove the frame when the user moves to another page and load it again later: the page gets its answers back through `state`.
- **Rewrite.** When an `update` declares the file again, the revision goes up, the shell loads it in a new frame with a new ticket, and `state` brings back the drafts and the sent answers of its questions [D7]. The answers bar marks such a draft as made by an earlier version of the page until the new revision hands the answer over again. A draft whose question moved to another page, or whose question the agent changed, is dropped (section 6.2) [D10].
- **A frame that navigates or reloads** shows the browser's error page or the session process's refusal, since its ticket is used [B5]. The shell offers to load the page again (a duty of the shell; the spike does not show it).
- **Closing.** Section 5.4.

### 5.6 A complete page

```html
<!doctype html>
<meta charset="utf-8">
<title>Delivery guarantee</title>
<button data-v="At most once">At most once</button>
<button data-v="At least once">At least once</button>
<script>
  const say = (message) => parent.postMessage({ askstage: 1, ...message }, "*");
  let readOnly = false;
  for (const button of document.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      if (!readOnly) say({ type: "answer", question: "guarantee", value: button.dataset.v, summary: button.dataset.v });
    });
  }
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.askstage !== 1) return;
    if (event.data.type === "state") {
      const mine = event.data.questions.find((question) => question.id === "guarantee");
      readOnly = event.data.closed !== null || mine.status === "answered" || mine.status === "declined";
      for (const button of document.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(mine.answer?.value === button.dataset.v));
        button.disabled = readOnly;
      }
    }
    if (event.data.type === "closed") readOnly = true;
  });
  say({ type: "ready" });
</script>
```

`spike/pages/delivery.html` is a fuller page: two questions, what-if controls, a CDN script and style, the theme tokens.

## 6. The tools

The five tools carried over from AskBoard keep their transport, their epochs and cursors, their paging and the outcomes this section does not name. One of those is named here because it is the fail-closed rule (NFR-4): every tool answers `discarded` for an ask the session process does not know, and never `invalid`, which is for an input that is wrong [E7]. The spike models them as functions over the session state and does not run MCP: group E shows that the shapes are coherent, not that an MCP server implements them.

### 6.1 `ask`

Input: section 3. It returns at once with the board's link and the first cursor, as in AskBoard.

### 6.2 `update`

`{ askId, actions: [ … ] }`. The actions apply in order, all or none; after them every question must still be answered in exactly one way (section 3).

| Action | Fields | Effect |
|---|---|---|
| `add` | `question`, `after?` | Adds a question (the shape of section 3). An ID that was used and deleted in this ask may be used again: the question is then a new wording of that ID, and no answer given to the earlier one is taken for it [E7]. |
| `change` | `questionId`, `title?`, `topic?`, `plain?` | Changes a question's title, topic or plain form. `plain: null` takes the form away: the question then needs a page in the same update, which is how a plain question moves to a page [D10]. Its draft is dropped: it was given to the earlier wording [D10]. Refused for a question the user answered or declined: it is final, and a new wording under a sent answer would make the answer say what the user did not [E7]. |
| `delete` | `questionId` | Removes a question and its draft. A page left with no question is removed with it. Refused for a question the user answered or declined: deleting it and adding it again under its ID would reword an answer or answer a decline [E7]. |
| `page` | `file`, `questions` | Declares a page, or declares it again: the file is read now and its revision goes up by one. This is how a rewritten page, or a new split of questions over pages, takes effect. A question that moves to another page loses its draft; the others keep theirs, marked as made by an earlier revision [D10]. |
| `remove-page` | `file` | Removes a page; its questions need another page or `plain` in the same update. |
| `answer` | `questionId`, `value`, `summary` | Records an answer the user gave in the terminal. It is not returned by `collect`. Refused for a question the user answered or declined [E7]. |
| `reply` | `text`, `questionId?`, `to?` | **The agent's side of the chat.** Adds the agent's message, of at most 2,000 characters, to the board's thread. `to` is the cursor of the user's message it answers; it must be a chat message of this ask. Without `to` the agent speaks first. |
| `activity` | `text` | **The activity line.** One line of at most 120 characters, shown beside the agent's state; an empty text clears it. |
| `close` | `reason` | **Closing by the agent.** Required reason: one line of at most 500 characters [E7]. The shell shows it in the notice, in the chat and in the state indicator; pages receive `closed`; drafts are discarded; nothing may follow it in the same update. A closed ask is never reopened. |

- Text the agent passes (`text`, `reason`, titles) is shown as text, never as markup [E2].
- There is no `reopen`: a sent answer is final in its session.
- After a closing, `update` returns the outcome `closed` and changes nothing [E3].

### 6.3 `collect`

The input, the waiting and the paging are AskBoard's. Each event has a `cursor` and a `when`; only what the user did is an event:

| Event | Fields | When |
|---|---|---|
| `answer` | `questionId`, `value`, `summary`, `source`, `page?` | The user sent an answer. `page` is `{ file, rev }` when a page produced the value: the revision that produced it, which is an earlier one when the page was rewritten after the user answered [D7]. `source` is `page` when a page's script produced the value and the user saw its summary, `plain` when the user entered it in the shell's own form. |
| `declined` | `questionId`, `reason?` | The user declined the question. |
| `postponed` | `questionId` | The user postponed it; it may still be answered later. |
| `chat` | `text`, `questionId?`, `change?` | **The user's side of the chat.** A message of at most 2,000 characters for the whole board; with `questionId` and `change: true` it is a change request for that question's page. |
| `closed` | `by: "user"`, `unanswered` | The user closed the session; `unanswered` lists the questions that return as not answered. |

- When the agent closed, the result has the state `closed` and `closed: { by: "agent" }` and no event.
- **Nothing a page did without the user reaches the agent**: no draft, no count of drafts, no refused message [D4, D6].
- An agent treats a `value` with `source: "page"` as the output of a program, checks it against what its page can produce, and acts on `value`, not on `summary`.

### 6.4 `fetch`

`{ askId, questionId }` returns one question as the session process holds it now: its declaration, its status, the answer sent with its `source`, and its page as `{ file, rev, sha256, questions }`. It never returns a page's HTML and never a draft [E4]. The largest question with the largest answer fits in one result [E6]. The digest is of the bytes read at the declaration; it says which file content the user is looking at, not what a library loaded from a CDN does (`threat-model.md`, T-12).

### 6.5 `snapshot`

`{ askId }` writes a static record of the session under `.askstage/snapshots/` and returns its path only [E5]. The record lists the questions with their status and the answers sent, the pages by file, revision and digest, and the chat thread. It holds no script, no page content and no draft. Its format is the session process's choice and no part of this contract: the spike writes an HTML table whose own policy is `default-src 'none'`, the code carried from AskBoard writes JSON. It is not a picture of the board and not a copy of a page: the page files are already in the project.

The record is written inside the project tree, with a name the session process chooses, never over an existing file and never through a link: when the snapshots folder is not a real folder of the project, `snapshot` is refused [E5]. It holds the answers sent and the chat, so a project that commits `.askstage/` publishes them.

### 6.6 With and without the mod

The tools alone are enough to ask, answer, chat and close. The hooks and the mod add delivery and the agent's state.

| | Tools only | With the hooks and the mod |
|---|---|---|
| The user's answers, chat and change requests reach the agent | at its next `collect`; a waiting `collect` returns at once [E1] | pushed into the conversation as they happen |
| The thread shows whether the agent read a message | yes: "not read by the agent yet" until a `collect` returns it [E1] | yes, also on a push that was delivered |
| The agent's state | `working`, or `waiting` while a `collect` waits; the time of its last tool call. Never `idle`: the shell cannot know that the agent stopped [E2] | also `idle`, from the mod's turn reports |
| The activity line, the agent's replies, the closing | `update` [E2, E3] | the same |
| An agent that stops with questions open | nothing wakes it: the user's message waits, shown as not read | the push starts a turn |

## 7. Plain HTTP on a LAN

The contract does not depend on a secure context: the ticketed frame, the bridge and the shell's live connection work the same on a LAN address over plain HTTP [C2]. What is missing there, for the shell and for pages alike: `crypto.subtle`, `crypto.randomUUID`, the clipboard API, screen capture (`getDisplayMedia`), service workers, Web Locks, notifications [C1, C2]. `crypto.getRandomValues`, storage, `fetch` and WebSocket remain. The shell's policy follows the address it was asked on. The `Sec-Fetch-*` headers do not reach the server over plain HTTP on a LAN address, so no check may rest on them [C2]. What an eavesdropper gains is in `threat-model.md` (T-8).

## 8. The six questions of the plan

| Question | Answer | Evidence |
|---|---|---|
| 1. How a page with inline script reaches an opaque-origin frame, and what authorises the request | A document of its own at `/p/<ticket>` with its own policy; a single-use ticket minted for the shell. `srcdoc` and `blob:` cannot work. | A1 to A8 |
| 2. Whether a page can send data out | Not by `fetch`, navigation, forms, windows or downloads. Yes in the path and query of a CDN address, and through WebRTC to any host. The decisions log is corrected. | B1 to B9 |
| 3. What breaks over plain HTTP on a LAN besides screen capture | The secure-context features of section 7. Beyond features: whoever reads the traffic holds the token and can answer and chat as the user. | C1 to C3; `threat-model.md` T-8 |
| 4. Whether a page can answer a question it does not cover, or name a file outside the folder | No, and no: the shell checks the question against the page's declaration, and a page names no files at all; the agent's `file` is confined to the pages folder. What a page can do to its own answer is bounded too: "Send" sends what the bar shows, and an unsent answer does not outlive a change to its question. | D1 to D5, D8 to D10 |
| 5. What the chat and the activity line do without the mod, and which tool carries closing, activity and chat | Section 6.6. `update` carries `close`, `activity` and `reply`; `collect` carries the user's `chat`. | E1 to E3 |
| 6. What `snapshot` and `fetch` mean for pages | A static record by path; one question's record with the page's file, revision and digest. Neither returns HTML or drafts. | E4, E5 |

## 9. Defaults taken

Choices this document makes that no decision fixed. Each can be widened later without breaking a page.

- `'unsafe-eval'` is allowed: with inline script allowed it adds nothing a page could not already do, and libraries need it.
- Fonts may come from the three CDN hosts, because their style sheets point to fonts there; media may be `data:` or `blob:` like images. Workers and WebAssembly are not allowed.
- `webrtc 'block'` stays in the policy although no browser enforces it yet.
- The limits: 2 MiB a page, 100 questions, 50 pages, 12,000 characters a question's declaration, 12,000 characters and 32 levels a value, 200 characters a summary, 120 an activity line, 500 a reason, 2,000 a chat message or a reply, 60 seconds a ticket, 64 KiB a request of the shell. A size in characters counts every character of the JSON text, as `JSON.stringify(...).length` gives it.
- A value and a question's declaration are small on purpose. Each travels whole in one tool result (`collect` returns an answer in one piece, `fetch` a question with its answer), and the code carried from AskBoard holds a result to 30,000 characters and these two to 12,000 each [E6]. A limit can be raised later without breaking a page and can never be lowered, so version 1 starts from what the tools carry today. A page that needs to hand over more hands over a reference to what the agent already has (an ID, a choice, an order), not the content.
- The pages folder is `.askstage/pages/` and the snapshots folder `.askstage/snapshots/`.
- A decline is its own event (`declined`), not an answer with a flag as in AskBoard.
- The shell may keep drafts in the session process, in a record no tool reads.
- The hold on "Send" (one second) and the interval in which the shell keeps only a question's last answer (150 ms) are the shell's and may change without a new version.

## 10. Running the evidence

```sh
cd spike && bun install && bun run.ts
```

It needs Chromium as Playwright 1.65.2 installs it and `openssl` on the path; it makes no connection outside the machine. It ran on macOS only: the Linux branch of the page-file reader is written and was not run. The spike is thrown away once the shell exists; its claims become the shell's tests.
