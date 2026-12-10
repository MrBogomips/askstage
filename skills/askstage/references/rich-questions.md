# Writing a heavy question

A question is heavy when it rests on more than one document, weighs three or more options or constraints against each other, concerns a flow or a structure, or cannot be answered without reading something else. Write it as a brief. A light question stays one sentence and its options.

## The brief

In this order: what is being decided, in one or two sentences; what constrains it, each constraint with its source; the options side by side, in a table when they are compared on the same terms; what follows from each. Then the options, short: a label and one line.

- **Never a bare ID.** Every requirement, decision, risk, ticket, file or document a sentence names is a link at that point, to the section (`#req-12`) that matters. If the user would have to search for it, link it.
- **Link only what the board accepts today.** In a plain question's `text` and option `description`s a link is a Markdown file, a document of a type the `file` limit lists, or a web address. A source file cannot be linked yet: name it in words (path and function). In a page a link cannot be clicked yet: refer to a link you declared with `links` by its name, in words. If there is nothing to link, say what it is in words instead of citing a code.
- **Link, do not copy.** Quote at most the few lines the decision turns on; the rest stays in the document, one click away. Cite the narrowest part that holds: a section, not the file.
- **A comparison is a table**, not a paragraph.
- **A flow, a sequence, a state machine, a structure or a trend is a diagram.** Write a page with an inline SVG (`brief.html`), labelled in words, with the text beside it. A plain question's Markdown draws no picture.

## Check before you ask

- Can the user answer without leaving the board?
- Is every ID one click from its sentence, or said in words?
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
