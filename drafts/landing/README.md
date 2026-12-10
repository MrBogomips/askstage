# Home page mock-ups

Status: draft, for evaluation.

Two proposals for the home page of the AskStage site, as static pages: open them in a browser, no build
is needed. Each page has buttons in its header for the light theme and the reading mode.

| Mock-up | File | What it leads with |
|---|---|---|
| A | [`home-a.html`](home-a.html) | The idea: better questions make better answers, with the workflow diagram in the hero |
| B | [`home-b.html`](home-b.html) | The product at work: the screenshot carousel in the hero |

`platform.css` is generated from the site's installed packages and gives the pages the published sites'
colours, scale and typefaces; `mock.css` holds the pages' shared structure. Without the site's install
the pages fall back to the system typeface. The screenshots come from `../showcase/shots/`, captured by
`../showcase/screenshots.ts` from the fictional Kestrel Checkout board.

## What the mock-ups are not

- **Not final copy.** Every sentence is a placeholder written from the product's public sources. The
  final text follows the content outline and the release the site documents.
- **Not the platform's code.** The real home is built from components of the site platform.
- **Not complete.** No search, a short footer, no sidebar. The Italian page follows the approved
  mock-up when the page is built.

## Reader and value proposition

- **Reader:** a developer who already works with a coding agent in Claude Code and answers its questions
  in the terminal today.
- **What the product improves for them, in the owner's words:** better answers need better questions:
  questions formulated and supported so that the person can grasp them easily. AskStage is a stage
  where a complex set of questions is poured out and, with the right interface (diagrams, integrations),
  makes the person's life better. In detail, the plugin gives a standard frame and standard tools to
  work on the question, focused, in the browser.
- **Pillars:** see the trade-off; the context beside the question; talk it over first; answer on your
  terms.
- **Mechanism that makes them credible:** the agent writes each question as a page; AskStage frames it
  (list, answers, chat, links) on a local board and returns the answers as JSON.

## The two proposals

### A: the idea

For the reader who needs the reason before the product. Hero with the headline and the workflow
diagram (terminal and browser, four steps, the local guarantees); then the pillars, the carousel of the
product at work, the prompt gallery, the frame's anatomy, the local figures, the install band.
Strengths: the argument reads in order, the diagram explains the mechanism at once. Weaknesses: the
product is seen only from the third block.

### B: the product at work

For the reader who wants to see before reading. Hero with the headline and the carousel of
screenshots; then the pillars, the workflow diagram, the prompt gallery, the anatomy, the figures, the
install band. Strengths: the wow comes first, the screenshots carry the claim. Weaknesses: a
screenshot in half the hero is small to read; the mechanism comes later.

## What each claim rests on

Read from the product's repository at the tag v1.2.0. A claim with no evidence is not in the copy.

| Claim | What the release has |
|---|---|
| Questions as pages with diagrams, roadmaps, what-ifs | the page contract; the skill's examples (choice chart, what-if, ranking, document review, brief) |
| Spec and code beside the question | links (Markdown view, source files at lines) and page citations, 1.2.0 |
| Talk it over, ask for a change | the chat and change requests |
| Drafts kept; send, postpone, decline; never answers for you | the answers drawer; the fail-closed rule |
| 127.0.0.1, sandboxed pages, 0 outbound connections, no telemetry | the security envelope; the threat model |
| 5 tools | ask, update, collect, fetch, snapshot |
| One plugin, MIT | the plugin manifest; the licence |
| The prompt gallery's boards | the showcase board (roadmap, sequence diagram) and the skill's examples; each prompt is checked by running it before the gallery page ships |

## Reviews

None yet.

## Components each proposal needs from the site platform

Today the platform gives a home page the theme's splash hero in a text column (the site has theme
0.11.1; theme 0.12.0 and components 0.8.0 add `LandingHero`, `LandingSection`, `BlockGrid`, `Block`,
`LinkCard`, `Quadrant`, `CtaBand` and `CycleDiagram`). The proposals need more.

| Component | What it is | A | B |
|---|---|---|---|
| `Carousel` | Screenshots one at a time with a caption, moved only by the reader (buttons, tabs, arrow keys), no autoplay | yes: "AskStage at work" | yes: hero |
| Themed screenshot | One picture in a dark and a light version, the one of the current theme shown | yes: carousel, anatomy | yes: carousel, anatomy |
| `PromptCard` | A prompt in monospace and what it builds | yes: prompt gallery | yes: prompt gallery |
| `FigureStrip` | Three or four large figures with a line each | yes: "Yours, on your machine" | yes: same |
| Annotated screenshot | A picture beside a definition list of its parts | yes: "One frame" | yes: same |
| Workflow diagram | Two lanes, four numbered steps, labelled wires: an SVG picture made with `ds-images`, not a component | yes: hero | yes: "How it works" |

The carousel with themed screenshots is the larger part of the work; the prompt card and the figure
strip are variations of `Block`.
