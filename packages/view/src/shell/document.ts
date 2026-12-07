// The shell document's body: the frame of the layout (EXPERIENCE.md, section 1). Every part is named
// by a `data-shell` attribute, which the shell's script finds it by, and carries the look's class
// (DESIGN.md, section 6), which the look styles it by. Both are the seams later streams build on
// (docs/shell-seams.md). Nothing in it comes from the agent.

import { FEEDBACK_MARKUP, HELP_MARKUP, versionLine } from "./feedback/markup.ts";

export const SHELL_TITLE = "Askstage";

export const SHELL_BODY = `<div data-shell="root">
<header data-shell="header" class="as-header">
  <span data-shell="wordmark" class="as-wordmark"><i>Ask</i><b>stage</b></span>
  <h1 data-shell="title" class="as-session-title"></h1>
  <span data-shell="progress" class="as-progress" role="status"></span>
  <span data-shell="connection" class="as-net" role="status"></span>
  <span data-shell="network" class="as-net" role="status" hidden></span>
  <span data-shell="header-slot" class="as-grow"></span>
  ${HELP_MARKUP}
  <button data-shell="close" class="as-btn" type="button">Close</button>
</header>
<div data-shell="work" class="as-work">
  <nav data-shell="list" class="as-rail" aria-label="Questions"></nav>
  <main data-shell="main" class="as-main">
    <p data-shell="notice" class="as-notice" role="status" hidden></p>
    <section data-shell="page" class="as-frame" aria-label="Question">
      <div data-shell="page-bar">
        <p data-shell="page-head" class="as-frame-head"></p>
        <button data-shell="ask-change" class="as-btn" type="button">Ask for a change</button>
      </div>
      <div data-shell="page-trouble" class="as-warn" role="alert" hidden></div>
      <div data-shell="page-body" class="as-frame-body"></div>
    </section>
    <p data-shell="refused" class="as-warn" role="status" hidden></p>
    <section data-shell="answers" class="as-answers" aria-label="Answers ready to send">
      <ul data-shell="rows" class="as-answer-list"></ul>
      <p data-shell="send-note" class="as-warn" role="status" hidden></p>
      <div data-shell="actions" class="as-actions">
        <button data-shell="postpone" class="as-btn" type="button">Postpone</button>
        <input data-shell="decline-reason" class="as-field" type="text" maxlength="500" aria-label="Why you decline (optional)" placeholder="Reason (optional)">
        <button data-shell="decline" class="as-btn" type="button">Decline</button>
        <button data-shell="send" class="as-btn" data-variant="primary" type="button">Send these answers</button>
      </div>
    </section>
  </main>
  <aside data-shell="chat" class="as-chat" aria-label="Chat with the agent"></aside>
</div>
<div data-shell="ended" class="as-notice" role="alert" hidden></div>
${FEEDBACK_MARKUP}
</div>`;

const VERSION_SLOT = '<p data-shell="help-version" class="as-menu-note"></p>';

/**
 * The whole document, given the inline style and script the policy admits by hash, and the
 * version the Help menu names.
 */
export const shellDocument = (style: string, script: string, version: string): string =>
  [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${SHELL_TITLE}</title>`,
    `<style>${style}</style>`,
    "</head>",
    '<body class="as-shell">',
    SHELL_BODY.replace(VERSION_SLOT, VERSION_SLOT.replace("></p>", `>${versionLine(version)}</p>`)),
    `<script>${script}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
