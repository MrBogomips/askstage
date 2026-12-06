"use strict";
// The spike's shell. It holds the token, loads a page in a sandboxed frame and is the only thing
// that talks to the server. A page reaches it through four messages and nothing else.

const CONTRACT = 1;
const LIMITS = { idChars: 64, summaryChars: 200, valueBytes: 64 * 1024, valueDepth: 32 };
// After a page hands over or changes an answer, "Send" stays off this long: a click aimed at the
// answer the user read cannot land on one a page put there a moment before.
const SEND_HOLD_MS = 1000;
// At most one request per question in this time, the last answer winning: a page that floods the
// shell with answers reaches the server as a trickle.
const DRAFT_GAP_MS = 150;
const askId = location.pathname.split("/")[2];
const token = new URLSearchParams(location.search).get("t");
// One line: no control characters (C0, DEL, C1), no line separators, no characters that change the direction of text.
const NOT_ONE_LINE = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/;
const $ = (id) => document.getElementById(id);
const el = (tag, text, attributes = {}) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};

const shell = { board: null, active: null, slot: null, loading: 0, refused: [], closedTold: false };
// What the answers bar shows now: question → { rev, changedAt }. A row new to the bar counts as changed.
let painted = new Map();
let holdUntil = 0;
let holdTimer = 0;
const openValues = new Set();
const changedWhileOpen = new Set();
const outbox = new Map();
window.askstageShell = shell;
shell.violations = [];
addEventListener("securitypolicyviolation", (event) => shell.violations.push(`${event.violatedDirective} ${event.blockedURI}`));

