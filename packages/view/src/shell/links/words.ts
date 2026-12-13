// The words of the Links dialog (EXPERIENCE.md, "Links"): the shell's own, one place. A file's path
// in a message is the link's own text and is shown apart, isolated for direction: a message is a
// list of strings and `{ file }` parts, and the dialog draws a part as text in a `bdi`.

import type { LinkKind, LinkLines } from "@askstage/contract";

/** A message: its words, and the link's file where one is named. */
export type Words = readonly (string | { readonly file: string })[];

/** A kind's label, in the mono box of a row. */
export const KIND_WORDS: Readonly<Record<LinkKind, string>> = {
  web: "Web page",
  markdown: "Markdown file",
  document: "Document",
  source: "Source file",
};

/** The control's words. */
export const OPEN_IN_APP = "Open in its application";
export const READ_HERE = "Read here";

/** The choice a citation's marked part gives, with the whole file as the other: the view's head. */
export const CITED_SECTION = "Cited section";

/** The mark on a reference a page asked for (Issue #165), as "Produced by the page" marks an answer. */
export const ASKED_BY_PAGE = "Asked by the page";
export const CITED_LINES = "Cited lines";

/**
 * What the pane says aloud when a page's citation opens or replaces its reference (Issue #253): the
 * page keeps the focus, so the new reference is announced in a live region. The link's name is the
 * agent's text and goes in as text; the page's own heading string is never said (it is the page's
 * words in the shell's voice): a heading is "a section", lines are numbers.
 */
export const askedByPageWords = (
  name: string,
  place:
    | { readonly anchor?: string | undefined; readonly lines?: LinkLines | undefined }
    | undefined,
): string => {
  const lines = place?.lines;
  const where =
    place?.anchor !== undefined && place.anchor !== ""
      ? "a section"
      : lines === undefined
        ? "whole file"
        : lines.to === lines.from
          ? `line ${lines.from}`
          : `lines ${lines.from} to ${lines.to}`;
  return `${ASKED_BY_PAGE}: ${name}, ${where}`;
};

/** The head's control that opens the enlarged view, and the one that brings the view back to its place. */
export const ENLARGE = "Enlarge the view";
export const SHRINK = "Back to the side view";
/** The enlarged view's control that shows or hides the column of the chat and the threads. */
export const TALK_TOGGLE = "Show or hide the chat and the threads";
/** The choice of a Markdown citation with lines: the blocks formatted, or the file's own numbered rows. */
export const FORMATTED = "Formatted";
export const SOURCE_TEXT = "Source";
export const WHOLE_FILE = "Whole file";
/** Said when a citation names lines the file does not have, or a heading it has not. */
export const LINES_BEYOND_BEFORE = "This file has ";
export const LINES_BEYOND_AFTER = " lines, fewer than the citation names. The whole file is shown.";

/** Said in the head when a source file holds characters that do not show or reorder the text. */
export const HIDDEN_IN_FILE = "Holds characters that do not show, drawn as ⟨U+…⟩";

export const OPEN_ASKED = "Asked your system to open it.";

/** The agent replaced the links while the dialog was open: it is drawn again. */
export const LINKS_CHANGED = "These links changed. Here are the current ones.";

/** Said once above the links on a board reached over the network, and under a row the session refused. */
export const NETWORK_NOTE =
  "Files open in an application only on the machine that runs the session. This board is reached over the network.";

/** The socket closed before the session answered. */
export const OPEN_OFFLINE = "Not opened: the board lost its connection to the session.";

/** A web address the browser reads as another host than the one written: no control is made. */
export const OTHER_HOST = "Not opened from here: your browser reads this address as another host.";

/** A web address the contract's check refuses: shown, never opened. */
export const NOT_A_WEB_ADDRESS = "Not opened from here: AskStage opens web addresses only.";

/** Why an `open` was refused, by the session's reason; `file` is the link's path. */
export const openRefusal = (reason: string, file: string): Words => {
  switch (reason) {
    case "link-missing":
      return [
        "Not opened: the file is no longer there, or is no longer a plain file of the project.",
      ];
    case "no-opener":
      return [
        "Not opened: nothing on this machine can open files for AskStage. The file is ",
        { file },
        ", in your project.",
      ];
    case "open-failed":
      return [
        "Not opened: the system could not start an application for it. The file is ",
        { file },
        ", in your project.",
      ];
    case "link-name":
      return [
        "Not opened: on this system AskStage opens only files whose path is made of letters, digits, spaces, dots, hyphens and underscores. The file is ",
        { file },
        ", in your project.",
      ];
    case "open-busy":
      return ["Not opened: another file is being opened. Try again in a moment."];
    case "link-not-iwork":
      return [
        "Not opened: the file is not an iWork document, which is a single file of a ZIP archive. The file is ",
        { file },
        ", in your project.",
      ];
    case "not-local":
      return [NETWORK_NOTE];
    case "unknown-link":
      return [UNKNOWN_LINK];
    default:
      return [`Not opened: the session refused it (${reason}).`];
  }
};

