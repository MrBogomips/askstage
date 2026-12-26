// When the agent of an ask is rung: the user did something the agent has not received (an answer, a
// decline, a chat message, the closing) and no waiting `collect` took it. The bell says only that
// there is news; what the user wrote reaches the agent through `collect`, as everywhere else.

import type { AskCore, CoreEvent } from "../core/index.ts";
import { parseCursor } from "../core/index.ts";

/** Gathers one command's events, and lets a waiting `collect` answer first. */
export const RING_DELAY_MS = 300;
/** A bell not followed by a `collect` is rung again by a later event only after this long. */
export const RING_AGAIN_MS = 60_000;

export type Ring = (askId: string, seq: number) => void;

export type DoorbellOptions = {
  readonly core: Pick<AskCore, "subscribe" | "overview">;
  readonly ring: Ring;
  /** Whether a bell not yet answered may be rung again at once: true where a second does no harm. */
  readonly repeats: boolean;
  readonly now: () => number;
  readonly after: (ms: number, run: () => void) => () => void;
};

export type Doorbell = {
  /** The asks to ring for: an ask no known agent made is never rung. */
  readonly watch: (askId: string) => void;
  readonly close: () => void;
};

type Watched = { rungAt: number | undefined; cancel: (() => void) | undefined };

/** The number of the last event the agent received: where its next `collect` starts. */
export const receivedSeq = (core: Pick<AskCore, "overview">, askId: string): number | undefined => {
  const ask = core.overview().find((one) => one.askId === askId);
  if (ask === undefined) return undefined;
  const first = ask.unreceived[0];
  const seq = parseCursor((first ?? ask).cursor)?.seq;
  return seq === undefined ? undefined : first === undefined ? seq : seq - 1;
};

export const createDoorbell = (options: DoorbellOptions): Doorbell => {
  const { core, ring, repeats, now, after } = options;
  const asks = new Map<string, Watched>();
  const fire = (askId: string, watched: Watched) => {
    watched.cancel = undefined;
    const last = core
      .overview()
      .find((one) => one.askId === askId)
      ?.unreceived.at(-1);
    const seq = last === undefined ? undefined : parseCursor(last.cursor)?.seq;
    if (seq === undefined) return;
    if (!repeats && watched.rungAt !== undefined && now() - watched.rungAt < RING_AGAIN_MS) return;
    watched.rungAt = now();
    ring(askId, seq);
  };
  const heard = (event: CoreEvent) => {
    const watched = asks.get(event.askId);
    if (watched === undefined) return;
    if (event.type === "received") watched.rungAt = undefined;
    if (event.type !== "appended") return;
    // The session's own end: no agent is left to wake.
    if (event.events.some((one) => one.type === "discarded" && one.reason === "session-exit")) {
      return;
    }
    watched.cancel ??= after(RING_DELAY_MS, () => fire(event.askId, watched));
  };
  const unsubscribe = core.subscribe(heard);
  return {
    watch: (askId) => {
      if (!asks.has(askId)) asks.set(askId, { rungAt: undefined, cancel: undefined });
    },
    close: () => {
      unsubscribe();
      for (const watched of asks.values()) watched.cancel?.();
      asks.clear();
    },
  };
};
