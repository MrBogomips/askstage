// Whether the user has acted in the shell's own document since an agent page last had the
// keyboard focus (threat model, T-4, Rules, and R-15). A page can move the focus out of its frame
// and into the shell (`parent.focus()`, on a timer or on its own keydown for a modifier): the keys
// the user then aims at the page reach the shell as trusted keys. So the silent Send is armed only
// by an act the page cannot make: a pointer press in the shell, or the focus coming to a real
// control of the shell. The page frame taking the focus disarms it, and so does a focus the shell
// moves itself because a page asked it to (a citation) or because a page answered (the move to the
// next question, FR-25, Issue #230). Unarmed, the silent keys only open the
// review, which still needs its hold and its rows in view.

/** The state, pure: the listeners that feed it are `watchArming`. */
export class Arming {
  #armed = false;
  /** A key pressed with the focus on no control: the focus it moves is not the user's act yet. */
  #blocked = false;
  /** The shell moved the focus for a page: only a pointer press ends the wait. */
  #pageMoved = false;

  get armed(): boolean {
    return this.#armed;
  }

  /** A pointer press the browser made in the shell's document. */
  pointerDown(): void {
    this.#pageMoved = false;
    this.#armed = true;
  }

  /** The focus came to an element; `real` is false for `<body>`, the page and the frame. */
  focusIn(real: boolean): void {
    if (real && !this.#blocked && !this.#pageMoved) this.#armed = true;
  }

  /**
   * A key pressed in the shell with the focus on no control (`<body>`, which is where the focus
   * is left after a page called `parent.focus()`): a Tab that follows it moves the focus to a
   * control without the user having chosen one, so it does not arm. `settled` ends this.
   */
  keyOnBody(): void {
    this.#blocked = true;
  }

  settled(): void {
    this.#blocked = false;
  }

  /** An agent page took the focus. */
  disarm(): void {
    this.#armed = false;
  }

  /**
   * A page's citation was shown or a page's answer moved the selection (FR-25, Issue #230): no focus
   * that follows is the user's act, and what armed before is over. A page's answer moves the focus to
   * the next question; a citation in the pane does not move it (the page keeps it), and one in a
   * dialog does, now. Either way the silent Send waits for a pointer press, which is the user's act.
   */
  pageMovedFocus(): void {
    this.#armed = false;
    this.#pageMoved = true;
  }
}

/** Whether an element is a control of the shell: not the document's body, the root or a frame. */
export const isShellControl = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target !== document.body &&
  target !== document.documentElement &&
  !(target instanceof HTMLIFrameElement);

/** Listens on the shell's document for what arms and disarms. */
export const watchArming = (arming: Arming, doc: Document, win: Window): void => {
  const frameHasFocus = (): boolean => doc.activeElement instanceof HTMLIFrameElement;
  // Only the browser's own events count: a page cannot dispatch events in this document.
  doc.addEventListener(
    "pointerdown",
    (event) => {
      if (event.isTrusted) arming.pointerDown();
    },
    { capture: true },
  );
  doc.addEventListener(
    "keydown",
    (event) => {
      if (!event.isTrusted) return;
      const onBody = event.target === doc.body || event.target === doc.documentElement;
      if (!onBody) return;
      arming.keyOnBody();
      setTimeout(() => arming.settled(), 0);
    },
    { capture: true },
  );
  doc.addEventListener(
    "focusin",
    (event) => {
      if (event.target instanceof HTMLIFrameElement) arming.disarm();
      else arming.focusIn(isShellControl(event.target));
    },
    { capture: true },
  );
  // The focus going into the frame: the window loses it, the shell's control loses it to the frame,
  // or the frame's element is the one that gained it. Whichever the browser reports, the frame holding
  // the focus ends it.
  doc.addEventListener(
    "focusout",
    (event) => {
      if (event.relatedTarget instanceof HTMLIFrameElement) arming.disarm();
    },
    { capture: true },
  );
  doc.addEventListener(
    "focus",
    (event) => {
      if (event.target instanceof HTMLIFrameElement) arming.disarm();
    },
    { capture: true },
  );
  // The window loses the focus as the frame takes it. Firefox reports that before the frame is the
  // active element (`<body>` is, then), and a page can hand the focus straight back from its own
  // focus handler: so a blur with the focus on no control of the shell disarms at once. One from
  // `<body>` that is no frame's (the user left the window) only costs a click to arm again.
  win.addEventListener("blur", () => {
    if (frameHasFocus() || doc.activeElement === doc.body) arming.disarm();
  });
};
