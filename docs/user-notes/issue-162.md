# Plain questions in Markdown, with links in the text (Issue #162)

What a user can do, the settings, the messages, and what can go wrong. The docsite is written from this file.

## What you see

A question that has no page of its own (a plain question) is written in Markdown. Its text and each option's description can hold headings, paragraphs, emphasis, lists, quotations, inline code, code blocks, tables and rules. Markup written in the text, such as `<b>` or `<script>`, shows as the characters it is. Nothing is fetched to draw the text, and a picture written in it shows as "Picture not shown" with its words and its address.

A long text scrolls in a box of its own. The options and the free answer stay at the foot of the question, taking at most 58% of its height, so you can answer without scrolling back; a short question looks as it did before.

## Links in the text: citations

When the agent writes a link in the text or in an option's description, you see a small control in the sentence: an icon for the kind of link, then the agent's words. Pointing at it shows its kind and its whole target (a screen reader hears them first, then the agent's words), for example "Markdown file: docs/requirements.md#fr-12"; a screen reader reads the same. The title is made from the link, not from the agent's words, so read it before you click if the words could mislead.

| Kind | Icon | One click |
|---|---|---|
| Web page | globe, with an arrow | opens in a new browser tab; the tab cannot reach the board and gets no referrer |
| Document (PDF, Word, Excel, a picture...) | page with a folded corner, with an arrow | asks your system to open it in its application |
| Markdown file | page with lines | opens in the board's Markdown view, scrolled to the heading the link names when the document has it |

Under the head of the question a line, which keeps its room so nothing moves when it appears, says what happened: "Opened in a new tab: <address>", "Asked your system to open <file>.", or why nothing opened ("Not opened: the file is no longer there, or is no longer a plain file of the project."). It goes when the question is drawn again.

A citation does nothing in the first second after the question is drawn or drawn again; it looks dimmed until then. This is so a click aimed at what was on the screen before cannot land on what is there now.

On a board you reach over the network, a document cannot be opened in an application (it would open on the machine that runs the agent): its citation has no arrow and opens the Links dialog at that link instead.

A link the agent writes that is not one of the question's links, for example a link with a title, a reference link, an autolink or a bare address, shows as its words with the target in parentheses, and is not a control.

An option's links stand in a row under the option, outside its button, so opening one never chooses the option. The option's description is drawn as words inside the button.

## The Links list

"Links n" in the head of the question, and its dialog, list the question's links in order: those written in the text, then those written in the options' descriptions, then the ones the agent declared that the text does not cite. A target is listed once; where the agent both declared and cited it, the declared name is used.

## For the agent (the skill's rules)

- `plain.text` and `plain.options[].description` are Markdown, 4,000 characters each.
- A link is `[label](target)`. The target is an `http` or `https` address, or a path of the project from its root, optionally followed by `#anchor`; a path's segments may be percent-encoded (`docs/my%20file.md`).
- Each link must pass the checks of a declared link: the same file types, the file must exist when the question is asked or changed, no symbolic link, no second name. A line range such as `src/a.ts:12-25` is refused like any file of a type that is not listed.
- A question has at most 10 links, written and declared together; a target cited twice counts once, but two declared links to one file stay two links.
- Replacing a question's `plain` or its `links` derives the list again: the old links stop working, and the board draws the question again.
- `fetch` returns the question as the agent wrote it, with its declared links; it never returns the derived list.

## What can go wrong

The agent is told when an `ask` or `update` is refused, with the link named. The messages:

- `plain.text writes the link "[x](javascript:alert(1))", which is neither an http or https address nor a path of the project: ...`: another scheme, a `//` or `/` first, a `?`, a backslash, or an anchor alone.
- `... which leaves the project with ..`: a path that goes above the project's root.
- `... which must end in one of md, markdown, txt, ...`: a file whose type is not on the list, or a line range.
- `... which has a label that is not one line of 1 to 120 characters ...`: the words between the brackets.
- `the link "name": the file "docs/x.md" is not a file of the project: ...`: the file is not there, is not a regular file, has a second name, or is reached through a symbolic link.
- `the question has 11 links, those its text and its options' descriptions cite and those it declares together, more than the 10 allowed ...`.

You may see "Not opened: this link is no longer one of the session's links" when the agent replaced the question's links while you were looking at it: the question is drawn again with the current ones, and its citations hold for a second.

## Known limits

- A citation of a web page opens the address that was on the screen when you clicked it. If the agent replaced the links in the same moment, the new links appear a moment later.
- Text you typed in the free answer and the board has not yet passed on (the last 400 milliseconds) is kept when the question is drawn again only because the agent changed its links. If the agent changed the answer held, closed the question or reworded it, the box shows what the session holds.
- A link written inside an indented code block still counts as a link for the checks, because the board cannot tell that block from a paragraph; write code in a fenced block.
