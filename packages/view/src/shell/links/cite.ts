// The citations of a plain question (Issue #162; EXPERIENCE.md, "The plain question"; page contract,
// 3.1; threat model, T-10 and T-16): a link the question's text writes is drawn as a small control in
// the sentence, with its kind's icon and its label, and does what the kind does at one click:
//
// - a web page opens in a new tab (the control is `web-control.ts`'s own `a`, which the Links
//   dialog's row uses too) and the line under the page's head says so;
// - a document for its application is handed to the session process by its number, as the dialog's
//   "Open in its application" is, and the line says what came of it; where that is not offered (a
//   board reached over the network) the control shows that link in the dialog instead;
// - a Markdown file opens in the Markdown view, at the heading the citation names.
//
// A citation is made only for a target that is one of the question's links, which the session process
// derived and numbered, and acts on that link, by its number: what the text says beyond that is
// shown, never acted on. Its label is the agent's, so the control says the kind and the whole target
// in its title and its accessible name, which come from the link and never from the label. The
// controls are held for a second from the question's drawing (`hold.ts`), as every control that opens
// something is (T-16).

import { type BoardLink, kindReadsHere } from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { el } from "../dom.ts";
import { icon, markIcon } from "../icon.ts";
import { Hold, type HoldClock } from "./hold.ts";
import { identifyLink } from "./link-kind.ts";
import type { Child } from "./markdown.ts";
import { type Cited, citedLink, citedTargetOf } from "./model.ts";
import { openOutcome } from "./outcome.ts";
import { Tip } from "./tip.ts";
import { tipContent } from "./tip-words.ts";
import { webAddressOf, webCitation } from "./web-control.ts";
import { CITE_ACTION, KIND_WORDS, OPENED_FILE, OPENED_WEB, type Words } from "./words.ts";

const TIP_ID = "as-cite-tip";

export type CitationDeps = {
  /** Asks the session process to open the file the link `key` names (the board request `open`). */
  readonly open: (key: number) => Promise<Reply>;
  /** Whether the board is reached over the network, where no file is opened. */
  readonly network: () => boolean;
  /**
   * The Markdown view on a Markdown or source link, at the heading or the lines the citation names
   * (`cited`) when there are any.
   */
  readonly readHere: (link: BoardLink, cited: Pick<Cited, "anchor" | "lines">) => void;
  /** The Links dialog, drawn at the link `key`. */
  readonly showInLinks: (key: number) => void;
  /** The line under the page's head: what a direct opening did, or nothing for a clear. */
  readonly said: (words: Words | undefined, outcome?: "asked" | "refused") => void;
  /** The agent replaced the link since the question was drawn: draw it again. */
  readonly replaced: () => void;
  readonly clock?: HoldClock;
};

/** The text of a label's nodes. */
export const textOf = (label: readonly Child[]): string =>
  label.map((child) => (typeof child === "string" ? child : (child.textContent ?? ""))).join("");

export class Citations {
  readonly #deps: CitationDeps;
  readonly #hold: Hold;
  readonly #tip = new Tip(() => document.body, TIP_ID);

  constructor(deps: CitationDeps) {
    this.#deps = deps;
    this.#hold = new Hold(deps.clock);
  }

