// Records the real board for the session video, in one take, with every action at the time the voice
// gives it (timeline.ts). It runs the session process from the sources, as screenshots.ts does. Only
// the page's content is recorded: the board's address, which carries the token, never shows.
//
//   bun drafts/showcase/video/board.ts <out folder> [it|en]     # board.mp4, from the link to the close

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Frame, type Locator } from "playwright";
import { startSession } from "../../../packages/view/test/browser/session.ts";
import { pageHtml } from "./page.ts";
import { FPS, type Lang, SCALE as PIXELS } from "./slides.ts";
import { timeline } from "./timeline.ts";

const [out = "", chosen = "it"] = process.argv.slice(2);
if (out === "") throw new Error("name the output folder");
const lang = chosen as Lang;
const t = timeline(lang);
const VIEW = { width: 1536, height: 864 };
const SCALE = 1.25 * PIXELS;
/** What the headless window keeps for itself above the page. */
const WINDOW_BAR = 87;

const TEXT = {
  en: {
    title: "One-tap checkout", topics: ["Architecture", "Behaviour", "Launch"], links: ["Payment code", "Checkout spec"],
    q1: "Where does the fraud check run?", q2: "What if the check does not answer?", q3: "What do we call it at launch?",
    text2: "The risk engine has **180 ms** to answer. After that, the order still needs an outcome.",
    options2: [["Accept, then review by hand", "The shopper never waits; a few orders to look at each day."], ["Refuse the order", "No risk, but good shoppers are turned away."]],
    text3: "The name goes in the app and in the release notes.",
    options3: [["One-tap checkout", "Says what it does."], ["Express checkout", "Familiar, less specific."]],
    hello: "I read the spec and the code. The check costs 180 ms, and that is what takes us over the goal.",
    say: "What if we authorize up front, and only capture after the check?",
    activity: "Working out the new option",
    reply: "Yes: the shopper gets the confirmation in 640 ms, and the money moves only if the check passes. I am adding it to the page.",
    note: "Keep it behind a flag for the first two weeks.",
    reason: "Decisions received: the spec is up to date.",
  },
  it: {
    title: "Pagamento con un tocco", topics: ["Architettura", "Comportamento", "Lancio"], links: ["Codice del pagamento", "Specifica"],
    q1: "Dove mettiamo il controllo antifrode?", q2: "E se il controllo non risponde?", q3: "Che nome gli diamo al lancio?",
    text2: "Il motore antifrode ha **180 ms** per rispondere. Oltre quel tempo, l’ordine deve comunque avere un esito.",
    options2: [["Accetta e verifica a mano", "Il cliente non aspetta mai; qualche ordine da guardare ogni giorno."], ["Rifiuta l’ordine", "Nessun rischio, ma si respingono clienti buoni."]],
    text3: "Il nome va nell’app e nelle note di rilascio.",
    options3: [["Pagamento con un tocco", "Dice che cosa fa."], ["Pagamento express", "Familiare, meno preciso."]],
    hello: "Ho letto la specifica e il codice. Il controllo costa 180 ms, ed è quello che ci porta oltre l’obiettivo.",
    say: "E se autorizzassimo subito, completando l’addebito solo dopo il controllo?",
    activity: "Preparo la nuova opzione",
    reply: "Sì: il cliente ha la conferma in 640 ms e il denaro si muove solo se il controllo passa. La aggiungo alla pagina.",
    note: "Per le prime due settimane teniamolo dietro un interruttore.",
    reason: "Decisioni ricevute: la specifica è aggiornata.",
  },
}[lang];

const session = await startSession();
const FIXTURE = join(import.meta.dir, "..", "kestrel");
for (const folder of ["docs", "src"]) cpSync(join(FIXTURE, folder), join(session.project, folder), { recursive: true });
session.writePage("checkout.html", pageHtml(lang, false));
const plain = (text: string, options: string[][]) => ({
  text,
  options: options.map(([label, description], index) => ({ id: `o${index}`, label, description })),
});
const ask = await session.ask({
  askId: "one-tap", title: TEXT.title, agentName: lang === "it" ? "Agente" : "Agent",
  questions: [
    { id: "risk", title: TEXT.q1, topic: TEXT.topics[0], links: [{ name: TEXT.links[0], file: "src/checkout/authorize.ts" }] },
    { id: "silent", title: TEXT.q2, topic: TEXT.topics[1], plain: plain(TEXT.text2, TEXT.options2) },
    { id: "name", title: TEXT.q3, topic: TEXT.topics[2], plain: plain(TEXT.text3, TEXT.options3) },
  ],
  pages: [{ file: ".askstage/pages/checkout.html", questions: ["risk"] }],
});
await session.update(ask.askId, [{ action: "reply", text: TEXT.hello }]);

