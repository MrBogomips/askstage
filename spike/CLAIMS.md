# Claims the spike must prove

Written before any contract text. Each claim is asserted by `spike/run.ts` in Chromium against the spike's server; `spike/RESULTS.md` records what was observed. A claim marked *expected leak* is one the spike is expected to show does **not** hold: the contract and the threat model then say so.

The spike's topology: a shell server on `http://127.0.0.1:<port>`; a sink that stands in for the internet (the three CDN hosts and a hostile host, mapped to loopback by Chromium's resolver rules, so that every request that leaves the page is logged with its path and query); a UDP sink for STUN.

## A. Delivery (question 1)

- **A1** A frame filled through `srcdoc` inherits the shell's policy: under the shell's hash-only `script-src` the page's inline script does not run. This is why `srcdoc` is rejected.
- **A2** A frame filled through a `blob:` URL made by the shell inherits it too.
- **A3** A frame with `sandbox="allow-scripts"` and `src=/p/<ticket>`, served with its own policy header, runs the page's inline script in an opaque origin: `self.origin` is `"null"`, cookies and storage are unavailable, `parent.document` throws.
- **A4** The ticket authorises the request. It is minted only for a request that carries the token and passes the `Host` and `Origin` checks; it opens one page revision once (a second `GET` is refused), expires unused, and an unknown ticket is refused with the same answer as a used one.
- **A5** A ticket URL opened as a top-level document is still sandboxed by its own policy header: opaque origin, no access to the shell origin's storage.
- **A6** The page cannot learn the token: `document.referrer` is empty, `document.baseURI` and `location` hold only the ticket, and the shell's URL is unreadable.
- **A7** The page cannot call the shell's API: `fetch` is blocked by the page's policy, and the API refuses a request without the token.
- **A8** *Added after the security review.* Another site cannot show the board, or a page's ticket address, in a frame of its own.

## B. Sending data out (question 2)

