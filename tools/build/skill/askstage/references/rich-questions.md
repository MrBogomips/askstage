# Writing a heavy question

A question is heavy when it rests on more than one document, weighs three or more options or constraints against each other, concerns a flow or a structure, or cannot be answered without reading something else. Write it as a brief; at the essential level, as the question, its options and what follows from each. A light question stays short: one or two sentences and its options, annotated as below.

## Annotate, at every level

- **Curated Markdown:** short paragraphs, a table for a comparison, a list for constraints, bold for the point that decides; headings only in a brief. No wall of text, no raw address.
- **An acronym or a reference is explained where it first appears** in each question, because the user opens them in any order: the term itself is the link, to the part that matters, and the brackets after it say what that part holds, in a few words. Later mentions in the same question stay plain or linked, without the brackets.

  | Instead of | Write |
  |---|---|
  | `as RFC 9110 says` | `as [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2) (HTTP: which methods can be repeated with the same effect) says` |
  | `see ADR-7` | `see [ADR-7](decisions/0007-queue.md#decision) (one queue for each tenant)` |
  | `blocked by PAY-231` | `blocked by [PAY-231](https://example.atlassian.net/browse/PAY-231) (refunds fail over 10,000 €; open)` |

- **Read it before you say what it holds:** the document, the section, the Issue or ticket and its state. With no source you can vouch for, spell the term out and leave it without a link: never invent an address or an anchor.
- An option's label is plain text: put the annotated term in its description or in the question's text. A title is plain too: use words, not a code alone.
- In a page, a term of the text is a citation button of a declared link, with the same brackets after it (`references/pages.md`, "Citing a link").
- **How many links:** below the deep level, a document or the code may go without one when the annotation already tells the user what they need. Acronyms and references keep theirs.

## The brief

In this order: what is being decided, in one or two sentences; what constrains it, each constraint with its source; the options side by side, in a table when they are compared on the same terms; what follows from each. Then the options, short: a label and one line.

- **Never a bare ID.** Every requirement, decision, risk or ticket a sentence names is a link at that point, to the section (`#req-12`) that matters; so is a file or a document, unless "How many links" above lets it go without. If the user would have to search for it, link it.
- **Link only what the board accepts today.** In a plain question's `text` and option `description`s a link is a Markdown file, a document, a source file, or a web address. Documents: `md`, `markdown`, `txt`, `csv`, `tsv`, `pdf`, `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`, `numbers`, `pages`, `key` (a real iWork file only), and the pictures `png`, `jpg`, `jpeg`, `gif`, `webp`. Source (read beside the question, never opened in an application): `ts`, `tsx`, `js`, `jsx`, `mjs`, `cjs`, `json`, `jsonc`, `yaml`, `yml`, `toml`, `css`, `scss`, `html`, `xml`, `sh`, `bash`, `zsh`, `py`, `rb`, `go`, `rs`, `java`, `kt`, `swift`, `c`, `h`, `cpp`, `hpp`, `cs`, `sql`. A source file is refused when a segment of its path starts with `.`, when it is a lock file, or when a segment is named for a secret (secret, credential, password, passwd, tfvars, service account, admin SDK; `env` in a `json`, `yaml` or `toml` name): name such a file in words. End a target with `:12` or `:12-25`, as `src/retry.ts:40-58`, to point at lines of a Markdown file or a source file: at most 500 lines, never with a `#` anchor. If there is nothing to link, say what it is in words instead of citing a code.
- **Never a code span for a file.** `` `epics.md`:548 `` is text the user has to look for; `[epics, line 548](specs/epics.md:548)` opens it. An identifier in a code span is fine only when it is code, not a reference.
- **Link, do not copy.** Quote at most the few lines the decision turns on; the rest stays in the document, one click away. Cite the narrowest part that holds: a section, not the file.
- **A comparison is a table**, not a paragraph.
- **A flow, a sequence, a state machine, a structure or a trend is a diagram.** Write a page with an inline SVG (`brief.html`), labelled in words, with the text beside it. A plain question's Markdown draws no picture. In a page, a source is cited with a button that calls `cite` (`references/pages.md`, "Citing a link"): one click, as in a plain question's text. When the diagram's elements stand for code or documents, make each element cite its own source, so the reference follows the user's clicks across the diagram (`brief.html`).

## Pointing at the place

