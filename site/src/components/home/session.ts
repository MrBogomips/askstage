// The session of the page: what each question holds, and the events the agent would get. The build writes the session of
// the opening settings with it, and the reader's hand moves it.
import type { QuestionId } from "./text";

export type State = "open" | "ready" | "postponed" | "declined" | "sent";

export interface Answer {
  readonly value: unknown;
  readonly summary: string;
}

/** An event as `collect` returns it, without the cursor, who, when and the page's revision. */
export type SessionEvent =
  | { readonly type: "answer"; readonly questionId: QuestionId; readonly value: unknown; readonly summary: string; readonly source: "page" }
  | { readonly type: "postponed" | "declined"; readonly questionId: QuestionId };

export const answerEvent = (questionId: QuestionId, { value, summary }: Answer): SessionEvent => ({ type: "answer", questionId, value, summary, source: "page" });

/** One event a line, so that each reads whole. */
export const eventsText = (events: readonly SessionEvent[]): string =>
  events.map((event) => {
    const fields = Object.entries(event).map(([name, value]) => `  "${name}": ${JSON.stringify(value).replaceAll('":', '": ').replaceAll(',"', ', "')}`);
    return `{\n${fields.join(",\n")}\n}`;
  }).join(",\n");
