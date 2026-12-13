# Writing a page

A page is one HTML document, UTF-8, with its script and style inline, saved under `.askstage/pages/` (segments of `A-Z a-z 0-9 . _ -`, ending in `.html`). The shell serves it once to a sandboxed frame with an opaque origin. The page sees only its own questions, the theme and whether the ask is closed; it holds no token and cannot reach the shell's API.

Start from an example in the plugin's `examples/` folder. Each has three parts in its script: what it asks (the data you change), the bridge (the same in every page) and the drawing; `brief.html` adds `cite` to the drawing, the helper a page that cites a link needs.

## The bridge

Copy it as it is; set your question IDs and write `render()`.

```js
const say = (message) => parent.postMessage({ askstage: 1, ...message }, "*");
let state = null; // the last `state`: what the shell holds, and the only source of truth
const questionOf = (id) => state?.questions.find((question) => question.id === id);
const isLocked = (id) => {
  const question = questionOf(id);
  return !question || state.closed !== null || question.status === "answered" || question.status === "declined";
};
const answer = (id, value, summary) => {
  if (!isLocked(id)) say({ type: "answer", question: id, value, summary });
};
let applied = [];
const applyTheme = (theme) => {
  const root = document.documentElement.style;
  const tokens = theme?.tokens ?? {};
  for (const name of applied) if (!Object.hasOwn(tokens, name)) root.removeProperty(`--${name}`);
  for (const [name, value] of Object.entries(tokens)) root.setProperty(`--${name}`, value);
  applied = Object.keys(tokens);
};
addEventListener("message", (event) => {
  if (event.source !== parent || event.data?.askstage !== 1) return;
  if (event.data.type === "state") {
    state = event.data;
    applyTheme(state.theme);
    render();
  } else if (event.data.type === "closed") {
    state = { ...(state ?? { questions: [] }), closed: { by: event.data.by, reason: event.data.reason } };
    render();
  }
});
// … build the page, define render() …
let sizeTimer = 0; // the content's size, for the user's "Width" and "Whole page": at most one in 250 ms
const postSize = () => {
  if (sizeTimer) return;
  sizeTimer = setTimeout(() => {
    sizeTimer = 0;
    const root = document.documentElement;
    say({ type: "size", width: root.scrollWidth, height: root.scrollHeight });
  }, 250);
};
if (typeof ResizeObserver !== "undefined") new ResizeObserver(postSize).observe(document.documentElement);
render();
say({ type: "ready" });
postSize();
```

`say` is the whole helper: the shell serves no library, so a page carries its own copy. Call `answer` only from the click handler of a confirm control (below). `size` is the page's content size in CSS pixels, posted after `ready` and on every change; the shell uses it only when the user presses "Width" or "Whole page" in the zoom control of the page's head, to scale the frame. A page that does not post it leaves those two buttons off. Post no other numbers than the two, each from 1 to 100,000; a message with another field is dropped.

## What the shell sends

`state`, after `ready` and again whenever something changes (a draft, a sending, the selection, the theme, the closing). Each one is complete: rebuild from the last and keep no history.

```js
{ askstage: 1, type: "state",
  questions: [{ id: "guarantee", title: "Delivery guarantee", topic: "Delivery", status: "open",
                answer: { value: "at-least-once", summary: "At least once", sent: false } }],
  active: "guarantee",                      // the question selected in the list, or null
  theme: { mode: "dark", tokens: { "ground": "#09090B", "ink-1": "#FAFAFA", "radius-control": "6px", "space-2": "8px" /* …all of them */ } },
  closed: null }                            // or { by: "user" | "agent", reason? }
```

- `status` is `open`, `answered` (sent: final), `postponed` or `declined` (final).
- `answer` is present when the shell holds one; `sent: false` is a draft the user has not sent.
- `closed` (a message `{ type: "closed", by, reason? }`) means the ask is over: turn read-only.
- Ignore a field or a message type you do not know.

## How to draw and answer

