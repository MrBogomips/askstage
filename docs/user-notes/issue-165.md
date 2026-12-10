# Issue #165: a citation in an agent's page opens a declared link beside the question

What a user gets: when the agent's page has a citation (a button such as "Retry loop, lines 12 to 25"), one click on it shows the link the agent declared for that question, beside the question, marked "Asked by the page". This closes the stream of #160: a citation is one click from its sentence in a plain question's text and in a page alike.

## What a user sees

- **A click on a citation in a page.** The page's button names one of the links the agent declared for the question the page answers. For a Markdown file or a source file the reference opens in the pane beside the question (from 700 px wide; under 700 px, in the dialog), at the heading or the lines the page named, or whole, with the choice "Cited section | Whole file" (or "Cited lines") as for any citation. Its head carries the mark **"Asked by the page"** after the file's path, as the answers drawer marks an answer "Produced by the page". The mark stays until another reference replaces this one or it closes; a reference you open yourself, from a citation in a plain question's text or from the Links list, carries none.
- **A web address or a document.** It is not opened and not read: the Links dialog opens at that link, with the mark "Asked by the page" above the first row, and you open the link there, with the row's own control (its first second is held, as every row's is). No new tab, and no application, starts from a page's click.
- **The focus.** The reference takes the focus as it opens. Close brings it to the head's "Links", not back into the page.
- **Nothing happens, and nothing is said, when** you have not just clicked or typed in the page (a page cannot open a reference by itself on load or on a timer), the page does not hold the focus (you clicked elsewhere in the board), a dialog is open, the board's layout has just moved (the first second after the pane opens or a side collapses), a citation was shown in the last second or the same click or key already gave one (a second citation you click within about five seconds of the first waits for it), the reference beside the question already shows that link at that place, or the name matches no link of the page's questions or two of them. There is no notice for these and no word to the page. The browser's console, for whoever debugs a page, has one line a burst with a reason (`cite-link`, `cite-act`, `cite-dialog`, `cite-held`, `cite-latch`, `cite-rate`, `cite-same`, `cite-kind`, `cite`).
- **What stays true.** The page can name only links the agent declared for its own questions, never a file or an address of its own, and never the ask's own links or another page's. It is told nothing of a link's number, path or address and not whether the shell showed the link; nothing a page does with a citation reaches the agent. If you close the pane or the dialog, the page can show it again only after you act in the page again.

## Settings

None are added.

## What can go wrong

- **The click shows nothing.** Most often the click came within a second of the pane opening, a side collapsing or the previous citation, or the click is a second one within about five seconds of the last citation; wait a moment and click again. Or a dialog of the board is open; close it. Or the page names a link the agent did not declare for that question (a page bug: the agent should rewrite the page).
- **A citation of a heading or lines does nothing.** A heading is for a Markdown file and lines for a Markdown or source file; a heading of a source file, or either of a web address or a document, is dropped.
- **A page can open one reference after any click or key you made in it,** within about five seconds, without a click on a citation: the shell cannot see which part of the page you clicked. One click or key gives at most one. It shows only what the agent declared, beside, marked, and you close it with Close. In a browser where a page can take the focus by itself (the threat model lists it, T-16), a click anywhere on the board within about five seconds is enough. Both are written in the threat model as open points (T-16).
- **Nothing opens in a browser without `navigator.userActivation`.** The shell honours no citation there.

## For the agent that writes the page

`references/pages.md`, "Citing a link", and `examples/brief.html`: declare the link on the question, cite it with `cite("Retry loop", { lines: "12-25" })` from a button's click handler, never from `<a href>`, and name it on the button in words. The message and its checks are in `docs/page-contract.md`, section 5.7.