  /**
   * What stands for a link the text writes, from its target as written and its label's nodes: the
   * citation when `links` hold the target, the label and the target as text when they do not (a link
   * the session process did not derive is never a control).
   */
  make(links: readonly BoardLink[], target: string, label: readonly Child[]): readonly Child[] {
    const cited = citedLink(links, target);
    if (cited === undefined) {
      const same = textOf(label) === target;
      return same ? label : [...label, " (", el("bdi", {}, target), ")"];
    }
    return [this.#control(cited, label)];
  }

  /** A citation made for a link as a control of its own, in a row under an option. */
  row(
    links: readonly BoardLink[],
    cites: readonly { target: string; label: string }[],
  ): HTMLElement {
    const seen = new Set<number>();
    const made: HTMLElement[] = [];
    for (const { target, label } of cites) {
      const cited = citedLink(links, target);
      if (cited === undefined || seen.has(cited.link.key)) continue;
      seen.add(cited.link.key);
      made.push(this.#control(cited, [label]));
    }
    return el("span", { class: "as-option-refs", "data-shell": "option-refs" }, ...made);
  }

  /** The layout moved or the question was drawn a moment ago: what opens something is held. */
  get held(): boolean {
    return this.#hold.active;
  }

  /** The question was drawn (or drawn again): its citations do nothing for a second. */
  holdIn(root: HTMLElement): void {
    this.#tip.hide();
    this.#hold.start([...root.querySelectorAll<HTMLElement>(".as-cite")]);
  }

  /** Lifts the hold, for the form that is gone. */
  release(): void {
    this.#tip.hide();
    this.#hold.clear();
  }

  #control(cited: Cited, label: readonly Child[]): HTMLElement {
    const { link } = cited;
    const whole = citedTargetOf(cited);
    const direct = link.kind === "web" || (link.kind === "document" && !this.#deps.network());
    const action = link.kind === "document" && !direct ? "shows the link" : CITE_ACTION[link.kind];
    // The name opens with what the link is and where it goes, then the agent's words: the label cannot
    // come first and lead the reader.
    const name = `${KIND_WORDS[link.kind]}, ${whole}, ${action}: ${textOf(label)}`;
    // What the link is, drawn from its target alone (`link-kind.ts`); the label is the agent's.
    const identity = identifyLink(link, cited);
    const arrow = icon("out", "s");
    arrow.classList.add("as-cite-out");
    const content: Child[] = [
      ...(identity.mark === undefined ? [] : [markIcon(identity.mark, "s")]),
      ...(identity.word === undefined
        ? []
        : [el("span", { class: "as-cite-kind" }, identity.word)]),
      el("bdi", {}, ...label),
      ...(direct ? [arrow] : []),
    ];
    const control = this.#made(link, cited, label, content, name, direct);
    this.#tip.bind(control, control, () =>
      tipContent(identity, link.kind === "document" && !direct),
    );
    return control;
  }

  #made(
    link: BoardLink,
    cited: Cited,
    label: readonly Child[],
    content: Child[],
    name: string,
    direct: boolean,
  ): HTMLElement {
    const whole = citedTargetOf(cited);
    if (link.kind === "web") {
      const checked = webAddressOf(link.url ?? "");
      if (checked.ok) return this.#web(checked.address, content, name);
      return this.#button(
        content,
        `${KIND_WORDS[link.kind]}, ${whole}, shows the link: ${textOf(label)}`,
        () => this.#deps.showInLinks(link.key),
      );
    }
    if (kindReadsHere(link.kind)) {
      return this.#button(content, name, () => this.#deps.readHere(link, cited), link.key);
    }
    if (!direct) return this.#button(content, name, () => this.#deps.showInLinks(link.key));
    return this.#button(content, name, () => void this.#openFile(link));
  }

  #web(address: string, content: Child[], name: string): HTMLElement {
    const control = webCitation(address, content, name, TIP_ID);
    // The browser opens the tab on this click: the hold cancels it, and says nothing then.
    this.#hold.guard(control);
    control.addEventListener("click", () => {
      if (this.#hold.active) return;
      this.#deps.said([OPENED_WEB, { file: address }], "asked");
    });
    return control;
  }

  #button(content: Child[], name: string, act: () => void, key?: number): HTMLElement {
    const button = el(
      "button",
      {
        type: "button",
        class: "as-cite",
        "aria-label": name,
        "aria-describedby": TIP_ID,
        "data-action": "cite",
        "data-key": key === undefined ? undefined : String(key),
      },
      ...content,
    );
    button.addEventListener("click", (event) => {
      if (!this.#hold.blocks(event)) act();
    });
    return button;
  }

  async #openFile(link: BoardLink): Promise<void> {
    const file = link.file ?? "";
    this.#deps.said(undefined);
    const reply = await this.#deps.open(link.key);
    if (reply.type === "refused" && reply.reason === "unknown-link") {
      this.#deps.replaced();
      return;
    }
    const told = openOutcome(reply, file);
    // The session process only says it asked: the words are the same as the dialog's, with the file.
    if (told.outcome === "asked") this.#deps.said([OPENED_FILE, { file }, "."], "asked");
    else this.#deps.said(told.words, "refused");
  }
}
