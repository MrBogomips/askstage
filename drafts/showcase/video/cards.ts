// The author's part of the format, and the ending. The opening carries the portrait in a ring; the
// finale says the last lines with the voice, then the product's name takes the whole picture; the
// author's card closes, with the line that goes behind the portrait as on the blog's about page.
// Portrait and wordmark come from the MrBogomips site and its design system.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Lang } from "./slides.ts";

const read = (name: string) => readFileSync(join(import.meta.dir, "brand", name));
const mark = JSON.parse(read("wordmark.json").toString()) as { box: number[]; line: string; weight: number; letters: string; dot: { cx: number; cy: number; r: number } };
export const PORTRAIT = `data:image/webp;base64,${read("portrait.webp").toString("base64")}`;
export const wordmark = (height: number): string =>
  `<svg class="wm" style="height:${height}px;width:${(height * (mark.box[2] ?? 1)) / (mark.box[3] ?? 1)}px" viewBox="${mark.box.join(" ")}"><path d="${mark.line}" fill="none" stroke="#FEF4F7" stroke-width="${mark.weight}" stroke-linejoin="round" stroke-linecap="butt"/><path d="${mark.letters}" fill="#FEF4F7"/><circle r="${mark.dot.r}" cx="${mark.dot.cx}" cy="${mark.dot.cy}" fill="#F8E035"/></svg>`;

export const AUTHOR = {
  site: "mrbogomips.github.io",
  tag: { en: "Software and AI notes<br>by Giovanni Costagliola", it: "Software e AI,<br>appunti di Giovanni Costagliola" },
} as const;

/** The movements every card shares. */
export const MOVES = `
// The board's one curve, cubic-bezier(.2,.8,.2,1), solved for x.
const ease=(x)=>{if(x<=0)return 0;if(x>=1)return 1;let lo=0,hi=1;for(let i=0;i<24;i++){const t=(lo+hi)/2,u=1-t;if(3*u*u*t*.2+3*u*t*t*.2+t*t*t<x)lo=t;else hi=t}const t=(lo+hi)/2,u=1-t;return 3*u*u*t*.8+3*u*t*t+t*t*t};
const gentle=(x)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
const part=(t,from,length)=>(t-from)/length;`;

const BASE = (fonts: string): string => `${fonts}
*{box-sizing:border-box}html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#7E3052;color:#FEF4F7;font-family:FS}
.at{position:absolute}.wm{display:block}
.word{display:inline-block;overflow:hidden;vertical-align:top;padding:0 .04em .14em 0;margin-bottom:-.14em}.word>span{display:inline-block;transform:translateY(115%)}`;

/** The portrait in its ring, drawn by the opening's script: `ring(share)`, `face(share)`. */
export const presenter = (): string => `<div class="at" id="face" style="position:absolute;left:1410px;top:120px;width:400px;height:400px;border-radius:50%;overflow:hidden;background:#6A2443;opacity:0"><img src="${PORTRAIT}" style="position:absolute;width:560px;left:-52px;top:-6px"></div>
<svg style="left:1390px;top:100px;width:440px;height:440px" viewBox="0 0 440 440"><circle id="ring" cx="220" cy="220" r="200" fill="none" stroke="#FEF4F7" stroke-width="18.7" stroke-linecap="round" pathLength="1" stroke-dasharray="0 2" transform="rotate(180 220 220)"/></svg>
<div id="sign" style="position:absolute;left:1454px;top:566px;opacity:0">${wordmark(50)}</div>`;

type Finale = { lines: { text: string; at: number }[]; name: number; way: { d: string; length: number; points: (readonly [number, number])[]; asked: number; stops: number[] } };

