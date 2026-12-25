// Puts the session video together: the cleaned voice phrase by phrase at its times, the music
// (music.ts), the captions, the pictures of slides.ts, terminal.ts and board.ts, and the author's
// wordmark over them. With `sound` at the end only the sound is made again, over the same pictures.
//
//   bun drafts/showcase/video/cut.ts <folder of the takes> <slides folder> <voice.wav, 48 kHz> <it|en> [floor|choral] [sound]

import { join } from "node:path";
import { chromium } from "playwright";
import { wordmark } from "./cards.ts";
import { music, STYLES } from "./music.ts";
import { FPS, type Lang, SCALE } from "./slides.ts";
import { timeline } from "./timeline.ts";

const [dir = "", slides = "", voiceFile = "", chosen = "it", tune = "floor", only] = process.argv.slice(2);
if (voiceFile === "") throw new Error("name the takes, the slides and the voice");
const lang = chosen as Lang;
const style = STYLES[tune];
if (style === undefined) throw new Error(`no music called ${tune}`);
const t = timeline(lang);
const RATE = 48000;
const run = async (args: string[]): Promise<ArrayBuffer> => {
  const child = Bun.spawn(["ffmpeg", "-loglevel", "error", "-y", ...args], { stdout: "pipe", stderr: "inherit" });
  const result = await new Response(child.stdout).arrayBuffer();
  if ((await child.exited) !== 0) throw new Error(`ffmpeg ${args.join(" ").slice(0, 200)}`);
  return result;
};

// ---- The sound ----
const total = Math.ceil(t.seconds * RATE);
const voice = new Float32Array(total);
const source = new Float32Array(await run(["-i", voiceFile, "-f", "f32le", "-ac", "1", "-ar", String(RATE), "-"]));
for (const phrase of t.phrases) {
  const [pad, tail, fade] = [0.07, 0.14, 0.05];
  const length = Math.round((phrase.out - phrase.in + pad + tail) * RATE);
  const from = Math.round((phrase.in - pad) * RATE);
  const to = Math.round((phrase.at - pad) * RATE);
  for (let i = 0; i < length; i += 1) {
    const edge = Math.min(1, i / (fade * RATE), (length - i) / (fade * RATE));
    if (to + i >= 0 && to + i < total) voice[to + i] = (voice[to + i] ?? 0) + (source[from + i] ?? 0) * edge;
  }
}
const { left, right } = music(style, t);
// The music gives way to the voice, less so to the product's name, which comes with the full beat.
const talking = new Float32Array(total).fill(0.62);
for (const p of t.phrases) talking.fill(p.at === t.name ? 0.5 : 0.24, Math.max(0, Math.round((p.at - 0.2) * RATE)), Math.round((p.until + 0.2) * RATE));
let level = 0.62;
for (let i = 0; i < total; i += 1) {
  const s = i / RATE;
  level += ((talking[i] ?? 0) - level) / (0.16 * RATE);
  const ends = Math.min(1, s / 0.8, Math.max(0, (t.seconds - s) / 2.2));
  left[i] = (left[i] ?? 0) * level * ends;
  right[i] = (right[i] ?? 0) * level * ends;
}
const mixed = new Float32Array(total * 2);
for (let i = 0; i < total; i += 1) {
  mixed[2 * i] = (voice[i] ?? 0) * 1.6 + (left[i] ?? 0);
  mixed[2 * i + 1] = (voice[i] ?? 0) * 1.6 + (right[i] ?? 0);
}
await Bun.write(join(dir, "mix.f32"), mixed);
await run(["-f", "f32le", "-ac", "2", "-ar", String(RATE), "-i", join(dir, "mix.f32"), "-af", `loudnorm=I=${SCALE > 1 ? -14 : -16}:TP=-1.5:LRA=9,aresample=48000`, join(dir, "mix.wav")]);

