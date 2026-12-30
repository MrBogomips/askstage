// The words of the home, in both languages. A string whose name ends in "Html" holds markup.
import type { Step, Variant } from "./scenes";

export type Lang = "en" | "it";

interface Titled {
  readonly title: string;
  readonly text: string;
}

/** The three questions of the page, in the order of the session. */
export const QUESTIONS = ["rollout", "risk", "retry"] as const;
export type QuestionId = (typeof QUESTIONS)[number];
export type Policy = "fixed" | "backoff" | "none";

export interface HomeText {
  /** What every page of a question carries, as the board does around the agent's pages. */
  readonly page: {
    readonly by: string;
    readonly confirm: string;
    readonly postpone: string;
    readonly decline: string;
    readonly states: Readonly<Record<"open" | "ready" | "postponed" | "declined" | "sent" | "rewriting", string>>;
    readonly pill: string;
  };
  readonly opening: {
    readonly headline: readonly string[];
    readonly lead: string;
    readonly install: string;
    readonly try: string;
    readonly meta: string;
    readonly question: string;
    readonly scene: string;
    readonly percent: string;
    readonly hours: string;
    readonly days: string;
    readonly dayOne: string;
    readonly exposed: string;
    readonly day: string;
    readonly summary: string;
  };
  readonly terminal: Titled & { readonly aside: string; readonly label: string; readonly lines: string; readonly reply: string };
  readonly evidence: Titled & {
    readonly question: string;
    readonly scene: string;
    readonly press: string;
    readonly steps: Readonly<Record<Step, string>>;
    readonly spec: string;
    readonly voided: string;
    readonly variants: Readonly<Record<Variant, { readonly name: string; readonly time: string; readonly fraud: string; readonly fraudNote: string; readonly summary: string }>>;
    readonly choose: string;
    readonly timeLabel: string;
    readonly cited: string;
    readonly specRows: readonly (readonly string[])[];
    readonly specText: string;
  };
  readonly talk: Titled & {
    readonly you: string;
    readonly agent: string;
    readonly loop: string;
    readonly chat: string;
    readonly press: string;
    readonly first: string;
    readonly asks: readonly { readonly id: "none" | "wait" | "why"; readonly ask: string; readonly reply: string }[];
    readonly question: string;
    readonly policies: Readonly<Record<Policy, { readonly name: string; readonly detail: string; readonly wait: string; readonly summary: string }>>;
    readonly kept: string;
  };
  readonly send: Titled & {
    readonly review: string;
    readonly value: string;
    readonly send: readonly [none: string, one: string, many: string];
    readonly again: string;
    readonly empty: string;
    readonly answer: string;
    readonly scene: string;
    readonly receives: string;
    readonly receivesNote: string;
    readonly sent: readonly [one: string, many: string];
  };
  readonly boards: Titled & {
    readonly choose: string;
    readonly items: readonly { readonly id: "roadmap" | "source" | "spec" | "plain"; readonly tab: string; readonly prompt?: string; readonly caption: string; readonly alt: string }[];
    readonly more: string;
    readonly note?: string;
  };
  readonly local: Titled & {
    readonly scene: string;
    readonly stops: readonly string[];
    readonly network: string;
    readonly facts: readonly { readonly title: string; readonly html: string }[];
  };
  readonly start: Titled & {
    readonly steps: readonly { readonly title: string; readonly commands: readonly { readonly agent?: string; readonly lines: readonly string[] }[]; readonly note?: string }[];
    readonly needs: string;
    readonly install: string;
    readonly first: string;
  };
}

/** The install commands of each agent, the same in both languages. */
const INSTALL = [
  { agent: "Claude Code", lines: ["/plugin marketplace add MrBogomips/claude-plugins", "/plugin install askstage@mrbogomips"] },
  { agent: "Codex", lines: ["codex plugin marketplace add MrBogomips/claude-plugins", "codex plugin add askstage@mrbogomips"] },
  { agent: "Antigravity CLI", lines: ["agy plugin install https://github.com/MrBogomips/askstage/tree/release"] },
] as const;

