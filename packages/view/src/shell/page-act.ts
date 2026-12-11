// A page's answer needs the user's act (page contract, 4.6 and 5.2; Issue #211; threat model, T-4 and
// T-16; spine, AD-18). The shell has no way to see a click inside the page's frame, so it asks the
// browser, as a citation does (`page-cite.ts`): its transient user activation is live (a real click or
// key in the frame raises it in every ancestor window, a script's `postMessage` does not, and it
// lapses after about five seconds) and the frame holds the focus (a click elsewhere in the shell,
// which raises the activation too, does not count).
//
// One act, one answer. After the shell takes an answer it takes no other, of any question, until it
// has seen the activation lapse (checked on each answer, and on a short timer while the latch is set),
// so a page that posts answers for several questions from one click gets the first and the console
// hears of the rest. The price: a second answer given within about five seconds of the user's last act
// in the page waits for the activation to lapse, because a click inside the frame is invisible to the
// shell and a new act cannot be told from the old one while the activation lives. The notice tells the
// user, and the page gets `state` again, so it shows what the shell holds.
//
// What it does not prove: that the act was on the page's confirm control, or in the page at all. Any
// click or key of the user in the frame within the activation lets the page hand over one answer; in
// Firefox a page the user never clicked can take the focus by itself (T-16). It does stop answers a
// timer makes, answers a page makes from a default the user never touched, and a script that posts
// several at once. The latch is the answers', apart from the citation's: a click that gave a citation
// may give an answer too.

/** The reason a refused answer is told with. */
export const NO_USER_ACT = "no-user-act";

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
  /** An answer was taken and the activation it came with has not been seen to lapse. */
  #latched = false;
  #stopPolling: () => void = () => undefined;

  constructor(deps: AnswerActsDeps) {
    this.#deps = deps;
  }

  /**
   * Whether an answer that passed every other check may be taken now: it is, and the act is used up,
   * when this returns `undefined`; otherwise the reason for the console and the notice.
   */
  take(): typeof NO_USER_ACT | undefined {
    if (this.#latched && !this.#deps.active()) this.#unlatch();
    if (!this.#deps.acted() || this.#latched) return NO_USER_ACT;
    this.#latch();
    return undefined;
  }

  /** The page shown goes: its act goes with it. */
  reset(): void {
    this.#unlatch();
  }

  #latch(): void {
    this.#latched = true;
    this.#stopPolling();
    this.#stopPolling = this.#deps.poll(() => {
      if (!this.#deps.active()) this.#unlatch();
    });
  }

  #unlatch(): void {
    this.#latched = false;
    this.#stopPolling();
    this.#stopPolling = () => undefined;
  }
}
