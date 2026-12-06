"use strict";
// The spike's shell. It holds the token, loads a page in a sandboxed frame and is the only thing
// that talks to the server. A page reaches it through four messages and nothing else.

const CONTRACT = 1;
const LIMITS = { idChars: 64, summaryChars: 200, valueChars: 12000, valueDepth: 32 };
// After a page hands over or changes an answer, "Send" stays off this long: a click aimed at the
// answer the user read cannot land on one a page put there a moment before.
const SEND_HOLD_MS = 1000;
// At most one request for a page's answers in this time, whatever the number of its questions, the
// last answer of each question winning: a page that floods the shell reaches the server as a trickle.
const DRAFT_GAP_MS = 150;
const askId = location.pathname.split("/")[2];
const token = new URLSearchParams(location.search).get("t");
// Characters that do not show, or that change how the text around them reads. The session process holds the same pattern.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}]/u;
const HIDDEN_EACH = new RegExp(HIDDEN.source, "gu");
// Let through in one-line text, because honest text needs them: the zero-width non-joiner and joiner, the emoji variation selector.
const NEEDED = /[\u200c\u200d\ufe0f]/g;
// Symbols or letters by category that show nothing: the braille blank, the Hangul fillers, the object replacement.
const BLANK = /[\u2800\u3164\u115f\u1160\uffa0\ufffc\u{1d159}]/gu;
// Something to see: a letter, a digit, a punctuation mark or a symbol. A mark alone, or white space, is not.
const SHOWS = /[\p{L}\p{N}\p{P}\p{S}]/u;
const isOneLine = (value, maxChars) => {
  if (typeof value !== "string" || value.length === 0 || value.length > maxChars) return false;
  const rest = value.replace(NEEDED, "");
  return !HIDDEN.test(rest) && SHOWS.test(rest.replace(BLANK, ""));
};
/** The text of a value for the value view: what would not show is spelled out, so the user reads everything the agent will. */
function spellOut(text) {
  let found = false;
  const spelled = text.replace(HIDDEN_EACH, (char) => {
    if (char === "\n") return char;
    found = true;
    return `\\u{${char.codePointAt(0).toString(16)}}`;
  });
  return { text: spelled, found };
}
// How long a row says that it just changed: longer than the hold, so the mark outlasts the wait.
const FRESH_MS = 5000;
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
// The value views the user left open, and for each question the answer the user last read there.
// Both outlive the row: an answer withdrawn and handed over again, or a page left and come back to, starts no clean slate.
const openValues = new Set();
const inspected = new Map();
// Answers of the page in the frame that wait to be passed on: question → the request's body, oldest first.
const outbox = new Map();
let outboxTimer = 0;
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
  // A refusal of the gate or of the request's shape is plain text, not JSON.
  if (!(response.headers.get("content-type") || "").includes("json")) return { ok: false, reason: `http-${response.status}` };
  return response.json();
}

// ---- The bridge: what the shell accepts from a page ----

/** Canonical JSON text of a plain JSON value within the limits, or a refusal. The walk stops at the first excess. */
function readJsonValue(value) {
  // Characters as JSON.stringify(value).length counts them, which is what a page's author can check.
  let budget = LIMITS.valueChars;
  const spend = (text) => {
    budget -= text.length;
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
    // Every character of the text is counted, brackets and colons too: nesting alone must not pass the limit.
    // Array.from visits the holes of a sparse array, which are not JSON; map would skip them.
    if (Array.isArray(node)) return `${spend("[")}${Array.from(node, (item, index) => (index ? spend(",") : "") + write(item, depth + 1)).join("")}${spend("]")}`;
    if (typeof node === "object" && Object.getPrototypeOf(node) === Object.prototype) {
      return `${spend("{")}${Object.keys(node).map((key, index) => `${index ? spend(",") : ""}${spend(JSON.stringify(key))}${spend(":")}${write(node[key], depth + 1)}`).join("")}${spend("}")}`;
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
  if (!isOneLine(data.summary, LIMITS.summaryChars)) return { ok: false, reason: "summary" };
  const value = readJsonValue(data.value);
  if (!value.ok) return { ok: false, reason: value.reason };
  return { ok: true, type: "answer", question: data.question, value: JSON.parse(value.text), summary: data.summary };
}

// A page whose message was refused is not told why; it gets `state` again, which says what the shell holds.
// One `state` for a burst of refusals, and none for a message that did not come from the page's frame.
let stateTimer = 0;
function stateAfterRefusal() {
  if (stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = 0;
    postState();
  }, DRAFT_GAP_MS);
}

function refuse(reason) {
  shell.refused.push(reason);
  if (reason !== "foreign-source") stateAfterRefusal();
  const box = $("refused");
  box.hidden = false;
  box.textContent = `The shell refused ${shell.refused.length} message(s) from the page or from another window: ${[...new Set(shell.refused)].join(", ")}`;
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
  // Once the board shows another revision of this page, or the page gone, its frame is no longer heard,
  // also while the frame of the new revision is still loading.
  if (!shell.board.pages.some((page) => page.file === slot.file && page.rev === slot.rev)) return refuse("outdated-page");
  if (!slot.questions.includes(message.question)) return refuse("not-covered");
  const question = shell.board.questions.find((candidate) => candidate.id === message.question);
  if (!question || question.status === "answered" || question.status === "declined") return refuse("locked");
  queueDraft({ questionId: message.question, questionRev: question.rev, value: message.value, summary: message.summary, source: "page", page: slot.file, pageRev: slot.rev });
});

