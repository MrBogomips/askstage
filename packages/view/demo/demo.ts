// The demo of the look: the shell on a made-up session, so the look can be seen without a session
// process. It is the shell's own body and the shell's own modules (the header, the progress, the
// lists, the page's head, the plain form, the answers bar, the chat, the notice, the menus, the
// legend and the brand screens) drawing a made-up board, so it shows what the shell shows and
// cannot drift from it by hand. Only the session, the made-up page and the demo's own bar are
// the demo's.
//
// NOT A MODEL FOR THE SHELL. The demo fills its frame through `srcdoc` and talks to the page with
// made-up messages. The shell must never do either: a page is a document of its own, served once
// by ticket, and the bridge is the one of docs/page-contract.md (threat model, T-1 and T-2).

import { BOARD_PROTOCOL_VERSION, DEFAULT_PREFERENCES, type LookMessage } from "@askstage/contract";
import { lookFrom } from "../src/look/index.ts";
import { AnswerMarks } from "../src/shell/answers.ts";
import { BoardExtras } from "../src/shell/board-extras.ts";
import { ChatColumn } from "../src/shell/chat.ts";
import { drawClosedNotice } from "../src/shell/closed-notice.ts";
import type { Reply } from "../src/shell/connection.ts";
import { SHELL_BODY } from "../src/shell/document.ts";
import { el, part, say } from "../src/shell/dom.ts";
import { fillVersion } from "../src/shell/feedback/markup.ts";
import { Legend } from "../src/shell/legend.ts";
import { listView } from "../src/shell/list-view.ts";
import { boardMenus, Menu } from "../src/shell/menu.ts";
import { barRowsOf, pageOf, shownWith } from "../src/shell/model.ts";
import { showNetwork } from "../src/shell/network.ts";
import { drawPageHead, markReadOnly } from "../src/shell/page-head.ts";
import { plainForm } from "../src/shell/plain-form.ts";
import { OverLongMemory } from "../src/shell/plain-overlong.ts";
import { bindPreferences, feedPreferences } from "../src/shell/preferences.ts";
import { drawProgress } from "../src/shell/progress.ts";
import { progressOf } from "../src/shell/progress-model.ts";
import { themeOf } from "../src/shell/tokens.ts";
import { barView } from "../src/shell/views.ts";
import { SAMPLE_PAGE, SAMPLE_TOKEN_FILE } from "./sample-page.ts";
import { DemoSession } from "./session.ts";

document.body.insertAdjacentHTML("afterbegin", fillVersion(SHELL_BODY, "1.0.0"));
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`the demo page has no #${id}`);
  return found as T;
};

// The session: made up, and answering at once.
const session: DemoSession = new DemoSession(() => render());
const done: Reply = { version: BOARD_PROTOCOL_VERSION, type: "done", id: 0 };
bindPreferences({ request: async () => done });
feedPreferences(DEFAULT_PREFERENCES);

const marks = new AnswerMarks();
const overLong = new OverLongMemory();
let active = "q1";
const select = (questionId: string): void => {
  active = questionId;
  render();
};
const extras = new BoardExtras({
  request: session.request,
  select,
  marks,
  // The demo's page hands nothing over, so no hold runs and no bar waits to be drawn again.
  redrawBar: () => undefined,
  // The demo does not move the selection after a Send.
  sent: () => undefined,
});
const chat = new ChatColumn(
  session,
  () => render(),
  () => extras.showChat(),
);

// The page: a made-up one in a frame for the questions that have one, the plain form for the rest.
let frame: HTMLIFrameElement | undefined;
let shownPage = "";
const sendState = (): void => {
  frame?.contentWindow?.postMessage(
    { type: "state", theme: themeOf(document.documentElement) },
    "*",
  );
};
addEventListener("message", (event) => {
  if (event.source !== frame?.contentWindow) return;
  const data = event.data as { type?: string; answers?: { id: string; summary: string }[] };
  if (data.type === "ready") sendState();
  if (data.type !== "answer" || !Array.isArray(data.answers)) return;
  for (const answer of data.answers) session.draft(`q${answer.id}`, answer.summary);
});
new MutationObserver(sendState).observe(document.documentElement, { attributes: true });

const showFrame = (file: string): void => {
  if (shownPage === file) return;
  shownPage = file;
  frame = el("iframe", { "data-shell": "frame", sandbox: "allow-scripts", title: "Made-up page" });
  frame.srcdoc = SAMPLE_PAGE;
  part("page-body").replaceChildren(frame);
};

const showPlain = (questionId: string): void => {
  const board = session.board;
  const question = board.document.questions.find((q) => q.id === questionId);
  if (question?.plain === undefined) return;
  const key = `${questionId}:${board.state.closed === undefined}`;
  if (shownPage === key) return;
  shownPage = key;
  frame = undefined;
  const open = board.state.closed === undefined;
  part("page-body").replaceChildren(
    plainForm({
      question: { ...question, plain: question.plain },
      held: board.state.questions.find((q) => q.id === questionId)?.draft?.value,
      readOnly: !open,
      overLong,
      changed: (answer) => {
        session.draft(questionId, answer === null ? undefined : answer.summary);
      },
    }),
  );
};

