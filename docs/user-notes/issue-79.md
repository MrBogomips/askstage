# Issue #79: labels, and the head of a page

These notes say what the head above a page, the plain question and the main area show. The docsite is written from them.

## What a user sees

- **One row above the page.** It holds "Page by the agent", "Sandboxed", the page's file, the question it answers ("Question 4", "Questions 4, 5") and the revision, in small labels, and at its end "Ask for a change", a quiet button with a pencil. It never wraps under the button.
- **Case is kept where it matters.** The labels are upper case; the page's file is written as it is, and so is "AskStage".
- **A short row gives way in order** (the order below is from Issue #79; Issue #208 changed it: the head is always one row and the file is cut last). The revision goes first, then the file (a long path is cut at its start, so the file's name stays), then the long words ("Page by the agent" reads "Agent page", "Questions 4, 5" reads "Q 4, 5", "Ask for a change" reads "Change"), and last the button is its pencil alone, still named "Ask for a change" for a screen reader. Who made the page, "Sandboxed" and the question are always there. Under 700 px wide "Ask for a change" reads "Change".
- **A question with no page.** The head reads "Plain question · drawn by the shell". The option the agent recommends is tagged "Recommended" (no brackets), and the free answer has a visible label, "Or write your own answer".
- **A closed session says so in the head.** Once the session is closed, "Read-only" stands in the head after "Sandboxed" (after "Plain question" for a plain question) and is never one of the words that give way.
- **No title above the page.** The list and the page itself say which question it is.

## What can go wrong

- A very short row cuts the question's label ("Q 4") before it drops "Sandboxed"; widen the window or the main area (the splitters) to see it whole.
