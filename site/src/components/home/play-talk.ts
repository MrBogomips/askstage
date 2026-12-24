// The chat: what the reader asks goes round to the agent, and the page comes back rewritten with the choice still on it.
import { all, one } from "@mrbogomips/components/line/dom";
import { travel } from "@mrbogomips/components/line/travel";
import type { Scene } from "./play";
import type { Policy } from "./text";

const ROUND_MS = 1900;

export function initTalk(touched: () => void): Scene {
  const host = one("[data-talk]")!;
  const page = one("[data-retry]", host)!;
  const kept = one("[data-kept]", host)!;
  const log = one("[data-log]", host)!;
  const rewriting = (JSON.parse(one("[data-ask-home]")!.dataset.states!) as Record<string, string>).rewriting!;
  let policy: Policy = "backoff";
  let busy = false;
  let locked = false;

  // The page starts from its first version, the thread from the agent's first message.
  delete page.dataset.none;
  delete page.dataset.wait;
  for (const message of all("[data-msg], [data-reply-to]", host)) message.hidden = true;

  const show = (message: HTMLElement): void => {
    message.hidden = false;
    log.append(message);
  };

  const round = (done: () => void): void => {
    const svg = one<SVGSVGElement>(".talk__loop", host)!;
    const way = one<SVGPathElement>('[data-run="loop"]', svg)!;
    travel(one<SVGCircleElement>("[data-dot]", svg)!, way, 0, way.getTotalLength(), ROUND_MS, done);
  };

  const free = (): void => { for (const button of all<HTMLButtonElement>("[data-ask]", host)) button.disabled = busy || locked || button.dataset.done !== undefined; };

  const ask = (button: HTMLButtonElement): void => {
    const id = button.dataset.ask!;
    const changes = id !== "why";
    busy = true;
    button.dataset.done = "";
    free();
    show(one(`[data-msg="${id}"]`, host)!);
    const state = one('[data-state-of="retry"]', page)!;
    const was = state.textContent;
    if (changes) {
      page.classList.add("is-rewriting");
      state.textContent = rewriting;
    }
    round(() => {
      busy = false;
      free();
      show(one(`[data-reply-to="${id}"]`, host)!);
      if (!changes) return;
      page.classList.remove("is-rewriting");
      page.dataset[id] = "";
      if (state.textContent === rewriting) state.textContent = was;
      kept.hidden = state.dataset.state !== "ready";
    });
  };

  host.addEventListener("click", (event) => {
    const target = event.target as Element;
    const chip = target.closest<HTMLButtonElement>("[data-ask]");
    const row = target.closest<HTMLButtonElement>("[data-policy]");
    if (chip) ask(chip);
    else if (row && !row.disabled && row.dataset.policy !== policy) {
      policy = row.dataset.policy as Policy;
      for (const button of all("[data-policy]", host)) button.setAttribute("aria-pressed", String(button === row));
      kept.hidden = true;
      touched();
    }
  });

  return {
    answer: () => ({ value: { policy }, summary: one(`[data-policy="${policy}"]`, host)!.dataset.summary! }),
    show: (state) => {
      kept.hidden = true;
      locked = state === "sent" || state === "declined";
      for (const button of all<HTMLButtonElement>("[data-policy]", host)) button.disabled = locked;
      free();
    },
  };
}
