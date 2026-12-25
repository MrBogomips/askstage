// Puts the session video together: the cleaned voice phrase by phrase at its times, music and sounds
// made here from sine waves (nothing licensed), the captions, and the pictures of slides.ts,
// terminal.ts and board.ts.
//
//   bun drafts/showcase/video/cut.ts <folder of the takes> <slides folder> <voice.wav, 48 kHz> [it|en]

import { join } from "node:path";
import { FPS, type Lang } from "./slides.ts";
import { timeline } from "./timeline.ts";

const [dir = "", slides = "", voiceFile = "", chosen = "it"] = process.argv.slice(2);
if (voiceFile === "") throw new Error("name the takes, the slides and the voice");
const lang = chosen as Lang;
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
const left = new Float32Array(total);
const right = new Float32Array(total);
const hertz = (note: number): number => 440 * 2 ** ((note - 69) / 12);
const add = (i: number, value: number, pan: number): void => {
  if (i < 0 || i >= total) return;
  left[i] = (left[i] ?? 0) + value * (1 - pan);
  right[i] = (right[i] ?? 0) + value * pan;
};
const pluck = (at: number, note: number, gain: number, pan = 0.5, decay = 1.1): void => {
  const f = hertz(note);
  for (let i = 0; i < decay * 3 * RATE; i += 1) {
    const s = i / RATE;
    const shape = Math.min(1, s / 0.006) * Math.exp(-s / (decay * 0.45));
    add(Math.round(at * RATE) + i, gain * shape * (Math.sin(2 * Math.PI * f * s) + 0.25 * Math.sin(4 * Math.PI * f * s) * Math.exp(-s * 5)), pan);
  }
};
const CHORDS = [[45, 57, 64, 71, 73], [42, 54, 61, 69, 73], [38, 57, 62, 66, 73], [40, 56, 62, 66, 71]];
const BAR = 6;
for (let bar = 0; bar * BAR < t.seconds; bar += 1) {
  const chord = CHORDS[bar % CHORDS.length] as number[];
  chord.forEach((note, voiceIndex) => {
    const f = hertz(note);
    const pan = 0.25 + (0.5 * voiceIndex) / (chord.length - 1);
    for (let i = 0; i < (BAR + 2.5) * RATE; i += 1) {
      const s = i / RATE;
      const shape = Math.min(1, s / 2.2) * Math.min(1, Math.max(0, (BAR + 2.5 - s) / 2.5));
      const drift = Math.sin(2 * Math.PI * f * s + 0.6 * Math.sin(2 * Math.PI * 0.21 * s + voiceIndex)) + 0.5 * Math.sin(2 * Math.PI * f * 1.003 * s);
      add(Math.round(bar * BAR * RATE) + i, 0.022 * shape * drift, pan);
    }
  });
  [0, 1.5, 2.25, 3.75, 4.5].forEach((beat, i) => pluck(bar * BAR + beat, (chord[1 + (i * 2 + bar) % 4] ?? 57) + 12, 0.016, i % 2 ? 0.68 : 0.32));
}
// The music gives way to the voice and leaves with the end.
let duck = 1;
for (let i = 0; i < total; i += 1) {
  const s = i / RATE;
  const talking = t.phrases.some((p) => s > p.at - 0.25 && s < p.until + 0.25);
  duck += ((talking ? 0.5 : 1) - duck) / (0.18 * RATE);
  const ends = Math.min(1, s / 1.2, Math.max(0, (t.seconds - s) / 2.2));
  left[i] = (left[i] ?? 0) * duck * ends;
  right[i] = (right[i] ?? 0) * duck * ends;
}
// The line's own sounds: a note for each stop, one step up at a time, and two for the Send.
t.slides.forEach((slide, i) => pluck(slide.at + (i === 0 ? 1.65 : 1.15), [69, 71, 73, 76, 78, 81, 85][i] ?? 69, 0.075, 0.5, 1.4));
pluck(t.cue("send") + 0.72, 76, 0.05); pluck(t.cue("send") + 0.84, 81, 0.05);
const mixed = new Float32Array(total * 2);
for (let i = 0; i < total; i += 1) {
  mixed[2 * i] = (voice[i] ?? 0) * 1.6 + (left[i] ?? 0);
  mixed[2 * i + 1] = (voice[i] ?? 0) * 1.6 + (right[i] ?? 0);
}
await Bun.write(join(dir, "mix.f32"), mixed);
await run(["-f", "f32le", "-ac", "2", "-ar", String(RATE), "-i", join(dir, "mix.f32"), "-af", "loudnorm=I=-16:TP=-1.5:LRA=9,aresample=48000", join(dir, "mix.wav")]);

// ---- The captions, from the script ----
const stamp = (s: number): string => new Date(Math.max(0, s) * 1000).toISOString().slice(11, 23);
const cues = t.phrases.flatMap(({ at, until, text }) => {
  // A long phrase is two captions, parted at the punctuation nearest its middle.
  if (text.length <= 64) return [{ at, until, text }];
  const marks = [...text.matchAll(/[,:.?] /g)].map((m) => m.index + 1);
  const middle = marks.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0] ?? text.length;
  const split = at + ((until - at) * middle) / text.length;
  return [{ at, until: split - 0.15, text: text.slice(0, middle) }, { at: split, until, text: text.slice(middle + 1) }];
});
await Bun.write(join(dir, `session-${lang}.vtt`), `WEBVTT\n\n${cues.map((c) => `${stamp(c.at)} --> ${stamp(c.until + 0.15)}\n${c.text}\n`).join("\n")}`);

// ---- The pictures: the terminal and the board on their times, the slides over them ----
const layers = [
  { file: join(dir, "terminal-a.mp4"), at: t.point(2) - 0.35, until: t.cue("open") + 0.35 },
  { file: join(dir, "board.mp4"), at: t.cue("open") + 0.35, until: t.point(10) + 0.3 },
  { file: join(dir, "terminal-b.mp4"), at: t.point(9) - 0.2, until: t.cue("close") + 0.15 },
  ...t.slides.map((s) => ({ file: join(slides, lang, `${s.index}.mp4`), at: s.at, until: s.until })),
];
const inputs = layers.flatMap((l) => ["-i", l.file]);
const filters = layers.map((l, i) => `[${i}:v]setpts=PTS-STARTPTS+${l.at.toFixed(3)}/TB,tpad=stop_mode=clone:stop_duration=6[v${i}]`);
let last = "base";
layers.forEach((l, i) => {
  filters.push(`[${last}][v${i}]overlay=eof_action=pass:enable='between(t,${l.at.toFixed(3)},${(l.until - 0.5 / FPS).toFixed(3)})'[o${i}]`);
  last = `o${i}`;
});
await run([...inputs, "-i", join(dir, "mix.wav"), "-filter_complex", `color=c=0x7E3052:s=1920x1080:r=${FPS}:d=${t.seconds.toFixed(3)}[base];${filters.join(";")};[${last}]format=yuv420p[out]`,
  "-map", "[out]", "-map", `${layers.length}:a`, "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-tune", "animation", "-c:a", "aac", "-b:a", "128k", "-t", t.seconds.toFixed(3), "-movflags", "+faststart", join(dir, `session-${lang}.mp4`)]);
console.log(`session-${lang}.mp4, ${t.seconds.toFixed(1)} s`);
