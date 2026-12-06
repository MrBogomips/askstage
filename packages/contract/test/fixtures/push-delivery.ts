// Push delivery fixtures shared by the hooks', the local API's and the mod's tests: one session of
// the plain-choice epoch under one Claude Code process on macOS. The main conversation owns the
// plain-choice ask; a `code-reviewer` subagent named "Retry review", in a linked worktree, owns two
// asks of its own and has an answer it has not received.

import {
  type AgentRecord,
  boardLink,
  LOCAL_API_VERSION,
  OUTPUT_FORMAT_VERSION,
  type PendingAsk,
  type PollResponse,
  type PushMessage,
  SESSION_FILE_FORMAT,
  type SessionFile,
  type StopDecision,
  sessionFolder,
  socketPathFor,
} from "@askstage/contract";

const version = LOCAL_API_VERSION;
const PROJECT = "/Users/paola/src/order-service";
const CLAUDE_CODE_PID = 48213;
const SUBAGENT = { agent_id: "a3f9c1d27b8e4f60", agent_type: "code-reviewer" } as const;

/** The plain-choice session: its epoch, the main conversation's ask, the board's port and link. */
export const PLAIN_CHOICE = {
  epoch: "k3x9",
  askId: "order-db-choice-x7k2",
  port: 47213,
  token: "pV3xK9qLmT2wR7nB4cYh8A",
  get link(): string {
    return boardLink(this);
  },
} as const;

const { epoch } = PLAIN_CHOICE;
const RETRY_POLICY = {
  askId: "retry-policy-q3m8",
  title: "How should the order service retry a failed payment?",
  token: "Q7wZr2LmT9xK4pV8nB3cYh",
} as const;
const RETRY_LIMIT = { askId: "retry-limit-w2n5" } as const;

/** The main conversation's `ask`: no `agent_id`, no `agent_type`. */
export const mainAgentRecord: AgentRecord = {
  version,
  cwd: PROJECT,
  tool_use_id: "toolu_01HqVb7cXz9KpL3mN5rT8wYe",
  tool_name: "mcp__plugin_askstage_askstage__ask",
  askIds: [PLAIN_CHOICE.askId],
  timestamp: "2026-10-29T09:40:31Z",
};

/** The subagent's `collect` of its two asks, from its worktree. */
export const subagentRecord: AgentRecord = {
  version,
  ...SUBAGENT,
  cwd: `${PROJECT}-fix-retry`,
  tool_use_id: "toolu_01Mc2RtW8yQx4ZnV6bJ3kLpD",
  tool_name: "mcp__plugin_askstage_askstage__collect",
  askIds: [RETRY_POLICY.askId, RETRY_LIMIT.askId],
  timestamp: "2026-10-29T09:42:05.418Z",
};

/** The session file, in the session folder macOS's usual `TMPDIR` gives user 501. */
export const fixtureSessionFile: SessionFile = {
  format: SESSION_FILE_FORMAT,
  key: CLAUDE_CODE_PID,
  pid: 48250,
  epoch,
  apiAddress: socketPathFor(
    sessionFolder({
      env: { TMPDIR: "/var/folders/7x/k4b2m9qz1h3d8w6f0c5n2j7r0000gn/T/" },
      uid: 501,
    }),
    CLAUDE_CODE_PID,
  ),
  sessionToken: "Hc4nQ8vLw2Zr7TxB5mKp9A",
  projectDir: PROJECT,
  startedAt: "2026-10-29T09:40:02.117Z",
};

const retryAnswer = {
  cursor: `${epoch}.1`,
  type: "answer",
  questionId: "retry",
  value: { options: ["exponential"], text: "" },
  summary: "Exponential backoff",
  source: "plain",
  who: "Paola Greco",
  when: "2026-10-29T09:43:12Z",
} as const;

const retryPolicyEntry = {
  askId: RETRY_POLICY.askId,
  state: "answered",
  cursor: retryAnswer.cursor,
} as const;

/** The subagent stops with its answer unread: blocked once, with both its open asks listed. */
export const subagentStopBlock: StopDecision = {
  version,
  decision: "block",
  message: {
    versions: { output: OUTPUT_FORMAT_VERSION },
    epoch,
    asks: [{ ...retryPolicyEntry, events: [retryAnswer] }],
    openAsks: [
      retryPolicyEntry,
      { askId: RETRY_LIMIT.askId, state: "waiting", cursor: `${epoch}.0` },
    ],
  },
};

/** The pending asks: the main conversation's, and the subagent's with an answer it has not received. */
export const fixturePendingAsks: readonly PendingAsk[] = [
  {
    askId: PLAIN_CHOICE.askId,
    title: "Which database should the order service use?",
    label: "Main agent",
    openQuestions: 1,
    link: PLAIN_CHOICE.link,
  },
  {
    askId: RETRY_POLICY.askId,
    title: RETRY_POLICY.title,
    label: `Subagent ${SUBAGENT.agent_type}`,
    agentName: "Retry review",
    openQuestions: 1,
    link: boardLink({ port: PLAIN_CHOICE.port, ...RETRY_POLICY }),
    agent_id: SUBAGENT.agent_id,
  },
];

/** One poll at that moment: the subagent's answer to push to it, and the pending asks. */
export const fixturePollResponse: PollResponse = {
  version,
  epoch,
  asks: [{ ...retryPolicyEntry, agent_id: SUBAGENT.agent_id, events: [retryAnswer] }],
  pending: fixturePendingAsks,
};

/** The plain-choice answer pushed to the main conversation, its entry as `collect` returns it. */
export const plainChoicePushMessage: PushMessage = {
  versions: { output: OUTPUT_FORMAT_VERSION },
  epoch,
  asks: [
    {
      askId: PLAIN_CHOICE.askId,
      state: "answered",
      cursor: `${epoch}.1`,
      events: [
        {
          cursor: `${epoch}.1`,
          type: "answer",
          questionId: "database",
          value: { options: ["postgresql"], text: "" },
          summary: "PostgreSQL",
          source: "plain",
          who: "Paola Greco",
          when: "2026-10-29T09:41:27Z",
        },
      ],
    },
  ],
};
