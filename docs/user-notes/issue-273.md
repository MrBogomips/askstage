# Issue #273: a deep session, and annotated questions

What a user gets: `/askstage deep <what to decide>` asks the agent to prepare the questions so well that no clarification should be needed. At every level the questions are better annotated.

## What works

- **`/askstage deep …`.** Before asking, the agent reads the code, the decision records, the documents and the Issues or tickets the decision rests on. It links every claim that matters to its source, and draws the diagrams that fit the subject: components and a sequence for an architecture, an entity relationship diagram for a database, an activity diagram for a workflow, at more than one level when one is not enough. In the diagrams it writes for the board, the elements that have a source cite it: code and Markdown open beside the question, a document or a web address is listed in the Links dialog.
- **Without the argument** the agent recognises a request that clearly wants that depth. In doubt it asks before it builds the board, and offers three levels, with the one it suggests and why: **essential** (the question, its options, what follows from each), **standard** (a brief for each heavy question, a diagram where it helps) and **deep**.
- **Annotated questions, at every level.** An acronym or a reference (an RFC, a requirement, a ticket) is a link to the part that matters, and says in brackets what it holds the first time it appears in a question. Below deep, the agent may leave out links to documents and code when the annotation is enough.
- **With the `artifacts` plugin installed**, the agent can use its diagrams for a picture to explore, comment on and approve. Their elements do not open sources; the question's Links do. The plugin is not required.

## Settings

None are added. `deep` is typed with the command.

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| The board takes longer to arrive | A deep session reads and draws before it asks | Ask for `standard` or `essential` in the request when you are in a hurry |
| The question about the level opens on the board | Your asking rule sends the terminal's questions to AskStage | Answer it there: the other questions are added to the same board |
| A term has no link | The agent found no source it can vouch for, and spells the term out instead | Tell it the source in the chat |
| The questions are not at the level you wanted | These are instructions to the agent, not checks of the shell | Say so in the chat, or with "Ask changes" on the question |
