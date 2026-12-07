// The worst progress the header can be asked to hold, for the sweeps (threat model, T-4): a
// three-digit count, a meter of more than 16 segments (so the dense one) and a figure with its word
// for every state but sent. A real board cannot hold all five figures at once (a closed session has
// no ready or open question), so the sweeps draw it in the page, with the classes and the parts the
// shell's own drawing gives. Installed once per page; the function it defines returns what restores
// the progress as it was.

import type { Page } from "playwright";

type Probe = { __worstProgress?: () => () => void };

/** Runs in the page: defines `__worstProgress` on the window. */
function install(): void {
  (globalThis as unknown as Probe).__worstProgress = () => {
    const progress = document.querySelector<HTMLElement>('[data-shell="progress"]');
    if (progress === null) return () => {};
    const saved = [...progress.childNodes].map((node) => node.cloneNode(true));
    const make = (tag: string, className: string, ...children: (Node | string)[]) => {
      const node = Object.assign(document.createElement(tag), { className });
      node.append(...children);
      return node;
    };
    const icon = () => {
      const svg = document.querySelector('[data-shell="view"] svg')?.cloneNode(true) as
        | SVGElement
        | undefined;
      svg?.setAttribute("data-size", "s");
      return svg ?? "";
    };
    const states = ["sent", "ready", "open", "postponed", "declined"];
    const meter = make(
      "span",
      "as-meter",
      ...Array.from({ length: 20 }, (_, index) =>
        Object.assign(document.createElement("i"), {
          title: `Question ${index + 1} · Ready to send`,
        }),
      ),
    );
    meter.setAttribute("data-dense", "");
    meter.style.setProperty("--segments", "20");
    for (const [index, segment] of [...meter.children].entries()) {
      segment.setAttribute("data-state", states[index % states.length] ?? "");
    }
    progress.replaceChildren(
      make("span", "as-progress-count", make("b", "", "128"), " of 128 sent"),
      meter,
      make(
        "span",
        "as-progress-rest",
        ...["ready", "open", "postponed", "declined", "unanswered"].map((state) => {
          const figure = make(
            "span",
            "as-count",
            icon(),
            make("b", "", "100"),
            make("span", "as-count-word", state === "unanswered" ? "not answered" : state),
          );
          figure.setAttribute("data-state", state);
          return figure;
        }),
      ),
    );
    return () => progress.replaceChildren(...saved.map((node) => node.cloneNode(true)));
  };
}

/** Defines the worst progress in the page; call again after the page reloads. */
export const installWorstProgress = (page: Page): Promise<void> => page.evaluate(install);

/** Draws the worst progress in the page, and returns what puts it back; runs in the page. */
export const worstProgressInPage = (): (() => void) =>
  (globalThis as unknown as Probe).__worstProgress?.() ?? (() => {});
