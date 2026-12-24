// The reader's hand on the home: three questions to answer, one session. What the page says without scripts is the session
// already sent; with them it starts open.
import { all, one } from "@mrbogomips/components/line/dom";
import { animate, travel } from "@mrbogomips/components/line/travel";
import { initEvidence } from "./play-evidence";
import { initRollout } from "./play-rollout";
import { initTalk } from "./play-talk";
import { answerEvent, eventsText, type Answer, type SessionEvent, type State } from "./session";
import { fill, QUESTIONS, type QuestionId } from "./text";

/** What a scene of the page gives the session. */
export interface Scene {
  /** The answer as the page stands now. */
  answer(): Answer;
  /** Called when the state of its question changes. */
  show(state: State): void;
}

const SEND_MS = 2600;

const isShown = (element: Element): boolean => element.getBoundingClientRect().width > 0;

class Session {
  readonly #states = new Map<QuestionId, State>(QUESTIONS.map((id) => [id, "open"]));
  readonly #answers = new Map<QuestionId, Answer>();
  #events: SessionEvent[] = [];
  readonly #labels: Readonly<Record<State, string>>;
  readonly #sendLabels: readonly [string, string, string];
  readonly #send = one("[data-send]")!;

  constructor(host: HTMLElement, private readonly scenes: Readonly<Record<QuestionId, Scene>>) {
    this.#labels = JSON.parse(host.dataset.states!);
    this.#sendLabels = JSON.parse(host.dataset.sendLabels!);
    host.addEventListener("click", (event) => this.#onClick(event));
    this.#render();
  }

  state = (id: QuestionId): State => this.#states.get(id)!;

  /** The page changed after its answer: what was confirmed no longer holds. */
  touched = (id: QuestionId): void => {
    if (this.state(id) !== "ready") return this.#render();
    this.#answers.delete(id);
    this.#set(id, "open");
  };

  #onClick(event: Event): void {
    const button = (event.target as Element).closest<HTMLElement>("button");
    if (!button) return;
    const { confirm, postpone, decline } = button.dataset as Record<string, QuestionId | undefined>;
    if (confirm) this.#confirm(confirm);
    else if (postpone) this.#leave(postpone, "postponed");
    else if (decline) this.#leave(decline, "declined");
    else if ("sendAll" in button.dataset) this.#sendAll();
    else if ("again" in button.dataset) this.#again();
  }

  #isFinal = (id: QuestionId): boolean => ["sent", "declined"].includes(this.state(id));

  #confirm(id: QuestionId): void {
    if (this.#isFinal(id)) return;
    this.#answers.set(id, this.scenes[id].answer());
    this.#set(id, "ready");
  }

  #leave(id: QuestionId, type: "postponed" | "declined"): void {
    if (this.#isFinal(id) || this.state(id) === type) return;
    this.#answers.delete(id);
    this.#events = [...this.#events, { type, questionId: id }];
    this.#set(id, type);
  }

  #sendAll(): void {
    const ready = QUESTIONS.filter((id) => this.state(id) === "ready");
    if (ready.length === 0) return;
    this.#events = [...this.#events, ...ready.map((id) => answerEvent(id, this.#answers.get(id)!))];
    for (const id of ready) this.#set(id, "sent");
    one("[data-again]", this.#send)!.focus();
    this.#draw();
  }

  #again(): void {
    this.#events = [];
    this.#answers.clear();
    for (const id of QUESTIONS) this.#set(id, "open");
    this.#rest();
    one("[data-row] a", this.#send)!.focus();
  }

