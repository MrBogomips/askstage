import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { canCapture, NotATab, pngOf, takePicture } from "../src/shell/feedback/capture.ts";

// The session picture (EXPERIENCE.md, Feedback, step 4; threat model, T-14): only a tab is kept, the
// sharing stops at once whatever happens, and the offer is made on loopback in a secure context only.

const globals = globalThis as unknown as Record<string, unknown>;

type Track = { stopped: boolean; surface: string | undefined };

/** A stream of one video track, the surface it says it shares, and what was stopped. */
const stream = (surface: string | undefined) => {
  const track: Track = { stopped: false, surface };
  return {
    track,
    stream: {
      getVideoTracks: () => [{ getSettings: () => ({ displaySurface: track.surface }) }],
      getTracks: () => [
        {
          stop: () => {
            track.stopped = true;
          },
        },
      ],
    },
  };
};

const video = (width: number) => ({
  muted: false,
  srcObject: undefined as unknown,
  videoWidth: width,
  videoHeight: width / 2,
  play: async () => {},
  addEventListener: () => {},
});

const canvas = (context: unknown) => {
  const drawn: number[][] = [];
  return {
    drawn,
    width: 0,
    height: 0,
    getContext: () =>
      context === null
        ? null
        : { drawImage: (_: unknown, ...args: number[]) => void drawn.push(args) },
  };
};

let shared: ReturnType<typeof stream>;
let screen: ReturnType<typeof video>;

const navigatorBefore = globals.navigator;

beforeAll(() => {
  globals.document = { createElement: () => screen };
  globals.navigator = { mediaDevices: { getDisplayMedia: async () => shared.stream } };
});
afterAll(() => {
  delete globals.document;
  globals.navigator = navigatorBefore;
  delete globals.isSecureContext;
  delete globals.location;
});

const root = (network?: string) => ({ dataset: network === undefined ? {} : { network } });

describe("when the dialog offers Capture", () => {
  const offered = (secure: boolean, host: string, network?: string) => {
    globals.isSecureContext = secure;
    globals.location = { hostname: host };
    return canCapture(root(network) as unknown as HTMLElement);
  };

  test("on this machine, in a secure context, where the browser can capture", () => {
    expect(offered(true, "127.0.0.1")).toBe(true);
    expect(offered(true, "localhost")).toBe(true);
    expect(offered(true, "[::1]")).toBe(true);
  });

  test("never over the network, outside a secure context or on another name", () => {
    expect(offered(true, "127.0.0.1", "lan")).toBe(false);
    expect(offered(false, "127.0.0.1")).toBe(false);
    expect(offered(true, "192.168.1.20")).toBe(false);
  });

  test("not where the browser cannot capture", () => {
    const before = globals.navigator;
    globals.navigator = { mediaDevices: undefined };
    expect(offered(true, "127.0.0.1")).toBe(false);
    globals.navigator = before;
  });
});

describe("one frame of the shared tab", () => {
  test("is drawn on the canvas at its size, and the sharing stops", async () => {
    shared = stream("browser");
    screen = video(1200);
    const target = canvas({});
    await takePicture(target as unknown as HTMLCanvasElement);
    expect([target.width, target.height]).toEqual([1200, 600]);
    expect(target.drawn).toEqual([[0, 0, 1200, 600]]);
    expect(shared.track.stopped).toBe(true);
    expect(screen.srcObject).toBeNull();
  });

  test("is scaled down past the widest kept", async () => {
    shared = stream("browser");
    screen = video(5120);
    const target = canvas({});
    await takePicture(target as unknown as HTMLCanvasElement);
    expect(target.width).toBe(2560);
  });

  test("is refused for a window or the screen, which would show the address bar, and the sharing stops", async () => {
    for (const surface of ["window", "monitor", undefined]) {
      shared = stream(surface);
      screen = video(1200);
      await expect(takePicture(canvas({}) as unknown as HTMLCanvasElement)).rejects.toBeInstanceOf(
        NotATab,
      );
      expect(shared.track.stopped).toBe(true);
    }
  });

  test("fails, and stops the sharing, with no 2D canvas", async () => {
    shared = stream("browser");
    screen = video(1200);
    await expect(takePicture(canvas(null) as unknown as HTMLCanvasElement)).rejects.toThrow(
      "no 2D canvas",
    );
    expect(shared.track.stopped).toBe(true);
  });
});

describe("the picture as PNG", () => {
  test("is the canvas's blob", async () => {
    const blob = new Blob(["png"]);
    const target = { toBlob: (done: (b: Blob | null) => void) => done(blob) };
    expect(await pngOf(target as unknown as HTMLCanvasElement)).toBe(blob);
  });

  test("is an error when the canvas gives none", async () => {
    const target = { toBlob: (done: (b: Blob | null) => void) => done(null) };
    await expect(pngOf(target as unknown as HTMLCanvasElement)).rejects.toThrow("no PNG");
  });
});
