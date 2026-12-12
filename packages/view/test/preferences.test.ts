import { describe, expect, test } from "bun:test";
import { DEFAULT_PREFERENCES, PREFERENCE_LIMITS, type Preferences } from "@askstage/contract";
import type { Reply } from "../src/shell/connection.ts";
import {
  createPreferenceStore,
  DEFAULT_PREFERENCES as EXPORTED_DEFAULTS,
  PREFERENCE_LIMITS as EXPORTED_LIMITS,
  preferenceStore,
} from "../src/shell/preferences.ts";

// Issue #2: the shell's preference store (docs/shell-seams.md, section 7.3): the values from the
// first state, a change applied at once and rolled back if the session process refuses it.

const dark: Preferences = { ...DEFAULT_PREFERENCES, mode: "dark" };

type Sent = { readonly type: "preferences"; readonly set: object };

/** A connection whose replies the test settles by hand, in any order. */
const fakeConnection = () => {
  const sent: Sent[] = [];
  const settle: ((reply: Reply) => void)[] = [];
  return {
    sent,
    connection: {
      request: (request: Sent) => {
        sent.push(request);
        return new Promise<Reply>((resolve) => settle.push(resolve));
      },
    },
    done: (at = 0) => settle[at]?.({ version: "1.2", type: "done", id: at + 1 }),
    refuse: (at = 0) =>
      settle[at]?.({ version: "1.2", type: "refused", id: at + 1, reason: "invalid", detail: "x" }),
    offline: (at = 0) => settle[at]?.({ type: "offline", id: at + 1 }),
  };
};

const started = () => {
  const made = createPreferenceStore();
  const link = fakeConnection();
  made.bind(link.connection);
  const heard: Preferences[] = [];
  made.store.subscribe((now) => heard.push(now));
  return { ...made, ...link, heard };
};

describe("what the module exports", () => {
  test("the contract's defaults and limits, as the look reads them", () => {
    expect(EXPORTED_DEFAULTS).toBe(DEFAULT_PREFERENCES);
    expect(EXPORTED_LIMITS).toBe(PREFERENCE_LIMITS);
  });

  test("one store for the shell, with the three members of section 7.3 and no more", () => {
    expect(Object.keys(preferenceStore).sort()).toEqual(["current", "set", "subscribe"]);
    expect(preferenceStore.current).toBeUndefined();
  });
});

describe("the values", () => {
  test("are unknown until the first state, then are the state's", () => {
    const { store, feed } = started();
    expect(store.current).toBeUndefined();
    feed(dark);
    expect(store.current).toEqual(dark);
  });

  test("a listener is called at once when the values are known, and not before", () => {
    const { store, feed, heard } = started();
    expect(heard).toEqual([]);
    feed(dark);
    expect(heard).toEqual([dark]);
    const late: Preferences[] = [];
    store.subscribe((now) => late.push(now));
    expect(late).toEqual([dark]);
  });

  test("a state that differs only in advance calls the listeners (Issue #91)", () => {
    const { feed, heard } = started();
    feed(dark);
    feed({ ...dark, advance: "off" });
    expect(heard.map((now) => now.advance)).toEqual(["on", "off"]);
  });

  test("a change of advance is applied at once and sent as the one key", async () => {
    const { store, feed, sent, done } = started();
    feed(dark);
    const saved = store.set({ advance: "off" });
    expect(store.current?.advance).toBe("off");
    expect(sent).toEqual([{ type: "preferences", set: { advance: "off" } }]);
    done();
    expect(await saved).toBe("saved");
  });

  test("a state that holds the same values calls nobody", () => {
    const { feed, heard } = started();
    feed(dark);
    feed({ ...dark, widths: { ...dark.widths } });
    expect(heard).toHaveLength(1);
  });

  test("a changed state calls every listener, and a listener that left is not called", () => {
    const { store, feed, heard } = started();
    const other: Preferences[] = [];
    const leave = store.subscribe((now) => other.push(now));
    feed(DEFAULT_PREFERENCES);
    leave();
    feed(dark);
    expect(heard).toEqual([DEFAULT_PREFERENCES, dark]);
    expect(other).toEqual([DEFAULT_PREFERENCES]);
  });

  test("a listener that throws is reported and does not stop the others", () => {
    const { store, feed, heard } = started();
    store.subscribe(() => {
      throw new Error("a look's bug");
    });
    const reported: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => reported.push(args);
    try {
      feed(dark);
    } finally {
      console.error = original;
    }
    expect(heard).toEqual([dark]);
    expect(reported).toHaveLength(1);
  });
});

