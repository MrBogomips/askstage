// The agent's drafted Issue (page contract, section 6.2, `feedback`): the body in the fixed format,
// with the Session section counted here and never taken from the agent, held at the next revision
// for the feedback dialog. A draft whose GitHub address would be too long is refused, counting the
// longest Pictures line the dialog can set, so a draft that passes here still opens.

import {
  type BoardFeedback,
  FEEDBACK_LIMITS,
  type FeedbackAction,
  type IssueCounts,
  issueAddress,
  issueBody,
  issueTitle,
} from "@askstage/contract";
import type { Body } from "./body.ts";

/** The most pictures the dialog lists in an Issue: one. */
const MOST_PICTURES = 1;

/** What the Session section counts: questions and pages now, and every page declared again. */
export const issueCountsOf = (body: Body): IssueCounts => ({
  questions: body.questions.length,
  pages: body.pages.length,
  rewrites: [...body.revisions.values()].reduce((sum, rev) => sum + rev - 1, 0),
});

export type DraftResult =
  | { readonly ok: true; readonly feedback: BoardFeedback }
  | { readonly ok: false; readonly detail: string };

/** The draft the board shows, or why it is refused. */
export const draftIssue = (body: Body, action: FeedbackAction): DraftResult => {
  const { action: _, ...draft } = action;
  const counts = issueCountsOf(body);
  const title = issueTitle(draft);
  const longest = issueAddress({
    kind: draft.kind,
    title,
    body: issueBody(draft, counts, MOST_PICTURES),
  }).length;
  if (longest > FEEDBACK_LIMITS.addressChars) {
    return {
      ok: false,
      detail: `the address that opens this Issue on GitHub would be ${longest} characters, over ${FEEDBACK_LIMITS.addressChars}: shorten the sections`,
    };
  }
  return {
    ok: true,
    feedback: {
      rev: (body.feedback?.rev ?? 0) + 1,
      kind: draft.kind,
      title,
      body: issueBody(draft, counts, 0),
    },
  };
};