// ---- The captions, from the script ----
const stamp = (s: number): string => new Date(Math.max(0, s) * 1000).toISOString().slice(11, 23);
const cues = t.phrases.flatMap(({ at, until, text }) => {
  // A long phrase is two captions, parted at the punctuation nearest its middle, or at the space when it has none.
  if (text.length <= 64) return [{ at, until, text }];
  const parts = [...text.matchAll(/[,:.?] /g)].map((m) => m.index + 1);
  const marks = parts.length > 0 ? parts : [...text.matchAll(/ /g)].map((m) => m.index);
  const middle = marks.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0] ?? text.length;
  const split = at + ((until - at) * middle) / text.length;
  return [{ at, until: split - 0.15, text: text.slice(0, middle) }, { at: split, until, text: text.slice(middle + 1) }];
});
await Bun.write(join(dir, `session-${lang}.vtt`), `WEBVTT\n\n${cues.map((c) => `${stamp(c.at)} --> ${stamp(c.until + 0.15)}\n${c.text}\n`).join("\n")}`);

// ---- The pictures: the terminal and the board on their times, the slides and the wordmark over them ----
const pictures = join(dir, `pictures-${lang}.mp4`);
if (only !== "sound") {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 190, height: 34 }, deviceScaleFactor: SCALE });
  await page.setContent(`<style>body{margin:0;opacity:.72}.wm{display:block}</style>${wordmark(30)}`);
  await page.screenshot({ path: join(dir, "mark.png"), omitBackground: true });
  await browser.close();
  const layers = [
    { file: join(dir, "terminal-a.mp4"), at: t.point(2) - 0.35, until: t.cue("open") + 0.35 },
    { file: join(dir, "board.mp4"), at: t.cue("open") + 0.35, until: t.point(10) + 0.3 },
    { file: join(dir, "terminal-b.mp4"), at: t.point(9) - 0.2, until: t.cue("close") + 0.15 },
    ...t.slides.map((s) => ({ file: join(slides, lang, `${s.index}.mp4`), at: s.at, until: s.until })),
  ];
  // Every picture in the colours a player expects of a video: BT.709, video range, rounded exactly
  // (the quick conversion leaves the dark greys greenish).
  const VIDEO = "out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp+bicubic";
  const filters = layers.map((l, i) => `[${i}:v]scale=${VIDEO},format=yuv420p,setpts=PTS-STARTPTS+${l.at.toFixed(3)}/TB,tpad=stop_mode=clone:stop_duration=6[v${i}]`);
  let last = "base";
  layers.forEach((l, i) => {
    filters.push(`[${last}][v${i}]overlay=eof_action=pass:enable='between(t,${l.at.toFixed(3)},${(l.until - 0.5 / FPS).toFixed(3)})'[o${i}]`);
    last = `o${i}`;
  });
  // The opening, the name and the author's card carry the author or the product by themselves.
  // So does the board's closing screen, whose last line names the author where the wordmark goes.
  const closing = [t.cue("close") + 1.2, t.slides.at(-2)?.at ?? t.name] as const;
  const marked = `between(t,${t.slides[0]?.until.toFixed(3)},${(t.name - 0.3).toFixed(3)})*not(between(t,${closing[0].toFixed(3)},${closing[1].toFixed(3)}))`;
  await run([...layers.flatMap((l) => ["-i", l.file]), "-i", join(dir, "mark.png"),
    "-filter_complex", `color=c=0x7E3052:s=${1920 * SCALE}x${1080 * SCALE}:r=${FPS}:d=${t.seconds.toFixed(3)},scale=${VIDEO},format=yuv420p[base];${filters.join(";")};[${layers.length}:v]scale=${VIDEO},format=yuva420p[mark];[${last}][mark]overlay=x=${40 * SCALE}:y=${1004 * SCALE}:enable='${marked}'[m];[m]format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709[out]`,
    "-map", "[out]", "-c:v", "libx264", "-preset", "medium", "-crf", SCALE > 1 ? "16" : "22",
    // A level every hardware decoder takes, and a whole picture at least every two seconds.
    "-profile:v", "high", "-level:v", SCALE > 1 ? "5.1" : "4.1", "-g", String(FPS * 2), "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-t", t.seconds.toFixed(3), pictures]);
}
const name = `session-${lang}-${tune}${SCALE > 1 ? `-${1080 * SCALE}p` : ""}.mp4`;
await run(["-i", pictures, "-i", join(dir, "mix.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", SCALE > 1 ? "320k" : "160k", "-t", t.seconds.toFixed(3), "-movflags", "+faststart", join(dir, name)]);
console.log(`${name}, ${t.seconds.toFixed(1)} s`);
