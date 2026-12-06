// The five tools as the MCP server lists them. Each input schema is self-contained, with no
// reference, as clients expect; the contract's own schemas then check every request in full.
// The descriptions are deliberately short and neutral: the plugin's skill teaches how to build the
// items once the page contract is frozen.

export type ToolDefinition = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly annotations: {
    readonly idempotentHint?: boolean;
    readonly readOnlyHint?: boolean;
    readonly destructiveHint?: boolean;
    readonly openWorldHint?: boolean;
  };
};

const ID = { type: "string", pattern: "^[A-Za-z0-9_-]{1,64}$" } as const;
const ITEM = {
  type: "object",
  properties: { id: ID },
  required: ["id"],
} as const;

export const TOOL_DEFINITIONS: readonly ToolDefinition[] = [
  {
    name: "ask",
    description:
      "Show questions to the user on a local board and keep working: the answers come later, through collect. `items` holds one object per question, each with an `id` of your choosing, unique in the ask. Returns the board link and the ask's first cursor.",
    inputSchema: {
      type: "object",
      properties: {
        askId: ID,
        title: { type: "string" },
        agentName: { type: "string" },
        expectedUser: { type: "string" },
        items: { type: "array", minItems: 1, items: ITEM },
      },
      required: ["askId", "items"],
      additionalProperties: false,
    },
    annotations: { idempotentHint: true, openWorldHint: false },
  },
  {
    name: "update",
    description:
      "Change an open ask by item ID: add an item, change an item (sent whole), delete an item, reply to a follow-up naming its item in `itemId` and its cursor in `followUp` (an item keeps its latest 10 replies), or close the ask.",
    inputSchema: {
      type: "object",
      properties: {
        askId: ID,
        actions: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            properties: {
              action: { enum: ["add", "change", "delete", "reply", "close"] },
              item: ITEM,
              after: ID,
              itemId: ID,
              followUp: { type: "string" },
              text: { type: "string" },
            },
            required: ["action"],
            additionalProperties: false,
          },
        },
      },
      required: ["askId", "actions"],
      additionalProperties: false,
    },
    annotations: { openWorldHint: false },
  },
  {
    name: "collect",
    description:
      "Return what happened on your asks after the cursors you pass: answers, declines, postpones, follow-ups and state changes. Pass the latest cursor you received for each ask. With `wait`, wait for an event on that item.",
    inputSchema: {
      type: "object",
      properties: {
        asks: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            properties: { askId: ID, after: { type: "string" } },
            required: ["askId", "after"],
            additionalProperties: false,
          },
        },
        wait: {
          type: "object",
          properties: { askId: ID, itemId: ID },
          required: ["askId", "itemId"],
          additionalProperties: false,
        },
      },
      required: ["asks"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "fetch",
    description:
      "Return one item of an ask whole: its revision, its state, the item as last sent and its current answer.",
    inputSchema: {
      type: "object",
      properties: { askId: ID, itemId: ID },
      required: ["askId", "itemId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "snapshot",
    description:
      "Save the ask's items, answers and events as a JSON file in the project's snapshot folder and return its path.",
    inputSchema: {
      type: "object",
      properties: { askId: ID },
      required: ["askId"],
      additionalProperties: false,
    },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
];
