# AskStage: page contract

Version 1.12 (version 1 **frozen** on 2026-12-06; 1.1 to 1.12 add to it, and 1.3, 1.5, 1.8, 1.10 and 1.12 narrow it as section 1 allows for security; 1.6 is Issue #196's) · evidence: the claims, first asserted by the spike in Chromium 159, now held by the shell's and the session process's tests (section 10)

This is the contract between a page an agent writes and the AskStage shell: how the agent declares questions and pages, what a page's document may do, the six messages between page and shell, and what the five tools carry for pages. It is the one public interface of AskStage: a page written against version 1 works in every shell that serves version 1.

Claim IDs in brackets, such as [A3], point to the evidence: the tests named after them, which `shell-seams.md` (section 6) lists. The spike that first asserted them, with `spike/CLAIMS.md` and `spike/RESULTS.md`, is in the repository's history at commit `347a58b`. The threats and what is left open are in `threat-model.md`.

Change note, 2026-12-07 (Issue #23): when `spike/` was deleted, this document's informative pointers to it were retargeted to the tests that now hold the claims and to `shell-seams.md`, section 6. No message, field, limit, source value or rule changed, and the version stays 1.

Change note, 2026-12-07 (Issue #19): version 1.1 adds the `update` action `feedback` (section 6.2), which hands the shell a drafted Issue for its feedback dialog. It is an addition: nothing a page sees or sends changed.

Change note, 2026-12-07 (stream S5; Issues #29 and #22): section 6.3 says how the plain form keeps a free answer over the value limit of section 5.2 (the text stays, with a notice, and nothing is sent); the C2 paragraph says what Chromium measured for notifications on an insecure origin; the pointers for C2, C3 and D11 name the S5 tests. These clarify, add no message, field or limit, and the version stays 1.1. A LAN address that is an IPv6 literal needs a host name in AskStage's setting, since the frame's policy cannot name an IPv6 host (`threat-model.md`, T-8).

Change note, 2026-12-08 (Issue #87): the glossary row "Question" says the topic is optional, as section 3 already did. No message, field or limit changed, and the version stays 1.1.

Change note, 2026-12-08 (Issue #82): version 1.2 adds named links: the optional `links` of the ask and of a question (sections 3 and 3.1) and the `update` action `links` (section 6.2). It is an addition: nothing a page sees or sends changed, and a page is told nothing about links. The claims of group F (section 3.1) are new.

Change note, 2026-12-08 (Issue #124; the PO's answers on #99): the built-in view shows the pictures of the project that the open document names and follows its links to other Markdown files of the project (section 3.1, "What the shell does"). How the view draws a file is informative: no field, kind, limit of the ask or message of a page changed, and the version stays 1.2.

Change note, 2026-12-10 (Issue #162; the PO's decisions D2, D7 and D12 on #160): version 1.3 makes a plain question's `text` and each option's `description` Markdown, drawn by the Markdown view's builder, and lets them write links, `[label](target)`, to web addresses and to files of the project (sections 3 and 3.1). Each inline link is held to the rules of a declared link, so an `ask` or an `update` whose text writes a link that breaks one is refused, naming the link: this narrows what a plain text admits, which section 1 allows for security, and closes the part of `threat-model.md` T-10 and T-16 that a text turned into links would open (a control the agent worded, that opens an address or a file). A question's links become one set, derived from its text, then its descriptions, then its declared links not cited, of at most ten (section 3.1); the shell makes a citation of a link in the text and opens a web page or a document for its application at one click, which amends [F4] (section 3.1). No message of section 5 changed, a page is told nothing about links, and a text that writes no link is drawn as before, except that Markdown in it is now formatted.

Change note, 2026-12-10 (Issue #163; the PO's decisions D1, D4, D5 and D7 on #160): version 1.4 adds a link kind, the **source file**, and **lines** to a target (section 3.1). A source file is a file of the project of one of a listed set of text types (programs, configuration, markup), read in the built-in view beside the question and never handed to an application: it has no "Open in its application", and no request opens it. A target of a Markdown file or of a source file may end in `:12` or `:12-25`, the lines a citation points at; the lines are the citation's, as the anchor is, and are not part of the link. This widens what a `file` and an inline link admit (the listed types, the lines), which amends three sentences of section 3.1 marked "Was:"; the declared limits of the ask do not change otherwise, and no message of section 5 changed. The board protocol's version is 1.7 (the link kind `source`). The claim [F12] is new.

Change note, 2026-12-10 (Issue #165; the PO's decision D3 on #160): version 1.5 adds the message `cite` (section 5.7): a page names one of its question's declared links by its name, and the shell shows it beside the question, marked "Asked by the page", when the user has just acted in the page; a web address or a document is only shown in the Links dialog. It is the first message of a page that is not an answer or `ready`, and it amends [F6] (below, marked "Was:"). A page is still told nothing of a link's number, path or address, and nothing of what came of the message. `cite` takes exact fields, which narrows what the shell ignores (section 1, security). The claim [F13] is new.

Change note, 2026-12-11 (Issue #196; the PO's decisions on the mockup of 2026-12-11): version 1.6 admits three more document types, the Apple iWork documents `numbers`, `pages` and `key` (section 3.1). Because `key` is also the name a private key is often given, these three are held to the source file's rules on names (a segment that starts with `.`, a segment named for a secret), and the session process opens one only when it is a regular file that starts with the ZIP signature, as a single-file iWork document does; a package (a folder) is refused as any file that is not regular. The citation's title is replaced by a tooltip of detail, the shell's own, on hover and on focus (section 3.1, "What the shell does"); the accessible name does not change. How a link is drawn (a service's mark and a word for a web address the shell recognizes, a word for a file's language or format) is informative and comes from the target alone. No message of section 5 changed. Was: the documents stopped at `webp`, and the citation had a `title`.

Change note, 2026-12-11 (Issue #197; the PO's approval of the file view's mockups): version 1.7, after 1.6 (Issue #196), adds to the chat: the event `chat` of `collect` takes an optional `about`, and the `update` action `reply` an optional `thread` (sections 6.2 and 6.3). `about` says which file a message of the user is about and what the user chose in it: the path of a declared link, the lines or the heading, the passage the user selected (at most 1,000 characters) and, for a question pinned to a passage, a thread's ID, which a reply may name so that it shows in that thread of the board. It is an addition: an agent that knows nothing of it ignores the field, and a message without it is a chat message as before. It amends [F6] (below, marked "Was:"): a message about a file is the one thing of a link that reaches the agent, and only by the user's own act, with the file's path (never a number) and only text the user selected. A page is told nothing. The board protocol's version is 1.8, the input format's 1.3 and the output format's 1.1. The claim [F14] is new.

Change note, 2026-12-11 (Issues #204, #205 and #208): the shell no longer draws an answers drawer or its tab over the page frame; "Send" is one place, the review that the header's "Review and send (n)" opens, and Postpone and Decline… are icon buttons in the frame's head line. The advice of section 4 to leave the frame's bottom edge near its right corner clear no longer applies. No message, field, limit or claim of a page changed, and the version stays 1.7.

Change note, 2026-12-11 (Issue #211; the PO's decision that silent send is always on, #206, and that one act gives at most one answer to each question): version 1.8 makes a page's `answer` need the user's act. An interaction on a page is not an answer: a page hands over `answer` only from an explicit act of confirmation, a confirm control of its own, and the shell takes it only while the browser shows a transient user activation and the page's frame holds the focus, the mechanism `cite` already uses (section 5.7), and takes at most one answer to each question for each act: a page may answer several of its own questions from one act, never the same one twice. Otherwise it refuses with the new reasons `no-user-act` and `repeated-answer` (section 5.2), told as every refusal is. This narrows what a version 1 page may do, which section 1 allows when it closes an area of `threat-model.md`: it closes the part of T-4 that rested on the user's looking at an answer before "Send" (silent send shows none) and says in T-4 and T-16 what it does not prove. A major is not taken: a page lives for one session, the skill that ships with the shell tells the agent how to write one, and what a page already written loses is its answers handed over without a click, which now come back in `state` as not held, so that the page draws what the shell holds. `value` stays any JSON within the limits of section 5.2. Section 4.6 says what a page does; no field, no message type and no limit changed. Was: a page handed over an answer "as soon as the user's input makes one", and the shell took any that was well formed.

Change note, 2026-12-12 (Issue #231; the PO's decision on the mockup of 2026-12-12, "a field of the Send"): version 1.9 adds the user's **note** to a Send. The review takes an optional note for the agent, and the shell's `send` carries it (board protocol 1.9); `collect` returns it as the event `note`, after the answers of that Send, naming the questions it answered (section 6.3; output format 1.2). It is an addition: a Send without a note gives the same events as before, and an agent that knows nothing of the event ignores it. The note is the user's text, typed in the shell's own dialog, which a page cannot read or write; the session process refuses the whole Send when the note is over 2,000 characters, holds a character that does not show or that reorders the text (a line break and a tab are kept, and so are the joiners and the variation selector an emoji needs) or holds nothing that shows. A page is told nothing of it. The silent Send and "Send and close" carry no note. The claim [E9] is new. No message of a page changed.

Change note, 2026-12-12 (Issue #233; found by the security review of #231): version 1.10 holds the user's chat message (the event `chat`'s `text`), a decline's reason (`declined`'s `reason`) and, with Issue #248, the free text of a plain answer (`value.text`) to the rule of the note (1.9): line breaks and tabs, the joiners and the variation selector only inside an emoji, no other character that does not show or that reorders the text, and something that shows. The session process refuses a message, a reason or a plain answer's text that breaks it, and the shell names the character before the user sends (the plain form keeps the text as typed and hands the session no answer until it is removed, as for a text over the value limit). This narrows what the user's text admits, which section 1 allows for security: a page could ask the user to paste a text whose hidden characters reach the agent as the user's words. No message of a page, field or limit changed, and the board protocol's version stays 1.10. The claim [E9] covers it.

Change note, 2026-12-12 (Issue #155; the PO's request for a zoom control): version 1.11 adds the message `size`, from the page to the shell: `{ askstage: 1, type: "size", width, height }`, the size of the page's content in CSS pixels (section 5.8). The shell's new zoom control in the page frame's head scales the page's frame as a whole, from 40% to 200%, and uses the size for one thing: the scale that "Width" and "Whole page" choose when the user presses them. It is an addition: a page that never posts it works as before, with those two buttons off. A `size` with a field it does not name is refused, the second message after `cite` to which section 1's exception for security applies, and any `size` the shell does not take is dropped with no word to the page. It closes no area of `threat-model.md` but is held to T-4: what a page can do with the size is to choose the scale of its own frame, within 40% to 200%, on the user's press. No other message changed.

Change note, 2026-12-13 (Issue #253; the PO's decision on the Issue): version 1.12 lets the reference beside the question follow a page's citations. The shell no longer waits for the user's activation to lapse after a citation it honoured ("one act, one citation", the latch) nor keeps a second between two: a `cite` is honoured whenever the user's act holds (section 5.7), so a page whose elements cite their sources, a diagram say, replaces the reference at each click. In the pane the focus stays in the page, and the pane announces the new reference to assistive technology; the view's dialog under 700 px wide and the Links dialog take the focus as before. The message, its fields and what a page is told (nothing) are unchanged; what is still dropped is listed in section 5.7. It loosens a drop condition, and narrows one for security (section 1; `threat-model.md` T-16, the dismissal latch): once the user closes a reference the page asked for, the shell drops the page's citations until it has seen the user's activation lapse, so a page cannot bring back what the user just closed. T-16 records what it leaves open. No other message changed.

## 1. What is frozen, and how it may change

Frozen:

- the ask's declaration of questions, pages and links (sections 3 and 3.1);
- the environment of a page's document: its file, its frame, its policy (section 4);
- the messages `ready`, `answer`, `state` and `closed` (section 5), from 1.5 `cite` (section 5.7) and from 1.11 `size` (section 5.8);
- what the tools carry for pages, closing, activity and chat (section 6).

Not frozen: the routes between the shell and the session process, the shell's layout, and the tools' fields that this document does not name.

Informative, not frozen: some passages of the frozen sections say how this release does a thing, so that the evidence can be read. They may change without a new version:

- the address a page is served at, and the ticket's size and lifetime (section 4.2, steps 1 to 4). Frozen is that a page is a document of its own, served once, with the headers of section 4.2, to a frame that holds no token;
- how the file reader refuses a link (section 4.1). Frozen is that a link is refused;
- the names of the reasons in the table of section 5.2, which no page and no agent receives. Frozen are the conditions;
- the hold on "Send" and the interval of section 5.2;
- what the shell does with a `size` (section 5.8): the zoom control's steps, its range of 40% to 200%, the rule of its fits and the pace the console is told of. Frozen are the message, its fields and limits, and that a size is never told back to the page nor changes the scale by itself;
- where the shell lists links, how the built-in view draws a Markdown file and the size it reads up to (section 3.1). Frozen are the fields, the kinds, what each kind admits, and that a link opens only by the user's act on the shell's own control.

Rules of change:

- Version 1 changes only by addition: a new optional field, a new message type, a wider policy. Nothing is removed, renamed or narrowed, with one exception: security.
- **Security comes first.** AskStage, in the shell or in the session process, may narrow the policy, the list of hosts, a limit or what a one-line text admits (section 3), may refuse, delay or coalesce a page's messages, and may refuse an input of a tool (section 6), when that closes an area of `threat-model.md`. Such a change says which area it closes and updates both documents in the same pull request. A page therefore treats what section 4.3 allows as something it may lose: without its libraries, fonts and features it must still say `ready`, show its questions and hand over answers. It learns what the shell holds from `state`, never from what it posted.
- A page ignores a field or a message type it does not know. The shell ignores a field it does not know and refuses a message type it does not know, with one exception that security asks for: a `cite` or a `size` with a field it does not name is refused (sections 5.7 and 5.8; `threat-model.md`, T-16 and T-4).
- The `askstage` of the envelope is the contract's major version. An addition makes a minor version, as in the `major.minor` scheme the session process uses for its schema sets (`packages/contract/src/versions.ts`: a receiver compares the major only); the bridge follows that scheme without being one of those sets.
- Page and shell do not negotiate, which is why `state` advertises nothing. A page lives for one session and is written by an agent whose instructions ship with the shell that serves it, so a page that uses an addition is written for a shell that has it.
- A change that breaks a page takes a new major (`askstage: 2`). A shell serves its own major only and refuses a message of another one.
- Each change updates this document and the claims' tests, listed in `shell-seams.md` (section 6), in the same pull request.

## 2. Terms

| Term | Meaning |
|---|---|
| Ask | One set of questions opened by one `ask` call: one board, one chat thread. |
| Session | The agent's session: one session process and one session folder, for any number of asks. Where the shell speaks to the user ("this session", "the agent closed the session") it means the ask on screen. |
| Question | One thing to decide, with an ID and a title, and optionally a topic. |
| Page | One HTML file the agent wrote, which answers one or more questions of the ask. |
| Plain question | A question with no page, shown by the shell's built-in renderer. |
| Revision | A page's content as the session process read it. It starts at 1 and goes up by one each time the agent declares the file again, also after the page was removed: a file's number is never used twice in an ask. Two files can be at the same number, so a page is told apart by its file and its revision together [D5, D10]. |
| Wording | A question as it is declared now. Its number starts at 1, goes up by one at each `change`, and is never used twice for an ID in an ask, also when the question is deleted and its ID used again [D10, E7]. |
| Draft | An answer a page (or the plain renderer) handed to the shell, not sent yet. The list shows it as "Ready to send". |
| Sent answer | A draft the user sent. Only sent answers reach the agent. |
| Shell | The board in the browser. It holds the token. |
| Session process | The local process that serves the shell and runs the tools. |
| Pages folder | `.askstage/pages/` under the project root, the only place page files are read from. |
| Link | A name and a target the agent attaches to the ask or to a question: a web address, or a file of the project. Material for the user to look at; it carries no answer (section 3.1). |

## 3. The ask

The agent declares everything in the input of `ask`. Unknown fields are refused, so that a retired field fails loudly [D4].

```json
{
  "askId": "notif-req-k3f9",
  "title": "Notification service · requirements review",
  "agentName": "Agent",
  "links": [
    { "name": "Requirements, draft 3", "file": "docs/requirements.md" }
  ],
  "questions": [
    { "id": "guarantee", "title": "Delivery guarantee", "topic": "Delivery",
      "links": [ { "name": "Delivery figures", "file": "docs/delivery figures.xlsx" },
                 { "name": "At-least-once delivery", "url": "https://example.com/delivery#at-least-once" } ] },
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
| `questions[].plain` | The built-in form. No other field than the ones below. |
| `plain.text` | Required. 1 to 4,000 characters; it may hold line breaks. Markdown (added in 1.3): headings, paragraphs, emphasis, lists, quotations, inline code, code blocks, tables, rules, and links (section 3.1). Markup written in it shows as text. |
| `plain.options` | Optional. At most 20 options. |
| `plain.options[].id` | Required. Same alphabet and length as `askId`. Unique in the question. |
| `plain.options[].label` | Required. One line, 200 characters at most. |
| `plain.options[].description` | Optional. 1 to 4,000 characters. Markdown as `text` is (added in 1.3); the shell draws it as words inside the option's control, and its links stand under the option. |
| `plain.options[].recommended` | Optional boolean. The option is labelled as recommended; nothing starts chosen. |
| `plain.multiple` | Optional boolean, default false: several options may be chosen. |
| `plain.free` | Optional boolean, default true: a free answer is offered. |
| `pages` | Optional. At most 50 pages. |
| `pages[].file` | Required. A path under the pages folder (section 4.1), 255 characters at most. A page is identified by its `file`. |
| `pages[].questions` | Required. At least one question ID of this ask, none twice. |
| `links` | Optional (added in 1.2). The ask's own links, 20 at most; each question's are counted apart (section 3.1). |
| `questions[].links` | Optional (added in 1.2). At most 10 links for that question, **counting the links its text and its descriptions write** (added in 1.3: section 3.1); the declared ones count inside the question's 12,000 characters. A question shown by a page and a plain question may both have them. |
| `links[].name` | Required. One line, 120 characters at most. |
| `links[].url` | A web address, 2,000 characters at most (section 3.1). |
| `links[].file` | A file of the project, as a relative path of 512 characters at most (section 3.1). |

Rules:

- Every question is answered in exactly one way: it is listed by exactly one page, or it has `plain`. A question with both, with neither, or listed by two pages makes the ask invalid.
- "One line" means a text of 1 to the stated number of characters (UTF-16 code units, as `length` gives them) for which both of these hold once U+200C, U+200D and U+FE0F are set aside, the three that honest text needs:
  1. it holds no code point of the Unicode categories Cc (the controls: C0, DEL, C1), Cf (the format characters: the direction controls, the zero-width space, the word joiner, the byte-order mark, the tag characters), Zl or Zp (the line and paragraph separators), Cs (a lone surrogate) or Co (private use), and none with the property `Default_Ignorable_Code_Point` (the soft hyphen, the variation selectors, the fillers);
  2. it holds at least one code point of a category L, N, P or S (a letter, a number, a punctuation mark, a symbol) other than these seven, which show nothing: U+115F, U+1160, U+2800, U+3164, U+FFA0, U+FFFC, U+1D159. White space or combining marks alone are therefore refused.

  The session process is the judge: the categories are those of the Unicode version its runtime carries, and a text is one line when the session process took it [D2, E7]. The shell shows a one-line text beside its own words. The rule takes out what cannot be seen; it cannot make every text read as what it holds: marks drawn over letters, and letters of a right-to-left script placed to reorder a line, pass it (`threat-model.md`, T-10).
- Everything the agent supplies here is shown by the shell as text, never as markup. A plain question's `text` and `description` are Markdown (1.3), and the shell turns them into elements itself, one at a time, from the parser's token list: markup written in them is shown as text, no picture of the web is loaded and nothing is fetched, and no script of theirs runs (section 3.1, [F3]).
- The ask has no `items`, `delivery` or `presentation` fields: there are no widgets, an answer always waits for the user's "Send", and the shell chooses the form of the list. An ask that carries one of them is invalid [D4].
- A recommended option is only labelled; nothing starts chosen.

### 3.1 Links

Added in 1.2. A link is material the user may look at before answering: a specification, a sheet of figures, a page of documentation. It is never a question and carries no answer. Every link has a `name` and exactly one target, `url` or `file`; a link with both, with neither or with any other field makes the ask invalid [F1].

**The kind** is derived from the target, never declared:

| Kind | Target | What the shell offers |
|---|---|---|
| Web page | `url` | "Open in a new tab": the user's browser opens the address |
| Markdown file | `file` ending in `.md` or `.markdown` | "Read here", the shell's built-in view, and "Open in its application" |
| Document | any other admitted `file` | "Open in its application": the session process asks the system to open the file |
| Source file (added in 1.4) | `file` ending in a source type (below) | "Read here" only: the built-in view shows its text beside the question, with its lines numbered; it is never opened in an application |

**Links in the text** (added in 1.3). A plain question's `text` and each option's `description` may write links as `[label](target)`: the label is the link's name (one line of 1 to 120 characters; a backslash escape is read and the backticks of a code span are dropped, nothing else), and the target is either a web address, with the grammar of `url` below, or a path of the project relative to its root, with the grammar of `file` below, optionally followed by `#` and an anchor. The target is written as in a Markdown document at the project's root: its segments are percent-decoded once, `.` is followed and `..` may not leave the project. A target that is anything else (another scheme such as `javascript:` or `file:`, a `//`, a `/` first, a `?`, a backslash, an anchor alone), or whose file has an extension not on the list (so `src/a.exe` is refused as any file of a type that is not on the list), makes the `ask` or `update` invalid, naming the link and the field; so does a label that is not one line, and a file that is not there when the question is declared or its text changed ([F2], through the same reader). From 1.4 the target may end in lines (below) and may name a source file. Was: no new type and no line range were admitted. What is a link here: a `[label](target)` outside a fenced code block and a code span, whose target holds no blank or control character, has balanced parentheses and no title; a picture (`![alt](target)`) is not a link; a text in an indented code block that looks like a link is one. A reference link, an autolink and a bare address are not found: the shell draws them as text, never as a control. A backtick fence whose info string holds a backtick is not a fence. An anchor is held to what a link's name is (one line, no control, format or invisible character, written or percent-escaped). A line shaped like a reference definition (`[Note]: text`) is drawn as its text. [F10]

**One set of links.** The session process derives a question's links: the links of the text in order, then those of the options' descriptions in order, then the declared `links` not already cited. A target cited twice counts once (a web address as written, a file by its path; the anchor is not part of it): the first citation gives the link its place and its name. A declared link of a cited target takes that link's place and gives its own name, the first one that names it; declared links are never merged with one another, nor with a cited target a second time, as in 1.2: two declared links to one file are two links. Each link takes a number as any link does, and the shell names it by that number. At most 10 links in all, cited and declared together, else the `ask` or `update` is refused naming the question. The text and a description keep their 4,000 characters, and the question its 12,000, counted on its declaration as the agent wrote it (the derived set is not counted twice). Replacing a question's `plain` (`change`) or its links (`links`) derives the set again, with new numbers: the old ones are retired and a request that names one is refused as a replaced link [F7]. A question moved to a page keeps only its declared links, again with new numbers. `fetch` returns the declaration as the agent wrote it, never the derived set [F6]. [F10]

**`url`.** An absolute address of 1 to 2,000 characters, written in ASCII exactly as it is to be opened:

- the scheme `http` or `https` in lower case, then `://`;
- a host of lower-case letters, digits, `-` and `.` (a name in another script in its `xn--` form), and optionally `:` and a port, a number from 1 to 65535 written in digits with no leading zero (`:080` is refused: the browser would read it as 80);
- then optionally a path, a query and a fragment, made only of letters, digits and ``-._~:/?#[]@!$&'()*+,;=%``;
- no user name or password (no `@` before the path), no blank, no `\`, and no character outside ASCII: a letter of another script in a path is percent-encoded by the agent.

The session process keeps the address as given and changes nothing in it, so what `fetch` returns, what the shell shows and what the browser is handed are the same text [F1]. An address the browser would read as another host than the one written (a number in place of a name, such as `0x7f.1`) is shown and not opened [F4].

**`file`.** A path relative to the project root (the root of section 4.1), of 1 to 512 characters:

- its segments are separated by `/`; none is empty, `.` or `..`; it does not start with `/`, and it holds no `\`;
- each segment passes the one-line rule of section 3, and a segment is stricter than a line: it holds none of U+200C, U+200D and U+FE0F (which the one-line rule sets aside; an emoji written with U+FE0F is refused, and the agent writes it without the selector), no blank other than the plain space (U+0020) inside it or at either edge (a no-break space, an ideographic space and any other blank of category Zs are refused), none of the letters and symbols that show nothing which the one-line rule keeps in its own list (U+2800 the braille blank, U+FFFC the object replacement character, U+1D159, the Hangul fillers), U+16FE4 (the Khitan small script filler), the code points of the Unicode property `Default_Ignorable_Code_Point`, every unassigned code point and noncharacter (category `Cn`: U+0378, U+FFFF) and every private-use code point (category `Co`: U+E000), and it neither starts nor ends with a space. So a name may hold plain spaces and letters, marks and digits of any script, and nothing that does not show [F1];
- its last segment ends in one of these extensions, compared without case: `md`, `markdown`, `txt`, `csv`, `tsv`, `pdf`, `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`, from 1.6 `numbers`, `pages`, `key` (held to the source file's rules on names, below, and opened only when the file starts with the ZIP signature), `png`, `jpg`, `jpeg`, `gif`, `webp`, or, from 1.4, one of the **source types** below. The first list holds documents the system shows; a program, a script, an HTML file and a format that carries macros are not on it as documents (the shell never hands them to the system), and a file of any other type cannot be a link [F1]. Was: a program, a script and an HTML file were not on the list at all;
- when the link is declared the file must be there: opened with no symbolic link followed at any position of the path, a regular file with one name, as section 4.1 says for a page file. A refusal never depends on what a link points to, and the `ask` or `update` that named the file changes nothing [F2].

Nothing of the file is read at the declaration. The built-in view reads it when the user asks, each time, with the same rules, so it shows the file as it is then; the application the system starts opens the file itself.

**Source files and lines** (added in 1.4). The source types, compared without case, are `ts`, `tsx`, `js`, `jsx`, `mjs`, `cjs`, `json`, `jsonc`, `yaml`, `yml`, `toml`, `css`, `scss`, `html`, `xml`, `sh`, `bash`, `zsh`, `py`, `rb`, `go`, `rs`, `java`, `kt`, `swift`, `c`, `h`, `cpp`, `hpp`, `cs` and `sql`. They are the text a reader of a project cites. Why each family is there, so the list can be cut: programs and scripts, because a citation points at code; `json`, `yaml`, `toml`, `xml`, because configuration is cited as code is; `css`, `html`, `scss`, because the view shows them as text, never as a page. What is not on the list, and why: `env`, `pem`, `key`, `crt` and `ini` hold or may hold secrets; `lock` files are large and machine-written; `txt` stays a document, as in 1.2. A source file is refused as a link, naming the reason, when any segment of its path starts with `.` (a dotfile, or a file in a folder such as `.git`, `.ssh` or `.github`, where a project keeps its secrets and its hidden state), and when its name is a lock file (`package-lock.json`, `yarn.lock`, a stem ending in `-lock`, `_lock`, `.lock` or `-shrinkwrap`). A source file is also refused, naming the reason, when a segment of its path is named for a secret: its words, split on `-`, `_`, `.` and a change of case and compared without case, include `secret`, `secrets`, `credential`, `credentials`, `password`, `passwords`, `passwd`, `tfvars`, `serviceaccount` (also written `service-account`) or `adminsdk`, or, for the file's own name in a `json`, `jsonc`, `yaml`, `yml` or `toml` file, `env` (`prod.env.yaml`); a type's own words never decide (`key` and `token` are not on it, so `keyboard.ts` and `tokens.css` are read). The reason: such files hold a project's secrets under a type the list admits, and the view would show them. A Markdown file and a document keep the rules of 1.2 for dots. The view reads a source file by the same reader as a Markdown file: no symbolic link at any position, a regular file with one name inside the project, at most 512 KiB, UTF-8 text with no NUL byte; it reads again on request. A source file takes no `via`: no document is followed from it, and no picture is read for it. A request to open one is refused as a link of the wrong kind and the session process never starts the system's opener for it [F12].

**Lines** (added in 1.4). The target of a Markdown file or of a source file may end in `:` and a line number, or two, `:12` or `:12-25`: whole numbers of 1 to 1,000,000 written in digits (at most seven), the first no later than the last, naming at most 500 lines (so `:1-501` is refused: cite a passage, or the whole file). A target with lines and an anchor is refused (it takes one of them), and so is one on a document, a picture or a web address. The lines are the citation's, as the anchor is: they are cut off before the target is read as a path, never reach the session process in a request, and one file cited twice with different lines is one link. The shell shows the cited lines first, marked and scrolled into view, with a choice to read the whole file; lines past the end of the file are said, and the whole file is shown. [F12]

**What a link is not:**

- **Not part of the wording.** Replacing a question's links (section 6.2) keeps its wording number and its draft [F7].
- **Not shown to a page.** `state` carries no link, and no message of the shell to a page names one: a page learns no link's number, path or address, and is not told whether a citation of its own was shown [F6]. From 1.5 a page may ask the shell to show one of its question's declared links, by the name the agent gave it, on the user's act (section 5.7) [F13]. Was: no message of section 5 names a link: a page refers to a link by its name, in words, and cannot open one [F6].
- **Not reported to the agent.** No tool and no event says that the user opened or read a link [F6].

**What the shell does** (the duties are frozen; where and how are informative):

- It lists the links of the ask and of the questions in view, each with its name as text, its kind and its target in full, before any control that opens it [F4]. Amended in 1.3 for a citation (below): the whole target is in the citation's title and accessible name and in the list, and the click opens at once, by the PO's decision D2. Was: the target is read before any control that opens it.
- A web address opens only by the user's act on the shell's control, in a new tab that cannot reach the board and gets no referrer, and it is the address shown [F4].
- **A citation** (added in 1.3) is a link the text writes, drawn as a small control in the sentence with what the link is (from 1.6: a service's mark and word, the Markdown mark, or a file's word; before, its kind's icon) and its label, isolated in direction. The shell makes one only when the link's target is one of the question's derived set, and acts on that link, by its number, and never on what the text says: a link the session process did not derive is shown as text with its target. The control's accessible name says the kind and the whole target, read from the link, never from the label: it starts with them and puts the label after ("Web page, <address>, opens in a new tab: <label>"). From 1.6 the control has no `title`: the shell shows a tooltip of its own on hover and on focus, with what the link is (a service and its type and number, as "GitHub pull request #232", or a file's kind), its parts (repository, project, site; path and section or lines), the whole target and where it opens, all from the target. A web address is recognized as a known service only by its exact host and the shape of its path, never by the label; any other is a web page. Was: a `title` held the kind and the whole target. A link is a citation only when the text writes it as `[label](target)` with a label the name rule accepts: a reference link, an autolink, a bare address or a link with a title is drawn as its words and its target, as text. A web page opens in a new tab as above, at one click; a document for its application is asked of the session process by the link's number as in the next point, at one click, and where that is not offered (a board reached over the network) the citation shows the link in the Links list instead; a Markdown file opens the built-in view, scrolled to the heading the anchor names when the document has it. The shell says under the page's head what a direct opening did or that nothing opened. A citation does nothing for one second after the question is drawn or drawn again, and one that names a link the agent replaced is refused and the question is drawn again [F7, F11]. An option's description is drawn as words in the option's control, a link's label as plain words, and its links stand as citations in a row under the option, outside the control: a control never holds another.
- A file is opened in its application only by the user's act on the shell's control, by the session process, on the machine that runs it. The request names a declared link, never a path; it is refused unless it came to a loopback address, so it is not offered on a board reached over the network [F5].
- The built-in view shows a Markdown file as formatted text that the shell builds from the file's characters: headings, paragraphs, emphasis, lists, quotations, code, tables, rules. Markup written in the file shows as text; no script of it runs; no address is fetched to draw it, and no picture from the web is loaded; an address the document links to is shown in full before the user's browser opens it, `http` and `https` only [F3]; a link to a heading of the same document scrolls the view to that heading, reads no file and sends no request. It reads a file of at most 512 KiB, UTF-8 (informative), and reads again on request. Amended in 1.4: from 700 px wide the view is a pane beside the question, with the page and the answers' controls in place; under it, a dialog. Where it stands is informative; that it opens only by the user's act, and that its close starts the holds of the answers again, is not [F12].
- The view shows a picture the open document names when it is a file of the project of one of the picture types of the list above, and follows a link of the document to another Markdown file of the project, that one only by the user's act on the shell's control, after its path is shown. The target is written relative to the document's own folder; the session process resolves it, refuses one that leaves the project, that the document does not write as a link's or a picture's address, or that is not of those types, and reads it by the rules of a link's file (no symbolic link, one name, a size limit). It starts from a declared link each time, so a link the agent replaced takes its documents and pictures with it [F9]. A file reached this way is shown in the view and nowhere else: it is not opened in an application.
- A source file is shown by the view as numbered lines of text, in at most three inks (keywords, comments, strings), made by the shell's own scanner into text nodes and never into markup, whatever the file holds; a file over the scanner's bound is shown with no colour at all [F12].
- A link the agent replaced since the shell drew it is not opened or read: the request is refused and the list is drawn again [F7].

The claims of 1.3: [F10] a question's text and descriptions write links that are held to the rules of a declared link and derive one set of at most ten, in order, with no duplicate target, numbered, derived again by a new text or new links, and never returned by `fetch`; [F11] a citation is made only for a link of the set, acts by its number, is held for a second and is refused when the link was replaced; markup and script in the text come out as text.

The claim of 1.7: [F14] a chat message may be about a file: the shell names a link of the ask by its number, only a Markdown or a source file, and the session process refuses a number it does not know, a kind it does not read, lines or a heading that break a citation's grammar, both together, and a passage over 1,000 characters or holding a character that does not show or that reorders the text, logging nothing; the agent reads the file's path, never a number; a click on a block sends lines and no text, and nothing is sent before the user presses Send; a reply that names a thread is refused when no message of the ask opened it, and shows in that thread otherwise.

The claim of 1.5: [F13] a page's `cite` is checked to its exact shape, and names one declared link of the questions the shown page answers, by its exact name, and no other (not the ask's, not another page's, not two of one name); a Markdown or source file is read beside the question, marked as the page's, and a web address or a document only brings up the Links dialog, so that no `open` request, tab or opener follows from a page's message; nothing is honoured unless the shell's activation is live and the page's frame holds the focus, nor with a dialog open, nor within a second of the layout moving, nor for what the reference already shows (from 1.12 with no latch and no pause between two citations; Was: nor within a second of the last citation, nor before the activation of the last one had lapsed); a dropped cite gives the user no notice and the page no `state`.

The claim of 1.4: [F12] a source file is a link kind read in the view and never opened in an application (the session process refuses the request and starts no opener); a source target is refused when it names a type not on the list, a dotfile or a folder that starts with a dot, a lock file, or a name for a secret; lines on a target are held to the grammar and the span, are the citation's and never part of the link, and are refused with an anchor or on any other kind; a file with markup in it is drawn as text, and one over the scanner's bound has no colour; the view beside the question starts the holds of the answers again as it opens and as it closes.

The threats, and what stays open, are in `threat-model.md` (T-10, T-16).

## 4. The page

### 4.1 The file

- A page is one HTML document, UTF-8, at most 2 MiB, with its script and style inline.
- Its `file` is a relative path that starts with `.askstage/pages/`, ends in `.html`, and whose segments use only `A-Z a-z 0-9 . _ -`, with no `.` or `..` segment.
- The project root is the one the session process already uses for the agent's files.
- No symbolic link is followed anywhere on the path below the project root. The file is opened in one step that makes the operating system refuse a link at any position, so swapping a name between a check and the open leads nowhere [D5].
- The opened file must be a regular file with one name. A hard link, a folder, a missing file, an oversized file or bytes that are not UTF-8 are refused, and the `ask` or `update` that named the file changes nothing [D5]. A refusal never depends on what a link points to. How (informative): the reader takes the clock before the open, looks at the opened file, whose change time must be older than that reading by more than the file system's step, at the name again after the read, and at the file again, and the change time must be the same at each look, so that a link added and removed at any moment from the open to the end of the read is refused too, as long as the file system's stamps are as the threat model's R-6 says [D5]. A file changed within the last 60 ms (1.1 s on a file system whose stamps have whole seconds) is waited for once, about 65 ms, or up to about 1.2 s on a file system whose stamps have whole seconds (the wait does not stop the session process, and a call that declares several files waits once); a file that keeps changing, or that is still young after that wait, or whose change time is ahead of the clock, is refused as `not-a-file`. What that rests on is in `threat-model.md` (T-6, R-6).
- **The file is read once, when `ask` or `update` declares it.** The session process keeps those bytes as the page's revision and serves only them. Editing the file on disk changes nothing until an `update` declares it again [D5]. HTTP never names a path.

### 4.2 How a page reaches its frame

The shell's own document allows scripts by hash only. A frame filled through `srcdoc` or a `blob:` address inherits that policy, so a page's inline script would not run [A1, A2]. A page is therefore a document of its own, served once with its own policy to a frame that holds no token. The four steps say how this release does it; the address, the ticket's size and its lifetime are informative:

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

Every row below was measured in Chromium 159 and in no other browser. The sandbox and the policy are web standards that Firefox and WebKit implement too, so the rows are what to expect there, but until a run says so they are statements about Chromium: NFR-9 lets the user bring their own browser, and the open measurement is listed in section 10.

| A page can | Evidence |
|---|---|
| run inline script and style, and `eval` | A3 |
| load scripts, styles and fonts from `cdnjs.cloudflare.com`, `cdn.jsdelivr.net` and `unpkg.com` | B6, B8 |
| show images and media given as `data:` or `blob:` | policy |
| post `ready`, `answer`, `cite` and `size` (section 5) to the shell | D1 to D4, F13, D13 |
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

It cannot see another page, another page's questions or answers, a plain question, a link (section 3.1; it may name one of its own question's, section 5.7, and is told nothing of its number, path or address), the chat, the activity line, or the token.

### 4.5 What a page can send out

**A page is confined in what it can do, not in what its code can tell.** The earlier wording "the page cannot send anything" is false. Code in a page can send what the page sees (section 4.4) by three roads:

1. **To the shell**, by the messages of section 5. This is the contract.
2. **To the three CDN hosts.** The page chooses the path and the query of every script, style and font address, and the request leaves with them [B6]. The request carries no `Referer` [B8]. jsDelivr and unpkg serve any npm package, so a page can also load code its author does not control.
3. **Through WebRTC, to any host the page names.** `connect-src` does not cover WebRTC, and Chromium 159 does not implement the `webrtc` directive: it logs "Unrecognized Content-Security-Policy directive" and the packets leave. A TURN user name carries data the page chooses, in clear text [B9]. Firefox and WebKit have open bugs for the same directive and were not measured. Removing the API before the page's script runs would not hold: a `srcdoc` frame the page makes has its own untouched copy [B9]. The policy keeps `webrtc 'block'` so that a browser that implements it closes this road without a change here.

Not shown closed: DNS look-ups through `<link rel="dns-prefetch">` or a WebRTC server name, and `<link rel="preconnect">` [B7].

What this means, and what it does not:

- What can leak is what the page sees: questions the agent wrote itself, what the user enters into that page, including drafts the user never sends, and the look the shell hands it in `state.theme` (5.3): the mode, the colours, the font family names, the radii and the spacing steps, which may come from the user's own token file and so be the same in every project. Nothing else of the session.
- The agent that wrote the page already has all of it except the unsent drafts and the user's look, and usually has a shell on the same machine. The new exposure is code the agent did not write: a library from a CDN, or a page written by an agent that was itself misled by something it read.
- No design in this contract's scope closes road 3, and closing road 2 means dropping the CDNs (decision Q1 discarded that). It is a residual the product owner accepts, listed in `threat-model.md` (R-1).

### 4.6 What a page author must do

- Say `ready` once the page can take messages, and build what it shows from `state`, every time (section 5).
- Hand over an `answer` only from an explicit act of confirmation: a confirm control of the page, drawn from `state`, whose click handler calls `answer` and whose label and `summary` say what is being confirmed (a button that is itself the choice, one for each option, is one). An interaction on a page (a slider's move, a key typed, a choice, a default) is not an answer: it changes what the page draws, and the user confirms it. Never on a timer, on load, on `state` or in bursts: the shell takes an `answer` only while the user has just acted in the page (section 5.2), takes at most one to each question for each act, and refuses the rest (`no-user-act` for want of an act, `repeated-answer` for a second answer to the same question). Give a page with several questions one confirm control, whose click hands over all its answers: a second answer to a question needs a new act, and the shell cannot see one while the browser's activation of the last act lives (about five seconds), so the user waits a moment and confirms again. `value` is free JSON within the limits of section 5.2: the agent puts in it what it needs. A page draws what the shell holds from `state`, never from what it posted, and the agent trusts only what reaches it through `collect`, never what a page shows or does (section 6.3). The review that the header's "Review and send (n)" opens sends what it has shown, and leaves out an answer that changed in the last second (section 5.2).
- Accept a message only when `event.source === window.parent`.
- Make no "Send", "Postpone", "Decline", "Close" or chat control: those are the shell's, and the user is told to trust only the shell's.
- The frame keeps its height: no shell control lies over it, and the review is a dialog over the whole board. Of the shell, the shell draws over the page frame only the recess shadow and, while a pointer rests on or the keyboard focuses Postpone or Decline… in the head line above the frame, their tooltip, which take no input. There is no reserved corner (Issue #208).
- Refer to a link by its name, in words ("see Requirements, under Links"), or cite it with a button that sends `cite` (section 5.7): a page cannot open a link itself, and the shell's list is where the user sees where one goes. Was: a page cannot open a link.
- Turn read-only on `closed`, and show a question whose status is `answered` or `declined` as final.

## 5. Messages

Page and shell talk only with `window.postMessage`. Each message is a plain object:

| Field | Rule |
|---|---|
| `askstage` | The contract's version: `1`. |
| `type` | From a page: `ready`, `answer` or, from 1.5, `cite` and, from 1.11, `size`. From the shell: `state` or `closed`. |

The page posts to `window.parent` with the target origin `"*"`; the page's `frame-ancestors 'self'` guarantees that the parent is the shell. The shell posts to the frame's window with `"*"`, because an opaque origin cannot be named; it posts only to the frame it loaded with a ticket, and only that page's data.

### 5.1 `ready` (page to shell)

```js
{ askstage: 1, type: "ready" }
```

The page is loaded and listening. The shell answers with `state`. A page that never says `ready` receives nothing. The shell says that the page did not start (a duty of the shell, held by a browser test: `shell-seams.md`, section 6).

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
| `summary` | Required unless `value` is `null`. One line, 1 to 200 characters. The shell shows it as text in the review and the list. |

An `answer` makes a **draft**. It replaces the earlier draft of the same question. Nothing reaches the agent until the user sends it from the shell [D4].

An `answer` stands for an act of the user (from 1.8). The shell takes it only while the user has just acted in the page, and tells the page nothing of why it did not (below). `value: null`, a withdrawal, is an answer in this: it needs an act too.

What the shell does with a page's answers, which an author must allow for:

- **It takes an answer on the user's act, at most one to each question for each act** [D12]. The shell cannot see a click inside the page's frame, so it uses what the browser gives, as for a citation (section 5.7; AD-3, AD-18): its own *transient user activation* (`navigator.userActivation.isActive`: a real click or key in the frame raises it in every ancestor window, a script's `postMessage` does not, and it lapses after about five seconds, measured in Chromium) and that the frame holds the focus (`document.activeElement` is the page's frame), so that a click elsewhere in the shell, which raises the activation too, does not count. A browser with no `navigator.userActivation` takes no answer. After it takes an answer to a question it takes no other to that question until it has seen the activation lapse (it looks on each answer and on a short timer while a latch is set), so a page that posts a question's answer twice from one click gets the first, a page may answer several of its own questions from one act, and one that takes the focus back inside the same activation gets nothing more for a question it has answered. The activation is the window's, and a click or key on the shell renews it as one in the frame does, so the lapse is counted from the user's last click or key on the board, within about five seconds of which a second answer to the same question is refused (`repeated-answer`): the page, told by `state` that the shell does not hold it, shows it so, and the notice tells the user to wait a few seconds and confirm again. The latch is the answers' own and lives with the shell, not with the frame: it does not use up the citation's, the user's act that gave a citation may give an answer too, and moving to another page does not clear it. The check is the last of the shell's own, so an answer the shell refuses for another reason does not use the act; one the session process refuses afterwards (`locked`, `closed`, `outdated-page`, `outdated-question`) has used it. What it does not prove: that the act was on the confirm control, or in the page at all. Any click or key of the user while the page holds the focus lets the page hand over one answer to each of its questions, and in Firefox and WebKit (both measured) a page the user clicked once can take the focus back by itself, after a click elsewhere on the board or a message of the shell, and in Firefox one never clicked can, so there a click on the shell is enough. The shell moves the focus off the frame before it opens any modal dialog, because Firefox gives it back to the frame, with a live activation, on closing (`threat-model.md`, T-4 and T-16). It does stop an answer made by a timer, by a default the user never touched, by a library, or by a script that acts without an act of the user.
- **It keeps the last.** The shell passes on one answer of a page at a time (one every 150 ms in the shell, whatever the number of the page's questions); of the answers that arrive meanwhile each question keeps only its last [D9]. Posting an answer does not mean the shell took it: `state` says what it holds.
- **It leaves out an answer changed a moment ago.** When a page hands over or changes an answer, the review, if opened within the next second, leaves that answer out and names it; the review that lists an answer does not change while it is open. Once the user has read an answer's value, every later change to that answer is marked until the user looks again [D8]. The value view spells out characters that do not show [D2]. A page that keeps changing an answer keeps that answer out of the review and nothing else [D9].
- **It sends what was shown.** "Send" names the answers as the shell shows them: the review's Send, which is the only one, acts only once a second has passed from the review's opening and each of the answers has been in view in it; the header's "Review and send (n)" opens it and sends nothing itself. If the session process holds another one by then, nothing is sent [D8].

The shell refuses a message and tells the agent nothing. A `cite` that is dropped is not a refusal in this sense: it is neither told to the user nor answered with `state` (section 5.7). A refusal of any other message from the page's frame is told to the user, in words about what the page sent, once for a burst, while that page is the one shown and the ask is open (on a closed board a refusal is counted and written to the browser's console only, so that the notice never moves the closing notice's buttons; threat model, T-4): the notice speaks of the page shown and goes with its frame (as soon as the user selects a question of another page, whether or not that page loads, or a plain question, or the page is loaded again; another question of the same page keeps it), and a refusal that comes back after the user has left the page goes to the browser's console only. The reasons below are for the page's author, in the browser's console, one line a burst and, while bursts follow one another, at most one line a second, which counts the refusals it stands for. An answer of the page that the session process did not take for a cause that is not the page's is not a refusal of the page and the notice does not count it: an answer lost because the connection dropped is told by the board's "Connection lost" line; one met by a reply the shell does not know, or refused by the session with a reason outside this table, is told in the notice's own words for it ("AskStage could not keep an answer of this page. What AskStage holds is in the question list and in Review and send."), and written to the console with the session's reason. The notice carries only the reasons of this table. A message that did not come from the page's frame (`foreign-source`) is not told to the user: a browser extension or another window can post one, which the user cannot act on, so the shell counts it and writes it to the browser's console only. The same holds for a frame nested inside the page: a page's author who posts from one finds the refusals in the console, and the user sees none. The page is not told why: after a refusal it gets `state` again, once for a burst of refusals, and `state` says what the shell holds [D2]. A message that did not come from the page's frame gets no answer at all. The conditions are frozen; the names of the reasons are informative:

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
| `no-user-act` | the user has not just acted in the page: the browser shows no transient user activation, or the page's frame does not hold the focus (from 1.8) [D12] |
| `repeated-answer` | the act stands but has already given an answer to this question: a second one needs a new act, and the shell sees none while the browser's activation lives, about five seconds after the user's last click or key on the board (from 1.8) [D12] |

### 5.3 `state` (shell to page)

```js
{ askstage: 1, type: "state",
  questions: [
    { id: "guarantee", title: "Delivery guarantee", topic: "Delivery", status: "open",
      answer: { value: "At least once", summary: "At least once", sent: false } },
    { id: "retries", title: "Retry policy", topic: "Delivery", status: "open" }
  ],
  active: "guarantee",
  theme: { mode: "dark", tokens: { "ground": "#09090B", "ink-1": "#FAFAFA", "font-sans": "\"Inter\", system-ui, sans-serif", "radius-control": "6px", "space-2": "8px" /* … */ } },
  closed: null }
```

| Field | Rule |
|---|---|
| `questions` | The questions this page answers, in the ask's order, and no other [D1]. |
| `questions[].status` | `open`, `answered` (sent), `postponed` or `declined`. |
| `questions[].answer` | Present when the shell holds one: the `value` and `summary` as the page gave them, and `sent` (false for a draft, true once sent). |
| `active` | The ID of the question selected in the list when it is one of this page's; otherwise `null` [D1]. |
| `theme.mode` | `dark` or `light`. |
| `theme.tokens` | The shell's design tokens by name, as `DESIGN.md` section 3 lists them, with their values for the current theme and mode and the token files applied: the colours (`ground`, `surface`, `line`, `edge`, `text`, `body`, `muted`, `warn`, `ink-1`, `on-ink`), the fonts (`font-sans`, `font-mono`, `font-brand`), the radii (`radius-control`, `radius-panel`) and the spaces (`space-1` to `space-6`). A font is a list of family **names** only, never a font file, a rule or an address, and the shell's own font files are inline in the shell's document and not available inside the page's frame: a page that names `font-brand` or `font-mono` gets the fallback families of its list, and ends each font stack with a generic family of its own, outside the `var()`. A radius and a space are a number of pixels. The type sizes, the line height, the tracking, the easing, the durations, the target size, the shadow and `animation` are the shell's own and are not sent. Each value is checked by shape before it is sent, and one that fails is left out (threat model, T-14), so a page keeps a fallback for any token. A page may set them as CSS custom properties (`--ground`, `--space-2`) to match the shell, and need not. |
| `closed` | `null`, or `{ by: "user" | "agent", reason?: string }` once the ask is closed. |

The shell sends `state` after each `ready`, again whenever something in it changes (a draft, a sending, a postponement, the selection, the theme, the closing), and after it refused a message of the page (section 5.2). Every `state` is complete: a page rebuilds from the last one and keeps no history.

### 5.4 `closed` (shell to page)

```js
{ askstage: 1, type: "closed", by: "agent", reason: "I have what I need to write the requirements." }
```

The ask was closed, by the user or by the agent (`reason` is the agent's, and is absent when the user closed). The page turns read-only. The shell does not rely on it: it refuses every later `answer`, makes the frame inert and discards the drafts [D6]. A page loaded after the closing learns it from `state.closed`.

### 5.5 Life of a page

- **Load.** The shell loads a page when one of its questions is selected. It may remove the frame when the user moves to another page and load it again later: the page gets its answers back through `state`.
- **Rewrite.** When an `update` declares the file again, the revision goes up, the shell loads it in a new frame with a new ticket, and `state` brings back the drafts and the sent answers of its questions [D7]. The review marks such a draft as made by an earlier version of the page until the new revision hands the answer over again. A draft whose question moved (to another page, to the plain form or away from it), or whose question the agent changed, is dropped (section 6.2) [D10].
- **A frame that navigates or reloads** shows the browser's error page or the session process's refusal, since its ticket is used [B5]. The shell offers to load the page again (a duty of the shell, held by a browser test: `shell-seams.md`, section 6).
- **Closing.** Section 5.4.

### 5.6 A complete page

Each button is the choice itself, so its click is the act of confirmation (section 4.6); a page whose input only prepares an answer (a slider, a field) adds a confirm control whose click calls `answer`. The last lines report the content's size (section 5.8), throttled.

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
  // The content's size for the user's "Width" and "Whole page" (section 5.8): after `ready` and on every change.
  let sizeTimer = 0;
  const postSize = () => {
    if (sizeTimer) return;
    sizeTimer = setTimeout(() => {
      sizeTimer = 0;
      const root = document.documentElement;
      say({ type: "size", width: root.scrollWidth, height: root.scrollHeight });
    }, 250);
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(postSize).observe(document.documentElement);
  say({ type: "ready" });
  postSize();
</script>
```

`packages/view/test/browser/pages/delivery.html` is a fuller page: two questions, what-if controls, a CDN script and style, the theme tokens.

### 5.7 `cite` (page to shell)

Added in 1.5.

```js
{ askstage: 1, type: "cite", link: "Retry loop", lines: "12-25" }
```

| Field | Rule |
|---|---|
| `link` | Required. The `name` of one declared link of the questions this page answers (section 3.1): one line, 120 characters at most. A page never writes a number, a path or an address. |
| `anchor` | Optional. A heading of a Markdown file, with the grammar of a citation's anchor (section 3.1: one line of 1 to 120 characters, with no control, format or invisible character). Never with `lines`. |
| `lines` | Optional. `"12"` or `"12-25"`, a string, with the grammar and the span of a citation's lines (section 3.1: whole numbers of 1 to 1,000,000, the first no later than the last, at most 500 lines). Never with `anchor`. |

The shell **drops** the message, with no word to the page, when: it has a field other than these (the exception of section 1); a field breaks its rule; it names no link, or names two or more, among the declared links of the questions the shown page answers at the revision the shell shows (the ask's own links, the links a text writes and the links of other pages' questions are not among them); it asks a heading of a source file, or a heading or lines of a web address or a document; the user has not just acted in the page (below); a dialog of the shell is open; the layout of the shell moved of its own accord in the last second (the holds of `threat-model.md` T-4 and T-16); or the reference beside the question already shows that link at that place; or, from 1.12, the user closed a reference the page asked for and the shell has not yet seen the activation lapse (the dismissal latch). From 1.12 nothing else: a citation is honoured whenever these hold, however soon after the last one. Was (1.5 to 1.11): also when a citation was honoured in the last second, or since then while the activation it came with had not been seen to lapse (one act, one citation).

**What the shell does with one it honours.** A Markdown file or a source file is read in the built-in view beside the question (the pane from 700 px wide, the dialog under it), at the heading or the lines, or whole, with "Cited section / Whole file" as for any citation, and marked **"Asked by the page"** in its head, as the review marks an answer "Produced by the page", until another reference replaces it or it closes. A web address or a document for its application is not opened: the shell shows the Links dialog at that link, marked the same way, and the user opens it there by the dialog's own controls, held for a second as every row is. The system's opener, a new tab and a request that names a path are never reached from this message [F13].

**The user's act (AD-18).** A click inside the frame never reaches the shell's own events, so the shell uses what the browser gives: its own *transient user activation* (`navigator.userActivation.isActive`: a real click or key in the frame raises it in every ancestor window, a script's `postMessage` does not, and it lapses after about five seconds, measured in Chromium) and that the frame holds the focus (`document.activeElement` is the page's frame), so that a click elsewhere in the shell, which raises the activation too, does not count. A browser with no `navigator.userActivation` honours nothing. What this does not prove: that the click was on the citation, or in the page at all. What stays true is that while the activation of any act of the user in the page lives, a citation or not, the page can show its declared references, one after another, as often as it posts (from 1.12, the PO's decision on Issue #253: the reference follows the user's clicks in the page). What bounds it: only declared links of the shown page's questions, marked as the page's; none while a dialog is open or in the hold after the layout moved, and none for what the reference already shows; a reference shown in the pane leaves the focus in the page, so the page's next click is the user's again, and the pane says what it now shows through a polite live region; the view's dialog under 700 px wide and the Links dialog are modal, take the focus as they open, and move it off the page's frame first, so that no dialog gives it back to the frame on closing, and while one is open no citation is honoured. In Firefox and WebKit (both measured) a page the user clicked once can take the focus back by itself, and in Firefox one never clicked can, so there a click on the shell within about five seconds is enough to let the page show its declared references. `threat-model.md` (T-16) lists what stays open. Was (1.5 to 1.11): one act gave one citation (the shell honoured no other until it had seen the activation lapse), at most one a second, and the focus went to the reference as it opened.

**What a page is told.** Nothing: no reply, no `state`, no notice to the user for a message that was dropped (the shell counts it in the browser's console, one line a burst, with a reason of its own that is no part of section 5.2's table). It is told nothing of the link's number, path or address. What it can still see is what any page sees: its frame's size, which changes when the pane opens, and, under 700 px wide or for a web address or a document, its own focus, which the dialog takes (`threat-model.md`, T-16). In the pane the page keeps the focus, so it sees no `blur` there (from 1.12).

**What a page author does.** A citation is a button whose click handler calls `cite`, never an `<a href>` (the page's policy blocks navigation) and never a call on load, on `state` or on a timer: the shell drops one that does not follow the user's act in the page, and one that does would show a reference the user did not ask for. Each click may cite another link or another place of the same one: the reference follows (from 1.12). The page is written by the agent that declares the links, so it knows the names.

### 5.8 `size` (page to shell)

Added in 1.11. Claim [D13].

```js
{ askstage: 1, type: "size", width: 1400, height: 2000 }
```

| Field | Rule |
|---|---|
| `width` | Required. The width of the page's content in CSS pixels at its current layout, for example `document.documentElement.scrollWidth`: a number from 1 to 100,000, kept as a whole number (rounded). |
| `height` | Required. The same for the height (`scrollHeight`). |

The shell **drops** the message, with no word to the page, when it has a field other than these (the exception of section 1) or a field breaks its rule (not a number, `NaN`, an infinity, under 1 or over 100,000). It keeps the **last** valid size of each frame it loaded and counts, in the browser's console, what comes faster than ten a second (one line a burst, with a reason of its own that is no part of section 5.2's table); the pace never decides which size is kept, and the work for each message is the same however many came. A new frame, such as a new revision of the page, starts with none.

**What the shell does with it.** The zoom control in the head of the page frame scales the frame as a whole, from 40% to 200% (steps of 40, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175 and 200; "Width" and "Whole page" choose a whole percent that is not a step). The frame keeps its box: the page is laid out at the box divided by the scale and drawn at the box's size, so the shell never reads or edits the page (AD-8). The size is read only when the user presses "Width" or "Whole page", and never changes the scale by itself: a later size is kept and does not fit again. Because `scrollWidth` and `scrollHeight` are never less than the page's viewport, which is the box divided by the scale at which the size was measured, an axis that is no more than that viewport (and a pixel) is "no overflow" and constrains nothing: "Width" fits the content's width when it overflows, "Whole page" the smaller scale of the two axes that overflow, and when none overflows the fit is 100%. So from a zoomed-out scale a second press may be needed, and a page that fits already goes to 100%. A page that has reported no size has both buttons off, with the reason "This page does not report its size". The scale is the user's and kept for each page file while the board is loaded; a plain question has none.

**What a page is told.** Nothing: no reply, no `state`. What it can see is what any page sees: its own viewport, which is the box divided by the scale, so it learns the scale the user chose from its own layout, as it could already measure its frame's size (section 4.4).

**What a page author does.** Post `size` once after `ready` and again when the content changes (a `ResizeObserver` on `document.documentElement`), at most every few hundred milliseconds, and post no other numbers. A page that does not post it works as before. Lay the page out in the width it is given: a page that needs a fixed width is what the "Width" button is for.

## 6. The tools

The five tools keep their transport, their epochs and cursors, their paging and the outcomes this section does not name. One of those is named here because it is the fail-closed rule (NFR-4): every tool answers `discarded` for an ask the session process does not know, and never `invalid`, which is for an input that is wrong [E7]. The session process's tests run them over MCP (`shell-seams.md`, section 6, group E).

### 6.1 `ask`

Input: section 3. It returns at once with the board's link and the first cursor.

### 6.2 `update`

`{ askId, actions: [ … ] }`: 1 to 50 actions [E7]. They apply in order, all or none; after them every question must still be answered in exactly one way (section 3).

| Action | Fields | Effect |
|---|---|---|
| `add` | `question`, `after?` | Adds a question (the shape of section 3): after the question whose ID is `after`, or last without it. An ID that was used and deleted in this ask may be used again: the question is then a new wording of that ID, and no answer given to the earlier one is taken for it [E7]. |
| `change` | `questionId`, `title?`, `topic?`, `plain?` | Changes a question's title, topic or plain form. A field that is absent stays as it was; a `plain` that is given replaces the whole form, it is not merged into the earlier one. Giving `plain` to a question that a page shows takes the question off that page [D10]. A new `plain` derives the question's links again from its text and descriptions, with new numbers (section 3.1) [F10]. Its draft is dropped: it was given to the earlier wording [D10]. Refused for a question the user answered or declined: it is final, and a new wording under a sent answer would make the answer say what the user did not [E7]. |
| `delete` | `questionId` | Removes a question and its draft. Refused for a question the user answered or declined: deleting it and adding it again under its ID would reword an answer or answer a decline [E7]. |
| `page` | `file`, `questions` | Declares a page, or declares it again: the file is read now, its revision goes up by one, and it shows exactly the questions listed. **A question listed is taken from wherever it was shown**, another page or the plain form, and loses its draft; the page's other questions keep theirs, marked as made by an earlier revision [D10]. This is how a rewritten page takes effect and how questions are split over pages anew. Refused when a question is named by two `page` actions of one update, and when it would take a plain question the user answered or declined out of its form [D10, E7]. |
| `links` | `links`, `questionId?` | **The links** (added in 1.2). Replaces the whole list of the ask, or with `questionId` the whole list of that question, by the links given (the shape, the checks and the limits of section 3.1, 20 for the ask and 10 for a question, those its text and descriptions write counting among the 10; an empty list removes the declared ones and leaves the cited). It is not a new wording: the question keeps its wording number and its draft [F7]. Refused for a question the user answered or declined: what the user was shown beside a sent answer stays [F7]. |
| `answer` | `questionId`, `value`, `summary` | Records an answer the user gave in the terminal: any value within the limits of section 5.2, and a one-line summary. Its `source` is `terminal`. It is not returned by `collect`. Refused for a question the user answered or declined [E7]. |
| `reply` | `text`, `questionId?`, `to?`, `thread?` | **The agent's side of the chat.** Adds the agent's message, of at most 2,000 characters, to the board's thread. `to` is the cursor of the user's message it answers; it must be a chat message of this ask. Without `to` the agent speaks first. `thread` (added in 1.7) is the `about.thread` of a chat message about a file: the reply then shows in that thread, pinned to its passage in the enlarged view, and in the board's chat as any reply does; it must be the thread of a message of this ask, else the update is refused and changes nothing [F14]. |
| `activity` | `text` | **The activity line.** One line of at most 120 characters, shown beside the agent's state; an empty text clears it. |
| `feedback` | `kind`, `title`, `environment`; for `kind: "bug"` also `happened`, `expected`, `steps`; for `kind: "feedback"` also `change` | **The drafted Issue** (added in 1.1). Opens the shell's dialog "Issue drafted by your agent" with the draft, which the user can edit there before the browser opens GitHub with it. `kind` is `bug` or `feedback`. `title` is one line of at most 200 characters, without the `[bug]` or `[feedback]` prefix that the session process adds. `environment` is one line of at most 500 characters. Each other field is a text of 1 to 2,000 characters. The session process writes the body in the fixed format: the agent's sections, then Session, with counts it takes itself (questions, pages, rewrites), and Pictures. It refuses a draft when any field holds a board, launch or page address, a `t=` parameter or a path into the session folder; when any field holds a character that does not show (a control, format, direction or tag character, a carriage return, a lone surrogate, a zero-width joiner or variation selector outside an emoji, a run of mixed blanks such as a space beside a tab, a blank other than a space, a tab, a no-break space or an ideographic space inside a line, an unassigned code point, or combining marks stacked six deep or one mark twice on a letter; the title is checked after its prefix); and when the address that would open the Issue on GitHub is over 8,000 characters. Blanks at the end of a line are dropped from the address. A later `feedback` replaces the draft. Nothing comes back to the agent: the user decides whether to post the Issue on GitHub. |
| `close` | `reason` | **Closing by the agent.** Required reason: one line of at most 500 characters [E7]. The shell shows it in the notice, in the chat and in the state indicator; pages receive `closed`; drafts are discarded; nothing may follow it in the same update. A closed ask is never reopened. |

- A page left with no question, because its questions were deleted or taken by another page or by a plain form, is removed. There is no action to remove a page [D10, E7].
- Text the agent passes (`text`, `reason`, titles, a draft's fields) is shown as text, never as markup [E2].
- There is no `reopen`: a sent answer is final in its session.
- After a closing, `update` returns the outcome `closed` and changes nothing [E3].

### 6.3 `collect`

The input, the waiting and the paging are those of the `collect` input schema (`packages/contract/src/tools.ts`) and the tool envelopes (`packages/contract/src/schemas/tool-envelopes/`). Each event has a `cursor` and a `when`; only what the user did is an event:

| Event | Fields | When |
|---|---|---|
| `answer` | `questionId`, `value`, `summary`, `source`, `page?` | The user sent an answer. `source` is `page` when a page's script produced the value and the user saw its summary, `plain` when the user entered it in the shell's own form. `page` is `{ file, rev }` when a page produced the value: the revision that produced it, which is an earlier one when the page was rewritten after the user answered [D7]. |
| `declined` | `questionId`, `reason?` | The user declined the question. `reason` is the user's text, of at most 500 characters, held to the note's rule (from 1.10: no character that does not show but line breaks, tabs and those an emoji needs) [E9]. |
| `postponed` | `questionId` | The user postponed it; it may still be answered later. |
| `chat` | `text`, `questionId?`, `change?`, `about?` | **The user's side of the chat.** A message of at most 2,000 characters for the whole board, held from 1.10 to the note's rule (line breaks, tabs and the characters an emoji needs, nothing else that does not show, something that shows) [E9]; with `questionId` and `change: true` it is a change request for that question, whether a page or the plain form shows it. `about` (added in 1.7) is `{ file, lines?, anchor?, quote?, thread? }`: the message is about a file the ask declared a link to, read in the shell's enlarged view. `file` is that link's path as declared (the shell names the link by its number and the session process turns it into the path: the agent never receives a number). `lines` is `"12"` or `"12-25"` and `anchor` a heading as a citation's `#name` writes it, held to the grammar of a citation, never both. `quote` is a passage the user selected in the file, 1 to 1,000 characters, text that shows, with line breaks and tabs but no other control, format or direction character, and is present only when the user selected text: a click on a block names its lines and none of its text. `thread` is the ID of a thread the user opened by asking about a passage; a reply names it (section 6.2). The agent can read the file itself: the link is one it declared [F14]. |
| `note` | `text`, `questionIds` | **The user's note with a Send** (added in 1.9). At most 2,000 characters, typed under the answers in the review; it follows the `answer` events of that Send, and `questionIds` names the questions that Send answered, in the order sent (a long result may hand it over on the next page of `collect`, after them). It is the user's text, with line breaks and tabs and no other character that does not show; a page cannot write it. Read it with those answers [E9]. |
| `closed` | `by: "user"`, `unanswered` | The user closed the session; `unanswered` lists the questions that return as not answered. |

- **The value of a plain answer** is `{ "options": [ … ], "text": "…" }` and nothing else: `options` holds the IDs of the options the user chose, in the order of the declaration (empty when none; one at most unless `multiple`), and `text` the free answer as typed (empty when there is none, and always when `free` is false), held from 1.10 to the note's rule: no character that does not show but line breaks, tabs and those an emoji needs, and something that shows [E9]. One of the two is not empty. The session process holds the plain form to this shape [E8]. The value is held to the limit of section 5.2 like any other: the form does not hand over an answer past it, keeps the text as typed with a notice, and the session holds no answer until the text is short enough. The value of a page's answer is whatever the page handed over (section 5.2).
- `source` has a third value, `terminal`, for an answer the agent recorded with `update` (section 6.2). `collect` never returns it; `fetch` does [E8].
- When the agent closed, the result has the state `closed` and `closed: { by: "agent" }` and no event.
- **A note is not a Send.** The user writes it only in the review, and it reaches the agent only with the answers of a Send that the session took; a Send the session refuses, for a stale answer or for the note itself, logs neither. A note alone goes through the chat [E9].
- **Nothing a page did without the user reaches the agent**: no draft, no count of drafts, no refused message [D4, D6].
- **Nothing about a link reaches the agent but a message about a file**: not that the user opened one, read one, or could not [F6]. What reaches it is what the user says: a chat message with `about`, sent by the user's own act, naming a link of the ask, and the text the user selected [F14]. Was: nothing about a link reached the agent, in any form.
- An agent treats a `value` with `source: "page"` as the output of a program, checks it against what its page can produce, and acts on `value`, not on `summary`. Since 1.8 the value stands for an act of the user in the page, which the shell cannot tell from a click elsewhere in it (section 5.2); the agent trusts what reaches it through `collect`, never what a page shows or does.

### 6.4 `fetch`

`{ askId, questionId }` returns one question as the session process holds it now: its declaration (the links it declared included, never the derived set), its status, the answer held with its `source` (`page`, `plain` or `terminal`), and its page as `{ file, rev, questions }`. It never returns a page's HTML and never a draft [E4]. The largest question with the largest answer fits in one result [E6].

### 6.5 `snapshot`

`{ askId }` writes a static record of the session under `.askstage/snapshots/` and returns its path only [E5]. The record lists the questions with their status and the answers sent, the pages by file and revision, the links by name and target (a question's as the board shows them, the derived set of section 3.1), and the chat thread, each message with the `about` it was sent with. It holds no script, no page content and no draft. Its format is the session process's choice and no part of this contract: the session process writes JSON. It is not a picture of the board and not a copy of a page: the page files are already in the project.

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

**In Codex and Antigravity** (Issue #281) there is no mod, and "Tools only" holds but for the last row: AskStage wakes the idle agent, which then calls `collect`. The result of `ask` carries one more text block, after the JSON, that says how; in Antigravity so does the result of a `collect` on an ask still open. A call from a session whose project folder cannot be told, or in Codex from another folder than the session's, is an error and does nothing.

## 7. Plain HTTP on a LAN

The contract does not depend on a secure context: the ticketed frame, the bridge and the shell's live connection work the same on a LAN host over plain HTTP [C2] (a host name, or an IPv4 address: a frame's policy cannot name an IPv6 literal, so AskStage's link names a host name for one). What is missing there, for the shell and for pages alike: `crypto.subtle`, `crypto.randomUUID`, the clipboard API, screen capture (`getDisplayMedia`), service workers, Web Locks, notifications (Chromium keeps the `Notification` interface and denies the permission) [C1, C2]. `crypto.getRandomValues`, storage, `fetch` and WebSocket remain. The shell's policy follows the address it was asked on. Of the links (section 3.1), a web address and the built-in Markdown view work there as on the machine itself, and the file's text then travels like the rest of the board; "Open in its application" is not offered, since the application would start on the machine that runs the session, not on the one the user sits at. The `Sec-Fetch-*` headers do not reach the server over plain HTTP on a LAN address, so no check may rest on them [C2]. What an eavesdropper gains is in `threat-model.md` (T-8).

## 8. The six questions of the 1.0.0 plan

| Question | Answer | Evidence |
|---|---|---|
| 1. How a page with inline script reaches an opaque-origin frame, and what authorises the request | A document of its own at `/p/<ticket>` with its own policy; a single-use ticket minted for the shell. `srcdoc` and `blob:` cannot work. | A1 to A8 |
| 2. Whether a page can send data out | Not by `fetch`, navigation, forms, windows or downloads. Yes in the path and query of a CDN address, and through WebRTC to any host. The decisions log of the 1.0.0 design was corrected. | B1 to B9 |
| 3. What breaks over plain HTTP on a LAN besides screen capture | The secure-context features of section 7. Beyond features: whoever reads the traffic holds the token and can answer and chat as the user. | C1 to C3; `threat-model.md` T-8 |
| 4. Whether a page can answer a question it does not cover, or name a file outside the folder | No, and no: the shell checks the question against the page's declaration, and a page names no files at all; the agent's `file` is confined to the pages folder. What a page can do to its own answer is bounded too: "Send" sends what the bar shows, and an unsent answer does not outlive a change to its question. | D1 to D5, D8 to D10 |
| 5. What the chat and the activity line do without the mod, and which tool carries closing, activity and chat | Section 6.6. `update` carries `close`, `activity` and `reply`; `collect` carries the user's `chat`. | E1 to E3 |
| 6. What `snapshot` and `fetch` mean for pages | A static record by path; one question's record with the page's file and revision. Neither returns HTML or drafts. | E4, E5 |

## 9. Defaults taken

Choices this document makes that no decision fixed. Each can be widened later without breaking a page.

- A page's answer (1.8). The PO decided on #211 that one act gives at most one answer to each question: a page may answer several of its own questions from one act, and a second answer to the same question needs a new act (the price: a second confirm of the same question within about five seconds of the user's last click or key on the board is refused and repeated, section 5.2, so a page does well to have one confirm for all its answers). Was: a default taken at first, one answer for each act of any question. The defaults taken: a withdrawal is an answer; a button that is itself the choice is a confirm control; the latch is separate from the citation's, so that a citation does not starve an answer.
- `'unsafe-eval'` is allowed: with inline script allowed it adds nothing a page could not already do, and libraries need it.
- Fonts may come from the three CDN hosts, because their style sheets point to fonts there; media may be `data:` or `blob:` like images. Workers are not allowed [B3].
- `webrtc 'block'` stays in the policy although no browser enforces it yet.
- The limits: 2 MiB a page, 255 characters its `file`, 100 questions, 50 pages, 12,000 characters a question's declaration, 200 characters a title, 80 a topic or an agent name, 4,000 a plain question's text or an option's description, 20 options, 200 an option's label, 12,000 characters and 32 levels a value, 200 characters a summary, 50 actions an `update`, 120 characters an activity line, 500 a reason, 2,000 a chat message or a reply, 2,000 a note sent with the answers (1.9), 1,000 a passage a message quotes (`about.quote`), 20 links an ask and 10 a question (those its text and descriptions write count), 120 characters a link's name, 2,000 a web address, 512 a file's path, 200 a drafted Issue's title, 500 its environment, 2,000 each of its other sections, 8,000 the address that opens it on GitHub. Informative: 60 seconds a ticket, 64 KiB a request of the shell. A size in characters counts every character of the JSON text, as `JSON.stringify(...).length` gives it.
- A value and a question's declaration are small on purpose. Each travels whole in one tool result (`collect` returns an answer in one piece, `fetch` a question with its answer), and the session process holds a result to 30,000 characters and these two to 12,000 each [E6]. A limit can be raised later without breaking a page and can never be lowered, so version 1 starts from what the tools carry today. A page that needs to hand over more hands over a reference to what the agent already has (an ID, a choice, an order), not the content.
- The pages folder is `.askstage/pages/` and the snapshots folder `.askstage/snapshots/`.
- A decline is its own event (`declined`), not an answer with a flag.
- Links (1.2): a link belongs to the ask or to one question, and its kind comes from its target. A file is refused through any symbolic link and with a second name, as a page file is, although its text reaches only the user: one rule for every file the session process opens for the agent. The extensions a file may have are a short list, and no setting widens it (the PO's answer on #98, 2026-12-08); a type is added by a new minor of this contract, after the security review has said what each system's opener does with it (1.4 added the source types, which no opener ever gets: they are read in the view only). The built-in view shows no image of a source file and follows no link from it: it reads only the file a link names. Its 512 KiB are the shell's and may change without a new version.
- The shell may keep drafts in the session process, in a record no tool reads.
- The hold on "Send" (one second) and the interval in which the shell keeps only a question's last answer (150 ms) are the shell's and may change without a new version.
- Citations from a page (1.5): the name is the link's declared `name`, and only the declared links of the questions the page answers count, not the ask's own; two links of one name in them make the name useless to the page. One citation a second, with the user's act as section 5.7 says. These may be tightened without a new version and widened only by one.

## 10. Running the evidence

```sh
bun run check          # unit and integration tests, on Bun, and the bundle end to end on Node
bun run test:browser   # the browser claims, in Chromium as Playwright 1.65.2 installs it
```

Each test names the claim it holds; `shell-seams.md`, section 6, lists which test holds which claim. CI runs the first and a smoke of the second (`bun run test:browser:smoke`) on Linux on every pull request, and the whole of the second on Linux by hand (`.github/workflows/browser.yml`), so the Linux branch of the page-file reader runs there; the macOS branch runs on a developer's machine. Not measured: Firefox and WebKit. Claim C2, the LAN half of C3 and the chat half of D11 are held by the tests of stream S5 (`lan.browser.ts` and `chat.browser.ts`). The claims of group F (links, section 3.1) are held by the tests `shell-seams.md` lists for them; what each system's opener does with a file was not measured (`threat-model.md`, R-12).
