// The words of the Links dialog (EXPERIENCE.md, "Links"): the shell's own, one place. A file's path
// in a message is the link's own text and is shown apart, isolated for direction: a message is a
// list of strings and `{ file }` parts, and the dialog draws a part as text in a `bdi`.

import type { LinkKind } from "@askstage/contract";

/** A message: its words, and the link's file where one is named. */
export type Words = readonly (string | { readonly file: string })[];

/** A kind's label, in the mono box of a row. */
export const KIND_WORDS: Readonly<Record<LinkKind, string>> = {
  web: "Web page",
  markdown: "Markdown file",
  document: "Document",
};

/** The control's words. */
export const OPEN_IN_APP = "Open in its application";
export const READ_HERE = "Read here";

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
    case "not-local":
      return [NETWORK_NOTE];
    default:
      return [`Not opened: the session refused it (${reason}).`];
  }
};
