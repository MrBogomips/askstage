// The server instructions an MCP client shows the agent. Short and neutral on purpose: how to
// write pages and run a session is the plugin skill's to teach, once the page contract is frozen.

export const SERVER_INSTRUCTIONS = `Askstage shows your questions to the user on a local board and returns the answers while you keep working.
- Put everything you need in one \`ask\`, then keep working. The user gets a notice and a link. Never open the board or answer it yourself.
- Choose every ask and item ID yourself, and change items by ID with \`update\`.
- Collect answers with \`collect\` before you finish, passing the latest cursor you received for each ask; \`fetch\` returns a whole item.
- Reply to follow-ups at once with \`update\` (\`reply\`): the user is waiting for you.
- A \`discarded\` ask lost its unsent answers: ask again under a new ID if you still need them.`;