describe("a change", () => {
  test("applies to the current values at once, and is saved when the session process says done", async () => {
    const { store, feed, heard, sent, done } = started();
    feed(DEFAULT_PREFERENCES);
    const result = store.set({ mode: "dark", widths: { chat: 360 } });
    expect(store.current).toEqual({
      ...DEFAULT_PREFERENCES,
      mode: "dark",
      widths: { rail: 280, chat: 360 },
    });
    expect(sent).toEqual([{ type: "preferences", set: { mode: "dark", widths: { chat: 360 } } }]);
    done();
    expect(await result).toBe("saved");
    expect(store.current?.mode).toBe("dark");
    // One call for the state, one for the change; the reply calls nobody again.
    expect(heard).toHaveLength(2);
  });

  test("is rolled back when the session process refuses it", async () => {
    const { store, feed, heard, refuse } = started();
    feed(dark);
    const result = store.set({ mode: "light", list: "rail" });
    expect(store.current).toMatchObject({ mode: "light", list: "rail" });
    refuse();
    expect(await result).toBe("refused");
    expect(store.current).toEqual(dark);
    expect(heard.at(-1)).toEqual(dark);
  });

  test("is rolled back when the connection is down", async () => {
    const { store, feed, offline } = started();
    feed(dark);
    const result = store.set({ mode: "light" });
    offline();
    expect(await result).toBe("refused");
    expect(store.current).toEqual(dark);
  });

  test("a refusal never undoes a later change that is still waiting", async () => {
    const { store, feed, refuse, done } = started();
    feed(DEFAULT_PREFERENCES);
    const first = store.set({ mode: "dark" });
    const second = store.set({ list: "rail" });
    expect(store.current).toMatchObject({ mode: "dark", list: "rail" });
    refuse(0);
    expect(await first).toBe("refused");
    expect(store.current).toMatchObject({ mode: "system", list: "rail" });
    done(1);
    expect(await second).toBe("saved");
    expect(store.current).toMatchObject({ mode: "system", list: "rail" });
  });

  test("a state that arrives meanwhile does not drop a change still waiting", async () => {
    const { store, feed, done } = started();
    feed(DEFAULT_PREFERENCES);
    const result = store.set({ mode: "dark" });
    feed({ ...DEFAULT_PREFERENCES, theme: "Violet" });
    expect(store.current).toMatchObject({ theme: "Violet", mode: "dark" });
    done();
    await result;
    expect(store.current).toMatchObject({ theme: "Violet", mode: "dark" });
  });

  test("between done and the state that follows, the values do not go back", async () => {
    const { store, feed, heard, done } = started();
    feed(DEFAULT_PREFERENCES);
    const result = store.set({ mode: "dark" });
    done();
    await result;
    const calls = heard.length;
    feed({ ...DEFAULT_PREFERENCES, mode: "dark" });
    expect(heard).toHaveLength(calls);
    expect(store.current?.mode).toBe("dark");
  });

  test("answers refused at once, sending nothing, before the shell has bound a connection", async () => {
    const { store } = createPreferenceStore();
    expect(await store.set({ mode: "dark" })).toBe("refused");
    expect(store.current).toBeUndefined();
  });

  test("before the first state applies to the defaults", async () => {
    const { store, done, sent } = started();
    const result = store.set({ mode: "dark" });
    expect(store.current).toEqual(dark);
    expect(sent).toHaveLength(1);
    done();
    expect(await result).toBe("saved");
  });

  test("a first change refused before any state leaves the values unknown", async () => {
    const { store, refuse } = started();
    const result = store.set({ mode: "dark" });
    expect(store.current).toEqual(dark);
    refuse();
    expect(await result).toBe("refused");
    expect(store.current).toBeUndefined();
  });

  test("a first change refused before any state tells the listeners the defaults (#46)", async () => {
    const { store, refuse, heard } = started();
    const result = store.set({ mode: "dark" });
    expect(heard).toEqual([dark]);
    refuse();
    await result;
    // The look applied the change at once: it is told to go back, as after a refusal past a state.
    expect(heard).toEqual([dark, DEFAULT_PREFERENCES]);
  });

  test("after a refusal before any state, the next change and the first state reach the listeners", async () => {
    const { store, refuse, feed, heard } = started();
    const first = store.set({ mode: "dark" });
    refuse();
    await first;
    void store.set({ mode: "dark" });
    expect(heard).toEqual([dark, DEFAULT_PREFERENCES, dark]);
    feed(DEFAULT_PREFERENCES);
    expect(heard.at(-1)).toEqual(dark);
  });

  test("a change that names nothing is saved without a request", async () => {
    const { store, feed, sent } = started();
    feed(dark);
    expect(await store.set({})).toBe("saved");
    expect(await store.set({ widths: {} })).toBe("saved");
    expect(sent).toEqual([]);
  });

  test("never changes the values it was given or the defaults", async () => {
    const { store, feed, done } = started();
    feed(DEFAULT_PREFERENCES);
    const result = store.set({ widths: { rail: 300 } });
    done();
    await result;
    expect(DEFAULT_PREFERENCES.widths).toEqual({ rail: 280, chat: 330 });
  });
});
