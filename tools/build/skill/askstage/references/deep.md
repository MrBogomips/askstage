# A deep session

The user decides on what the board shows, with nothing to look up and no clarification to ask for. You do the reading, the drawing and the linking before you ask; every doubt you leave in a question comes back as a chat message. Read [rich-questions.md](rich-questions.md) too: its brief, its annotations and its link rules hold here in full.

## 1. Gather before you write

- Read what the decision rests on: the code, the decision records (ADRs), requirements and documents, the history when it explains a "why", the Issues or tickets (GitHub, Jira, another tracker) with the tools you have, and the official documentation, at the version the project uses.
- Keep for each finding its source and its narrowest place: a heading, lines, a web address with its `#section`.
- Separate what a source says from what you infer, and say which is which on the board. A source you could not read is named as such; never fill the gap.
- Settle yourself what the sources settle. Ask only what is the user's to decide.

## 2. Draw what the subject is

Choose the diagram by what the user must understand, never for decoration:

| The subject | Draw |
|---|---|
| A library or a dependency | What uses it (components or packages); a comparison of the candidates |
| An architecture | The components and their interfaces; a sequence of the critical path |
| A workflow or a process | An activity diagram with its decisions and lanes |
| The life of one thing | A state machine |
| A database | An entity relationship diagram of the tables the decision touches |
| An API or a protocol | A sequence, failures included |
| What runs where | A deployment diagram |
| Cost, load, a trade-off | A chart, or a what-if with sliders |
| A plan | A timeline with its dependencies |

- **More than one level when one is not enough:** the whole with the point of the decision marked, then that point up close. Put the levels on one page with a switch, or on the pages of successive questions.
- **Show the options in the diagram:** what each one adds, removes or moves, with a switch between today and each option.
- Label in words, add a legend for every colour or line style, and say in one line what the diagram shows.

**A diagram that opens its sources is a page you write**, with inline SVG and AskStage's `cite`: start from `brief.html` and follow "Citing a link" in [pages.md](pages.md). Declare each source as a link of the question, make each element that has one a citation to its narrowest place, and say under the diagram that its elements open their source. Code and Markdown open beside the question; a document or a web address is listed in the Links dialog, for the user to open.

**The `artifacts` plugin, when its skills are among yours** (`artifacts:uml`, `artifacts:erd`, `artifacts:roadmap`, `artifacts:schedule`, `artifacts:risk-board`, `artifacts:agile-board`, `artifacts:status-report`): use it for a picture to explore, correct or approve, such as a schema, a domain model or a plan. Load the skill and follow its "Review in AskStage". Its page answers one question, with approve or ask for changes and comments, and its elements do not open sources: declare the sources as `links` of that question, and put a choice between options in a question of its own. Never patch the page it writes. Without the plugin, draw the page yourself; do not ask the user to install it.

## 3. Write the questions

- **Order them as the user thinks:** first the picture of today when a wrong one would spoil the rest, then the decision the others depend on, then the details. Say when an answer makes another question void.
- **Each question stands alone:** what is decided and why now, how it works today, the constraints, the options compared on the same terms, what each one costs, breaks and makes hard to undo, and your recommendation with its reason and with what would change it.
- **Every claim the choice turns on is linked** to its source where it is made. A figure says where it comes from, or that it is your estimate.
- **Mind the limits:** 10 links on a question. A page may cite the links of every question it answers, never those of the ask: when a diagram needs more sources, split the question, or give the page the questions it really holds. General reading goes in the ask's `links`.
- Deep means nothing is missing, not that everything is on screen: the decision and the options first, the detail behind a switch, a citation or a link.

## 4. Before you ask

Read each question as the user will, knowing only what the board shows, and write down what they would still ask: "what is this?", "says who?", "what happens if…?", "why not…?", "can I go back?". Answer each on the board, or say that it is not known. Then:

- Does every term, ID and acronym say what it is, and open its source when it has one?
- Does every link and citation open the right place (checked with `ls`, `grep` or a read, not from memory)?
- Does the diagram agree with the text and the code?
- Could the user choose the option you do not recommend and know what follows?

A clarification the user still asks for is a gap in the question: reply in the chat, and rewrite the page or the text so that the answer is there too.
