// The words for the board's keys, one place (EXPERIENCE.md, section 5, "Keyboard"): how a key is
// written on a Mac (symbols) and elsewhere (Ctrl and words), and the same chord for `aria-keyshortcuts`.
// Cmd on a Mac, Ctrl elsewhere: the modifier of the board's shortcuts.

/** A chord: `mod` is Cmd on a Mac and Ctrl elsewhere. */
export type Chord = {
  readonly key: string;
  readonly mod?: boolean;
  readonly alt?: boolean;
  readonly shift?: boolean;
};

/** Whether the browser runs on a Mac (or an iPad), where the shortcuts use Cmd. */
export const isMac = (): boolean => /Mac|iPhone|iPad/i.test(navigator.platform);

const MAC_KEYS: Readonly<Record<string, string>> = {
  Enter: "↵",
  ArrowDown: "↓",
  ArrowUp: "↑",
  Escape: "esc",
};

const OTHER_KEYS: Readonly<Record<string, string>> = {
  Enter: "Enter",
  ArrowDown: "↓",
  ArrowUp: "↑",
  Escape: "esc",
};

/** What a chord reads as on a key chip: "⌘↵" on a Mac, "Ctrl+Enter" elsewhere. */
export const chordWords = (mac: boolean, chord: Chord): string => {
  const key = (mac ? MAC_KEYS : OTHER_KEYS)[chord.key] ?? chord.key;
  if (mac) {
    return `${chord.alt === true ? "⌥" : ""}${chord.mod === true ? "⌘" : ""}${chord.shift === true ? "⇧" : ""}${key}`;
  }
  return [
    ...(chord.mod === true ? ["Ctrl"] : []),
    ...(chord.alt === true ? ["Alt"] : []),
    ...(chord.shift === true ? ["Shift"] : []),
    key,
  ].join("+");
};

/** What a chord is for `aria-keyshortcuts`: "Meta+Enter" on a Mac, "Control+Enter" elsewhere. */
export const chordAria = (mac: boolean, chord: Chord): string =>
  [
    ...(chord.mod === true ? [mac ? "Meta" : "Control"] : []),
    ...(chord.alt === true ? ["Alt"] : []),
    ...(chord.shift === true ? ["Shift"] : []),
    chord.key === " " ? "Space" : chord.key,
  ].join("+");

/** The chords the header and the review name. */
export const REVIEW_KEY: Chord = { mod: true, key: "Enter" };
export const SILENT_KEY: Chord = { mod: true, shift: true, key: "Enter" };
