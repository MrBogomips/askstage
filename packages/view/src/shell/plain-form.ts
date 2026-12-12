// The built-in plain renderer (FR-4; page contract, section 6.3; claim D11): the question's text, its
// options and a free answer, drawn by the shell. A chosen option can be unchosen; the form is not
// built again for an answer it produced itself; the caller redraws it when the question's wording or
// the held answer changes.

import type { BoardQuestion, PlainQuestion } from "@askstage/contract";
import { PAGE_LIMITS } from "@askstage/contract";
import { el, say, theirs } from "./dom.ts";
import { hiddenTitle } from "./hidden-words.ts";
import type { Citations } from "./links/cite.ts";
import { textOf } from "./links/cite.ts";
import { type Child, renderMarkdown } from "./links/markdown.ts";
import { chosenOf, type PlainAnswer, readPlain } from "./plain-answer.ts";
import type { OverLongMemory } from "./plain-overlong.ts";

/** How long typing in the free answer pauses before the form hands the answer over. */
export const FREE_PAUSE_MS = 400;

/** The free answer's `id`, which its label names: one plain form is on screen at a time. */
const FREE_ID = "as-plain-free";

/**
 * What the form shows: its question, the wording, the numbers of its links (a replaced list has new
 * ones, with the same wording: the citations must be drawn again) and the answer in it.
 */
export const plainKeyOf = (question: BoardQuestion, value: unknown): string =>
  `${question.id}:${question.wording}:${(question.links ?? []).map(({ key }) => key).join(",")}:${JSON.stringify(value ?? null)}`;

/** What a drawing of the plain form was made from. */
export type PlainDrawn = {
  readonly id: string;
  readonly wording: number | string;
  /** The held answer's value as JSON text. */
  readonly held: string;
  readonly readOnly: boolean;
};

/**
 * What the user typed in the free answer and the form still holds, kept across a drawing: only when
 * the drawing is of the same question and wording, the form was and is open to answer, and the
 * answer held is the one the form on screen was drawn from or handed over. Any other drawing (the
 * agent changed the held answer, the form closed) shows what the session holds, never a stale text.
 */
export const typedToKeep = (
  before: PlainDrawn | undefined,
  now: PlainDrawn,
  typed: string | undefined,
): string | undefined =>
  before !== undefined &&
  !before.readOnly &&
  !now.readOnly &&
  before.id === now.id &&
  before.wording === now.wording &&
  before.held === now.held
    ? typed
    : undefined;

export type PlainFormOptions = {
  readonly question: BoardQuestion & { readonly plain: PlainQuestion };
  /** The held draft's value, or none. */
  readonly held: unknown;
  readonly readOnly: boolean;
  /** Where an answer over the limit is kept until it is short enough. */
  readonly overLong: OverLongMemory;
  /** The citations of the text and of the descriptions; without them a link is its words. */
  readonly citations?: Citations;
  /**
   * What the user had typed in the free answer of this very wording, not yet handed over, when the
   * form is drawn again for a changed list of links: the text is not lost.
   */
  readonly typed?: string;
  /**
   * The user changed the form: the answer it shows now, or null for none. A promise, when there is
   * one, settles once the session has the answer: until then the form says it is unsent.
   */
  readonly changed: (answer: PlainAnswer | null, key: string) => unknown;
};

/**
 * The attribute of the form's box while what the user typed or chose is not with the session: the
 * free answer was typed and not handed over, or what was handed over has no reply yet. The shell's
 * keyboard Send reads it, so that it never sends an older answer while a newer one is on its way.
 */
export const UNSENT_ATTRIBUTE = "data-unsent";

