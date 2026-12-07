# Issues #47 and #45: the board in a narrow or short window

These notes say what a user can do with a small window, and what a wide font or a long theme name no longer does to the header. The docsite is written from them.

## What works

- **The controls that send, postpone, decline and close are in the window from 360 by 420 px up**, on this machine and on a board reached over the network. What only informs (the notices, the rows, the status) gives way first.
- **The chat in a narrow window.** Under 700 px wide the three areas no longer fit side by side, so the chat leaves the side and the header shows a "Chat" button.
  - "Chat" shows the chat in place of the page and the list. "Chat" again, or Escape, brings the page back. With the Help menu or a dialog open, Escape closes that first.
  - A dot on the button says the agent wrote something while the chat was out of view. Opening the chat clears it. The thread as it is when the board first opens does not count as new.
  - Opening the chat shows its newest message.
  - A note about a Send or a Close that the session did not take (for example with the connection lost) brings the page back, so that you read it: it is never said under the chat.
  - A board that has ended has no "Chat" button.
  - When the agent closes the session while the chat is showing, its notice and the countdown, with "Keep it on screen" and "Close now", show above the chat.
  - "Ask for a change" opens the chat with the box ready and tied to the question.
  - Widening the window to 700 px puts the chat back at the side, and the page back in view.
  - When the page comes back, an answer a page handed over while the chat covered it is held again for a moment before it can be sent, as after the opening screen: read it, then send it.
- **A window under 480 px wide.** The list shows as the strip, whatever form you keep, in one compact row. The Rail/Strip switch, the theme selector and the Light/Dark switch are not shown; your kept choices are not changed and apply again in a wider window. The controls are 36 px high instead of 44.
- **A window under 520 px high.** The controls are 36 px high instead of 44, the page's title and "Ask for a change" share one line (the title is cut with an ellipsis), the strip is one compact row, and the spacing of the header and the answers is fixed whatever the token files say. Under 700 px wide as well, the theme selector and the Light/Dark switch are not shown; the choices you kept still apply.
- **What gives way in a short window.** The line about the token files and the strip first, then the notices, then the answers' rows, each down to one line that scrolls. The page gives way last.
- **The header wraps by the window alone.** At any width the controls wrap onto another row when they do not fit, and none leaves the window. The title, the progress and the agent's status share what the controls leave and are cut with an ellipsis; "On the network · unencrypted" and "Connection lost" each have a row of their own while they show, and the network notice is never cut. So a wide `font-sans` or a long theme name in a token file wraps the controls instead of pushing Close out of view (Issue #45); on a board reached over the network the header behaves the same way.
- **The answers' controls are a grid of two rows**: Decline with its reason field, then Postpone with "Send these answers". The second column takes what is left, so no label moves a control. Tab goes in that order: Decline, the reason, Postpone, Send.

## What can go wrong

- With a token file that sets the largest spacing and a font far taller than a text font, in a window 700 px wide or more and between 520 and 540 px high, the topmost notice above the page is cut by up to 16 px. The controls stay in view. Make the window a little taller or shorter.
- In a very short window the page keeps little room: about 84 px with its title row, and 46 px for the page itself, at 420 px high, and less (65 px was measured at 360 by 420 px over the network) where the system's fonts make the header taller. Make the window taller to see more of it.
- The page stays loaded while the chat covers it, and can still hand over an answer; that answer is held when the page comes back.
- The notice of refused messages and the note of a refused click keep at least one line at 420 px high, and scroll for the rest; with both showing, the answers' rows show as few as one or two lines (47 px at 360 by 420 px over the network).
