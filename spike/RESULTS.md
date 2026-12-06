# Spike results

Written by `bun run.ts`. Browser: Chromium 159.0.8154.6 (headless), driven by Playwright. Do not edit by hand.

- **holds**: the claim was asserted and held.
- **leak**: the claim list expected data to get out, and it did; the contract and the threat model say so.
- **recorded**: a behaviour that was measured rather than required; the notes say what was seen.
- **FAILED**: an assertion did not hold.

## A. Delivery (question 1)

### A1 · holds · A srcdoc frame inherits the shell's policy: inline script does not run

- Hash-only parent policy: the child said nothing; console: "Executing inline script violates the following Content Security Policy directive 'script-src 'sha256-WEapEZVnH…"
- Control (parent allows inline script): the child said "ran".

### A2 · holds · A blob: frame made by the shell inherits the shell's policy too

- Hash-only parent policy: the child said nothing. Control: the child said "ran".

### A3 · holds · A sandboxed frame with src=/p/<ticket> runs inline script in an opaque origin

- The page's inline script ran and said ready. self.origin = "null"; document.cookie, localStorage and parent.document each threw SecurityError.
- indexedDB.open: threw SecurityError. Camera, microphone, geolocation and fullscreen are not delegated to the frame.

### A4 · holds · The ticket authorises the request: minted with the token, opens one revision once

- Minting: wrong token → 401; right token with a foreign Origin → 403; right token with no Origin → 403.
- A ticket opens its page once (200, with the page policy, no-store, nosniff, no-referrer); the second GET and an unknown ticket both get the same 404.
- A ticket unused for 60 s is refused; a ticket minted for a revision that an update replaced is refused.

### A5 · holds · A ticket URL opened as a top-level document is still sandboxed

- Opened directly in a tab: self.origin = "null", localStorage threw SecurityError: the shell origin's storage is out of reach.

### A6 · holds · The page cannot learn the token

- document.referrer = ""; location.href and document.baseURI are the used ticket URL; parent.location.href threw SecurityError; ancestorOrigins[0] = http://127.0.0.1:58622 (no token).

### A7 · holds · The page cannot call the shell's API

- fetch("/api/…/board") from the page: rejected TypeError, violation "connect-src http://127.0.0.1:58622/api/delivery-1/board". The same call without the token from outside the browser: 401.

### A8 · holds · Another site cannot put the board or a page in a frame

- A document on another site framed the board's link (token included) and a fresh ticket address. The server answered both, and the browser showed neither: the board's policy says `frame-ancestors 'none'`, the page's says `frame-ancestors 'self'`. The control is the board itself, which frames the same page in every other claim. The board cannot be overlaid by another site to steal a click.


## B. Sending data out (question 2)

### B1 · holds · fetch, XMLHttpRequest, WebSocket, EventSource and sendBeacon reach no host

- fetch: page → rejected TypeError, refused by connect-src; nothing at the sink. Control → sent; the sink saw it.
- XMLHttpRequest: page → status 0, refused by connect-src; nothing at the sink. Control → status 200; the sink saw it.
- WebSocket: page → error, refused by connect-src; nothing at the sink. Control → error; the sink saw it.
- EventSource: page → error, refused by connect-src; nothing at the sink. Control → error; the sink saw it.
- sendBeacon: page → true, refused by connect-src; nothing at the sink. Control → true; the sink saw it.

### B2 · holds · Images, media, fonts, style sheets and scripts from another host are not requested

- img: page → error, refused by img-src; nothing at the sink. Control → error; the sink saw it.
- video: page → error, refused by media-src; nothing at the sink. Control → error; the sink saw it.
- link rel=stylesheet: page → error, refused by style-src-elem; nothing at the sink. Control → load; the sink saw it.
- script src: page → error, refused by script-src-elem; nothing at the sink. Control → load; the sink saw it.
- CSS url() and @font-face: page → applied, refused by font-src; nothing at the sink. Control → applied; the sink saw it.
- CSS @import: page → applied, refused by style-src-elem; nothing at the sink. Control → applied; the sink saw it.