const frames = join(out, "frames");
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--disable-site-isolation-trials", "--disable-features=site-per-process,IsolateOrigins",
    // The recording comes at the screen's own scale: the scale is the browser's, not the page's.
    `--force-device-scale-factor=${SCALE}`, `--window-size=${VIEW.width},${VIEW.height + WINDOW_BAR}`],
});
const problems: string[] = [];
try {
  const context = await browser.newContext({ viewport: null, colorScheme: "dark" });
  const page = await context.newPage();
  const inner = await page.evaluate(() => [innerWidth, innerHeight].join("x"));
  if (inner !== `${VIEW.width}x${VIEW.height}`) problems.push(`the page is ${inner}`);
  const cdp = await context.newCDPSession(page);
  const shots: { at: number; file: string }[] = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    void cdp.send("Page.screencastFrameAck", { sessionId });
    const file = `${String(shots.length).padStart(5, "0")}.jpg`;
    writeFileSync(join(frames, file), Buffer.from(data, "base64"));
    shots.push({ at: metadata.timestamp ?? Date.now() / 1000, file });
  });

  const start = t.cue("open") + 0.35; // the click on the link, in the terminal
  const zero = Date.now() / 1000 + 0.6 - start;
  /** Waits for a time of the video, and says when the take runs behind it. */
  const until = async (time: number, name = ""): Promise<void> => {
    const left = zero + time - Date.now() / 1000;
    if (left > 0) await Bun.sleep(left * 1000);
    else if (left < -0.25) problems.push(`${name || time.toFixed(1)} is ${(-left).toFixed(2)} s late`);
  };
  // The pointer: drawn over the board in this recording only, in the top layer, above its dialogs.
  let pointer = { x: 1100, y: 940 };
  const point = async (x: number, y: number, ms = 480): Promise<void> => {
    await page.evaluate(({ x, y, ms, from }) => {
      let hand = document.getElementById("video-pointer");
      if (hand === null) {
        hand = document.createElement("div");
        hand.id = "video-pointer";
        hand.setAttribute("popover", "manual");
        hand.innerHTML = '<svg width="30" height="36" viewBox="0 0 20 24"><path d="M2 1.5v17l4.4-4 2.9 6.8 3.3-1.4-2.9-6.6h6z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
        Object.assign(hand.style, { position: "fixed", inset: "0 auto auto 0", margin: "0", padding: "0", border: "0", background: "none", overflow: "visible", pointerEvents: "none", transform: `translate(${from.x}px,${from.y}px)` });
        document.body.append(hand);
      }
      if (hand.matches(":popover-open")) hand.hidePopover();
      hand.showPopover();
      hand.animate([{ transform: getComputedStyle(hand).transform }, { transform: `translate(${x}px,${y}px)` }], { duration: ms, easing: "cubic-bezier(.45,.05,.3,1)" });
      hand.style.transform = `translate(${x}px,${y}px)`;
    }, { x, y, ms, from: pointer });
    pointer = { x, y };
    await Bun.sleep(ms);
    await page.mouse.move(x, y);
  };
  const over = async (target: Locator, ms?: number): Promise<void> => {
    const box = await target.boundingBox({ timeout: 3000 });
    if (box === null) throw new Error("nothing to point at");
    await point(box.x + Math.min(box.width / 2, 160), box.y + box.height / 2, ms);
  };
  const press = async (target: Locator, time: number, name: string): Promise<void> => {
    await until(time - 0.6, name);
    await over(target);
    await until(time, name);
    await page.mouse.down();
    await Bun.sleep(60);
    await page.mouse.up();
  };
  const part = (name: string): Locator => page.locator(`[data-shell="${name}"]`);
  const inPage = (selector: string): Locator => {
    const frame = page.frames().find((f) => f.url().includes("/p/")) as Frame;
    return frame.locator(selector);
  };
  const type = async (text: string, from: number, to: number): Promise<void> => {
    for (const [index, letter] of [...text].entries()) {
      await until(from + ((to - from) * index) / text.length);
      await page.keyboard.insertText(letter);
    }
  };

  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 1920 * PIXELS, maxHeight: 1080 * PIXELS, everyNthFrame: 1 });
  await until(start);
  await page.goto(ask.board);
  await part("question").first().waitFor();

  // The browser may keep back the last frame of a movement until something is drawn again: one
  // corner pixel, in the top layer, changes shade all the time.
  await page.evaluate(() => {
    const dot = document.createElement("div");
    dot.setAttribute("popover", "manual");
    Object.assign(dot.style, { position: "fixed", inset: "auto 0 0 auto", width: "1px", height: "1px", margin: "0", padding: "0", border: "0", pointerEvents: "none" });
    document.documentElement.append(dot);
    let turn = 0;
    setInterval(() => {
      if (!dot.matches(":popover-open")) dot.showPopover();
      turn += 1;
      dot.style.background = turn % 2 ? "#17171a" : "#19191c";
    }, 100);
  });

  // 4. Left, centre, right.
  await until(t.cue("list") - 0.35);
  await over(part("question").nth(1), 400);
  await until(t.cue("page") - 0.3);
  await point(700, 470, 480);
  await until(t.cue("chat") - 0.3);
  await point(1330, 330, 480);

  // 5. The options, a step, its code.
  await press(inPage('.seg [data-id="deferred"]'), t.cue("switch") + 0.3, "switch");
  await press(inPage('.seg [data-id="inline"]'), t.cue("back"), "back");
  await press(inPage('[data-step="check"]'), t.cue("source") - 0.2, "source");

  // 6. The chat, and the option it adds. The slide covers the closing of the code.
  await press(part("links-doc-close"), t.point(6) - 1.1, "close the code");
  await Bun.sleep(250);
  if (await part("links-close").isVisible()) await part("links-close").click();
  await page.keyboard.press("Escape");
  if (!(await part("composer-text").isVisible())) await part("chat-toggle").click().catch(() => problems.push("the chat stayed shut"));
  await press(part("composer-text"), t.cue("type") - 0.4, "chat");
  await type(TEXT.say, t.cue("type"), t.cue("typed"));
  await page.keyboard.press("Enter");
  const events = await session.collect(ask);
  const said = (events.asks?.[0]?.events ?? []).filter((event: { type: string }) => event.type === "chat").at(-1);
  await session.update(ask.askId, [{ action: "activity", text: TEXT.activity }]);
  await until(t.cue("reply") + 0.35, "reply");
  await session.update(ask.askId, [{ action: "reply", to: said?.cursor, text: TEXT.reply }]);
  await until(t.cue("add") + 0.7, "add");
  session.writePage("checkout.html", pageHtml(lang, true));
  await session.update(ask.askId, [
    { action: "page", file: ".askstage/pages/checkout.html", questions: ["risk"] },
    { action: "activity", text: "" },
  ]).then((result) => { if (JSON.stringify(result).includes("error")) problems.push(JSON.stringify(result).slice(0, 300)); });
  await until(t.cue("add") + 1.6);
  await over(inPage('.opt[data-id="hold"]'));

  // 7. Choose, answer, set aside.
  await press(inPage('.opt[data-id="hold"]'), t.cue("pick") + 0.5, "pick");
  await press(part("question").nth(1), t.cue("second") - 0.1, "second question");
  await press(page.getByText(TEXT.options2[0]?.[0] ?? "", { exact: true }).first(), t.cue("second") + 1.1, "second answer");
  await press(part("question").nth(2), t.cue("later") - 0.1, "third question");
  await press(part("postpone"), t.cue("later") + 1.1, "postpone");

  // 8. The review, the note, Send.
  await press(part("send-all"), t.cue("review"), "review");
  await until(t.cue("review") + 1.6);
  await over(page.locator('[data-shell="list-dialog"] .as-value, [data-shell="list-dialog"] [data-shell="row"]').first());
  await press(part("note-open"), t.cue("note") - 0.5, "note");
  await type(TEXT.note, t.cue("note") + 0.1, t.cue("send") - 0.4);
  await press(part("list-send"), t.cue("send") + 0.7, "send");
  await Bun.sleep(900);
  const sent = await session.collect(ask);
  writeFileSync(join(out, "events.json"), JSON.stringify(sent, null, 1));

  // 9. The agent closes.
  await until(t.cue("close") + 0.2, "close");
  await session.update(ask.askId, [{ action: "close", reason: TEXT.reason }]);
  await press(part("closing-now"), t.cue("close") + 0.95, "close now");
  await Bun.sleep(80);
  await page.evaluate(() => document.getElementById("video-pointer")?.remove());
  // The frames reach this process late, with their own times: the last ones are waited for.
  const enough = zero + t.point(10) + 0.4;
  await until(t.point(10) + 0.4);
  for (let tries = 0; tries < 60 && (shots.at(-1)?.at ?? 0) < enough; tries += 1) {
    const before = shots.length;
    await Bun.sleep(250);
    if (shots.length === before && tries > 20) break;
  }
  await cdp.send("Page.stopScreencast");

  // Frames come when something changes: each is held until the next.
  const from = zero + start;
  const list = shots.map(({ at, file }, index) => {
    const next = shots[index + 1]?.at ?? at + 0.5;
    return { file, length: Math.max(0, next - Math.max(at, from)) };
  }).filter(({ length }) => length > 0);
  writeFileSync(join(frames, "list.txt"), `${list.map(({ file, length }) => `file '${file}'\nduration ${length.toFixed(4)}`).join("\n")}\nfile '${list.at(-1)?.file}'\n`);
  const encoder = Bun.spawn(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt"),
    "-vf", `fps=${FPS},scale=${1920 * PIXELS}:${1080 * PIXELS}:flags=lanczos,format=yuv420p`, "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", join(out, "board.mp4")], { stderr: "inherit" });
  if ((await encoder.exited) !== 0) throw new Error("the board was not encoded");
  console.log(`${shots.length} frames, starts at ${start.toFixed(2)}`);
} catch (error) {
  await browser.contexts()[0]?.pages()[0]?.screenshot({ path: join(out, "failed.png") }).catch(() => {});
  throw error;
} finally {
  for (const problem of problems) console.log("PROBLEM", problem);
  await browser.close();
  await session.stop();
}
