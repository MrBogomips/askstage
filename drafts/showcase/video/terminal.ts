// The terminal scenes of the session video: the request, the agent's reading (sped up, and said so),
// and what the agent does with the answers. Drawn, not recorded: the board is the real one, these
// follow the script. Every line comes at a time of the voice.
//
//   bun drafts/showcase/video/terminal.ts <out folder> [it|en]     # terminal-a.mp4, terminal-b.mp4

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { FPS, type Lang, SCALE, SIZE } from "./slides.ts";
import { timeline } from "./timeline.ts";

const TEXT = {
  it: {
    title: "e-commerce", h: "# Pagamento con un tocco", goal: "Obiettivo: conferma in meno di", goalB: "800 ms",
    now: "Con il controllo antifrode:", nowB: "820 ms", open: "Da decidere: dove va il controllo?",
    ask: "/askstage deep Dove mettiamo il controllo antifrode?", work: "Al lavoro", fast: "lettura accelerata",
    read: ["Legge docs/checkout-spec.md", "Analizza src/checkout/authorize.ts"], write: "Prepara la pagina e le domande",
    ready: "3 domande pronte in AskStage", link: "Apri la bacheca",
    got: "Risposte ricevute da AskStage: 2, più una nota", items: ["Controllo antifrode: autorizza subito, addebita dopo", "Se il controllo non risponde: accetta e verifica a mano", "Nome al lancio: rimandata"],
    upd: "Aggiorna docs/checkout-spec.md", minus: "- Da decidere: dove va il controllo?", plus: ["+ Autorizza subito, addebita dopo il controllo: 640 ms", "+ Nelle prime due settimane, dietro un interruttore"], done: "Chiude la sessione",
  },
  en: {
    title: "store", h: "# One-tap checkout", goal: "Goal: confirmation in under", goalB: "800 ms",
    now: "With the fraud check:", nowB: "820 ms", open: "To decide: where does the check go?",
    ask: "/askstage deep Where does the fraud check run?", work: "Working", fast: "reading sped up",
    read: ["Reads docs/checkout-spec.md", "Analyzes src/checkout/authorize.ts"], write: "Prepares the page and the questions",
    ready: "3 questions ready in AskStage", link: "Open the board",
    got: "Answers received from AskStage: 2, and a note", items: ["Fraud check: authorize now, charge later", "If the check does not answer: accept, then review by hand", "Name at launch: postponed"],
    upd: "Updates docs/checkout-spec.md", minus: "- To decide: where does the check go?", plus: ["+ Authorize now, charge after the check: 640 ms", "+ Behind a flag for the first two weeks"], done: "Closes the session",
  },
} as const;

type Line = { at: number; html: string; type?: number; cls?: string };
const font = (name: string) =>
  readFileSync(join(import.meta.dir, "../../../packages/view/src/look/fonts", `${name}-Variable.woff2`)).toString("base64");

