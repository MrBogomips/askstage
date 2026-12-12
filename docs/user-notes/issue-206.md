# Issue #206: sending from the keyboard

These notes say what a user can do with the keys that send answers. The docsite is written from them.

## What works

- **Cmd+Enter (Ctrl+Enter on Windows and Linux) opens the review**, with the focus anywhere in the shell, as "Review and send (n)" does. With nothing ready it does nothing. With a menu open it closes the menu and says "Not opened: a menu was open over the board. It is closed now; review and send again."
- **In the review, the same keys press Send**, but only as a click would: nothing in the first second after the review opens, and "Not sent yet: some answers have not been shown. Scroll them into view, then send." while a row has not been in view.
- **Cmd+Shift+Enter (Ctrl+Shift+Enter) sends the ready answers at once, without the review.** It is always on and has no setting. It sends values you did not open: before it, the list says only "Ready to send" or "Ready · changed" for an answer, with no summary or value, so for an answer a page wrote you see nothing of what it holds (accepted risk, threat model T-4 and R-15). After it the notice above the page reads "Sent n answers without the review: <titles>.", naming up to three.
- **What the silent send leaves out.** An answer a page changed in the last second is not sent and is named: "Left out, because a page changed it a moment ago: <title>. Review and send it." With every ready answer left out: "Not sent: a page changed <titles> a moment ago. Press the keys again in a second, or review and send." The one-second rule is the review's own, taken here by default.
- **Both shortcuts are listed** in the Help menu, under Keyboard.
- The chat's composer keeps Enter to send a message and Shift+Enter for a new line; Cmd or Ctrl with Enter there is the shortcut, not a message.

## Limits

- A key pressed while the focus is **inside an agent's page** does not reach the shell (the page is isolated). A page can pull the focus out of its frame into the board; so Cmd+Shift+Enter sends only after **your own act in the board** since the page last had the focus: a click anywhere in the board, or the focus coming to one of its controls (a plain question's fields are the board's own). Before that it does what Cmd+Enter does and opens the review.
- While you are typing in a plain question's box, or the answer you typed is still on its way to the session, nothing is sent: "Not sent: an answer is still being typed or saved. Press the keys again in a moment; leaving the box saves it."
- In a window narrower than 700 px with the chat shown in place of the list, nothing is sent: "Not sent: the list was out of view behind the chat. The board is back in view; press the keys again in a second."
- A key held down does nothing. A second press while a Send is on its way does nothing.
- Under a dialog other than the review (which takes Cmd+Enter itself and ignores the silent keys), the activation or closing screen, or a hidden tab, nothing is sent. With a menu open the silent send closes the menu and says "Not sent: a menu was open over the board. It is closed now; press the keys again."
- The session refuses the whole silent Send if it holds a newer draft of any answer than the one the board showed: "Not sent: an answer changed as it was sent. Nothing was sent; open the review again to read it."

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| The keys do nothing | The focus is in a page, a dialog is open, or nothing is ready | Click in the board outside the page, close the dialog, answer a question |
| "Not sent: a page changed … a moment ago" | Every ready answer changed in the last second | Press again in a second, or open the review |
| "Not sent: the board came back into view a moment ago…" | A menu or dialog closed, or the chat went away, and the answers a page may have changed meanwhile are held for a second | Press again in a second, or open the review |
| "Not sent: an answer is still being typed or saved" | A plain answer is not yet with the session | Press again in a moment, or leave the box |
| "Not sent: the list was out of view behind the chat" | The chat stands in place of the list in a narrow window | Press again once the board is back |
| Cmd+Shift+Enter opens the review instead of sending | You have not acted in the board since a page last had the focus | Click in the board, then press the keys again |
| "Not sent: an answer changed as it was sent" | A page changed an answer between the board's last drawing and the request | Open the review and read it |
