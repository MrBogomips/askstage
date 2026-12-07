// The worst progress the header can be asked to hold, for the sweeps (threat model, T-4): a
// three-digit count, a meter of more than 16 segments (so the dense one) and a figure with its word
// for every state but sent. A real board cannot hold all five figures at once (a closed session has
// no ready or open question), so the sweeps draw it in the page. The drawing is the shell's own
// `drawProgress`, run here on a made-up `Progress` and carried into the page as a tree, so the
// classes and the parts are the ones the shell gives and not a copy. Installed once per page; the
// function it defines returns what restores the progress as it was. A probe that is not installed,
// or a page with no progress part, is an error: a sweep must never pass by measuring nothing.

import { Window } from "happy-dom";
import type { Page } from "playwright";
import { drawProgress } from "../../src/shell/progress.ts";
import type { Progress, ProgressState } from "../../src/shell/progress-model.ts";

/** A node as the page rebuilds it: its namespace, attributes, custom properties and children. */
export type Tree = {
  readonly tag: string;
  readonly ns: string | null;
  readonly attributes: readonly (readonly [string, string])[];
  readonly properties: readonly (readonly [string, string])[];
  readonly children: readonly (Tree | string)[];
};

const STATES: readonly ProgressState[] = ["sent", "ready", "open", "postponed", "declined"];
const WORDS: Readonly<Record<ProgressState, string>> = {
  sent: "Sent",
  ready: "Ready to send",
  open: "Open",
  postponed: "Postponed",
  declined: "Declined",
  unanswered: "Not answered",
};

/** The worst progress there can be: 128 questions (the dense meter), a count of three digits, all five figures. */
export const WORST_PROGRESS: Progress = {
  total: 128,
  sent: 100,
  settled: false,
  segments: Array.from({ length: 128 }, (_, index) => {
    const state = STATES[index % STATES.length] ?? "open";
    return { state, title: `Question ${index + 1} · ${WORDS[state]}` };
  }),
  dense: true,
  rest: [
    { state: "ready", n: 100, word: "ready" },
    { state: "open", n: 100, word: "open" },
    { state: "postponed", n: 100, word: "postponed" },
    { state: "declined", n: 100, word: "declined" },
    { state: "unanswered", n: 100, word: "not answered" },
  ],
  sentence: "100 of 128 sent, 100 ready, 100 open, 100 postponed, 100 declined, 100 not answered",
};

const treeOf = (node: Node): Tree | string => {
  if (node.nodeType !== 1) return node.textContent ?? "";
  const element = node as Element & { style?: CSSStyleDeclaration };
  const style = element.style;
  return {
    tag: element.localName,
    ns: element.namespaceURI,
    attributes: [...element.attributes]
      .filter((attribute) => attribute.name !== "style")
      .map((attribute) => [attribute.name, attribute.value] as const),
    properties: style
      ? Array.from({ length: style.length }, (_, index) => {
          const name = style.item(index);
          return [name, style.getPropertyValue(name)] as const;
        })
      : [],
    children: [...element.childNodes].map(treeOf),
  };
};

/** What the shell's own `drawProgress` puts in the progress part for `progress`, as a tree. */
export const drawnProgress = (progress: Progress = WORST_PROGRESS): readonly (Tree | string)[] => {
  const window = new Window();
  const globals = globalThis as unknown as { document?: unknown };
  const before = globals.document;
  globals.document = window.document;
  try {
    const host = window.document.createElement("span") as unknown as HTMLElement;
    drawProgress(host, progress);
    return [...host.childNodes].map(treeOf);
  } finally {
    if (before === undefined) delete globals.document;
    else globals.document = before;
    window.close();
  }
};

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