const en: HomeText = {
  page: {
    by: "page by the agent",
    confirm: "Confirm",
    postpone: "Postpone",
    decline: "Decline",
    states: { open: "Open", ready: "Ready to send", postponed: "Postponed", declined: "Declined", sent: "Sent", rewriting: "Change asked · rewriting" },
    pill: "Review and send",
  },
  opening: {
    headline: ["Better questions,", "better answers,", "better work."],
    lead: "AskStage turns a question from your coding agent into a page you can see, try and talk over, with the spec and the code beside it. You decide on what you have seen, not on a wall of text.",
    install: "Install AskStage",
    try: "Try the question",
    meta: "Plugin for Claude Code, Codex and Antigravity · version 1.10.0 · MIT licence",
    question: "How does the new checkout roll out?",
    scene: "The line writes a question mark, enters the page and becomes a staircase: each step is a wave of users who get the new checkout, and the landing between two steps is the pause.",
    percent: "Users per wave",
    hours: "Hours between waves",
    days: "days until everyone is on it",
    dayOne: "day until everyone is on it",
    exposed: "users a day meet a defect in the first wave",
    day: "day",
    summary: "{percent}% of users per wave, {hours} h between waves",
  },
  terminal: {
    title: "The same question, in the terminal",
    text: "Every figure is there and none of them moves. To see what 25% every 6 hours would do, you work it out, reply, and wait for the next wall of text.",
    aside: "A simple choice is quicker in the terminal, and AskStage leaves it there. This is for the others.",
    label: "Terminal",
    lines: `● Before I write the rollout I need two settings.

1. Share of users per wave, from 10 to 50%?
2. Hours between waves, from 2 to 24?

They depend on each other. With 180,000 users a day, 10% every 12 h is 10 waves and 108 h, and a defect in the first wave reaches 18,000 users a day. 25% every 12 h is 4 waves and 36 h, but the defect reaches 45,000. 50% every 24 h is 2 waves and 24 h, with 90,000 exposed.

Reply like this: 1: 10, 2: 12
`,
    reply: "1: {percent}, 2: {hours}",
  },
  evidence: {
    title: "The code behind the question is one click away",
    text: "The page cites the files the decision rests on. Click a step and the exact lines open beside it, read from your project; a spec opens there too, formatted.",
    question: "Where does the risk check run?",
    scene: "The payment flow as a line with four stops: price, risk check, authorise, confirm. In the deferred variant the risk check leaves the line and runs on a branch of its own, after the payment is authorised.",
    press: "Open the source of a step",
    steps: { price: "Price", risk: "Risk check", authorise: "Authorise", confirm: "Confirm" },
    spec: "The spec",
    voided: "voided if risky",
    variants: {
      inline: { name: "Before the payment", time: "820 ms", fraud: "All fraud", fraudNote: "stopped before the money moves", summary: "Inline check: 820 ms at p95, 100 % of fraud caught before payment" },
      deferred: { name: "After the payment", time: "640 ms", fraud: "No fraud", fraudNote: "stopped before: a risky payment is voided later", summary: "Deferred check: 640 ms at p95, 0 % of fraud caught before payment" },
    },
    choose: "Choose when the check runs",
    timeLabel: "to the confirmation, at p95",
    cited: "cited by the page",
    specRows: [["Option", "p95", "Fraud caught before"], ["Inline: score, then authorise", "820 ms", "all"], ["Deferred: authorise, then score", "640 ms", "none: voided after"]],
    specText: "The risk engine scores each order from 0 (safe) to 1 (fraud). Above 0.8 the order is refused. The goal is a confirmation in under 800 ms.",
  },
  talk: {
    title: "Not the right question yet? Say so",
    text: "The chat sits beside the page. Ask why, ask for the option that is missing, ask for another view. The agent rewrites the page, and the answer you had given comes back on the new one.",
    you: "You",
    agent: "Agent",
    loop: "A message goes from you to the agent and comes back as an answer or a new page.",
    chat: "Chat with the agent",
    press: "Say something",
    first: "Two policies fit the provider’s limits. I would take the backoff.",
    asks: [
      { id: "none", ask: "Add the option of not retrying.", reply: "Added. Your choice is back on the new page." },
      { id: "wait", ask: "Show how long the shopper waits.", reply: "Each row now ends with the longest wait." },
      { id: "why", ask: "Why the backoff?", reply: "A brief glitch clears at the first retry, after 10 s. A longer one gets more room each time." },
    ],
    question: "How is a failed payment retried?",
    policies: {
      fixed: { name: "Fixed delay", detail: "three retries, 30 s apart", wait: "90 s", summary: "Fixed delay: three retries, 30 s apart" },
      backoff: { name: "Exponential backoff", detail: "three retries, after 10, 20 and 40 s", wait: "70 s", summary: "Exponential backoff: three retries, after 10, 20 and 40 s" },
      none: { name: "No retry", detail: "the shopper tries again", wait: "0 s", summary: "No retry" },
    },
    kept: "produced by an earlier version of the page",
  },
  send: {
    title: "No answer reaches the agent until you send it",
    text: "A confirmed answer is a draft. The review shows every one, with the exact value the agent will get. A question can also wait, or be declined. Meanwhile the agent keeps working, and it never answers for you.",
    review: "Review and send",
    value: "Value the agent will receive",
    send: ["Nothing to send", "Send 1 answer", "Send {n} answers"],
    again: "Start again",
    empty: "No answer yet",
    answer: "Answer",
    scene: "The session as one line: a question mark, a stop for each answer sent, and the end.",
    receives: "What the agent receives",
    receivesNote: "Plain JSON, one event for each answer sent and each question postponed or declined. Left out here: who answered, when, the sequence mark and the page’s revision.",
    sent: ["1 answer sent.", "{n} answers sent."],
  },
  boards: {
    title: "One sentence builds a board",
    text: "Type <code>/askstage</code> and say what you have to decide. The agent writes the pages, and your browser opens them on one board, with the list of questions and the chat. These are real boards, with the data of a made-up team.",
    choose: "Choose a board",
    items: [
      { id: "roadmap", tab: "A release plan", prompt: "/askstage plan the 3.0 release with me: put the epics on a timeline against the team's capacity, show the dependencies, and let me choose what ships", caption: "Take an epic in or out, and the capacity follows.", alt: "The AskStage board: a roadmap page with epics on a timeline and a capacity meter at 37 of 42 weeks, the list of questions on the left, the chat with the agent on the right" },
      { id: "source", tab: "A payment flow", prompt: "/askstage walk me through the checkout payment flow as a clickable sequence diagram, cite the code of each step, and ask me where the fraud check runs", caption: "Click a step, and its lines of code open beside the diagram.", alt: "The AskStage board: a sequence diagram of a payment, with lines 19 to 23 of authorize.ts open beside it" },
      { id: "spec", tab: "The spec beside", caption: "A linked document opens next to the question it belongs to.", alt: "The AskStage board: a question with three options, and the Markdown spec it links formatted beside it" },
      { id: "plain", tab: "A plain question", caption: "When options are enough, there is no page to write: AskStage draws the form.", alt: "The AskStage board: a plain question with three options, the recommended one marked, and a box for a free answer" },
    ],
    more: "More prompts, and how to write one",
  },
  local: {
    title: "AskStage stays on your machine",
    text: "AskStage is a plugin and a page on your own computer. There is no service behind it and no account to open.",
    scene: "The line goes from the agent to the board to your browser and turns back before the edge. The way to the network is dotted: AskStage does not take it.",
    stops: ["agent", "board", "browser"],
    network: "network",
    facts: [
      { title: "127.0.0.1", html: 'The board listens there and nowhere else, unless you <a href="/askstage/lan/">open it to your network</a>.' },
      { title: "No outbound connection", html: "AskStage itself calls no model, sends no telemetry and needs no key." },
      { title: "Pages in a sandbox", html: `A page runs in a frame that does not hold the board’s token. It is still code your agent wrote: it can load libraries from three public hosts, and send out what it shows and what you type in it. See <a href="/askstage/security/#page-limits">what a page can still do</a>.` },
      { title: "A few cents an ask", html: 'A page costs the agent some more turns than a line in the terminal: <a href="https://github.com/MrBogomips/askstage/blob/main/docs/benchmark.md">the measurements</a> say how many, and when it is not worth it.' },
    ],
  },
  start: {
    title: "Give your next decision a page",
    text: "Install it in the agent you use, then say what you have to decide.",
    steps: [
      { title: "Install the plugin in your agent", commands: INSTALL, note: "Then restart the agent." },
      { title: "Say what you have to decide", commands: [{ lines: ["/askstage help me choose what ships in the next release"] }], note: "In Codex, type <code>$askstage</code> instead of <code>/askstage</code>. Your browser opens the board." },
    ],
    needs: "Needs Node.js 24.22.1 or later and, for Claude Code, version 2.1.311 or later, on macOS, Linux or Windows through WSL. Codex and Antigravity are tested on macOS.",
    install: "Installation in full",
    first: "Follow a first session",
  },
};

