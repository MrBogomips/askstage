// The session picture (EXPERIENCE.md, Feedback, step 4; threat model, T-14): one frame of what the
// user lets the browser share, drawn on a canvas, then the sharing stops at once. Offered only on
// loopback in a secure context, never over LAN, and only where the browser can capture. The canvas
// is the preview: the shell's policy admits no image from a blob.

const LOOPBACK_NAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The widest picture kept: a wider screen is scaled down, which keeps the PNG under its limit. */
const MAX_WIDTH = 2560;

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

/**
 * Asks the browser to share, draws one frame on `canvas` and stops every track, whatever happens.
 * Rejects when the user refuses or the browser cannot share; the canvas is then unchanged.
 */
export const takePicture = async (canvas: HTMLCanvasElement): Promise<void> => {
  // `preferCurrentTab` is Chromium's hint that the board's own tab is the one to offer first.
  const options = {
    video: true,
    audio: false,
    preferCurrentTab: true,
  } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    await firstFrame(video);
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
