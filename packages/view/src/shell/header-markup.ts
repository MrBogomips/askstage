// The header in the shell document (EXPERIENCE.md, section 1, "Header"; the parts in
// docs/shell-seams.md, section 2). Fixed words and fixed icons only: the session's title, the
// progress, the status and the themes are drawn by the shell's script, as text, never into this
// markup; so are the key chip and the tooltip of "Review and send (n)", which say the user's own keys. The order is the same at every width: what informs, "Review and send (n)", View, Chat (under
// 700 px wide), Help, a rule, Close, then the connection's words and the network notice.

import { HELP_MARKUP } from "./feedback/markup.ts";
import { type IconName, iconMarkup } from "./icons.ts";

const choice = (
  shell: string,
  data: string,
  value: string,
  icon: IconName,
  word: string,
  describedBy?: string,
): string =>
  `<button data-shell="${shell}" data-${data}="${value}" role="menuitemradio" aria-checked="false"${describedBy === undefined ? "" : ` aria-describedby="${describedBy}"`} type="button">${iconMarkup(icon)}<span>${word}</span></button>`;

/** The View menu: the themes (drawn by the script, from the look), the mode, the list, the animation and the next question after a Send. */
export const VIEW_MARKUP = `<span data-shell="view-host" class="as-menu-host as-view-host">
    <button data-shell="view" class="as-btn as-quiet" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="as-view-menu" aria-label="View">${iconMarkup("sliders")}<span class="as-btn-label">View</span></button>
    <div data-shell="view-menu" id="as-view-menu" class="as-menu as-view-menu" role="menu" aria-label="View" hidden>
      <p class="as-menu-label" id="as-view-theme">Theme</p>
      <div data-shell="theme" class="as-swatches" role="group" aria-labelledby="as-view-theme"></div>
      <p class="as-menu-label" id="as-view-mode">Mode</p>
      <div data-shell="mode" class="as-seg" role="group" aria-labelledby="as-view-mode">
        ${choice("mode-item", "mode", "light", "sun", "Light")}
        ${choice("mode-item", "mode", "dark", "moon", "Dark")}
        ${choice("mode-item", "mode", "system", "system", "System")}
      </div>
      <p class="as-menu-label" id="as-view-list">Question list</p>
      <div data-shell="list-form" class="as-seg" role="group" aria-labelledby="as-view-list">
        ${choice("list-form-item", "list", "rail", "rail", "Side")}
        ${choice("list-form-item", "list", "strip", "strip", "Top")}
        ${choice("list-form-item", "list", "auto", "auto", "Auto", "as-view-list-note")}
      </div>
      <p data-shell="list-note" id="as-view-list-note" class="as-menu-text"></p>
      <div class="as-menu-rule" role="separator"></div>
      <button data-shell="animation" class="as-menu-item as-check-item" role="menuitemcheckbox" aria-checked="true" type="button"><span class="as-box" aria-hidden="true">${iconMarkup("check", "s")}</span><span>Animation</span></button>
      <button data-shell="advance" class="as-menu-item as-check-item" role="menuitemcheckbox" aria-checked="false" type="button"><span class="as-box" aria-hidden="true">${iconMarkup("check", "s")}</span><span>Next question after an answer</span></button>
    </div>
  </span>`;

export const HEADER_MARKUP = `<header data-shell="header" class="as-header">
  <div data-shell="header-info" class="as-head-info">
    <span data-shell="wordmark" class="as-wordmark"><i>Ask</i><b>Stage</b></span>
    <h1 data-shell="title" class="as-session-title"></h1>
    <div data-shell="header-facts" class="as-head-facts">
      <span data-shell="progress" class="as-progress" role="status"></span>
      <span data-shell="header-slot"></span>
    </div>
  </div>
  <button data-shell="send-all" class="as-btn" data-variant="primary" type="button" disabled aria-labelledby="as-send-label" aria-describedby="as-send-tip"><span class="as-btn-row">${iconMarkup("send")}<span id="as-send-label" class="as-btn-label">Review and send</span><kbd data-shell="send-chip" class="as-key" aria-hidden="true"></kbd></span><span data-shell="send-tip" id="as-send-tip" class="as-tip" role="tooltip"></span></button>
  ${VIEW_MARKUP}
  <button data-shell="chat-toggle" class="as-btn as-chat-toggle" type="button" aria-pressed="false">Chat</button>
  ${HELP_MARKUP}
  <span data-shell="head-rule" class="as-head-rule" aria-hidden="true"></span>
  <button data-shell="close" class="as-btn as-quiet as-close" type="button" aria-label="Close session">${iconMarkup("x")}<span class="as-close-long">Close session</span><span class="as-close-short">Close</span></button>
  <span data-shell="connection" class="as-net" role="status"></span>
  <span data-shell="network" class="as-net" role="status" hidden></span>
</header>`;
