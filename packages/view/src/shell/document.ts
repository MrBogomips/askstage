// The shell document's body: the frame of the layout (EXPERIENCE.md, section 1). Every part is named
// by a `data-shell` attribute, which the shell's script finds it by, and carries the look's class
// (DESIGN.md, section 6), which the look styles it by. Both are the seams later streams build on
// (docs/shell-seams.md). Nothing in it comes from the agent.

import { FEEDBACK_MARKUP, fillVersion } from "./feedback/markup.ts";
import { HEADER_MARKUP } from "./header-markup.ts";
import { iconMarkup } from "./icons.ts";
import { STATUSBAR_MARKUP } from "./statusbar-markup.ts";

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
    <p data-shell="send-note" class="as-warn" role="status" hidden></p>
    <section data-shell="page" class="as-frame" aria-label="Question">
      <div data-shell="page-bar" class="as-page-bar">
        <p data-shell="page-head" class="as-frame-head"></p>
        <div data-shell="zoom" class="as-zoom" role="group" aria-label="Zoom the page" hidden>
          <button data-shell="zoom-out" class="as-btn as-quiet as-zoom-btn" type="button" data-tip="Zoom out" aria-label="Zoom out">${iconMarkup("zoom-out")}</button>
          <button data-shell="zoom-percent" class="as-btn as-quiet as-zoom-percent" type="button" data-tip="Back to 100%" aria-label="Back to 100%">100%</button>
          <button data-shell="zoom-in" class="as-btn as-quiet as-zoom-btn" type="button" data-tip="Zoom in" aria-label="Zoom in">${iconMarkup("zoom-in")}</button>
          <button data-shell="zoom-width" class="as-btn as-quiet as-zoom-fit as-zoom-width" type="button" data-tip="Fit the width" aria-label="Fit the width">${iconMarkup("fit-width")}<span class="as-zoom-word">Width</span></button>
          <button data-shell="zoom-whole" class="as-btn as-quiet as-zoom-fit as-zoom-whole" type="button" data-tip="Fit the whole page" aria-label="Fit the whole page">${iconMarkup("fit-page")}<span class="as-zoom-word">Whole page</span></button>
        </div>
        <div data-shell="page-tools" class="as-page-tools">
        <button data-shell="postpone" class="as-btn as-quiet as-page-cmd" type="button" data-tip="Postpone this page's open questions" aria-label="Postpone this page's open questions">${iconMarkup("clock")}</button>
        <button data-shell="decline" class="as-btn as-quiet as-page-cmd" type="button" data-tip="Decline this page's open questions…" aria-label="Decline this page's open questions…">${iconMarkup("declined")}</button>
        <button data-shell="links-open" class="as-btn as-quiet as-links-open" type="button" aria-haspopup="dialog" aria-label="Links" hidden>${iconMarkup("link")}<span class="as-links-word">Links</span><span class="as-links-count"></span></button>
        </div>
      </div>
      <p data-shell="opened" class="as-opened" role="status" hidden></p>
      <div data-shell="page-trouble" class="as-warn" role="alert" hidden></div>
      <div data-shell="page-body" class="as-frame-body"></div>
    </section>
  </main>
  <aside data-shell="ref" class="as-ref" aria-labelledby="as-doc-title" hidden></aside>
  <div data-shell="chat-splitter" class="as-splitter" data-for="chat" role="separator" aria-orientation="vertical" aria-label="Width of the chat" tabindex="0"></div>
  <aside data-shell="chat" class="as-chat" aria-label="Chat with the agent"></aside>
</div>
<div data-shell="ended" class="as-notice as-ended-note" role="alert" hidden></div>
${STATUSBAR_MARKUP}
${FEEDBACK_MARKUP}
<p data-shell="moved" class="as-visually-hidden" role="status" aria-live="polite"></p>
<p data-shell="ref-live" class="as-visually-hidden" role="status" aria-live="polite"></p>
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