async function api(operation, body) {
  const response = await fetch(`/api/${askId}/${operation}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-askstage-token": token, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "omit",
    cache: "no-store",
  });
  return response.json();
}

// ---- The bridge: what the shell accepts from a page ----

/** Canonical JSON text of a plain JSON value within the limits, or a refusal. The walk stops at the first excess. */
function readJsonValue(value) {
  let budget = LIMITS.valueBytes;
  const encoder = new TextEncoder();
  const spend = (text) => {
    if (text.length > budget) throw new Error("too-large");
    budget -= encoder.encode(text).length;
    if (budget < 0) throw new Error("too-large");
    return text;
  };
  const write = (node, depth) => {
    if (depth > LIMITS.valueDepth) throw new Error("too-deep");
    if (node === null || typeof node === "boolean") return spend(String(node));
    if (typeof node === "number") {
      if (!Number.isFinite(node)) throw new Error("not-json");
      return spend(JSON.stringify(node));
    }
    if (typeof node === "string") {
      if (node.length > budget) throw new Error("too-large");
      return spend(JSON.stringify(node));
    }
    // Array.from visits the holes of a sparse array, which are not JSON; map would skip them.
    if (Array.isArray(node)) return `[${Array.from(node, (item, index) => (index ? spend(",") : "") + write(item, depth + 1)).join("")}]`;
    if (typeof node === "object" && Object.getPrototypeOf(node) === Object.prototype) {
      return `{${Object.keys(node).map((key, index) => `${index ? spend(",") : ""}${spend(JSON.stringify(key))}:${write(node[key], depth + 1)}`).join("")}}`;
    }
    throw new Error("not-json");
  };
  try {
    return { ok: true, text: write(value, 0) };
  } catch (error) {
    return { ok: false, reason: error.message };
  }
}

/** Reads a message a page posted. Anything that is not exactly a contract message is refused. */
function readPageMessage(data) {
  if (typeof data !== "object" || data === null || Object.getPrototypeOf(data) !== Object.prototype) return { ok: false, reason: "not-a-message" };
  if (data.askstage !== CONTRACT) return { ok: false, reason: "wrong-version" };
  if (data.type === "ready") return { ok: true, type: "ready" };
  if (data.type !== "answer") return { ok: false, reason: "unknown-type" };
  if (typeof data.question !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(data.question)) return { ok: false, reason: "question" };
  if (data.value === null) return { ok: true, type: "answer", question: data.question, value: null };
  if (typeof data.summary !== "string" || data.summary.length === 0 || data.summary.length > LIMITS.summaryChars || NOT_ONE_LINE.test(data.summary)) {
    return { ok: false, reason: "summary" };
  }
  const value = readJsonValue(data.value);
  if (!value.ok) return { ok: false, reason: value.reason };
  return { ok: true, type: "answer", question: data.question, value: JSON.parse(value.text), summary: data.summary };
}

function refuse(reason) {
  shell.refused.push(reason);
  const box = $("refused");
  box.hidden = false;
  box.textContent = `The shell refused ${shell.refused.length} message(s) from the page: ${[...new Set(shell.refused)].join(", ")}`;
}

addEventListener("message", (event) => {
  const slot = shell.slot;
  if (!slot || event.source !== slot.frame.contentWindow) return refuse("foreign-source");
  let message;
  try {
    message = readPageMessage(event.data);
  } catch {
    // Whatever a page posts, reading it must not stop the shell.
    message = { ok: false, reason: "not-a-message" };
  }
  if (!message.ok) return refuse(message.reason);
  if (message.type === "ready") {
    slot.ready = true;
    return postState();
  }
  if (shell.board.closed) return refuse("closed");
  if (!slot.questions.includes(message.question)) return refuse("not-covered");
  const question = shell.board.questions.find((candidate) => candidate.id === message.question);
  if (!question || question.status === "answered" || question.status === "declined") return refuse("locked");
  queueDraft({ questionId: message.question, value: message.value, summary: message.summary, source: "page", pageRev: slot.rev });
});

function sendDraft(body) {
  api("draft", body).then((done) => {
    if (!done.ok) refuse(`server:${done.reason}`);
  });
}

/** The first answer for a question goes at once; those that follow within the gap wait, and only the last is sent. */
function queueDraft(body) {
  const waiting = outbox.get(body.questionId);
  if (waiting) {
    waiting.next = body;
    return;
  }
  const entry = { next: null };
  outbox.set(body.questionId, entry);
  sendDraft(body);
  const tick = () => {
    if (!entry.next) return void outbox.delete(body.questionId);
    const next = entry.next;
    entry.next = null;
    sendDraft(next);
    setTimeout(tick, DRAFT_GAP_MS);
  };
  setTimeout(tick, DRAFT_GAP_MS);
}

function themeOf() {
  const style = getComputedStyle(document.documentElement);
  const names = ["ground", "surface", "line", "text", "body", "muted", "warn", "ink-1", "on-ink"];
  return { mode: "dark", tokens: Object.fromEntries(names.map((name) => [name, style.getPropertyValue(`--${name}`).trim()])) };
}

/** `state`: the page's own questions and nothing else. An opaque origin cannot be named, so the target is "*". */
function postState() {
  const slot = shell.slot;
  if (!slot || !slot.ready) return;
  const closed = shell.board.closed ? { by: shell.board.closed.by, ...(shell.board.closed.reason ? { reason: shell.board.closed.reason } : {}) } : null;
  const questions = shell.board.questions
    .filter((question) => slot.questions.includes(question.id))
    .map((question) => {
      const held = question.answer ? { ...question.answer, sent: true } : question.draft ? { ...question.draft, sent: false } : null;
      return { id: question.id, title: question.title, topic: question.topic, status: question.status, ...(held ? { answer: { value: held.value, summary: held.summary, sent: held.sent } } : {}) };
    });
  const active = slot.questions.includes(shell.active) ? shell.active : null;
  slot.frame.contentWindow.postMessage({ askstage: CONTRACT, type: "state", questions, active, theme: themeOf(), closed }, "*");
  if (closed && !shell.closedTold) {
    shell.closedTold = true;
    slot.frame.contentWindow.postMessage({ askstage: CONTRACT, type: "closed", ...closed }, "*");
  }
}

// ---- The page frame ----

async function showPage(page) {
  const slot = shell.slot;
  if (slot && slot.file === page.file && slot.rev === page.rev) {
    slot.questions = page.questions;
    return;
  }
  const loading = ++shell.loading;
  const ticket = await api("ticket", { file: page.file });
  if (loading !== shell.loading || !ticket.ok) return;
  const frame = el("iframe", undefined, { sandbox: "allow-scripts", referrerpolicy: "no-referrer", title: "Page written by the agent" });
  frame.src = ticket.url;
  shell.slot = { file: page.file, rev: ticket.rev, questions: page.questions, frame, ready: false };
  shell.closedTold = false;
  $("page-slot").replaceChildren(frame);
  $("page-head").textContent = `Page by the agent · ${page.file} · rev ${ticket.rev} · questions ${page.questions.join(", ")} · isolated`;
}

function showPlain(question) {
  shell.loading++;
  shell.slot = null;
  const box = el("div");
  box.append(el("p", question.plain.text));
  const chosen = new Set(question.draft ? question.draft.value.options : []);
  const free = el("input", undefined, { type: "text", id: "plain-free", "aria-label": "Your answer" });
  free.value = question.draft ? question.draft.value.text : "";
  const draft = () => {
    const labels = (question.plain.options || []).filter((option) => chosen.has(option.id)).map((option) => option.label);
    const summary = [...labels, free.value.trim()].filter(Boolean).join(" · ").replace(/\s+/g, " ").slice(0, LIMITS.summaryChars);
    api("draft", { questionId: question.id, value: summary ? { options: [...chosen], text: free.value } : null, summary, source: "plain" });
  };
  for (const option of question.plain.options || []) {
    const button = el("button", option.recommended ? `${option.label} (recommended)` : option.label, { type: "button", "aria-pressed": String(chosen.has(option.id)), "data-option": option.id });
    button.addEventListener("click", () => {
      if (!question.plain.multiple) chosen.clear();
      chosen.add(option.id);
      draft();
    });
    box.append(button);
  }
  if (question.plain.free !== false) {
    free.addEventListener("change", draft);
    box.append(free);
  }
  $("page-slot").replaceChildren(box);
  $("page-head").textContent = "Plain question · shown by the shell";
}

// ---- Rendering: everything the agent or a page supplied goes in as text ----

function statusText(question) {
  if (question.status === "answered") return `Sent · ${question.answer.summary}`;
  if (question.draft) return "Ready to send";
  return { open: "Open", postponed: "Postponed", declined: "Declined" }[question.status];
}

function render() {
  const board = shell.board;
  const active = board.questions.find((question) => question.id === shell.active) || board.questions[0];
  shell.active = active.id;
  $("title").textContent = board.title;
  const agent = board.agent;
  const heard = agent.lastCallAt ? ` · last call ${agent.lastCallAt}` : "";
  $("status").textContent = `Agent ${agent.state}${agent.activity ? `: ${agent.activity}` : ""}${agent.mod ? "" : " · no turn reports: state from tool calls only"}${heard}`;
  $("rail").replaceChildren(...board.questions.map((question) => {
    const button = el("button", `${question.topic ? `${question.topic} · ` : ""}${question.title} — ${statusText(question)}`, { type: "button", "data-question": question.id, "aria-current": String(question.id === active.id) });
    button.addEventListener("click", () => {
      shell.active = question.id;
      render();
    });
    return button;
  }));
  const page = board.pages.find((candidate) => candidate.questions.includes(active.id));
  const shown = page ? page.questions : [active.id];
  if (page) showPage(page).then(postState);
  else if ($("page-slot").dataset.plain !== `${active.id}:${JSON.stringify(active.draft || null)}`) showPlain(active);
  $("page-slot").dataset.plain = page ? "" : `${active.id}:${JSON.stringify(active.draft || null)}`;
  const ready = board.questions.filter((question) => shown.includes(question.id) && question.draft);
  const now = performance.now();
  const before = painted;
  painted = new Map(ready.map((question) => {
    const was = before.get(question.id);
    if (was && was.rev === question.draft.rev) return [question.id, was];
    // Only a page's answer is held: an answer typed in the shell changed under the user's own hand.
    const byPage = question.draft.source === "page";
    if (was && byPage && openValues.has(question.id)) changedWhileOpen.add(question.id);
    return [question.id, { rev: question.draft.rev, changedAt: byPage ? now : -SEND_HOLD_MS }];
  }));
  for (const id of [...openValues, ...changedWhileOpen]) {
    if (!painted.has(id)) {
      openValues.delete(id);
      changedWhileOpen.delete(id);
    }
  }
  holdUntil = Math.max(0, ...[...painted.values()].map((row) => row.changedAt + SEND_HOLD_MS));
  const held = holdUntil > now;
  clearTimeout(holdTimer);
  if (held) holdTimer = setTimeout(render, holdUntil - now + 20);
  $("drafts").replaceChildren(...ready.map((question) => {
    const item = el("li", undefined, { "data-question": question.id });
    const details = el("details");
    const opener = el("summary", "Value the agent will receive");
    details.open = openValues.has(question.id);
    // The user's own click on the value view: it stays as the user left it across updates, and looking again clears the mark.
    opener.addEventListener("click", () => {
      if (details.open) openValues.delete(question.id);
      else openValues.add(question.id);
      changedWhileOpen.delete(question.id);
      item.querySelector(".changed")?.remove();
    });
    details.append(opener, el("pre", JSON.stringify(question.draft.value, null, 2)));
    const origin = question.draft.source !== "page" ? " · typed in the shell" : question.draft.outdated ? " · produced by an earlier version of the page" : " · produced by the page";
    item.append(el("strong", `${question.title}: `), el("span", question.draft.summary, { class: "summary" }), el("span", origin, { class: "muted origin" }));
    if (changedWhileOpen.has(question.id)) item.append(el("span", " · changed after you opened the value: read it again", { class: "changed" }));
    else if (painted.get(question.id).changedAt + SEND_HOLD_MS > now) item.append(el("span", " · just changed", { class: "muted fresh" }));
    item.append(details);
    return item;
  }));
  // "Send" names the answers as they are painted here; the server refuses any it no longer holds.
  $("send").dataset.answers = JSON.stringify(ready.map((question) => ({ question: question.id, draft: question.draft.rev })));
  $("send").disabled = ready.length === 0 || Boolean(board.closed) || held;
  $("thread").replaceChildren(...board.thread.map((entry) => {
    const about = entry.questionId ? ` · on ${entry.questionId}${entry.change ? " · change asked" : ""}` : "";
    const read = entry.from !== "user" ? "" : entry.read ? " · read by the agent" : " · not read by the agent yet";
    const item = el("li", undefined, { "data-from": entry.from });
    item.append(el("b", `${entry.from === "user" ? "You" : board.agentName}${about}${read}: `), el("span", entry.text));
    return item;
  }));
  const notice = $("notice");
  notice.hidden = !board.closed;
  if (board.closed) {
    const who = board.closed.by === "agent" ? "The agent closed this session" : "You closed this session";
    notice.textContent = `${who}${board.closed.reason ? `: ${board.closed.reason}` : "."} ${board.closed.discardedDrafts} unsent answer(s) were discarded. The page is read-only.`;
    if (shell.slot) shell.slot.frame.setAttribute("inert", "");
    for (const id of ["send", "postpone", "decline", "chat-send", "close"]) $(id).disabled = true;
  }
  postState();
}

async function refresh() {
  shell.board = await api("board");
  render();
}

$("send").addEventListener("click", () => {
  if (holdUntil > performance.now()) return;
  api("send", { answers: JSON.parse($("send").dataset.answers) });
});
$("postpone").addEventListener("click", () => api("postpone", { questionId: shell.active }));
$("decline").addEventListener("click", () => api("decline", { questionId: shell.active }));
$("close").addEventListener("click", () => api("close", {}));
$("chat-send").addEventListener("click", () => {
  const change = $("chat-change").checked;
  api("chat", { text: $("chat-text").value, ...(change ? { questionId: shell.active, change: true } : {}) });
  $("chat-text").value = "";
});

const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${askId}`);
socket.addEventListener("open", () => socket.send(JSON.stringify({ type: "connect", token })));
socket.addEventListener("message", () => {
  shell.live = true;
  refresh();
});