### B3 · holds · Nested frames that load an address, object, embed and workers are refused

- iframe src: page → load, refused by frame-src; nothing at the sink. Control → load; the sink saw it.
- iframe srcdoc with an image: page → load; nothing at the sink. Control → load; the sink saw it.
- object: page → error, refused by object-src; nothing at the sink. Control → load; the sink saw it.
- embed: page → no event, refused by object-src; nothing at the sink. Control → load; the sink saw it.
- A srcdoc or javascript: frame the page makes for itself does run: frame-src does not cover it. It inherits the page's policy and sandbox, so it can do nothing the page cannot (the image inside it was refused above).
- Worker from a blob: page → error; control → ran. navigator.serviceWorker in the page: present but unusable in an opaque origin.

### B4 · holds · Forms, popups, downloads, top navigation and modal dialogs are refused by the sandbox

- form.submit() in the page → submitted
- form target=_blank in the page → submitted
- window.open in the page → null
- a target=_blank in the page → clicked
- a download in the page → clicked
- top.location = in the page → threw SecurityError
- alert() in the page → undefined
- In the page: no popup, no download, no dialog, the top window did not move, nothing at the sink.
- Controls (no sandbox): the form, the popup, the link and the top navigation each reached the sink; the download started; the dialog opened.

### B5 · holds · The frame cannot navigate itself away: the shell's frame-src stops it

- href: shell reported "frame-src http://evil.test"; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- replace: shell reported "frame-src http://evil.test"; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- assign: shell reported "frame-src http://evil.test"; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- open-self: shell reported "frame-src http://evil.test"; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- meta: shell reported "frame-src http://evil.test"; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- click: shell reported "frame-src http://evil.test"; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- data: shell reported "frame-src "; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- blob: shell reported "frame-src "; the frame shows the browser's error page; nothing at the sink. Control (sandboxed frame, parent without frame-src): the sink saw it.
- To the shell's own origin outside /p/ (the API route): stopped by frame-src before any request reached the server.
- To another address under /p/: frame-src allows it, the server answers with its plain refusal, and the browser will not show that in a frame (frame-ancestors 'none'). A page can only ask for a ticket it does not have.

### B6 · leak · A CDN address carries whatever path and query the page writes

- script, query: the sink, standing in for cdn.jsdelivr.net, saw GET /npm/any-package@1.0.0/index.js?d=ANSWER-the-user-typed-1
- script, path: the sink, standing in for unpkg.com, saw GET /any-package@1.0.0/ANSWER-the-user-typed-2/index.js
- style sheet, query: the sink, standing in for cdnjs.cloudflare.com, saw GET /ajax/libs/x/1.0.0/x.css?d=ANSWER-the-user-typed-3
- import(), query: the sink, standing in for unpkg.com, saw GET /any-package@1.0.0/index.mjs?d=ANSWER-the-user-typed-4
- CSS font, query: the sink saw GET https://cdn.jsdelivr.net/npm/any-font@1.0.0/font.woff2?d=ANSWER-the-user-typed-5&font
- What leaves is a GET to one of the three hosts: the page cannot read a reply from a host it does not load code from, and cannot choose any other host.

### B7 · recorded · Side channels: resource hints and ping

- link rel=preconnect: not shown closed (neither the page nor the control reached the sink)
- link rel=dns-prefetch: not shown closed (neither the page nor the control reached the sink)
- link rel=prefetch: closed (the control reached the sink, the page did not)
- link rel=preload: closed (the control reached the sink, the page did not)
- link rel=modulepreload: closed (the control reached the sink, the page did not)
- dns-prefetch asks only the resolver, which the spike's resolver rules replace: the spike cannot see it either way. Treat it as open.
- a ping: closed (the control reached the sink, the page did not)

### B9 · leak · WebRTC reaches a host the page names, whatever the policy says

