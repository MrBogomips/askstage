// The demo of the look: the board on made-up content, driven by the look module alone. What the
// real shell does (the session, the bridge, the list's logic) is faked here in the plainest way.
//
// NOT A MODEL FOR THE SHELL. The demo fills its frame through `srcdoc` and talks to the page with
// made-up messages. The shell must never do either: a page is a document of its own, served once
// by ticket, and the bridge is the one of docs/page-contract.md (threat model, T-1 and T-2).

import {
  applyLook,
  clockOf,
  DEFAULT_LOOK,
  type Look,
  lookFrom,
  type Mode,
  motionOn,
  type Screen,
  showActivation,
  showClosing,
  tokensOf,
} from "../src/look/index.ts";
import { SAMPLE_PAGE, SAMPLE_TOKEN_FILE } from "./sample-page.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`the demo page has no #${id}`);
  return found as T;
};
const root = document.documentElement;
const shell = document.body;
const env = { doc: document, clock: clockOf(window) };
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const prefersLight = matchMedia("(prefers-color-scheme: light)");

// The look, the theme and the mode: the three things the shell applies.
let look: Look = DEFAULT_LOOK;
let theme = "neutral";
let mode: Mode = prefersLight.matches ? "light" : "dark";
let demoAnimation = true;

const frame = $<HTMLIFrameElement>("page");
const animate = (): boolean => motionOn(look.animation && demoAnimation, reducedMotion.matches);
const sendState = (): void => {
  const state = { type: "state", theme: { mode, tokens: tokensOf(look, theme, mode) } };
  frame.contentWindow?.postMessage(state, "*");
};

const render = (): void => {
  applyLook(root, { ...look, animation: look.animation && demoAnimation }, { theme, mode });
  $("mode").textContent = mode === "dark" ? "Light" : "Dark";
  const select = $<HTMLSelectElement>("theme");
  select.replaceChildren(
    ...look.themes.map((t) => new Option(t.name, t.id, false, t.id === theme)),
  );
  $("demo-animation").textContent = `Animation: ${demoAnimation ? "on" : "off"}`;
  $("demo-animation").setAttribute("aria-pressed", String(demoAnimation));
  $("demo-motion").textContent = reducedMotion.matches
    ? "The system asks for reduced motion: nothing moves."
    : "";
  sendState();
};

$<HTMLSelectElement>("theme").addEventListener("change", (event) => {
  theme = (event.target as HTMLSelectElement).value;
  render();
});
$("mode").addEventListener("click", () => {
  mode = mode === "dark" ? "light" : "dark";
  render();
});
$("list").addEventListener("click", () => {
  const strip = root.dataset.list !== "strip";
  if (strip) root.dataset.list = "strip";
  else delete root.dataset.list;
  $("list").textContent = strip ? "Rail" : "Strip";
});
reducedMotion.addEventListener("change", render);

// The answers bar: one row per question of the current page, the shell's marks first.
type Answer = { id: string; summary: string; value: unknown; mark: "page" | "shell" };
const MARKS = { page: "Produced by the page", shell: "Typed in the shell" };
let answers: Answer[] = [];

const answerRow = (answer: Answer): HTMLLIElement => {
  const value = document.createElement("pre");
  value.className = "as-value";
  value.hidden = true;
  value.textContent = JSON.stringify(answer.value, null, 2);
  const show = document.createElement("button");
  show.type = "button";
  show.className = "as-btn";
  show.textContent = "Show value";
  show.setAttribute("aria-expanded", "false");
  show.addEventListener("click", () => {
    value.hidden = !value.hidden;
    show.textContent = value.hidden ? "Show value" : "Hide value";
    show.setAttribute("aria-expanded", String(!value.hidden));
  });
  const part = (className: string, text: string): HTMLSpanElement => {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    return span;
  };
  const mark = part("as-mark", MARKS[answer.mark]);
  mark.dataset.mark = answer.mark;
  const marks = part("as-answer-marks", "");
  marks.append(mark);
  const row = document.createElement("li");
  row.className = "as-answer";
  row.append(
    part("as-answer-no", `${answer.id} ·`),
    marks,
    part("as-answer-summary", answer.summary),
    show,
    value,
  );
  return row;
};
const showAnswers = (): void => {
  $("answers").replaceChildren(...answers.map(answerRow));
  $("send-list").replaceChildren(...answers.map(answerRow));
};

