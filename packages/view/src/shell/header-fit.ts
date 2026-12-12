// The header's type in a small window (threat model, T-4; docs/shell-seams.md, Layout rule). The
// header wraps by the width of its words, and a token file can name a face in which they are far wider
// than in the board's own: a symbol face wraps its buttons and its two notices onto more rows and
// takes the room the main area needs. In a window under 700 px wide or 520 px high the look draws the
// header's type smaller by `font-size-adjust` (`header.css`), by the factor measured here: the width
// of the header's own words in the board's face over their width in the header's face, never above 1.
// The factor is capped at 1: a face whose words are narrower than the board's keeps its size, and the
// board's own face is not changed. What the cap does not hold is a face that lacks the header's
// letters: the words are measured in fallback fonts, but each fallback glyph is drawn scaled by its
// own digit width, so such a face can still be drawn larger through them (threat model, T-14). The
// look reads the result as `--header-adjust`; unset, the header is drawn as it is.

import { SCALARS } from "../look/tokens.ts";

/** The board's own face: what the header is laid out in when no token file names another. */
export const BOARD_FACE = SCALARS["font-sans"];

/**
 * The header's own words in a small window, as they are said in the widest states: the controls'
 * labels, the status's state, the connection's words and the network notice. A test finds each in the
 * shell's sources, so that a change of a word is a change here.
 */
export const HEADER_PHRASES = [
  "Review and send (888)",
  "Review and send",
  "Chat",
  "Help",
  "Close",
  "Agent working",
  "Connection lost: trying again…",
  "On the network · unencrypted",
] as const;

/** The phrases as one string, which is what the two faces are measured on. */
export const HEADER_WORDS: string = HEADER_PHRASES.join(" ");

/**
 * The factor that makes the header's words in a face as wide as they are in the board's: the board's
 * width over the face's, and 1 for a face that is not wider or when either width is not a length (a
 * document with no layout, a face that did not draw).
 */
export const scaleOf = (board: number, face: number): number =>
  Number.isFinite(board) && Number.isFinite(face) && board > 0 && face > board ? board / face : 1;

/**
 * The digit that measures widest in `family`, "8" when they tie or nothing measures: the Send button's
 * sizer is three of it, so that the button keeps its width for any count in a face whose "8" is not
 * its widest digit (threat model, T-4; Issue #132).
 */
export const widestDigit = (measure: Measure, family: string): string => {
  let widest = "8";
  let most = measure.width(family, widest);
  for (const digit of "0123456789") {
    const width = measure.width(family, digit);
    if (Number.isFinite(width) && width > (Number.isFinite(most) ? most : 0)) {
      widest = digit;
      most = width;
    }
  }
  return widest;
};

/** What a browser measures: a text's width in a family, and the family's `ch` as a part of its size. */
export type Measure = {
  readonly width: (family: string, text: string) => number;
  readonly ch: (family: string) => number;
};

type Seams = {
  readonly measure?: Measure;
  /** The document's font set: its `loadingdone` measures again. */
  readonly fonts?: Pick<EventTarget, "addEventListener"> | undefined;
  /** The family the header is drawn in. */
  readonly family?: (header: HTMLElement) => string;
};

const PROBE_SIZE = 100;

/** Measures in a hidden span of the document, which no rule of the shell sizes or adjusts. */
export const domMeasure = (document: Document): Measure => {
  const span = document.createElement("span");
  for (const [name, value] of Object.entries({
    position: "fixed",
    visibility: "hidden",
    "pointer-events": "none",
    "white-space": "pre",
    "font-size": `${PROBE_SIZE}px`,
    "font-size-adjust": "none",
    "font-weight": "400",
    "font-style": "normal",
    "letter-spacing": "normal",
    display: "inline-block",
  })) {
    span.style.setProperty(name, value);
  }
  const taken = (family: string, text: string, width?: string): number => {
    span.style.setProperty("font-family", family);
    span.style.setProperty("width", width ?? "auto");
    span.textContent = text;
    document.body.append(span);
    const measured = span.getBoundingClientRect().width;
    span.remove();
    return measured;
  };
  return {
    width: (family, text) => taken(family, text),
    // 100 `ch` is a hundred advances of "0": its width over a hundred sizes is one advance in sizes.
    ch: (family) => taken(family, "", "100ch") / 100 / PROBE_SIZE,
  };
};

/**
 * Sets `--header-adjust` on `header` from what is measured now: `ch-width` with the value that draws
 * the face at the scale `scaleOf` gives (the scale of its digits' width is the scale of the type), or
 * nothing when the face is not wider. Returns the measure, for the caller to run when the look
 * changes; it runs again when the fonts have loaded.
 */
export const keepHeaderFit = (header: HTMLElement, seams: Seams = {}): (() => void) => {
  const document = header.ownerDocument;
  const measure = seams.measure ?? domMeasure(document);
  const family =
    seams.family ??
    ((node) => document.defaultView?.getComputedStyle(node).fontFamily ?? BOARD_FACE);
  const run = (): void => {
    const face = family(header);
    const scale = scaleOf(
      measure.width(BOARD_FACE, HEADER_WORDS),
      measure.width(face, HEADER_WORDS),
    );
    // The Send button's sizer (`header.css`), unset while "8" is the widest digit.
    const digit = widestDigit(measure, face);
    if (digit === "8") header.style.removeProperty("--send-sizer");
    else header.style.setProperty("--send-sizer", `"Review and send (${digit.repeat(3)})"`);
    const ch = measure.ch(face);
    // A scale of 1 is no adjustment at all, so a narrower face is never enlarged by it; a face with
    // no digit width to scale by is left as it is.
    if (scale >= 1 || !(ch > 0)) {
      header.style.removeProperty("--header-adjust");
      return;
    }
    header.style.setProperty("--header-adjust", `ch-width ${(scale * ch).toFixed(4)}`);
  };
  run();
  (seams.fonts ?? document.fonts)?.addEventListener("loadingdone", run);
  return run;
};
