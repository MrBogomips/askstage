# Issue #206: sending from the keyboard

These notes say what a user can do with the keys that send answers. The docsite is written from them.

## What works

- **Cmd+Enter (Ctrl+Enter on Windows and Linux) opens the review**, with the focus anywhere in the shell, as "Review and send (n)" does. With nothing ready it does nothing. With a menu open it closes the menu and says "Not opened: a menu was open over the board. It is closed now; review and send again."
- **In the review, the same keys press Send**, but only as a click would: nothing in the first second after the review opens, and "Not sent yet: some answers have not been shown. Scroll them into view, then send." while a row has not been in view.
- **Cmd+Shift+Enter (Ctrl+Shift+Enter) sends the ready answers at once, without the review.** It is always on and has no setting. It sends values you did not open: for an answer a page wrote, you see only its summary in the list (accepted risk, threat model T-4 and R-15). After it the notice above the page reads "Sent n answers without the review: <titles>.", naming up to three.
- **What the silent send leaves out.** An answer a page changed in the last second is not sent and is named: "Left out, because a page changed it a moment ago: <title>. Review and send it." With every ready answer left out: "Not sent: a page changed <titles> a moment ago. Press the keys again in a second, or review and send." The one-second rule is the review's own, taken here by default.
- **Both shortcuts are listed** in the Help menu, under Keyboard.
- The chat's composer keeps Enter to send a message and Shift+Enter for a new line; Cmd or Ctrl with Enter there is the shortcut, not a message.

## Limits

- A key pressed while the focus is **inside an agent's page** never reaches the shell (the page is isolated). Click outside the page first. A plain question's fields are the shell's own, so the keys work there.
- A key held down does nothing. A second press while a Send is on its way does nothing.
- Under a dialog other than the review (which takes Cmd+Enter itself and ignores the silent keys), the activation or closing screen, or a hidden tab, nothing is sent. With a menu open the silent send closes the menu and says "Not sent: a menu was open over the board. It is closed now; press the keys again."
- The session refuses the whole silent Send if it holds a newer draft of any answer than the one the board showed: "Not sent: an answer changed as it was sent. Nothing was sent; open the review again to read it."

## What can go wrong

| What you see | Why | What to do |
|---|---|---|
| The keys do nothing | The focus is in a page, a dialog is open, or nothing is ready | Click outside the page, close the dialog, answer a question |
| "Not sent: a page changed … a moment ago" | Every ready answer changed in the last second | Press again in a second, or open the review |
| "Not sent: an answer changed as it was sent" | A page changed an answer between the board's last drawing and the request | Open the review and read it |
