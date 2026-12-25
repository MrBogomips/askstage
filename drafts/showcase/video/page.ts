// The agent's page of the session video: where the fraud check runs, on a time axis with the goal
// drawn on it, so that a change of option shows at once what moves. The first version has two
// options; the second, written after the chat, adds the third. The figures follow the Kestrel spec.

import type { Lang } from "./slides.ts";

const TEXT = {
  en: {
    eyebrow: "Store · one-tap checkout", title: "Where does the fraud check run?",
    lede: "Switch option to see what moves. Click a step to read its code.",
    goal: "goal 800 ms", confirm: "Confirmation", shopper: "The shopper waits", after: "After the confirmation",
    tap: "Tap", price: "Price", check: "Fraud check", pay: "Payment", charge: "Charge", authorize: "Authorize", capture: "Capture", refund: "Refund if fraud", reply: "Reply",
    inline: "Check first", deferred: "Check later", hold: "Authorize now, charge later",
    speed: "To confirmation", fraud: "Fraud stopped before the charge", all: "all", none: "none", added: "New", choose: "Your answer", source: "Open the code",
  },
  it: {
    eyebrow: "E-commerce · pagamento con un tocco", title: "Dove mettiamo il controllo antifrode?",
    lede: "Cambia opzione per vedere cosa si sposta. Clicca un passaggio per leggere il codice.",
    goal: "obiettivo 800 ms", confirm: "Conferma", shopper: "Il cliente aspetta", after: "Dopo la conferma",
    tap: "Tocco", price: "Prezzo", check: "Controllo antifrode", pay: "Pagamento", charge: "Addebito", authorize: "Autorizzazione", capture: "Addebito", refund: "Rimborso se è frode", reply: "Risposta",
    inline: "Controllo prima", deferred: "Controllo dopo", hold: "Autorizza subito, addebita dopo",
    speed: "Alla conferma", fraud: "Frodi fermate prima dell’addebito", all: "tutte", none: "nessuna", added: "Nuova", choose: "La tua risposta", source: "Apri il codice",
  },
} as const;

