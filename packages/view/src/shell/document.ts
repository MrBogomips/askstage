// The shell document's body: the frame of the layout (EXPERIENCE.md, section 1). Every part is named
// by a `data-shell` attribute, which the shell's script finds it by, and carries the look's class
// (DESIGN.md, section 6), which the look styles it by. Both are the seams later streams build on
// (docs/shell-seams.md). Nothing in it comes from the agent.

import { FEEDBACK_MARKUP, fillVersion } from "./feedback/markup.ts";
import { HEADER_MARKUP } from "./header-markup.ts";
import { iconMarkup } from "./icons.ts";

export const SHELL_TITLE = "AskStage";

export const SHELL_BODY = `<div data-shell="root">
${HEADER_MARKUP}
<details data-shell="look-note" class="as-look-note" hidden>
  <summary data-shell="look-note-summary"></summary>
  <ul data-shell="look-note-list"></ul>
</details>
<nav data-shell="strip" class="as-strip" aria-label="Questions" hidden></nav>
<div data-shell="work" class="as-work">
  <nav data-shell="list" class="as-rail" aria-label="Questions"></nav>
  <div data-shell="list-splitter" class="as-splitter" data-for="rail" role="separator" aria-orientation="vertical" aria-label="Width of the question list" tabindex="0"></div>
  <main data-shell="main" class="as-main">
    <div data-shell="notice-box" class="as-notice as-notice-box" hidden>
      <p data-shell="notice" class="as-notice-text" role="status" hidden></p>
      <div data-shell="closing-bar" class="as-closing-bar" hidden>
        <span data-shell="closing-countdown" class="as-countdown" role="timer"></span>
        <button data-shell="closing-keep" class="as-btn" type="button">Keep it on screen</button>
        <button data-shell="closing-now" class="as-btn" type="button">Close now</button>
      </div>
    </div>
    <p data-shell="refused" class="as-warn" role="status" data-count="0" data-reasons="" data-foreign="0" hidden></p>
    <section data-shell="page" class="as-frame" aria-label="Question">
      <div data-shell="page-bar" class="as-page-bar">
        <p data-shell="page-head" class="as-frame-head"></p>
        <button data-shell="links-open" class="as-btn as-quiet as-links-open" type="button" aria-haspopup="dialog" aria-label="Links" hidden>${iconMarkup("link")}<span class="as-links-word">Links</span><span class="as-links-count"></span></button>
        <button data-shell="ask-change" class="as-btn as-quiet" type="button" aria-label="Ask for a change">${iconMarkup("change")}<span class="as-ask-long">Ask for a change</span><span class="as-ask-short">Change</span></button>
      </div>
      <div data-shell="page-trouble" class="as-warn" role="alert" hidden></div>
      <div data-shell="page-body" class="as-frame-body"></div>
    </section>
    <section data-shell="answers" class="as-answers as-drawer" aria-label="Answers on this page">
      <button data-shell="drawer-tab" class="as-drawer-tab" type="button" aria-expanded="false" aria-controls="as-drawer-panel" data-dot="none"><span class="as-drawer-dot" aria-hidden="true"></span><span class="as-visually-hidden">Answers: </span><span data-shell="drawer-tab-text">No answers ready</span>${iconMarkup("chevron", "s")}</button>
      <div data-shell="drawer-panel" id="as-drawer-panel" class="as-drawer-panel" role="region" aria-label="Answers on this page" tabindex="-1">
        <div data-shell="drawer-head" class="as-drawer-head" inert>
          <h2 data-shell="drawer-title" class="as-label">Answers on this page</h2>
          <button data-shell="drawer-pin" class="as-btn" type="button" aria-pressed="false">Pin</button>
          <button data-shell="drawer-close" class="as-btn as-quiet" type="button" aria-label="Close the answers">${iconMarkup("x")}</button>
        </div>
        <ul data-shell="rows" class="as-answer-list as-drawer-cards" inert></ul>
        <p data-shell="send-note" class="as-warn as-drawer-note" role="status" hidden></p>
        <div data-shell="actions" class="as-actions as-drawer-cmds" inert>
          <div class="as-drawer-cmd-group">
            <button data-shell="decline" class="as-btn" type="button">Decline…</button>
            <button data-shell="postpone" class="as-btn" type="button">Postpone</button>
          </div>
          <button data-shell="send" class="as-btn" data-variant="primary" type="button">Send these answers</button>
        </div>
      </div>
    </section>
  </main>
  <div data-shell="chat-splitter" class="as-splitter" data-for="chat" role="separator" aria-orientation="vertical" aria-label="Width of the chat" tabindex="0"></div>
  <aside data-shell="chat" class="as-chat" aria-label="Chat with the agent"></aside>
</div>
<div data-shell="ended" class="as-notice as-ended-note" role="alert" hidden></div>
${FEEDBACK_MARKUP}
<p data-shell="moved" class="as-visually-hidden" role="status" aria-live="polite"></p>
</div>`;

/**
 * The whole document, given the inline styles and script the policy admits by hash, and the
 * version the Help menu names.
 */
export const shellDocument = (styles: readonly string[], script: string, version: string): string =>
  [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${SHELL_TITLE}</title>`,
    ...styles.map((style) => `<style>${style}</style>`),
    "</head>",
    '<body class="as-shell" data-starting>',
    fillVersion(SHELL_BODY, version),
    `<script>${script}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
