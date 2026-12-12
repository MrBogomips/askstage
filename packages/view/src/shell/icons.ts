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
  expand:
    '<path d="M9.5 2.5h4v4"/><path d="M13.5 2.5 9 7"/><path d="M6.5 13.5h-4v-4"/><path d="M2.5 13.5 7 9"/>',
  shrink:
    '<path d="M13 7H9V3"/><path d="m9 7 4.5-4.5"/><path d="M3 9h4v4"/><path d="m7 9-4.5 4.5"/>',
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
  keyboard:
    '<rect x="1.75" y="4" width="12.5" height="8" rx="1.5"/><path d="M4.5 7h.01M7 7h.01M9.5 7h.01M12 7h.01M5 9.75h6"/>',
  clock: '<circle cx="8" cy="8" r="6.25"/><path d="M8 4.75V8l2.2 1.5"/>',
  legend:
    '<rect x="2.25" y="2.75" width="3.5" height="3.5" rx=".75"/><rect x="2.25" y="9.75" width="3.5" height="3.5" rx=".75"/><path d="M8.5 4.5h5.25M8.5 11.5h5.25"/>',
  link: '<path d="M6.9 9.1a2.6 2.6 0 0 0 3.7 0l2.4-2.4a2.6 2.6 0 0 0-3.7-3.7l-.9.9"/><path d="M9.1 6.9a2.6 2.6 0 0 0-3.7 0L3 9.3A2.6 2.6 0 0 0 6.7 13l.9-.9"/>',
  globe:
    '<circle cx="8" cy="8" r="6.25"/><path d="M1.75 8h12.5"/><path d="M8 1.75c1.7 1.7 2.5 3.8 2.5 6.25S9.7 12.55 8 14.25C6.3 12.55 5.5 10.45 5.5 8S6.3 3.45 8 1.75z"/>',
  "page-lines":
    '<rect x="3" y="2.25" width="10" height="11.5" rx="1.25"/><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3"/>',
  "origin-page": '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 5.5h12"/>',
  "origin-typed":
    '<rect x="1.5" y="4" width="13" height="8" rx="1.5"/><path d="M4 7h1M7 7h1M10 7h1M5 9.5h6"/>',
  "zoom-out": '<path d="M3.5 8h9"/>',
  "zoom-in": '<path d="M3.5 8h9M8 3.5v9"/>',
  "fit-width":
    '<path d="M2.25 3v10M13.75 3v10"/><path d="M4.75 8h6.5"/><path d="m6.75 6-2 2 2 2M9.25 6l2 2-2 2"/>',
  "fit-page":
    '<path d="M2.25 5.5v-3h3M10.5 2.5h3v3M13.75 10.5v3h-3M5.5 13.5h-3v-3"/><rect x="5.25" y="5.25" width="5.5" height="5.5" rx=".75"/>',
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

