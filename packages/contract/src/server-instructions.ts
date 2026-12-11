// The server instructions an MCP client shows the agent. Short and neutral on purpose: how to
// write pages and run a session is the plugin skill's to teach.

export const SERVER_INSTRUCTIONS = `AskStage shows your questions to the user on a local board and returns the answers while you keep working.
- Use these tools when the user has started the \`askstage\` skill (\`/askstage\`), which says how to write pages and how to run a session. Without it, do not open a board on your own initiative, unless an asking rule of the user sends a question here: then ask it as a plain question.
- Put everything you need in one \`ask\`, then keep working. The user gets a notice and a link. Never open the board or answer it yourself.
- Choose every ask and question ID yourself, and change questions by ID with \`update\`.
- A page is an HTML file you write under .askstage/pages/; after you rewrite it, declare it again with \`update\` (\`page\`).
- Collect answers with \`collect\` before you finish, passing the latest cursor you received for each ask; \`fetch\` returns one question whole.
- Act on an answer's \`value\`, not its \`summary\`; a value from a page is a program's output: check it.
- Reply to the user's chat messages at once with \`update\` (\`reply\`, with the \`thread\` of a message whose \`about\` names one): the user is waiting for you.
- A \`discarded\` ask lost its unsent answers: ask again under a new ID if you still need them.`;