- **B1** `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` and `sendBeacon` reach no host.
- **B2** Images, media, fonts, style sheets and scripts from a host outside the allowlist are not requested.
- **B3** Nested frames that load an address, `object`, `embed` and workers are refused. (A `srcdoc` or `javascript:` frame the page makes does run, under the page's own policy and sandbox: found by the spike.)
- **B4** Forms, popups (`window.open`, `target=_blank`), downloads, top navigation and modal dialogs are refused by the sandbox.
- **B5** The frame cannot navigate itself away: `location=`, a link click and `<meta http-equiv=refresh>` to another host, or to the shell's origin outside `/p/`, are blocked by the shell's `frame-src`.
- **B6** *Expected leak.* A script or style address on an allowed CDN host is requested with whatever path and query the page writes: the sink sees the data. "The page cannot send anything" is false as written.
- **B7** Side channels, observed and recorded whichever way they go: `<link rel=preconnect|dns-prefetch|prefetch|preload>`, `<a ping>`, and whether `webrtc 'block'` stops WebRTC (it does not: see B9).
- **B9** *Expected leak; added after the first run of B7.* WebRTC sends packets to a host and port the page names, under `connect-src 'none'` and with `webrtc 'block'` in the policy: Chromium does not implement the directive. If this claim ever fails, the browser has started to enforce it and the contract's network section can be tightened.
- **B8** A request to a CDN carries no `Referer`: neither the ticket nor a LAN address leaves with it.

## C. Plain HTTP on a LAN (question 3)

- **C1** On `http://127.0.0.1` the shell is a secure context; what the sandboxed page gets is recorded.
- **C2** On a host that is not loopback, over plain HTTP: `isSecureContext` is false and `crypto.subtle`, `crypto.randomUUID`, `navigator.clipboard`, `getDisplayMedia`, service workers and notifications are missing; `crypto.getRandomValues`, the ticket frame, the message bridge and the shell's live connection still work.
- **C3** The `Host` check refuses a name that is not configured (DNS rebinding); in LAN mode only the configured address is added; a state-changing request needs a matching `Origin`.

## D. Authority of a page (question 4)

- **D1** An `answer` for a question the page does not cover is dropped by the shell and never reaches the server.
- **D2** An `answer` that is malformed, too large or not plain JSON is dropped; a summary that contains markup is shown as text. *Extended after the security reviews:* the size limit counts every character of the JSON text; one-line text holds no character that does not show or that changes how the rest reads; the value view spells such characters out; the shell's marks come before the page's text. A page whose answer is refused is not told why and gets `state` again, once for a burst of refusals.
- **D3** A message from any window other than the frame the shell loaded for that page is ignored.
- **D4** Nothing a page can send makes the shell send, postpone, decline, close or chat: those come only from the shell's own controls, and the server refuses them without the token.
- **D5** An ask or update that names a page file outside the allowed folder (`..`, an absolute path elsewhere, a symbolic link out, a hard link, not a regular file, too large) is refused. The file is read once, when it is declared: a later change on disk is not served until an `update` declares it. *Extended after the security reviews:* a second process that swaps the file, or a folder on its path, for a symbolic link or a hard link while the reader runs never gets outside content returned (four races, each asserted at zero). A page removed and declared again gets a new revision number for that file, never an earlier one.
- **D6** After closing, the page receives `closed`, later `answer` messages are ignored, and unsent answers are discarded.
- **D7** A rewritten page (a new revision) reloads and gets its questions' answers back through `state`.

Added after the security review:

- **D8** "Send" sends what the answers bar shows. After a page hands over or changes an answer, Send is held for a second and a click in that time is answered with a notice; a Send that names an answer the session no longer holds is refused; once the user has read a value, every later change to that answer is marked until the user looks again, also after the answer was withdrawn and handed over again or the user left the page and came back.
- **D9** A page that posts answers without pause reaches the server as a trickle (one request per page every 150 ms, each question keeping its last answer, whatever the number of questions), and stalls only Send for its own answers: Postpone, Decline, Close and the chat stay usable.
- **D10** An unsent answer does not outlive a change to its question: it is dropped when the agent changes the question or moves it to another page, marked when its page is declared again, and refused when it names an earlier wording of the question, a replaced revision, or a page that no longer has the question. The plain form on screen is redrawn when its question changes. A `page` action takes the questions it lists from wherever they were shown (another page or the plain form) and `change` with a `plain` form takes a question off its page; a moved question loses its unsent answer, a page left with no question is gone, and there is no action to remove a page. Changed after the coordinator's review, which asked for the smallest rule for splitting questions over pages anew.
- **D11** The plain form and the chat keep what the user did: a chosen option can be unchosen, the form is not built again under the pointer for an answer it produced itself, an answer of the form that the session refuses is said and the form goes back to the answer that is held, a chat message the session refuses stays in the box with a notice; and when the user leaves a page for a plain question, what the page handed over and the shell had not passed on is dropped. Added after the code review at medium effort.

## E. Tools (questions 5 and 6)

The spike models the five tools as functions over the session state; it does not run MCP.

- **E1** Without the mod, a chat message from the user reaches the agent in the next `collect`, a waiting `collect` returns on it, and the agent's reply through `update` appears in the board's thread.
- **E2** The activity line is text the agent passes on `update`; the agent's state without the mod is derived from its tool calls (working, or waiting in a `collect`).
- **E3** The agent closes with `update` and a reason: the shell shows it, the page receives `closed`, the tools then report the ask as closed.
- **E4** `fetch` returns one question as the session holds it (declaration, state, the answer sent, the page's file and revision), never the page's HTML and never an unsent answer.
- **E5** `snapshot` writes a static, script-free record of the session (questions, answers sent, thread, the pages by file and revision) and returns its path, never content and never an unsent answer.
- **E6** A value and a question's declaration each hold at most 12,000 characters of JSON text, counted as `JSON.stringify` counts them, and a chat message or a reply 2,000: with the largest question and the largest answer, what `fetch` and `collect` return fits in one tool result of 30,000 characters. Added when the carried code's bounds were compared with the contract.
- **E7** The tools hold what is final and fail closed: `change`, `answer` and `delete` are refused for a question the user answered or declined; an unknown ask is `discarded` for every tool; a wording number is never given twice, also after delete and add under one ID; a closing reason is one line; a one-line text needs a character that shows; a page left with no question is removed; a ticket nobody opened is forgotten. Added after the code review at medium effort and the third security review. After the coordinator's review: an `update` holds at most 50 actions, a `page` action cannot take a plain question the user answered or declined out of its form, and an unassigned code point no longer makes a text fail the one-line rule (the rule names the categories and the seven blank code points, and the session process is the judge).
- **E8** The value of a plain answer is `{ options, text }`, options in the order of the declaration, and the session process refuses any other shape; `source` is `page`, `plain` or, for an answer the agent recorded, `terminal`, which `fetch` returns and `collect` never does. Added after the coordinator's review: the shapes were enforced and not stated.
