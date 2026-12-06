// The shell document's body: the frame of the layout (EXPERIENCE.md, section 1) with every part
// named by a `data-shell` attribute, which the shell's script fills and the look styles. These names
// are the seams later streams build on (docs/shell-seams.md). Nothing in it comes from the agent.

export const SHELL_TITLE = "Askstage";

export const SHELL_BODY = `<div data-shell="root">
<header data-shell="header">
  <span data-shell="wordmark">Askstage</span>
  <h1 data-shell="title"></h1>
  <span data-shell="progress" role="status"></span>
  <span data-shell="connection" role="status"></span>
  <span data-shell="header-slot"></span>
  <button data-shell="close" type="button">Close</button>
</header>
<div data-shell="work">
  <nav data-shell="list" aria-label="Questions"></nav>
  <main data-shell="main">
    <p data-shell="notice" role="status" hidden></p>
    <section data-shell="page" aria-label="Question">
      <p data-shell="page-head"></p>
      <div data-shell="page-trouble" role="alert" hidden></div>
      <div data-shell="page-body"></div>
    </section>
    <p data-shell="refused" role="status" hidden></p>
    <section data-shell="answers" aria-label="Answers ready to send">
      <ul data-shell="rows"></ul>
      <div data-shell="actions">
        <button data-shell="postpone" type="button">Postpone</button>
        <input data-shell="decline-reason" type="text" maxlength="500" aria-label="Why you decline (optional)" placeholder="Reason (optional)">
        <button data-shell="decline" type="button">Decline</button>
        <button data-shell="send" type="button">Send these answers</button>
      </div>
      <p data-shell="send-note" role="status" hidden></p>
    </section>
  </main>
  <aside data-shell="chat" aria-label="Chat with the agent"></aside>
</div>
<div data-shell="ended" role="alert" hidden></div>
</div>`;

/** The whole document, given the inline style and script the policy admits by hash. */
export const shellDocument = (style: string, script: string): string =>
  [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${SHELL_TITLE}</title>`,
    `<style>${style}</style>`,
    "</head>",
    "<body>",
    SHELL_BODY,
    `<script>${script}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