const drawPage = (): void => {
  const board = session.board;
  const closed = board.state.closed !== undefined;
  const page = pageOf(board, active);
  const number = (id: string): number => board.document.questions.findIndex((q) => q.id === id) + 1;
  if (page === undefined) {
    showPlain(active);
    drawPageHead(part("page-head"), { kind: "plain", readOnly: closed });
    return;
  }
  showFrame(page.file);
  drawPageHead(part("page-head"), {
    kind: "page",
    file: page.file,
    rev: page.rev,
    questions: page.questions.map(number),
    readOnly: closed,
  });
};

const drawBar = (): void => {
  const board = session.board;
  const rows = barRowsOf(board, shownWith(board, active));
  marks.paint(rows, performance.now());
  part("rows").replaceChildren(
    ...barView({
      board,
      rows,
      marks,
      now: performance.now(),
      open: new Set(),
      toggled: (id, n, open) => {
        if (open) marks.read(id, n);
      },
    }),
  );
  const closed = board.state.closed !== undefined;
  for (const name of ["decline", "postpone"]) part<HTMLButtonElement>(name).disabled = closed;
  part<HTMLButtonElement>("send").disabled = closed || rows.length === 0;
};

const drawNotice = (): void => {
  const { closed } = session.board.state;
  const box = part("notice-box");
  box.hidden = closed === undefined;
  if (closed === undefined) {
    say(part("notice"), undefined);
    return;
  }
  drawClosedNotice(part("notice"), {
    by: closed.by,
    ...(closed.reason === undefined ? {} : { reason: closed.reason }),
    received: session.board.state.questions.filter((q) => q.status === "answered").length,
    discarded: closed.discardedDrafts,
  });
  part("notice").hidden = false;
};

function render(): void {
  const board = session.board;
  const { closed } = board.state;
  const root = document.documentElement;
  if (closed === undefined) root.removeAttribute("data-closed");
  else root.setAttribute("data-closed", "");
  part("title").replaceChildren(el("bdi", {}, board.document.title));
  drawProgress(part("progress"), progressOf(board), select);
  chat.render(board, active);
  part("list").replaceChildren(...listView(board, active, select, session.changeAsked));
  drawPage();
  drawBar();
  drawNotice();
  markReadOnly(part("page-head"), closed !== undefined);
  extras.render(board, active, session.changeAsked);
}

// The answers bar's buttons.
part("send").addEventListener("click", () => {
  const board = session.board;
  const rows = barRowsOf(board, shownWith(board, active));
  void session.request({
    type: "send",
    answers: rows.map((row) => ({ questionId: row.questionId, draft: row.number })),
  });
});
for (const name of ["postpone", "decline"] as const) {
  part(name).addEventListener("click", () => {
    const targets = shownWith(session.board, active).map((questionId) => ({
      questionId,
      wording: 1,
    }));
    void session.request({ type: name, questions: targets });
  });
}

// The Help menu opens the legend; the demo has no session to draft an Issue with.
const help = new Menu({
  host: part("help-host"),
  button: part("help"),
  menu: part("help-menu"),
  group: boardMenus,
});
const legend = new Legend({
  closed: () => session.board.state.closed !== undefined,
  overlayClosed: () => undefined,
});
part("help-menu")
  .querySelector('[data-help="legend"]')
  ?.addEventListener("click", () => {
    help.close();
    legend.open();
  });

// The token files: a text, checked value by value, then given to the shell as the session would.
const tokensText = $<HTMLTextAreaElement>("tokens-text");
tokensText.value = SAMPLE_TOKEN_FILE;
const lookMessageOf = (user: string | undefined): LookMessage => {
  const { look, diagnostics } = lookFrom(user === undefined ? {} : { user });
  return {
    version: BOARD_PROTOCOL_VERSION,
    type: "look",
    themes: look.themes
      .filter((theme) => !theme.preset)
      .map((theme) => ({ id: theme.id, name: theme.name, dark: theme.dark, light: theme.light })),
    colours: look.colours,
    scalars: look.scalars,
    animation: look.animation,
    diagnostics: diagnostics.map(({ source, path, message }) => ({ source, path, message })),
  } as LookMessage;
};
const useFiles = (user: string | undefined): void => {
  const message = lookMessageOf(user);
  extras.look(message);
  $("tokens-diagnostics").replaceChildren(
    ...message.diagnostics.map((d) =>
      el("li", {}, `Ignored · ${d.path || "the file"}: ${d.message}`),
    ),
  );
};
$("demo-tokens").addEventListener("click", () => $<HTMLDialogElement>("tokens-dialog").showModal());
$("tokens-apply").addEventListener("click", () => useFiles(tokensText.value));
$("tokens-reset").addEventListener("click", () => useFiles(undefined));

// The demo's own bar.
$("demo-replay").addEventListener("click", () => location.reload());
$("demo-agent-close").addEventListener("click", () => session.agentCloses());
$("demo-net").addEventListener("click", () => {
  const notice = part("network");
  const on = notice.hidden;
  if (on) showNetwork(part("root"), notice, "192.168.1.20");
  else {
    notice.hidden = true;
    delete part("root").dataset.network;
  }
  $("demo-net").setAttribute("aria-pressed", String(on));
});

render();
extras.look(lookMessageOf(undefined));
