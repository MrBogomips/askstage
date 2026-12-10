// The board's icons: one set drawn for the board (DESIGN.md, section 1, "Icons"), 16 px, one stroke
// of 1.5 px with round ends, the colour of the text beside it, inline in the document. Fixed markup
// of the shell's own, `aria-hidden`: no file is fetched and nothing in it comes from the agent. An
// icon stands beside its words; the control that holds it keeps its accessible name.

const PATHS = {
  send: '<path d="M8 13V3.5"/><path d="M3.75 7.5 8 3.25l4.25 4.25"/>',
  chevron: '<path d="m4.5 6.25 3.5 3.5 3.5-3.5"/>',
  pin: '<path d="M6 2.5h4l-.6 4 2.1 2.25H4.5L6.6 6.5z"/><path d="M8 8.75v4.75"/>',
  check: '<path d="m3.25 8.5 3 3 6.5-7"/>',
  x: '<path d="m4 4 8 8"/><path d="m12 4-8 8"/>',
  help: '<circle cx="8" cy="8" r="6.25"/><path d="M6.2 6.3a1.9 1.9 0 0 1 3.7.6c0 1.2-1.8 1.5-1.9 2.6"/><path d="M8 11.6v.05"/>',
  sent: '<circle cx="8" cy="8" r="6.25"/><path d="m5.2 8.2 2 2 3.6-4"/>',
  ready: '<circle cx="8" cy="8" r="6.25"/><path d="M8 11V5.25"/><path d="M5.6 7.5 8 5.1l2.4 2.4"/>',
  postponed: '<circle cx="8" cy="8" r="6.25"/><path d="M6.4 5.6v4.8M9.6 5.6v4.8"/>',
  declined: '<circle cx="8" cy="8" r="6.25"/><path d="m5.8 5.8 4.4 4.4M10.2 5.8l-4.4 4.4"/>',
  unanswered: '<circle cx="8" cy="8" r="6.25" stroke-dasharray="2.4 2.5"/>',
  sliders:
    '<path d="M2.5 5h4.2M10.3 5h3.2M2.5 11h1.7M7.8 11h5.7"/><circle cx="8.5" cy="5" r="1.8"/><circle cx="6" cy="11" r="1.8"/>',
  auto: '<rect x="2" y="2.75" width="12" height="10.5" rx="1.5"/><path d="M6 2.75v10.5M6 6.5h8" stroke-dasharray="1.6 1.9"/>',
  change: '<path d="m10.9 2.6 2.5 2.5-7.7 7.7-3.2.7.7-3.2z"/><path d="m9.4 4.1 2.5 2.5"/>',
  chat: '<path d="M2.5 4.2c0-.9.8-1.7 1.7-1.7h7.6c.9 0 1.7.8 1.7 1.7v5c0 .9-.8 1.7-1.7 1.7H7.2l-3.1 2.6v-2.6c-.9 0-1.6-.8-1.6-1.7z"/>',
  sun: '<circle cx="8" cy="8" r="2.75"/><path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05"/>',
  moon: '<path d="M13.25 9.4A5.6 5.6 0 1 1 6.6 2.75a4.5 4.5 0 0 0 6.65 6.65z"/>',
  system:
    '<rect x="2" y="2.75" width="12" height="8.25" rx="1.5"/><path d="M5.75 13.5h4.5M8 11v2.5"/>',
  rail: '<rect x="2" y="2.75" width="12" height="10.5" rx="1.5"/><path d="M6 2.75v10.5"/>',
  strip: '<rect x="2" y="2.75" width="12" height="10.5" rx="1.5"/><path d="M2 6.5h12"/>',
  book: '<path d="M8 4.6C7 3.6 5.4 3.25 2.5 3.25v8.5c2.9 0 4.5.35 5.5 1.35 1-1 2.6-1.35 5.5-1.35v-8.5c-2.9 0-4.5.35-5.5 1.35z"/><path d="M8 4.6v8.5"/>',
  bug: '<rect x="5" y="5.25" width="6" height="8" rx="3"/><path d="M6.1 5.3a1.9 1.9 0 0 1 3.8 0M2.5 9.25H5M11 9.25h2.5M3 5.6l2.1 1.5M13 5.6l-2.1 1.5M3.1 13l2.1-1.6M12.9 13l-2.1-1.6"/>',
  feedback:
    '<path d="M2.5 4.2c0-.9.8-1.7 1.7-1.7h7.6c.9 0 1.7.8 1.7 1.7v5c0 .9-.8 1.7-1.7 1.7H7.2l-3.1 2.6v-2.6c-.9 0-1.6-.8-1.6-1.7z"/><path d="M5.5 5.6h5M5.5 8h3"/>',
  draft: '<path d="M4 2.25h5l3 3v8.5H4z"/><path d="M9 2.25v3h3M6.25 8.5h3.5M6.25 10.75h3.5"/>',
  code: '<path d="m5.25 5-3 3 3 3M10.75 5l3 3-3 3M9.1 3.25 6.9 12.75"/>',
  "fold-left": '<path d="M9.75 4.5 6.25 8l3.5 3.5"/>',
  "fold-right": '<path d="M6.25 4.5 9.75 8l-3.5 3.5"/>',
  out: '<path d="M6.25 4.25h5.5v5.5"/><path d="M11.75 4.25 4.5 11.5"/>',
  clock: '<circle cx="8" cy="8" r="6.25"/><path d="M8 4.75V8l2.2 1.5"/>',
  legend:
    '<rect x="2.25" y="2.75" width="3.5" height="3.5" rx=".75"/><rect x="2.25" y="9.75" width="3.5" height="3.5" rx=".75"/><path d="M8.5 4.5h5.25M8.5 11.5h5.25"/>',
  link: '<path d="M6.9 9.1a2.6 2.6 0 0 0 3.7 0l2.4-2.4a2.6 2.6 0 0 0-3.7-3.7l-.9.9"/><path d="M9.1 6.9a2.6 2.6 0 0 0-3.7 0L3 9.3A2.6 2.6 0 0 0 6.7 13l.9-.9"/>',
  globe:
    '<circle cx="8" cy="8" r="6.25"/><path d="M1.75 8h12.5"/><path d="M8 1.75c1.7 1.7 2.5 3.8 2.5 6.25S9.7 12.55 8 14.25C6.3 12.55 5.5 10.45 5.5 8S6.3 3.45 8 1.75z"/>',
  "page-lines":
    '<rect x="3" y="2.25" width="10" height="11.5" rx="1.25"/><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3"/>',
  "page-fold": '<path d="M4 2.25h5l3 3v8.5H4z"/><path d="M9 2.25v3h3"/>',
} as const;

export type IconName = keyof typeof PATHS;

/** Every icon of the set, by name. */
export const ICON_NAMES = Object.keys(PATHS) as readonly IconName[];

/** An icon's size: 16 px by default, `s` for 14 px beside small text. */
export type IconSize = "s";

/** The icon as markup, for the shell's own fixed documents: the shell's script never reads text into it. */
export const iconMarkup = (name: IconName, size?: IconSize): string =>
  `<svg class="as-icon"${size === undefined ? "" : ` data-size="${size}"`} viewBox="0 0 16 16" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
