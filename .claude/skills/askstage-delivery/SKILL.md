---
name: askstage-delivery
description: Use when an AskStage Issue is to be implemented, continued, reviewed, fixed after review, or taken to a pull request ready for the PO's merge, in attended or unattended runs - says which project agent does each step at which effort, what each call carries, the one review and what its findings become, the checks, the pull request body and the merge rule. Not for answering questions, and not for triage alone (askstage-issues).
---

# Delivering an AskStage Issue

The session that runs this skill is the coordinator: it holds the Issue, the branch, the SHAs and the findings, delegates the code to the implementer and the judgment to the reviewers, and keeps their conclusions, not their reading. One Issue, one branch, one pull request.

## 1. Who does what

| Step | Who | Model · effort | Raise to |
|---|---|---|---|
| Pick, triage, choose the lane, write the brief | coordinator (this session) | as the session runs | |
| Code and its tests; the fix of high findings | `askstage-implementer` | sonnet · medium | high for the session process, the bridge, security paths, a second attempt |
| Review of every pull request, once | `askstage-reviewer` | opus · medium | |
| Security review, only when the diff touches the session process's HTTP or WebSocket host, the token and the `Host` and `Origin` checks, file reading, the message bridge, page serving, the release workflow or dependencies (not CSS, not a view-only change) | `askstage-security-reviewer` | opus · high | |
| Binding-document update (design lane), after the code | coordinator | | |
| Pull request, CI, ready for the PO's merge | coordinator | | |

Spawn each agent with its own name as the subagent type; pass `effort` on the call only when it differs from the agent's default. A documents-only or harness-only change needs no implementer: the coordinator writes it.

## 2. Flow

**The sweep, before step 1, in every run.** From the main checkout (`cd "$(git rev-parse --path-format=absolute --git-common-dir)/.."`), remove what merged pull requests left, and nothing else:

- Take the worktrees from `git worktree list --porcelain`, each a `worktree <path>` with its `branch refs/heads/<branch>` line; leave the main checkout, its branch, and any worktree with no `branch` line (detached, or in the middle of a rebase). Take the other local branches from `git for-each-ref --format='%(refname:short)' refs/heads`.
- For each branch, the merged head is `gh pr list --state merged --base main --head <branch> --json headRefOid -q '.[0].headRefOid'`; an empty answer means no merged pull request: leave it.
- A worktree goes when `git -C <path> rev-parse HEAD` equals the merged head and `git -C <path> status --porcelain --ignored` lists nothing but build output, at any depth: `node_modules/`, `dist/`, `coverage/`, `*.tsbuildinfo`, `hooks/askstage-mod.js`, `site/.astro/`. A session folder under `.askstage/` or a local settings file keeps it. Then `git worktree remove <path>` and `git branch -D <branch>`, in that order.
- A branch with no worktree goes when `git rev-parse <branch>` equals the merged head: `git branch -D <branch>`.
- Do not judge by `ahead` or `@{u}`: a branch may track `origin/main`, and a squash merge leaves it ahead and unmerged to git. Say what was left and why.

