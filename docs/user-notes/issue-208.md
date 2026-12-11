# Issues #204, #205 and #208: one Send, no drawer

These notes say how answers are sent now that the answers drawer is gone. One Send replaces the drawer's and the header's; Postpone and Decline… move to the page's head. The docsite is written from them.

## What a user sees

- **The page keeps all its height.** Nothing slides over or under it: no tab on its bottom edge, no drawer that pushes it up. What is ready shows where it already did: the question list ("Ready to send", "Ready · changed"), the progress meter and its figures, and the count on the header's button.
- **The header's button reads "Review and send (n)"** and is the one way to send. With nothing ready it reads "Review and send", outlined and off. Click it, or press Enter or Space on it, and the review opens, whatever page you are on and wherever the ready answers are.
- **The review is a dialog over the board.** It lists every ready answer of the session, one row each: where it came from ("Produced by the page", "Typed in the shell"), the question's title, the summary the page gave, and "Value the agent will receive", which opens the exact value. A row marked "changed · read again" has a different value from the one you read; read it again. An answer a page changed in the last second is left out and named under the rows, and you send it from the next review. The rows scroll in their own box; the title and the buttons stay in place.
- **Send is the review's.** **Send n answers** does nothing for the first second after the review opens (it is dimmed), and then stays off, with a note, until every row has been in view: whole, or, for a tall row, a part at a time as you scroll through it. Cancel or Escape closes the review and sends nothing. After a Send the focus goes back to the header's button. The question before closing ("Send and close") follows the same rules.
- **What you read is what is sent.** The review is drawn once and does not change while it is open. If a page changes an answer after you opened it, the session refuses the old one: a note above the page says "Not sent: an answer changed while the review was open", and nothing is sent. Open the review again.
- **Postpone and Decline… are two icons in the page's head,** before Links: a clock and a circle with a cross. Point at one, or reach it with the keyboard, and its name shows ("Postpone this page's open questions", "Decline this page's open questions…"; "this question" for a plain question). They act on every question of the page that is still open, as before. Postpone acts at once; **Decline…** opens its dialog first (how many questions, that the agent is told and that it cannot be taken back, an optional reason), and **Decline n** acts after a second. They are off when nothing on the page is open to an answer, and not shown once the session is closed.
- **They wait a second at times.** From each page you show, after a menu or dialog closes, and whenever a notice above the page appears or goes (that moves the head), the two icons are dimmed for a second and do nothing.
- **A note above the page** says why a request did nothing: a refusal of the session ("Not done: postponing was refused, the question was reworded as you clicked. Read the new wording, then try again."), a connection that dropped, or the header's button finding a menu open ("Not opened: a menu was open over the board. It is closed now; review and send again.").

## Settings

None. The second from the review's opening, the second of the icons' hold and the review's width are fixed.

## What can go wrong

- **Send is dimmed.** Within a second of the review opening, or while a row has not been in view. The note in the review says "Not sent yet: some answers have not been shown. Scroll them into view, then send." Scroll until each row has been in view. A row that grows when you open its value has to be in view again.
- **A row is missing from the review.** A page changed that answer in the last second, and the review names it under the rows. Close the review, wait a moment and open it again.
- **"Review and send" does nothing.** A menu was open over the board: it closed, and a note above the page says so. Click again.
- **Postpone or Decline… do nothing for a moment.** They are held for a second after a page is shown, after something closes over the board, and when a notice above the page moves them. Click again after the second.
- **The icons are not where they were.** A notice above the page (a page's refused messages, a refusal of the session, the token files' line) makes the page frame shorter, and its head moves down with it. The hold above is for that.
- **The icons are on a second row.** Where the main area is narrow (a window under about 850 px wide with the list and the chat both open, or a phone-width window with links), the head has no room for its words and the icons together: Postpone, Decline… and Links go to a row of their own under it, at the right, and nothing is cut. Collapse the chat or the list, or widen the window, and they return to the head's row.
- **A refusal.** "Not sent: an answer changed while the review was open" means the page changed the answer after the review was drawn. Open the review again and read it. Other refusals say what the session said.