export const pageHtml = (lang: Lang, third: boolean): string => {
  const t = TEXT[lang];
  const steps = {
    tap: t.tap, price: t.price, check: t.check, pay: t.charge, reply: t.reply, last: "",
  };
  // [start, length] in milliseconds of each step, and what the last one is.
  const options = {
    inline: { label: t.inline, at: { tap: [0, 90], price: [90, 20], check: [110, 180], pay: [290, 340], reply: [630, 190] }, pay: t.charge, last: null, ms: 820, stopped: t.all },
    deferred: { label: t.deferred, at: { tap: [0, 90], price: [90, 20], pay: [110, 340], reply: [450, 190], check: [690, 180], last: [890, 200] }, pay: t.charge, last: t.refund, ms: 640, stopped: t.none },
    ...(third
      ? { hold: { label: t.hold, at: { tap: [0, 90], price: [90, 20], pay: [110, 340], reply: [450, 190], check: [690, 180], last: [890, 200] }, pay: t.authorize, last: t.capture, ms: 640, stopped: t.all } }
      : {}),
  };
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${t.title}</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:22px 24px;background:var(--ground,#09090B);color:var(--body,#D4D4D8);font:15px/1.45 var(--font-sans,system-ui),sans-serif}
.eyebrow{margin:0;color:var(--muted,#A1A1AA);font-size:12.5px;letter-spacing:.06em;text-transform:uppercase}
h1{margin:2px 0 4px;font:600 25px/1.2 var(--font-brand,var(--font-sans,system-ui)),sans-serif;color:var(--text,#FAFAFA)}
.lede{margin:0 0 14px}
.seg{display:inline-flex;gap:2px;padding:3px;border:1px solid var(--line,#27272A);border-radius:99px;background:var(--surface,#18181B)}
.seg button{min-height:38px;padding:0 15px;border:0;border-radius:99px;background:transparent;color:var(--muted,#A1A1AA);font:500 14.5px var(--font-sans,system-ui),sans-serif;cursor:pointer}
.seg button[aria-pressed=true]{background:var(--ink-1,#FAFAFA);color:var(--on-ink,#18181B)}
.new{margin-left:7px;padding:1px 7px;border-radius:99px;background:#F8E035;color:#2b1a22;font-size:12px;font-weight:600}
.chart{position:relative;height:292px;margin:14px 0 16px;border:1px solid var(--line,#27272A);border-radius:10px;background:var(--surface,#18181B);overflow:hidden}
.plot{position:absolute;inset:0 18px}
.zone{position:absolute;top:12px;font-size:12.5px;color:var(--muted,#A1A1AA);white-space:nowrap;transition:left .7s cubic-bezier(.2,.8,.2,1)}
.step{position:absolute;height:34px;padding:0 9px;border:1px solid var(--edge,#52525B);border-radius:7px;background:var(--ground,#09090B);color:var(--text,#FAFAFA);font:500 13.5px/32px var(--font-sans,system-ui),sans-serif;white-space:nowrap;text-align:left;cursor:pointer;transition:left .7s cubic-bezier(.2,.8,.2,1),width .7s cubic-bezier(.2,.8,.2,1),opacity .4s}
.step.short{padding:0;color:transparent}.step.short::after{content:attr(data-name);position:absolute;left:calc(100% + 7px);color:var(--body,#D4D4D8)}
.step[data-step=check]{min-width:max-content;border-color:#F59E0B;background:#3a2a08}.step[data-step=last]{border-style:dashed}
.step.on{outline:2px solid var(--text,#FAFAFA);outline-offset:2px}
.goal,.done{position:absolute;top:36px;bottom:30px;width:0}
.goal{border-left:2px dashed #F43F5E}.goal span{position:absolute;bottom:-23px;left:0;transform:translateX(-50%);color:#FB7185;font-size:12.5px;white-space:nowrap}
.done{border-left:3px solid #10B981;transition:left .7s cubic-bezier(.2,.8,.2,1)}.done.late{border-color:#F59E0B}
.done span{position:absolute;bottom:-3px;right:8px;color:var(--text,#FAFAFA);font-size:13.5px;font-weight:600;white-space:nowrap}
.k{margin:0 0 8px;color:var(--text,#FAFAFA);font-weight:600}
.options{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:12px}
.opt{padding:12px 14px;border:1px solid var(--line,#27272A);border-radius:10px;background:var(--surface,#18181B);color:var(--body,#D4D4D8);font:inherit;font-size:13px;text-align:left;cursor:pointer;transition:border-color .2s}
.opt[aria-pressed=true]{border-color:var(--text,#FAFAFA);box-shadow:0 0 0 1px var(--text,#FAFAFA)}
.opt b{display:block;margin-bottom:6px;color:var(--text,#FAFAFA);font-size:15px;line-height:1.25}
.opt span{display:flex;justify-content:space-between;gap:10px}.opt i{font-style:normal;font-weight:600;color:#34D399;white-space:nowrap}.opt i.bad{color:#FBBF24}
</style></head><body>
<p class="eyebrow">${t.eyebrow}</p><h1>${t.title}</h1><p class="lede">${t.lede}</p>
<div class="seg" role="group"></div>
<div class="chart"><div class="plot"><div class="zone" style="left:0">${t.shopper}</div><div class="zone" id="after">${t.after}</div><div class="goal"><span>${t.goal}</span></div><div class="done"><span></span></div></div></div>
<p class="k">${t.choose}</p><div class="options"></div>
<script>
const O=${JSON.stringify(options)},NAMES=${JSON.stringify(steps)},SPAN=1100,ROW={tap:0,price:1,check:2,pay:3,reply:4,last:5};
const say=(m)=>parent.postMessage({askstage:1,...m},"*");
let state=null,view=${JSON.stringify(third ? "hold" : "inline")},applied=[];
const plot=document.querySelector(".plot"),seg=document.querySelector(".seg"),opts=document.querySelector(".options");
const left=(ms)=>ms/SPAN*100+"%";
const boxes={};
for(const k of Object.keys(ROW)){const b=document.createElement("button");b.type="button";b.className="step";b.dataset.step=k;b.style.top=40+ROW[k]*37+"px";b.title=${JSON.stringify(t.source)};
  b.onclick=()=>{for(const o of Object.values(boxes))o.classList.toggle("on",o===b);say({type:"cite",link:${JSON.stringify(lang === "it" ? "Codice del pagamento" : "Payment code")},lines:k==="check"?"19-23":"25-31"})};plot.append(b);boxes[k]=b}
document.querySelector(".goal").style.left=left(800);
function draw(){const v=O[view];for(const [k,b] of Object.entries(boxes)){const at=v.at[k],name=k==="pay"?v.pay:k==="last"?v.last??"":NAMES[k];b.style.opacity=at?1:0;b.style.pointerEvents=at?"":"none";if(at){b.style.left=left(at[0]);b.style.width=left(at[1])}b.textContent=name;b.dataset.name=name;b.classList.toggle("short",Boolean(at)&&(at[1]<60))}
  const d=document.querySelector(".done");d.style.left=left(v.ms);d.classList.toggle("late",v.ms>800);d.firstChild.textContent=${JSON.stringify(t.confirm)}+" "+v.ms+" ms";
  const a=document.getElementById("after");a.style.left=left(v.ms+12);a.style.opacity=v.last?1:0;
  for(const b of seg.children)b.setAttribute("aria-pressed",String(b.dataset.id===view))}
const q=()=>state?.questions.find((x)=>x.id==="risk");
const locked=()=>!q()||state.closed||q().status==="answered"||q().status==="declined";
for(const [id,v] of Object.entries(O)){const b=document.createElement("button");b.type="button";b.dataset.id=id;b.textContent=v.label;if(id==="hold"){const n=document.createElement("span");n.className="new";n.textContent=${JSON.stringify(t.added)};b.append(n)}b.onclick=()=>{view=id;draw()};seg.append(b);
  const o=document.createElement("button");o.type="button";o.className="opt";o.dataset.id=id;o.innerHTML='<b></b><span>${t.speed} <i class="'+(v.ms>800?"bad":"")+'">'+v.ms+' ms</i></span><span>${t.fraud} <i class="'+(v.stopped===${JSON.stringify(t.none)}?"bad":"")+'">'+v.stopped+'</i></span>';o.firstChild.textContent=v.label;
  o.onclick=()=>{if(locked())return;view=id;draw();say({type:"answer",question:"risk",value:id,summary:v.label+": "+v.ms+" ms"})};opts.append(o)}
addEventListener("message",(e)=>{if(e.source!==parent||e.data?.askstage!==1)return;
  if(e.data.type==="state"){state=e.data;const r=document.documentElement.style,k=state.theme?.tokens??{};for(const n of applied)if(!(n in k))r.removeProperty("--"+n);for(const [n,x] of Object.entries(k))r.setProperty("--"+n,x);applied=Object.keys(k)}
  else if(e.data.type==="closed")state={...(state??{questions:[]}),closed:{by:e.data.by}};else return;
  const held=q()?.answer?.value;for(const o of opts.children){o.setAttribute("aria-pressed",String(o.dataset.id===held));o.disabled=locked()}});
draw();say({type:"ready"});
</script></body></html>`;
};
