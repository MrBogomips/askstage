# Issue #124: pictures of the project and links between Markdown files in the Markdown view

What a user gets: in the Markdown view (`issue-82.md`), the pictures of the project that the open document names now show, and a link in the document to another Markdown file of the project is followed inside the view, with a way back. Pictures from the web are still not shown. The docsite page on links is written from these notes and from `issue-82.md`. The binding texts are `docs/EXPERIENCE.md` ("Links", step 5), `docs/page-contract.md` (3.1), `docs/shell-seams.md` (8.1, minor 1.4) and `docs/threat-model.md` (T-16, "Defence, what a document names").

## What a user sees

- **Pictures show.** A picture in the document shows in place of its words when its address is a path relative to the document's own folder that stays inside the project and ends in `png`, `jpg`, `jpeg`, `gif` or `webp`. The session process reads it when the document is drawn; until it arrives its place holds the words below. A picture is never wider than the document.
- **What a picture needs.**
  - At most 2 MiB, and no more than 8,192 pixels on a side or 16 million pixels in all.
  - Content of its type: its first bytes must be those of a PNG, a JPEG, a GIF or a WebP.
  - A still picture: an animated GIF, WebP or PNG is not shown.
  - A plain file of the project, with one name, with no symbolic link on its path, by the rules of a link's file.
  - Among the first 32 pictures of the document, and while the pictures of the document add up to 16 MiB and to 64 million pixels or less.
  - Never SVG, and never from the web: nothing is fetched from the web to draw a document.
  - A picture that does not meet these keeps its words: "Picture not shown: <its words> (<its address>)", or "Picture not shown (<its address>)" when it has no words.