The reference view opens a Markdown file at the heading an anchor names, with "Cited section / Whole file", or at the lines a target ends in, marked. An anchor that names no heading opens the file at its top with "This document has no heading for …": the user lands on the wrong place.

- **Every target whole, so it opens wherever the board runs.** A web address with its scheme and host: `https://github.com/owner/repo/pull/232`, never `#232`, `www.…` or a relative address. A file by its whole path from the project root: `design/specs/epics.md:548`, never a bare name (`epics.md`), `./`, `../` or a path from the folder you work in; never a `/` or `~` path, which the board refuses and which would show the user's folders. Check the path with `ls` from the project root before you ask.
- **Prefer the heading.** When what you cite has a heading of its own (a requirement `#### REQ-001: …`, a decision, a section), link the heading, not its lines: the view shows the whole section, and the anchor stays right when the file changes above it.
- **Find the heading, do not guess it:** `grep -nE '^#{1,6} ' specs/requirements.md`, and make the slug from the text after the `#`s, as GitHub does:
  1. lower case;
  2. drop every character that is not a letter, a combining mark, a digit, a space, `-` or `_` (accented letters stay; `:`, `.`, `(`, `)`, `«`, `»`, `—`, `/`, `` ` `` go);
  3. turn each space into `-`, one for one: two spaces around a dropped character leave `--`.

  | Heading | Anchor |
  |---|---|
  | `#### REQ-001: Unique identifier (UID)` | `#req-001-unique-identifier-uid` |
  | `## Décisions — Retry` | `#décisions--retry` |
  | `### The «draft» state` | `#the-draft-state` |
  | `### 3.1 Links` | `#31-links` |

  A heading repeated in one file takes `-1`, `-2` on its second and later copies (`#notes`, `#notes-1`). Inside the heading, emphasis and code markers (`**`, `` ` ``) are dropped and their words kept; a link keeps only its label.
- **Lines when there is no heading of its own:** a table row, a list item, a paragraph inside a long section, any source file. Read the numbers from `grep -n` or the file, from the passage's first line to its last, never from memory; keep the span narrow (at most 500 lines). A target takes an anchor or lines, never both.
- **Issues and pull requests** are web addresses: `[#232](https://github.com/owner/repo/pull/232)`, never a bare `#232`.
- **More than 10 references in one question:** link in the text the ones the decision turns on, put the others in the ask's `links` (20), and name the rest in words.

## Check before you ask

- Is every acronym and reference explained in brackets the first time it appears in the question, and is the term itself the link?
- Can the user answer without leaving the board?
- Is every ID one click from its sentence, or said in words? Is any file still in a code span?
- Is every target whole (a path from the project root, an `https://` address)? Does every `#anchor` match a heading you read with `grep`, and every `:lines` the passage?
- Would a table or a diagram replace a paragraph?
- Are the options still short?
- Does a linked document say something better than this text? Then link it.

## A heavy plain question

The shell draws `text` with the Markdown view's type and lists the links in the order the text cites them; the text holds 4,000 characters and a question 10 links, cited and declared together. Neutral content; change the data.

```json
{ "id": "guarantee", "title": "Delivery guarantee", "topic": "Delivery",
  "plain": {
    "text": "### What is being decided\nWhich delivery guarantee the notification service gives its callers. [REQ-12](specs/requirements.md#req-12) asks that no accepted notification is lost; [REQ-3](specs/requirements.md#req-3) caps the delay at 2 s.\n\n### What constrains it\n- The retry loop sends again **without a key** ([retry notes](notes/retry.md#current-behaviour)).\n- The provider takes an `Idempotency-Key` ([Provider API](https://docs.mailprovider.example/api/v3/sending#idempotency-key)).\n\n### The options in short\n| Guarantee | Lost on a crash | Seen twice | Work |\n|---|---|---|---|\n| At most once | Yes | Never | 2 days |\n| At least once, idempotent send | No | Never | 6 days |",
    "options": [
      { "id": "amo", "label": "At most once", "description": "Fast and simple; a crash loses what was in flight." },
      { "id": "alo", "label": "At least once, idempotent send", "recommended": true,
        "description": "No loss; the provider drops the repeats. Meets [REQ-12](specs/requirements.md#req-12) and [REQ-3](specs/requirements.md#req-3)." } ] } }
```

`#section` after a Markdown file's name opens it there.
