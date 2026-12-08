// The header's progress, drawn from `progress-model.ts` (docs/shell-seams.md, section 2): the count,
// the meter and the figures for the other states. The three parts are `aria-hidden`; a visually
// hidden text says the whole of it as a sentence. Nothing here is read from text: a question's state is
// the model's, and every word is the shell's own.

import { el } from "./dom.ts";
import { icon } from "./icon.ts";
import type { Figure, Progress, ProgressState } from "./progress-model.ts";

/** The icon of a state: an open question has the dashed circle, as a question not answered has. */
const ICON_OF: Readonly<Record<ProgressState, Parameters<typeof icon>[0]>> = {
  sent: "sent",
  ready: "ready",
  open: "unanswered",
  postponed: "postponed",
  declined: "declined",
  unanswered: "unanswered",
};

const countOf = (progress: Progress): HTMLElement =>
  el(
    "span",
    { "data-shell": "progress-count", class: "as-progress-count", "aria-hidden": "true" },
    ...(progress.settled ? [icon("check")] : []),
    el("b", {}, String(progress.sent)),
    ` of ${progress.total} sent`,
  );

const meterOf = (progress: Progress): HTMLElement => {
  const meter = el(
    "span",
    {
      "data-shell": "progress-meter",
      class: "as-meter",
      "aria-hidden": "true",
      ...(progress.dense ? { "data-dense": "" } : {}),
    },
    // A segment is a pointer's shortcut to a question the list also reaches (Issue #91): no button,
    // no tab stop. Past 16 questions the one bar selects nothing, so no segment names a question.
    ...progress.segments.map((segment) =>
      el("i", {
        "data-state": segment.state,
        title: segment.title,
        ...(progress.dense ? {} : { "data-question": segment.questionId }),
      }),
    ),
  );
  // The width follows the number of segments: set on the element, never in a `style` attribute.
  meter.style.setProperty("--segments", String(progress.total));
  return meter;
};

const figureOf = (figure: Figure): HTMLElement =>
  el(
    "span",
    { class: "as-count", "data-state": figure.state, title: `${figure.n} ${figure.word}` },
    icon(ICON_OF[figure.state], "s"),
    el("b", {}, String(figure.n)),
    el("span", { class: "as-count-word" }, figure.word),
  );

/** Where a click on a segment goes, by the host that drew the meter: the latest given. */
const selecting = new WeakMap<HTMLElement, (questionId: string) => void>();

/** What a part last drew, so that a state that changes nothing here draws nothing. */
const drawn = new WeakMap<HTMLElement, string>();

/**
 * Draws `progress` in the `progress` part; hidden when the board holds no question. A click on a
 * segment of the meter calls `select` with its question (Issue #91).
 */
export const drawProgress = (
  host: HTMLElement,
  progress: Progress,
  select?: (questionId: string) => void,
): void => {
  if (select === undefined) selecting.delete(host);
  else selecting.set(host, select);
  host.hidden = progress.total === 0;
  const signature = JSON.stringify([progress.sentence, progress.segments, progress.settled]);
  if (drawn.get(host) === signature) return;
  drawn.set(host, signature);
  // The sentence is the region's own text, visually hidden: a live region announces a change of its
  // text once and politely, where a change of its name is not reliably announced.
  host.removeAttribute("aria-label");
  const meter = meterOf(progress);
  meter.addEventListener("click", (event) => {
    const segment = (event.target as Element | null)?.closest<HTMLElement>("i[data-question]");
    const questionId = segment?.dataset.question;
    if (questionId !== undefined) selecting.get(host)?.(questionId);
  });
  host.replaceChildren(
    countOf(progress),
    meter,
    el(
      "span",
      { "data-shell": "progress-rest", class: "as-progress-rest", "aria-hidden": "true" },
      ...progress.rest.map(figureOf),
    ),
    el("span", { "data-shell": "progress-text", class: "as-visually-hidden" }, progress.sentence),
  );
};
