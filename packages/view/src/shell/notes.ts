// What the shell says, in the answers drawer's note (`send-note`), of a click that did nothing.

/** What "Send" says inside the hold that follows a page's change. */
export const HELD_NOTE =
  "Not sent: an answer changed a moment ago. Read the answers above, then send again.";

/** What "Send" says when it found a menu open over the answers: the menu closed, nothing was sent. */
export const MENU_OPEN_NOTE =
  "Not sent: a menu was open over the answers. Read the answers above, then send again.";

/**
 * What the pinned drawer says while a card has not been in view, and what a click on Send says.
 * It is not a refusal ("Not sent"): it stands while Send is off, with no click.
 */
export const UNSHOWN_NOTE =
  "Send is off: some answers have not been shown. Scroll them into view, then send.";