function sendDraft(body) {
  api("draft", body).then((done) => {
    if (!done.ok) refuse(`server:${done.reason}`);
  });
}

/**
 * The first answer goes at once; while the gap runs the others wait, each question keeping only its
 * last one, and one request leaves per gap, the question that has waited longest first.
 */
function queueDraft(body) {
  outbox.set(body.questionId, body);
  if (!outboxTimer) passOn();
}

function passOn() {
  const next = outbox.entries().next();
  if (next.done) {
    outboxTimer = 0;
    return;
  }
  outbox.delete(next.value[0]);
  sendDraft(next.value[1]);
  outboxTimer = setTimeout(passOn, DRAFT_GAP_MS);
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
  // What the earlier frame handed over and the shell has not passed on yet is dropped with it.
  outbox.clear();
  shell.slot = { file: page.file, rev: ticket.rev, questions: page.questions, frame, ready: false };
  shell.closedTold = false;
  $("page-slot").replaceChildren(frame);
  $("page-head").textContent = `Page by the agent · ${page.file} · rev ${ticket.rev} · questions ${page.questions.join(", ")} · sandboxed`;
}

/** The key of what the plain form shows: its question, the wording, and the answer chosen in it. */
const plainKeyOf = (question, value) => `${question.id}:${question.rev}:${JSON.stringify(value)}`;

