# Issue #211: a page's answer comes only from an act of yours

What a user gets: an answer on a page reaches the board only when you made it, with a click or a key in the page just before. A page can no longer hand over an answer on a timer, from a default you never touched, or from a script acting on its own. What the board holds is what you confirmed.

## What a user sees

- **A page has a Confirm control.** Moving a slider, typing, reordering or choosing a default changes what the page shows and answers nothing. You answer by pressing the page's **Confirm** (or, on a page that lists options, the option itself). The page then shows "Confirmed" once the board holds the answer; it reaches the agent only when you send it, with **Send** in the review that "Review and send (n)" opens (or the silent Send of Issue #206). The two examples that answered on every input, the rollout page and the ranking page, now work this way; the review page sends its comments with the decision you press. The rollout page has one **Confirm these settings** that gives its three answers at once.
- **One act gives at most one answer to each question.** The board takes one answer to a question for each click or key of yours in the page. A page that has several questions can answer all of them from one click, which is why a page should have one Confirm for all its answers; what it cannot do is answer the same question twice from one click.
- **When the board does not take one.** The page shows what the board holds, and a notice above the page says what it refused, in words:
  - "This page sent n message(s) AskStage did not take: an answer without a fresh act of yours in the page." No click or key of yours stood behind it, or the focus was outside the page. Click in the page and press its Confirm.
  - "...a second answer to the same question too soon after your last act (wait a few seconds, then confirm again)." You confirmed a question twice in a short while. Wait a few seconds and press Confirm again.

## Settings

None are added.

## What can go wrong

- **A second Confirm of the same question, pressed within about five seconds of your last click or key on the board, is not taken.** The board cannot tell a new click from the one before while the browser still counts the first as recent, and a click on the board's own buttons renews that time too. The notice appears, the page shows the answer as not held, and the second press works once about five seconds have passed since your last click or key anywhere on the board.
- **A different question's Confirm is not held up:** pressing the Confirm of one question and, a moment later, that of another gives both answers.
- **Nothing is taken when the focus is outside the page,** for example after you click on the board's own buttons: click in the page, then Confirm.
- **The board cannot see that the click was on Confirm.** Any click or key of yours in the page, within about five seconds before a page answers, counts, so a page that shows one thing and hands over another still can (the threat model lists it as an open point, T-4 and T-16). Open the value in the review ("Review and send") before you send it, as before; the silent Send of Cmd+Shift+Enter (Issue #206) sends without that look. In Firefox and WebKit a page you clicked once can take the focus back by itself after a click elsewhere on the board, and in Firefox one you never clicked can, so there a click or key anywhere on the board within about five seconds is enough for a page to hand over an answer (threat model, R-16). The board now moves the focus off the page before it opens any dialog, so that closing a dialog does not hand the page the focus back.
- **A page that answers on every key you type** holds only the first key's answer, and the board refuses the rest. Tell the agent to give the page a Confirm.
- **No answer is taken in a browser without `navigator.userActivation`.**
- For whoever writes or debugs a page: the refused answers are named `no-user-act` or `repeated-answer` in the browser's console, one line a burst.

## For the agent that writes the page

`references/pages.md`, "How to draw and answer": an answer goes only from a confirm control's click, at most one to each question for each click, so one Confirm that hands over all the page's answers; the page draws from `state` what the board holds and says "Confirmed" only when `state` holds it, and says to wait a few seconds when a second Confirm of a question was refused; the agent trusts only what reaches it through `collect`. The examples `what-if.html`, `ranking.html` and `document-review.html` show it. The contract is `docs/page-contract.md`, sections 4.6 and 5.2 (version 1.8); the threat model is T-4 and T-16.
