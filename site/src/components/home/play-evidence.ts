// The flow whose steps open their source: a click moves the dot to the step and lights the lines it cites.
import { all, one } from "@mrbogomips/components/line/dom";
import { animate } from "@mrbogomips/components/line/travel";
import type { Scene } from "./play";
import { type FlowSizeName, placeOf, type Step, type Variant } from "./scenes";
import { SOURCE_FILE } from "./source";

const MOVE_MS = 500;

export function initEvidence(touched: () => void): Scene {
  const host = one("[data-evidence]")!;
  const cited = JSON.parse(host.dataset.cited!) as Readonly<Record<Step, string>>;
  const drawings = all<SVGSVGElement>("[data-size]", host);
  const name = one("[data-ref-name]", host)!;
  const spec = one("[data-ref='spec']", host)!;
  const code = one("[data-ref='code']", host)!;
  let step: Step = "risk";
  let variant: Variant = "inline";
  let stop = (): void => {};

  const move = (): void => {
    const moves = drawings.map((svg) => {
      const dot = one<SVGCircleElement>("[data-dot]", svg)!;
      return { dot, from: [Number(dot.getAttribute("cx")), Number(dot.getAttribute("cy"))] as const, to: placeOf(svg.dataset.size as FlowSizeName, variant, step) };
    });
    stop();
    stop = animate(MOVE_MS, (share) => {
      for (const { dot, from: [x0, y0], to: [x1, y1] } of moves) {
        dot.setAttribute("cx", String(x0 + (x1 - x0) * share));
        dot.setAttribute("cy", String(y0 + (y1 - y0) * share));
      }
    });
  };

  const open = (what: Step | "spec"): void => {
    host.dataset.at = what;
    for (const button of all("[data-cite]", host)) button.setAttribute("aria-pressed", String(button.dataset.cite === what));
    if (what === "spec") {
      name.textContent = spec.dataset.file!;
      return;
    }
    step = what;
    name.textContent = `${SOURCE_FILE}:${cited[what]}`;
    const [first, last = first] = cited[what].split("-").map(Number) as [number, number?];
    for (const line of all("[data-l]", code)) line.classList.toggle("is-cited", Number(line.dataset.l) >= first && Number(line.dataset.l) <= last);
    const top = one(`[data-l="${first}"]`, code)!;
    code.scrollTo({ top: top.offsetTop - code.clientHeight / 4, behavior: "smooth" });
    move();
  };

  const choose = (next: Variant): void => {
    variant = next;
    host.dataset.variant = next;
    for (const button of all(".var", host)) button.setAttribute("aria-pressed", String(button.dataset.variant === next));
    move();
  };

  host.addEventListener("click", (event) => {
    const target = event.target as Element;
    const place = target.closest<HTMLElement>("[data-cite], [data-step]");
    const option = target.closest<HTMLButtonElement>(".var");
    if (place) open((place.dataset.cite ?? place.dataset.step) as Step | "spec");
    else if (option && !option.disabled && option.dataset.variant !== variant) {
      choose(option.dataset.variant as Variant);
      touched();
    }
  });
  open("risk");

  return {
    answer: () => ({ value: variant, summary: one(`.var[data-variant="${variant}"]`, host)!.dataset.summary! }),
    show: (state) => { for (const button of all<HTMLButtonElement>(".var", host)) button.disabled = state === "sent" || state === "declined"; },
  };
}
