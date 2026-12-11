# Issue #211: a page's answer comes only from an act of yours

What a user gets: an answer on a page reaches the board only when you made it, with a click or a key in the page just before. A page can no longer hand over an answer on a timer, from a default you never touched, or from a script acting on its own. What the board holds is what you confirmed.

## What a user sees

- **A page has a Confirm control.** Moving a slider, typing, reordering or choosing a default changes what the page shows and answers nothing. You answer by pressing the page's **Confirm** (or, on a page that lists options, the option itself). The page then shows "Confirmed" once the board holds the answer. The two examples that answered on every input, the rollout page and the ranking page, now work this way; the review page sends its comments with the decision you press.
- **One act gives one answer.** The board takes one answer for each click or key of yours in the page, whatever the number of questions on it: a page cannot fill several questions from one click. A page that has several questions has a Confirm for each, and you press them one after another.
- **When the board does not take one.** The page shows what the board holds, and a notice above the page says "This page sent n message(s) AskStage did not take: an answer without a fresh act of yours in the page." Press the page's Confirm again.

## Settings

None are added.

## What can go wrong

- **A second Confirm, pressed within about five seconds of your last click in the page, is not taken.** The board cannot tell a new click from the one before while the browser still counts the first as recent. The notice appears, the page shows the answer as not held, and the second press works once about five seconds have passed since your last click or key in the page. A confirm pressed on another page's question works at once.
- **Nothing is taken when the focus is outside the page,** for example after you click on the board's own buttons: click in the page, then Confirm.
- **The board cannot see that the click was on Confirm.** Any click or key of yours in the page, within about five seconds before a page answers, counts, so a page that shows one thing and hands over another still can (the threat model lists it as an open point, T-4 and T-16). Open the value before you send it, as before. In a browser where a page can take the focus by itself, a click anywhere on the board within about five seconds is enough.
- **A page that answers on every key you type** holds only the first key's answer, and the board refuses the rest. Tell the agent to give the page a Confirm.
- **No answer is taken in a browser without `navigator.userActivation`.**
- For whoever writes or debugs a page: the refused answers are named `no-user-act` in the browser's console, one line a burst.

## For the agent that writes the page

`references/pages.md`, "How to draw and answer": an answer goes only from a confirm control's click, one answer a click; the page draws from `state` what the board holds and says "Confirmed" only when `state` holds it; the agent trusts only what reaches it through `collect`. The examples `what-if.html`, `ranking.html` and `document-review.html` show it. The contract is `docs/page-contract.md`, sections 4.6 and 5.2 (version 1.8); the threat model is T-4 and T-16.