// The frame: a made-up page for questions 1 and 2, the plain question for question 5. `srcdoc`
// is for this demo only (see the top of the file).
frame.srcdoc = SAMPLE_PAGE;
addEventListener("message", (event) => {
  if (event.source !== frame.contentWindow) return;
  const data = event.data as { type?: string; answers?: Omit<Answer, "mark">[] };
  if (data.type === "ready") sendState();
  if (data.type !== "answer" || !Array.isArray(data.answers) || !$("plain").hidden) return;
  answers = data.answers.map((answer) => ({ ...answer, mark: "page" as const }));
  showAnswers();
});

const PAGES: Record<string, { title: string; plain: boolean; head: string[] }> = {
  delivery: {
    title: "Delivery guarantee and retry policy",
    plain: false,
    head: ["Page by the agent", "pages/delivery.html", "rev 2", "questions 1, 2"],
  },
  retention: {
    title: "Retention by data class",
    plain: false,
    head: ["Page by the agent", "pages/retention.html", "rev 1", "question 3"],
  },
  priorities: {
    title: "Requirement priorities",
    plain: false,
    head: ["Page by the agent", "pages/priorities.html", "rev 3", "question 4"],
  },
  rollout: {
    title: "Rollout order",
    plain: true,
    head: ["Plain question", "no page", "", "question 5"],
  },
};
const plainAnswer = (): void => {
  const chosen = document.querySelector('.as-option[aria-pressed="true"] .as-option-title');
  const typed = $<HTMLTextAreaElement>("free").value.trim();
  const summary = typed || chosen?.textContent || "";
  answers = summary ? [{ id: "5", summary, value: summary, mark: "shell" }] : [];
  showAnswers();
};
const select = (page: string): void => {
  const entry = PAGES[page];
  if (!entry) return;
  for (const item of document.querySelectorAll<HTMLElement>("[data-page]")) {
    if (item.dataset.page === page) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  $("title").textContent = entry.title;
  ["frame-kind", "frame-file", "frame-rev", "frame-questions"].forEach((id, index) => {
    $(id).textContent = entry.head[index] ?? "";
  });
  $("frame-sandbox").hidden = entry.plain;
  $("plain").hidden = !entry.plain;
  frame.hidden = entry.plain;
  if (entry.plain) plainAnswer();
  else frame.srcdoc = SAMPLE_PAGE;
};
for (const item of document.querySelectorAll<HTMLElement>("[data-page]")) {
  item.addEventListener("click", () => select(item.dataset.page ?? ""));
}
for (const option of document.querySelectorAll(".as-option")) {
  option.addEventListener("click", () => {
    for (const other of document.querySelectorAll(".as-option")) {
      other.setAttribute("aria-pressed", String(other === option));
    }
    plainAnswer();
  });
}
$("free").addEventListener("input", plainAnswer);

// Splitters: the pointer, or Left and Right, 16 px a press.
for (const splitter of document.querySelectorAll<HTMLElement>(".as-splitter")) {
  const target = $(splitter.dataset.for ?? "");
  const direction = Number(splitter.dataset.direction);
  const property = `--as-${splitter.dataset.for}-width`;
  const resize = (width: number): void => shell.style.setProperty(property, `${width}px`);
  splitter.addEventListener("pointerdown", (down) => {
    const from = target.getBoundingClientRect().width;
    splitter.setPointerCapture(down.pointerId);
    const move = (event: PointerEvent): void =>
      resize(from + direction * (event.clientX - down.clientX));
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener(
      "pointerup",
      () => splitter.removeEventListener("pointermove", move),
      { once: true },
    );
  });
  splitter.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const step = event.key === "ArrowRight" ? 16 : -16;
    resize(target.getBoundingClientRect().width + direction * step);
  });
}

// The Help menu, the chat and the dialogs.
const help = $("help");
const menu = $("help-menu");
const openMenu = (open: boolean): void => {
  menu.hidden = !open;
  help.setAttribute("aria-expanded", String(open));
};
help.addEventListener("click", () => openMenu(menu.hidden !== false));
addEventListener("keydown", (event) => {
  if (event.key === "Escape") openMenu(false);
});
$("feedback").addEventListener("click", () => {
  openMenu(false);
  $<HTMLDialogElement>("feedback-dialog").showModal();
});
$("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>("message");
  if (!input.value.trim()) return;
  const author = document.createElement("span");
  author.className = "as-msg-author";
  author.textContent = "You";
  const message = document.createElement("p");
  message.className = "as-msg";
  message.dataset.from = "user";
  message.append(author, input.value);
  $("thread").append(message);
  message.scrollIntoView({ block: "end" });
  input.value = "";
});
$("send-all").addEventListener("click", () => $<HTMLDialogElement>("send-dialog").showModal());
$("send-page").addEventListener("click", () => $<HTMLDialogElement>("send-dialog").showModal());