function showPlain(question) {
  shell.loading++;
  shell.slot = null;
  // What a page handed over and the shell has not passed on yet is dropped with its frame.
  outbox.clear();
  const box = el("div");
  box.append(el("p", question.plain.text));
  const chosen = new Set(question.draft ? question.draft.value.options : []);
  const free = el("input", undefined, { type: "text", id: "plain-free", "aria-label": "Your answer" });
  free.value = question.draft ? question.draft.value.text : "";
  const draft = () => {
    const labels = (question.plain.options || []).filter((option) => chosen.has(option.id)).map((option) => option.label);
    const joined = [...labels, free.value.trim()].filter(Boolean).join(" · ").replace(/\s+/g, " ");
    // Cut between characters, never inside one: half an emoji is a character that does not show.
    const letters = Array.from(joined);
    while (letters.join("").length > LIMITS.summaryChars) letters.pop();
    const summary = letters.join("");
    // The options in the order of the declaration: the shape the session process holds a plain answer to.
    const value = summary ? { options: (question.plain.options || []).filter((option) => chosen.has(option.id)).map((option) => option.id), text: free.value.trim() ? free.value : "" } : null;
    // The form shows this answer already: it is not built again when the board comes back with it.
    $("page-slot").dataset.plain = plainKeyOf(question, value);
    for (const button of box.querySelectorAll("[data-option]")) button.setAttribute("aria-pressed", String(chosen.has(button.dataset.option)));
    api("draft", { questionId: question.id, questionRev: question.rev, value, summary, source: "plain" }).then((done) => {
      if (done.ok) return;
      // The session holds another answer than the form shows: say so, and show again what is held.
      $("send-note").textContent = `Not saved: the session refused that answer (${done.reason}). The form shows the answer that is held.`;
      $("send-note").hidden = false;
      delete $("page-slot").dataset.plain;
      refresh();
    });
  };
  for (const option of question.plain.options || []) {
    const button = el("button", undefined, { type: "button", "aria-pressed": String(chosen.has(option.id)), "data-option": option.id });
    // The agent's label in an element of its own: it cannot reorder the shell's word after it.
    button.append(el("bdi", option.label), ...(option.recommended ? [" (recommended)"] : []));
    button.addEventListener("click", () => {
      // A click on a chosen option takes the choice back.
      const was = chosen.has(option.id);
      if (!question.plain.multiple) chosen.clear();
      if (was) chosen.delete(option.id);
      else chosen.add(option.id);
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
  if (question.status === "answered") return "Sent";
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
    // The shell's status comes first; the agent's and the page's words follow it.
    const button = el("button", undefined, { type: "button", "data-question": question.id, "aria-current": String(question.id === active.id) });
    // Each text of the agent or of a page sits in an element of its own, isolated for direction.
    button.append(`${statusText(question)} — `, ...(question.topic ? [el("bdi", question.topic), " · "] : []), el("bdi", question.title), ...(question.status === "answered" ? [": ", el("bdi", question.answer.summary)] : []));
    button.addEventListener("click", () => {
      shell.active = question.id;
      render();
    });
    return button;
  }));
  const page = board.pages.find((candidate) => candidate.questions.includes(active.id));
  const shown = page ? page.questions : [active.id];
  if (page) showPage(page).then(postState);
  // The plain form is drawn again when its question's wording or its answer changes: a click must answer what is on screen.
  const plainKey = page ? "" : plainKeyOf(active, active.draft ? active.draft.value : null);
  if (!page && $("page-slot").dataset.plain !== plainKey) showPlain(active);
  $("page-slot").dataset.plain = plainKey;
  const ready = board.questions.filter((question) => shown.includes(question.id) && question.draft);
  const now = performance.now();
  const before = painted;
  painted = new Map(ready.map((question) => {
    const was = before.get(question.id);
    if (was && was.rev === question.draft.rev) return [question.id, was];
    // Only a page's answer is held: an answer typed in the shell changed under the user's own hand.
    return [question.id, { rev: question.draft.rev, changedAt: question.draft.source === "page" ? now : -FRESH_MS }];
  }));
  for (const id of [...openValues, ...inspected.keys()]) {
    const question = board.questions.find((candidate) => candidate.id === id);
    if (!question || question.status === "answered" || question.status === "declined") {
      openValues.delete(id);
      inspected.delete(id);
    }
  }
  holdUntil = Math.max(0, ...[...painted.values()].map((row) => row.changedAt + SEND_HOLD_MS));
  const held = holdUntil > now;
  const turns = [...painted.values()].flatMap((row) => [row.changedAt + SEND_HOLD_MS, row.changedAt + FRESH_MS]).filter((at) => at > now);
  clearTimeout(holdTimer);
  if (turns.length > 0) holdTimer = setTimeout(render, Math.min(...turns) - now + 20);
  $("drafts").replaceChildren(...ready.map((question) => {
    const draft = question.draft;
    const item = el("li", undefined, { "data-question": question.id });
    const details = el("details");
    const opener = el("summary", "Value the agent will receive");
    const value = spellOut(JSON.stringify(draft.value, null, 2));
    details.open = openValues.has(question.id);
    // The user's own click on the value view: it stays as the user left it across updates, and the click
    // is what says "I have read this one". Any other answer for the question is marked from then on.
    opener.addEventListener("click", () => {
      if (details.open) openValues.delete(question.id);
      else openValues.add(question.id);
      inspected.set(question.id, draft.rev);
      item.querySelector(".changed")?.remove();
      $("send-note").hidden = true;
    });
    details.append(opener, el("pre", value.text));
    // The shell's own marks come first, apart from what the agent and the page wrote: text after them cannot pass for one.
    const marks = el("div", undefined, { class: "marks" });
    const origin = draft.source !== "page" ? "Typed in the shell" : draft.outdated ? "Produced by an earlier version of the page" : "Produced by the page";
    marks.append(el("span", origin, { class: "muted origin" }));
    if (inspected.has(question.id) && inspected.get(question.id) !== draft.rev) marks.append(el("span", " · changed since you read the value: read it again", { class: "changed" }));
    else if (painted.get(question.id).changedAt + FRESH_MS > now) marks.append(el("span", " · just changed", { class: "muted fresh" }));
    if (value.found) marks.append(el("span", " · the value holds characters that do not show: they are spelled out in the value", { class: "hidden-text" }));
    item.append(marks, el("strong", `${question.title}: `), el("span", draft.summary, { class: "summary" }), details);
    return item;
  }));
  // "Send" names the answers as they are painted here; the server refuses any it no longer holds.
  // During the hold the button stays a button that can be clicked, so that the click can be answered.
  $("send").dataset.answers = JSON.stringify(ready.map((question) => ({ question: question.id, draft: question.draft.rev })));
  $("send").disabled = ready.length === 0 || Boolean(board.closed);
  $("send").setAttribute("aria-disabled", String(held));
  $("thread").replaceChildren(...board.thread.map((entry) => {
    const about = entry.questionId ? ` · on ${entry.questionId}${entry.change ? " · change asked" : ""}` : "";
    const read = entry.from !== "user" ? "" : entry.read ? " · read by the agent" : " · not read by the agent yet";
    const item = el("li", undefined, { "data-from": entry.from });
    item.append(el("b", `${entry.from === "user" ? "You" : board.agentName}${about}${read}: `), el("span", entry.text, { dir: "auto" }));
    return item;
  }));
  const notice = $("notice");
  notice.hidden = !board.closed;
  if (board.closed) {
    const who = board.closed.by === "agent" ? "The agent closed this session" : "You closed this session";
    // The agent's reason sits in an element of its own, isolated for direction: it cannot reorder the shell's words.
    notice.replaceChildren(who, ...(board.closed.reason ? [": ", el("bdi", board.closed.reason)] : ["."]), ` ${board.closed.discardedDrafts} unsent answer(s) were discarded. The page is read-only.`);
    if (shell.slot) shell.slot.frame.setAttribute("inert", "");
    for (const id of ["send", "postpone", "decline", "chat-send", "close"]) $(id).disabled = true;
  }
  postState();
}

