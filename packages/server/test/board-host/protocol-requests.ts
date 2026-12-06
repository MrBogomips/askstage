// The shell's requests as a board page sends them, and the checks of what answers them, shared by
// the board-protocol tests.

import { expect } from "bun:test";
import { validateBoardMessage } from "@askstage/contract/validate";
import { type BoardSocket, PLAIN, plainValue, version } from "./helpers.ts";

const { questionId } = PLAIN;

/** A request of the shell: its type, its `id` and its fields. */
export const shell = (type: string, id: number, fields: object = {}) => ({
  version,
  type,
  id,
  ...fields,
});

/** A draft of the plain question at its first wording: PostgreSQL unless `fields` say otherwise. */
export const draft = (id: number, fields: object = {}) =>
  shell("draft", id, {
    questionId,
    wording: 1,
    value: plainValue("postgres"),
    summary: "PostgreSQL",
    ...fields,
  });

/** A Send of the plain question's draft `number`. */
export const send = (id: number, number: number) =>
  shell("send", id, { answers: [{ questionId, draft: number }] });

// Every message the host sends is one the board protocol accepts.
export const expectHostMessage = (message: unknown) => {
  expect(validateBoardMessage("toPage", message).ok).toBe(true);
  return message;
};

export type StateOf = {
  version: string;
  type: string;
  state: string;
  questions: Record<string, unknown>[];
  thread: Record<string, unknown>[];
};

export const nextState = async (board: BoardSocket): Promise<StateOf> => {
  const message = (await board.next()) as StateOf;
  expect(message.type).toBe("state");
  expectHostMessage(message);
  return message;
};

// The answer to a request, checked against the protocol, then the state that follows it.
export const answered = async (board: BoardSocket) => {
  const reply = expectHostMessage(await board.next());
  return { reply, state: await nextState(board) };
};
