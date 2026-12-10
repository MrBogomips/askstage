# A heavy plain question

The `plain` input of a question that rests on several documents: a brief in Markdown, a table where the options are compared on the same terms, every cited ID, file or web page a link at the sentence. The shell draws the text with the Markdown view's type and lists the links in the order the text cites them; the text holds 4,000 characters and a question 10 links, cited and declared together. Neutral content; change the data.

```json
{ "id": "guarantee", "title": "Delivery guarantee", "topic": "Delivery",
  "plain": {
    "text": "### What is being decided\nWhich delivery guarantee the notification service gives its callers. [REQ-12](specs/requirements.md#req-12) asks that no accepted notification is lost; [REQ-3](specs/requirements.md#req-3) caps the delay at 2 s.\n\n### What constrains it\n- The retry loop sends again **without a key** ([retry notes](notes/retry.md#current-behaviour)).\n- The provider takes an `Idempotency-Key` ([Provider API](https://docs.mailprovider.example/api/v3/sending#idempotency-key)).\n\n### The options in short\n| Guarantee | Lost on a crash | Seen twice | Work |\n|---|---|---|---|\n| At most once | Yes | Never | 2 days |\n| At least once, idempotent send | No | Never | 6 days |",
    "options": [
      { "id": "amo", "label": "At most once", "description": "Fast and simple; a crash loses what was in flight." },
      { "id": "alo", "label": "At least once, idempotent send", "recommended": true,
        "description": "No loss; the provider drops the repeats. Meets [REQ-12](specs/requirements.md#req-12) and [REQ-3](specs/requirements.md#req-3)." } ] } }
```

- A link's target is a project file of a listed type or an `http(s)` address; `#section` after a Markdown file's name opens it there.
- The text carries no picture: a flow or a structure goes in a page as inline SVG, as in `brief.html`.
- Quote at most the few lines the decision turns on; the rest stays in the linked document.
