import { describe, expect, test } from "bun:test";
import {
  BOARD_MESSAGE_MAX_BYTES,
  REFUSAL_DETAIL_MAX_CHARS,
  type RefusalReason,
} from "@askstage/contract";
import { MESSAGE_MAX_BYTES } from "../../src/board-host/boards.ts";
import { createBoardHost } from "../../src/board-host/index.ts";
import type { ShellCommandOutcome } from "../../src/core/index.ts";
import { fakeHostCore, plainView, REFUSING } from "./fake-core.ts";
import { connectBoard, freeRange, PLAIN, version } from "./helpers.ts";
import { answered, draft, expectHostMessage, send, shell } from "./protocol-requests.ts";
import { TEST_SHELL } from "./test-shell.ts";

// The shell's requests around a fake ask-core: each reaches the core as the page sent it, and is
// answered by `done` or by the core's refusal naming its `id`, then the state; a request the
// schema refuses never reaches the core, and echoes its `id` when it carried a valid one.

const { askId, token, questionId } = PLAIN;

// A board host around a fake core, with one plain ask and the commands it was given.
const fakeHost = async (outcome: ShellCommandOutcome | (() => ShellCommandOutcome) = REFUSING) => {
  const fake = fakeHostCore({ command: outcome });
  const reported: unknown[] = [];
  const host = createBoardHost({
    core: () => fake.core,
    shell: TEST_SHELL,
    report: (error) => reported.push(error),
    ports: await freeRange(1),
    token: () => token,
  });
  const link = new URL(await host.address.link(askId));
  const port = Number(link.port);
  const socket = await connectBoard(port, askId, token);
  return { host, socket, fake, reported, port };
};

// What ask-core answers a command it applied with no event.
const APPLIED: ShellCommandOutcome = { ok: true, groups: [] };

