---
name: askstage-issues
description: Use when opening, searching, labelling, triaging, commenting on, picking up or closing an Issue of MrBogomips/askstage - a defect, a feature, a question for the PO, a review finding to file, or a [bug] or [feedback] Issue posted from the shell - and when deciding which lane a piece of work takes or how an Issue becomes a pull request. Holds the labels, the duplicate search, the lanes, the fixed feedback format and the Issue templates. Not for GitHub work outside this repository.
---

# AskStage Issues

The Issues of `MrBogomips/askstage` are the backlog (`AGENTS.md`, The backlog). Every `gh` command below takes `--repo MrBogomips/askstage`, left out for brevity. Write bodies to a file outside the repository and pass `--body-file`.

## 1. Labels

The labels below are for Issues, except `ready-for-po`, which marks a pull request. Each Issue has one `type:`, one `source:`, one or more `area:`; a defect also has one `sev:`.

| Label | Meaning |
|---|---|
| `type:defect` | Behaviour that differs from the binding documents or the PO's intent; `[bug]` Issues from the shell |
| `type:feature` | A capability wanted |
| `type:feedback` | A `[feedback]` Issue from the shell: an opinion to weigh, not yet a request |
| `type:question` | A decision that belongs to the PO |
| `type:chore` | Maintenance, tooling, documents, the harness |
| `sev:H` | A wrong or lost answer (including answers not restored after a rewrite), a security hole, data loss |
| `sev:M` | A requirement not met |
| `sev:L` | Wording, records, minor gaps |
| `source:user` | Posted by a user, usually from the shell's Help menu |
| `source:po` | Asked by the PO |
| `source:review` | Found by a review or during other work |
| `needs-po` | Waiting for a PO decision |
| `in-progress` | A branch is working on it |
| `ready-for-po` | On a pull request: ready for the PO's merge, CI green and no high review finding open (`askstage-delivery`, step 9) |

Areas (take every one the Issue touches, the most specific first): `area:shell` (layout, list, frame, the review and Send, closing), `area:page-contract` (the ask, the bridge, page serving), `area:chat` (chat, change requests, activity), `area:look` (themes, tokens, brand screens, motion), `area:feedback` (Help menu, the drafted Issue, capture), `area:session` (session process, event log, MCP tools), `area:hooks-mod`, `area:security` (token, `Host` and `Origin`, LAN), `area:agent-skill` (the plugin's skill and example pages), `area:ci`, `area:release`, `area:docs`, `area:harness`. When none fits, create one (`gh label create area:<name> --color BFDADC --description "<what it covers>"`) and add it here in the same pull request.

The labels are created on the repository by `.github/labels.sh` (idempotent: `sh .github/labels.sh`). A label added here is added there too.

## 2. Open an Issue

1. **Search first**, open and closed, with two or three wordings (the symptom, the component, the message text):
   ```sh
   gh issue list --state all --search "<words> in:title,body"
   ```
   An open match gets what is new as a comment. A closed one that came back gets a new Issue whose Origin says "Regression of #n".
2. **Title** states the problem or the want, never the fix; a question starts with "Question:", a chore with "Chore:". Issues from the shell keep their `[bug]` or `[feedback]` prefix.
3. **Body** follows its template in `.github/ISSUE_TEMPLATE/` (without the front matter and comments): `task.md` for work found by the PO or an agent, `bug.md` and `feedback.md` for the shell's format. One finding per Issue.
4. **Self-contained.** Steps, expected and observed behaviour and the evidence, inline. Never a board link (it carries the token), a token, a session file, or a page's or answer's content; reproduce on neutral content. Images are attached on GitHub, never local paths.
   ```sh
   gh issue create --title "<title>" --body-file <file> --label type:defect --label sev:M --label source:review --label area:shell
   ```

## 3. Triage

For each new Issue: check the type, source, areas and, for a defect, the severity.

- **From the shell** (`source:user`): check the body has the fixed format of section 5 and no content of a session (questions, answers, page text; a description of the behaviour, such as "my earlier answers were lost", is not content). If it has, edit it out, then delete the revision that holds it from the Issue's edit history (the "edited" menu; a repository admin can), and say so in a comment; when the content is in the first revision, close the Issue as not planned, delete it if you can, and open a clean copy. A `[bug]` that reproduces on neutral content gets its `sev:` label; one that does not gets a comment asking for steps and stays without `sev:` until it reproduces, and an unattended run goes on with another Issue. A `[feedback]` stays `type:feedback` until the PO turns it into a feature, a question or a close.
- **A decision only the PO can take:** `needs-po` and one comment with the question, the options and their consequences, and the proposed default with its reason. A proposed default is not an answer. **The one rule for unattended runs:** a run may build on a proposed default only when it can be undone by a later pull request (not a release, a deletion, a public announcement or a change of visibility); it records the default under "Defaults taken" in the pull request and leaves `needs-po` on. Otherwise the work that depends on it waits.

## 4. Lanes, and from Issue to pull request

The coordinator chooses the lane from the Issue's content when it picks it up, and names it in the pull request body.

| Lane | When | Steps |
|---|---|---|
| **design** | Any change, with or without code, that adds or alters an FR, NFR or AD, a message of the page contract, or a section of `DESIGN.md` or `EXPERIENCE.md` | the code, if any, as in small; then the binding documents, briefly, in the same pull request. A reversal of a PO decision waits for the PO (`needs-po`) |
| **small** | Code that alters none of the above | implementer (code, and tests where a mistake costs), review, pull request |
| **docs** | Documents, Issue templates, workflows or the harness only, altering none of the above | the coordinator writes it, review, pull request |

Every lane: one Issue, one branch, one pull request that says `Closes #n`; the security reviewer joins only on the paths `askstage-delivery` section 1 names. The steps, the agents and the merge rule are in the `askstage-delivery` skill. An Issue too big for one pull request is split into Issues first, each closed by its own pull request; the parent lists them and closes with the last.

Picking: with no Issue given, list the ready ones (`gh issue list --state open --search "-label:needs-po -label:in-progress -label:type:feedback -label:type:question"`) and take, in order, `sev:H` defects, then `source:po` Issues, then the oldest. Picking up: once the branch exists, `gh issue edit <n> --add-label in-progress` and a comment `Branch <branch>`. Dropping: a comment with where the work went, and the label off. A pull request merged with `Closes #n` closes the Issue; an Issue that needs no change is closed by hand with the reason (`--reason "not planned"`, `--duplicate-of <m>`, or a comment with the decision and where it is recorded).

## 5. The feedback format (FR-22)

The agent drafts it with the `update` action `feedback`; the session process writes the body, with a Session section of its own counts, and the shell's dialog lets the user edit it. On "Continue on GitHub" the browser opens `https://github.com/MrBogomips/askstage/issues/new?template=<bug.md|feedback.md>&title=<title>&body=<body>`, both values URL-encoded, so the template's labels apply and the body replaces its text. Both the session process and the dialog refuse an encoded address over 8,000 characters, and a text that holds a board link, a `t=` parameter or a session path; the dialog also refuses this board's token and address, and a character that does not show.

```markdown
Title: [bug] <one line>   |   [feedback] <one line>

## What happened              ← a feedback has "## What I would change, and why" in place of these three
## What I expected
## Steps
## Environment
AskStage <version> · <harness> <version> · <browser> <version> · <system> · local | LAN access
## Session
<n> questions, <n> pages, <n> rewrites. No question, answer or page content.
## Pictures
<n> picture(s), attached by the reporter. | None.
```

The section names, their order and the template file names are an interface: the shell's feedback code and these templates change together.
