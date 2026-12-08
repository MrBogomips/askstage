# Issue #82: named links, the Markdown view, opening a file in its application

What a user gets: the agent can attach named links to an ask or to a question, material to look at before answering: a web page, a Markdown file of the project, or another document of the project. The board lists them in a dialog and opens one only when the user presses its control. A Markdown file can be read inside the board; a document opens in the application the system has for it. The docsite page is written from these notes. The binding texts are `docs/EXPERIENCE.md` ("Links", FR-26 to FR-28), `docs/page-contract.md` (sections 3, 3.1 and 6.2) and `docs/threat-model.md` (T-16).

## What a user sees

- **See that there are links.** While the ask or a question in view has links, the page's head shows "Links 3": the word, the number of links it opens, and a link's icon. It is there for a page and for a plain question alike, and on a closed session, whose links can still be read. An ended board has none. Where the head is short, the control keeps its icon and its number alone.
- **Open the dialog.** "Links" opens a dialog of that name. It shows the links of the questions in view first, under "For question 4" (one group a question when the page answers several), then the ask's own, under "For the whole session". Close or Escape shuts it and the focus goes back to "Links".
- **Read a row.** Each link shows its name as the agent wrote it, shown as text; its kind, in a mono label ("Web page", "Markdown file", "Document"); its target whole, wrapped and never cut (the address, or the file's path in the project); and its controls.
- **Use the controls, by kind.**
  - Web page: "Open in a new tab ↗". The address opens in a new browser tab, at the address the row shows. The new tab cannot reach the board and gets no referrer. A row whose address the browser would read as another host than the one written has no control and says "Not opened from here: your browser reads this address as another host."
  - Markdown file (`.md`, `.markdown`): "Read here" and "Open in its application".
  - Document (`txt`, `csv`, `tsv`, `pdf`, `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`, `png`, `jpg`, `jpeg`, `gif`, `webp`): "Open in its application".
- **Nothing opens by itself.** Not when a link arrives, not when it is pointed at, not when a page says so: only when the user presses a control.
- **Open a file in its application.** "Open in its application" asks the session process to open the file with the application the system has for it. The session process checks the file again first (still there, still a plain file of the project, no symbolic link on its path) and starts the platform's own opener with that one path. One opening runs at a time, and the next waits a second. Under the row the dialog says "Asked your system to open it."
- **Read a Markdown file here.** "Read here" opens the Markdown view, a dialog as large as the window allows. Its title is the link's name, the file's path is under it, then come "Reload", "Open in its application" (not over the network) and Close, and under them the document, which scrolls.
  - The document shows formatted: headings, paragraphs, emphasis, lists and task lists, quotations, code in the mono font, tables, rules. A block of settings at the head of the file (front matter) shows as code.
  - Markup written in the file shows as text. A picture is not loaded: it shows as "Picture not shown: <its words> (<its address>)", or "Picture not shown (<its address>)" when it has no words.
  - A link in the document is underlined. Pressing it opens nothing: a bar at the foot of the view says "This link goes to <address>", with "Open in a new tab ↗" and Dismiss. For anything else (another file, a mail address) the bar says "Not opened from here: <target>. AskStage opens web addresses only." Links to other files are not followed.
  - A link to a heading of the same document (its target starts with `#`) scrolls the view to that heading and moves the focus there; it reads no file. Headings are named as GitHub names them. When no heading matches, the bar says "This document has no heading for <target>."
  - A file nested deeper than 32 levels shows what lies deeper as its text, and a file the view cannot format at all shows its text unformatted under "This file could not be formatted. Here is its text."
  - "Reload" reads the file again and keeps the place where it can. The view reads the file each time it is asked, so it shows the file as it is then.
  - Close or Escape shuts the view and brings the Links dialog back.
- **Over the network.** "Open in its application" is not shown: the application would start on the machine that runs the session, where the user at the other device would not see it. The dialog says once, above the links: "Files open in an application only on the machine that runs the session. This board is reached over the network." "Read here" and web pages work there too. The text of the file then travels unencrypted, like everything else on a LAN board (`docs/user-notes/S5.md`).
- **Privacy.** Nothing the user does with a link reaches the agent: no tool and no event says that a link was opened or read. A page is told nothing about links and cannot open one; it refers to a link by its name, in words. The session process reads a linked file only for the Markdown view, only when the user asks, and the text goes to the board and to nobody else: the agent gains no read by naming a file.
- **Settings.** None are added. The file types are fixed (below), and there is no setting to add one: the product owner kept the short list (Issue #98). Of the answers on Issue #99, the link to a heading is built here; pictures of the project and links between Markdown files of the project come with that Issue's own pull request, and until then a picture is not shown and a link to another file is not followed.
- **Holds.** When the Links dialog or the view closes, an answer a page handed over meanwhile is held again before it can be sent (T-4): read it in the answers bar, then send.

## Messages the board shows

Under a row, after "Open in its application":

- **"Asked your system to open it."** The session process started the system's opener. Which application opens, and whether it does, is the system's matter.
- **"Not opened: the file is no longer there, or is no longer a plain file of the project."** The file was deleted, replaced by a folder, or replaced by a link. Nothing was opened.
- **"Not opened: nothing on this machine can open files for AskStage. The file is <path>, in your project."** The session runs where there is no system opener: a remote host, a container, a session without a display. Open the file yourself at the path shown.
- **"Not opened: the system could not start an application for it. The file is <path>, in your project."** The opener ran and failed. Open the file yourself at the path shown.
- **"Not opened: another file is being opened. Try again in a moment."** One opening runs at a time, and the next waits a second.
- **"Not opened: on this system AskStage opens only files whose path is made of letters, digits, spaces, dots, hyphens and underscores. The file is <path>, in your project."** Under WSL only. The opener there hands the path to PowerShell, which gives a meaning to characters such as `$`, a backtick and quotation marks, so AskStage refuses a path that holds anything but letters, marks and digits of any script, plain spaces, `.`, `_`, `-` and `/`, the project's own folders included. Open the file yourself, or rename it.
- **"Not opened: the board lost its connection to the session."** The connection closed before the session answered; the file may or may not have opened.
- **"Not opened: the session refused it (<reason>)."** Any other refusal, with the session's reason.
- **"These links changed. Here are the current ones."** The agent replaced the links while the dialog was open. The dialog is drawn again; nothing was opened or read from the old list, so the target you read is the target you open.

Over the network, above the links: "Files open in an application only on the machine that runs the session. This board is reached over the network." The same words show under a row when the session refuses an opening the board offered, because it does not take the connection for a local one.

In the Markdown view:

- **"Picture not shown: <its words> (<its address>)"** in place of a picture; **"Picture not shown (<its address>)"** for a picture with no words.
- **"This link goes to <address>"**, with "Open in a new tab ↗" and Dismiss, when a link of the document is pressed.
- **"Not opened from here: <target>. AskStage opens web addresses only."** The link is not an `http` or `https` address the shell can open.
- **"This document has no heading for <target>."** A link to a heading that the document does not have.
- **"Reading…"** while the file's text is on its way, and **"This file could not be formatted. Here is its text."** above a file shown unformatted.
- In place of the document, when the file cannot be shown:
  - "This file is no longer there, or is no longer a plain file of the project."
  - "This file is larger than the 512 KiB the view reads. Open it in its application." Over the network the message ends after the first sentence: there is no application to open it in.
  - "This file is not UTF-8 text."
  - "This link is no longer one of the session's links. Close to see the current ones." The agent replaced the links while the view was open.
  - "The board lost its connection to the session." Reload reads again.
  - "The session refused to read it (<reason>)." Any other refusal.

## What the agent's side can do

- **Declare links.** The optional field `links` of `ask` (the ask's own links, 20 at most) and `questions[].links` (at most 10 for that question; they count inside the question's 12,000 characters). A question shown by a page and a plain question may both have them.
- **Shape of a link.** A `name` (one line, 120 characters at most) and exactly one target: `url` or `file`. A link with both, with neither, or with another field makes the `ask` invalid. The kind comes from the target, never from the agent.
- **`url`.** An absolute `http` or `https` address of 1 to 2,000 characters, written in ASCII exactly as it is to be opened: a lower-case host (a name in another script in its `xn--` form), an optional port, an optional path, query and fragment; no user name or password, no blank, no `\`, no character outside ASCII (an agent percent-encodes a letter of another script in a path). The session process keeps it as given and changes nothing in it. An address the browser would read as another host than the one written (a number in place of a name, such as `0x7f.1`) is shown and not opened.
- **`file`.** A path relative to the project root, 1 to 512 characters, with `/` between segments, none empty, `.` or `..`, no leading `/`, no `\`. A name may hold plain spaces (but not at either end of a segment) and letters, marks and digits of any script, and no character that does not show: no joiner (U+200C, U+200D), no emoji selector (U+FE0F, so an emoji is written without it), no braille blank (U+2800), no object replacement character (U+FFFC), no Hangul filler, no musical null notehead (U+1D159), no Khitan filler (U+16FE4) or other code point a screen leaves empty, no code point the Unicode standard has not assigned (U+0378, U+FFFF, and every other noncharacter), no private-use code point (U+E000 and the like), and no blank other than the plain space. The last segment ends in one of `md`, `markdown`, `txt`, `csv`, `tsv`, `pdf`, `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`, `png`, `jpg`, `jpeg`, `gif`, `webp`, compared without case. The file must exist when the link is declared: a regular file with one name, with no symbolic link followed at any point of the path. A file of any other type, a program, a script, an HTML file or a format that carries macros cannot be a link, and the `ask` is refused. Nothing of the file is read at the declaration.
- **Replace links.** `update` with the action `links` and a `links` list replaces the whole list of the ask, or with `questionId` the whole list of that question; an empty list removes them. It is not a new wording: the question keeps its wording number and its draft. It is refused for a question the user answered or declined. A refused `ask` or `update` changes nothing.

## What can go wrong

- **The control "Links" is not there.** The ask and the question in view have no links, or the board has ended in this tab.
- **A row for a web page has no "Open in a new tab ↗".** The browser would read the address as another host than the one written, so it is shown and not opened.
- **"Open in its application" does nothing you can see.** The message under the row says why. The system chooses the application, from the file's name or content; AskStage cannot promise which one, and cannot choose it.
- **A document can carry what its application acts on:** a formula, an embedded object, a defect of the application. The list leaves out the formats made to carry programs and promises nothing about the applications. A process that can write the project could swap the file between AskStage's check and the system's open. Open a document from a project you trust, as you would any other file.
- **Part of a Markdown file, or all of it, shows unformatted.** The view bounds the work of formatting: a file with a line nested deeper than the view draws (more than 128 columns of leading blanks, or more than 32 quotation or list markers at its start), a run of more than 10,000 lines with no blank line between them, or lines of list items that go on for thousands of lines in one piece (more than 2,000 lines in one run, or the equivalent in many) shows as its text under "This file could not be formatted. Here is its text."; a paragraph, heading or table cell of more than 16 KiB, and whatever is left after a second and a half of formatting, stands as its text under "Part of this file is shown unformatted: it would take too long to format." Open the file in its application to read it formatted.
- **The Markdown view is slow or the tab is busy.** A file built to make the parser slow in a way those bounds do not catch can still keep the board's tab busy, up to the view's 512 KiB limit. Close the tab and open the board again from its link; the session process is not affected.
- **A control does nothing for a moment.** After the agent replaces the links, the rows' controls are dimmed and held for a second, and so is "Open in a new tab ↗" in the view's bar after it shows: a click already on its way cannot land on a control you have not read. Press again.
- **Under Linux or WSL "nothing on this machine can open files" although an opener is installed.** AskStage does not use an opener found in a folder of the project, such as an activated environment's `bin`: only one outside the project.
- **A link's name or address is not what the page says.** The agent chose both. The row shows the whole target before any control: read the host before you open a web page.
- **The file changed after the agent declared it.** The view and the system's opener read the file as it is when you press the control, not as it was declared. A file removed since is reported by the message above.
- **A board reached over the network** cannot open files in an application, by design; use "Read here" for a Markdown file, or open the file on the machine that runs the session.
- **A board reached through a forwarder.** A tunnel or an SSH forward that relays another device to the session's machine arrives there as a local connection, so "Open in its application" is offered and starts the application on the session's machine, where nobody may be sitting. LAN access (the `lan` setting) does not have this: it is refused there.
- **Under WSL nothing opens.** The project's path, or the file's name, holds a character outside letters, digits, spaces, dots, hyphens and underscores: see the message above.
- **A file name is refused when the agent declares the link.** Names that need a joiner (some Persian and Indic names), or an emoji written with its selector, cannot be links: the path would hold a character that does not show.