// The marks of the services and of the Markdown file that a link's kind is drawn with (Issue #196;
// DESIGN.md, "Citation"). Unlike the icons above they are filled shapes on a 24 px square, drawn in
// the colour of the text beside them (`muted`): the look gives them no colour of their own.
//
// Source: the path data of the `simple-icons` package, version 16.40.0, published under CC0-1.0,
// copied here and fetched once outside the repository; nothing is loaded at run time. The marks are
// the trademarks of their owners, shown here only to say which service an address belongs to. The
// package has no mark for Azure DevOps and none of Microsoft's (Word, Excel, PowerPoint, SharePoint,
// OneDrive), so `devops` and `office` are plain neutral glyphs drawn for AskStage: a board and a page.
const MARK_PATHS = {
  github:
    "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
  gitlab:
    "m23.6004 9.5927-.0337-.0862L20.3.9814a.851.851 0 0 0-.3362-.405.8748.8748 0 0 0-.9997.0539.8748.8748 0 0 0-.29.4399l-2.2055 6.748H7.5375l-2.2057-6.748a.8573.8573 0 0 0-.29-.4412.8748.8748 0 0 0-.9997-.0537.8585.8585 0 0 0-.3362.4049L.4332 9.5015l-.0325.0862a6.0657 6.0657 0 0 0 2.0119 7.0105l.0113.0087.03.0213 4.976 3.7264 2.462 1.8633 1.4995 1.1321a1.0085 1.0085 0 0 0 1.2197 0l1.4995-1.1321 2.4619-1.8633 5.006-3.7489.0125-.01a6.0682 6.0682 0 0 0 2.0094-7.003z",
  jira: "M11.571 11.513H0a5.218 5.218 0 0 0 5.232 5.215h2.13v2.057A5.215 5.215 0 0 0 12.575 24V12.518a1.005 1.005 0 0 0-1.005-1.005zm5.723-5.756H5.736a5.215 5.215 0 0 0 5.215 5.214h2.129v2.058a5.218 5.218 0 0 0 5.215 5.214V6.758a1.001 1.001 0 0 0-1.001-1.001zM23.013 0H11.455a5.215 5.215 0 0 0 5.215 5.215h2.129v2.057A5.215 5.215 0 0 0 24 12.483V1.005A1.001 1.001 0 0 0 23.013 0Z",
  confluence:
    "M.87 18.257c-.248.382-.53.875-.763 1.245a.764.764 0 0 0 .255 1.04l4.965 3.054a.764.764 0 0 0 1.058-.26c.199-.332.454-.763.733-1.221 1.967-3.247 3.945-2.853 7.508-1.146l4.957 2.337a.764.764 0 0 0 1.028-.382l2.364-5.346a.764.764 0 0 0-.382-1 599.851 599.851 0 0 1-4.965-2.361C10.911 10.97 5.224 11.185.87 18.257zM23.131 5.743c.249-.405.531-.875.764-1.25a.764.764 0 0 0-.256-1.034L18.675.404a.764.764 0 0 0-1.058.26c-.195.335-.451.763-.734 1.225-1.966 3.246-3.945 2.85-7.508 1.146L4.437.694a.764.764 0 0 0-1.027.382L1.046 6.422a.764.764 0 0 0 .382 1c1.039.49 3.105 1.467 4.965 2.361 6.698 3.246 12.392 3.029 16.738-4.04z",
  bitbucket:
    "M.778 1.213a.768.768 0 00-.768.892l3.263 19.81c.084.5.515.868 1.022.873H19.95a.772.772 0 00.77-.646l3.27-20.03a.768.768 0 00-.768-.891zM14.52 15.53H9.522L8.17 8.466h7.561z",
  linear:
    "M2.886 4.18A11.982 11.982 0 0 1 11.99 0C18.624 0 24 5.376 24 12.009c0 3.64-1.62 6.903-4.18 9.105L2.887 4.18ZM1.817 5.626l16.556 16.556c-.524.33-1.075.62-1.65.866L.951 7.277c.247-.575.537-1.126.866-1.65ZM.322 9.163l14.515 14.515c-.71.172-1.443.282-2.195.322L0 11.358a12 12 0 0 1 .322-2.195Zm-.17 4.862 9.823 9.824a12.02 12.02 0 0 1-9.824-9.824Z",
  googledocs:
    "M14.727 6.727H14V0H4.91c-.905 0-1.637.732-1.637 1.636v20.728c0 .904.732 1.636 1.636 1.636h14.182c.904 0 1.636-.732 1.636-1.636V6.727h-6zm-.545 10.455H7.09v-1.364h7.09v1.364zm2.727-3.273H7.091v-1.364h9.818v1.364zm0-3.273H7.091V9.273h9.818v1.363zM14.727 6h6l-6-6v6z",
  googlesheets:
    "M11.318 12.545H7.91v-1.909h3.41v1.91zM14.728 0v6h6l-6-6zm1.363 10.636h-3.41v1.91h3.41v-1.91zm0 3.273h-3.41v1.91h3.41v-1.91zM20.727 6.5v15.864c0 .904-.732 1.636-1.636 1.636H4.909a1.636 1.636 0 0 1-1.636-1.636V1.636C3.273.732 4.005 0 4.909 0h9.318v6.5h6.5zm-3.273 2.773H6.545v7.909h10.91v-7.91zm-6.136 4.636H7.91v1.91h3.41v-1.91z",
  googleslides:
    "M16.09 15.273H7.91v-4.637h8.18v4.637zm1.728-8.523h2.91v15.614c0 .904-.733 1.636-1.637 1.636H4.909a1.636 1.636 0 0 1-1.636-1.636V1.636C3.273.732 4.005 0 4.909 0h9.068v6.75h3.841zm-.363 2.523H6.545v7.363h10.91V9.273zm-2.728-5.979V6h6.001l-6-6v3.294z",
  icloud:
    "M13.762 4.29a6.51 6.51 0 0 0-5.669 3.332 3.571 3.571 0 0 0-1.558-.36 3.571 3.571 0 0 0-3.516 3A4.918 4.918 0 0 0 0 14.796a4.918 4.918 0 0 0 4.92 4.914 4.93 4.93 0 0 0 .617-.045h14.42c2.305-.272 4.041-2.258 4.043-4.589v-.009a4.594 4.594 0 0 0-3.727-4.508 6.51 6.51 0 0 0-6.511-6.27z",
  markdown:
    "M22.27 19.385H1.73A1.73 1.73 0 010 17.655V6.345a1.73 1.73 0 011.73-1.73h20.54A1.73 1.73 0 0124 6.345v11.308a1.73 1.73 0 01-1.73 1.731zM5.769 15.923v-4.5l2.308 2.885 2.307-2.885v4.5h2.308V8.078h-2.308l-2.307 2.885-2.308-2.885H3.46v7.847zM21.232 12h-2.309V8.077h-2.307V12h-2.308l3.461 4.039z",
  devops: "M3 3h18v18H3zM4.5 4.5v15h15v-15zM7 7h3.5v8H7zM13.5 7H17v5h-3.5z",
  office: "M5 2h9.5L19 6.5V22H5zM6.5 3.5H13V8h4.5v12.5h-11zM8.5 12h7v1.5h-7zM8.5 15.5h7V17h-7z",
} as const;

export type MarkName = keyof typeof MARK_PATHS;

/** Every mark, by name. */
export const MARK_NAMES = Object.keys(MARK_PATHS) as readonly MarkName[];

/** A mark as markup: a filled shape on a 24 px square, hidden from a screen reader like an icon. */
export const markMarkup = (name: MarkName, size?: IconSize): string =>
  `<svg class="as-icon" data-glyph=""${size === undefined ? "" : ` data-size="${size}"`} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="${MARK_PATHS[name]}"/></svg>`;
