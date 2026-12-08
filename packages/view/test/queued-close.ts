import type { Window } from "happy-dom";

// A browser queues a dialog's `close` event: it arrives in a task of its own, after the click or the
// key that closed the dialog. happy-dom fires it at once, inside `close()`, which would let a test
// pass when the board is told only by that event. This makes `close()` queue the event, as a browser
// does, and returns what puts the original back.

type Dialog = { close: (returnValue?: string) => void; open: boolean };

export const queueDialogClose = (window: Window): (() => void) => {
  const proto = window.HTMLDialogElement.prototype as unknown as Dialog;
  const original = proto.close;
  proto.close = function (this: Dialog & EventTarget & Element, returnValue?: string): void {
    if (!this.open) return;
    this.removeAttribute("open");
    (this as unknown as { returnValue: string }).returnValue = returnValue ?? "";
    setTimeout(() => this.dispatchEvent(new window.Event("close") as unknown as Event), 0);
  };
  return () => {
    proto.close = original;
  };
};
