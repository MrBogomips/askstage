// The status bar across the foot of the board (EXPERIENCE.md, section 1, "Status bar"; Issue #229):
// where the board is reached at the left, and at the right the product's version, whose click opens
// a small popover with how the update state was found and two links. Fixed words and fixed icons
// only; the shell's script writes the address kind and the update state as text. The version and
// the release notes' address are the build's (`fillVersion`).

import { RELEASES_URL } from "@askstage/contract";
import { RELEASE_NOTES_SLOT, VERSION_SLOT } from "./feedback/markup.ts";
import { iconMarkup } from "./icons.ts";

const link = (item: string, href: string, label: string): string =>
  `<a data-shell="version-item" data-version-item="${item}" class="as-menu-item" role="menuitem" href="${href}" target="_blank" rel="noopener noreferrer"><span>${label}</span>${iconMarkup("out", "s")}<span class="as-visually-hidden"> (opens a new tab)</span></a>`;

export const STATUSBAR_MARKUP = `<footer data-shell="statusbar" class="as-statusbar" aria-label="Status">
  <span data-shell="statusbar-where" class="as-statusbar-where"></span>
  <span data-shell="version-host" class="as-menu-host as-version-host">
    <button data-shell="version" class="as-version-button" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="as-version-menu"><span class="as-wordmark"><i>Ask</i><b>Stage</b></span> ${VERSION_SLOT}<span data-shell="update" class="as-update" hidden></span></button>
    <div data-shell="version-menu" id="as-version-menu" class="as-menu as-version-menu" role="menu" aria-label="AskStage version" hidden>
      <p class="as-menu-about"><span class="as-wordmark"><i>Ask</i><b>Stage</b></span> ${VERSION_SLOT}</p>
      <p data-shell="version-newer" class="as-menu-text as-version-newer" hidden></p>
      <p data-shell="version-how" class="as-menu-text"></p>
      <div role="group" aria-label="Links">
        ${link("notes", RELEASE_NOTES_SLOT, "Release notes")}
        ${link("releases", RELEASES_URL, "Check for updates")}
      </div>
    </div>
  </span>
</footer>`;