The remote branch is deleted by GitHub on merge (the repository's `delete_branch_on_merge`, set with `gh api -X PATCH repos/MrBogomips/askstage -F delete_branch_on_merge=true`); if it is still there after a merge and the first field of `git ls-remote origin refs/heads/<branch>` is the merged head, `git push origin --delete <branch>`; if it gives another commit, leave it and say so. Then go back to the run's worktree, if it has one.

1. **Pick.** Start from the Issue you were given, or pick one as `askstage-issues` section 4 says. Read it; it is ready when it has a `type:`, a `source:` and an `area:` label (a defect also a `sev:`), is not `type:feedback` or `type:question` (those wait for the PO), and is not `needs-po` on the part you will build; triage it first if not. Choose the lane. An Issue blocked on the PO waits, except as the one rule for unattended runs in `askstage-issues` section 3 allows.
2. **Worktree.** From the main checkout: `git fetch origin && git worktree add ../askstage-worktrees/<slug> -b feature/<slug> origin/main` (or `fix/<slug>`), then `./setup.sh` in it. Label the Issue `in-progress` and comment `Branch <branch>`.
3. **Design lane only.** If the change reverses a decision the PO took, stop and ask on the Issue (`needs-po`) before any code.
4. **Implement.** One `askstage-implementer` call with the brief of section 3. It commits; you check its report. A defect found on the way and not fixed here becomes its own Issue (`source:review`). Design lane: then update the binding documents, briefly, in the same branch: amend the FR, NFR or AD in place or add the next ID, update the page contract, `DESIGN.md` or `EXPERIENCE.md`.
   **The site, for what a user can see.** A change the user can see on the board (a new control, view or decoration) adds or updates its section of the site in the same branch, in English and Italian, with at least one picture of the real board in the dark and the light theme, captured by a script under `drafts/showcase/` (as `screenshots.ts` does, never by hand). Pictures and little text; the PO asks for the editorial review. A change with nothing to see needs no picture.
5. **Check.** `bun run check` in the worktree, green, once. Then `git fetch origin && git rebase origin/main`, and `bun run check` again only if the rebase brought changes.
6. **Review.** Pin `base=$(git merge-base origin/main HEAD)` and `head=$(git rev-parse HEAD)`. Run `askstage-reviewer` with the brief of section 3; in parallel, `askstage-security-reviewer` only when `git diff --stat $base..$head` touches the paths of section 1's table.
7. **Findings.** H findings go back to the implementer as fixes, with their IDs, and their tests when the path is one where a mistake costs (`AGENTS.md`, Git and pull requests); there is no re-review round. Each M and L finding is filed as an Issue (`source:review`, its severity) and listed in the pull request. An H finding the fix cannot close goes to the PO on the Issue (`needs-po`); the pull request is not marked ready.
8. **Pull request.** Push the branch and open the pull request with the body of section 4.
9. **Ready for the PO.** The PO merges. Once CI is green (`gh pr checks <n> --watch`) and no high finding is open, add the label `ready-for-po` (`gh pr edit <n> --add-label ready-for-po`), say the pull request is ready, and stop. The PO lists them with `gh pr list --label ready-for-po`. Before pushing anything to a pull request that carries the label, remove it (`gh pr edit <n> --remove-label ready-for-po`), and add it again only once this step holds again. The label holds for the head it was set on: a push nobody in a session made (Dependabot's rebase, "Update branch") does not remove it, so the PO reads it with `gh pr checks <n>`. If the session is still running after the PO's merge (`gh pr view <n> --json state` gives `MERGED`), it goes back to the main checkout and removes its worktree and local branch as the sweep does; otherwise the next run's sweep does. When the merged work is user-visible and `git log v<last tag>..origin/main` holds it, the same reply proposes the release (a pull request with the version in every manifest and a `CHANGELOG.md` section, then the PO's tag); if the PO already asked for releases, prepare that pull request without asking.

## 3. The implementer's brief

- the Issue number and its text in one paragraph; the absolute worktree path; the lane;
- the binding sections that apply, by ID or heading (`FR-10`, `AD-8`, `EXPERIENCE.md` Change requests);
- what is out of scope;
- which tests the change needs: those for the paths where a mistake costs, one happy-path test per interface feature, and no matrices of window sizes, themes or spacings;
- whether it may update binding documents (design lane: only to match what the Issue and the PO decided);
- for the fix: the high findings with their IDs, rules and scenarios.

The reviewers' brief: the absolute worktree path, base and head SHAs, the Issue number, the lane, the planned `Closes #n` line, and the IDs of findings already open.

## 4. The pull request body

```markdown
<what changed and why, two to five lines>

Lane: small | design | docs
Closes #<n>

## Checks
- bun run check: <result and counts>
- Browser: the smoke in CI; the full suite (`browser.yml`) <run, and its result | not run>
- By eye: <the mockup or manual check for interface changes, or "None">
- Site: <the section and its pictures, or "Nothing to see">
- Review: <reviewer(s)>, <counts by severity>; fixed: <H IDs>; filed: <#Issues for M and L>

## Defaults taken
<each default an unattended run took, or "None">

## Left for the PO
<decisions, hand checks, or "Nothing">
```

No attribution of any kind, in the body or in the commits.

## 5. When things go wrong

- An agent call returns nothing usable: retry once with a sharper brief, then do the step yourself and say so in the pull request.
- The implementer reports a contradiction with a binding document: stop, decide by the document (or ask the PO on the Issue), then resume.
- `bun run check` cannot run, or CI is red, only because a command or file the repository does not have yet is missing: say so in the pull request and do not mark it ready until the dependency lands.
- Reviewers disagree: keep both findings with their source, decide by the rule each cites, or ask the PO. Never drop a finding silently.

## 6. Dependabot pull requests

They bump the commit pins of the actions. Any session doing maintenance may take one as a docs-lane change: read the action's release notes between the two versions, check CI is green, review, and hand it to the PO as in step 9.

## 7. Changing the harness

A finding class that recurs, an agent that keeps failing or is bypassed, a step done by hand every time: change the agent, the skill or `AGENTS.md` in its own pull request, and add a row to `docs/harness-history.md` saying why.
