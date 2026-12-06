import { describe, expect, test } from "bun:test";
import { SERVER_INSTRUCTIONS, TOOL_DEFINITIONS, type ToolDefinition } from "@askstage/contract";
import { toolInputProblems } from "@askstage/contract/validate";
import { listingProblems, SERVER_NAME } from "../../src/mcp-tools/index.ts";
import { connect, depsWith, fakeCore, textOf } from "./helpers.ts";

const FULL_NAME = (tool: string) => `mcp__plugin_askstage_askstage__${tool}`;
const LIMIT = 4_096;

describe("the tool list", () => {
  test("is exactly ask, update, collect, fetch and snapshot, as the contract defines them", async () => {
    const { client, close } = await connect(depsWith(fakeCore()).deps);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "ask",
      "update",
      "collect",
      "fetch",
      "snapshot",
    ]);
    expect(tools).toEqual(TOOL_DEFINITIONS as never);
    expect(await client.listTools()).toEqual({ tools } as never);
    await close();
  });

  test("each description and the instructions are within 4,096 characters, each full name 128", () => {
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.description.length).toBeLessThanOrEqual(LIMIT);
      expect(FULL_NAME(tool.name).length).toBeLessThanOrEqual(128);
    }
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(LIMIT);
    expect(listingProblems(TOOL_DEFINITIONS, SERVER_INSTRUCTIONS)).toEqual([]);
    expect(toolInputProblems(TOOL_DEFINITIONS)).toEqual([]);
  });

  test("a definition or instructions that grow too long fail the check", () => {
    const [ask] = TOOL_DEFINITIONS as [ToolDefinition];
    const long = { ...ask, name: "a".repeat(98), description: "x".repeat(LIMIT + 1) };
    expect(listingProblems([long], "y".repeat(LIMIT + 1))).toEqual([
      `the description of ${long.name} has ${LIMIT + 1} characters, more than ${LIMIT}`,
      `the full name ${FULL_NAME(long.name)} has 129 characters, more than 128`,
      `the server instructions have ${LIMIT + 1} characters, more than ${LIMIT}`,
    ]);
  });

  test("an unknown tool is an error naming the tools Askstage lists", async () => {
    const { client, close } = await connect(depsWith(fakeCore()).deps);
    const result = await client.callTool({ name: "draw", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'Askstage has no tool "draw": it lists ask, update, collect, fetch and snapshot.',
    );
    await close();
  });

  test("a tool name that is an object property is not a tool either", async () => {
    const { client, close } = await connect(depsWith(fakeCore()).deps);
    const result = await client.callTool({ name: "constructor", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('Askstage has no tool "constructor"');
    await close();
  });

  test("every listed tool has a handler: called with nothing, none answers that it is unknown", async () => {
    const { client, close } = await connect(depsWith(fakeCore()).deps);
    for (const { name } of TOOL_DEFINITIONS) {
      const result = await client.callTool({ name, arguments: {} });
      expect(textOf(result)).not.toContain("has no tool");
    }
    await close();
  });
});

describe("the server instructions", () => {
  test("are the contract's instructions, which name the four tools an agent calls and not snapshot", async () => {
    const { client, close } = await connect(depsWith(fakeCore()).deps);
    expect(client.getInstructions()).toBe(SERVER_INSTRUCTIONS);
    const listed = TOOL_DEFINITIONS.map(({ name }) => name);
    const named = listed.filter((name) => SERVER_INSTRUCTIONS.includes(`\`${name}\``));
    expect(named).toEqual(["ask", "update", "collect", "fetch"]);
    expect(client.getServerVersion()).toMatchObject({ name: SERVER_NAME });
    expect(SERVER_NAME).toBe("askstage");
    await close();
  });
});
