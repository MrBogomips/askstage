import { describe, expect, test } from "bun:test";
import { connect, depsWith, EPOCH, fakeCore } from "./helpers.ts";

// A notice for the agent (Issue #14, a replayed launch link) rides on the next tool result, whatever
// the tool, as a text block of its own after the result's own content, once.

const NOTICE = 'Askstage notice: the launch link of the board of ask "a" was used twice.';

const noticingCore = (pending: string[]) => ({
  ...fakeCore(),
  takeNotices: () => pending.splice(0),
});

const texts = (result: unknown): readonly string[] =>
  ((result as { content: { type: string; text?: string }[] }).content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "");

describe("a notice for the agent", () => {
  test("comes after the next result's own content, once", async () => {
    const { deps } = depsWith(noticingCore([NOTICE]));
    const { client, close } = await connect(deps);
    const args = { asks: [{ askId: "a", after: `${EPOCH}.0` }] };
    const first = texts(await client.callTool({ name: "collect", arguments: args }));
    expect(first.length).toBeGreaterThan(1);
    expect(first.at(-1)).toBe(NOTICE);
    expect(first.slice(0, -1).join("\n")).not.toContain(NOTICE);
    const second = texts(await client.callTool({ name: "collect", arguments: args }));
    expect(second).not.toContain(NOTICE);
    await close();
  });

  test("rides on a refused call too", async () => {
    const { deps } = depsWith(noticingCore([NOTICE]));
    const { client, close } = await connect(deps);
    const result = await client.callTool({ name: "collect", arguments: { asks: [] } });
    expect(result.isError).toBe(true);
    expect(texts(result).at(-1)).toBe(NOTICE);
    await close();
  });

  test("asks the core for the notices of the call's own tool_use_id", async () => {
    const asked: (string | undefined)[] = [];
    const core = {
      ...fakeCore(),
      takeNotices: (toolUseId?: string) => {
        asked.push(toolUseId);
        return [];
      },
    };
    const { deps } = depsWith(core);
    const { client, close } = await connect(deps);
    const args = { asks: [{ askId: "a", after: `${EPOCH}.0` }] };
    await client.callTool({
      name: "collect",
      arguments: args,
      _meta: { "claudecode/toolUseId": "t-1" },
    });
    await client.callTool({ name: "collect", arguments: args });
    expect(asked).toEqual(["t-1", undefined]);
    await close();
  });
});