- **Draw from `state` only.** `render()` sets every control from the held answer, or to its default when none is held: a page reloaded, or rewritten, gets its answers back this way, and an answer the shell dropped disappears.
- **The control the user is in stays theirs.** While a slider is dragged or a text field typed in (`document.activeElement`), leave its value alone and draw it again on `change`. Text typed before its question has an answer (a comment before the decision) stays in its field: clear it only when `state` drops an answer it held.
- **Answer only from a confirm control.** An input on the page (a slider, a key typed, a move, a default) changes what the page draws and answers nothing: the user's click on a "Confirm" button calls `answer`. A button that is itself the choice (one per option) counts. The shell takes an `answer` only while the user has just clicked or typed in the page, and at most one to each question for each such act: an answer on a timer, on load or in reply to `state` is refused (`no-user-act`), and so is a second to the same question from one act, as on every key typed (`repeated-answer`: the user is told to wait a few seconds and confirm again, and the console names it). `value: null` withdraws the draft and needs a click too. Label the control with what it confirms ("Confirm 5 attempts") and make the summary say the same.
- **Keep what is not confirmed yet in the page.** A position moved or text typed stays the page's own, drawn over what `state` holds until `state` holds it, and the page says "Not confirmed yet: press Confirm (just after a Confirm, wait a few seconds first)"; so an answer the shell refused, or a second Confirm pressed within about five seconds of the user's last click or key on the board, which is refused, loses nothing and the user presses it again. Say "Confirmed" only when `state` holds the answer, never because the page posted one.
- **Trust only `collect`.** What reaches you is what the user confirmed and sent: never act on what a page shows or did. A page can show one thing and hand over another, and the shell cannot tell a click on the Confirm from another click in the page.
- **One value per question, small and typed**: option IDs, numbers, an order of IDs, short texts; an object when a question has parts (`{ "hours": 3, "note": "…" }`). At most 12,000 characters of JSON and 32 levels. To refer to something the agent already has, pass its ID, not its content.
- **Make the summary from the page's own words** and counts ("Approved, 2 comments"), one line of at most 200 characters. Never put typed text in it: a line break or an invisible character makes the shell refuse the answer.
- **Cap every text field** with `maxlength`, so the value stays within its limit at the longest input.
- **A slider or an order that starts on a default** is confirmed by its Confirm button as it stands; nothing answers for the user.
- **Several questions on one page**: one Confirm for the whole page, whose click hands over every one of its answers, each with its own ID (one act gives one answer to each question, so one click may answer all of them and never one of them twice); the shell refuses an answer for a question the ask did not list for this page.
- **Read-only**: when `isLocked` is true, disable the question's controls and show it as final.
- **`active`**: highlight or scroll to the selected question, if the page has several.

## Look

- Set the shell's tokens as CSS custom properties (`applyTheme` above) and write the CSS with them, with dark defaults until the first `state`: `ground`, `surface`, `line`, `edge`, `text`, `body`, `muted`, `warn`, `ink-1`, `on-ink`, `font-sans`, `font-mono`, `font-brand`, `radius-control`, `radius-panel`, `space-1` to `space-6`. Give each use a fallback (`var(--space-2, 8px)`): it is what shows before the first `state`, and a value the shell cannot vouch for is left out. A token the latest `state` no longer holds goes back to that fallback, because `applyTheme` removes it. A space may be `0px` and a radius `24px`, so keep a floor on the padding of a text field, a control and any bordered box that holds text (`padding: max(var(--space-2, 8px), 6px)`), or its text touches the border or the corner clips it. Floor the gaps between rows and buttons the same way (`gap: max(var(--space-2, 8px), 4px)`). A page may ignore them.
- A font token is family names only. The shell's own fonts are not available in the page's frame, so a page that names `font-brand` or `font-mono` gets the fallback families of the list, and a token may hold one family the frame does not have: end every font stack with a generic family outside the `var()` (`var(--font-sans, system-ui), sans-serif`). The type sizes, the line height, the tracking, the easing, the durations, the target size, the shadow and `animation` are not sent: write those in the page.
- Targets at least 44 px high, every control usable from the keyboard, text on `ground` or `surface` in `text`, `body` or `muted`.
- Draw charts as inline SVG: a bar or line chart is a few dozen lines, needs no library and follows the tokens.