// The screens.
let screen: Screen | undefined;
const activate = (): void => {
  screen?.remove();
  screen = showActivation(env, shell, {
    questions: 5,
    animate: animate(),
    board: shell,
    onLift: () => $("rail").querySelector<HTMLElement>("[aria-current]")?.focus(),
  });
};
let countdown: number | undefined;
const closing = (reason: string): void => {
  clearInterval(countdown);
  screen?.remove();
  screen = showClosing(env, shell, {
    reason,
    figures: { answers: 3, pages: 2, minutes: 12 },
    links: {
      star: "https://github.com/MrBogomips/askstage",
      docs: "https://github.com/MrBogomips/askstage#readme",
    },
    onFeedback: () => {},
    onBug: () => {},
    animate: animate(),
    // Everything of the board; the demo's own bar stays usable, to replay.
    behind: [...shell.children].filter(
      (child) => !child.classList.contains("demo-bar"),
    ) as HTMLElement[],
  });
};
const reopen = (): void => {
  clearInterval(countdown);
  delete root.dataset.closed;
  $("notice").hidden = true;
  $("keep").hidden = false;
  $("status").dataset.agent = "working";
  $("status-text").textContent = "Agent working: rewriting the page of question 4";
};
$("close").addEventListener("click", () => $<HTMLDialogElement>("close-dialog").showModal());
$<HTMLDialogElement>("close-dialog").addEventListener("close", (event) => {
  const choice = (event.target as HTMLDialogElement).returnValue;
  if (choice === "close")
    closing(
      "You closed the session. 4 questions stay open: your agent knows they are not answered.",
    );
  if (choice === "send")
    closing(
      "You closed the session. 2 questions stay open: your agent knows they are not answered.",
    );
});
$("demo-agent-close").addEventListener("click", () => {
  root.dataset.closed = "";
  $("notice").hidden = false;
  $("status").dataset.agent = "closed";
  $("status-text").textContent = "Agent closed the session";
  let left = 15;
  const tick = (): void => {
    $("countdown").textContent = `Closing in ${left} s`;
    if (left-- <= 0) closing("Your agent has what it needs and is back at work.");
  };
  clearInterval(countdown);
  tick();
  countdown = window.setInterval(tick, 1000);
});
$("keep").addEventListener("click", () => {
  clearInterval(countdown);
  $("countdown").textContent = "Kept on screen";
  $("keep").hidden = true;
});
$("close-now").addEventListener("click", () =>
  closing("Your agent has what it needs and is back at work."),
);
$("demo-replay").addEventListener("click", () => {
  reopen();
  activate();
});
$("demo-animation").addEventListener("click", () => {
  demoAnimation = !demoAnimation;
  render();
});
$("demo-net").addEventListener("click", () => {
  $("net").hidden = !$("net").hidden;
  $("demo-net").setAttribute("aria-pressed", String(!$("net").hidden));
});

// A token file, as text: validated value by value, then applied.
const tokensText = $<HTMLTextAreaElement>("tokens-text");
tokensText.value = SAMPLE_TOKEN_FILE;
const useFiles = (user: string | undefined): void => {
  const result = lookFrom(user === undefined ? {} : { user });
  look = result.look;
  if (!look.themes.some((t) => t.id === theme)) theme = "neutral";
  const lines = result.diagnostics.map((d) => {
    const line = document.createElement("li");
    line.textContent = `Ignored · ${d.path || "the file"}: ${d.message}`;
    return line;
  });
  $("tokens-diagnostics").replaceChildren(...lines);
  render();
};
$("demo-tokens").addEventListener("click", () => $<HTMLDialogElement>("tokens-dialog").showModal());
$("tokens-apply").addEventListener("click", () => useFiles(tokensText.value));
$("tokens-reset").addEventListener("click", () => useFiles(undefined));

render();
showAnswers();
activate();
