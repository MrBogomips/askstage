// A waiting `collect`: a waiter on ask-core's subscription, raced against the longest wait and the
// request's abort signal, with progress at the contract's interval when the request carries a
// progress token. A wait names a question: it ends on any event of that question in a command, on
// any chat message of the ask (bound to no question, to another one, or a change request: page
// contract 6.6), and on a command whose events change the ask's state from the state the waiter last
// heard; also on the ask closing or being discarded, and on the agent's own change to the
// question; at once when the question is postponed or the ask closed.

import {
  COLLECT_MAX_WAIT_MS,
  COLLECT_PROGRESS_INTERVAL_MS,
  type CollectRequest,
  type CollectResult,
  type QuestionState,
} from "@askstage/contract";
import type { RequestProblem } from "@askstage/contract/validate";
import type { CoreEvent } from "../core/index.ts";
import { failure } from "./diagnostics.ts";
import type { CallContext, ToolCore, ToolDeps } from "./ports.ts";

export type WaitEnd = "event" | "timeout" | "aborted";

type Wait = NonNullable<CollectRequest["wait"]>;

const PROGRESS_MESSAGE = "waiting for the user on the board";

const problemOf = (expected: string, message: string): RequestProblem => ({
  path: "/wait/questionId",
  field: "wait.questionId",
  expected,
  message: `wait.questionId: ${message}`,
});

/** Why a wait cannot name its question: it names a question of an ask that is not discarded. */
export const waitProblem = (core: ToolCore, wait: Wait): RequestProblem | undefined => {
  const { askId, questionId } = wait;
  const value = core.question(askId, questionId);
  if (value.kind === "question" || value.kind === "discarded") return undefined;
  const why = value.kind === "deleted" ? `: "${questionId}" was deleted by an update` : "";
  return problemOf(
    "the ID of a question of that ask",
    `the ask "${askId}" has no question "${questionId}"${why}`,
  );
};

// The waited question's state now, or "gone" once the ask or the question is.
const questionState = (core: ToolCore, wait: Wait): QuestionState | "gone" => {
  const view = core.board(wait.askId);
  if (view === undefined || view.state === "discarded") return "gone";
  return (
    view.status.questions.find((question) => question.id === wait.questionId)?.status ?? "gone"
  );
};

/**
 * Why a wait ends without waiting for an event of its question: the ask is closed, or the
 * question postponed. A discarded ask says so in its state instead.
 */
export const waitedOutcome = (core: ToolCore, wait: Wait): CollectResult["outcome"] => {
  if (core.board(wait.askId)?.state === "closed") return "closed";
  return questionState(core, wait) === "postponed" ? "postponed" : undefined;
};

// The states the waiter last heard: the ask's and the waited question's, as of the wait's start or the
// last event of the ask it heard, an agent change included.
type Heard = { readonly ask: string | undefined; readonly question: string };

const heardNow = (core: ToolCore, wait: Wait): Heard => ({
  ask: core.board(wait.askId)?.state,
  question: questionState(core, wait),
});

// Whether a core event of the ask ends the wait: an event of the question, a chat message or a
// discard in the command, or a command that changed the ask's state from the one last heard; the
// ask closed or discarded; or an agent change that deleted the question or changed its state.
const ends = (core: ToolCore, wait: Wait, heard: Heard, event: CoreEvent): boolean => {
  switch (event.type) {
    case "appended":
      return (
        event.events.some(
          (logged) =>
            logged.type === "discarded" ||
            logged.type === "chat" ||
            ("questionId" in logged && logged.questionId === wait.questionId),
        ) || core.board(wait.askId)?.state !== heard.ask
      );
    case "closed":
    case "discarded":
      return true;
    case "document":
    case "state":
      return questionState(core, wait) !== heard.question;
    default:
      return false;
  }
};

/**
 * Waits until the log gains an event for the question, a chat message of the ask or an event that
 * changes the ask's state, or the ask closes or is discarded, until the longest wait passes, or
 * until the request is aborted.
 * Whatever ends it, it leaves no subscription and no timer behind.
 */
export const waitForQuestion = (
  { core, timers, diagnostics }: ToolDeps,
  wait: Wait,
  context: CallContext,
): Promise<WaitEnd> =>
  new Promise((resolve) => {
    let heard = heardNow(core, wait);
    const cancels: (() => void)[] = [];
    let ended = false;
    const end = (how: WaitEnd) => {
      if (ended) return;
      ended = true;
      for (const cancel of cancels) cancel();
      context.signal.removeEventListener("abort", aborted);
      resolve(how);
    };
    const aborted = () => end("aborted");
    if (context.signal.aborted) {
      end("aborted");
      return;
    }
    context.signal.addEventListener("abort", aborted, { once: true });
    cancels.push(
      core.subscribe((event) => {
        if (event.askId !== wait.askId) return;
        if (ends(core, wait, heard, event)) end("event");
        else heard = heardNow(core, wait);
      }),
    );
    cancels.push(timers.after(COLLECT_MAX_WAIT_MS, () => end("timeout")));
    const { progress } = context;
    if (progress === undefined) return;
    let sent = 0;
    const tick = () => {
      sent += 1;
      progress(sent, PROGRESS_MESSAGE).catch((error: unknown) => {
        diagnostics.write(failure("progress failed", error));
      });
      cancels.push(timers.after(COLLECT_PROGRESS_INTERVAL_MS, tick));
    };
    cancels.push(timers.after(COLLECT_PROGRESS_INTERVAL_MS, tick));
  });
