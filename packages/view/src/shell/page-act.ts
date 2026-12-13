// A page's answer needs the user's act (page contract, 4.6 and 5.2; Issue #211; threat model, T-4 and
// T-16; spine, AD-3). The shell has no way to see a click inside the page's frame, so it asks the
// browser, as a citation does (`page-cite.ts`): its transient user activation is live (a real click or
// key in the frame raises it in every ancestor window, a script's `postMessage` does not, and it
// lapses after about five seconds) and the frame holds the focus (a click elsewhere in the shell,
// which raises the activation too, does not count).
//
// One act gives at most one answer for each question (the PO's decision on Issue #211). After the
// shell takes an answer to a question it takes no other to that question until it has seen the
// activation lapse (checked on each answer, and on a short timer while a latch is set), so a page that
// posts a question's answer twice from one click gets the first and the console hears of the second;
// a page may answer several of its own questions from one act. The price: a second answer to the same
// question, given within about five seconds of the user's last click or key on the board, waits for
// the activation to lapse, because a click inside the frame is invisible to the shell and a new act
// cannot be told from the old one while the activation lives (a click on the shell renews the
// activation, so the lapse counts from the last click or key anywhere on the board). The notice tells
// the user to wait a moment (`repeated-answer`), and the page gets `state` again, so it shows what the
// shell holds and learns nothing else.
//
// What it does not prove: that the act was on the page's confirm control, or in the page at all. Any
// click or key of the user in the frame within the activation lets the page hand over one answer to
// each of its questions; in Firefox and WebKit a page the user clicked once, and in Firefox one never
// clicked, can take the focus back by itself (T-16). It does stop answers a timer makes, answers a
// page makes from a default the user never touched, and a script that posts the same answer over and
// over. An answer the session process refuses afterwards (`locked`, `closed`, an outdated question or
// page) has used up the act; one the shell refuses for another reason first has not. The latch is the
// answers', apart from the citation's: a click that gave a citation may give an answer too.

/** The reason a refused answer is told with when no act of the user stands behind it. */
export const NO_USER_ACT = "no-user-act";

/** The reason when the act stands but has already given an answer to the same question. */
export const REPEATED_ANSWER = "repeated-answer";

/** How often a latch looks for the browser's activation to lapse. */
export const LATCH_POLL_MS = 200;

export type AnswerActsDeps = {
  /** The user has just acted in the page: the browser's activation is live and the frame holds the focus. */
  readonly acted: () => boolean;
  /** The browser's transient user activation alone, for the latch. */
  readonly active: () => boolean;
  /** Runs `run` every so often until the returned function is called. */
  readonly poll: (run: () => void) => () => void;
};

export class AnswerActs {
  readonly #deps: AnswerActsDeps;
  /** The questions an answer was taken for and whose activation has not been seen to lapse. */
  readonly #latched = new Set<string>();
  #stopPolling: () => void = () => undefined;

  constructor(deps: AnswerActsDeps) {
    this.#deps = deps;
  }

  /**
   * Whether an answer to `question` that passed every other check may be taken now: it is, and the
   * act is used up for that question, when this returns `undefined`; otherwise the reason for the
   * console and the notice.
   */
  take(question: string): typeof NO_USER_ACT | typeof REPEATED_ANSWER | undefined {
    if (this.#latched.size > 0 && !this.#deps.active()) this.#unlatch();
    if (!this.#deps.acted()) return NO_USER_ACT;
    if (this.#latched.has(question)) return REPEATED_ANSWER;
    this.#latch(question);
    return undefined;
  }

  #latch(question: string): void {
    this.#latched.add(question);
    if (this.#latched.size > 1) return;
    this.#stopPolling();
    this.#stopPolling = this.#deps.poll(() => {
      if (!this.#deps.active()) this.#unlatch();
    });
  }

  /** The activation is the browser's one for the whole window, so its lapse frees every question. */
  #unlatch(): void {
    this.#latched.clear();
    this.#stopPolling();
    this.#stopPolling = () => undefined;
  }
}
