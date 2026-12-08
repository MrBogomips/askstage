// The built-in plain renderer (FR-4; page contract, section 6.3; claim D11): the question's text, its
// options and a free answer, drawn by the shell. A chosen option can be unchosen; the form is not
// built again for an answer it produced itself; the caller redraws it when the question's wording or
// the held answer changes.

import type { BoardQuestion, PlainQuestion } from "@askstage/contract";
import { PAGE_LIMITS } from "@askstage/contract";
import { el, say, theirs } from "./dom.ts";
import { chosenOf, type PlainAnswer, readPlain } from "./plain-answer.ts";
import type { OverLongMemory } from "./plain-overlong.ts";

/** How long typing in the free answer pauses before the form hands the answer over. */
export const FREE_PAUSE_MS = 400;

/** The free answer's `id`, which its label names: one plain form is on screen at a time. */
const FREE_ID = "as-plain-free";

/** What the form shows: its question, the wording and the answer in it. */
export const plainKeyOf = (question: BoardQuestion, value: unknown): string =>
  `${question.id}:${question.wording}:${JSON.stringify(value ?? null)}`;

export type PlainFormOptions = {
  readonly question: BoardQuestion & { readonly plain: PlainQuestion };
  /** The held draft's value, or none. */
  readonly held: unknown;
  readonly readOnly: boolean;
  /** Where an answer over the limit is kept until it is short enough. */
  readonly overLong: OverLongMemory;
  /** The user changed the form: the answer it shows now, or null for none. */
  readonly changed: (answer: PlainAnswer | null, key: string) => void;
};

/** The form, ready to put in the page's place. */
export const plainForm = (options: PlainFormOptions): HTMLElement => {
  const { question, readOnly } = options;
  const { plain } = question;
  const start = chosenOf(options.held);
  const kept = options.overLong.of(question.id, question.wording);
  const chosen = kept === undefined ? start.chosen : new Set(kept.chosen);
  const box = el("div", { "data-shell": "plain", class: "as-plain" });
  box.append(
    el("p", { "data-shell": "plain-text", class: "as-plain-text", dir: "auto" }, plain.text),
  );
  const free = el("textarea", {
    "data-shell": "plain-free",
    class: "as-free as-field",
    id: FREE_ID,
    rows: "3",
  });
  free.value = kept?.free ?? start.free;
  const buttons: HTMLButtonElement[] = [];
  const tooLong = el("p", { "data-shell": "plain-note", class: "as-warn", role: "status" });
  tooLong.hidden = true;
  const tooLongText = `Too long: not saved. An answer is at most ${PAGE_LIMITS.valueChars.toLocaleString("en")} characters as the agent receives it. Shorten it to save it.`;
  if (kept !== undefined) say(tooLong, tooLongText);
  const changed = () => {
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(chosen.has(button.dataset.option ?? "")));
    }
    const reading = readPlain(plain, chosen, free.value);
    // An answer over the limit is never handed over, and its text is never cut or erased: the form
    // keeps it, says so, and the session holds no answer for it until the text is short enough.
    const answer = "tooLong" in reading ? null : reading.answer;
    say(tooLong, "tooLong" in reading ? tooLongText : undefined);
    options.overLong.set(
      question.id,
      "tooLong" in reading
        ? { wording: question.wording, chosen: [...chosen], free: free.value }
        : undefined,
    );
    options.changed(answer, plainKeyOf(question, answer?.value ?? null));
  };
  const list = el("div", { "data-shell": "plain-options", class: "as-options", role: "group" });
  for (const option of plain.options ?? []) {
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
      button.append(
        el(
          "span",
          { "data-shell": "option-description", class: "as-option-note", dir: "auto" },
          option.description,
        ),
      );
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
    list.append(button);
  }
  box.append(list);
  if (plain.free !== false) {
    free.disabled = readOnly;
    // Typing reaches the session after a pause, and at once when the box loses focus.
    let typing: ReturnType<typeof setTimeout> | undefined;
    free.addEventListener("input", () => {
      clearTimeout(typing);
      // A form no longer on screen hands nothing over: leaving the box already did, on `change`.
      typing = setTimeout(() => {
        if (box.isConnected) changed();
      }, FREE_PAUSE_MS);
    });
    free.addEventListener("change", () => {
      clearTimeout(typing);
      changed();
    });
    box.append(
      el(
        "label",
        { "data-shell": "plain-free-label", class: "as-free-label", for: FREE_ID },
        "Or write your own answer",
      ),
      free,
      tooLong,
    );
  }
  return box;
};
