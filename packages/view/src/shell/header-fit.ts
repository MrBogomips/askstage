// The header's type in a small window (threat model, T-4; docs/shell-seams.md, Layout rule). The
// header wraps by the width of its words, and a token file can name a face in which they are far wider
// than in the board's own: a symbol face wraps its buttons and its two notices onto more rows and
// takes the room the main area needs. In a window under 700 px wide or 520 px high the look draws the
// header's type smaller by `font-size-adjust` (`header.css`), by the factor measured here: the width
// of the header's own words in the board's face over their width in the header's face, never above 1.
// A face whose words are narrower than the board's keeps its size; the board's own face is not
// changed. The look reads the result as `--header-adjust`; unset, the header is drawn as it is.

import { SCALARS } from "../look/tokens.ts";

/** The board's own face: what the header is laid out in when no token file names another. */
export const BOARD_FACE = SCALARS["font-sans"];

/** The header's own words in a small window, as they are said in the widest states. */
export const HEADER_WORDS =
  "Send 888 answers Send answers Chat Help Close Agent working Connection lost: trying again… On the network · unencrypted";

/**
 * The factor that makes the header's words in a face as wide as they are in the board's: the board's
 * width over the face's, and 1 for a face that is not wider or when either width is not a length (a
 * document with no layout, a face that did not draw).
 */
export const scaleOf = (board: number, face: number): number =>
  Number.isFinite(board) && Number.isFinite(face) && board > 0 && face > board ? board / face : 1;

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
    const ch = measure.ch(face);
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
