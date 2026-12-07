// The session picture (EXPERIENCE.md, Feedback, step 4; threat model, T-14): one frame of the tab
// the user lets the browser share, drawn on a canvas, then the sharing stops at once. Only a tab is
// kept: a window or the screen would show the address bar, and with it the board's token. Offered
// only on loopback in a secure context, never over LAN, and only where the browser can capture. The
// canvas is the preview: the shell's policy admits no image from a blob.

const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The widest picture kept: a wider screen is scaled down, which keeps the PNG under its limit. */
const MAX_WIDTH = 2560;

/** How long the shared tab has to give its first frame. */
const FIRST_FRAME_MS = 5_000;

/** The user shared a window or the screen, not a tab: nothing is kept. */
export class NotATab extends Error {
  override readonly name = "NotATab";
}

/** Whether the dialog offers Capture on this board. */
export const canCapture = (root: HTMLElement): boolean =>
  root.dataset.network !== "lan" &&
  isSecureContext &&
  LOOPBACK_NAMES.has(location.hostname) &&
  typeof navigator.mediaDevices?.getDisplayMedia === "function";

/** Resolves once the video has a frame with a size. */
const firstFrame = (video: HTMLVideoElement): Promise<void> =>
  video.videoWidth > 0
    ? Promise.resolve()
    : new Promise((resolve) => video.addEventListener("resize", () => resolve(), { once: true }));

/** Plays the stream until its first frame; rejects when none comes in time. */
const playToFirstFrame = (video: HTMLVideoElement): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("no frame")), FIRST_FRAME_MS);
  });
  const frame = video.play().then(() => firstFrame(video));
  return Promise.race([frame, late]).finally(() => clearTimeout(timer));
};

export const takePicture = async (canvas: HTMLCanvasElement): Promise<void> => {
  // Chromium's hints: offer the board's own tab first, and no screen; the surface is checked below.
  const options = {
    video: { displaySurface: "browser" },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
    surfaceSwitching: "exclude",
    monitorTypeSurfaces: "exclude",
  } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  try {
    const surface = stream.getVideoTracks()[0]?.getSettings().displaySurface;
    if (surface !== "browser") throw new NotATab(`shared a ${surface ?? "surface"}, not a tab`);
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    await playToFirstFrame(video);
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no 2D canvas");
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    video.srcObject = null;
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
};

/** The canvas as PNG bytes. */
export const pngOf = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob === null ? reject(new Error("no PNG from the canvas")) : resolve(blob)),
      "image/png",
    ),
  );
