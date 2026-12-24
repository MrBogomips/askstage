// The rollout: two settings that depend on each other, and the staircase they draw. It moves by itself a few times, until
// someone touches it.
import { all, one } from "@mrbogomips/components/line/dom";
import { animate, travel } from "@mrbogomips/components/line/travel";
import type { Scene } from "./play";
import { outcomeOf, stairsPath, START, type Settings } from "./rollout";
import { CLIMBS, FIELDS } from "./scenes";
import type { State } from "./session";
import { fill } from "./text";

const MORPH_MS = 700;
const CLIMB_MS = 2200;
const OUT_MS = 700;
const FIRST_MS = 3000;
const EVERY_MS = 3200;
/** What the opening shows by itself before it rests on the settings the page opens on. */
const SHOWN: readonly Settings[] = [{ percent: 10, hours: 12 }, { percent: 50, hours: 24 }, { percent: 25, hours: 12 }, START];

const isShown = (element: Element): boolean => element.getBoundingClientRect().width > 0;

export function initRollout(touched: () => void): Scene {
  const form = one<HTMLFormElement>("[data-rollout]")!;
  const [percent, hours] = [form.elements.namedItem("percent") as HTMLInputElement, form.elements.namedItem("hours") as HTMLInputElement];
  const room = one(".open")!;
  const outcome = one("[data-outcome]")!;
  const drawings = all<SVGSVGElement>(".open [data-field]");
  const lead = one<SVGSVGElement>(".open__mark")!;
  const reply = one("[data-reply]")!;
  const number = new Intl.NumberFormat(document.documentElement.lang);
  let drawn = START;
  let stop = (): void => {};

  const settings = (): Settings => ({ percent: Number(percent.value), hours: Number(hours.value) });

  const draw = (now: Settings): void => {
    drawn = now;
    for (const svg of drawings) {
      const name = svg.dataset.field!;
      one("[data-stairs]", svg)!.setAttribute("d", stairsPath(FIELDS[name]!, now));
      one('[data-run="climb"]', svg)!.setAttribute("d", CLIMBS[name]!(now));
    }
  };

  const say = (now: Settings): void => {
    const { days, exposed } = outcomeOf(now);
    one("[data-out-days]", outcome)!.textContent = number.format(days);
    one("[data-out-label]", outcome)!.textContent = (days === 1 ? outcome.dataset.oneDay : outcome.dataset.days)!;
    one("[data-out-exposed]", outcome)!.textContent = number.format(exposed);
    one("[data-out-percent]", form)!.textContent = `${now.percent}%`;
    one("[data-out-hours]", form)!.textContent = `${now.hours} h`;
    reply.textContent = fill(reply.dataset.format!, { percent: now.percent, hours: now.hours });
  };

  const morph = (to: Settings, ms: number): void => {
    stop();
    const from = drawn;
    stop = animate(ms, (share) => draw({ percent: from.percent + (to.percent - from.percent) * share, hours: from.hours + (to.hours - from.hours) * share }));
    say(to);
  };

  const place = (dot: SVGCircleElement, way: SVGPathElement): void => {
    const { x, y } = way.getPointAtLength(0);
    dot.setAttribute("cx", String(x));
    dot.setAttribute("cy", String(y));
  };

  /* The dot leaves the question mark and climbs to the end of the page; on a narrow screen it goes out by one edge first. */
  const climb = (): void => {
    const run = (svg: SVGSVGElement, name: string, ms: number, done?: () => void): void => {
      const way = one<SVGPathElement>(`[data-run="${name}"]`, svg)!;
      travel(one<SVGCircleElement>("[data-dot]", svg)!, way, 0, way.getTotalLength(), ms, done);
    };
    for (const svg of drawings.filter(isShown)) {
      if (svg.dataset.field === "down") run(lead, "out", OUT_MS, () => run(svg, "climb", CLIMB_MS));
      else run(svg, "climb", CLIMB_MS);
    }
  };
  const goBack = (): void => {
    for (const svg of drawings) place(one<SVGCircleElement>("[data-dot]", svg)!, one<SVGPathElement>('[data-run="climb"]', svg)!);
    place(one<SVGCircleElement>("[data-dot]", lead)!, one<SVGPathElement>('[data-run="out"]', lead)!);
  };

  let turn = 0;
  let timer: ReturnType<typeof setTimeout>;
  const show = (): void => {
    const next = SHOWN[turn++];
    if (!next) return;
    [percent.value, hours.value] = [String(next.percent), String(next.hours)];
    morph(next, MORPH_MS);
    timer = setTimeout(show, EVERY_MS);
  };
  timer = setTimeout(show, FIRST_MS);
  const rest = (): void => clearTimeout(timer);

  form.addEventListener("pointerdown", rest);
  form.addEventListener("focusin", rest);
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", () => {
    rest();
    morph(settings(), 180);
    touched();
  });

  return {
    answer: () => {
      rest();
      const now = settings();
      return { value: { percentPerWave: now.percent, hoursBetweenWaves: now.hours }, summary: fill(form.dataset.summary!, { percent: now.percent, hours: now.hours }) };
    },
    show: (state: State) => {
      rest();
      room.classList.toggle("is-answered", state === "ready" || state === "sent");
      for (const input of [percent, hours]) input.disabled = state === "sent" || state === "declined";
      if (state === "ready") {
        stop();
        draw(settings());
        climb();
      } else if (state !== "sent") goBack();
    },
  };
}
