import { describe, expect, test } from "bun:test";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import {
  BOARD_HOST,
  BOARD_RESPONSES,
  FEEDBACK_LIMITS,
  MEDIA_FOLDER,
  PICTURE_TOKEN_HEADER,
  picturePath,
} from "@askstage/contract";
import type { HostPictures, LinkOpener } from "../../src/board-host/index.ts";
import { isLoopbackAddress, replyToPicture } from "../../src/board-host/pictures.ts";
import { type Answer, freeRange, PLAIN, request, startHost } from "./helpers.ts";

// The picture route (threat model, T-7 and T-14): the feedback dialog sends the session picture to
// `POST /m/<askId>` with the board token in a header, only to a loopback address; the session
// process takes a PNG within the limit and hands it to the store, which saves it under
// `.askstage/media/` (tested with the `snapshot` unit).

const { askId, token } = PLAIN;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

/** A store that records what it is given and answers `saved`, or what the test sets. */
const recording = (answer?: Awaited<ReturnType<HostPictures["save"]>>) => {
  const calls: { askId: string; bytes: Uint8Array }[] = [];
  const pictures: HostPictures = {
    save: async (id, bytes) => {
      calls.push({ askId: id, bytes });
      return answer ?? { kind: "saved", path: `${MEDIA_FOLDER}/${id}-x.png`, key: 3 };
    },
    locate: () => ({ kind: "unknown" }),
  };
  return { calls, pictures };
};

const hostWith = async (pictures?: HostPictures, opener?: LinkOpener) => {
  const fixture = startHost({
    ports: await freeRange(1),
    tokens: [token],
    ...(pictures ? { pictures } : {}),
    ...(opener ? { opener } : {}),
  });
  const { port } = await fixture.ask(askId);
  return { fixture, port };
};

