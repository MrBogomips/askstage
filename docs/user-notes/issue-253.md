# Issue #253: the reference follows a page's citations

These notes say how the reference beside the question behaves when an agent's page cites its sources. The docsite is written from them.

## What works

- **Each click in a page that cites shows that citation at once.** A page can make its elements cite their sources: a box of a diagram, a message of a sequence, a row of a table. Clicking one shows its file in the reference pane beside the question, at the lines or the heading it names, marked "Asked by the page". Clicking another replaces it straight away; clicking the same one again changes nothing, and a page may show another place of the same element (the caller, then the handler) on the next click. There is no wait between two citations.
- **The focus stays in the page.** In the pane, the page keeps the keyboard focus, so you go on clicking and typing in the page. A screen reader hears what the pane now shows, for example "Asked by the page: Retry loop, lines 12 to 25" (a heading is said as "a section").
- **What you close stays closed.** Close a reference the page asked for and the page cannot bring it back at once: its citations are heard again after about five seconds with no click or key on the board. Close in the pane brings the focus to the head's "Links", never into the page.
- **Under 700 px wide** the reference opens as a dialog, which takes the focus as before; no citation is heard while it is open. A web address or a document is never opened by a page: the Links dialog opens at the link, as before, and you open it there.
- **For page authors** (the agent's skill): declare one link for each file on the question, give each element of a diagram a click handler that cites the narrowest place (lines or a heading), and alternate between two places on repeated clicks when an element has both. The limits are unchanged: only links declared on the page's questions, only right after your click or key in the page, nothing told back to the page.

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| A click in the page shows nothing new | The pane already shows that place, a dialog of the board is open, the layout moved a moment ago, or the name is not a link declared on the page's questions | Click again once the dialog is closed or the layout has settled; as a page's author, read the reason in the browser's console (`cite-same`, `cite-dialog`, `cite-held`, `cite-link`) |
| The reference changes while you are not clicking | A page can change it for about five seconds after your last click or key on the board | Close it: once you close a reference the page asked for, it stays closed, and the page's citations are heard again only after about five seconds with no click or key. Every reference a page shows is marked "Asked by the page" |
| A click in the page shows nothing just after you closed its reference | The board waits about five seconds after you close a page's reference before it hears the page's citations again | Wait a few seconds and click again |
| The pane's buttons, Close apart, do nothing for a moment after the reference changed | A reference that replaces another holds the pane's controls but Close for a second, so a click aimed at the old one does not land on the new | Wait a second and click again |