- **Following a link to a Markdown file.** A link in the document is underlined, and pressing it opens nothing and sends nothing. For a Markdown file of the project (a path relative to the document's folder, inside the project, ending in `md` or `markdown`) the bar at the foot of the view says "This link goes to <path>, a file of your project.", the path from the project's root, with "Read here" and Dismiss. "Read here" is held for a second, like the bar's other control.
- **In the followed file.** "Read here" shows that file in the view, in place of the document: its name is the title, its path is under it. "Back" in the head returns to the document the user came from, at the place they left it, where it can. A picture that arrives above that place moves the text, so the place is set again as each picture loads, until the user scrolls. The followed file shows its own pictures, and its own links work the same way.
- **"Open in its application"** is offered only for the link's own file, not for one a document led to. It is held for a second each time it comes back, as at the view's opening.
- **A heading in the link.** A link that also names a heading (`plan.md#risks`) scrolls there once the file is drawn. When the file has no such heading it shows from its top and the bar says "This document has no heading for #risks." with Dismiss only. A link to a heading of the same document is as in `issue-82.md`.
- **Two files that link to each other.** A file already on the way (the link's own, or one the user came through) is gone back to, not read as a further one: the way is cut back to it and the file is read again, from its top or at the heading the link names.
- **The ninth file.** The way is the link's own file and eight more at most. For the ninth the bar says "Not followed: this would be the ninth file in a row from the session's link. Go back, or open the file from a link of its own." with Dismiss only.
- **Anything else** (a file of another type, a path that leaves the project, a mail address, `javascript:`, an address the grammar does not take or the browser reads as another host): the bar says "Not opened from here: <target>. AskStage opens web addresses and the project's Markdown files only." with Dismiss only. The focus moves to Dismiss, which hides the bar and gives the focus back to the link.
- **Reload** reads the file shown again, from the session's link through the files the user came by, and keeps the place where it can. Close shuts the view and brings the Links dialog back, as before.
- **Over the network.** It all works: the files and pictures travel like the rest of the board, which on a LAN is unencrypted. "Open in its application" is not offered, as before.
- **Settings.** None. The pictures' limits and types are fixed.
- **What the session process reads.** For the view, a declared link's document, and the Markdown files and pictures that it and the documents it leads to address in the form of a link or a picture, inside the project, by the rules of a link's file. It starts from the declared link each time and reads each document as it is at that moment, so a link the agent replaces takes its documents and pictures with it. A followed file is read on the user's act, after its path is shown; the pictures of a document come with it, without an act of their own. It reads no file of another type, none outside the project, and fetches nothing from the web. None of it is reported to the agent.

## Messages the board shows

In the Markdown view, in place of a picture:

- **"Picture not shown: <its words> (<its address>)"**, or **"Picture not shown (<its address>)"** for a picture with no words.

In the bar at the foot of the view:

- **"This link goes to <address>"**, with "Open in a new tab ↗" and Dismiss: a web address, as before.
- **"This link goes to <path>, a file of your project."**, with "Read here" and Dismiss: a Markdown file of the project.
- **"This document has no heading for #risks."**, or "<target>" for another heading, with Dismiss only: the followed file, or the document, has no such heading.
- **"Not followed: this would be the ninth file in a row from the session's link. Go back, or open the file from a link of its own."** with Dismiss only.
- **"Not followed: this document writes the address of <path> in a form AskStage does not read. Write it plainly, with no backslash and no character reference."** with Dismiss only: the document writes the address with a backslash escape or in another form the session process does not find.
- **"Not opened from here: <target>. AskStage opens web addresses and the project's Markdown files only."** with Dismiss only.

In place of the document, when a followed file cannot be shown (with "Back" in the head):

- "This file is no longer there, or is no longer a plain file of the project."
- "This file is larger than the 512 KiB the view reads." A followed file has no "Open in its application", so the words stop there.
- "This file is not UTF-8 text."
- "The document no longer links to this file." The document the user came from was changed, so it no longer writes that address.
- "This link is no longer one of the session's links. Close to see the current ones." The agent replaced the links.
- "The board lost its connection to the session." Reload reads again.
- "The session is busy reading linked files. Reload in a moment." The ask's requests for linked files came faster than the session process answers them, and the board's three tries were refused.
- "The session refused to read it (<reason>)." Any other refusal.

## What the agent's side can do

Nothing to declare: no field and no tool is added. The links and the pictures are written in the Markdown file as usual, relative to that file, and the agent changes what the view shows by writing the file.

- **Write the address plainly.** The session process reads the text and runs no Markdown parser, so a target is found only when it stands right after the `(` of a link or a picture, or after the `]:` of a reference, with blanks and one `<` between, and is ended by `)`, `>`, `#`, a blank or the end of the line. An address written with a backslash escape or a character reference is not followed. An address written in that form inside a code block counts for the session process.
- **Relative to the file.** A target is resolved from the folder of the document that writes it (`.` and `..` followed in the name, never on the disk) and must stay inside the project.
- **Limits.** A way of one to eight targets from the declared file, each at most 1,024 characters, and never through the same file twice; pictures as above. Replacing the links drops the documents and pictures that came with them.

## What can go wrong

- **A link in the document is not followed.** The bar says "Not opened from here: …". The target is of another type than `md` or `markdown`, leaves the project, or is not a path (a mail address, `javascript:`). Open the file in its application from a link of its own.
- **The bar says "Not followed: this document writes the address of … in a form AskStage does not read."** The address is written with a backslash escape or in another form the session process does not find: ask the agent to write it plainly. A picture written so keeps its words, and is not asked for.
- **A picture stays as its words.** It is from the web, outside the project, of another type (an SVG, say), over 2 MiB, over 8,192 pixels on a side or 16 million pixels in all, animated, not of the type its name says, a symbolic link or gone, past the first 32 of the document, or past 16 MiB or 64 million pixels in all. Or the document was changed after the view drew it and no longer writes its address.
- **A followed file shows "The document no longer links to this file."** The document changed meanwhile. Press "Back"; "Reload" reads the document again.
- **The ninth file.** The way is too long: go back, or open the file from a link of its own.
- **A picture or a file is slow to come.** The session process counts the requests for linked files of each ask and refuses for a moment those that come faster than a reader would ask. The board asks again after a second, three times at most, and shows no message for it: a picture keeps its words meanwhile, and a file says "Reading…". A file still refused after that shows "The session is busy reading linked files. Reload in a moment.", and "Reload" reads it again. A document with many large pictures at the end of a long way of large documents fills in at about a picture a second.
- **The view is slow or the tab is busy.** As in `issue-82.md`: each followed file and each picture is read and formatted by the same bounds, and a file built for it can keep the tab busy up to the view's size limit.