// ---- The Markdown view ----

/** In place of the document while its text is on its way. */
export const READING = "Reading…";
export const RELOAD = "Reload";
/** The view's control that returns to the document the user came from. */
export const BACK = "Back";
export const DISMISS = "Dismiss";

/** In place of the document when the builder threw (a lexer that ran out of stack, for one). */
export const FORMAT_FAILED = "This file could not be formatted. Here is its text.";

/** Above the document when some of its text was left as written because formatting it would take too long. */
export const PARTLY_UNFORMATTED =
  "Part of this file is shown unformatted: it would take too long to format.";

/** The bar at the foot of the view. The target is the document's own text, shown apart in a `bdi`. */
export const BAR_GOES_TO = "This link goes to ";
export const BAR_NOT_OPENED = "Not opened from here: ";
export const BAR_WEB_ONLY = ". AskStage opens web addresses and the project's Markdown files only.";
/** After the path of a Markdown file of the project the bar offers to read here. */
export const BAR_FILE_AFTER = ", a file of your project.";
/** The bar, when the way already holds eight files after the link's own. */
export const BAR_NOT_FOLLOWED =
  "Not followed: this would be the ninth file in a row from the session's link. Go back, or open the file from a link of its own.";
/** The bar, when the document writes a link's address in a form the session process cannot find. */
export const BAR_UNREAD_BEFORE = "Not followed: this document writes the address of ";
export const BAR_UNREAD_AFTER =
  " in a form AskStage does not read. Write it plainly, with no backslash and no character reference.";
export const BAR_NO_HEADING_BEFORE = "This document has no heading for ";
export const BAR_NO_HEADING_AFTER = ".";

/** A picture is never fetched: this stands for it. */
export const PICTURE_NOT_SHOWN = "Picture not shown";

/** A task item's box, for a screen reader. */
export const TASK_DONE = "Done";
export const TASK_OPEN = "Not done";

/** The link is no longer one of the session's links: the agent replaced them. */
export const UNKNOWN_LINK =
  "This link is no longer one of the session's links. Close to see the current ones.";

/** A followed file the document no longer names (the agent rewrote it, or the file changed). */
export const NOT_NAMED = "The document no longer links to this file.";

/** The socket closed before the session sent the text. */
export const READ_OFFLINE = "The board lost its connection to the session.";

/** What the view says in place of a document the session did not give, by its reason. */
export const readRefusal = (reason: string, noApplication: boolean): string => {
  switch (reason) {
    case "link-missing":
      return "This file is no longer there, or is no longer a plain file of the project.";
    case "link-too-large":
      // Over the network, in a followed file and in a source file there is no application to open
      // it in: the line says no more than is so.
      return noApplication
        ? "This file is larger than the 512 KiB the view reads."
        : "This file is larger than the 512 KiB the view reads. Open it in its application.";
    case "link-not-text":
      return "This file is not UTF-8 text.";
    case "unknown-link":
      return UNKNOWN_LINK;
    case "link-not-named":
    case "link-target":
      return NOT_NAMED;
    case "link-busy":
      return "The session is busy reading linked files. Reload in a moment.";
    default:
      return `The session refused to read it (${reason}).`;
  }
};

// ---- Citations in a plain question (Issue #162) ----

/** What a citation does, for its accessible name: after the kind and the whole target. */
export const CITE_ACTION: Readonly<Record<LinkKind, string>> = {
  web: "opens in a new tab",
  markdown: "reads here",
  document: "opens in its application",
  source: "reads here",
};

/** The line under the page's head after a citation opened a web page; the address follows. */
export const OPENED_WEB = "Opened in a new tab: ";
/** The same for a document: the system was asked, which is all the session process knows. */
export const OPENED_FILE = "Asked your system to open ";

// ---- The tooltip of detail (Issue #196) ----

/** The tooltip's last line, by where the link opens. */
export const OPENS_TAB = "Opens in a new tab";
export const OPENS_APP = "Opens in its application";
/** For a document on a board reached over the network, where no application opens it. */
export const OPENS_IN_LINKS = "Shown in the Links list";
export const OPENS_HERE = "Read here, beside the question";

/** What a link read here says of the part it is read at. */
export const READ_AT: Readonly<Record<"section" | "line" | "lines" | "whole", string>> = {
  section: ", at the section",
  line: ", at the line",
  lines: ", at the lines",
  whole: ", whole file",
};
