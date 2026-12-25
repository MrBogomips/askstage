// Electronic music for the session video, composed and played here: no sample, no licence. One long
// climb, as progressive house does it: an arpeggio whose filter opens, a kick that comes with the
// first chapter, a break when the talk starts and the full beat when the user decides. The sections
// are the video's own, so the picture and the music turn together.

export type Style = {
  readonly bpm: number;
  /** For each chord its bass, then the notes the arpeggios and the chords take. */
  readonly chords: readonly (readonly number[])[];
  readonly pattern: readonly number[];
  /** The second arpeggio, against the first; the sixteenths the full chords strike on. */
  readonly counter: readonly number[];
  readonly stabs: readonly number[];
  /** The tune over each chord: [sixteenth, length in sixteenths, note]. */
  readonly tune: readonly (readonly (readonly [number, number, number])[])[];
  /** `off`: one bass note between the kicks; `roll`: three. */
  readonly bass: "off" | "roll";
  readonly kick: number;
  readonly hats: number;
  readonly pump: number;
};

const CHORDS = [[40, 64, 67, 71, 74, 78], [36, 64, 67, 71, 74, 79], [43, 62, 67, 71, 74, 78], [38, 62, 66, 69, 74, 76]];
const TUNE = [
  [[0, 6, 71], [6, 6, 74], [12, 8, 76], [22, 4, 74], [26, 6, 71]],
  [[0, 6, 72], [6, 6, 74], [12, 10, 79], [24, 8, 76]],
  [[0, 6, 74], [6, 6, 71], [12, 8, 74], [22, 4, 76], [26, 6, 78]],
  [[0, 6, 76], [6, 6, 74], [12, 12, 69], [26, 6, 71]],
] as const;
export const STYLES: Readonly<Record<string, Style>> = {
  // Many voices: two arpeggios in counterpoint, wide chords and a tune over them.
  choral: { bpm: 124, chords: CHORDS, pattern: [0, 2, 4, 1, 3, 2, 4, 3, 1, 4, 2, 3, 0, 3, 4, 2], counter: [4, -1, 2, -1, 3, 1, -1, 4, -1, 2, -1, 3, 1, -1, 4, -1], stabs: [0, 6, 12, 16, 22, 28], tune: TUNE, bass: "off", kick: 0.46, hats: 1, pump: 0.62 },
  // The same climb for the dance floor: faster, a harder kick, a rolling bass, chords off the beat.
  floor: { bpm: 130, chords: CHORDS, pattern: [0, 4, 2, 4, 1, 4, 3, 4, 0, 4, 2, 4, 3, 4, 1, 4], counter: [-1, -1, 3, -1, -1, -1, 4, -1, -1, -1, 2, -1, -1, 4, 3, -1], stabs: [2, 6, 10, 14, 18, 22, 26, 29], tune: TUNE, bass: "roll", kick: 0.62, hats: 1.5, pump: 0.8 },
};

/** The parts of the video the music turns on. */
export type Moments = { readonly slides: readonly { readonly at: number }[]; readonly name: number; readonly seconds: number; point(n: number): number };

const RATE = 48000;
/** The energy over the video: [time, arpeggio's opening 0..1, beat 0..1]. */
type Shape = readonly (readonly [time: number, open: number, beat: number])[];

