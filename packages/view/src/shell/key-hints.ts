// The keys of the header's "Review and send (n)" in words (EXPERIENCE.md, section 1, "Header"; Issue
// #228): the chip on the button, its tooltip (two lines, each with its keys; it takes no input, as
// the tooltips of Postpone and Decline… do) and `aria-keyshortcuts`. The markup is fixed; this
// writes the chords for the user's system into it, as text. The chip's room is the look's: it gives
// way by the window's width alone (`header.css`), so no text moves a control.

import { el, part } from "./dom.ts";
import { chordAria, chordWords, REVIEW_KEY, SILENT_KEY } from "./key-words.ts";
import { keyChip } from "./shortcuts.ts";

/** The two lines of the tooltip, each its words and its chord. */
export const SEND_TIP = [
  ["Open the review", REVIEW_KEY],
  ["Send without the review", SILENT_KEY],
] as const;

/** Writes the chip, the tooltip and `aria-keyshortcuts` of the header's button for `mac`. */
export const drawKeyHints = (mac: boolean): void => {
  const button = part("send-all");
  part("send-chip").textContent = chordWords(mac, REVIEW_KEY);
  button.toggleAttribute("data-mac", mac);
  button.setAttribute("aria-keyshortcuts", chordAria(mac, REVIEW_KEY));
  part("send-tip").replaceChildren(
    ...SEND_TIP.map(([words, chord]) =>
      el("span", { class: "as-tip-line" }, words, " ", keyChip(chordWords(mac, chord))),
    ),
  );
};
