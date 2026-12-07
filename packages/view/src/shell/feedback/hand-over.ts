// The feedback dialog's own decisions (EXPERIENCE.md, Feedback, steps 3 and 5), pure: which of the
// agent's drafts it shows and when it opens by itself, and whether "Continue on GitHub" may open the
// address, checked again on what the user edited: never this board's address or token, nor a path
// into the session folder, and never past the address limit.

import {
  type BoardFeedback,
  draftLeak,
  FEEDBACK_LIMITS,
  hidesCharacters,
  type IssueKind,
  issueAddress,
  withPictures,
} from "@askstage/contract";

export type EditedIssue = {
  readonly kind: IssueKind;
  readonly title: string;
  readonly body: string;
  /** The pictures kept in the dialog: the Pictures section says how many. */
  readonly pictures: number;
};

/** What only this tab knows and the text must never hold. */
export type BoardSecrets = { readonly token: string; readonly origin: string };

export type HandOver =
  | { readonly ok: true; readonly address: string }
  | { readonly ok: false; readonly note: string };

const refused = (what: string): HandOver => ({
  ok: false,
  note: `Not opened: the text holds ${what}. Remove it, then continue.`,
});

// Blanks a title may hold that GitHub would drop: a title of only these is empty.
const BLANKS = /[\s\u2800\u3164\uffa0\u115f\u1160\ufffc\u{1d159}]/gu;

/** The address that opens the edited Issue on GitHub, or the note that says why it does not. */
export const handOver = (issue: EditedIssue, secrets: BoardSecrets): HandOver => {
  const title = issue.title.trim();
  if (title.replace(BLANKS, "") === "")
    return { ok: false, note: "Not opened: the title is empty." };
  const body = withPictures(issue.body, issue.pictures);
  const text = `${title}\n${body}`;
  if (hidesCharacters(text)) {
    return {
      ok: false,
      note: "Not opened: the text holds a character that does not show, which GitHub would keep hidden. Retype the part you pasted.",
    };
  }
  const leak = draftLeak(text);
  if (leak !== undefined) return refused(leak);
  if (secrets.token !== "" && text.includes(secrets.token)) return refused("this board's token");
  if (secrets.origin !== "" && text.toLowerCase().includes(secrets.origin.toLowerCase())) {
    return refused("this board's address");
  }
  const address = issueAddress({ kind: issue.kind, title, body });
  if (address.length > FEEDBACK_LIMITS.addressChars) {
    return {
      ok: false,
      note: `Not opened: the address would be ${address.length} characters, over ${FEEDBACK_LIMITS.addressChars}. Shorten the text.`,
    };
  }
  return { ok: true, address };
};

/**
 * What hearing a draft does: `open` shows it and opens the dialog; `hold` keeps it without opening,
 * for a draft this tab saw before a reload; `newer` offers it beside the user's edits; `none` is a
 * revision already heard.
 */
export type Heard = "open" | "hold" | "newer" | "none";

/** The draft the dialog shows, the newer one it offers, and the highest revision this tab has seen. */
export class DraftState {
  #shown: BoardFeedback | undefined;
  #newer: BoardFeedback | undefined;
  #edited = false;
  #seen: number;

  /** `seen`: the highest revision this tab opened the dialog for, kept across a reload. */
  constructor(seen: number) {
    this.#seen = seen;
  }

  get shown(): BoardFeedback | undefined {
    return this.#shown;
  }

  get newer(): BoardFeedback | undefined {
    return this.#newer;
  }

  get seen(): number {
    return this.#seen;
  }

  get isEdited(): boolean {
    return this.#edited;
  }

  hear(feedback: BoardFeedback): Heard {
    const latest = this.#newer?.rev ?? this.#shown?.rev ?? 0;
    if (feedback.rev <= latest) return "none";
    if (this.#edited) {
      this.#newer = feedback;
      this.#seen = Math.max(this.#seen, feedback.rev);
      return "newer";
    }
    this.#shown = feedback;
    if (feedback.rev <= this.#seen) return "hold";
    this.#seen = feedback.rev;
    return "open";
  }

  /** The user changed the title or the body. */
  edited(): void {
    this.#edited = true;
  }

  /** Drops the edits for the newer draft, which the dialog then shows. */
  useNewer(): BoardFeedback | undefined {
    if (this.#newer === undefined) return undefined;
    this.#shown = this.#newer;
    this.#newer = undefined;
    this.#edited = false;
    return this.#shown;
  }
}