  #set(id: QuestionId, state: State): void {
    this.#states.set(id, state);
    this.scenes[id].show(state);
    this.#render();
  }

  #render(): void {
    const ready = QUESTIONS.filter((id) => this.state(id) === "ready").length;
    const sent = QUESTIONS.filter((id) => this.state(id) === "sent").length;
    for (const id of QUESTIONS) this.#renderQuestion(id);
    const button = one<HTMLButtonElement>("[data-send-all]", this.#send)!;
    button.disabled = ready === 0;
    button.textContent = fill(this.#sendLabels[Math.min(ready, 2)]!, { n: ready });
    one("[data-again]", this.#send)!.hidden = this.#events.length === 0;
    if (this.#events.length > 0) one("[data-events]", this.#send)!.textContent = eventsText(this.#events);
    one("[data-got]", this.#send)!.classList.toggle("is-on", this.#events.length > 0);
    one("[data-count]", this.#send)!.textContent = sent ? fill((sent === 1 ? this.#send.dataset.sentOne : this.#send.dataset.sentMany)!, { n: sent }) : "";
    one("[data-pill-count]")!.textContent = String(ready);
    one("[data-pill]")!.hidden = ready === 0;
  }

  #renderQuestion(id: QuestionId): void {
    const state = this.state(id);
    for (const label of all(`[data-state-of="${id}"]`)) {
      if (label.textContent !== this.#labels[state]) label.textContent = this.#labels[state];
      label.dataset.state = state;
    }
    const final = this.#isFinal(id);
    for (const button of all<HTMLButtonElement>(`[data-postpone="${id}"], [data-decline="${id}"]`)) button.disabled = final || state === (button.dataset.postpone ? "postponed" : "declined");
    for (const button of all<HTMLButtonElement>(`[data-confirm="${id}"]`)) button.disabled = final || state === "ready";
    const row = one(`[data-row="${id}"]`, this.#send)!;
    const answer = this.#answers.get(id);
    row.dataset.state = state;
    one("[data-row-none]", row)!.hidden = Boolean(answer);
    for (const part of all("[data-row-summary], [data-row-value]", row)) part.hidden = !answer;
    if (!answer) return;
    one("[data-row-summary]", row)!.textContent = answer.summary;
    one("[data-value]", row)!.textContent = JSON.stringify(answer.value);
  }

  /* The line of the session: the dot leaves the question mark, passes a stop for each answer sent and rests at the end. */
  #draw(): void {
    const sent = QUESTIONS.filter((id) => this.state(id) === "sent").length;
    for (const svg of all<SVGSVGElement>(".session__fig", this.#send).filter(isShown)) {
      const line = one<SVGPathElement>("[data-sent-line]", svg)!;
      const way = one<SVGPathElement>('[data-run="session"]', svg)!;
      const dot = one<SVGCircleElement>("[data-dot]", svg)!;
      const stops = all<SVGCircleElement>("[data-answer]", svg);
      svg.classList.add("is-sent");
      animate(SEND_MS, (share) => {
        line.style.strokeDashoffset = String(1 - share);
        const x = Number(dot.getAttribute("cx"));
        for (const stop of stops) stop.classList.toggle("is-on", Number(stop.dataset.answer) < sent && x >= Number(stop.getAttribute("cx")));
      });
      travel(dot, way, 0, way.getTotalLength(), SEND_MS);
    }
  }

  #rest(): void {
    for (const svg of all<SVGSVGElement>(".session__fig", this.#send)) {
      svg.classList.remove("is-sent");
      one<SVGPathElement>("[data-sent-line]", svg)!.style.strokeDashoffset = "1";
      for (const stop of all("[data-answer]", svg)) stop.classList.remove("is-on");
      const way = one<SVGPathElement>('[data-run="session"]', svg)!;
      const { x, y } = way.getPointAtLength(0);
      const dot = one<SVGCircleElement>("[data-dot]", svg)!;
      dot.setAttribute("cx", String(x));
      dot.setAttribute("cy", String(y));
    }
  }
}

function initBoards(host: HTMLElement): void {
  host.addEventListener("click", (event) => {
    const chosen = (event.target as Element).closest<HTMLElement>("button[data-board]");
    if (!chosen) return;
    for (const button of all("button[data-board]", host)) button.setAttribute("aria-pressed", String(button === chosen));
    for (const board of all("[data-board-of]", host)) board.classList.toggle("is-on", board.dataset.boardOf === chosen.dataset.board);
  });
}

/** The way to the review is not needed where the review is, and does not cover the controls of a question. */
function initPill(pill: HTMLElement, places: readonly Element[]): void {
  const inView = new Set<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) inView[isIntersecting ? "add" : "delete"](target);
    pill.classList.toggle("is-away", inView.size > 0);
  });
  for (const place of places) observer.observe(place);
}

export function initHome(): void {
  const host = one("[data-ask-home]");
  if (!host) return;
  const touched = (id: QuestionId) => () => session.touched(id);
  const scenes: Readonly<Record<QuestionId, Scene>> = { rollout: initRollout(touched("rollout")), risk: initEvidence(touched("risk")), retry: initTalk(touched("retry")) };
  const session = new Session(host, scenes);
  initBoards(one("[data-boards]", host)!);
  initPill(one("[data-pill]", host)!, [one("[data-send]", host)!, ...all("[data-confirm]", host)]);
}
