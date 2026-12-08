// The worst progress the header can be asked to hold, for the sweeps (threat model, T-4): a
// three-digit count, a meter of more than 16 segments (so the dense one) and a figure with its word
// for every state but sent. A real board cannot hold all five figures at once (a closed session has
// no ready or open question), so the sweeps draw it in the page. The drawing is the shell's own
// `drawProgress`, run here on a made-up `Progress` and carried into the page as a tree, so the
// classes and the parts are the ones the shell gives and not a copy. Installed once per page; the
// function it defines returns what restores the progress as it was. A probe that is not installed,
// or a page with no progress part, is an error: a sweep must never pass by measuring nothing.

import type { Page } from "playwright";
import { drawnProgress, type Tree } from "./worst-progress.ts";

type Probe = { __worstProgress?: () => () => void };

/** Runs in the page: defines `__worstProgress` on the window, drawing `tree` into the progress part. */
function install(tree: readonly (Tree | string)[]): void {
  const build = (node: Tree | string): Node => {
    if (typeof node === "string") return document.createTextNode(node);
    const made = document.createElementNS(node.ns, node.tag);
    for (const [name, value] of node.attributes) made.setAttribute(name, value);
    for (const [name, value] of node.properties) {
      (made as unknown as HTMLElement).style.setProperty(name, value);
    }
    made.append(...node.children.map(build));
    return made;
  };
  (globalThis as unknown as Probe).__worstProgress = () => {
    const progress = document.querySelector<HTMLElement>('[data-shell="progress"]');
    if (progress === null)
      throw new Error("the page has no progress part to draw the worst case in");
    const saved = [...progress.childNodes].map((node) => node.cloneNode(true));
    progress.replaceChildren(...tree.map(build));
    return () => progress.replaceChildren(...saved.map((node) => node.cloneNode(true)));
  };
}

/** Defines the worst progress in the page; call again after the page reloads. */
export const installWorstProgress = (page: Page): Promise<void> =>
  page.evaluate(install, drawnProgress());