const post = (
  port: number,
  more: {
    path?: string;
    headers?: Record<string, string | undefined>;
    body?: Uint8Array;
    method?: string;
  } = {},
): Promise<Answer> => {
  const headers: Record<string, string | undefined> = {
    Origin: `http://${BOARD_HOST}:${port}`,
    "Content-Type": "image/png",
    [PICTURE_TOKEN_HEADER]: token,
    ...more.headers,
  };
  const sent = Object.fromEntries(
    Object.entries(headers).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return request(port, more.path ?? picturePath(askId), {
    method: more.method ?? "POST",
    headers: sent,
    body: more.body ?? PNG,
  });
};

describe("a session picture sent to the board listener", () => {
  test("goes to the store as it came, and is answered with the file the store names", async () => {
    const { calls, pictures } = recording();
    const { fixture, port } = await hostWith(pictures);
    try {
      const answer = await post(port);
      expect(answer.status).toBe(BOARD_RESPONSES.pictureSaved.status);
      expect(answer.headers["content-type"]).toBe(BOARD_RESPONSES.pictureSaved.contentType);
      expect(answer.headers["cache-control"]).toBe("no-store");
      expect(JSON.parse(answer.body)).toEqual({ path: `${MEDIA_FOLDER}/${askId}-x.png` });
      expect(calls).toEqual([{ askId, bytes: PNG }]);
      expect(fixture.reported).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  describe("says whether showing the picture is offered (Issue #92)", () => {
    const opener = (as: "file" | "folder" | undefined): LinkOpener => ({
      open: async () => "asked",
      reveal: async () => "asked",
      revealAs: () => as,
    });

    test.each([
      ["macOS", "file"],
      ["a Linux desktop", "folder"],
    ] as const)(
      "on %s the answer names the picture's number and how it is shown (%s)",
      async (_, as) => {
        const { pictures } = recording();
        const { fixture, port } = await hostWith(pictures, opener(as));
        try {
          const answer = await post(port);
          expect(answer.status).toBe(BOARD_RESPONSES.pictureSaved.status);
          expect(JSON.parse(answer.body)).toEqual({
            path: `${MEDIA_FOLDER}/${askId}-x.png`,
            reveal: { key: 3, as },
          });
        } finally {
          await fixture.host.close();
        }
      },
    );

    test.each([
      ["an opener that offers nothing (WSL, no desktop opener)", opener(undefined)],
      ["an opener that cannot show", { open: async () => "asked" } as LinkOpener],
      ["no opener", undefined],
    ])("with %s the answer is the path alone", async (_, given) => {
      const { pictures } = recording();
      const { fixture, port } = await hostWith(pictures, given);
      try {
        const answer = await post(port);
        expect(JSON.parse(answer.body)).toEqual({ path: `${MEDIA_FOLDER}/${askId}-x.png` });
      } finally {
        await fixture.host.close();
      }
    });
  });

  test.each([
    ["no token", { [PICTURE_TOKEN_HEADER]: undefined }],
    ["another token", { [PICTURE_TOKEN_HEADER]: "AAAAAAAAAAAAAAAAAAAAAA" }],
    ["no Origin", { Origin: undefined }],
    ["another site's Origin", { Origin: "http://example.test" }],
    ["a Host that is not loopback", { Host: "192.168.1.20:4317" }],
  ])("with %s is refused, and nothing is saved", async (_, headers) => {
    const { calls, pictures } = recording();
    const { fixture, port } = await hostWith(pictures);
    try {
      const answer = await post(port, { headers });
      expect(answer.status).toBe(BOARD_RESPONSES.refused.status);
      expect(calls).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("for an ask the session process does not hold is refused", async () => {
    const { calls, pictures } = recording();
    const { fixture, port } = await hostWith(pictures);
    try {
      const answer = await post(port, { path: picturePath("unknown-ask-q1w2") });
      expect(answer.status).toBe(BOARD_RESPONSES.refused.status);
      expect(calls).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test.each([
    ["another Content-Type", { headers: { "Content-Type": "image/jpeg" } }],
    ["no PNG signature", { body: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]) }],
    ["an empty body", { body: new Uint8Array() }],
  ])("with %s is refused as not a PNG", async (_, more) => {
    const { calls, pictures } = recording();
    const { fixture, port } = await hostWith(pictures);
    try {
      const answer = await post(port, more);
      expect(answer.status).toBe(BOARD_RESPONSES.pictureRefused.status);
      expect(calls).toEqual([]);
    } finally {
      await fixture.host.close();
    }
  });

  test("over the size limit is refused, by its declared length or by what arrives", async () => {
    const { calls, pictures } = recording();
    const { fixture, port } = await hostWith(pictures);
    try {
      const declared = await post(port, {
        headers: { "Content-Length": String(FEEDBACK_LIMITS.pictureBytes + 1) },
        body: PNG,
      });
      expect(declared.status).toBe(BOARD_RESPONSES.pictureTooLarge.status);
      const large = new Uint8Array(FEEDBACK_LIMITS.pictureBytes + 1);
      large.set(PNG);
      const sent = await post(port, { headers: { "Transfer-Encoding": "chunked" }, body: large });
      expect(sent.status).toBe(BOARD_RESPONSES.pictureTooLarge.status);
      const fits = new Uint8Array(FEEDBACK_LIMITS.pictureBytes);
      fits.set(PNG);
      expect((await post(port, { body: fits })).status).toBe(BOARD_RESPONSES.pictureSaved.status);
      expect(calls).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("an ask past its pictures, and a picture not written, are answered as such", async () => {
    for (const [answer, status] of [
      [{ kind: "spent" }, BOARD_RESPONSES.picturesSpent.status],
      [{ kind: "failed" }, BOARD_RESPONSES.pictureNotSaved.status],
    ] as const) {
      const { pictures } = recording(answer);
      const { fixture, port } = await hostWith(pictures);
      try {
        expect((await post(port)).status).toBe(status);
      } finally {
        await fixture.host.close();
      }
    }
  });

  test("a store that throws is reported and answered 500", async () => {
    const pictures: HostPictures = {
      save: async () => {
        throw new Error("broken");
      },
      locate: () => ({ kind: "unknown" }),
    };
    const { fixture, port } = await hostWith(pictures);
    try {
      expect((await post(port)).status).toBe(500);
      expect(fixture.reported).toHaveLength(1);
    } finally {
      await fixture.host.close();
    }
  });

  test("any method but POST, and a host without a store, name no route", async () => {
    const { pictures } = recording();
    const { fixture, port } = await hostWith(pictures);
    try {
      for (const method of ["GET", "PUT", "OPTIONS"]) {
        const answer = await post(port, { method, body: new Uint8Array() });
        expect({ method, status: answer.status }).toEqual({
          method,
          status: BOARD_RESPONSES.notFound.status,
        });
      }
    } finally {
      await fixture.host.close();
    }
    const bare = await hostWith();
    try {
      expect((await post(bare.port)).status).toBe(BOARD_RESPONSES.notFound.status);
    } finally {
      await bare.fixture.host.close();
    }
  });
});

describe("the address a request came to", () => {
  test.each([
    ["127.0.0.1", true],
    ["127.4.5.6", true],
    ["::1", true],
    ["::ffff:127.0.0.1", true],
    ["192.168.1.20", false],
    ["::ffff:192.168.1.20", false],
    ["fe80::1", false],
    [undefined, false],
  ])("%s is loopback: %p", (address, loopback) => {
    expect(isLoopbackAddress(address)).toBe(loopback);
  });
});

describe("the route's own checks, on a request it is handed", () => {
  // The gate stops a foreign Host before the route; these reach the route as a LAN listener would.
  const requestTo = (localAddress: string): IncomingMessage =>
    Object.assign(Readable.from([Buffer.from(PNG)]), {
      headers: {
        host: `${BOARD_HOST}:4317`,
        "content-type": "image/png",
        "content-length": String(PNG.length),
        [PICTURE_TOKEN_HEADER.toLowerCase()]: token,
      },
      socket: { localAddress },
    }) as unknown as IncomingMessage;
  const tokens = { opens: (id: string, given: string) => id === askId && given === token };
  const depsWith = (state: string) => {
    const { calls, pictures } = recording();
    const core = { board: (id: string) => (id === askId ? { state } : undefined) };
    return {
      calls,
      deps: { core, tokens, pictures } as unknown as Parameters<typeof replyToPicture>[0],
    };
  };

  test("a picture that came to a loopback address, for a live board, is saved", async () => {
    const { calls, deps } = depsWith("open");
    const reply = await replyToPicture(deps, requestTo("127.0.0.1"), askId);
    expect(reply.answer.status).toBe(BOARD_RESPONSES.pictureSaved.status);
    expect(calls).toHaveLength(1);
  });

  test("a picture that came to a LAN address is refused, and nothing is saved", async () => {
    const { calls, deps } = depsWith("open");
    const reply = await replyToPicture(deps, requestTo("192.168.1.20"), askId);
    expect(reply.answer.status).toBe(BOARD_RESPONSES.refused.status);
    expect(reply.close).toBe(true);
    expect(calls).toEqual([]);
  });

  test("a picture for a discarded board is refused, and nothing is saved", async () => {
    const { calls, deps } = depsWith("discarded");
    const reply = await replyToPicture(deps, requestTo("127.0.0.1"), askId);
    expect(reply.answer.status).toBe(BOARD_RESPONSES.refused.status);
    expect(calls).toEqual([]);
  });
});