export const finaleHtml = (lang: Lang, fonts: string, product: string, f: Finale): string => `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>${BASE(fonts)}
#say{left:120px;top:150px;font:400 172px/1.12 FD;letter-spacing:-.02em}#say div{white-space:nowrap}
#road{left:0;top:560px;width:1920px;height:480px;overflow:visible}#road path{fill:none;stroke:#FEF4F7;stroke-width:7;stroke-linecap:round;stroke-linejoin:round}
.stop{fill:#7E3052;stroke:#FEF4F7;stroke-width:7}
#flash,#wall{inset:0}#flash{background:#F8E035}#wall{background:#7E3052}
#name{inset:0;display:grid;place-items:center;font:500 400px/1 FD;letter-spacing:-.035em}#name b{font-weight:500;display:inline-flex;white-space:nowrap}
#name .word{padding:.06em .02em .24em 0;margin:0 0 -.24em}
#under{left:0;top:0;width:1920px;height:1080px;overflow:visible}
</style><div id="first" class="at" style="inset:0"><div id="say" class="at">${f.lines.map(({ text }) => `<div>${text.split(" ").map((w) => `<span class="word"><span>${w}</span></span>`).join(" ")}</div>`).join("")}</div>
<svg id="road" class="at" viewBox="0 0 720 180"><path d="${f.way.d}"/><g></g><circle r="15" fill="#F8E035"/></svg></div>
<div id="flash" class="at"></div><div id="wall" class="at"><div id="name" class="at"><b>${[...product].map((c) => `<span class="word"><span>${c}</span></span>`).join("")}</b></div>
<svg id="under" class="at" viewBox="0 0 1920 1080"><path d="M-40 800H1640" fill="none" stroke="#FEF4F7" stroke-width="18.7" stroke-linecap="round" pathLength="1"/><circle id="echo" fill="none" stroke="#F8E035"/><circle id="end" r="40" fill="#F8E035"/></svg></div>
<script>${MOVES}
const F=${JSON.stringify({ lines: f.lines, name: f.name, way: f.way })};
const $=(s)=>document.querySelector(s),lines=[...document.querySelectorAll("#say div")].map((d)=>[...d.querySelectorAll(".word>span")]);
const letters=[...document.querySelectorAll("#name .word>span")],road=$("#road path"),dot=$("#road>circle"),stops=$("#road g");
const at=(d)=>F.way.points[Math.round(Math.max(0,Math.min(1,d/F.way.length))*1200)];
window.draw=(t)=>{
  lines.forEach((words,i)=>words.forEach((w,j)=>{w.style.transform="translateY("+115*(1-ease(part(t,F.lines[i].at-.06+j*.13,.55)))+"%)"}));
  // The agent asks: the line writes the question. You decide: the dot goes on, stop by stop.
  const [ask,decide]=F.lines.map((l)=>l.at);
  const d=t<decide-.05?F.way.asked*gentle(part(t,ask-.3,1.15)):F.way.asked+(F.way.length-F.way.asked)*gentle(part(t,decide-.05,1));
  const fall=t<decide-.05?ease(part(t,ask+.85,.3)):1-ease(part(t,decide-.05,.2));
  const [x,y]=at(d);road.setAttribute("stroke-dasharray",d+" "+(F.way.length+50));dot.setAttribute("cx",x);dot.setAttribute("cy",y+48*fall);
  stops.innerHTML=F.way.stops.filter((s)=>s<d-2).map((s)=>{const p=at(s);return '<circle class="stop" r="10" cx="'+p[0]+'" cy="'+p[1]+'"/>'}).join("");
  // The name: the dot bursts from where it stopped, and the wall comes back with the name on it.
  const burst=part(t,F.name-.26,.3),back=part(t,F.name-.12,.42),cx=x*1920/720,cy=560+y*1920/720;
  $("#first").style.transform="scale("+(1+.12*Math.max(0,Math.min(1,burst))**2)+")";
  $("#flash").style.clipPath="circle("+(burst<=0?0:40+2300*ease(burst))+"px at "+cx+"px "+cy+"px)";
  $("#wall").style.clipPath="circle("+(back<=0?0:2400*ease(back))+"px at "+cx+"px "+cy+"px)";
  const s=t-F.name;
  letters.forEach((l,i)=>{const k=ease(part(s,-.17+Math.abs(i-3.5)*.035,.42));l.style.transform="translateY("+115*(1-k)+"%) rotate("+7*(1-k)*(i<4?-1:1)+"deg)"});
  $("#name b").style.transform="translateY(-60px) scale("+(1.22-.22*ease(part(s,-.06,.8))+.012*Math.max(0,s))+")";
  const run=ease(part(s,.25,.9));$("#under path").setAttribute("stroke-dasharray",run+" 2");
  const end=$("#end"),px=-40+1680*run,land=part(s,.95,.7);end.setAttribute("cx",px);end.setAttribute("cy",800);
  const echo=$("#echo");echo.setAttribute("cx",1640);echo.setAttribute("cy",800);echo.setAttribute("r",40+150*ease(land));echo.setAttribute("stroke-width",Math.max(0,14*(1-land)));echo.style.opacity=land>0&&land<1?1-land:0;
};draw(0);</script></html>`;

export const authorHtml = (lang: Lang, fonts: string): string => `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>${BASE(fonts)}
#tag{left:120px;top:365px;font:400 46px/1.36 FS}#url{left:120px;top:830px;padding:20px 48px;border-radius:99px;background:#FEF4F7;color:#7E3052;font:500 50px FS;transform-origin:left center}
#road{left:0;top:0;width:1920px;height:1080px}#road path{fill:none;stroke:#FEF4F7;stroke-width:18.7;stroke-linecap:round}
</style><svg id="road" class="at" viewBox="0 0 1920 1080"><path id="in"/><path id="out"/><circle r="40" fill="#F8E035"/></svg>
<img id="me" class="at" src="${PORTRAIT}" style="width:1010px;right:-10px;bottom:0">
<div id="sign" class="at" style="left:120px;top:150px">${wordmark(140)}</div><div id="tag" class="at">${AUTHOR.tag[lang]}</div><div id="url" class="at">${AUTHOR.site}</div>
<script>${MOVES}
const $=(s)=>document.querySelector(s),dot=$("#road circle");
const show=(e,k,y)=>{e.style.opacity=Math.max(0,Math.min(1,k*1.5));e.style.transform="translateY("+y*(1-ease(k))+"px)"};
window.draw=(t)=>{
  // The way in, behind the portrait, and out on the other side.
  const x=1830*gentle(part(t,0,1.5));
  $("#in").setAttribute("d","M-30 660H"+Math.min(x,1130));$("#out").setAttribute("d",x>1700?"M1700 660H"+x+(t>1.5?"H"+(1830+110*ease(part(t,1.5,.5))):""):"");
  dot.setAttribute("cx",x);dot.setAttribute("cy",660);dot.style.opacity=x>1150&&x<1690?0:1;
  const me=$("#me"),k=ease(part(t,.1,1));me.style.clipPath="inset("+100*(1-k)+"% 0 0 0)"; // it stays still: its thin lines flicker when they move
  show($("#sign"),part(t,.25,.7),50);show($("#tag"),part(t,.55,.7),40);show($("#url"),part(t,.95,.7),40);
};draw(0);</script></html>`;
