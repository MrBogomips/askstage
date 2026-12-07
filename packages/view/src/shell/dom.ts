// Small DOM helpers. Everything the agent or a page supplied goes in as text, never as markup.

/** The shell's part named `name` by its `data-shell` attribute. */
export const part = <T extends HTMLElement = HTMLElement>(name: string): T => {
  const found = document.querySelector<T>(`[data-shell="${name}"]`);
  if (found === null) throw new Error(`the shell document has no part "${name}"`);
  return found;
};

type Child = Node | string;

/** An element with text children and attributes; `undefined` attributes are left out. */
export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Readonly<Record<string, string | undefined>> = {},
  ...children: readonly Child[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined) node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
};

/** A text of the agent or of a page, isolated for direction: it cannot reorder the shell's words. */
export const theirs = (text: string): HTMLElement => el("bdi", {}, text);

/** Shows a note, or hides it when `text` is undefined. */
/** Said when the connection dropped before a request was answered: it may have been done. */
export const OFFLINE_NOTE =
  "The connection dropped before the session answered. The board says what was sent or closed once it is back; read it before you try again.";

export const say = (node: HTMLElement, text: string | undefined): void => {
  node.hidden = text === undefined;
  node.textContent = text ?? "";
};
