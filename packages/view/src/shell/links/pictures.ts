// The pictures of the document shown (EXPERIENCE.md, "Links", 5; threat model, T-16, F9): once the
// document is drawn, the view asks the session process for the places the builder listed, one at a
// time and in the document's order. It asks for the first `LINK_PICTURES_PER_DOCUMENT` only and stops
// once the bytes received add up to `LINK_PICTURES_BYTES` (what arrived counts, whether or not it
// checks) or the pixels of the pictures drawn to `LINK_PICTURES_PIXELS` (the answer says each one's
// size; they are counted and nothing is set from them: a picture that would pass the total is not
// drawn and keeps its words). A place that cannot be filled (a
// refusal, a lost connection, an answer that does not check) keeps its words. The caller says,
// before each request and after each answer, whether the document is still the one shown: a
// document that changed (Back, a follow, Reload, Close) stops the asking, and a late answer is
// dropped. The target goes without its `#` part. A picture the session refused as `link-busy` (the
// connection asked faster than the session reads: board protocol 1.4) is asked for again after about
// a second, up to `LINK_BUSY_RETRIES` times, and then keeps its words; no other refusal is asked
// for again.

import {
  documentWritesTarget,
  LINK_PICTURE_PIXELS,
  LINK_PICTURE_SIDE,
  LINK_PICTURES_BYTES,
  LINK_PICTURES_PER_DOCUMENT,
  LINK_PICTURES_PIXELS,
} from "@askstage/contract";
import type { Reply } from "../connection.ts";
import type { PictureSlot } from "./markdown.ts";
import { pictureImage } from "./picture.ts";
import { targetWithoutFragment } from "./way.ts";

/** The size of what a base64 text of whole groups decodes to. */
export const base64Bytes = (data: string): number => {
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  return Math.max(0, (data.length / 4) * 3 - padding);
};

/** How long a request refused as `link-busy` waits before it is asked for again (a picture or a read). */
export const LINK_BUSY_WAIT_MS = 1000;

/** How many times a request refused as `link-busy` is asked for again before it gives up. */
export const LINK_BUSY_RETRIES = 3;

/** Waits `ms` on the system's clock. */
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

// A side the session may say: a whole number of 1 to `LINK_PICTURE_SIDE`.
const isSide = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= LINK_PICTURE_SIDE;

// The pixels an answer says its picture has, or undefined when it does not say.
const pixelsOf = (reply: Reply): number | undefined => {
  const { width, height } = reply as { width?: unknown; height?: unknown };
  return isSide(width) && isSide(height) ? width * height : undefined;
};

export const isBusy = (reply: Reply): boolean =>
  reply.type === "refused" && reply.reason === "link-busy";

/**
 * The places to ask for: the bound first, so that a document of thousands of places costs no more
 * than one of `LINK_PICTURES_PER_DOCUMENT` (each check scans the whole text), then the shell's
 * look, as a courtesy, at what the session process will look for: a place whose address `text` does
 * not write plainly counts among the first and is not asked for (it would be refused there, as the
 * enforcement); every later place keeps its words.
 */
export const askablePictures = (
  slots: readonly PictureSlot[],
  text: string,
  written: (text: string, target: string) => boolean = documentWritesTarget,
): PictureSlot[] =>
  slots
    .slice(0, LINK_PICTURES_PER_DOCUMENT)
    .filter((slot) => written(text, targetWithoutFragment(slot.target)));

/**
 * Asks for the pictures of `slots` through `ask`, one after the other, and puts each `img` in the
 * place of its words; `drawn` is told of each, once it is in its place. `key` is the declared link
 * the pictures are asked for by. Settles once there is nothing more to ask.
 */
export const fillPictures = async (
  slots: readonly PictureSlot[],
  key: number,
  ask: (target: string) => Promise<Reply>,
  current: () => boolean,
  drawn: (img: HTMLImageElement) => void = () => undefined,
  pause: (ms: number) => Promise<void> = sleep,
): Promise<void> => {
  let received = 0;
  let pixels = 0;
  for (const slot of slots.slice(0, LINK_PICTURES_PER_DOCUMENT)) {
    if (!current()) return;
    let reply = await ask(targetWithoutFragment(slot.target));
    if (!current()) return;
    for (let retry = 0; retry < LINK_BUSY_RETRIES && isBusy(reply); retry += 1) {
      await pause(LINK_BUSY_WAIT_MS);
      if (!current()) return;
      reply = await ask(targetWithoutFragment(slot.target));
      if (!current()) return;
    }
    // What arrived counts, whether or not it checks.
    if (reply.type === "picture" && typeof reply.data === "string") {
      received += base64Bytes(reply.data);
    }
    const img = pictureImage(reply, slot.words, key, slot.place);
    if (img !== undefined) {
      const said = pixelsOf(reply);
      // An answer that does not say its size is not drawn and counts the most a picture may; the
      // picture that would pass the total is not drawn either, and no other is asked for.
      if (said === undefined) pixels += LINK_PICTURE_PIXELS;
      else if (pixels + said > LINK_PICTURES_PIXELS) return;
      else {
        pixels += said;
        slot.place.replaceWith(img);
        drawn(img);
      }
    }
    if (received >= LINK_PICTURES_BYTES || pixels >= LINK_PICTURES_PIXELS) return;
  }
};