const it: HomeText = {
  page: {
    by: "pagina dell’agente",
    confirm: "Conferma",
    postpone: "Rimanda",
    decline: "Declina",
    states: { open: "Aperta", ready: "Pronta da inviare", postponed: "Rimandata", declined: "Declinata", sent: "Inviata", rewriting: "Modifica richiesta · in riscrittura" },
    pill: "Rivedi e invia",
  },
  opening: {
    headline: ["Domande migliori,", "risposte migliori,", "lavoro migliore."],
    lead: "AskStage trasforma la domanda di un agente di programmazione in una pagina da vedere, provare e discutere, con la specifica e il codice accanto. Si decide su quello che si ha davanti, non su un muro di testo.",
    install: "Installa AskStage",
    try: "Prova la domanda",
    meta: "Plugin per Claude Code, Codex e Antigravity · versione 1.10.0 · licenza MIT",
    question: "Come rilasciare il nuovo checkout?",
    scene: "La linea traccia un punto interrogativo, entra nella pagina e diventa una scala: ogni gradino è un’ondata di utenti che riceve il nuovo checkout; il tratto piano tra un gradino e l’altro è la pausa.",
    percent: "Utenti per ondata",
    hours: "Ore tra le ondate",
    days: "giorni per raggiungere tutti",
    dayOne: "giorno per raggiungere tutti",
    exposed: "utenti al giorno esposti a un bug nella prima ondata",
    day: "giorno",
    summary: "{percent}% degli utenti per ondata, {hours} h tra le ondate",
  },
  terminal: {
    title: "La stessa domanda, nel terminale",
    text: "I numeri ci sono tutti, ma restano fermi. Per vedere cosa comporta il 25% ogni 6 ore bisogna fare il conto, rispondere e aspettare il prossimo muro di testo.",
    aside: "Una scelta semplice è più rapida nel terminale, e AskStage la lascia lì. La pagina serve per le altre.",
    label: "Terminale",
    lines: `● Prima di configurare il rilascio servono due valori.

1. Quota di utenti per ondata, dal 10 al 50%?
2. Ore tra le ondate, da 2 a 24?

Dipendono l'uno dall'altro. Con 180.000 utenti al giorno, il 10% ogni 12 h sono 10 ondate in 108 h, e un bug nella prima ondata colpisce 18.000 utenti al giorno. Il 25% ogni 12 h sono 4 ondate in 36 h, ma il bug ne colpisce 45.000. Il 50% ogni 24 h sono 2 ondate in 24 h, con 90.000 esposti.

Rispondi così: 1: 10, 2: 12
`,
    reply: "1: {percent}, 2: {hours}",
  },
  evidence: {
    title: "Il codice dietro la domanda è a un clic",
    text: "La pagina cita i file su cui si basa la decisione. Un clic su un passo apre accanto le righe esatte, lette dal progetto; allo stesso modo si apre una specifica formattata.",
    question: "Dove eseguire il controllo del rischio?",
    scene: "Il flusso del pagamento come una linea con quattro tappe: prezzo, controllo del rischio, autorizzazione, conferma. Nella variante differita il controllo esce dalla linea e corre su un ramo a parte, dopo l’autorizzazione del pagamento.",
    press: "Apri il sorgente di un passo",
    steps: { price: "Prezzo", risk: "Rischio", authorise: "Autorizza", confirm: "Conferma" },
    spec: "La specifica",
    voided: "annullato se a rischio",
    variants: {
      inline: { name: "Prima del pagamento", time: "820 ms", fraud: "Tutte le frodi", fraudNote: "bloccate prima che parta il pagamento", summary: "Controllo prima: 820 ms al p95, 100% delle frodi bloccate prima del pagamento" },
      deferred: { name: "Dopo il pagamento", time: "640 ms", fraud: "Nessuna frode", fraudNote: "bloccata prima: un pagamento a rischio si annulla dopo", summary: "Controllo dopo: 640 ms al p95, 0% delle frodi bloccate prima del pagamento" },
    },
    choose: "Scegli quando eseguire il controllo",
    timeLabel: "fino alla conferma, al p95",
    cited: "citato dalla pagina",
    specRows: [["Opzione", "p95", "Frodi bloccate prima"], ["Prima: punteggio, poi autorizzazione", "820 ms", "tutte"], ["Dopo: autorizzazione, poi punteggio", "640 ms", "nessuna: annullate dopo"]],
    specText: "Il motore di rischio assegna a ogni ordine un punteggio da 0 (sicuro) a 1 (frode). Sopra 0,8 l’ordine viene rifiutato. L’obiettivo è confermare in meno di 800 ms.",
  },
  talk: {
    title: "La domanda non è quella giusta? Basta dirlo",
    text: "La chat è accanto alla pagina. Si può chiedere il perché, l’opzione che manca, un’altra vista. L’agente riscrive la pagina e la risposta già data resta su quella nuova.",
    you: "Utente",
    agent: "Agente",
    loop: "Un messaggio va dall’utente all’agente e torna come risposta o come nuova pagina.",
    chat: "Chat con l’agente",
    press: "Scrivi all’agente",
    first: "Due politiche rispettano i limiti del provider. Quella consigliata è il backoff.",
    asks: [
      { id: "none", ask: "Aggiungi l’opzione di non riprovare.", reply: "Aggiunta. La scelta già fatta resta sulla pagina nuova." },
      { id: "wait", ask: "Mostra quanto aspetta il cliente.", reply: "Ogni riga ora mostra in fondo l’attesa massima." },
      { id: "why", ask: "Perché il backoff?", reply: "Un guasto breve si risolve al primo tentativo, dopo 10 s. Uno più lungo ha ogni volta più respiro." },
    ],
    question: "Come riprovare un pagamento fallito?",
    policies: {
      fixed: { name: "Attesa fissa", detail: "tre tentativi, ogni 30 s", wait: "90 s", summary: "Attesa fissa: tre tentativi, ogni 30 s" },
      backoff: { name: "Backoff esponenziale", detail: "tre tentativi, dopo 10, 20 e 40 s", wait: "70 s", summary: "Backoff esponenziale: tre tentativi, dopo 10, 20 e 40 s" },
      none: { name: "Nessun tentativo", detail: "riprova il cliente", wait: "0 s", summary: "Nessun tentativo" },
    },
    kept: "data su una versione precedente della pagina",
  },
  send: {
    title: "Nessuna risposta arriva all’agente prima dell’invio",
    text: "Una risposta confermata resta una bozza. La revisione le mostra tutte, con il valore esatto che l’agente riceverà. Una domanda si può anche rimandare o declinare. Nel frattempo l’agente continua a lavorare e non risponde mai al posto dell’utente.",
    review: "Rivedi e invia",
    value: "Valore che l’agente riceverà",
    send: ["Nulla da inviare", "Invia 1 risposta", "Invia {n} risposte"],
    again: "Ricomincia",
    empty: "Nessuna risposta",
    answer: "Rispondi",
    scene: "La sessione come un’unica linea: un punto interrogativo, una tappa per ogni risposta inviata, la fine.",
    receives: "Cosa riceve l’agente",
    receivesNote: "JSON semplice: un evento per ogni risposta inviata e per ogni domanda rimandata o declinata. Qui sono omessi alcuni campi: chi ha risposto, quando, il numero di sequenza e la revisione della pagina.",
    sent: ["1 risposta inviata.", "{n} risposte inviate."],
  },
  boards: {
    title: "Una frase per creare una bacheca",
    text: "Si digita <code>/askstage</code> e si indica cosa c’è da decidere. L’agente scrive le pagine, che si aprono nel browser su un’unica bacheca, con l’elenco delle domande e la chat. Queste sono bacheche reali, con i dati di un team immaginario.",
    choose: "Scegli una bacheca",
    items: [
      { id: "roadmap", tab: "Un piano di rilascio", prompt: "/askstage pianifica con me il rilascio 3.0: metti gli epic su una linea del tempo in base alla capacità del team, mostra le dipendenze e fammi scegliere cosa esce", caption: "Si aggiunge o si toglie un epic e la capacità si aggiorna.", alt: "La bacheca di AskStage: una pagina con gli epic su una linea del tempo e un indicatore di capacità a 37 settimane su 42, l’elenco delle domande a sinistra e la chat con l’agente a destra" },
      { id: "source", tab: "Un flusso di pagamento", prompt: "/askstage mostrami il flusso di pagamento del checkout come diagramma di sequenza cliccabile, cita il codice di ogni passo e chiedimi dove va il controllo antifrode", caption: "Un clic su un passo apre le sue righe di codice accanto al diagramma.", alt: "La bacheca di AskStage: il diagramma di sequenza di un pagamento, con le righe da 19 a 23 di authorize.ts aperte accanto" },
      { id: "spec", tab: "La specifica accanto", caption: "Un documento collegato si apre accanto alla domanda a cui si riferisce.", alt: "La bacheca di AskStage: una domanda con tre opzioni e accanto la specifica Markdown collegata, già formattata" },
      { id: "plain", tab: "Una domanda semplice", caption: "Quando basta una scelta tra opzioni non c’è una pagina da scrivere: il modulo lo disegna AskStage.", alt: "La bacheca di AskStage: una domanda semplice con tre opzioni, di cui una contrassegnata come consigliata, e un campo per la risposta libera" },
    ],
    more: "Altri prompt e come scriverne uno",
    note: "L’interfaccia della bacheca è in inglese; le pagine sono nella lingua in cui l’agente le scrive.",
  },
  local: {
    title: "AskStage resta in locale",
    text: "AskStage è un plugin e una pagina che girano sul proprio computer. Non c’è un servizio dietro né un account da creare.",
    scene: "La linea va dall’agente alla bacheca e al browser, poi torna indietro prima del bordo. Il tratto verso la rete è punteggiato: AskStage non lo percorre.",
    stops: ["agente", "bacheca", "browser"],
    network: "rete",
    facts: [
      { title: "127.0.0.1", html: 'La bacheca è in ascolto solo lì, a meno di <a href="/askstage/it/lan/">aprirla alla propria rete</a>.' },
      { title: "Nessuna connessione in uscita", html: "Da parte sua, AskStage non chiama modelli, non invia telemetria e non richiede chiavi." },
      { title: "Pagine in una sandbox", html: `Una pagina gira in un riquadro che non ha accesso al token della bacheca. Resta comunque codice scritto dall’agente: può caricare librerie da tre host pubblici e inviare all’esterno quello che mostra e quello che vi si scrive. Qui è spiegato <a href="/askstage/it/security/#page-limits">cosa può ancora fare una pagina</a>.` },
      { title: "Pochi centesimi a domanda", html: 'Una pagina costa all’agente qualche turno in più rispetto a una riga nel terminale: <a href="https://github.com/MrBogomips/askstage/blob/main/docs/benchmark.md">i benchmark</a> (in inglese) mostrano quanti e quando non ne vale la pena.' },
    ],
  },
  start: {
    title: "Una pagina per la prossima decisione",
    text: "Si installa nell’agente che usi, poi basta una frase.",
    steps: [
      { title: "Installa il plugin nel tuo agente", commands: INSTALL, note: "Poi riavvia l’agente." },
      { title: "Scrivi cosa c’è da decidere", commands: [{ lines: ["/askstage aiutami a scegliere cosa esce nel prossimo rilascio"] }], note: "In Codex scrivi <code>$askstage</code> al posto di <code>/askstage</code>. La bacheca si apre nel browser." },
    ],
    needs: "Richiede Node.js 24.22.1 o successivo e, per Claude Code, la versione 2.1.311 o successiva, su macOS, Linux o Windows con WSL. Codex e Antigravity sono provati su macOS.",
    install: "Installazione completa",
    first: "Guida alla prima sessione",
  },
};

export const HOME: Readonly<Record<Lang, HomeText>> = { en, it };

export const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));

/** An address of the site, in the language of the page. */
export const urlOf = (lang: Lang, path: string): string => `/askstage/${lang === "it" ? "it/" : ""}${path}`;
