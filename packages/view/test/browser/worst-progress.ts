// The worst progress as a tree, drawn by the shell's own `drawProgress` on a made-up `Progress`
// (header-probe.ts carries it into the page). Unit-tested in header-probe.test.ts.

import { Window } from "happy-dom";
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
    return { state, title: `Question ${index + 1} · ${WORDS[state]}`, questionId: `q${index + 1}` };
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
