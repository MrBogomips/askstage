# What an ask costs: AskStage against the terminal

AskStage spends tokens and turns that a question put in the terminal does not. This note measures how many, for three kinds of question, and says when the cost is worth paying. Measured on 2026-12-07, on the plugin as built from `main` at 3210532 with the changes of #52 and #53, before 1.0.0 and before the two lines this note added to the skill.

## Short answer

- **Always, while installed:** about **3,200 input tokens on every request** the agent makes, in every session, whether it asks or not. That is the five tool definitions, the server instructions and the skill's description.
- **Per ask:** about **4 more turns** than a terminal question (load the skill, `ask`, `collect`, `update` to close). In these runs, in an empty project, an ask of plain questions read about **65,000 more input tokens** than the terminal without the plugin (about 87,000 to 90,000 in all, against 23,000), and an ask with a page about **170,000 more** (about 193,000 in all). Nearly all of it is cache reads: the same context read again on each request, so in a session with a larger context the same turns read more.
- **In money**, as an order of magnitude only (see the caveat below): under 0.20 USD per ask (0.04 to 0.17 USD reported, against 0.01 to 0.02 in the terminal).
- **Worth it** when the page saves the user reading, computing or a round of back-and-forth: dependent questions whose consequences the page computes, a trade-off shown as a chart or a what-if, an order to set, a document to approve with comments, or a user who is away from the terminal. **Not worth it** for a simple choice the user can answer in one line at the terminal: there AskStage reads nearly four times the input tokens of the terminal without the plugin (three times those of the terminal with it) and gives the user nothing more.

## Method

The PRD sets no protocol for this measurement; this one is a default taken in stream S9.

- **Harness:** the reference harness in headless mode (`-p`, stream JSON output), version 2.1.337, model Sonnet 5.5, project settings only, no other MCP server and no connectors, in a fresh empty project per run.
- **Plugin:** the tree `release.yml` assembles, loaded with `--plugin-dir`.
- **Three tasks**, each a prompt with the data inline:
  - **simple:** how long to keep logs, 7, 30 or 90 days. The answer: 30 days.
  - **dependent:** size a job queue: workers (2 to 16), batch size (10 to 200) and retry limit (0 to 5), which depend on each other through the arrival rate. The answer: 8 workers, batch 100, 3 retries.
  - **review:** approve a three-section release note section by section. The answer: two sections approved, one to change.
- **Arms:**
  - **T, terminal without the plugin:** the prompt asks the agent to put its questions in the terminal and stop; the answer comes back as the next message (`--resume`). The headless mode has no question dialog, so the question is prose.
  - **TP, terminal with the plugin installed:** as T, with the plugin loaded. It isolates the plugin's always-on cost from the cost of asking.
  - **A, AskStage:** the prompt asks the agent to ask on AskStage, closing when done. A scripted user (a browser driven by Playwright) opens the launch link, answers on the page or the plain form, sends, and waits for the closing.
  - **H and H0:** a one-word prompt with and without the plugin, which measures the always-on cost alone.
- **Three runs per cell**, medians reported. Every run reached the expected outcome.
- **Measured:** the harness's own usage report per run (input, cache write, cache read and output tokens, turns, cost), summed over both invocations in T and TP. "Total input" is input plus cache write plus cache read: what the model read.
- **Not measured:** the user's time: the scripted user answers at once, so the seconds below are the agent's time only. Nor a real session's context: every run started in an empty project, with about 11,400 tokens of context without the plugin and 14,500 with it, and the per-ask input grows with the context the session already holds.

## Figures

Medians of three runs.

| Task | Arm | Turns | Total input | Cache write | Output | Cost (USD) | Agent seconds |
|---|---|---|---|---|---|---|---|
| simple | T | 2 | 22,993 | 3,257 | 331 | 0.022 | 5 |
| simple | TP | 2 | 29,175 | 9,723 | 276 | 0.070 | 4 |
| simple | A | 6 | 87,020 | 10,112 | 672 | 0.055 | 11 |
| dependent | T | 2 | 23,448 | 554 | 842 | 0.020 | 9 |
| dependent | TP | 2 | 29,617 | 6,591 | 836 | 0.067 | 9 |
| dependent | A | 10 | 192,279 | 20,861 | 4,930 | 0.150 | 43 |
| review | T | 2 | 23,252 | 294 | 376 | 0.011 | 6 |
| review | TP | 2 | 29,404 | 6,346 | 366 | 0.059 | 4 |
| review | A | 6 | 88,871 | 10,744 | 983 | 0.061 | 16 |
| one word | H0 | 1 | 11,317 | 0 | 6 | 0.001 | 1 |
| one word | H | 1 | 14,424 | 5,957 | 6 | 0.025 | 1 |

