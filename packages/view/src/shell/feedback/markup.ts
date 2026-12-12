// The Help menu and the feedback dialog in the shell document (EXPERIENCE.md, Feedback; the parts in
// docs/shell-seams.md). Fixed words only: the agent's draft goes into the fields as values, by the
// script, never into this markup. The version is the build's.

import { DOCS_URL, releaseNotesUrl, SOURCE_URL } from "@askstage/contract";
import { type IconName, iconMarkup } from "../icons.ts";

const link = (help: string, href: string, icon: IconName, label: string): string =>
  `<a data-shell="help-item" data-help="${help}" class="as-menu-item" role="menuitem" href="${href}" target="_blank" rel="noopener noreferrer">${iconMarkup(icon)}<span>${label}</span>${iconMarkup("out", "s")}<span class="as-visually-hidden"> (opens a new tab)</span></a>`;

const item = (help: string, icon: IconName, label: string, extra = ""): string =>
  `<button data-shell="help-item" data-help="${help}" class="as-menu-item" role="menuitem" type="button"${extra}>${iconMarkup(icon)}<span>${label}</span></button>`;

/** The two items that act on what the line `help-how` says: it is their description. */
const DESCRIBED = ' aria-describedby="as-help-how"';

/** What the Feedback group says its items do: while the agent can answer, and once nobody can. */
export const HELP_HOW = {
  open: "Your agent asks you a few questions in the chat and drafts the Issue. You read it and post it yourself.",
  closed: "Each opens GitHub’s form in a new tab.",
} as const;

/** Where the build writes the version number (`fillVersion`): the Help menu's About line and the status bar. */
export const VERSION_SLOT = "<span data-version></span>";

/** Where the build writes the address of the running version's release notes (`fillVersion`). */
export const RELEASE_NOTES_SLOT = "@release-notes@";

/** The Help menu, in the header: four groups, each item an icon and words (EXPERIENCE.md, Help and the legend). */
export const HELP_MARKUP = `<span data-shell="help-host" class="as-menu-host">
    <button data-shell="help" class="as-btn as-quiet" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="as-help-menu">${iconMarkup("help")}<span class="as-btn-label">Help</span></button>
    <div data-shell="help-menu" id="as-help-menu" class="as-menu as-help-menu" role="menu" aria-label="Help" hidden>
      <p class="as-menu-label" id="as-help-learn">Learn</p>
      <div role="group" aria-labelledby="as-help-learn">
        ${link("docs", DOCS_URL, "book", 'How <span class="as-name">AskStage</span> works')}
        ${item("legend", "legend", "What the marks mean")}
      </div>
      <p class="as-menu-label" id="as-help-keys">Keyboard</p>
      <p data-shell="help-keys" class="as-menu-text"><b><span data-mod-key>Ctrl</span>+Enter</b> opens Review and send; in the review it sends. <b><span data-mod-key>Ctrl</span>+Shift+Enter</b> sends the ready answers without the review, after you have clicked or tabbed to a control of the board (a page can pull the focus out of its frame, so before that it opens the review). Neither works while the focus is inside an agent's page.</p>
      <p class="as-menu-label" id="as-help-feedback">Feedback</p>
      <p data-shell="help-how" id="as-help-how" class="as-menu-text">${HELP_HOW.open}</p>
      <div role="group" aria-labelledby="as-help-feedback">
        ${item("draft", "draft", "Open your drafted Issue", " hidden")}
        ${item("bug", "bug", "Report a bug", DESCRIBED)}
        ${item("feedback", "feedback", "Give feedback", DESCRIBED)}
      </div>
      <p data-shell="help-note" class="as-menu-text as-menu-done" role="status" hidden></p>
      <p class="as-menu-label" id="as-help-about">About</p>
      <div role="group" aria-labelledby="as-help-about">
        ${link("source", SOURCE_URL, "code", "Source on GitHub")}
      </div>
      <p data-shell="help-version" class="as-menu-about"><span class="as-wordmark"><i>Ask</i><b>Stage</b></span> ${VERSION_SLOT}</p>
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
    <div class="as-saved">
      <p data-shell="feedback-saved" class="as-notice" role="status" hidden></p>
      <button data-shell="feedback-reveal" class="as-btn" type="button" hidden></button>
    </div>
    <p class="as-small as-muted">Nothing is sent from here.</p>
    <div class="as-dialog-actions">
      <button data-shell="feedback-close" class="as-btn" type="button">Close</button>
      <button data-shell="feedback-continue" class="as-btn" data-variant="primary" type="button">Continue on GitHub ↗</button>
    </div>
  </div>
</dialog>`;

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * The markup with the version a build read from the package manifest written into every place that
 * names it: the Help menu's About line and the status bar's version, and the address of that
 * version's release notes, which the status bar's popover links to.
 */
export const fillVersion = (markup: string, version: string): string => {
  if (!VERSION.test(version)) throw new RangeError(`not a version: ${version}`);
  if (!markup.includes(VERSION_SLOT)) throw new Error("the Help menu has no place for the version");
  return markup
    .replaceAll(VERSION_SLOT, `<span>${version}</span>`)
    .replaceAll(RELEASE_NOTES_SLOT, releaseNotesUrl(version));
};
