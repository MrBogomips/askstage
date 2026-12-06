// The little of a document the look touches, as types of its own: the look compiles without the
// DOM library, a browser's objects fit these shapes, and so does the fake the tests use.

export interface Elem {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  append(...nodes: (this | string)[]): void;
  remove(): void;
  textContent: string | null;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  focus?(): void;
}

export type Doc = {
  createElement(tag: string): Elem;
  createElementNS(namespace: string, tag: string): Elem;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};

/** The root element, as far as applying tokens goes. */
export type Root = {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  style: { setProperty(name: string, value: string): void; removeProperty(name: string): unknown };
};

/** Time, as the screens need it. A browser's window gives all of it. */
export type Clock = {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  requestAnimationFrame(callback: () => void): unknown;
  cancelAnimationFrame(handle: unknown): void;
};

type Attributes = Readonly<Record<string, string>>;
type Child = Elem | string;

const fill = (element: Elem, attributes: Attributes, children: readonly Child[]): Elem => {
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  // Text goes in as text, never as markup.
  element.append(...children);
  return element;
};

/** An element with its attributes and children. */
export const el = (
  doc: Doc,
  tag: string,
  attributes: Attributes = {},
  ...children: Child[]
): Elem => fill(doc.createElement(tag), attributes, children);

const SVG = "http://www.w3.org/2000/svg";

/** An SVG element with its attributes and children. */
export const svg = (
  doc: Doc,
  tag: string,
  attributes: Attributes = {},
  ...children: Child[]
): Elem => fill(doc.createElementNS(SVG, tag), attributes, children);
