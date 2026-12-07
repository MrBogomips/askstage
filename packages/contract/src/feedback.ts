// The drafted Issue (page contract, section 6.2, `feedback`; FR-21, FR-22): its title, its body in
// the fixed format, the one address that opens it on GitHub, and what it must never hold. The
// session process writes the body when the agent drafts it; the shell builds the address from what
// the user edited, and checks it again. Plain ECMAScript: the shell imports it too.

import { HIDDEN } from "./page/text.ts";

/** The repository the Help menu, the source link and every drafted Issue point to. */
export const SOURCE_URL = "https://github.com/MrBogomips/askstage";

/** GitHub's new-Issue page of the repository: the only address the feedback dialog opens. */
export const ISSUE_NEW_URL = `${SOURCE_URL}/issues/new`;

/** The documentation. The docsite does not exist yet (stream S10 sets its address); until then, the README. */
export const DOCS_URL = `${SOURCE_URL}#readme`;

export const FEEDBACK_LIMITS = {
  /** A draft's title, without the prefix. */
  titleChars: 200,
  /** The Environment line. */
  environmentChars: 500,
  /** Each of the other sections. */
  sectionChars: 2_000,
  /** The address that opens the Issue: what GitHub and browsers take in one address. */
  addressChars: 8_000,
  /** One picture of the session, as a PNG. */
  pictureBytes: 8 * 1024 * 1024,
  /** The pictures one ask may save. */
  picturesPerAsk: 20,
} as const;

export type IssueKind = "bug" | "feedback";

/** The agent's draft, as the `feedback` action carries it. */
export type FeedbackDraft =
  | {
      readonly kind: "bug";
      readonly title: string;
      readonly environment: string;
      readonly happened: string;
      readonly expected: string;
      readonly steps: string;
    }
  | {
      readonly kind: "feedback";
      readonly title: string;
      readonly environment: string;
      readonly change: string;
    };

/** What the Session section counts: never content. */
export type IssueCounts = {
  readonly questions: number;
  readonly pages: number;
  readonly rewrites: number;
};

/** Each kind's own sections, in order, with the field of the draft that fills each. */
export const ISSUE_SECTIONS = {
  bug: [
    ["happened", "What happened"],
    ["expected", "What I expected"],
    ["steps", "Steps"],
  ],
  feedback: [["change", "What I would change, and why"]],
} as const satisfies Record<IssueKind, readonly (readonly [string, string])[]>;

const PICTURES_HEADING = "## Pictures";

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const issueTitle = (draft: Pick<FeedbackDraft, "kind" | "title">): string =>
  `[${draft.kind}] ${draft.title}`;

export const sessionLine = (counts: IssueCounts): string =>
  `${counted(counts.questions, "question", "questions")}, ${counted(counts.pages, "page", "pages")}, ${counted(counts.rewrites, "rewrite", "rewrites")}. No question, answer or page content.`;

export const picturesLine = (pictures: number): string =>
  pictures === 0
    ? "None."
    : `${counted(pictures, "picture", "pictures")}, attached by the reporter.`;

/** The body in the fixed format: the kind's sections, Environment, Session and Pictures. */
export const issueBody = (draft: FeedbackDraft, counts: IssueCounts, pictures: number): string => {
  const own = (ISSUE_SECTIONS[draft.kind] as readonly (readonly [string, string])[]).map(
    ([field, heading]) => [heading, (draft as Readonly<Record<string, string>>)[field] ?? ""],
  );
  return [
    ...own,
    ["Environment", draft.environment],
    ["Session", sessionLine(counts)],
    ["Pictures", picturesLine(pictures)],
  ]
    .map(([heading, text]) => `## ${heading}\n${text}\n`)
    .join("\n");
};

/**
 * The body with the line under its last Pictures heading saying how many are attached; what
 * follows that line stays. Unchanged without the heading.
 */
export const withPictures = (body: string, pictures: number): string => {
  const heading = `${PICTURES_HEADING}\n`;
  const at = body.lastIndexOf(heading);
  if (at === -1) return body;
  const line = at + heading.length;
  const end = body.indexOf("\n", line);
  const rest = end === -1 ? "\n" : body.slice(end);
  return `${body.slice(0, line)}${picturesLine(pictures)}${rest}`;
};

/** The address that opens GitHub's new-Issue page with the kind's template, the title and the body. */
export const issueAddress = (issue: {
  readonly kind: IssueKind;
  readonly title: string;
  readonly body: string;
}): string =>
  `${ISSUE_NEW_URL}?template=${issue.kind}.md&title=${encodeURIComponent(issue.title)}&body=${encodeURIComponent(issue.body)}`;

// A board, launch, page, socket or picture address: with a scheme on any host, or on a host with a port.
const BOARD_ADDRESS =
  /(?:\bhttps?:\/\/[^\s/?#]+|\b[\w.-]+:\d{1,5}|\[[0-9a-f:]+\]:\d{1,5})\/(?:b|o|p|ws|m)\/[\w-]/i;
// A token in a query: the board link's `t`.
const TOKEN_PARAMETER = /[?&]t=[\w-]{22,}/;
// The session folder: `$TMPDIR/askstage-<uid>/` or `$XDG_RUNTIME_DIR/askstage/<key>.json|.sock`.
const SESSION_FOLDER = /\/askstage-\d+(?:\/|\b)|\/askstage\/\d+\.(?:json|sock)\b/;

// What a draft's text may hold besides what shows: line breaks and tabs anywhere, and inside an
// emoji only, the joiner between two emoji and the variation selector after one (or before a keycap's
// mark). Anywhere else the joiners would carry hidden text, one bit a character, to a public Issue.
const LINE_BREAKS_AND_TABS = /\n|\t/g;
const EMOJI = String.raw`[\p{Extended_Pictographic}\p{Emoji_Modifier}]`;
const EMOJI_JOINS = new RegExp(
  String.raw`(?<=${EMOJI})\uFE0F|(?<=[#*0-9])\uFE0F(?=\u20E3)|(?<=${EMOJI}\uFE0F?)\u200D(?=${EMOJI})`,
  "gu",
);

/**
 * Whether a draft's text holds a character that does not show, other than a line break, a tab, or
 * the joiner and variation selector inside an emoji: a control, a format, direction or tag
 * character, a lone surrogate, a joiner between letters. GitHub would keep it, hidden, and a lone
 * surrogate cannot go into an address.
 */
export const hidesCharacters = (text: string): boolean =>
  HIDDEN.test(text.replace(EMOJI_JOINS, "").replace(LINE_BREAKS_AND_TABS, ""));

/** What a draft's text holds that must never reach a public Issue, if anything. */
export const draftLeak = (text: string): string | undefined => {
  if (BOARD_ADDRESS.test(text)) return "a board, launch or page address";
  if (TOKEN_PARAMETER.test(text)) return "a t= parameter";
  if (SESSION_FOLDER.test(text)) return "a path into the session folder";
  return undefined;
};
