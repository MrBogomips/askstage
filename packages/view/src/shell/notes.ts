// What the shell says of a click that did nothing: in the review's own note (`list-note`), or, for
// what is outside it, in the notice above the page (`send-note`).

/** What a click on a menu-covered Send says: the menu closed, the review did not open. */
export const MENU_OPEN_NOTE =
  "Not opened: a menu was open over the board. It is closed now; review and send again.";

/** What the notice says when the session refused the review's note: the whole Send, nothing sent. */
export const NOTE_REFUSED_NOTE =
  "Not sent: the note holds a character that does not show, or is too long. Nothing was sent; open the review again to change it.";

/** What the review says while a row has not been in view, and what a click on Send says. */
export const UNSHOWN_NOTE =
  "Not sent yet: some answers have not been shown. Scroll them into view, then send.";
