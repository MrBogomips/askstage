# Issue #179: a landing home page, a prompt gallery, and pictures of AskStage at work

What a user gets: the documentation site opens on a home page that says what AskStage is for and shows it at work, and a new page, the prompt gallery, collects prompts that start AskStage and build boards worth asking for. No behaviour of the plugin changes.

## What a user sees

- **The home page.** Its headline is "Better questions, better answers, better work": an agent works better when the user's answers are right, and those answers depend on how the questions are put. The page shows:
  - a diagram of the round trip, from `/askstage` to the answers going back as JSON, all on 127.0.0.1;
  - four reasons to ask on a stage;
  - pictures of one fictional planning board in five tabs (a roadmap, a sequence diagram with its cited code, the spec read in the board, a plain question, two variants compared), each in the theme the reader chose;
  - two example prompts;
  - the parts of the frame;
  - the local guarantees;
  - the install commands;
  - where to go next.
- **The prompt gallery** (`/prompts/`, in English and Italian). It says that only the user can start AskStage, by typing `/askstage`: the agent cannot load its skill by itself and is told not to open a board without it, so a board opens when the user wants one, the user chooses which work deserves a page, and the command loads the guide that teaches the agent to ask well. It notes the one exception, the asking rule, which the user sets. Then it gives six prompts, each starting with `/askstage`: plan a release, decide an architecture question with the code at hand, review a document, weigh a trade-off, set priorities, and settle the decisions before a large change. Each prompt says what it builds, and the page ends with how to write your own.
- **The parts of the board**, which the old home page described, are now the first section of "Layout, themes and preferences".

## Settings

None.

## What can go wrong

- The pictures show a fictional project; the boards an agent builds for a real project look different, because the agent writes each page.
- A prompt is a request to the agent, not a template: the agent may choose another shape for the question when it judges that one serves better.