What the agent did on AskStage:

- **simple:** one plain question. In one run of three it asked without loading the skill first, which took 4 turns and 60,239 input tokens.
- **dependent:** in two runs it wrote a page with the three controls (10 and 12 turns, about 193,000 input tokens). In one it asked three plain questions (6 turns, 90,007).
- **review:** three plain questions, one per section, each with Approve, Send back and a free answer. The note was short enough that no run wrote a page.

## Reading the figures

- **The always-on cost** is the difference between H and H0: 3,107 tokens on each request, and nearly the same difference shows in the first request of T against A (11,389 against 14,520). Measured again on `main` after #58, whose server instructions name the skill, it is 3,173 (14,490 against 11,317). The five tool definitions are about 6,300 characters, the server instructions about 900 (about 1,050 after #58), plus the skill's description. In a long session it is read from cache on every turn, so it costs little each time but adds up.
- **Requests drive the per-ask cost.** Each request to the model reads the whole context again, about 14,500 tokens at the start here, so the extra requests of an ask multiply it: a plain ask read about 87,000 tokens where the terminal's exchange read 23,000. The skill itself (about 2,200 tokens for its main file) is a small part; the requests around it are most of it.
- **A page costs output, not only input:** about 4,000 more output tokens to write it, and twice the turns of a plain ask.
- **Cost in USD is an order of magnitude only.** The runs shared the provider's prompt cache, six at a time, so how much of a prefix a run wrote to the cache depended on what ran before it, and the cache-write column varies with run order (3,257, 554 and 294 for the three T cells, whose prefix is the same). The reported cost does not follow the token columns alone either: simple TP cost more than simple A while reading fewer tokens, and the cause was not isolated. Compare total input and output.

## When it is worth it

The extra cost is a few cents and well under a minute of agent time per ask. The user's time is the larger cost, and it is the one AskStage is there to reduce.

- **Use AskStage** when the user would otherwise read or compute: the dependent task's page shows the throughput each combination gives, where the terminal question leaves the user to work it out; when a picture or a control says more than prose; when there are several related questions, which the user may postpone, decline or discuss in the chat; and when the user is not at the terminal.
- **Stay in the terminal** for a simple, self-explanatory choice while the user is there: the simple task read nearly four times the input tokens on AskStage and gave the user nothing more.
- **A single plain question with no page** sits between the two. It earns the extra turns when the user asked for AskStage, is away from the terminal, wants to answer at their own pace, or may want to discuss it.
- **The always-on cost** is paid by every session with the plugin installed. A user who rarely needs a page can disable the plugin and enable it for the sessions that do.

The skill's "When to use it" says the same in two lines: a simple, self-explanatory choice stays in the terminal, and a single plain question with no page goes to AskStage when the user asked for it, is away from the terminal, wants to answer at their own pace, or may want to discuss it.

## Since the measurement

- **2026-12-08, named links (Issue #82).** Not measured again with a model: the turns an ask takes did not change, and a link adds none. What grew is text, counted in characters and estimated at four characters a token, as `bun tools/build/skill.ts --size` does:
  - the tool definitions went from 5,888 to 6,982 characters as JSON, about 270 tokens more on every request while the plugin is installed (the always-on cost above becomes about 3,500);
  - the skill went from 9,041 to 9,944 characters, about 230 tokens more in an ask that loads it, which leaves it just under the 2,500 estimated tokens its test allows; its page reference grew by 140 characters.

  A link can also save tokens: the agent names a file where it would otherwise have copied the file's text into a page. That was not measured either.

- **2026-12-24, levels of detail (Issue #273).** Not measured with a model. The main skill file stays under its 2,500 estimated tokens, but it now asks for `rich-questions.md` (about 2,400) before the first question, and a deep session also reads `deep.md` (about 1,300). A deep session costs more by design: the agent reads the sources and draws before it asks.

## Repeating it

The runner, the scripted user and the prompts are not part of the repository: they drive a real harness session with a real model, which CI cannot. To repeat it, run each arm three times on the same harness version and model with connectors and other MCP servers off, read the usage report the headless mode prints at the end of each run, and compare medians of total input and turns.
