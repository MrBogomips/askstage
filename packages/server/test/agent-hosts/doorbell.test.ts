import { describe, expect, test } from "bun:test";
import { createDoorbell, RING_AGAIN_MS } from "../../src/agent-hosts/doorbell.ts";
import { codexProgram, codexThread, hostOf, rootFolder } from "../../src/agent-hosts/identify.ts";
import type { AskOverview, CoreEvent } from "../../src/core/index.ts";

const chat = (seq: number) => ({ type: "chat", cursor: `epoch000.${seq}` });

const setup = (repeats: boolean) => {
  let listener: (event: CoreEvent) => void = () => undefined;
  let unreceived: unknown[] = [];
  let time = 0;
  const due: (() => void)[] = [];
  const rung: [string, number][] = [];
  const bell = createDoorbell({
    core: {
      subscribe: (hear) => {
        listener = hear;
        return () => undefined;
      },
      overview: () => [{ askId: "a", unreceived, cursor: "epoch000.9" } as unknown as AskOverview],
    },
    ring: (askId, seq) => rung.push([askId, seq]),
    repeats,
    now: () => time,
    after: (_ms, run) => {
      due.push(run);
      return () => undefined;
    },
  });
  bell.watch("a");
  return {
    rung,
    write: (seq: number) => {
      unreceived = [...unreceived, chat(seq)];
      listener({ type: "appended", askId: "a", events: [chat(seq)] } as unknown as CoreEvent);
    },
    end: () => {
      const event = { type: "discarded", reason: "session-exit", cursor: "epoch000.9" };
      unreceived = [event];
      listener({ type: "appended", askId: "a", events: [event] } as unknown as CoreEvent);
    },
    collect: () => {
      unreceived = [];
      listener({ type: "received", askId: "a", cursor: "epoch000.9" });
    },
    pass: (ms: number) => {
      time += ms;
    },
    run: () => {
      for (const one of due.splice(0)) one();
    },
  };
};

describe("the doorbell", () => {
  test("rings once for what comes together, and not for what a waiting collect took", () => {
    const { rung, write, collect, run } = setup(false);
    write(1);
    write(2);
    run();
    expect(rung).toEqual([["a", 2]]);
    collect();
    write(3);
    collect();
    run();
    expect(rung).toHaveLength(1);
  });

  test("a bell not answered is not repeated within the minute, and rings again after it", () => {
    const { rung, write, run, pass } = setup(false);
    write(1);
    run();
    write(2);
    run();
    expect(rung).toHaveLength(1);
    pass(RING_AGAIN_MS);
    write(3);
    run();
    expect(rung).toHaveLength(2);
  });

  test("the session's own end rings nobody", () => {
    const { rung, end, run } = setup(true);
    end();
    run();
    expect(rung).toEqual([]);
  });
});

describe("what a call says", () => {
  test("a field of another shape is read as absent", () => {
    expect(hostOf("claude-code")).toBeUndefined();
    expect(hostOf("constructor")).toBeUndefined();
    expect(codexThread({ threadId: "--remote" })).toBeUndefined();
    expect(codexProgram({ "codex/sandbox-launcher": { codexExecutable: "codex" } })).toBe(
      undefined,
    );
    expect(rootFolder({ roots: [{ uri: "https://example.com/" }] })).toBeUndefined();
    expect(rootFolder({ roots: [] })).toBeUndefined();
  });
});
