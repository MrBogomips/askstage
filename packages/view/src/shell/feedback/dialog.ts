// The feedback dialog (EXPERIENCE.md, Feedback, steps 3 to 5): the agent's draft in fields the user
// edits in place, a session picture, and "Continue on GitHub", which opens the prefilled new-Issue
// page and only then saves the picture in the project. Nothing in the dialog reaches the agent.

import {
  type BoardFeedback,
  MEDIA_FOLDER,
  PICTURE_TOKEN_HEADER,
  type PictureSavedBody,
  picturePath,
  type RevealAs,
  withPictures,
} from "@askstage/contract";
import type { Reply } from "../connection.ts";
import { part, say } from "../dom.ts";
import { leavePage } from "../leave-page.ts";
import { Hold, type HoldClock } from "../links/hold.ts";
import { canCapture, NotATab, pngOf, takePicture } from "./capture.ts";
import { DraftState, handOver } from "./hand-over.ts";

export type DialogDeps = {
  readonly askId: string;
  readonly token: string;
  /** Called after the dialog closed, whatever closed it: it may have covered the page's head line. */
  readonly overlayClosed: () => void;
  /** Draws one frame of the shared tab on the canvas; the browser's own sharing unless a test gives one. */
  readonly take?: (canvas: HTMLCanvasElement) => Promise<void>;
  /**
   * Asks the session process to show the saved picture it numbered `picture` in the file manager
   * (board protocol 1.5): the one request the dialog makes of it, by that number and never a path.
   */
  readonly reveal: (picture: number) => Promise<Reply>;
  /** The time the hold on the control reads; the system's by default. */
  readonly clock?: HoldClock;
};

/** What the control is called, by how the session shows the picture (EXPERIENCE.md, Feedback, step 5). */
const REVEAL_LABELS: Readonly<Record<RevealAs, string>> = {
  file: "Show in Finder",
  folder: "Open its folder",
};

/** Said when the file manager could not be started; the path is the one the dialog names. */
const revealFailed = (path: string): string =>
  `The folder could not be opened. The picture is at ${path}.`;

/**
 * The offer to show the saved picture in the session's answer, or undefined when there is none or
 * it is not exactly a positive integer number and one of the two ways.
 */
const revealOf = (
  body: Partial<PictureSavedBody>,
): NonNullable<PictureSavedBody["reveal"]> | undefined => {
  const offer: unknown = body.reveal;
  if (typeof offer !== "object" || offer === null) return undefined;
  const { key, as } = offer as { key?: unknown; as?: unknown };
  if (typeof key !== "number" || !Number.isSafeInteger(key) || key < 1) return undefined;
  return as === "file" || as === "folder" ? { key, as } : undefined;
};

const SAVED_PATH = new RegExp(`^${MEDIA_FOLDER.replaceAll(".", "\\.")}/[\\w.-]+\\.png$`);

const SAVE_FAILED: Readonly<Record<number, string>> = {
  413: "it is over 8 MiB",
  429: "this session saved 20 pictures already",
  500: "the project folder could not take it",
};

/** Where this tab keeps the highest draft revision it opened the dialog for. */
const seenKey = (askId: string): string => `askstage:feedback-seen:${askId}`;

const readSeen = (askId: string): number => {
  try {
    return Number(sessionStorage.getItem(seenKey(askId)) ?? 0) || 0;
  } catch {
    return 0;
  }
};