describe("requests reach the core as the page sent them", () => {
  test("a draft's value is opaque, with its page and summary when it has them", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      const value = { nested: [1, { two: null }], text: "é", flag: false };
      const page = { file: ".askstage/pages/delivery.html", rev: 3 };
      await socket.send(draft(1, { value, page, summary: "A summary", wording: 2 }));
      await answered(socket);
      await socket.send(draft(2, { value: null, summary: undefined }));
      await answered(socket);
      expect(fake.commands()).toEqual([
        { kind: "draft", questionId, wording: 2, page, value, summary: "A summary" },
        { kind: "draft", questionId, wording: 1, value: null },
      ]);
    } finally {
      await host.close();
    }
  });

  test("a send, a postpone, a decline, a chat and a close become the core's commands", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      const requests = [
        send(1, 4),
        shell("postpone", 2, { questionId }),
        shell("decline", 3, { questionId, reason: "Not now" }),
        shell("decline", 4, { questionId }),
        shell("chat", 5, { text: "Why?" }),
        shell("chat", 6, { text: "Ask it differently", questionId, change: true }),
      ];
      for (const request of requests) {
        await socket.send(request);
        expect((await answered(socket)).reply).toEqual({ version, type: "done", id: request.id });
      }
      await socket.send(shell("close", 7));
      await answered(socket);
      expect(fake.commands()).toEqual([
        { kind: "send", answers: [{ questionId, draft: 4 }] },
        { kind: "postpone", questionId },
        { kind: "decline", questionId, reason: "Not now" },
        { kind: "decline", questionId },
        { kind: "chat", text: "Why?" },
        { kind: "chat", text: "Ask it differently", questionId, change: true },
        { kind: "close" },
      ]);
    } finally {
      await host.close();
    }
  });

  test("a postpone and a decline that name wordings reach the core with them, whole", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      const questions = [
        { questionId, wording: 3 },
        { questionId: "other", wording: 1 },
      ];
      for (const request of [
        shell("postpone", 1, { questions }),
        shell("decline", 2, { questions, reason: "Not now" }),
      ]) {
        await socket.send(request);
        expect((await answered(socket)).reply).toEqual({ version, type: "done", id: request.id });
      }
      expect(fake.commands()).toEqual([
        { kind: "postpone", questions },
        { kind: "decline", questions, reason: "Not now" },
      ]);
    } finally {
      await host.close();
    }
  });

  test("a preferences request reaches the core as its set, never as a shell command, and the core read the file as the board connected", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      expect(fake.calls).toContainEqual(["loadPreferences"]);
      await socket.send(shell("preferences", 5, { set: { mode: "dark", widths: { chat: 360 } } }));
      expect((await answered(socket)).reply).toEqual({ version, type: "done", id: 5 });
      expect(fake.calls).toContainEqual([
        "setPreferences",
        { mode: "dark", widths: { chat: 360 } },
      ]);
      expect(fake.commands()).toEqual([]);
    } finally {
      await host.close();
    }
  });

  test("a Send the core applied is done naming the questions it handed over", async () => {
    const { host, socket } = await fakeHost({ ok: true, groups: [], sent: [questionId] });
    try {
      await socket.send(send(9, 1));
      expect((await answered(socket)).reply).toEqual({
        version,
        type: "done",
        id: 9,
        sent: [questionId],
      });
    } finally {
      await host.close();
    }
  });

  test("each refusal of the core names the request's id, its reason and detail, then the state follows", async () => {
    const reasons: RefusalReason[] = [
      "unknown-question",
      "locked",
      "closed",
      "outdated-question",
      "outdated-page",
      "summary",
      "not-json",
      "too-deep",
      "too-large",
      "value",
      "no-draft",
      "stale",
      "repeated",
      "text",
      "reason",
      "change-needs-question",
    ];
    let current: RefusalReason = "locked";
    const { host, socket } = await fakeHost(() => ({
      ok: false,
      refusal: current,
      detail: `the core says ${current}`,
    }));
    try {
      for (const [at, reason] of reasons.entries()) {
        current = reason;
        await socket.send(draft(at + 1));
        expect(expectHostMessage(await socket.next())).toEqual({
          version,
          type: "refused",
          id: at + 1,
          reason,
          detail: `the core says ${reason}`,
        });
        expect(await socket.next()).toEqual({ version, type: "state", ...plainView.status });
      }
    } finally {
      await host.close();
    }
  });

  test("the core not holding the ask is told to the page as closed", async () => {
    const { host, socket } = await fakeHost({
      ok: false,
      refusal: "closed",
      detail: "the ask is not one of this session",
    });
    try {
      await socket.send(shell("postpone", 3, { questionId }));
      expect(await socket.next()).toMatchObject({
        type: "refused",
        id: 3,
        reason: "closed",
        detail: "the ask is not one of this session",
      });
    } finally {
      await host.close();
    }
  });

  test("F7: a read and an open of a link the core does not hold are refused as unknown-link, and are no command of the ask", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      await socket.send(shell("read", 4, { key: 1 }));
      expect(await socket.next()).toMatchObject({ type: "refused", id: 4, reason: "unknown-link" });
      await socket.send(shell("open", 5, { key: 1 }));
      expect(await socket.next()).toMatchObject({ type: "refused", id: 5, reason: "unknown-link" });
      await socket.send(shell("read", 6, { key: 1, via: ["risks.md"] }));
      expect(await socket.next()).toMatchObject({ type: "refused", id: 6, reason: "unknown-link" });
      await socket.send(shell("picture", 7, { key: 1, target: "img/flow.png" }));
      expect(await socket.next()).toMatchObject({ type: "refused", id: 7, reason: "unknown-link" });
      expect(fake.commands()).toEqual([]);
    } finally {
      await host.close();
    }
  });

  test("an applied request is answered by done, the state and, for a close, closed: once each, though the core announced them while applying it", async () => {
    const { host, socket, fake } = await fakeHost(APPLIED);
    try {
      const event = {
        cursor: "k3x9.1",
        type: "postponed",
        questionId,
        who: "Paola Greco",
        when: "2026-10-31T14:00:00Z",
      } as const;
      const core = fake.core as { shellCommand: typeof fake.core.shellCommand };
      core.shellCommand = (id, command) => {
        fake.calls.push(["shellCommand", id, command]);
        // The core announces what it appended, the state and the close while it applies the command.
        fake.emit({ type: "appended", askId: id, events: [event] });
        fake.emit({ type: "state", askId: id });
        if (command.kind === "close") fake.emit({ type: "closed", askId: id, reason: "user" });
        return { ok: true, groups: [[event]] };
      };
      await socket.send(shell("postpone", 1, { questionId }));
      expect(await socket.next()).toEqual({ version, type: "done", id: 1 });
      expect(await socket.next()).toMatchObject({ type: "state" });
      await Bun.sleep(30);
      expect(socket.pending).toEqual([]);
      await socket.send(shell("close", 2));
      expect(await socket.next()).toEqual({ version, type: "done", id: 2 });
      expect(await socket.next()).toMatchObject({ type: "state" });
      expect(await socket.next()).toEqual({ version, type: "closed", by: "user" });
      await Bun.sleep(30);
      expect(socket.pending).toEqual([]);
    } finally {
      await host.close();
    }
  });
});

