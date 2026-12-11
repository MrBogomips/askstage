# Issue #196: a link says what it is: the service's mark, a type word, and a tooltip of detail

What a user gets: in a question's text and in the Links dialog, each link shows what it is before it is opened, so a question that cites twenty things can be read at a glance. The agent writes the same `[label](target)` as before; the shell works the rest out from the target alone. Nothing is fetched: no page, no title, no status and no icon file is loaded for it, and the agent's label never decides what a link is.

## What a user sees

- **A web address of a known service** shows the product's mark (one colour, the grey of the other icons, in every theme) and a type word in mono capitals. A pull request on GitHub reads `PR`; a Jira issue `JIRA`; a Google spreadsheet `SHEET`.
- **Any other web address** keeps the globe and has no word.
- **A Markdown file** shows the Markdown mark and no word.
- **Any other file of the project** has no mark, only a type word: its language for a source file (`TS`, `C#`, `PY`, ...), its format for a document or a picture (`XLSX`, `PDF`, `PNG`, ...).
- **The arrow** (↗) stays only on what opens outside the board: a web page, and a document opened in its application.
- **A tooltip of detail** shows when the pointer is on a citation or the keyboard focus is on it, and goes with Escape, a scroll, or the pointer or the focus leaving. It says the title (for example "GitHub pull request #232"), the parts (the repository, project, site, space or workspace of a service; the path and the section or lines of a file), the whole address, and where it opens: "Opens in a new tab", "Opens in its application", "Shown in the Links list" (a document on a board reached over the network), or "Read here, beside the question" with the section or the lines it will be read at.
- **In the Links dialog** a row has the same mark and word beside its name, and the tooltip shows when the pointer rests on the name. The row still says its kind in words and its whole address, as before; the tooltip is not shown for the keyboard, since the row already says all of it where the controls are.
- **A screen reader** hears, as before, the kind of link and its whole target first, then the agent's words; the tooltip is its description.

## The mapping

See the site's page on link kinds for the whole table. In short:

| Service | The address is | Type words |
|---|---|---|
| GitHub | `github.com` | PR, ISSUE, COMMIT, DISCUSSION, RELEASE, RUN, FILE |
| GitLab | `gitlab.com` | MR, ISSUE, COMMIT, PIPELINE, EPIC, FILE |
| Jira | `<name>.atlassian.net/browse/KEY-n` | JIRA |
| Confluence | `<name>.atlassian.net/wiki/...` | PAGE |
| Azure DevOps | `dev.azure.com`, `<name>.visualstudio.com` | PR, WORK ITEM, BUILD, COMMIT, FILE |
| Bitbucket | `bitbucket.org` | PR, ISSUE, COMMIT |
| Linear | `linear.app` | ISSUE, PROJECT |
| Google | `docs.google.com/document`, `/spreadsheets`, `/presentation` | DOC, SHEET, SLIDES |
| Microsoft 365 | `<name>.sharepoint.com` (`/:w:/`, `/:x:/`, `/:p:/`), `onedrive.live.com` (`app=Word`, `Excel`, `PowerPoint`) | DOC, SHEET, SLIDES |
| iCloud | `www.icloud.com/numbers`, `/pages`, `/keynote` | SHEET, DOC, SLIDES |

The host must be exactly the service's: `github.com.example.org`, `evilgithub.com`, `www.github.com`, a host with a port, or one that is not written in lower case is the globe. `<name>` is one label of letters, digits and hyphens. A known host with a path the rules do not know (the home of a repository, a Confluence space overview) keeps its mark and has no word. Self-hosted instances (GitHub Enterprise, GitLab self-managed, Jira Data Center) are not recognised: they show the globe. The marks of Azure DevOps and of Microsoft 365 are plain neutral drawings (a board and a page), since the mark library AskStage takes its marks from has none of Microsoft's.

## New document types

`numbers`, `pages` and `key` (Apple Numbers, Pages and Keynote) may be linked, as documents opened in their application (word: `NUMBERS`, `PAGES`, `KEY`). Only a single file opens. An iWork file saved as a package is a folder, and a folder is refused, as any file that is not a plain file of the project is: the row says "Not opened: the file is no longer there, or is no longer a plain file of the project."

Because `.key` is also the extension of private keys, these three types are held to the rules of a source file's name: a link to a file in a dot folder (`.ssh/x.key`), a dotfile, a lock file or a name that says it holds a secret (`secrets/deck.key`, `credentials.pages`) is refused when the agent declares it. And when the user presses "Open in its application" the session process looks at the file's first four bytes: a single-file iWork document is a ZIP archive and starts `PK\x03\x04`. A PEM key, an empty file or any other content is not opened, and the row says "Not opened: the file is not an iWork document, which is a single file of a ZIP archive. The file is <path>, in your project." (the board message's reason is `link-not-iwork`).

## Settings

None.

## What can go wrong

- A service's page of a kind the rules do not know shows the mark and no word: that is the rule, not a fault. On Atlassian, Google and iCloud hosts, which serve other products too, a path outside the known prefixes shows the globe.
- A link whose host is a look-alike shows the globe. Check the address in the tooltip or in the row.
- The tooltip is drawn by the board over the question; in a very small window it moves to stay inside it.