export const music = (style: Style, moments: Moments): { left: Float32Array; right: Float32Array } => {
  const { seconds, name } = moments;
  const sixteenth = 15 / style.bpm;
  // The beat is counted back from the name, which must fall on the first of a chord.
  const lead = Math.ceil(name / (sixteenth * 32)) * 32;
  const start = name - lead * sixteenth;
  const near = (t: number): number => start + Math.round((t - start) / (sixteenth * 4)) * sixteenth * 4;
  const [, first = 0, second = 0, third = 0, decide = 0, after = 0] = moments.slides.map(({ at }) => near(at));
  const last = near(moments.point(10) - 0.35);
  const shape: Shape = [
    [0, 0.24, 0], [first, 0.38, 0.5], [second, 0.52, 0.75], [third, 0.6, 0], [decide - sixteenth * 16, 0.95, 0],
    [decide, 1, 1], [after, 0.85, 1], [last, 0.55, 0], [name, 1, 1], [seconds, 0.8, 1],
  ];
  const drops = [decide, name];
  const total = Math.ceil(seconds * RATE);
  const dry = [new Float32Array(total), new Float32Array(total)] as const;
  const wet = [new Float32Array(total), new Float32Array(total)] as const;
  const drums = new Float32Array(total);
  const TAU = Math.PI * 2;
  const hertz = (note: number): number => 440 * 2 ** ((note - 69) / 12);
  const open = (t: number): number => {
    const next = shape.findIndex(([at]) => at > t);
    if (next < 0) return shape.at(-1)?.[1] ?? 0;
    const [t0, a] = shape[next - 1] ?? [0, 0];
    const [t1, b] = shape[next] ?? [1, 0];
    return a + ((b - a) * (t - t0)) / (t1 - t0);
  };
  const beatOn = (t: number): number => [...shape].reverse().find(([at]) => at <= t + 0.02)?.[2] ?? 0;
  // A saw made of its harmonics, each let through as far as the filter is open: nothing folds back.
  const saw = (at: number, note: number, length: number, cutoff: number, gain: number, pan: number, echo: boolean): void => {
    const f = hertz(note);
    const from = Math.round(at * RATE);
    const size = Math.round((length + 0.12) * RATE);
    const parts = Array.from({ length: Math.min(28, Math.floor(15000 / f)) }, (_, i) => {
      const h = i + 1;
      return { step: (TAU * f * h) / RATE, level: 1 / h / Math.sqrt(1 + ((f * h) / cutoff) ** 4), h };
    }).filter(({ level }) => level > 0.004);
    for (let i = 0; i < size && from + i < total; i += 1) {
      const s = i / RATE;
      const envelope = Math.min(1, s / 0.004) * (s < length ? 1 - 0.55 * (s / length) : 0.45 * Math.exp(-(s - length) * 45));
      let value = 0;
      for (const { step, level, h } of parts) value += level * Math.exp(-s * h * 0.9) * (Math.sin(step * i) + 0.6 * Math.sin(step * 1.0045 * i));
      const out = value * envelope * gain;
      dry[0][from + i] = (dry[0][from + i] ?? 0) + out * (1 - pan);
      dry[1][from + i] = (dry[1][from + i] ?? 0) + out * pan;
      if (echo) {
        wet[0][from + i] = (wet[0][from + i] ?? 0) + out * pan;
        wet[1][from + i] = (wet[1][from + i] ?? 0) + out * (1 - pan);
      }
    }
  };
  let seed = 7;
  const noise = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 1073741824 - 1;
  };
  const beat = 60 / style.bpm;
  const kicks: number[] = [];
  for (let n = 0; start + n * sixteenth < seconds; n += 1) {
    const t = start + n * sixteenth;
    if (t < 0) continue;
    const o = open(t);
    const on = beatOn(t);
    // The name comes on the first chord.
    const turn = (Math.floor(n / 32) + 4000 - lead / 32) % style.chords.length;
    const chord = style.chords[turn] as readonly number[];
    const step = style.pattern[n % style.pattern.length] ?? 0;
    const cutoff = (260 + 5200 * o ** 1.8);
    if (o > 0.01) {
      saw(t, (chord[1 + step] ?? 60) + (o > 0.72 && n % 8 === 5 ? 12 : 0), 0.2, cutoff, 0.05 + 0.03 * o, n % 2 ? 0.62 : 0.38, true);
      if (n % 32 === 0) chord.slice(1, 5).forEach((note, i) => saw(t, note - 12, beat * 7.6, 180 + 900 * o, 0.022, 0.2 + i * 0.2, false));
    }
    const place = n % 32;
    const other = style.counter[n % style.counter.length] ?? -1;
    if (o > 0.45 && other >= 0) saw(t, (chord[1 + other] ?? 60) + 12, 0.13, cutoff * 0.8, 0.03 * o, n % 3 ? 0.82 : 0.18, true);
    if (on > 0.7 && style.stabs.includes(place)) {
      chord.slice(1).forEach((note, i) => {
        saw(t, note - 12, sixteenth * 1.7, 700 + 3600 * o, 0.024 * on, 0.1 + i * 0.2, true);
        saw(t, note + 0.09, sixteenth * 1.7, 700 + 3600 * o, 0.017 * on, 0.9 - i * 0.2, false);
      });
    }
    if (on > 0.9 || (on === 0 && o > 0.6)) {
      for (const [at, length, note] of style.tune[turn] ?? []) {
        if (at !== place) continue;
        for (const [off, pan] of [[0, 0.5], [0.08, 0.25], [-0.08, 0.75], [-12, 0.5]] as const) saw(t, note + off, length * sixteenth * 0.92, 900 + 2600 * o, off === -12 ? 0.03 : 0.024, pan, off === 0);
      }
    }
    if (on > 0.3) {
      const root = chord[0] ?? 36;
      if (style.bass === "off" && n % 4 === 2) saw(t, root, sixteenth * 1.8, 420 + 600 * o, 0.17 * on, 0.5, false);
      if (style.bass === "roll" && n % 4 !== 0) saw(t, root, sixteenth * 0.75, 360 + 800 * o, (n % 4 === 2 ? 0.19 : 0.13) * on, 0.5, false);
    }
    const hit = (length: number, make: (s: number) => number): void => {
      const from = Math.round(t * RATE);
      for (let i = 0; i < length * RATE && from + i < total; i += 1) drums[from + i] = (drums[from + i] ?? 0) + make(i / RATE);
    };
    // Noise with its low end taken away.
    const hiss = (keep: number): (() => number) => {
      let low = 0;
      return () => {
        const x = noise();
        low += keep * (x - low);
        return x - low;
      };
    };
    if (on > 0 && n % 4 === 0) {
      kicks.push(t);
      hit(0.34, (s) => style.kick * (0.4 + 0.6 * on) * Math.min(1, s / 0.001) * (Math.exp(-s * 9.5) * Math.sin(TAU * (47 * s + (150 / 36) * (1 - Math.exp(-s * 36)))) + 0.25 * Math.exp(-s * 260) * noise()));
    }
    if (on > 0.4 && n % 4 === 2) { const make = hiss(0.7); hit(0.16, (s) => 0.11 * style.hats * on * Math.exp(-s * 17) * make()); }
    if (on > 0.7 && n % 2 === 1) { const make = hiss(0.8); hit(0.05, (s) => 0.045 * style.hats * Math.exp(-s * 80) * make()); }
    if (on > 0.7 && n % 8 === 4) { const make = hiss(0.25); hit(0.24, (s) => 0.17 * (s < 0.022 ? 0.5 + 0.5 * Math.cos(TAU * 90 * s) : Math.exp(-(s - 0.022) * 19)) * make()); }
    for (const drop of drops) {
      const left = Math.round((drop - t) / sixteenth);
      // Before a drop the snare counts faster; on it, a crash and a fall.
      const roll = drop === name ? 8 : 32;
      if (left > 0 && left <= roll && (left > 16 ? left % 4 === 0 : left > 8 ? left % 2 === 0 : true)) { const make = hiss(0.3); const gain = 0.05 + 0.1 * (1 - left / roll); hit(0.1, (s) => gain * Math.exp(-s * 38) * make()); }
      if (left === 0) { const make = hiss(0.5); hit(2.4, (s) => 0.2 * Math.exp(-s * 1.9) * make() + 0.42 * Math.exp(-s * 2.4) * Math.sin(TAU * (34 * s + 9 * (1 - Math.exp(-s * 4))))); }
    }
  }
  // Echoes three sixteenths apart, from side to side, each darker than the one before.
  const gap = Math.round((beat * 3 * RATE) / 4);
  const [a, b] = wet;
  let [darkA, darkB] = [0, 0];
  for (let i = gap; i < total; i += 1) {
    darkA += 0.3 * ((b[i - gap] ?? 0) - darkA);
    darkB += 0.3 * ((a[i - gap] ?? 0) - darkB);
    a[i] = (a[i] ?? 0) + 0.52 * darkA;
    b[i] = (b[i] ?? 0) + 0.52 * darkB;
  }
  // Everything but the drums breathes with the kick.
  let k = 0;
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  // The loudest second sets the level, not the highest peak: the crash is rounded off, the rest stays full.
  let energy = 0;
  let sum = 0;
  for (let i = 0; i < total; i += 1) {
    const t = i / RATE;
    while ((kicks[k + 1] ?? Number.POSITIVE_INFINITY) <= t) k += 1;
    const since = t - (kicks[k] ?? Number.POSITIVE_INFINITY);
    const duck = since >= 0 && since < beat ? 1 - style.pump * beatOn(t) * Math.exp(-since * 7.5) : 1;
    left[i] = ((dry[0][i] ?? 0) + 0.55 * (a[i] ?? 0)) * duck + (drums[i] ?? 0);
    right[i] = ((dry[1][i] ?? 0) + 0.55 * (b[i] ?? 0)) * duck + (drums[i] ?? 0);
    sum += (left[i] ?? 0) ** 2 + (right[i] ?? 0) ** 2;
    if (i % RATE === RATE - 1) {
      energy = Math.max(energy, Math.sqrt(sum / RATE / 2));
      sum = 0;
    }
  }
  for (let i = 0; i < total; i += 1) {
    left[i] = Math.tanh(((left[i] ?? 0) / energy) * 0.42) * 0.62;
    right[i] = Math.tanh(((right[i] ?? 0) / energy) * 0.42) * 0.62;
  }
  return { left, right };
};
