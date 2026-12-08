// The user's board preferences in the browser (docs/shell-seams.md, section 7.3; AD-11). The session
// process keeps them in a per-user file and sends them in every `state`; this store holds the last
// values it heard, applies a change at once so the look answers a click without waiting, and takes
// it back if the session process refuses it. The look imports `preferenceStore` and never calls into
// the shell; the shell binds the store to its connection and feeds it each `state` through the two
// other exports. The browser keeps nothing: a reload asks the session process again.

import {
  applyPreferencePatch,
  DEFAULT_PREFERENCES,
  PREFERENCE_LIMITS,
  type PreferencePatch,
  type Preferences,
} from "@askstage/contract";
import type { Reply, Request } from "./connection.ts";

export type { PreferencePatch, Preferences };
export { DEFAULT_PREFERENCES, PREFERENCE_LIMITS };

/** The store as the look sees it. */
export type PreferenceStore = {
  /** The values now, a change not yet answered included; undefined until the first state. */
  readonly current: Preferences | undefined;
  /**
   * Called at once when the values are known, then on each change; returns the unsubscribe. A first
   * change refused before any state calls it with the defaults, while `current` is unknown again.
   */
  subscribe(listener: (now: Preferences) => void): () => void;
  /** Applies the change to `current` at once; `refused` when the session process refuses it. */
  set(patch: PreferencePatch): Promise<"saved" | "refused">;
};

/** The part of the shell's connection the store uses. */
export type PreferenceRequester = {
  request(request: Extract<Request, { type: "preferences" }>): Promise<Reply>;
};

type Waiting = { readonly patch: PreferencePatch };

const isEmpty = (patch: PreferencePatch): boolean =>
  Object.keys(patch).length === 0 ||
  (Object.keys(patch).length === 1 &&
    patch.widths !== undefined &&
    Object.keys(patch.widths).length === 0);

const same = (a: Preferences | undefined, b: Preferences | undefined): boolean =>
  a !== undefined &&
  b !== undefined &&
  a.theme === b.theme &&
  a.mode === b.mode &&
  a.list === b.list &&
  a.animation === b.animation &&
  a.advance === b.advance &&
  a.widths.rail === b.widths.rail &&
  a.widths.chat === b.widths.chat;

/**
 * A store, and the two calls the shell makes. The values are the last the session process
 * confirmed, with every change still waiting for its answer applied over them in the order made:
 * a refusal takes out only its own change, and a state that arrives meanwhile never drops one.
 */
export const createPreferenceStore = () => {
  let requester: PreferenceRequester | undefined;
  let confirmed: Preferences | undefined;
  const waiting = new Set<Waiting>();
  const listeners = new Set<(now: Preferences) => void>();
  let shown: Preferences | undefined;

  const compute = (): Preferences | undefined => {
    if (confirmed === undefined && waiting.size === 0) return undefined;
    let values = confirmed ?? DEFAULT_PREFERENCES;
    for (const { patch } of waiting) values = applyPreferencePatch(values, patch);
    return values;
  };

  const tell = (listener: (now: Preferences) => void, now: Preferences): void => {
    try {
      listener(now);
    } catch (error) {
      // A look's bug must not stop the other listeners, nor the shell.
      console.error("a preference listener failed", error);
    }
  };

  const refresh = (): void => {
    const now = compute();
    if (now === undefined) {
      // A first change refused before any state: the values are unknown again, and the listeners,
      // which applied the change at once, go back to the defaults the look draws before a state.
      const told = shown !== undefined;
      shown = undefined;
      if (told) for (const listener of [...listeners]) tell(listener, DEFAULT_PREFERENCES);
      return;
    }
    if (same(now, shown)) return;
    shown = now;
    for (const listener of [...listeners]) tell(listener, now);
  };

  const set = async (patch: PreferencePatch): Promise<"saved" | "refused"> => {
    if (isEmpty(patch)) return "saved";
    if (requester === undefined) return "refused";
    const change: Waiting = { patch };
    waiting.add(change);
    refresh();
    let reply: Reply;
    try {
      reply = await requester.request({ type: "preferences", set: patch });
    } catch {
      reply = { type: "offline", id: 0 };
    }
    // Done: the change joins what is confirmed, so that nothing goes back before the next state.
    if (reply.type === "done")
      confirmed = applyPreferencePatch(confirmed ?? DEFAULT_PREFERENCES, patch);
    waiting.delete(change);
    refresh();
    return reply.type === "done" ? "saved" : "refused";
  };

  const store: PreferenceStore = {
    get current() {
      return shown;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      if (shown !== undefined) tell(listener, shown);
      return () => {
        listeners.delete(listener);
      };
    },
    set,
  };

  return {
    store,
    /** The shell's connection, which carries the requests. */
    bind: (connection: PreferenceRequester): void => {
      requester = connection;
    },
    /** The preferences a `state` carried. */
    feed: (preferences: Preferences): void => {
      confirmed = preferences;
      refresh();
    },
  };
};

const shared = createPreferenceStore();

/** The shell's store: the look imports it. */
export const preferenceStore: PreferenceStore = shared.store;
/** For the shell only: binds the store to its connection when it starts. */
export const bindPreferences = shared.bind;
/** For the shell only: gives the store the preferences of each `state`. */
export const feedPreferences = shared.feed;