/** The form, ready to put in the page's place. */
export const plainForm = (options: PlainFormOptions): HTMLElement => {
  const { question, readOnly } = options;
  const { plain } = question;
  const start = chosenOf(options.held);
  const kept = options.overLong.of(question.id, question.wording);
  const chosen = kept === undefined ? start.chosen : new Set(kept.chosen);
  const box = el("div", { "data-shell": "plain", class: "as-plain" });
  const links = question.links ?? [];
  // The text is Markdown, drawn by the Markdown view's builder: markup shows as text, nothing is
  // fetched, and a link is a citation only when it is one of the question's links.
  const text = renderMarkdown(plain.text, () => undefined, undefined, undefined, undefined, {
    noFrontMatter: true,
    link: (target, label) => options.citations?.make(links, target, label) ?? label,
  });
  // The text scrolls in its own box; what asks stays in view under it (EXPERIENCE.md).
  box.append(
    el(
      "div",
      {
        "data-shell": "plain-brief",
        class: "as-brief",
        tabindex: "0",
        role: "region",
        "aria-label": "Question",
      },
      el(
        "div",
        { "data-shell": "plain-text", class: "as-plain-text as-rich", dir: "auto" },
        ...text.nodes,
      ),
    ),
  );
  const foot = el("div", { "data-shell": "plain-foot", class: "as-foot" });
  box.append(foot);
  const free = el("textarea", {
    "data-shell": "plain-free",
    class: "as-free as-field",
    id: FREE_ID,
    rows: "3",
  });
  free.value = kept?.free ?? options.typed ?? start.free;
  // Text kept across a drawing is not with the session either, until the form hands it over.
  let typedNotHandedOver = options.typed !== undefined && options.typed !== start.free;
  let inFlight = 0;
  const markUnsent = () => {
    if (typedNotHandedOver || inFlight > 0) box.setAttribute(UNSENT_ATTRIBUTE, "");
    else box.removeAttribute(UNSENT_ATTRIBUTE);
  };
  markUnsent();
  const buttons: HTMLButtonElement[] = [];
  const note = el("p", { "data-shell": "plain-note", class: "as-warn", role: "status" });
  note.hidden = true;
  const tooLongText = `Too long: not saved. An answer is at most ${PAGE_LIMITS.valueChars.toLocaleString("en")} characters as the agent receives it. Shorten it to save it.`;
  // What the note says of a reading that cannot go to the session: too long, or a text with a
  // character that does not show (or nothing that shows). Its title lists every such character.
  const noteOf = (reading: ReturnType<typeof readPlain>): string | undefined => {
    if ("tooLong" in reading) return tooLongText;
    if ("hidden" in reading) return reading.hidden;
    return undefined;
  };
  let hiddenShown = false;
  const showNote = (reading: ReturnType<typeof readPlain>): void => {
    say(note, noteOf(reading));
    note.title = "hidden" in reading ? hiddenTitle(free.value) : "";
    hiddenShown = "hidden" in reading;
  };
  // Text the box holds when it is drawn (kept, or carried across a drawing) is read as typed text is:
  // one that holds a character that does not show gets its line from the start.
  if (free.value !== "") showNote(readPlain(plain, chosen, free.value));
  const changed = () => {
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(chosen.has(button.dataset.option ?? "")));
    }
    const reading = readPlain(plain, chosen, free.value);
    // An answer over the limit, or with a character that does not show, is never handed over, and
    // its text is never cut, edited or erased: the form keeps it, says so, and the session holds no
    // answer for it until the text is short enough and clean.
    const answer = "answer" in reading ? reading.answer : null;
    showNote(reading);
    options.overLong.set(
      question.id,
      "answer" in reading
        ? undefined
        : { wording: question.wording, chosen: [...chosen], free: free.value },
    );
    typedNotHandedOver = false;
    const handed = options.changed(answer, plainKeyOf(question, answer?.value ?? null));
    if (handed instanceof Promise) {
      inFlight += 1;
      const settled = () => {
        inFlight -= 1;
        markUnsent();
      };
      handed.then(settled, settled);
    }
    markUnsent();
  };
  const list = el("div", { "data-shell": "plain-options", class: "as-options", role: "group" });
  for (const option of plain.options ?? []) {
    const wrap = el("div", { class: "as-option-wrap" });
    // The links the description cites, as citations in a row under the option, outside its button.
    let refs: HTMLElement | undefined;
    const button = el("button", {
      type: "button",
      class: "as-option",
      "data-option": option.id,
      "aria-pressed": String(chosen.has(option.id)),
    });
    // The agent's label in an element of its own: it cannot reorder the shell's word after it.
    button.append(el("span", { class: "as-option-title" }, theirs(option.label)));
    if (option.recommended === true) {
      button.append(
        " ",
        el("span", { "data-shell": "recommended", class: "as-tag" }, "Recommended"),
      );
    }
    if (option.description !== undefined) {
      // Words inside the option's button: a link's label is plain words there, since a control
      // never holds another. The links stand as citations in a row under the option.
      const cited: { target: string; label: string }[] = [];
      const words = renderMarkdown(
        option.description,
        () => undefined,
        undefined,
        undefined,
        undefined,
        {
          noFrontMatter: true,
          words: true,
          link: (target, label): readonly Child[] => {
            cited.push({ target, label: textOf(label) });
            return label;
          },
        },
      );
      button.append(
        el(
          "span",
          { "data-shell": "option-description", class: "as-option-note as-rich", dir: "auto" },
          ...words.nodes,
        ),
      );
      refs = options.citations?.row(links, cited);
    }
    button.disabled = readOnly;
    button.addEventListener("click", () => {
      // A click on a chosen option takes the choice back.
      const was = chosen.has(option.id);
      if (plain.multiple !== true) chosen.clear();
      if (was) chosen.delete(option.id);
      else chosen.add(option.id);
      changed();
    });
    buttons.push(button);
    wrap.append(button);
    if (refs !== undefined && refs.childElementCount > 0) wrap.append(refs);
    list.append(wrap);
  }
  foot.append(list);
  if (plain.free !== false) {
    free.disabled = readOnly;
    // Typing reaches the session after a pause, and at once when the box loses focus.
    let typing: ReturnType<typeof setTimeout> | undefined;
    free.addEventListener("input", () => {
      clearTimeout(typing);
      typedNotHandedOver = true;
      markUnsent();
      // The line for a character that does not show is live, as the other composers' is: it comes
      // with the key, while the answer itself still waits for the pause.
      const reading = readPlain(plain, chosen, free.value);
      if ("hidden" in reading || hiddenShown) showNote(reading);
      // A form no longer on screen hands nothing over: leaving the box already did, on `change`.
      typing = setTimeout(() => {
        if (box.isConnected) changed();
      }, FREE_PAUSE_MS);
    });
    free.addEventListener("change", () => {
      clearTimeout(typing);
      changed();
    });
    foot.append(
      el(
        "label",
        { "data-shell": "plain-free-label", class: "as-free-label", for: FREE_ID },
        "Or write your own answer",
      ),
      free,
      note,
    );
  }
  return box;
};
