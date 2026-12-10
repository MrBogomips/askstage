# Issue #164: the skill writes to the weight of the question

These notes say how the agent writes a question once it is told to judge its weight, what the new examples are and what the design principles are. The docsite is written from them. The binding texts are `docs/DESIGN.md` (section 8) and the skill, `tools/build/skill/askstage/SKILL.md`.

## What a user sees

- **A heavy question is a brief.** When a question rests on several documents, weighs three or more options, concerns a flow or a structure, or cannot be answered without reading something else, the agent writes what is decided, what constrains it, the options side by side (in a table when they are compared on the same terms) and what follows from each. The options stay short.
- **A light question stays light.** A simple, self-explanatory choice is one sentence and its options, with no padding.
- **Every ID is a link.** A requirement, decision, file or document the text names is a link at that point, to the section it means, one click away; the agent links rather than copies. The Links list shows the same links.
- **A flow or a structure is a picture.** It is drawn in a page, as inline SVG, with its words beside it. A plain question's text draws no picture.

## For a page's author

- The skill's new section "Write to the weight of the question" gives the test (must the user open or recall something to answer?), the rule "never a bare ID" and the rule on diagrams.
- Two examples. `brief.html` (with `brief.ask.json`) is a page with a brief, a flow in inline SVG and its question. `references/rich-questions.md` in the skill holds a plain question with Markdown text, a comparison table and links to Markdown files and a web page. A page cannot cite a link one click from its sentence yet; the page example names its sources in words.
- `docs/DESIGN.md` section 8, "Principles", lists ten tests for any change to the board; 1, 6 and 7 are the ones a page applies too.

## What can go wrong

- **A question is heavy and short.** The agent judged it light: say so in the chat; it can `change` the question to a brief.
- **A cited file does not open.** The link names a file the project does not have or of a type the board does not read; the board refuses it as it does any link.
