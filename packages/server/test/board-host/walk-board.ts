// A board over the fake link files, for the tests of what a document names (board protocol 1.4,
// Issue #124): an ask whose one Markdown link `Plan` is `plan.md`, the files given, and a socket.

import { expect } from "bun:test";
import {
  type BoardSocket,
  connectBoard,
  freeRange,
  PLAIN,
  PLAIN_QUESTION,
  startHost,
} from "./helpers.ts";
import { expectHostMessage } from "./protocol-requests.ts";

// The links of the ask: `Plan` is `plan.md`, `Reference` a web address, and `Figures` a file that is
// not Markdown when the project has one.
const walkAsk = (files: Readonly<Record<string, unknown>>) => ({
  askId: PLAIN.askId,
  title: "Order database",
  links: [
    { name: "Plan", file: "plan.md" },
    ...("figures.xlsx" in files ? [{ name: "Figures", file: "figures.xlsx" }] : []),
    { name: "Reference", url: "https://example.com/ref" },
  ],
  questions: [PLAIN_QUESTION],
});

export type Walk = {
  host: ReturnType<typeof startHost>;
  board: BoardSocket;
  keys: Record<string, number>;
  /** Another socket for the same ask. */
  reopen: () => Promise<BoardSocket>;
};

export const withWalk = async (
  files: Readonly<Record<string, string | Uint8Array>>,
  run: (walk: Walk) => Promise<void>,
  options: Parameters<typeof startHost>[0] = {},
) => {
  const host = startHost({ ports: await freeRange(1), linkFiles: files, ...options });
  try {
    const { port, askId, token } = await host.ask(PLAIN.askId, walkAsk(files));
    const board = await connectBoard(port, askId, token);
    const view = host.core.board(askId);
    if (view === undefined || view.state === "discarded") throw new Error("no open board");
    const keys = Object.fromEntries(
      (view.document.links ?? []).map((link) => [link.name, link.key]),
    );
    await run({ host, board, keys, reopen: () => connectBoard(port, askId, token) });
  } finally {
    await host.host.close();
  }
};

/** The next message, which must be a refusal of request `id` for `reason`; its detail is returned. */
export const refusedFor = async (board: BoardSocket, id: number, reason: string) => {
  const reply = expectHostMessage(await board.next());
  expect(reply).toMatchObject({ type: "refused", id, reason });
  return (reply as { detail: string }).detail;
};
