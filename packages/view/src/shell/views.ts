// The list by topic and the answers bar, drawn from the board. The shell's own words and marks come
// first; the agent's and the page's text follow, each in an element of its own.

import type { AnswerMarks, BarRow } from "./answers.ts";
import { el, theirs } from "./dom.ts";
import {
  type Board,
  LIST_STATE_LOOK,
  LIST_STATE_TEXT,
  questionOf,
  statusOf,
  topicsOf,
} from "./model.ts";
import { valueView } from "./value-view.ts";

/** The question list, grouped by topic, each topic with its count of sent answers. */
export const listView = (
  board: Board,
  active: string,
  select: (questionId: string) => void,
  /** The questions the user asked a change for and the agent is still rewriting. */
  changeAsked: ReadonlySet<string> = new Set(),
): readonly HTMLElement[] =>
  topicsOf(board).map((group) => {
    const head = el(
      "h2",
      { "data-shell": "topic-head", class: "as-topic" },
      ...(group.topic === undefined ? ["Questions"] : [theirs(group.topic)]),
      " ",
      el("span", { "data-shell": "topic-count" }, `${group.sent} / ${group.entries.length} sent`),
    );
    const items = group.entries.map((entry) => {
      const button = el("button", {
        type: "button",
        "data-shell": "question",
        class: "as-question",
        "data-question": entry.question.id,
        "data-state": entry.state,
        "aria-current": String(entry.question.id === active),
      });
      button.append(
        el("span", { "data-shell": "question-number" }, `${entry.number}`),
        " ",
        theirs(entry.question.title),
        " ",
        el(
          "span",
          {
            "data-shell": "question-state",
            class: "as-state",
            "data-state": LIST_STATE_LOOK[entry.state],
          },
          LIST_STATE_TEXT[entry.state],
        ),
        ...(entry.summary === undefined
          ? []
          : [" · ", el("span", { "data-shell": "question-summary" }, theirs(entry.summary))]),
        ...(changeAsked.has(entry.question.id)
          ? [
              " ",
              el(
                "span",
                { "data-shell": "question-change", class: "as-state", "data-state": "change" },
                "Change asked · being rewritten",
              ),
            ]
          : []),
      );
      button.addEventListener("click", () => select(entry.question.id));
      return el("li", {}, button);
    });
    return el(
      "section",
      { "data-shell": "topic", "data-topic": group.topic },
      head,
      el("ol", {}, ...items),
    );
  });

export type BarOptions = {
  readonly board: Board;
  readonly rows: readonly BarRow[];
  readonly marks: Pick<AnswerMarks, "marksOf">;
  readonly now: number;
  /** The questions whose value view the user left open. */
  readonly open: ReadonlySet<string>;
  /** The user opened or closed a value view. */
  readonly toggled: (questionId: string, number: number, open: boolean) => void;
};

const ORIGIN_TEXT = {
  plain: "Typed in the shell",
  page: "Produced by the page",
  outdated: "Produced by an earlier version of the page",
} as const;

/** The mark of origin as the look names it (DESIGN.md, section 6). */
const ORIGIN_MARK = { plain: "shell", page: "page", outdated: "earlier" } as const;

/** One line per draft of the questions shown: the marks, the summary, and the value on request. */
export const barView = (options: BarOptions): readonly HTMLElement[] =>
  options.rows.map((row) => {
    const { board, marks, now } = options;
    const draft = statusOf(board, row.questionId)?.draft;
    const question = questionOf(board, row.questionId);
    if (draft === undefined || question === undefined) return el("li");
    const origin = draft.source === "plain" ? "plain" : draft.outdated ? "outdated" : "page";
    const { changedSinceRead, fresh } = marks.marksOf(row.questionId, now);
    const value = valueView(draft.value);
    // The mark of origin and the value view are not optional (threat model, T-4).
    const shellMarks = el(
      "span",
      { "data-shell": "marks", class: "as-answer-marks" },
      el(
        "span",
        {
          "data-shell": "origin",
          class: "as-mark",
          "data-mark": ORIGIN_MARK[origin],
          "data-origin": origin,
        },
        ORIGIN_TEXT[origin],
      ),
    );
    if (changedSinceRead) {
      shellMarks.append(
        el(
          "span",
          { "data-shell": "mark", class: "as-mark", "data-mark": "changed" },
          "changed since you read the value: read it again",
        ),
      );
    } else if (fresh) {
      shellMarks.append(
        el(
          "span",
          { "data-shell": "mark", class: "as-mark", "data-mark": "fresh" },
          "just changed",
        ),
      );
    }
    if (value.found) {
      shellMarks.append(
        el(
          "span",
          { "data-shell": "mark", class: "as-mark as-warn", "data-mark": "hidden-text" },
          "the value holds characters that do not show: they are spelled out in the value",
        ),
      );
    }
    const details = el("details", { "data-shell": "value", class: "as-value" });
    details.open = options.open.has(row.questionId);
    const opener = el("summary", {}, "Value the agent will receive");
    // The user's own click is what says "I have read this one".
    opener.addEventListener("click", () =>
      options.toggled(row.questionId, row.number, !details.open),
    );
    details.append(opener, el("pre", { "data-shell": "value-text" }, value.text));
    return el(
      "li",
      {
        "data-shell": "row",
        class: "as-answer",
        "data-question": row.questionId,
        "data-origin": origin,
      },
      shellMarks,
      el("strong", { "data-shell": "row-title" }, theirs(question.title)),
      el(
        "span",
        {
          "data-shell": "row-summary",
          class: "as-answer-summary",
          ...(draft.summary === "" ? { "data-empty": "" } : {}),
        },
        theirs(draft.summary),
      ),
      details,
    );
  });
