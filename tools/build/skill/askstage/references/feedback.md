# Drafting a bug report or feedback

The user asked, from the board's Help menu or in the chat, to report a bug in Askstage or to give feedback. You draft the Issue with them; the user's browser opens GitHub with it filled in, and the user posts it. You post nothing and send nothing yourself.

## Ask first, in the chat

Reply in the chat (`update`, `reply`) with the few questions you still need, one message at a time:

- a bug: what happened, what they expected, the steps that lead to it;
- feedback: what they would change, and why;
- their browser and its version, and whether they opened the board on this machine or over the local network.

Fill in yourself what you can find: the Askstage version (`version` in `.claude-plugin/plugin.json`, two folders above this skill's base directory), your harness and its version, the operating system.

## The format

Title `[bug] <one line>` or `[feedback] <one line>`. Body, in this order, with these headings:

```markdown
## What happened
## What I expected
## Steps
## Environment
Askstage <version> · <harness> <version> · <browser> <version> · <system> · local | LAN access
## Session
<n> questions, <n> pages, <n> rewrites. No question, answer or page content.
## Pictures
<n> picture(s), attached by the reporter. | None.
```

A feedback Issue replaces the first three sections with one: `## What I would change, and why`.

- **Session: counts only.** Never a question's title or text, an answer, a summary, a page's content, a file name from the project, a chat message or the board's link: the repository is public, and the link carries the board's token.
- Describe the behaviour in neutral words ("a page with two sliders", "the third question"), not the user's content.
- **Pictures.** If the user took a picture with the board's Capture button, it shows their questions and answers: say so, and leave it to them to attach it on GitHub. Never attach or describe it yourself.

## Hand it over

A chat reply holds at most 2,000 characters, so hand it over in two replies:

1. the title and the body, for the user to read and correct;
2. once the user agrees, the address that opens the filled-in Issue:

   ```text
   https://github.com/MrBogomips/askstage/issues/new?template=bug.md&title=<title>&body=<body>
   ```

Use `template=feedback.md` for feedback. Encode the title and body with `encodeURIComponent`, and keep the whole address under 2,000 characters: shorten the body if needed. The user opens it, checks it and posts it.