const html = (title: string, lines: Line[], extra: { fast?: { from: number; to: number; text: string }; press?: number }) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:M;src:url(data:font/woff2;base64,${font("SplineSansMono")});font-weight:300 700}
*{box-sizing:border-box}html,body{margin:0;width:1920px;height:1080px;background:#6A2443;overflow:hidden}
.w{position:absolute;inset:70px 110px 110px;border-radius:18px;background:#121214;color:#D4D4D8;font:400 34px/1.62 M;overflow:hidden}
.bar{height:62px;padding:0 26px;border-bottom:1px solid #27272A;color:#A1A1AA;font-size:23px;line-height:62px}
.b{padding:34px 48px}p{margin:0;white-space:pre;visibility:hidden}p.gap{margin-top:30px}
b{color:#FAFAFA;font-weight:600}.warn{color:#FBBF24;font-weight:600}.ok{color:#34D399}.minus{color:#FB7185;padding-left:44px}.plus{color:#34D399;padding-left:44px}.sub{color:#A1A1AA;padding-left:44px}
.cmd{color:#FAFAFA}.cmd::before{content:"› ";color:#F8E035}.btn{display:inline-block;padding:4px 30px;border-radius:99px;background:#FAFAFA;color:#18181B;font-weight:600}
.fast{position:absolute;right:40px;bottom:30px;color:#A1A1AA;font-size:24px;visibility:hidden}
svg.hand{position:absolute;left:0;top:0;visibility:hidden}.spin{color:#F8E035}
</style><div class="w"><div class="bar">${title}</div><div class="b">${lines.map((l) => `<p class="${l.cls ?? ""}">${l.html}</p>`).join("")}</div><div class="fast">${extra.fast ? `▸▸ ${extra.fast.text}` : ""}</div></div>
<svg class="hand" width="40" height="48" viewBox="0 0 20 24"><path d="M2 1.5v17l4.4-4 2.9 6.8 3.3-1.4-2.9-6.6h6z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>
<script>const L=${JSON.stringify(lines)},X=${JSON.stringify(extra)},ps=[...document.querySelectorAll("p")],full=ps.map((p)=>p.textContent);
const hand=document.querySelector(".hand"),fast=document.querySelector(".fast"),btn=document.querySelector(".btn");
window.draw=(t)=>{L.forEach((l,i)=>{const p=ps[i];p.style.visibility=t>=l.at?"visible":"hidden";p.style.opacity=Math.min(1,Math.max(0,(t-l.at)/.18));
 if(l.type){const n=Math.floor(full[i].length*Math.min(1,Math.max(0,(t-l.at)/l.type)));p.textContent=full[i].slice(0,n)+(t<l.at+l.type+.5&&t%1<.6?"▏":"")}
 const s=p.querySelector(".spin");if(s){const next=L[i+1]?.at??1e9;s.textContent=t<next?"◐◓◑◒"[Math.floor(t*8)%4]:"✓"}});
 if(X.fast)fast.style.visibility=t>=X.fast.from&&t<X.fast.to?"visible":"hidden";
 if(X.press&&btn){const r=btn.getBoundingClientRect(),k=Math.min(1,Math.max(0,(t-X.press+.75)/.6)),e=k*k*(3-2*k);hand.style.visibility=t>X.press-.75?"visible":"hidden";hand.style.transform="translate("+(1500+(r.left+r.width/2-1500)*e)+"px,"+(980+(r.top+r.height/2-980)*e)+"px)";btn.style.opacity=t>=X.press?.7:1}};
draw(0)</script>`;

if (import.meta.main) {
  const [out = "", chosen = "it"] = process.argv.slice(2);
  if (out === "") throw new Error("name the output folder");
  const lang = chosen as Lang;
  const t = timeline(lang);
  const x = TEXT[lang];
  const two = t.point(2);
  const opened = t.cue("open") + 0.35;
  const ask = t.cue("ask");
  const scenes = [
    {
      name: "terminal-a", from: two - 0.35, to: opened,
      html: html(x.title, [
        { at: two - 0.35, html: "cat docs/checkout-spec.md", cls: "cmd" },
        { at: two + 0.5, html: `<b>${x.h}</b>`, cls: "gap" },
        { at: t.cue("goal"), html: `${x.goal} <b>${x.goalB}</b>` },
        { at: t.cue("over") - 0.6, html: `${x.now} <span class="warn">${x.nowB}</span>` },
        { at: t.cue("where"), html: x.open },
        { at: ask, html: x.ask, type: 1.9, cls: "cmd gap" },
        { at: t.point(3) + 0.1, html: `<span class="spin">◐</span> ${x.work}`, cls: "gap" },
        { at: t.cue("spec"), html: `<span class="spin">◐</span> ${x.read[0]}` },
        { at: t.cue("code"), html: `<span class="spin">◐</span> ${x.read[1]}` },
        { at: t.cue("code") + 0.9, html: `<span class="spin">◐</span> ${x.write}` },
        { at: t.cue("ready"), html: `<span class="ok">✓</span> <b>${x.ready}</b>   <span class="btn">${x.link}</span>`, cls: "gap" },
      ], { fast: { from: t.point(3), to: t.cue("ready"), text: x.fast }, press: opened - 0.12 }),
    },
    {
      name: "terminal-b", from: t.point(9) - 0.2, to: t.cue("close") + 0.15,
      html: html(x.title, [
        { at: t.point(9) - 0.2, html: `<b>✓ ${x.got}</b>` },
        ...x.items.map((item, i) => ({ at: t.point(9) + 0.7 + i * 0.6, html: item, cls: "sub" })),
        { at: t.cue("update"), html: `<span class="spin">◐</span> ${x.upd}`, cls: "gap" },
        { at: t.cue("update") + 0.5, html: x.minus, cls: "minus" },
        ...x.plus.map((line, i) => ({ at: t.cue("update") + 0.8 + i * 0.35, html: line, cls: "plus" })),
        { at: t.cue("close") - 0.35, html: `<span class="spin">◐</span> ${x.done}`, cls: "gap" },
      ], {}),
    },
  ];
  const browser = await chromium.launch();
  try {
    // Each scene is drawn in parts at the same time, then joined.
    await Promise.all(scenes.map(async (scene) => {
      const total = Math.round((scene.to - scene.from) * FPS);
      const parts = Math.max(1, Math.ceil(total / 130));
      const names = await Promise.all(Array.from({ length: parts }, async (_, n) => {
        const file = join(out, `${scene.name}.${n}.mp4`);
        const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: SCALE });
        await page.setContent(scene.html);
        await page.evaluate(() => document.fonts.ready);
        const encoder = Bun.spawn(["ffmpeg", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-",
          "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-pix_fmt", "yuv420p", file], { stdin: "pipe", stderr: "inherit" });
        for (let f = Math.floor((total * n) / parts); f < Math.floor((total * (n + 1)) / parts); f += 1) {
          await page.evaluate((at) => (window as unknown as { draw(t: number): void }).draw(at), scene.from + f / FPS);
          encoder.stdin.write(await page.screenshot({ type: "jpeg", quality: 95 }));
        }
        encoder.stdin.end();
        if ((await encoder.exited) !== 0) throw new Error(`${file} was not encoded`);
        await page.close();
        return file;
      }));
      await Bun.write(join(out, `${scene.name}.txt`), names.map((n) => `file '${n}'`).join("\n"));
      const joined = Bun.spawn(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(out, `${scene.name}.txt`), "-c", "copy", join(out, `${scene.name}.mp4`)], { stderr: "inherit" });
      if ((await joined.exited) !== 0) throw new Error(`${scene.name} was not joined`);
    }));
  } finally {
    await browser.close();
  }
}
