// When everything in the session video happens. The voice is the clock: each phrase keeps its own
// pace and the pauses inside a point stay the reader's; the pauses between points are rebuilt, long
// enough for the title slides. The board, the terminal, the slides, the captions and the sound all
// read their times from here.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Lang, SLIDES } from "./slides.ts";

type Phrase = { point: number; in: number; out: number; text: string; wait?: number };
type Voice = { phrases: Phrase[]; cues: Record<string, number> };

/** The point each chapter's slide comes before; the first and the last slide carry their own point. */
const CHAPTER_POINTS = [3, 5, 6, 7, 9];
const LEAD = 0.9;
const PAUSE = 0.8;
/** Before the last point: the closing screen draws its line. */
const CLOSING = 3.7;
/** The voice may start this long before a slide leaves. */
const OVERLAP = 0.15;
/** The product's name stays this long on the last slide; then the author's card, this long. */
const NAME = 3;
const AUTHOR = 5;

export const timeline = (lang: Lang) => {
  const voice = JSON.parse(readFileSync(join(import.meta.dir, `voice-${lang}.json`), "utf8")) as Voice;
  const slides: { index: number; at: number; until: number }[] = [];
  const points = new Map<number, number>();
  let clock = LEAD;
  let before: Phrase | undefined;
  const phrases = voice.phrases.map((phrase) => {
    if (before?.point === phrase.point) clock += phrase.in - before.out;
    else if (before !== undefined) {
      const chapter = CHAPTER_POINTS.indexOf(phrase.point);
      if (chapter >= 0) {
        const at = clock + 0.55;
        const until = at + (SLIDES[chapter + 1]?.seconds ?? 0);
        slides.push({ index: chapter + 1, at, until });
        clock = until - OVERLAP;
      } else clock += phrase.point === 10 ? CLOSING : PAUSE;
    }
    clock += phrase.wait ?? 0;
    const at = clock;
    if (!points.has(phrase.point)) points.set(phrase.point, at);
    clock += phrase.out - phrase.in;
    before = phrase;
    return { ...phrase, at, until: clock };
  });
  const point = (n: number): number => points.get(n) ?? Number.NaN;
  const name = phrases.at(-1)?.at ?? clock;
  const seconds = name + NAME + AUTHOR;
  slides.unshift({ index: 0, at: 0, until: point(2) - 0.35 });
  slides.push({ index: SLIDES.length - 2, at: point(10) - 0.35, until: name + NAME });
  slides.push({ index: SLIDES.length - 1, at: name + NAME, until: seconds });
  /** The video time of a named moment of the voice. */
  const cue = (name: string): number => {
    const source = voice.cues[name];
    if (source === undefined) throw new Error(`no cue ${name}`);
    const phrase = [...phrases].reverse().find((p) => p.in <= source + 0.01);
    if (phrase === undefined) throw new Error(`cue ${name} is before the voice`);
    return phrase.at + Math.min(source, phrase.out) - phrase.in;
  };
  return { phrases, slides, point, cue, name, seconds };
};

if (import.meta.main) {
  const t = timeline((process.argv[2] ?? "it") as Lang);
  for (const p of t.phrases) console.log(p.at.toFixed(2), p.until.toFixed(2), p.point, p.text);
  console.log(t.slides, t.seconds);
}
