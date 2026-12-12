# Issues #103, #105, #106, #107 and #125: the notice of refused messages

What a user sees when a page sends something AskStage does not take. The docsite page on pages is written from these notes and from `issue-93.md`. The binding texts are `docs/EXPERIENCE.md` (answering flow, step 3), `docs/page-contract.md` (the refusals) and `docs/threat-model.md` (T-4, T-5).

## What a user sees

- **The notice goes when you leave the page.** Select a question of another page, or a plain question, and the notice above the answers is gone at once, with the frame of the page you left, whether or not the next page loads. If the next page is slow or cannot be loaded, the board says so ("The page could not be loaded …", with "Load the page again"), and the old page's notice does not stay under the new question. Another question of the same page keeps its frame, and its notice. A refusal of the page you left that comes back late is written to the browser's console and not shown.
- **The notice goes when the page is loaded again**, after the agent rewrites the page to a new revision, and after "Load the page again".
- **The notice blames the page only for what the page sent.** "This page sent n message(s) AskStage did not take: …" names only the reasons the page contract lists. Two cases are not the page's:
  - The connection dropped while an answer was on its way: only the line "Connection lost: trying again…" says so; the notice does not.
  - AskStage could not keep an answer for another cause (a reply it does not know, or a reason the session gives that the page contract does not list): the notice says "AskStage could not keep an answer of this page. What AskStage holds is in the question list and in Review and send." When the page also sent refused messages, that sentence follows the page's own, and the closing line is said once.
- **A closed board shows no notice.** After the agent or you close the session, a message the page still posts is not shown to you, so "Keep it on screen" and "Close now" stay where a click finds them, also in a short window. It is still counted and written to the console.

## For a page's author

- The console gets one line "AskStage refused n message(s) in all: reason xk, …" for a burst of refusals. While bursts follow one another (a page or an extension that posts without pause), at most one line a second is written, and it carries the count of every refusal since the last line; the last line comes a second after the last burst at most. The line holds reasons only, never a message's data. For a loss that is not the page's it holds the session's reason (cut to 40 plain characters), or `offline` or `unexpected`.

## What can go wrong

- **The notice says "AskStage could not keep an answer of this page" and the page did nothing wrong.** The session and the board disagreed about the answer, for example after the agent changed the ask. The answers shown in the bar are what AskStage holds; the page is sent that state again. Answer again if the one you gave is not there.
- **A page's refusals on a closed board are not visible on the board.** Open the browser's console to read them.
