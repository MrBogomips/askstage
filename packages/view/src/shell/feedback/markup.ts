// The Help menu and the feedback dialog in the shell document (EXPERIENCE.md, Feedback; the parts in
// docs/shell-seams.md). Fixed words only: the agent's draft goes into the fields as values, by the
// script, never into this markup. The version is the build's.

import { DOCS_URL, SOURCE_URL } from "@askstage/contract";
import { iconMarkup } from "../icons.ts";

const link = (help: string, href: string, label: string): string =>
  `<a data-shell="help-item" data-help="${help}" class="as-menu-item" role="menuitem" href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;

const item = (help: string, label: string, hidden = ""): string =>
  `<button data-shell="help-item" data-help="${help}" class="as-menu-item" role="menuitem" type="button"${hidden}>${label}</button>`;

/** The Help menu, in the header. */
export const HELP_MARKUP = `<span data-shell="help-host" class="as-menu-host">
    <button data-shell="help" class="as-btn as-quiet" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="as-help-menu">${iconMarkup("help")}<span class="as-btn-label">Help</span></button>
    <div data-shell="help-menu" id="as-help-menu" class="as-menu as-help-menu" role="menu" aria-label="Help" hidden>
      ${item("bug", "Report a bug")}
      ${item("feedback", "Give feedback")}
      ${item("draft", "Drafted Issue", " hidden")}
      ${link("docs", DOCS_URL, "Documentation ↗")}
      ${link("source", SOURCE_URL, "Source on GitHub ↗")}
      <p data-shell="help-note" class="as-menu-note" role="status" hidden></p>
      <p data-shell="help-version" class="as-menu-note"></p>
    </div>
  </span>`;

/** The warning beside a session picture. */
export const SHOT_WARNING =
  "It shows your questions and answers. Look at it before you attach it: the repository is public.";

/** The dialog that holds the agent's draft. */
export const FEEDBACK_MARKUP = `<dialog data-shell="feedback" class="as-dialog" aria-labelledby="as-feedback-heading">
  <div class="as-dialog-body">
    <h2 id="as-feedback-heading" class="as-dialog-title">Issue drafted by your agent</h2>
    <p class="as-small as-muted">Edit it here or ask the agent to change it.</p>
    <p data-shell="feedback-newer" class="as-notice" role="status" hidden>Your agent sent a new draft. <button data-shell="feedback-use-newer" class="as-btn" type="button">Use the new draft</button></p>
    <label class="as-label" for="as-feedback-title">Title</label>
    <input data-shell="feedback-title" id="as-feedback-title" class="as-field" type="text" autocomplete="off" spellcheck="true">
    <label class="as-label" for="as-feedback-body">Body</label>
    <textarea data-shell="feedback-body" id="as-feedback-body" class="as-field as-draft" rows="14" spellcheck="true"></textarea>
    <div data-shell="shot" class="as-shot">
      <canvas data-shell="shot-preview" class="as-shot-preview" aria-label="The session picture" hidden></canvas>
      <p data-shell="shot-warning" class="as-warn" hidden>${SHOT_WARNING}</p>
      <button data-shell="capture" class="as-btn" type="button" hidden>Capture</button>
      <button data-shell="shot-zoom" class="as-btn" type="button" aria-pressed="false" hidden>Full size</button>
      <button data-shell="shot-remove" class="as-btn" type="button" hidden>Remove</button>
    </div>
    <p data-shell="feedback-note" class="as-warn" role="status" hidden></p>
    <p data-shell="feedback-saved" class="as-notice" role="status" hidden></p>
    <p class="as-small as-muted">Nothing is sent from here.</p>
    <div class="as-dialog-actions">
      <button data-shell="feedback-close" class="as-btn" type="button">Close</button>
      <button data-shell="feedback-continue" class="as-btn" data-variant="primary" type="button">Continue on GitHub ↗</button>
    </div>
  </div>
</dialog>`;

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** The menu's version line, for a version the build read from the package manifest. */
export const versionLine = (version: string): string => {
  if (!VERSION.test(version)) throw new RangeError(`not a version: ${version}`);
  return `AskStage ${version}`;
};
