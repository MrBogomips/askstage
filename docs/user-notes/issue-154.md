# Issue #154: the answers drawer

These notes say how the answers are shown and sent now that a drawer replaces the bar under the page. The docsite is written from them.

## What a user sees

- **The page is recessed.** The shell's frame (the header, the question list, the page's head, the chat and the drawer) is one colour, and the page sits in it as a recessed panel with an inner shadow. Recessed means it comes from the agent; the flat frame is AskStage. It is a cue for the eye, not a guarantee: a page draws what it likes inside its frame.
- **At rest there is only a tab,** on the bottom edge of the page, near its right corner. Its dot and words say what is ready: "No answers ready", "3 ready", "3 ready · 1 changed", or "Nothing left to answer" when every question of the page is settled. A ring is none ready, a disc is ready, a disc with a ring is changed since you read it.
- **A new answer makes the tab pulse twice.** Not when you have set animation off or your system asks for reduced motion.
- **Point at the tab to read the answers.** After a short moment a preview opens with one card for each ready answer: who produced it (the page, or you in the shell), the question and the page's summary; the value view is for the pinned drawer. The preview has no command and cannot send anything. It closes when you move away, and it opens only for the tab and its own panel, not for a note under the page.
- **Click the tab, or press Enter or Space on it, to open it (Issue #158 changes what the next clicks do).** A click anywhere in a preview does the same (a pointer resting on the tab finds the preview under it once it opens), and does nothing else; the second of rest applies. Holding Enter down never acts again after its first press. The drawer then pushes the page up, and shows the cards and the commands **Decline…**, **Postpone** and **Send these answers**. Escape or the close button closes it and puts the focus back on the tab.
- **Nothing acts in the first second after you pin it.** A double click on the tab, or a click that lands as the drawer opens, does nothing; the three commands are dimmed for that second. A click on Send in that second is silent.
- **Send stays off until you have seen every answer.** Each card has to have been in view while the drawer was pinned: a card taller than the cards' box counts when you have scrolled through all of it. A note says so. If the page changes an answer after you read its value, the card says "changed · read again". Send is held for one second, and the new card has to be in view again in the pinned drawer; a marked card can be sent without opening its value. The list says "Ready · changed" on that question.
- **Send sends what the cards show,** then the drawer closes and the focus goes back to the tab. Postpone postpones the open questions of the page and closes the drawer.
- **Decline… asks first.** A dialog says how many questions it covers, lists them, says that the agent is told and that it cannot be taken back (and how many have an answer ready, which is discarded), and takes an optional reason. **Decline n** acts after a second. Cancel, or Escape, declines nothing and puts the focus back on Decline….
- **The header's "Send n answers"** opens the drawer pinned when every ready answer belongs to the page on screen; you then read the cards and press Send there. When answers are ready on other pages too, it shows the list of answers first, as before. In a narrow window, where the chat has the place of the page, it first brings the page back.
- **Showing another question closes the drawer.** A closed session or an ended board has no tab and no drawer; the list still says what was sent.

## Settings

None of its own. The hold of one second, the 46% share of the main area the drawer may take (more only to keep its head, one line and its commands) and the preview's delay (a short moment to open, a little longer to close) are fixed. Animation off, or reduced motion, stops the pulse and the drawer's opening movement.

## What can go wrong

- **Send is dimmed.** Within a second of pinning, within a second of a page changing an answer, or while a card has not been in view. The note above the drawer says which. Scroll the cards until each has been in view, or wait the second out; a changed answer's new card has to be in view again.
- **Nothing opens when you point at the tab.** A touch screen has no pointing: click the tab. The preview also does not open while a menu or dialog of the shell is open over the board.
- **The page is nearly gone while the drawer is pinned.** In a very small window the pinned drawer keeps its commands, its head and one card line first, and the page's frame gives way to it, down to nothing. Unpin or close the drawer and the page is back.
- **The drawer closed by itself.** You showed another question; its page may have other answers. Pin it again from its tab.
- **A refusal.** "Not sent: an answer changed as you clicked" means the page changed the answer between your click and the session; read the card again. Other refusals say what the session said.
- **The tab is hard to hit in a very small window.** Its drawn size is 30 px high; its click area is 44 px (36 in a window under 480 px wide or under 520 px high) and reaches down past the page's edge, never into the page.
