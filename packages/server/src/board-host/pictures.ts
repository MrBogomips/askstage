// The picture route (threat model, T-7 and T-14): `POST /m/<askId>`, the feedback dialog's session
// picture, after the gate. Only a request that came to a loopback address, with the token that
// opens a board the session process holds, is read; then a PNG of at most
// `FEEDBACK_LIMITS.pictureBytes`, by its type and its signature, goes to the store, which writes it
// under `MEDIA_FOLDER` and counts it. Every check on the headers comes before the body is read.

import type { IncomingMessage } from "node:http";
import {
  BOARD_RESPONSES,
  FEEDBACK_LIMITS,
  PICTURE_TOKEN_HEADER,
  type PictureSavedBody,
  type RevealAs,
} from "@askstage/contract";
import { isLoopbackHost } from "./gate.ts";
import type { HostCore } from "./index.ts";
import type { BoardTokens } from "./tokens.ts";

/** A saved picture as it is now, for the board's `reveal` request. */
export type PictureLocated =
  /** The picture's absolute path, the file looked at again: it is still where it was written, a plain file, no link on its path. */
  | { readonly kind: "found"; readonly path: string }
  /** The number is not one of the pictures this run saved for the ask. */
  | { readonly kind: "unknown" }
  /** The picture is no longer there, or no longer a plain file under the media folder. */
  | { readonly kind: "missing" };

/**
 * Where the route saves a picture, and what it keeps of the ones it saved: the `snapshot` unit's
 * picture store, which the entry point wires, with the look at the file again (Issue #92).
 */
export type HostPictures = {
  save(
    askId: string,
    bytes: Uint8Array,
  ): Promise<
    | { readonly kind: "saved"; readonly path: string; readonly key: number }
    | { readonly kind: "spent" }
    | { readonly kind: "failed" }
  >;
  /** The picture this run saved for the ask under that number, looked at again now. Never throws. */
  locate(askId: string, key: number): PictureLocated;
};

export type PictureDeps = {
  readonly core: Pick<HostCore, "board">;
  readonly tokens: BoardTokens;
  readonly pictures: HostPictures;
  /** How the picture could be shown in the file manager, or undefined where it is not offered. */
  readonly revealAs?: () => RevealAs | undefined;
};

type Answer = { readonly status: number; readonly contentType: string };

/** What the route answers; `close` ends the connection after it, when the body was not read. */
export type PictureReply = {
  readonly answer: Answer;
  readonly body?: string;
  readonly close?: true;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

const IPV4_LOOPBACK = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

/** Whether the local address a connection came to is the loopback interface. */
export const isLoopbackAddress = (address: string | undefined): boolean => {
  if (address === undefined) return false;
  const v4 = address.startsWith("::ffff:") ? address.slice("::ffff:".length) : address;
  return address === "::1" || IPV4_LOOPBACK.test(v4);
};

const isPng = (bytes: Uint8Array): boolean =>
  bytes.length > PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, at) => bytes[at] === byte);

/** The media type without its parameters, in lower case. */
const mediaType = (header: string | undefined): string =>
  (header ?? "").split(";")[0]?.trim().toLowerCase() ?? "";

/** Whether the request may send a picture for `askId`: to loopback, with that board's token. */
const admitted = (deps: PictureDeps, request: IncomingMessage, askId: string): boolean => {
  if (!isLoopbackHost(request.headers.host)) return false;
  if (!isLoopbackAddress(request.socket.localAddress)) return false;
  const token = request.headers[PICTURE_TOKEN_HEADER.toLowerCase()];
  if (typeof token !== "string" || !deps.tokens.opens(askId, token)) return false;
  const board = deps.core.board(askId);
  return board !== undefined && board.state !== "discarded";
};

/** The body, or undefined once more than `max` bytes arrive: then the rest is not read. */
const readBody = (request: IncomingMessage, max: number): Promise<Uint8Array | undefined> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) {
        request.off("data", onData);
        request.pause();
        resolve(undefined);
        return;
      }
      chunks.push(chunk);
    };
    request.on("data", onData);
    request.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    request.on("error", reject);
  });

const plain = (answer: Answer, close?: true): PictureReply =>
  close ? { answer, close } : { answer };

/** Answers one `POST /m/<askId>` that passed the gate. */
export const replyToPicture = async (
  deps: PictureDeps,
  request: IncomingMessage,
  askId: string,
): Promise<PictureReply> => {
  if (!admitted(deps, request, askId)) return plain(BOARD_RESPONSES.refused, true);
  if (mediaType(request.headers["content-type"]) !== "image/png") {
    return plain(BOARD_RESPONSES.pictureRefused, true);
  }
  const max = FEEDBACK_LIMITS.pictureBytes;
  const declared = Number(request.headers["content-length"] ?? 0);
  if (declared > max) return plain(BOARD_RESPONSES.pictureTooLarge, true);
  const bytes = await readBody(request, max);
  if (bytes === undefined) return plain(BOARD_RESPONSES.pictureTooLarge, true);
  if (!isPng(bytes)) return plain(BOARD_RESPONSES.pictureRefused);
  const saved = await deps.pictures.save(askId, bytes);
  if (saved.kind === "spent") return plain(BOARD_RESPONSES.picturesSpent);
  if (saved.kind === "failed") return plain(BOARD_RESPONSES.pictureNotSaved);
  const as = deps.revealAs?.();
  const body: PictureSavedBody = {
    path: saved.path,
    ...(as === undefined ? {} : { reveal: { key: saved.key, as } }),
  };
  return { answer: BOARD_RESPONSES.pictureSaved, body: `${JSON.stringify(body)}\n` };
};