## What a page cannot do

The page's policy and sandbox block these: plan without them.

- `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`; images or media except `data:` and `blob:`.
- Cookies, `localStorage`, `sessionStorage`, IndexedDB: nothing survives a reload except what `state` brings back.
- Forms, `alert`, `confirm`, `prompt`, new windows or tabs, downloads, nested frames, workers, camera, microphone, location, full screen.
- Controls named "Send", "Postpone", "Decline", "Close" or a chat: the user is told to trust only the shell's.
- Open a link yourself, see one, or learn where it goes: a page may only ask the shell to show a link of its own question (below).

## Citing a link

The limits first, so you do not work around them: a page cites only a link declared on a question it answers, by its exact `name`; the shell shows it only right after the user's click or key in the page; nothing comes back to the page; a web address or a document is only listed in the Links dialog. Never copy a source's text into the page to show it: cite it, and the user reads it beside the question.

Declare the link on the question the page answers (`links: [{ "name": "Retry loop", "file": "src/retry.ts" }]`), then cite it from a button with `cite("Retry loop", { lines: "12-25" })`, `{ anchor: "req-12" }` for a heading of a Markdown file, or nothing for the whole file. `cite` is one line: `const cite = (link, place = {}) => say({ type: "cite", link, ...place });`. The name is the link's declared `name`, exactly, and the page never writes a path or an address.

- A citation is a **button**, never an `<a href>`: the page's policy blocks navigation. Make it a click handler's call and nothing else: the shell shows the link only when the user has just clicked in the page, and drops a cite posted on load, on `state` or on a timer.
- A Markdown or source file opens beside the question, marked "Asked by the page". A web address or a document is only listed in the Links dialog, for the user to open there. A heading on a source file or lines on a web address are dropped.
- Each click may cite another link or another place: the reference beside the question follows at once, and the focus stays in the page. Citing what it already shows does nothing. Post one `cite` for each click, never several.
- Nothing comes back: no `state` change, no error. A name that no link of the page's questions has, or that two have, does nothing. Declare each link once, on the question that cites it, under a name no other question of the page uses.
- Name what the user is about to read on the button ("Retry loop, lines 12 to 25").

**A diagram whose elements cite** (`brief.html`, "Where a send can fail"). When the boxes or messages of a diagram stand for code or documents, make each one a source link: declare one link for each file on the question, give each element `role="button"`, `tabindex="0"` and an `aria-label` that says what it shows, and cite the narrowest place (lines, or a heading of a Markdown file) on its click and on Enter or Space. An element with two places, the caller and the handler, shows them in turn:

```js
const CITES = { worker: [{ link: "Retry loop", lines: "12-25" }, { link: "Provider client", lines: "30-48" }] };
const turn = {};
const show = (name) => {
  const index = turn[name] ?? 0;
  const { link, ...place } = CITES[name][index];
  cite(link, place);
  turn[name] = (index + 1) % CITES[name].length;
};
```

Use it for a sequence, a flow, an architecture or a state machine whose parts have sources the user may want to check; say under the diagram that its elements open their source.

## Libraries

Prefer none. If a page needs one (a chart with many series, a diagram layout):

- load it from `cdnjs.cloudflare.com`, `cdn.jsdelivr.net` or `unpkg.com`, never another host;
- name an exact version in the address (`chart.js@4.5.1`, never `@latest` or no version);
- add `integrity="sha384-…"` with the file's digest and `crossorigin="anonymous"`;
- keep the page working without it: AskStage may drop the hosts for security, and the page must still say `ready`, show its questions and hand over answers.

A library sees everything the page sees and what the user types into it, and can send it out: load only what you would run in the user's project.

## Before you declare the page

- It says `ready` once, and nothing else until the user acts: an answer goes only from a click on a confirm control, never from a move, a key, a default, a timer or `state`.
- Every question the ask lists for it can be answered; it answers no other.
- A reload with a held answer shows that answer; a `state` without it shows the default.
- After `closed`, or for a question answered or declined, nothing can be changed.
- The longest input still gives a value under 12,000 characters and a one-line summary.
