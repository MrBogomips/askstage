// What the shell knows of the ask, as the session process last told it, and what it derives from it:
// the list by topic with each question's state, the page or plain form a question is answered in,
// the rows of the review, and the `state` a page receives. Pure.

import type {
  BoardDocument,
  BoardPage,
  BoardQuestion,
  QuestionStatusView,
  StateMessage,
  StateQuestion,
} from "@askstage/contract";
import type { BarRow } from "./answers.ts";

/** The board's state without its envelope. */
export type BoardState = Omit<StateMessage, "version" | "type">;

export type Board = { readonly document: BoardDocument; readonly state: BoardState };

/** A question's state as the list shows it (EXPERIENCE.md, section 2). */
export type ListState = "open" | "ready" | "sent" | "postponed" | "declined" | "not-answered";

export const LIST_STATE_TEXT: Readonly<Record<ListState, string>> = {
  open: "Open",
  ready: "Ready to send",
  sent: "Sent",
  postponed: "Postponed",
  declined: "Declined",
  "not-answered": "Not answered",
};

/** The list state as the look names it (DESIGN.md, section 6). */
export const LIST_STATE_LOOK: Readonly<Record<ListState, string>> = {
  open: "unanswered",
  ready: "ready",
  sent: "sent",
  postponed: "postponed",
  declined: "declined",
  "not-answered": "unanswered",
};

export const statusOf = (board: Board, questionId: string): QuestionStatusView | undefined =>
  board.state.questions.find((question) => question.id === questionId);

export const listStateOf = (board: Board, questionId: string): ListState => {
  const status = statusOf(board, questionId);
  switch (status?.status) {
    case "answered":
      return "sent";
    case "declined":
      return "declined";
    default:
      if (board.state.closed !== undefined) return "not-answered";
      if (status?.draft !== undefined) return "ready";
      return status?.status === "postponed" ? "postponed" : "open";
  }
};

export type ListEntry = {
  readonly number: number;
  readonly question: BoardQuestion;
  readonly state: ListState;
  /** The sent answer's summary. */
  readonly summary?: string;
  /** A ready answer the page changed after the user read its value: "Ready · changed". */
  readonly changed?: true;
};

export type TopicGroup = {
  /** The agent's topic; none for the questions it gave no topic. */
  readonly topic?: string;
  readonly entries: readonly ListEntry[];
  readonly sent: number;
};

/** The questions in the ask's order, numbered, grouped by topic in the order topics first appear. */
export const topicsOf = (
  board: Board,
  /** The questions whose answer changed after the user read its value (`AnswerMarks.changedAmong`). */
  changed: ReadonlySet<string> = new Set(),
): readonly TopicGroup[] => {
  const groups = new Map<string | undefined, ListEntry[]>();
  board.document.questions.forEach((question, index) => {
    const state = listStateOf(board, question.id);
    const summary = statusOf(board, question.id)?.answer?.summary;
    const entry: ListEntry = {
      number: index + 1,
      question,
      state,
      ...(state === "sent" && summary !== undefined ? { summary } : {}),
      ...(state === "ready" && changed.has(question.id) ? { changed: true as const } : {}),
    };
    groups.set(question.topic, [...(groups.get(question.topic) ?? []), entry]);
  });
  return [...groups].map(([topic, entries]) => ({
    ...(topic === undefined ? {} : { topic }),
    entries,
    sent: entries.filter((entry) => entry.state === "sent").length,
  }));
};

/** A question's number in the ask's order, from 1: the one the list shows. */
export const numberOf = (board: Board, questionId: string): number =>
  board.document.questions.findIndex((question) => question.id === questionId) + 1;

export const pageOf = (board: Board, questionId: string): BoardPage | undefined =>
  board.document.pages.find((page) => page.questions.includes(questionId));

export const questionOf = (board: Board, questionId: string): BoardQuestion | undefined =>
  board.document.questions.find((question) => question.id === questionId);

/** Whether the user can still answer a question: neither sent nor declined, and the ask open. */
export const isOpenToAnswer = (board: Board, questionId: string): boolean => {
  const status = statusOf(board, questionId)?.status;
  return board.state.closed === undefined && status !== "answered" && status !== "declined";
};

/** The questions shown together with `questionId`: its page's, or itself alone in the plain form. */
export const shownWith = (board: Board, questionId: string): readonly string[] =>
  pageOf(board, questionId)?.questions ?? [questionId];

/** The rows of the review: the drafts of the questions shown, in the ask's order. */
export const barRowsOf = (board: Board, shown: readonly string[]): readonly BarRow[] =>
  board.document.questions.flatMap((question) => {
    const draft = shown.includes(question.id) ? statusOf(board, question.id)?.draft : undefined;
    return draft === undefined
      ? []
      : [{ questionId: question.id, number: draft.number, source: draft.source }];
  });

/** Every unsent answer of the board, in the ask's order. */
export const allRowsOf = (board: Board): readonly BarRow[] =>
  barRowsOf(
    board,
    board.document.questions.map((question) => question.id),
  );

export type PageTheme = {
  readonly mode: "dark" | "light";
  readonly tokens: Readonly<Record<string, string>>;
};

/** Who closed, as a page is told: a subagent's end reads as the agent's. */
export const pageClosedOf = (
  board: Board,
): { readonly by: "user" | "agent"; readonly reason?: string } | null => {
  const closed = board.state.closed;
  if (closed === undefined) return null;
  return {
    by: closed.by === "user" ? "user" : "agent",
    ...(closed.reason === undefined ? {} : { reason: closed.reason }),
  };
};

/**
 * The `state` a page receives (page contract, section 5.3): its own questions and nothing else
 * [D1], the answer the shell holds for each (sent, or the draft), the selection when it is one of
 * them, the theme and the closing.
 */
export const pageStateOf = (
  board: Board,
  page: BoardPage,
  active: string | undefined,
  theme: PageTheme,
) => {
  const questions: StateQuestion[] = board.document.questions
    .filter((question) => page.questions.includes(question.id))
    .map((question) => {
      const status = statusOf(board, question.id);
      const answer =
        status?.answer === undefined
          ? status?.draft === undefined
            ? undefined
            : { value: status.draft.value, summary: status.draft.summary, sent: false }
          : { value: status.answer.value, summary: status.answer.summary, sent: true };
      return {
        id: question.id,
        title: question.title,
        ...(question.topic === undefined ? {} : { topic: question.topic }),
        status: status?.status ?? "open",
        ...(answer === undefined ? {} : { answer }),
      };
    });
  return {
    askstage: 1,
    type: "state",
    questions,
    active: active !== undefined && page.questions.includes(active) ? active : null,
    theme,
    closed: pageClosedOf(board),
  } as const;
};
