// The placeholder board page: one self-contained HTML page whose inline script speaks the board
// protocol, so the carried board host can be exercised end to end before the shell (a later
// stream) replaces it. It shows each item's content as JSON, takes an answer as JSON text, and the
// decline, postpone and follow-up acts. It writes agent content only through `textContent`, never
// as markup, and its policy admits only its own script and style, by hash.

import { createHash } from "node:crypto";
import { BOARD_PROTOCOL_VERSION, boardPagePolicy } from "@askstage/contract";

const STYLE = `
body { font: 14px/1.4 system-ui, sans-serif; margin: 2rem; max-width: 60rem; }
.item { border: 1px solid #8884; border-radius: 6px; padding: 0.75rem; margin: 0.75rem 0; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #8881; padding: 0.5rem; }
textarea { width: 100%; min-height: 3rem; font: 13px ui-monospace, monospace; }
#status { color: #666; }
`;

// The page's script, as plain browser JavaScript. `VERSION` is the board protocol's version.
const SCRIPT = `
"use strict";
const VERSION = ${JSON.stringify(BOARD_PROTOCOL_VERSION)};
const askId = location.pathname.split("/").pop();
const token = new URLSearchParams(location.search).get("t") || "";
const status = document.getElementById("status");
const list = document.getElementById("items");
let documentNow;
let stateNow;
const socket = new WebSocket("ws://" + location.host + "/ws/" + askId);
const send = (message) => socket.send(JSON.stringify({ version: VERSION, ...message }));
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
const button = (label, run) => {
  const node = el("button", label);
  node.type = "button";
  node.addEventListener("click", run);
  return node;
};
const render = () => {
  if (!documentNow) return;
  document.getElementById("title").textContent = documentNow.title;
  const statuses = new Map((stateNow ? stateNow.items : []).map((each) => [each.itemId, each]));
  list.replaceChildren();
  for (const { rev, content } of documentNow.items) {
    const itemId = content.id;
    const now = statuses.get(itemId);
    const box = el("section");
    box.className = "item";
    box.append(el("h2", itemId + " (rev " + rev + ", " + (now ? now.state : "open") + ")"));
    box.append(el("pre", JSON.stringify(content, null, 2)));
    if (now && now.answer) box.append(el("pre", "Given: " + JSON.stringify(now.answer, null, 2)));
    for (const reply of (now && now.replies) || []) box.append(el("p", "Agent: " + reply.text));
    const input = el("textarea");
    input.placeholder = "Answer as JSON, or a follow-up as text";
    box.append(input);
    box.append(
      button("Answer", () => {
        let value;
        try { value = JSON.parse(input.value); } catch { value = input.value; }
        send({ type: "answer", itemId, rev, value });
      }),
      button("Decline", () => send({ type: "act", act: "decline", itemId, rev })),
      button("Postpone", () => send({ type: "act", act: "postpone", itemId, rev })),
      button("Follow-up", () => {
        if (input.value.trim() !== "") send({ type: "act", act: "follow-up", itemId, rev, text: input.value });
      }),
    );
    list.append(box);
  }
};
socket.addEventListener("open", () => send({ type: "connect", token }));
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.type === "board") documentNow = message.document;
  else if (message.type === "state") stateNow = message;
  else status.textContent = message.type + (message.detail ? ": " + message.detail : message.reason ? ": " + message.reason : "");
  if (message.type === "state" && message.state) status.textContent = "Ask " + message.state;
  render();
});
socket.addEventListener("close", () => { status.textContent += " (disconnected)"; });
`;

const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/** The placeholder board page, the same for every ask: the ask comes over the socket. */
export const BOARD_PAGE = [
  "<!doctype html>",
  '<html lang="en">',
  "<head>",
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  "<title>Askstage board</title>",
  `<style>${STYLE}</style>`,
  "</head>",
  "<body>",
  '<h1 id="title">Askstage board</h1>',
  '<p id="status">Connecting…</p>',
  '<main id="items"></main>',
  `<script>${SCRIPT}</script>`,
  "</body>",
  "</html>",
  "",
].join("\n");

/** The board page's Content-Security-Policy: its own script and style, by hash, and its socket. */
export const BOARD_PAGE_POLICY = boardPagePolicy({
  scripts: [sha256(SCRIPT)],
  styles: [sha256(STYLE)],
});