// One fetch of the board at a time, and one more when something changed meanwhile: the answers
// arrive in order, and a burst of changes costs two fetches, not one each.
let refreshing = false;
let refreshAgain = false;
async function refresh() {
  if (refreshing) {
    refreshAgain = true;
    return;
  }
  refreshing = true;
  try {
    do {
      refreshAgain = false;
      const board = await api("board");
      // A refusal is not a board: the last good one stays, and the user is told.
      if (!Array.isArray(board.questions)) {
        $("send-note").textContent = `The board could not be read (${board.reason}). Load the page again.`;
        $("send-note").hidden = false;
        break;
      }
      shell.board = board;
      render();
    } while (refreshAgain);
  } finally {
    refreshing = false;
  }
}

function notSent(why) {
  $("send-note").textContent = `Not sent: ${why}. Read the answers above, then send again.`;
  $("send-note").hidden = false;
}

$("send").addEventListener("click", async () => {
  if (holdUntil > performance.now()) return notSent("an answer changed a moment ago");
  const done = await api("send", { answers: JSON.parse($("send").dataset.answers) });
  if (done.ok) $("send-note").hidden = true;
  else if (done.reason === "stale" || done.reason === "no-draft") notSent("an answer changed as you clicked");
  else notSent(`the session refused it (${done.reason})`);
});
/** What the user asked for and the session refused is said, never dropped without a word. */
const tell = (what) => (done) => {
  if (done.ok) return;
  $("send-note").textContent = `Not done: ${what} was refused (${done.reason}).`;
  $("send-note").hidden = false;
};
$("postpone").addEventListener("click", () => api("postpone", { questionId: shell.active }).then(tell("postponing")));
$("decline").addEventListener("click", () => api("decline", { questionId: shell.active }).then(tell("declining")));
$("close").addEventListener("click", () => api("close", {}).then(tell("closing")));
$("chat-send").addEventListener("click", async () => {
  const change = $("chat-change").checked;
  const text = $("chat-text").value;
  const done = await api("chat", { text, ...(change ? { questionId: shell.active, change: true } : {}) });
  const note = $("chat-note");
  note.hidden = done.ok;
  // A refused message stays in the box: the user's words are not lost.
  if (done.ok && $("chat-text").value === text) $("chat-text").value = "";
  else if (!done.ok) note.textContent = done.reason === "text" ? "Not sent: a message holds 1 to 2,000 characters." : `Not sent: the session refused it (${done.reason}).`;
});

const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${askId}`);
socket.addEventListener("open", () => socket.send(JSON.stringify({ type: "connect", token })));
socket.addEventListener("message", () => {
  shell.live = true;
  refresh();
});
