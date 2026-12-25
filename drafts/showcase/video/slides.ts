// The title slides of the session video, in the language of the brand screens (docs/DESIGN.md,
// section 4): the wall, the chalk, Funnel Display, and the one line that writes AskStage's question
// mark and goes on, with a stop for each chapter. Every slide draws the same line, a stretch
// further, so that cutting from slide to slide reads as one movement.
//
//   bun drafts/showcase/video/slides.ts <out folder> [it|en]   # <n>.mp4, <n>.png for each slide

import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { LEVEL, QUESTION, track } from "../../../packages/view/src/look/line.ts";
import { authorHtml, finaleHtml, MOVES, presenter } from "./cards.ts";
import { timeline } from "./timeline.ts";

export const SIZE = { width: 1920, height: 1080 };
/** How many pixels a point of the design takes: 1 for the site, 2 for a 4K cut (`VIDEO_SCALE=2`). */
export const SCALE = Number(process.env.VIDEO_SCALE ?? 1);
export const FPS = 30;
export type Lang = "en" | "it";

type Slide = { readonly title: Readonly<Record<Lang, string>>; readonly seconds: number };

/** The opening, the five chapters, the finale and the author's card, which last what the timeline says. */
export const SLIDES: readonly Slide[] = [
  { title: { en: "One decision,\nfrom start to finish", it: "Una decisione,\ndall’inizio alla fine" }, seconds: 3.2 },
  { title: { en: "The agent\nprepares", it: "L’agente\nprepara" }, seconds: 2 },
  { title: { en: "You look", it: "Tu guardi" }, seconds: 2 },
  { title: { en: "You talk\nit over", it: "Ne parlate" }, seconds: 2 },
  { title: { en: "You decide", it: "Decidi" }, seconds: 2 },
  { title: { en: "The agent\ncarries on", it: "L’agente\ncontinua" }, seconds: 2 },
  { title: { en: "The agent asks.\nYou decide.", it: "L’agente chiede.\nTu decidi." }, seconds: 4 },
  { title: { en: "MrBogomips", it: "MrBogomips" }, seconds: 5 },
];
const CHAPTERS = SLIDES.length - 3;

const END = 692;
const way = track([[0, LEVEL], ...QUESTION, [270, 130], [270, LEVEL], [END, LEVEL]]);
const asked = track([[0, LEVEL], ...QUESTION]);
/** From the question mark's last bend to the end: the run the stops share, as on the closing screen. */
const RUN = END - 294;
const stops = Array.from({ length: CHAPTERS }, (_, i) => way.length - RUN + (RUN * (i + 1)) / (CHAPTERS + 1));
/** Where the dot rests at the end of each slide. */
const rests = [asked.length, ...stops, way.length];
const DROP = 48;

const font = (name: string) =>
  readFileSync(join(import.meta.dir, "../../../packages/view/src/look/fonts", `${name}-Variable.woff2`)).toString("base64");

const FONTS = `@font-face{font-family:FD;src:url(data:font/woff2;base64,${font("FunnelDisplay")});font-weight:300 800}
@font-face{font-family:FS;src:url(data:font/woff2;base64,${font("FunnelSans")});font-weight:300 800}`;

