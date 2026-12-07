// The demo's made-up session: a board of five questions and the few requests the shell makes of a
// session process, answered in the plainest way. The shell's own modules draw what it holds, so the
// demo shows what the shell shows and cannot drift from it by hand.
//
// NOT A MODEL FOR THE SHELL: a real session process is a different program (docs/page-contract.md).

import { BOARD_PROTOCOL_VERSION, DEFAULT_PREFERENCES } from "@askstage/contract";
import type { Reply, Request } from "../src/shell/connection.ts";
import type { Board, BoardState } from "../src/shell/model.ts";

const WHEN = "2026-12-07T10:00:00.000Z";
type Status = BoardState["questions"][number];
type Thread = BoardState["thread"][number];

const THREAD: readonly Thread[] = [
  {
    from: "user",
    when: WHEN,
    questionId: "q4",
    change: true,
    read: true,
    cursor: "c1",
    text: "Group the priorities by component, the flat list is too long.",
  },
  {
    from: "agent",
    when: WHEN,
    to: "c1",
    text: "Doing it now: three groups, drag within a group. The page reloads when it is ready.",
  },
  {
    from: "user",
    when: WHEN,
    read: true,
    cursor: "c2",
    text: "Put guarantee and retries on one page, they depend on each other.",
  },
  {
    from: "agent",
    when: WHEN,
    to: "c2",
    text: "Done: questions 1 and 2 share a page now. Move the slider to see what each choice costs.",
  },
];

/** The ask as the agent declared it: two topics on one page, one sent, one with a change asked. */
const document_: Board["document"] = {
  askId: "demo",
  title: "Notification service · requirements review",
  agentName: "Agent",
  questions: [
    { id: "q1", wording: 1, title: "Delivery guarantee", topic: "Delivery" },
    { id: "q2", wording: 1, title: "Retry policy", topic: "Delivery" },
    { id: "q3", wording: 1, title: "Retention by data class", topic: "Data" },
    { id: "q4", wording: 1, title: "Requirement priorities", topic: "Planning" },
    {
      id: "q5",
      wording: 1,
      title: "Rollout order",
      topic: "Planning",
      plain: {
        text: "In which order should the three regions get the new notification service?",
        options: [
          {
            id: "small",
            label: "Smallest region first",
            description: "Lowest risk; the slowest to full coverage.",
            recommended: true,
          },
          {
            id: "large",
            label: "Largest region first",
            description: "Most load on day one; problems show at once.",
          },
          {
            id: "all",
            label: "All three together",
            description: "One cut-over; no partial state to support.",
          },
        ],
        free: true,
      },
    },
  ],
  pages: [
    { file: "pages/delivery.html", rev: 2, questions: ["q1", "q2"] },
    { file: "pages/retention.html", rev: 1, questions: ["q3"] },
    { file: "pages/priorities.html", rev: 3, questions: ["q4"] },
  ],
};

const draft = (number: number, summary: string): Status["draft"] => ({
  number,
  value: summary,
  summary,
  source: "page",
});

const OPENING: readonly Status[] = [
  { id: "q1", status: "open", draft: draft(1, "At least once") },
  { id: "q2", status: "open", draft: draft(2, "Exponential from 1 s, 5 attempts") },
  {
    id: "q3",
    status: "answered",
    answer: {
      value: "30 days",
      summary: "30 days, 7 for payloads",
      source: "page",
      delivered: true,
    },
  },
  { id: "q4", status: "open" },
  { id: "q5", status: "postponed" },
];

const opening = (): BoardState => ({
  state: "partly-answered",
  questions: OPENING,
  thread: THREAD,
  activity: "rewriting the page of question 4",
  preferences: DEFAULT_PREFERENCES,
  agent: "working",
  startedAt: WHEN,
});

const done = (): Reply => ({ version: BOARD_PROTOCOL_VERSION, type: "done", id: 0 });

/** What the demo's agent said when it closed. */
export const CLOSING_REASON = "I have what I need to write the requirements.";

export class DemoSession {
  board: Board = { document: document_, state: opening() };
  /** The questions the user asked a change for: the list marks them until the page is rewritten. */
  readonly changeAsked = new Set<string>(["q4"]);
  readonly #changed: () => void;

  constructor(changed: () => void) {
    this.#changed = changed;
  }

  #set(patch: Partial<BoardState>): void {
    this.board = { ...this.board, state: { ...this.board.state, ...patch } };
    this.#changed();
  }

  /** What a page or the plain form handed over: the draft of a question, or none. */
  draft(questionId: string, summary: string | undefined): void {
    const number = this.board.document.questions.findIndex((q) => q.id === questionId) + 1;
    this.#set({
      questions: this.board.state.questions.map((status) =>
        status.id !== questionId
          ? status
          : {
              id: status.id,
              status: status.status === "answered" ? "answered" : "open",
              ...(status.answer ? { answer: status.answer } : {}),
              ...(summary === undefined ? {} : { draft: draft(number, summary) }),
            },
      ),
    });
  }

  /** The agent closes with its reason, and two drafts go unsent. */
  agentCloses(): void {
    this.#set({
      state: "closed",
      agent: "waiting",
      activity: "",
      closed: { by: "agent", reason: CLOSING_REASON, discardedDrafts: this.#drafts().length },
      thread: [
        ...this.board.state.thread,
        { from: "agent", when: WHEN, closing: true, text: CLOSING_REASON },
      ],
    });
  }

  /** The session is open again (the demo's own replay). */
  reopen(): void {
    this.board = { document: document_, state: opening() };
    this.#changed();
  }

  #drafts(): readonly string[] {
    return this.board.state.questions.filter((q) => q.draft !== undefined).map((q) => q.id);
  }

  /** What the shell asks of a session process, answered at once. */
  request = async (request: Request): Promise<Reply> => {
    if (request.type === "send") {
      const sent = new Set(request.answers.map((answer) => answer.questionId));
      this.#set({
        questions: this.board.state.questions.map((status) =>
          sent.has(status.id) && status.draft !== undefined
            ? {
                id: status.id,
                status: "answered",
                answer: {
                  value: status.draft.value,
                  summary: status.draft.summary,
                  source: status.draft.source,
                  delivered: false,
                },
              }
            : status,
        ),
      });
    } else if (request.type === "chat") {
      this.#set({
        thread: [
          ...this.board.state.thread,
          {
            from: "user",
            when: WHEN,
            read: false,
            cursor: `c${this.board.state.thread.length}`,
            text: request.text,
            ...(request.questionId ? { questionId: request.questionId } : {}),
            ...(request.change ? { change: true as const } : {}),
          },
        ],
      });
      if (request.change === true && request.questionId !== undefined)
        this.changeAsked.add(request.questionId);
    } else if (request.type === "postpone" || request.type === "decline") {
      const ids = new Set((request.questions ?? []).map((target) => target.questionId));
      if (request.questionId !== undefined) ids.add(request.questionId);
      const status = request.type === "postpone" ? "postponed" : "declined";
      this.#set({
        questions: this.board.state.questions.map((q) =>
          ids.has(q.id) && q.status !== "answered" ? { id: q.id, status } : q,
        ),
      });
    } else if (request.type === "close") {
      this.#set({
        state: "closed",
        agent: "waiting",
        activity: "",
        closed: { by: "user", discardedDrafts: this.#drafts().length },
      });
    }
    return done();
  };
}