export class FeedbackDialog {
  readonly #deps: DialogDeps;
  readonly #state: DraftState;
  #picture = false;
  /** The kept picture's file once saved: Continue again does not save it twice. */
  #savedPath: string | undefined;
  /** How the session offered to show the saved picture, and by which number: with `#savedPath`, never apart. */
  #reveal: NonNullable<PictureSavedBody["reveal"]> | undefined;
  /**
   * The control is held for a second after it is drawn (threat model, T-14, as a link's is, T-16):
   * the save makes its row appear, which can put it where Continue stood when it was pressed, so a
   * second press aimed at Continue does nothing.
   */
  readonly #hold: Hold;
  /** A request to show it is waiting for its answer: a second press meanwhile sends none. */
  #revealing = false;
  /** A save in progress: a second Continue meanwhile starts none. */
  #saving = false;
  /** Counts each picture taken or removed: a save that ends after a change saved another one. */
  #shot = 0;
  /** Continue came during a save: the picture kept then is saved once that one ends. */
  #saveAgain = false;
  /** Where a picture removed or replaced during its save went: said until the user saves again. */
  #orphans: string[] = [];
  /** The browser is asking to share or taking the picture: the dialog stays aside. */
  #capturing = false;
  /** The board heard that this opening closed: once for each. */
  #told = true;