export const slideHtml = (index: number, lang: Lang): string => {
  const slide = SLIDES[index] as Slide;
  const points = Array.from({ length: 1201 }, (_, i) => way.at((way.length * i) / 1200));
  if (index === SLIDES.length - 1) return authorHtml(lang, FONTS);
  if (index === SLIDES.length - 2) {
    const t = timeline(lang);
    const from = t.slides[index]?.at ?? 0;
    const said = t.phrases.filter(({ point }) => point === 10).map(({ at }) => at - from);
    const lines = slide.title[lang].split("\n").map((text, i) => ({ text, at: said[i] ?? 0 }));
    return finaleHtml(lang, FONTS, "AskStage", { lines, name: t.name - from, way: { d: way.d, length: way.length, points, asked: asked.length, stops } });
  }
  const data = {
    index, points, stops: stops.map((at) => ({ at, point: way.at(at) })),
    from: index === 0 ? 0 : rests[index - 1], to: rests[index], length: way.length, drop: DROP, seconds: slide.seconds,
  };
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>
${FONTS}
*{box-sizing:border-box}html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#7E3052;color:#FEF4F7}
.name{position:absolute;left:120px;top:88px;font:500 44px FD}
h1{position:absolute;left:120px;top:210px;margin:0;font:400 132px/1.08 FD;letter-spacing:-.02em;white-space:pre-line}
${index === 0 ? "h1{font-size:112px}" : ""}
svg{position:absolute}#road{position:absolute;left:0;top:560px;width:1920px;height:480px;overflow:visible}
#road path{fill:none;stroke-width:7;stroke-linecap:round;stroke-linejoin:round}
.line{stroke:#FEF4F7}.ahead{stroke:#E79CB8;stroke-dasharray:.1 16}
.stop{fill:#7E3052;stroke:#FEF4F7;stroke-width:7}.dot{fill:#F8E035}
</style><div class="name">AskStage</div><h1>${slide.title[lang]}</h1>${index === 0 ? presenter() : ""}
<svg id="road" viewBox="0 0 720 180"><path class="ahead" d="${way.d}"/><path class="line" d="${way.d}"/><g id="stops"></g><circle class="dot" r="15"/></svg>
<script>${MOVES}
const S=${JSON.stringify(data)};
const line=document.querySelector(".line"),dot=document.querySelector(".dot"),stops=document.getElementById("stops");
const at=(d)=>S.points[Math.round(Math.max(0,Math.min(1,d/S.length))*1200)];
window.draw=(t)=>{
  const move=S.index===0?gentle((t-.1)/1.5):gentle((t-.15)/1.1);
  // A chapter starts with the dot under the question mark lifted back on the line.
  const d=S.from+(S.to-S.from)*move;
  const [x,y]=at(d);
  const fall=S.index===0?ease((t-1.6)/.35):S.index===1?1-ease(t/.3):0;
  line.setAttribute("stroke-dasharray",d+" "+(S.length+50));
  dot.setAttribute("cx",x);dot.setAttribute("cy",y+S.drop*fall);
  stops.innerHTML=S.stops.filter((s)=>s.at<d-1||(s.at<=d+1&&move<1&&S.index===0)).map((s)=>'<circle class="stop" r="10" cx="'+s.point[0]+'" cy="'+s.point[1]+'"/>').join("");
  if(S.index===0){const face=document.getElementById("face"),k=ease(part(t,.55,.8));document.getElementById("ring").setAttribute("stroke-dasharray",gentle(part(t,.2,1))+" 2");face.style.opacity=k;face.firstChild.style.transform="scale("+(1.12-.12*k)+")";
    const sign=document.getElementById("sign"),n=ease(part(t,1,.6));sign.style.opacity=n;sign.style.transform="translateY("+24*(1-n)+"px)"}
};
draw(0);
</script></html>`;
};

if (import.meta.main) {
  const [out = "", only, one] = process.argv.slice(2); // a language, then the number of one slide
  if (out === "") throw new Error("name the output folder");
  const browser = await chromium.launch();
  try {
    for (const lang of (only ? [only] : ["it", "en"]) as Lang[]) {
      const folder = join(out, lang);
      mkdirSync(folder, { recursive: true });
      await Promise.all(
        SLIDES.map(async (slide, index) => {
          if (one !== undefined && Number(one) !== index) return;
          const own = timeline(lang).slides[index];
          const seconds = index >= SLIDES.length - 2 && own ? own.until - own.at : slide.seconds;
          const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: SCALE });
          await page.setContent(slideHtml(index, lang));
          await page.evaluate(async () => {
            await document.fonts.ready;
            await Promise.all([...document.images].map((image) => image.decode()));
          });
          const encoder = Bun.spawn(
            ["ffmpeg", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-",
              "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-pix_fmt", "yuv420p", join(folder, `${index}.mp4`)],
            { stdin: "pipe", stderr: "inherit" },
          );
          for (let frame = 0; frame < seconds * FPS; frame += 1) {
            await page.evaluate((t) => (window as unknown as { draw(t: number): void }).draw(t), frame / FPS);
            encoder.stdin.write(await page.screenshot({ type: "jpeg", quality: 95 }));
          }
          encoder.stdin.end();
          await page.screenshot({ path: join(folder, `${index}.png`) });
          if ((await encoder.exited) !== 0) throw new Error(`slide ${index} was not encoded`);
          await page.close();
        }),
      );
    }
  } finally {
    await browser.close();
  }
}
