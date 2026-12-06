// A document and a clock for the tests: enough of each for what dom.ts names, and no more.

import type { Clock, Doc, Elem, Root } from "../dom.ts";

export type FakeElem = Elem & {
  readonly tag: string;
  readonly namespace: string | undefined;
  readonly attributes: Map<string, string>;
  readonly children: (FakeElem | string)[];
  readonly listeners: Map<string, Set<() => void>>;
  parent: FakeElem | undefined;
  focused: number;
  /** Runs the listeners of an event, as a browser would. */
  fire(type: string): void;
  /** The element's text, as a reader would get it. */
  text(): string;
  /** Every element under this one, itself included, that has the class. */
  all(className: string): FakeElem[];
  one(className: string): FakeElem;
};

const listening = () => {
  const listeners = new Map<string, Set<() => void>>();
  return {
    listeners,
    addEventListener(type: string, listener: () => void) {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener(type: string, listener: () => void) {
      listeners.get(type)?.delete(listener);
    },
    fire(type: string) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener();
    },
  };
};

const element = (tag: string, namespace?: string): FakeElem => {
  const self: FakeElem = {
    ...listening(),
    tag,
    namespace,
    attributes: new Map(),
    children: [],
    parent: undefined,
    focused: 0,
    setAttribute: (name, value) => void self.attributes.set(name, value),
    removeAttribute: (name) => void self.attributes.delete(name),
    append(...nodes) {
      for (const node of nodes) {
        if (typeof node !== "string") (node as FakeElem).parent = self;
        self.children.push(node as FakeElem | string);
      }
    },
    remove() {
      const siblings = self.parent?.children;
      if (siblings) siblings.splice(siblings.indexOf(self), 1);
      self.parent = undefined;
    },
    get textContent() {
      return self.text();
    },
    set textContent(value: string | null) {
      self.children.length = 0;
      if (value) self.children.push(value);
    },
    focus: () => void self.focused++,
    text: () => self.children.map((c) => (typeof c === "string" ? c : c.text())).join(""),
    all(className) {
      const own = (self.attributes.get("class") ?? "").split(" ").includes(className);
      const below = self.children.flatMap((c) => (typeof c === "string" ? [] : c.all(className)));
      return own ? [self, ...below] : below;
    },
    one(className) {
      const found = self.all(className);
      if (found.length !== 1) throw new Error(`${found.length} elements with class ${className}`);
      return found[0] as FakeElem;
    },
  };
  return self;
};

export type FakeDoc = Doc & ReturnType<typeof listening> & { body: FakeElem };

export const fakeDoc = (): FakeDoc => ({
  ...listening(),
  body: element("body"),
  createElement: (tag) => element(tag),
  createElementNS: (namespace, tag) => element(tag, namespace),
});

export type FakeRoot = Root & { attributes: Map<string, string>; properties: Map<string, string> };

export const fakeRoot = (): FakeRoot => {
  const attributes = new Map<string, string>();
  const properties = new Map<string, string>();
  return {
    attributes,
    properties,
    setAttribute: (name, value) => void attributes.set(name, value),
    removeAttribute: (name) => void attributes.delete(name),
    style: {
      setProperty: (name, value) => void properties.set(name, value),
      removeProperty: (name) => properties.delete(name),
    },
  };
};

export type FakeClock = Clock & {
  /** Moves time on by `ms`, running what falls due, a frame every 16 ms. */
  advance(ms: number): void;
  pending(): number;
};

const FRAME = 16;

export const fakeClock = (): FakeClock => {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const frames = new Map<number, () => void>();
  const runDue = () => {
    for (const [handle, timer] of [...timers]) {
      if (timer.at <= now && timers.delete(handle)) timer.callback();
    }
  };
  const runFrames = () => {
    for (const [handle, callback] of [...frames]) if (frames.delete(handle)) callback();
  };
  return {
    now: () => now,
    setTimeout(callback, ms) {
      timers.set(next, { at: now + ms, callback });
      return next++;
    },
    clearTimeout: (handle) => void timers.delete(handle as number),
    requestAnimationFrame(callback) {
      frames.set(next, callback);
      return next++;
    },
    cancelAnimationFrame: (handle) => void frames.delete(handle as number),
    advance(ms) {
      const end = now + ms;
      runDue();
      while (now < end) {
        now = Math.min(end, now + FRAME);
        runDue();
        runFrames();
      }
    },
    pending: () => timers.size + frames.size,
  };
};
