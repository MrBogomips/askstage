# Drafting a bug report or feedback

The user asked to report a bug in Askstage or to give feedback, from the board's Help menu or in the chat. You draft the Issue with them. The board shows your draft in a dialog, where the user can edit it, and the user's browser opens GitHub with it filled in. The user decides whether to post it. You post nothing and send nothing yourself.

## Ask first, in the chat

Reply in the chat (`update`, `reply`) with the few questions you still need, one message at a time:

- a bug: what happened, what they expected, and the steps that lead to it;
- feedback: what they would change, and why;
- their browser and its version, and whether they opened the board on this machine or over the local network.

Fill in yourself what you can find: the Askstage version (`version` in `.claude-plugin/plugin.json`, two folders above this skill's base directory: read it with your file-reading tool), your harness and its version, and the operating system.

## Hand it over

Send the draft with `update` with `{ "action": "feedback", … }` on the ask the user asked from:

```json
{ "action": "feedback", "kind": "bug", "title": "Send hides on a short window",
  "environment": "Askstage 1.0.0 · <harness> 2.1 · Firefox 140 · macOS 26 · local",
  "happened": "…", "expected": "…", "steps": "1. …\n2. …" }
```

- `kind` is `bug` or `feedback`. A bug takes `happened`, `expected` and `steps`. A feedback takes only `change`: what they would change, and why.
- `title` is one line of at most 200 characters, without the `[bug]` or `[feedback]` prefix, which Askstage adds. `environment` is one line of at most 500 characters: `Askstage <version> · <harness> <version> · <browser> <version> · <system> · local | LAN access`. Each other field holds 1 to 2,000 characters.
- Askstage writes the body in the fixed format: your sections, Environment, then Session, with counts it takes itself, then Pictures.
- **Session: counts only.** Never put a question's title or text, an answer, a summary, a page's content, a file name from the project or a chat message in any field. Describe the behaviour in neutral words ("a page with two sliders", "the third question"). The repository is public.
- Askstage refuses a draft that holds the board's link, a launch or page address, a `t=` parameter or a path into its session folder. It also refuses one whose GitHub address would be over 8,000 characters: shorten the sections and send it again.
- When the user asks for a change, send a new `feedback`: it replaces the draft in the dialog. Nothing comes back to you: neither the user's edits nor whether they posted it.
- **Pictures.** The dialog's Capture button lets the user take a picture of the session, which shows their questions and answers. The user attaches it on GitHub. Never attach or describe it yourself.
