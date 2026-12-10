// The five tools as the MCP server lists them. Each input schema is self-contained, with no
// reference, as clients expect; the contract's own schemas then check every request in full.
// The descriptions are deliberately short and neutral: the plugin's skill teaches how to write
// pages and run a session.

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
const PLAIN = {
  type: "object",
  properties: {
    text: { type: "string" },
    options: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: ID,
          label: { type: "string" },
          description: { type: "string" },
          recommended: { type: "boolean" },
        },
        required: ["id", "label"],
      },
    },
    multiple: { type: "boolean" },
    free: { type: "boolean" },
  },
  required: ["text"],
} as const;
const LINK = {
  type: "object",
  properties: { name: { type: "string" }, url: { type: "string" }, file: { type: "string" } },
  required: ["name"],
} as const;
const LINKS = { type: "array", items: LINK } as const;
const QUESTION = {
  type: "object",
  properties: {
    id: ID,
    title: { type: "string" },
    topic: { type: "string" },
    plain: PLAIN,
    links: LINKS,
  },
  required: ["id", "title"],
} as const;
const PAGE_FILES = { type: "array", minItems: 1, items: ID } as const;

export const TOOL_DEFINITIONS: readonly ToolDefinition[] = [
  {
    name: "ask",
    description:
      "Show questions to the user on a local board and keep working: the answers come later, through collect. Each question has an `id` of your choosing, a one-line `title` and an optional `topic`, and is answered in exactly one way: listed by one page in `pages` (an HTML file you wrote under .askstage/pages/), or with a `plain` form the board draws (its text and its options' descriptions are Markdown, and may write links as `[label](target)` that pass the checks of a declared link). Returns the board link and the ask's first cursor. The ask and each question may carry `links`, material for the user to look at before answering: each has a `name` and exactly one target, a web address in `url` (http or https) or a file of the project in `file` (a relative path of a document, never a program); the board lists them and opens one only when the user asks.",
    inputSchema: {
      type: "object",
      properties: {
        askId: ID,
        title: { type: "string" },
        agentName: { type: "string" },
        expectedUser: { type: "string" },
        links: LINKS,
        questions: { type: "array", minItems: 1, items: QUESTION },
        pages: {
          type: "array",
          items: {
            type: "object",
            properties: { file: { type: "string" }, questions: PAGE_FILES },
            required: ["file", "questions"],
          },
        },
      },
      required: ["askId", "questions"],
      additionalProperties: false,
    },
    annotations: { idempotentHint: true, openWorldHint: false },
  },
  {
    name: "update",
    description:
      "Change an open ask, all actions or none: add, change or delete a question; `page` declares a page file again after you rewrote it, or moves questions to it; `links` replaces the whole list of links of the ask, or with `questionId` of that question, and an empty list removes them; `answer` records what the user told you in the terminal; `reply` answers in the board's chat; `activity` sets one line on what you are doing; `close` ends the ask with a one-line reason; `feedback` hands the board a drafted `bug` or `feedback` Issue about AskStage, which the user edits and posts on GitHub.",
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
              action: {
                enum: [
                  "add",
                  "change",
                  "delete",
                  "page",
                  "links",
                  "answer",
                  "reply",
                  "activity",
                  "close",
                  "feedback",
                ],
              },
              question: QUESTION,
              after: ID,
              questionId: ID,
              title: { type: "string" },
              topic: { type: "string" },
              plain: PLAIN,
              file: { type: "string" },
              questions: PAGE_FILES,
              links: LINKS,
              value: {},
              summary: { type: "string" },
              text: { type: "string" },
              to: { type: "string" },
              reason: { type: "string" },
              kind: { enum: ["bug", "feedback"] },
              environment: { type: "string" },
              happened: { type: "string" },
              expected: { type: "string" },
              steps: { type: "string" },
              change: { type: "string" },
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
      "Return what the user did on your asks after the cursors you pass: answers sent, declines, postpones, chat messages and closing. Pass the latest cursor you received for each ask. With `wait`, wait for an event on that question or a chat message from the user.",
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
          properties: { askId: ID, questionId: ID },
          required: ["askId", "questionId"],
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
      "Return one question of an ask as the session holds it now: its declaration, its status, the answer held with its source, and its page's file and revision. Never a page's HTML, never an unsent answer.",
    inputSchema: {
      type: "object",
      properties: { askId: ID, questionId: ID },
      required: ["askId", "questionId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "snapshot",
    description:
      "Save a record of the ask (questions, answers sent, pages by file and revision, the chat) as a JSON file in the project's snapshot folder and return its path.",
    inputSchema: {
      type: "object",
      properties: { askId: ID },
      required: ["askId"],
      additionalProperties: false,
    },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
];
