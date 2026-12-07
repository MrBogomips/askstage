// The user's board preferences (docs/shell-seams.md, section 5): theme, mode, list form, widths and
// animation. This is a stand-in with the store's final shape: it keeps the values in memory for the
// tab. The session process keeps them for real (Issue #2); its store replaces this file, and what
// imports `preferenceStore` does not change.

export type Preferences = {
  readonly theme: string;
  readonly mode: "dark" | "light" | "system";
  readonly list: "rail" | "strip" | "auto";
  readonly widths: { readonly rail: number; readonly chat: number };
  readonly animation: "on" | "off";
};

export type PreferencePatch = Partial<Omit<Preferences, "widths">> & {
  readonly widths?: Partial<Preferences["widths"]>;
};

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "Neutral",
  mode: "system",
  list: "auto",
  widths: { rail: 280, chat: 330 },
  animation: "on",
};

export const PREFERENCE_LIMITS = {
  widths: { rail: { min: 190, max: 480 }, chat: { min: 230, max: 560 } },
} as const;

type Listener = (now: Preferences) => void;

const listeners = new Set<Listener>();
let current: Preferences | undefined = DEFAULT_PREFERENCES;

export const preferenceStore = {
  /** The values; `undefined` until they are known. */
  get current(): Preferences | undefined {
    return current;
  },
  /** Calls `listener` at once when the values are known, then on each change. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    if (current !== undefined) listener(current);
    return () => listeners.delete(listener);
  },
  /** Changes some values. They apply at once and are rolled back if the session refuses them. */
  set(patch: PreferencePatch): Promise<"saved" | "refused"> {
    const before = current ?? DEFAULT_PREFERENCES;
    current = { ...before, ...patch, widths: { ...before.widths, ...patch.widths } };
    for (const listener of listeners) listener(current);
    return Promise.resolve("saved");
  },
};
