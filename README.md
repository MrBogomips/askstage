# AskStage

AskStage is a local stage on which your coding agent asks you questions, and you decide.

A terminal dialog fits a simple choice. It fits badly when the agent has several questions that
depend on one another, a choice whose consequences are better seen than read, or a decision you
would like to discuss first. With AskStage the agent writes the question's interface as a web page
(a chart, a what-if with sliders, a ranking, a document to approve), and AskStage shows it in your
browser beside the list of questions and a chat with the agent. You answer on the page, send when
you are ready, and the agent gets your answers back as JSON while it keeps working.

AskStage ships as one plugin for Claude Code, Codex and Antigravity CLI. It runs on your machine; its own code calls no model and
makes no outbound connection.

## Requirements

- Claude Code 2.1.311 or later, Codex or Antigravity CLI (tested with Codex 0.177.4 and `agy` 1.6.4
  on macOS).
- Node.js 24.22.1 or later on your `PATH`.
- macOS or Linux; Windows through WSL.
- A browser on the same machine. Over SSH, in a container (a devcontainer included) or on CI the
  agent is told that no board can be shown, and asks in the terminal instead.

## Install

In Claude Code, install it from the `mrbogomips` plugin marketplace:

```text
/plugin marketplace add MrBogomips/claude-plugins
/plugin install askstage@mrbogomips
```

The same from a shell:

```sh
claude plugin marketplace add MrBogomips/claude-plugins
claude plugin install askstage@mrbogomips
```

In Codex:

```sh
codex plugin marketplace add MrBogomips/claude-plugins
codex plugin add askstage@mrbogomips
```

In Antigravity CLI:

```sh
agy plugin install https://github.com/MrBogomips/askstage/tree/release
```

In both, the agent wakes when you answer or write on the board, as in Claude Code. Start it with
`$askstage` in Codex and `/askstage` in Antigravity.

Restart the session after installing. The plugin brings the session process (the MCP server
`askstage` with five tools: `ask`, `update`, `collect`, `fetch` and `snapshot`), the skill that
teaches the agent to write pages and run a session (you start it with `/askstage`; the
agent does not load it by itself), and five example pages it copies from.

## A first session

Ask your agent for something worth seeing, and name AskStage the first time:

```text
Help me choose a hosting plan for staging: Basic (5 EUR a month), Standard (12 EUR) or Pro (30 EUR).
Ask me on AskStage with a page that compares the yearly cost as a chart.
```

1. The agent writes the page under `.askstage/pages/` in your project and asks. Your browser opens
   the board.
2. Work on the page. Each answer it hands over turns its question "Ready to send".
3. **Review and send** in the header lists your answers and sends them to the agent. **Postpone**
   and **Decline**, the two icons in the page's head, keep a question for later or say you will
   not answer it. Nothing reaches the agent until you send.
4. Use the chat on the right to ask the agent something, or **Ask for a change** to have it rewrite
   the page: the new page gets back the answers you had given.
5. The agent closes the board when it has what it needs, with a line that says why; you can close it
   yourself at any time, and the questions still open go back as not answered.

The board keeps your theme, dark or light mode, list layout and column widths across sessions.

## What stays local, and what a page can do

- The board listens on `127.0.0.1` only. Every request needs the board's token or a single-use
  link made from it, and the `Host` and `Origin` checks apply.
- An agent's page runs in a sandboxed frame that holds no token: it cannot call the board's API,
  use `fetch`, submit forms, open windows or navigate, and it can load scripts only from three CDN
  hosts (the agent's skill asks it to pin an exact version with an integrity digest).
- The sandbox limits what a page can do, not what its code can send: a page's script, or a library
  it loads, can still send what it sees to those CDN hosts and, through WebRTC, to any host. Treat
  a page as you treat the rest of your agent's code, and read the threat model before you type
  something sensitive into one.
- AskStage makes no outbound connection and keeps no telemetry. Feedback reaches GitHub only through
  your browser, when you post it.
- `.askstage/` in your project holds the session's pages and records, with your answers and chat.
  Keep it out of version control unless you want it there.

You can open the board from another device on your network with an explicit setting. It then
travels unencrypted: read the documentation before you turn it on.

## Documentation

- The user guide: <https://mrbogomips.github.io/askstage/>
- How a page talks to the board, for agents and page authors: [docs/page-contract.md](https://github.com/MrBogomips/askstage/blob/main/docs/page-contract.md)
- The threat model: [docs/threat-model.md](https://github.com/MrBogomips/askstage/blob/main/docs/threat-model.md)
- What changed in each version: [CHANGELOG.md](CHANGELOG.md)

## Feedback and bugs

Use the **Help** menu on the board: tell the agent in the chat what happened, and it drafts the
Issue for you to read, edit and post on GitHub. The draft carries counts of the session, never its
questions or answers. You can also open an Issue on
[GitHub](https://github.com/MrBogomips/askstage/issues) directly.

## Licence

MIT. See [LICENSE](LICENSE); the licences of bundled dependencies are in `THIRD-PARTY-NOTICES.md`
in the installed plugin.
