# AGENTS.md: AskStage

The rules for every coding agent in this repository. Claude Code reads this file through `CLAUDE.md`, a symbolic link to it: edit `AGENTS.md`, never the link. Write code, documents, Issues, comments, commits and pull requests in English.

- Session context: MRB-ASKS

## Overview

AskStage is a local shell for question pages written by a coding agent. The agent writes each page as one HTML file and asks through AskStage's MCP tools; the shell shows the page in an isolated frame beside the list of questions and a chat with the agent, keeps the answers, and hands them back as JSON. It ships as one Claude Code plugin.

This file holds rules, never status. Where the state lives:

- **Merged:** `git log origin/main`; what users can do, `docs/user-notes/`.
- **In flight:** the open pull requests and the Issues labelled `in-progress`.
- **Left to the PO:** the Issues labelled `needs-po`.

## Binding documents

| Document | Holds | IDs |
|---|---|---|
| `docs/prd.md` | What AskStage does: requirements and non-goals | FR-n, NFR-n |
| `docs/spine.md` | Architecture decisions every change respects | AD-n |
| `docs/page-contract.md` | The ask, the page and the message bridge between page and shell | its own |
| `docs/threat-model.md` | Adversaries, threat areas and the paths each covers | its own |
| `docs/DESIGN.md` | How it looks: board, themes, tokens, brand screens, motion | sections |
| `docs/EXPERIENCE.md` | How it works: layout, states, flows, messages | sections |

- A change that alters what one of them says updates it in the same pull request.
- IDs are stable: amend an item in place, add the next number for a new one, never renumber or reuse. A dropped item stays with "Withdrawn" and the reason.
- Where they disagree, the page contract wins on messages and the ask, the threat model on security, the spine on architecture, the PRD on scope. A disagreement found is a defect Issue.
- `drafts/` (the prototypes, plans and research behind them) is the provenance of these documents and never overrides them. The decisions log of the 1.0.0 design, which their B, Q and D keys cite, was removed at the 1.0.0 release and is in the repository's history.

## Invariants every change respects

One line each; the binding text is in the cited IDs.

- **Fail closed** (NFR-4, AD-4): never return an answer the user did not give; an ask unknown to the current epoch is `discarded`.
- **Local by default** (NFR-1, NFR-2, AD-6): listen on `127.0.0.1`; a LAN interface only by an explicit setting; a token, or for a page's document and for the launch link a single-use credential minted with it, and `Host` and `Origin` checks on every request.
- **Pages are isolated** (NFR-3, AD-2): an agent page runs in an opaque-origin frame that holds no token; what it can reach is in the page contract and the threat model.
- **The shell never edits a page** (AD-8): a change to a page is the agent rewriting its file.
- **No model call, no telemetry** (NFR-5, NFR-6): AskStage's own code calls no model and makes no outbound connection; feedback leaves through the user's browser.
- **Minimal runtime** (NFR-7, AD-14): no served library set, no built-in widgets beyond the plain question, no TLS. The Markdown view (FR-27) shows a linked document and takes no answer.
- **Links open on the user's act** (FR-26 to FR-28, AD-18): a link's file is read or opened, and its address opened, only by the user's act in the shell, and so is a Markdown file a document in the view links to; a picture of the project comes with the document that names it; the session process never opens an address, and starts the system's opener only for a connection to loopback and a type the page contract lists.
- **Licence** (NFR-8): MIT; dependencies pinned exactly.

## Working documents

