// The page's head, one row (EXPERIENCE.md, section 1, "Page frame"; DESIGN.md, section 6): who made
// the page, "Sandboxed", the page's file, the question it answers and the revision; for a question
// with no page, "Plain question" and "drawn by the shell". A word that has a short form is two
// elements, of which the look shows one by the row's own width: the other is `display: none`, so a
// screen reader hears one. The file is the page's own text: in its own case, in a left-to-right
// `bdi`, never in an attribute.

import { el } from "./dom.ts";

export type PageHead =
  | {
      readonly kind: "page";
      readonly file: string;
      /** Not known until the page's ticket is issued: the head then names no revision. */
      readonly rev?: number;
      /** The numbers of the questions the page answers, in the list's order. */
      readonly questions: readonly number[];
      /** The session is closed: the head says "Read-only". */
      readonly readOnly?: boolean;
    }
  | { readonly kind: "plain"; readonly readOnly?: boolean };

const pair = (
  tag: string,
  long: [string, string],
  short: [string, string],
  ...words: readonly [string, string][]
) =>
  el(
    "span",
    { class: tag },
    ...[long, short, ...words].map(([cls, text]) => el("span", { class: cls }, text)),
  );

/**
 * Says "Read-only" in a head already drawn, or takes it away: after "Sandboxed" for a page, after
 * "Plain question" for the shell's own form. Once the session is closed it is never one of the parts
 * that give way (DESIGN.md, section 1, "Read-only").
 */
export const markReadOnly = (head: HTMLElement, closed: boolean): void => {
  const mark = head.querySelector(".as-frame-readonly");
  if (!closed) {
    mark?.remove();
    return;
  }
  if (mark !== null) return;
  const after = head.querySelector(".as-frame-sandbox") ?? head.querySelector(".as-fh-label");
  after?.after(el("span", { class: "as-frame-readonly" }, "Read-only"));
};

/** Draws the head in `head`, in place of what it held. */
export const drawPageHead = (head: HTMLElement, spec: PageHead): void => {
  draw(head, spec);
  markReadOnly(head, spec.readOnly === true);
};

const draw = (head: HTMLElement, spec: PageHead): void => {
  if (spec.kind === "plain") {
    head.replaceChildren(
      el("span", { class: "as-fh-label" }, "Plain question"),
      el("span", { class: "as-fh-meta" }, "drawn by the shell"),
    );
    return;
  }
  const numbers = spec.questions.join(", ");
  const many = spec.questions.length > 1;
  head.replaceChildren(
    pair("as-fh-label", ["as-fh-long", "Page by the agent"], ["as-fh-short", "Agent page"]),
    el("span", { class: "as-frame-sandbox" }, "Sandboxed"),
    el("span", { class: "as-fh-file" }, el("bdi", { dir: "ltr" }, spec.file)),
    pair(
      "as-fh-meta as-fh-questions",
      ["as-fh-qlong", `${many ? "Questions" : "Question"} ${numbers}`],
      ["as-fh-qshort", `Q ${numbers}`],
    ),
    ...(spec.rev === undefined
      ? []
      : [el("span", { class: "as-fh-meta as-fh-revision" }, `revision ${spec.rev}`)]),
  );
};