describe("refusals on an accepted socket leave it open and the ask unchanged", () => {
  // What is sent, the reason of its refusal, and the id it echoes: a valid one it carried, if any.
  const cases: [string, unknown, string, number | undefined][] = [
    ["a second connect", { version, type: "connect", token }, "schema", undefined],
    ["a request of another major", { ...draft(4), version: "2.0" }, "version", 4],
    ["a request without a version", { type: "draft", id: 4 }, "version", 4],
    ["a message that is not an object", [draft(1)], "schema", undefined],
    ["an unknown field", { ...draft(5), recommended: true }, "schema", 5],
    ["a draft without its value", { ...draft(6), value: undefined }, "schema", 6],
    ["a wording of zero", draft(7, { wording: 0 }), "schema", 7],
    ["a summary over its limit", draft(8, { summary: "s".repeat(201) }), "schema", 8],
    ["a Send of no answers", shell("send", 9, { answers: [] }), "schema", 9],
    [
      "a decline with an empty reason",
      shell("decline", 10, { questionId, reason: "" }),
      "schema",
      10,
    ],
    ["a chat with an empty text", shell("chat", 11, { text: "" }), "schema", 11],
    ["a ticket with an empty file", shell("ticket", 12, { file: "" }), "schema", 12],
    ["a request without an id", { version, type: "postpone", questionId }, "schema", undefined],
    ["an id of zero", shell("postpone", 0, { questionId }), "schema", undefined],
    ["a fractional id", shell("postpone", 1.5, { questionId }), "schema", undefined],
    ["an id as text", { ...shell("postpone", 1, { questionId }), id: "1" }, "schema", undefined],
    ["a type only the host sends", shell("state", 3), "schema", 3],
    ["an inherited name as the type", { version, type: "constructor" }, "schema", undefined],
  ];
  for (const [what, message, reason, id] of cases) {
    test(`${what} is refused with reason ${reason}${id === undefined ? ", naming no id" : ", echoing its id"}`, async () => {
      const { host, socket, fake } = await fakeHost();
      try {
        await socket.send(message);
        const refusal = expectHostMessage(await socket.next());
        expect(refusal).toMatchObject({ version, type: "refused", reason });
        if (id === undefined) expect(refusal).not.toHaveProperty("id");
        else expect(refusal).toMatchObject({ id });
        // No state follows a refusal the core never saw.
        await socket.send({ version, type: "connect", token });
        expect(await socket.next()).toMatchObject({ type: "refused", reason: "schema" });
        expect(fake.commands()).toEqual([]);
      } finally {
        await host.close();
      }
    });
  }

  test("text that is not JSON, and a binary frame, are refused with reason schema", async () => {
    const { host, socket } = await fakeHost();
    try {
      socket.socket.send("{not json");
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "schema" });
      socket.socket.send(Buffer.from(JSON.stringify(draft(1))), { binary: true });
      expect(await socket.next()).toMatchObject({ type: "refused", reason: "schema" });
    } finally {
      await host.close();
    }
  });

  test("a refusal's detail is cut to the contract's limit", async () => {
    const { host, socket } = await fakeHost();
    try {
      await socket.send({ version, type: "x".repeat(5_000) });
      const refusal = (await socket.next()) as { detail: string };
      expect(Array.from(refusal.detail).length).toBeLessThanOrEqual(REFUSAL_DETAIL_MAX_CHARS);
      expectHostMessage(refusal);
    } finally {
      await host.close();
    }
  });

  test("a message over the payload limit closes the socket, appending nothing", async () => {
    const { host, socket, fake } = await fakeHost();
    try {
      await socket.send(draft(1, { value: "x".repeat(MESSAGE_MAX_BYTES) }));
      expect(await socket.closed()).toBe(1009);
      expect(fake.commands()).toEqual([]);
    } finally {
      await host.close();
    }
  });

  test("the host's limit is the contract's", () => {
    expect(MESSAGE_MAX_BYTES).toBe(BOARD_MESSAGE_MAX_BYTES);
  });

  test("a message of exactly the limit is read, answered by the core, with the socket open", async () => {
    const { host, socket, fake } = await fakeHost();
    try {
      const bytes = (value: string) => Buffer.byteLength(JSON.stringify(draft(1, { value })));
      const message = draft(1, { value: "x".repeat(BOARD_MESSAGE_MAX_BYTES - bytes("")) });
      expect(Buffer.byteLength(JSON.stringify(message))).toBe(BOARD_MESSAGE_MAX_BYTES);
      await socket.send(message);
      // Read: it reached the core, which refused it; never closed as too big.
      expect(await socket.next()).toMatchObject({ version, type: "refused", id: 1 });
      expect(await socket.next()).toMatchObject({ type: "state" });
      expect(fake.commands()).toHaveLength(1);
      await socket.send(draft(2));
      expect(await socket.next()).toMatchObject({ type: "refused", id: 2 });
      expect(fake.commands()).toHaveLength(2);
    } finally {
      await host.close();
    }
  });
});