| Location | Role | Status | Git |
|---|---|---|---|
| `docs/` (the table above) | Binding documents | Authoritative | committed |
| `docs/user-notes/` | What a user can do, settings, messages, what can go wrong; one file per stream (`S<n>.md`) or Issue (`issue-<n>.md`); the docsite is written from them | Record | committed |
| `docs/benchmark.md` | What an ask costs against the terminal, with its method; measured again when the skill or the tools change what an ask takes | Record | committed |
| `docs/session-process.md` | Where the session process, the tools and the security envelope live in the code; never overrides the binding documents | Record | committed |
| `docs/harness-history.md` | Why the agents, skills and instruction files are shaped as they are, one row per change | Record | committed |
| `drafts/` | Plans, prototypes, research a later session needs | Draft; never overrides `docs/` | committed |
| GitHub Issues (`MrBogomips/askstage`) | The backlog | Authoritative | remote |
| `.claude/agents/`, `.claude/skills/` | The agent harness, edited by hand | Tooling | committed |
| `.claude/settings.json` | The site-kit declaration: the `web-platform` marketplace, the `site-kit` plugin and the session-start hook that checks it; written by `mrbogomips-seo site-kit setup`, which keeps the file's other entries | Tooling | committed |
| `.github/` | Issue templates, CI, release and Pages workflows | Tooling | committed |
| `site/` | The user documentation site, in English and Italian, written from `docs/user-notes/` and checked against the code; its own pnpm toolchain and lockfile, outside the Bun workspace; how to build it and write a page in `site/README.md` | Published by the Pages workflow on a push to `main` that changes it, or by hand; never overrides `docs/` | committed |
| `release` branch | The built plugin tree, one commit per release, written only by `release.yml`, which pushes it with the deploy key in the `RELEASE_DEPLOY_KEY` secret (the ruleset `release branch: deploy key only` refuses creating and updating it to everyone but deploy keys, Issue #95; which runs can read the key, Issue #94 and the threat model's R-11), never merged; it carries no marketplace file: users install `askstage@mrbogomips` from the owner's marketplace (`MrBogomips/claude-plugins`), whose entry reads this branch | Generated | remote only |

There is no spec-driven framework: one Issue, one pull request.

## The backlog

The Issues are the backlog: requests, defects, feedback from users and the decisions that belong to the PO. Session notes, agent memory and chat are not: hand work between sessions as Issue numbers.

- Load the `askstage-issues` skill before you open, label, triage, pick up or close an Issue. It holds the labels, the duplicate search, the lanes and the feedback format.
- An Issue is self-contained: steps, expected and observed behaviour and the evidence, inline. Never a local path as the only evidence.
- Never put a board link (it carries the token), a token, a session file or a page's content in an Issue. Reproduce on neutral content.

## Agent harness

The `askstage-delivery` skill takes an Issue to a pull request ready for the PO to merge and says who does what: `askstage-implementer` writes the code and its tests, `askstage-reviewer` reviews every pull request once, `askstage-security-reviewer` joins only when the diff touches the session process's HTTP or WebSocket host, the token and the `Host` and `Origin` checks, file reading, the message bridge, page serving, the release workflow or dependencies. Use it to implement, review, fix review findings or prepare a pull request. Answer questions directly. A change to the harness adds a row to `docs/harness-history.md`.

## Commands

```sh
./setup.sh        # set up a checkout or worktree; run it in every new worktree
./setup.sh --ci   # as CI runs it: frozen lockfile
bun run check     # what CI runs: types, lint, tests (coverage reported, not a gate), repository checks
bun run build     # the plugin's bundle, which the end-to-end tests and the release use
bun run test:browser:smoke   # what CI runs after the check: a few browser files on the happy path
bun run test:browser         # the full browser suite, run by hand
```

CI runs on a pull request only, not on the merge to `main`. The full browser suite runs by hand (`gh workflow run browser.yml --ref <branch>`): before a release tag, and on a pull request that changes the review, Send or the page frame's defences (threat model, T-4) or the pinned Playwright (a browser update: threat model, T-3), at the coordinator's judgment.

`bun run check` compares the built bundle in `dist/` with a fresh build: after a change to the sources, run `bun run build` first, or that one test fails on the old bundle.

The documentation site builds apart, from `site/` (`pnpm install`, `pnpm build` and the checks in `site/README.md`). Each session starts with the site kit's check, the session-start hook in `.claude/settings.json`: when the `site-kit` plugin is missing it prints the command that installs it (`pnpm exec mrbogomips-seo site-kit install` in `site/`, once per clone), and it never blocks a session.

The scripts and their steps are in `package.json`; what the session process, the tools and the security envelope are, and where each lives, is in `docs/session-process.md`.

## Git and pull requests

- One Issue, one branch, one worktree, one pull request. Branch `feature/<slug>` or `fix/<slug>` from `origin/main`.
- Conventional commits: `<type>(<scope>): <description>`, type `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf` or `ci`. A commit body may say `Refs #n`; the pull request body says `Closes #n`.
- **The skill teaches what the model can use.** A change that adds or alters something the agent uses (a tool or a field of one, a message of the page contract, a page feature) adds to the plugin's skill (`tools/build/skill/`, then `bun run build:skill`) a short usage snippet and a proposal of when to use it, in the same pull request.
- **Tests go where a mistake costs**, written with the change: answers (never one the user did not give; fail closed), the token and the `Host` and `Origin` checks, the file readers, the message bridge's validation. The interface gets one happy-path test per feature, no matrices of window sizes, themes or spacings; the rest is checked by eye, and the pull request names the mockup or the manual check. Run `bun run check` once before the pull request.
- The pull request body says what changed and why, the lane, the checks run and their results, the `Closes` line, the defaults taken and what is left for the PO.
- **Merging.** The PO merges (squash). Once CI is green and its review has no open high finding (medium and low findings are filed as Issues), the session that opened a pull request labels it `ready-for-po`, says it is ready and stops; the PO lists them with `gh pr list --label ready-for-po`. GitHub deletes a merged pull request's branch (the repository's `delete_branch_on_merge` setting). Nobody pushes to `main` directly.
- **Releases.** A pull request sets the version in every manifest and in the lockfile's workspace entries (`bun.lock`), updates the version the site's home says it documents (`site/src/content/docs/index.mdx` and its Italian twin), and adds a `## <version>` section to `CHANGELOG.md`; once merged, the PO (or a session the PO asks) pushes the tag `v<version>` on that commit of `main`. `release.yml` builds the plugin tree, commits it to the `release` branch and creates the GitHub release. Releases are the PO's call: when a delivery finishes with user-visible changes merged after the last tag, the session proposes the release in the same turn, or prepares its pull request without asking when the PO has already asked for one; merged work never waits unreleased without the PO knowing.
- **No AI attribution of any kind**: no tool, model or vendor named as author, co-author or generator; no co-author or session trailers; no links to an assistant's sessions or service; no "generated with" notes. This holds for commits, pull requests, Issues, comments, code comments and documents.

## Git / PR Working Policy

- Worktree usage: enabled
- Worktree location: sibling
- Base branch: main
- Recorded on: 2026-12-06

- Worktrees live beside the repository in `../askstage-worktrees/<slug>`, named after the branch's slug, one per branch. From the main checkout: `git fetch origin && git worktree add ../askstage-worktrees/<slug> -b feature/<slug> origin/main`.
- Run `./setup.sh` in a new worktree: `node_modules/` is not shared between checkouts.
- After the merge, remove the worktree and the local branch once nothing in it is uncommitted or kept aside and the branch is at the merged pull request's head (the test is in `askstage-delivery`, section 2): the session that opened the pull request if it is still running, otherwise the sweep that starts every delivery run (`askstage-delivery`, section 2).