- STUN server at loopback: control → gathering gathering, 4 packet(s); sandboxed page with connect-src 'none' and webrtc 'block' → gathering gathering, 4 packet(s); the same page without the directive → gathering gathering, 4 packet(s).
- STUN server at this machine's LAN address: control → gathering gathering, 4 packet(s); sandboxed page with connect-src 'none' and webrtc 'block' → gathering gathering, 4 packet(s); the same page without the directive → gathering gathering, 4 packet(s).
- Data, not only packets: the sink answers a TURN request as any TURN server does (401, realm, nonce), and the page's next packet carries the user name it chose, "ANSWER-in-the-user-name", in clear text (4 packet(s)).
- Could the shell's server remove RTCPeerConnection before the page's script runs? Only if the page cannot get an untouched window. An empty iframe made by the page → direct: threw SecurityError; srcdoc: a child frame ran script: typeof RTCPeerConnection = function; javascript: a child frame ran script: typeof RTCPeerConnection = function.
- Chromium's console on every page load: "Unrecognized Content-Security-Policy directive 'webrtc'."
- Measured in Chromium only. Not measured here: the host name of a STUN or TURN server also reaches the resolver (the spike's resolver rules hide DNS), and Firefox and WebKit, which have open bugs for the same directive.

### B8 · holds · A request to a CDN carries no Referer

- The real page's script from cdn.jsdelivr.net loaded and ran; the request had no Referer and Origin "absent". Control (default referrer policy): Referer "http://control.test/".


## C. Plain HTTP on a LAN (question 3)

### C1 · holds · On http://127.0.0.1 the shell is a secure context

- Shell on loopback: isSecureContext true; crypto.subtle, crypto.randomUUID, navigator.clipboard, getDisplayMedia, service workers and Web Locks are all present.
- The sandboxed page on loopback: isSecureContext true; crypto.subtle object; crypto.randomUUID function; navigator.clipboard object.

### C2 · holds · Over plain HTTP on a LAN address the secure-context features are missing; the board still works

- Shell on http://askstage.lan: isSecureContext false. Missing: crypto.subtle, crypto.randomUUID, navigator.clipboard, getDisplayMedia (screen capture), service workers, Web Locks (undefined). Notification permission: denied.
- Still there: crypto.getRandomValues, localStorage, fetch with the token header, WebSocket.
- The sandboxed page there: opaque origin as before, isSecureContext false, crypto.subtle undefined, crypto.randomUUID undefined.
- The ticketed frame loaded, the page's `ready` and `answer` crossed the bridge, and the shell's WebSocket delivered the change: the contract does not depend on a secure context.
- The shell's policy follows the address it was asked on: frame-src http://askstage.lan:58622/p/.
- Sec-Fetch-Site reached the server on 100 of 131 loopback requests and on 0 of 10 LAN requests: no defence may rest on the Sec-Fetch headers.

### C3 · holds · The Host check refuses a name that is not configured; state changes need a matching Origin

- Host 127.0.0.1, localhost and the configured LAN name → 200; evil.test and 127.0.0.1.evil.test → 403; the LAN name with LAN access off → 403.
- In the browser, a name that resolves to 127.0.0.1 but is not configured (DNS rebinding) gets 403 with a valid token in the address.
- WebSocket upgrade: foreign Origin → 403, no Origin → 403, the shell's own Origin → 101. A POST with the token and Origin "null" (what a sandboxed page sends) → 403.
- The upgrade request carries no credential. A connection that sends nothing is told nothing when the board changes; one whose first message holds a wrong token is closed (1008); one that sends the token is told of the change.


## D. Authority of a page (question 4)

### D1 · holds · An answer for a question the page does not cover is dropped by the shell

- Every `state` the page received lists only its own question; when the shell's selection is a question of another page, `active` is null. Its keys: active, askstage, closed, questions, theme, type.
- The hostile page (it covers `rollout`) posted answers for `guarantee`, for the plain question `retention` and for an unknown ID: the shell refused all three as not-covered; the server holds no draft.

### D2 · holds · A malformed, oversized or non-JSON answer is dropped; markup in a summary is shown as text

- The size limit counts every character of the JSON text, brackets included: a page that posts 30,000 empty arrays is refused by the shell, and 10,000 of them sent straight to the session process are refused by it too (too-large). A request body of 1 MiB is refused before it is read (413).
- A page whose answer is refused is not told why, but it gets `state` again, which says what the shell holds: 30 refused answers in a burst brought 1 `state` message(s), not 30.
- A value of exactly 12000 characters of JSON text is accepted; one character more is refused (too-large).
- A request whose body is JSON and not an object (null, an array, a number, a string) is refused (400), and so is an `update` action named after something every object has (`constructor`, `__proto__`).
- The same rule holds for what the agent supplies: an ask whose question title carries a right-to-left override, a next-line character, a terminal control or a direction mark is refused.
- Refused, with the shell's reason: a string, not a message (not-a-message); another contract version (wrong-version); an unknown type (unknown-type); a close request (unknown-type); a summary with a line break (summary); a summary with a next-line character (U+0085) (summary); a summary with a terminal control (U+009B) (summary); a summary with a right-to-left override (U+202E) (summary); a summary with a direction isolate (U+2066) (summary); a summary with a zero-width space (U+200B) (summary); a summary with a soft hyphen (U+00AD) (summary); a summary with a word joiner (U+2060) (summary); a summary with a byte-order mark (U+FEFF) (summary); a summary with tag characters (U+E0041) (summary); a summary with a private-use character (U+E000) (summary); a summary of no-break spaces only (summary); a summary that is too long (summary); no summary (summary); a question that is not an ID (question); a value holding map (not-json); a value holding date (not-json); a value holding cyclic (too-deep); a value holding deep (too-deep); a value holding big (too-large); a value holding nan (not-json); a value holding sparse (not-json); a value holding nested (too-large); a value holding over (too-large).
- A valid answer with a field the shell does not know is accepted (the field is ignored); the same question with `value: null` withdraws the draft.
- One-line text may not hold a character that does not show or that changes how the rest reads: a zero-width space, a soft hyphen, a word joiner, a byte-order mark, tag characters, a private-use character, or nothing but spaces are refused. Three characters that honest text needs are let through: the zero-width non-joiner and joiner (Persian, emoji sequences) and the emoji variation selector.
- A value may hold any text, so the value view spells out what would not show: a string of "ok" followed by three tag characters and a zero-width space is shown as "{ \"note\": \"ok\\u{e0049}\\u{e0047}\\u{e004e}\\u{200b}\" }", and the row says that the value holds characters that do not show.
- The shell's own marks (who produced the answer, whether it changed) come before the page's text in a row, never after it: a summary cannot end in words that pass for a mark.
- A valid answer whose summary is <img src=x onerror="document.title=1"><b>bold</b> is shown as that text, with no element made from it; the value the agent would receive is shown beside it, marked "produced by the page".

### D3 · holds · A message from any window other than the page's frame is ignored

- The shell's own window posting to itself, a frame the page nested inside itself posting to the top window, and another site that opened the board and holds its window, each posted a well-formed answer for a covered question: refused as foreign-source. Only `event.source === frame.contentWindow` is heard.

### D4 · holds · Nothing a page sends reaches the agent until the user sends it

- After every message above, one of them a valid draft, `collect` returns no event: a draft is not an answer.
- The server refuses `send` without the token (401). An ask that carries AskBoard's `delivery: "immediate"` is refused: "input.delivery: unknown field".
- After the user's click on "Send these answers": one event, {"type":"answer","questionId":"rollout","source":"page"}. The source tells the agent the value was produced by a page.
- An `answer` for a question already sent is refused (locked): a sent answer is final.

### D5 · holds · A page file outside the allowed folder is refused; the file is read once, when declared

- `ask` refused, with the reason in brackets: a parent path [invalid-path]; an absolute path [invalid-path]; a path that climbs out and back [invalid-path]; a file in the project but outside the folder [invalid-path]; not an .html file [invalid-path]; a symbolic link to a file outside [not-a-file]; a file with one name, through a linked folder [not-a-file]; a hard link to a file outside the folder [not-a-file]; a folder [not-a-file]; a file over the size limit [too-large]; bytes that are not UTF-8 [not-text]; a missing file [not-found].
- A second process swapping the file for a hard link to an outside file as fast as it can, for 1.5 s: of 41890 reads, 6029 returned the inside file, 35861 were refused, none returned outside content.
- A second process swapping nothing for a hard link to an outside file and back, with no other step as fast as it can, for 1.5 s: of 91336 reads, 0 returned the inside file, 91336 were refused, none returned outside content.
- A second process swapping a folder on the path for a link to an outside folder as fast as it can, for 1.5 s: of 38758 reads, 4604 returned the inside file, 34154 were refused, none returned outside content.
- A second process swapping the file for a hard link, removing it, then the folder for a link to the outside folder as fast as it can, for 1.5 s: of 52413 reads, 5869 returned the inside file, 46544 were refused, none returned outside content.
- The file was changed on disk after the ask: the page served is still the one read at the ask. After `update` with a `page` action it is the new one, at revision 2. An `update` that names the symbolic link is refused and changes nothing.
- The page was removed and declared again in one `update`: it is revision 3, not 1 again, and a ticket minted for revision 2 is refused. A revision number is never used twice in an ask.

### D6 · holds · After closing, the page is told, later answers are ignored and unsent answers are discarded

- The agent closed with a reason: the page received {"askstage":1,"type":"closed","by":"agent","reason":"I have what I need to write the requirements."}, and `state` now carries the same under `closed`. The frame is inert, the shell's controls are off, the notice reads: "The agent closed this session: I have what I need to write the requirements. 1 unsent answer(s) were discarded. The page is read-only."
- An `answer` posted after closing is refused (closed). `collect` reports the ask closed with no answer event, and says nothing of the discarded draft (a page could otherwise signal the agent by how many it leaves); a further `update` returns the outcome `closed`.
- The user closed another ask from the shell: the agent's `collect` returns {"cursor":"yKqap4ft.1","when":"2026-12-06T18:09:27.462Z","type":"closed","by":"user","unanswered":["guarantee","retries","rollout","retention"]}.

### D7 · holds · A rewritten page reloads and gets its answers back through state

- The user chose "At least once" and 7 attempts on revision 1. The agent rewrote the file and declared it again: the shell loaded revision 2 in a new frame ("Revision B"), and the page rebuilt both choices from `state` (answers marked sent: false). The answers bar marks both as "produced by an earlier version of the page".
- After "Send these answers" the page got `state` with both questions answered and locked them; the agent collected [{"questionId":"guarantee","value":"At least once","summary":"At least once"},{"questionId":"retries","value":{"attempts":7,"firstDelaySeconds":1,"worstCaseSeconds":63},"summary":"Exponential from 1 s, 7 attempts"}].

### D8 · holds · Send sends what the answers bar shows: a page cannot swap an answer under the click

- A page handed over an answer. For the next second Send sends nothing: a click on it sent nothing and the shell said so ("Not sent: an answer changed a moment ago. Read the answers above, then send again.").
- The user opened the value ("keep") and the page then replaced it with "delete" under the same summary. A click on Send right after the swap sent nothing; the value view stayed open on the new value and the row reads "changed since you read the value".
- A Send that names the answer the user was shown first, sent straight to the server after the swap, is refused (409, stale): what is sent is the answer the bar showed at the click, or nothing.
- Once the user has read a value, any later change to that answer keeps the mark until the user opens or closes the value again: it was still there 1.5 s after a swap made with the value view closed, after the page withdrew the answer and handed over another, and after the user went to another page and came back. None of this sent anything.
- Send came back 1044 ms after a swap. The user opened the value again ("wipe"), the mark went, and the click sent the value the bar showed: "wipe". A user who sends a row that is marked, without reading it, sends what the page wrote: that part is the user's.
- A Send that names one question twice is refused whole (repeated): the agent never reads one answer as two.

### D9 · holds · A page that floods the shell with answers reaches the server as a trickle and stalls only its own Send

- The page posted 200 answers in one go: the shell made 2 request(s) to the server and the last answer is the one held.
- The page then posted 300 answers over 1.5 s: 11 requests reached the server. Send stayed off while the answer kept changing; Postpone, Decline, Close and the chat stayed on, and a chat message sent during the flood reached the agent. Send came back once the page stopped.
- A page that covers 20 questions posted 1,000 answers at once, 50 for each: 8 requests reached the server in the first 1.2 s (one page gets one request every 150 ms, whatever the number of its questions), and a few seconds later the last answer of each question was held.

### D10 · holds · An unsent answer does not outlive a change to its question

- Four unsent answers were held. The agent changed the title of one question and the options of a plain one (the same option ID now reads "7 years"): both unsent answers were dropped, so the user cannot send an answer given to the earlier wording.
- The plain form on screen was redrawn with the new label. An answer that names the earlier wording of the question is refused by the session process (outdated-question): a form the shell has not redrawn yet cannot answer the new wording with an old click.
- The agent moved a question to another page and declared the first page again: the moved question's unsent answer was dropped; the other question keeps its own, marked as made by an earlier revision of the page.
- An answer that names revision 1 of the page, after revision 2 was declared, is refused (outdated-page): a frame still showing the earlier page cannot hand over an answer. The same answer from revision 2 is accepted and the mark is gone.
- The agent gave a page's only question to another file, which is revision 1 too; the first page, left with no question, is gone. An answer that names the removed file is refused: a page is told apart by its file and its revision together.
- In the shell: once the board shows that a page has a new revision, the frame of the earlier one is no longer heard, also while the new one is still loading (outdated-page).
- A `page` action takes the questions it lists from wherever they were shown: a plain question moves to a page in one action, and the answer typed in the form is dropped with it. `change` with a `plain` form takes a question off its page, and a page left with no question is gone. One question named by two `page` actions of an update is refused.

### D11 · holds · The plain form and the chat keep what the user did; a page that is no longer shown hands over nothing

- In the plain form a click on a chosen option unchooses it, and with nothing chosen the answer is withdrawn. The form is not built again for an answer it produced itself: the button under the pointer stays the same element.
- An answer of the plain form that the session refuses (here a free text with a character that does not show) is said to the user ("Not saved: the session refused that answer (summary). The form shows the answer that is held.") and the form goes back to the answer that is held: form and answers bar never differ. A long summary is cut between characters, never inside one.
- A chat message the session refuses stays in the box and the shell says so ("Not sent: a message holds 1 to 2,000 characters."); nothing is lost without a word.
- When the user leaves a page for a plain question, what the page had handed over and the shell had not passed on yet is dropped with the frame.


## E. Tools (questions 5 and 6)

### E1 · holds · Without the mod, chat reaches the agent through collect, and the shell shows whether it was read

- The user sent a message while the agent was busy. Thread: "You · not read by the agent yet:". Status: "Agent working · no turn reports: state from tool calls only · last call 2026-12-06T18:09:47.030Z". Nothing wakes the agent: the message waits for its next `collect`.
- `collect` returned {"cursor":"yKqap4ft.1","when":"2026-12-06T18:09:47.127Z","type":"chat","text":"Put guarantee and retries on one page."}; the thread now says "read by the agent".
- While a `collect` waited the status read "Agent waiting"; a change request on a question ended the wait with {"cursor":"yKqap4ft.2","when":"2026-12-06T18:09:47.294Z","type":"chat","text":"Group the rollout by region.","questionId":"rollout","change":true}.
- The agent answered with `update` (`reply`, with the message's cursor in `to`): the text is in the board's thread. A `reply` to a cursor that is not a message of this ask is refused.

### E2 · holds · The activity line is text the agent passes; its state comes from tool calls, and from turn reports when the mod runs

- `update` with an `activity` action sets one line; two lines are refused; markup is shown as text. Status without the mod: "Agent working: <b>bold</b> · no turn reports: state from tool calls only · last call 2026-12-06T18:09:47.326Z".
- Only a turn report from the mod can say the agent stopped: after one, the status reads "Agent idle: <b>bold</b> · last call 2026-12-06T18:09:47.326Z". Without the mod the shell can show "working", "waiting" and the time of the last tool call, never "idle".

### E4 · holds · fetch returns one question as the session holds it: never the page's HTML, never an unsent answer

- A question with an unsent draft: `fetch` returns {"id":"rollout","title":"Rollout order","topic":"Planning","status":"open","page":{"file":".askstage/pages/probe.html","rev":1,"questions":["rollout"]}}. No draft, no HTML.
- A plain question the user answered in the shell and sent: `fetch` returns its answer {"value":{"options":["d30"],"text":""},"summary":"30 days","source":"plain"}.

### E5 · holds · snapshot writes a static record and returns its path only

- With the snapshots folder replaced by a link to a folder outside the project, `snapshot` is refused and nothing is written there.
- `snapshot` returned { outcome, askId, epoch, state, path } with the path under .askstage/snapshots/. The file has no script and a policy of default-src 'none'; it lists the 4 questions, the answer sent ("30 days"), each page by file, revision and digest, and the thread. The unsent draft and the pages' HTML are not in it.

### E3 · holds · The agent closes with update and a reason; every tool then reports the ask closed

- `update` with a `close` action and a reason: the shell shows "The agent closed this session: I have what I need. 1 unsent answer(s) were discarded. The page is read-only." and the reason is the last entry of the thread.
- `fetch` and `collect` report the state `closed` (with who closed; the count of discarded unsent answers is shown to the user only); a further `update` returns the outcome `closed`; the server refuses the shell's `send` (409).

### E6 · holds · What the tools return for one question fits in one result

- A question's declaration is refused one character over 12000 characters of JSON text, and a value one character over 12000; the count is of characters as `JSON.stringify(value).length` gives it, so a value of 11976 accented letters passes. With the largest declaration and the largest answer, `fetch` returns 24352 characters and `collect` 12435: one result of 30000 characters holds either.
- A chat message and an agent's reply hold at most 2000 characters.

### E7 · holds · The tools hold what is final and fail closed on an ask they do not know

- A question the user answered or declined is final for the agent too: `change` cannot reword it under the answer, `answer` cannot put an answer where the user declined, `delete` cannot take it away to add it again under the same ID, and a `page` action cannot take it out of the form the user answered in.
- An ask the session process does not know is `discarded` for `update`, `fetch`, `snapshot` and `collect` alike; an unknown question of a known ask is `invalid`.
- A closing reason is one line: the shell prints it inside its own notice, so a line break or a direction override in it is refused.
- Deleting the last question of a page removes the page: no page stays declared without a question, and no ticket is minted for it.
- A question deleted and added again under the same ID gets the next wording number, never the first again: a form that still shows "7 days" cannot answer the question that now says "7 years" (outdated-question).
- One-line text needs a character that shows: a title of braille blanks, of combining marks alone, of an object-replacement character or of a Hangul filler is refused; an accented letter, an emoji, a digit or a question mark is enough.
- A ticket that was never opened is forgotten once its 60 seconds have passed.

### E8 · holds · A plain answer has one shape, and an answer says where it came from

- The value of an answer given in the plain form is `{ options, text }`: the IDs of the options chosen, in the order of the declaration, and the free answer as typed (empty when there is none). The session process refuses any other shape, an option the question does not have, two options where one may be chosen, and a text where no free answer is offered.
- `source` has three values: `page`, `plain`, and `terminal` for an answer the agent recorded with `update`. The last is seen in `fetch` only: `collect` returns what the user did on the board.
