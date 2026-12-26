# Issue #281: AskStage in Codex and Antigravity

These notes say how AskStage works outside Claude Code. The docsite is written from them.

## What works

- **The same board, pages, tools and skill** in Codex and in Antigravity CLI. Start it with `$askstage` in Codex and `/askstage` in Antigravity.
- **The idle agent wakes** when you send answers, write in the chat, ask for a change or close the board. In Codex a short message of AskStage appears in the session; in Antigravity a small command the agent left in the background ends. Neither holds what you wrote.
- **A busy agent** gets the news when its turn ends.

## Install

- Codex: `codex plugin marketplace add MrBogomips/claude-plugins`, then `codex plugin add askstage@mrbogomips`. The marketplace's entry must give its source as a Git address (`"source": "url"`): Codex 0.177.4 skips an entry with `"source": "github"`.
- Antigravity: `agy plugin install https://github.com/MrBogomips/askstage/tree/release`.

Checked on Codex 0.177.4 and agy 1.6.4, on macOS.

## What stays with Claude Code

The hooks (the asking rule applied by itself, the hand-over to a stopping subagent) and the list of asks above the prompt.

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| Codex asks to approve AskStage's tools | Codex asks for every plugin's tools; AskStage never approves its own | Allow them for the session, or in your Codex settings |
| "AskStage cannot tell which project folder this session works in" | The host did not say the folder, for example a session opened on none | Open the session in a project folder |
| A board of a Codex session you closed stays open | Codex's background server keeps AskStage running for all its sessions | Close the board, or stop the server with `codex app-server daemon stop` when no session needs it |
| The agent does not wake in Antigravity | The background command was stopped, or six hours passed and the agent did not run it again | Write anything in the terminal: the agent collects, and starts the command again |
| The agent does not wake in Codex | `codex` could not be run from the plugin | Write anything in the terminal: the agent collects what you sent |