  constructor(deps: DialogDeps) {
    this.#deps = deps;
    this.#state = new DraftState(readSeen(deps.askId));
    this.#hold = new Hold(deps.clock);
    for (const name of ["feedback-title", "feedback-body"]) {
      part(name).addEventListener("input", () => this.#state.edited());
    }
    part("feedback-use-newer").addEventListener("click", () => {
      const newer = this.#state.useNewer();
      if (newer !== undefined) this.#fill(newer);
    });
    // The board hears of the close in the same task as the click or the key, not at the dialog's
    // `close` event, which the browser queues: Send must be held from the moment the dialog goes.
    part("feedback-close").addEventListener("click", () => {
      this.#dialog.close();
      this.#tell();
    });
    this.#dialog.addEventListener("cancel", () => this.#tell());
    // A `close` event is queued by the browser: one that comes after the dialog opened again (a
    // Capture that ended at once) belongs to the opening before, and the open one has not closed.
    this.#dialog.addEventListener("close", () => {
      if (!this.#dialog.open) this.#tell();
    });
    part("feedback-continue").addEventListener("click", () => this.#continue());
    part("capture").addEventListener("click", () => void this.#capture());
    part("shot-remove").addEventListener("click", () => this.#keepPicture(false));
    part("feedback-reveal").addEventListener("click", (event) => void this.#showPicture(event));
    part("shot-zoom").addEventListener("click", () => this.#zoom(!this.#zoomed));
  }

  get hasDraft(): boolean {
    return this.#state.shown !== undefined;
  }

  /** The agent's draft as the latest state carries it. */
  heard(feedback: BoardFeedback | undefined): void {
    if (feedback === undefined) return;
    const heard = this.#state.hear(feedback);
    if (heard === "none") return;
    if (heard === "newer") {
      part("feedback-newer").hidden = false;
      this.#remember();
      this.open();
      return;
    }
    this.#fill(feedback);
    if (heard === "open") {
      this.#remember();
      this.open();
    }
  }

  /** Shows the dialog with the draft and the edits it holds. */
  open(): void {
    if (this.#state.shown === undefined || this.#dialog.open || this.#capturing) return;
    part("capture").hidden = !canCapture(part("root"));
    this.#show();
  }

  /**
   * Every opening, the first and the one after a Capture: the board has not heard of its close yet.
   * A control for a saved picture is drawn again with the dialog, so it is held again (T-14).
   */
  #show(): void {
    this.#told = false;
    leavePage();
    this.#dialog.showModal();
    if (this.#reveal !== undefined) this.#hold.start([part("feedback-reveal")]);
  }

  #tell(): void {
    if (this.#told) return;
    this.#told = true;
    this.#deps.overlayClosed();
  }

  get #dialog(): HTMLDialogElement {
    return part<HTMLDialogElement>("feedback");
  }

  #fill(feedback: BoardFeedback): void {
    part<HTMLInputElement>("feedback-title").value = feedback.title;
    part<HTMLTextAreaElement>("feedback-body").value = withPictures(
      feedback.body,
      this.#picture ? 1 : 0,
    );
    part("feedback-newer").hidden = true;
    say(part("feedback-note"), undefined);
  }

  #remember(): void {
    try {
      sessionStorage.setItem(seenKey(this.#deps.askId), String(this.#state.seen));
    } catch {
      // Without storage, a reload opens the dialog for the latest draft again: no harm.
    }
  }

  async #capture(): Promise<void> {
    say(part("feedback-note"), undefined);
    // The dialog steps aside, so that the picture shows the session and not the dialog over it.
    // The board is uncovered until the dialog shows again, so the board is told now, once:
    // the close event that follows finds it told.
    const dialog = this.#dialog;
    this.#tell();
    dialog.close();
    this.#capturing = true;
    try {
      await (this.#deps.take ?? takePicture)(part<HTMLCanvasElement>("shot-preview"));
    } catch (error) {
      say(
        part("feedback-note"),
        error instanceof NotATab
          ? "No picture: share this tab, not a window or the screen, which would show the board's address and its token."
          : "No picture: the browser's sharing was refused or stopped.",
      );
      return;
    } finally {
      this.#capturing = false;
      if (!dialog.open) this.#show();
    }
    this.#orphaned(this.#savedPath, "replaced");
    this.#forgetSaved();
    say(part("feedback-saved"), this.#orphanNote());
    this.#keepPicture(true);
  }

  /** The saved picture is no longer the one kept: there is no path to name and nothing to show. */
  #forgetSaved(): void {
    // Its failure note names that file: it goes with the picture; any other note stays.
    const note = part("feedback-note");
    if (this.#savedPath !== undefined && note.textContent === revealFailed(this.#savedPath)) {
      say(note, undefined);
    }
    this.#savedPath = undefined;
    this.#setReveal(undefined);
  }

  /** Draws the control for the offer, or takes it away. */
  #setReveal(offer: NonNullable<PictureSavedBody["reveal"]> | undefined): void {
    this.#reveal = offer;
    const control = part<HTMLButtonElement>("feedback-reveal");
    control.hidden = offer === undefined;
    control.textContent = offer === undefined ? "" : REVEAL_LABELS[offer.as];
    if (offer === undefined) this.#hold.clear();
    else this.#hold.start([control]);
  }

  /**
   * Asks the session process to show the saved picture, by its number. Whatever does not end in
   * `done` (a refusal, a board that is offline, a request that could not be made) says that the
   * folder could not be opened and where the picture is, and the control stays. An answer that
   * comes after the picture was removed or replaced says nothing: the control is gone.
   */
  async #showPicture(event: Event): Promise<void> {
    if (this.#hold.blocks(event)) return;
    const offer = this.#reveal;
    const path = this.#savedPath;
    if (offer === undefined || path === undefined || this.#revealing) return;
    this.#revealing = true;
    const control = part<HTMLButtonElement>("feedback-reveal");
    control.disabled = true;
    let shown = false;
    try {
      shown = (await this.#deps.reveal(offer.key)).type === "done";
    } catch {
      shown = false;
    } finally {
      this.#revealing = false;
      control.disabled = false;
    }
    if (this.#reveal !== offer) return;
    const note = part("feedback-note");
    if (!shown) say(note, revealFailed(path));
    // A success takes away only its own earlier failure, never another note (Continue's refusal).
    else if (note.textContent === revealFailed(path)) say(note, undefined);
  }

  /** A saved picture the dialog no longer keeps: its file stays, and the dialog says where. */
  #orphaned(path: string | undefined, what: "removed" | "replaced"): void {
    if (path === undefined) return;
    this.#orphans.push(
      `The picture you ${what} was saved at ${path}: delete it there if you do not want it.`,
    );
  }

  /** What the dialog says about those files; undefined when there are none. */
  #orphanNote(): string | undefined {
    return this.#orphans.length === 0 ? undefined : this.#orphans.join(" ");
  }

  /** The same, to follow another sentence. */
  #orphanTail(): string {
    const note = this.#orphanNote();
    return note === undefined ? "" : ` ${note}`;
  }

  get #zoomed(): boolean {
    return part("shot-preview").hasAttribute("data-zoom");
  }

  /** The preview at its own size in a box that scrolls, to be read, or back to its thumbnail. */
  #zoom(on: boolean): void {
    part("shot-preview").toggleAttribute("data-zoom", on);
    const button = part("shot-zoom");
    button.textContent = on ? "Smaller" : "Full size";
    button.setAttribute("aria-pressed", String(on));
  }

  #keepPicture(keep: boolean): void {
    this.#picture = keep;
    this.#shot += 1;
    // A Continue asked for the picture it saw, not this one.
    this.#saveAgain = false;
    if (!keep) {
      this.#orphaned(this.#savedPath, "removed");
      this.#forgetSaved();
      say(part("feedback-saved"), this.#orphanNote());
    }
    if (!keep) this.#zoom(false);
    for (const name of ["shot-preview", "shot-warning", "shot-remove", "shot-zoom"]) {
      part(name).hidden = !keep;
    }
    part("capture").textContent = keep ? "Capture again" : "Capture";
    const body = part<HTMLTextAreaElement>("feedback-body");
    body.value = withPictures(body.value, keep ? 1 : 0);
  }

  /** Opens GitHub at once, inside the click, then saves the picture if one is kept. */
  #continue(): void {
    const shown = this.#state.shown;
    if (shown === undefined) return;
    const outcome = handOver(
      {
        kind: shown.kind,
        title: part<HTMLInputElement>("feedback-title").value,
        body: part<HTMLTextAreaElement>("feedback-body").value,
        pictures: this.#picture ? 1 : 0,
      },
      { token: this.#deps.token, origin: location.origin },
    );
    if (!outcome.ok) {
      say(part("feedback-note"), outcome.note);
      return;
    }
    say(part("feedback-note"), undefined);
    window.open(outcome.address, "_blank", "noopener,noreferrer");
    if (!this.#picture || this.#savedPath !== undefined) return;
    if (this.#saving) this.#saveAgain = true;
    else void this.#save();
  }

  async #save(): Promise<void> {
    const saved = part("feedback-saved");
    say(saved, "Saving the picture in the project…");
    this.#saving = true;
    const shot = this.#shot;
    try {
      const response = await fetch(picturePath(this.#deps.askId), {
        method: "POST",
        headers: { "Content-Type": "image/png", [PICTURE_TOKEN_HEADER]: this.#deps.token },
        body: await pngOf(part<HTMLCanvasElement>("shot-preview")),
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
      const body = response.ok ? ((await response.json()) as Partial<PictureSavedBody>) : {};
      const path: unknown = body.path;
      if (typeof path !== "string" || !SAVED_PATH.test(path)) {
        const why = SAVE_FAILED[response.status] ?? `the session answered ${response.status}`;
        say(saved, `The picture was not saved: ${why}.${this.#orphanTail()}`);
        return;
      }
      if (shot !== this.#shot) {
        // Removed or taken again meanwhile: that file is not the picture the dialog keeps.
        const what = this.#picture ? "replaced" : "removed";
        this.#orphaned(path, what);
        say(saved, this.#orphanNote());
        return;
      }
      this.#savedPath = path;
      this.#setReveal(revealOf(body));
      say(saved, `Drop the picture saved at ${path} into the Issue.${this.#orphanTail()}`);
      this.#orphans = [];
    } catch {
      say(
        saved,
        `The picture was not saved: the session could not be reached.${this.#orphanTail()}`,
      );
    } finally {
      this.#saving = false;
      const again = this.#saveAgain;
      this.#saveAgain = false;
      if (again && this.#picture && this.#savedPath === undefined) void this.#save();
    }
  }
}
