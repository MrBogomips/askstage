# Askstage: threat model

Version 1 · 2026-12-06 · goes with `page-contract.md` version 1 · evidence: the tests named after the claims (`shell-seams.md`, section 6); the spike's `spike/RESULTS.md`, which first measured them, is in the repository's history at commit `347a58b`

Who can attack Askstage, what each can reach, what stops them, and what is left open. A change that touches one of the paths named here is reviewed for security against this document. Claim IDs in brackets, such as [B9], point to the evidence: the tests named after them, which `shell-seams.md` (section 6) lists.

IDs are stable: an area or a residual is amended in place, a new one takes the next number, a dropped one stays marked "Withdrawn" with the reason.

## 1. What is protected

| Asset | Why it matters |
|---|---|
| The board token | Whoever holds it is the user for that board: reads the session, answers, chats, closes. |
| The user's answers and unsent drafts | Decisions about the user's project; drafts are what the user chose not to send. |
| The agent's instructions | Answers and chat messages are read by an agent that can run commands on the user's machine. A forged one is a command. |
| The user's files | The session process reads files the agent names; it must not read for the agent what the harness would not let it read. |
| The session process | One process serves every ask of the session; a stall or a crash stops them all. |
| The user's attention | The user decides on what the board shows. A board that lies gets wrong decisions. |

## 2. Boundaries

```text
 agent ──tools──► session process ◄──token, Host, Origin──► shell (browser, real origin)
   │ writes         │ reads page files once                    │ postMessage, source checked
   ▼                ▼                                          ▼
 .askstage/pages   serves /p/<ticket> ────────────────► page frame (opaque origin, no token)
                                                               │ CDN hosts (GET)   │ WebRTC (any host)
                                                               ▼                   ▼
                                                            outside the machine
```

- **Agent to session process.** Tool input is checked against the contract; file paths are confined.
- **Shell to session process.** The token, the `Host` check and the `Origin` check, on every request of the shell. Two requests carry a single-use credential instead of the token: a page's document carries a ticket that was minted through a request with the token (T-1), and the first request of the browser carries a launch link the session process minted for it (T-15).
- **Page to shell.** Four messages, checked by the shell; the page has no other way in.
- **Page to the outside.** Not closed (R-1).

## 3. Adversaries

| ID | Adversary | Can |
|---|---|---|
| P | Code in a page that the user's agent did not intend: a library from a CDN, or a page written by an agent that something it read misled | run any script in the page's frame |
| W | Another web page open in the user's browser | send requests to the board's port, frame it, open it, resolve a name of its own to `127.0.0.1` |
| L | A host on the same network, when LAN access is on | read the traffic; with more effort, change it |
| O | Another process or user on the machine | reach the port; read files its rights allow |
| G | The agent itself, misled or careless | call the tools with any input, write any file its harness allows |
| C | A CDN operator, or whoever controls a package served there | see every request to the CDN; change what a version-less address returns |

The user's own agent, acting as intended, is trusted: it runs commands on the machine already. The isolation of pages is not there to hold the agent; it is there to hold P, and to keep the shell's own promises true whatever a page contains.

## 4. Threat areas

Each area names the adversaries, the defence, the evidence, what stays open, and the paths whose change calls for a security review. The paths are by component until the code lands; the stream that lands a component replaces them with file paths.

### T-1 A page reaches the shell's authority

- **Adversary:** P.
- **Threat:** the page reads the token, calls the session process as the user, reads the shell's storage or another page.
- **Defence:** the frame is `sandbox="allow-scripts"` and nothing else, so the page has an opaque origin [A3]. The page document carries `sandbox` in its own policy, so it stays opaque when its address is opened directly [A5]. The frame's request carries a single-use ticket, never the token [A4]. A ticket is bound to a page's file and revision, and a file's revision number is never used twice in an ask, so a ticket of an earlier revision cannot pass for the current one [D5]. Shell and session process tell a page apart by file and revision together, and the shell stops hearing a frame once the board shows its page replaced or gone [D10]. `Referrer-Policy: no-referrer` on every response and on the frame keeps the board's address, which holds the token, out of `document.referrer` [A6]. The page's policy has `connect-src 'none'`; the API refuses a request without the token, and a request whose `Origin` is `null`, which is what a sandboxed page sends [A7, C3]. No cookie exists.
- **The shell's fonts.** The board page's policy admits fonts from `data:` (`font-src data:`), for the two fonts inline in the shell's own style. The policy is the board page's, not a frame's: a page's document has its own policy (page contract, section 4.2) and gains nothing. In the shell it admits no address a request could go to, so it opens no road out, and the shell's styles are still admitted by hash only.
- **Open:** none known.
- **Rules:** never add a sandbox keyword, an `allow` attribute or `allow-same-origin`. Never fill the frame through `srcdoc` or `blob:` (it would need the shell's own policy loosened [A1, A2]). Never put the token where a page's document can read it: its address, a message, `state`.
- **Paths:** the page frame and its creation in the shell (`view/src/shell/frame.ts`); the `/p/` route and the ticket store (`server/src/board-host/http.ts`, `ticket-store.ts`, `page-tickets.ts`, `boards.ts`); the policies (`contract/src/page/policy.ts`, `contract/src/hash.ts`, `server/src/board-host/shell.ts`); the response headers (`board-host/http.ts`).

### T-2 A page acts for the user

- **Adversary:** P.
- **Threat:** the page sends, postpones, declines, closes or chats; answers a question of another page; forges messages from another window.
- **Defence:** a page can say only `ready` and `answer`. The shell hears a message only when its source is the window of the frame it loaded [D3], reads it against the contract [D2], and takes an answer only for a question the page was declared to cover [D1]. An answer becomes a draft; only the user's "Send" in the shell turns it into an event for the agent [D4]. Sending, postponing, declining, closing and chat are the shell's controls and need the token on the server [D4]. After closing, the shell refuses answers and makes the frame inert [D6].
- **Open:** the *value* of a draft is written by the page (T-4).
- **Rules:** a new message type from page to shell must not carry authority; anything that changes what the agent sees needs the user's act in the shell. No tool output may depend on what a page did without the user: no draft, no count of drafts, no refusals [D4, D6].
- **Paths:** the shell's message handler and its reader (`view/src/shell/shell.ts`, its `#heard` and `#refuse`; `contract/src/page/bridge.ts`); the draft record (`server/src/core/ask.ts`); the events `collect` returns (`server/src/mcp-tools/`, `server/src/core/core.ts`).

### T-3 A page sends out what it sees

- **Adversary:** P, with C or any host as the receiver.
- **Threat:** the questions shown on the page and what the user enters there, unsent drafts included, leave the machine.
- **Defence:** `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, subresources from other hosts, nested addresses, workers, forms, windows, downloads, top navigation and navigation of the frame itself are all stopped [B1 to B5]. A page sees only its own questions (contract, 4.4) [D1]. Requests to the CDNs carry no `Referer` [B8].
- **Open (R-1):** a CDN address carries any path and query the page writes [B6]; WebRTC reaches any host and carries data [B9]; DNS look-ups and `preconnect` are not shown closed [B7]. Through WebRTC a page can also *receive*: a page that is compromised can be steered from outside. "Any host" includes the user's machine and the local network, which `connect-src 'none'` otherwise keeps a page away from.
- **Rules:** never widen what `state` shows a page. Never claim, in the product or its documents, that a page cannot send anything: the frame's label says "Sandboxed", which names the mechanism, and never "Isolated", which a user reads as "cannot send". Keep `webrtc 'block'` in the policy, and re-run the browser tests (`bun run test:browser`) on a browser update: when claim B9 fails, the road is closed and this area is amended.
- **Paths:** the page policy; the frame; `state`.

### T-4 A page deceives the user

- **Adversary:** P.
- **Threat:** the page shows one thing and hands over another (a summary that does not match the value); replaces an answer between the user's last look and the click on "Send"; imitates the shell's controls; asks for a secret ("paste your token to continue").
- **Defence:** the answers bar shows the summary as text, marks it "produced by the page", and lets the user open the value the agent will receive [D2]. Every agent-supplied and page-supplied string is shown as text, never as markup [D2, E2]. The frame is labelled as the agent's page; the shell's controls are outside it. `collect` marks each answer with its `source`, so the agent knows a value came from a program [D4].
- **Defence against a swap:** each unsent answer has a number the session process mints. "Send" names the answers as the bar shows them, and the session process sends nothing if it holds another one by then. After a page hands over or changes an answer, "Send" is off for one second, in the button and in its handler, so a click aimed at the answer the user read cannot land on one put there a moment before. The value view stays as the user left it when the bar updates. Once the user has read a value, every later answer for that question is marked until the user opens or closes the view again; the record outlives the row, so a withdrawal followed by another answer, or leaving the page and coming back, clears nothing. A click during the hold, or one the session process refuses, is answered with a notice [D8]. The value view spells out characters that do not show, and the shell's marks come before the page's text [D2]. An answer is taken only for the current wording of its question, and so are Postpone and Decline: each names the wording of every question it applies to, and one reworded since refuses the whole request, so a click that races the agent's rewording never settles a wording the user did not see [D10]. The protocol still takes the 1.0 form, one question with no wording, which skips that check; the shell never sends it, and only a holder of the token can (#39 asks whether to refuse it, and whether to bind the page's revision too). A wording's number is never given twice in an ask, also when the agent deletes a question and adds one under the same ID [D10, E7]. A question the user answered or declined cannot be reworded, answered or deleted by the agent, so it cannot come back under its ID with another wording either [E7]. An answer made by an earlier revision of the page is marked; one given to an earlier wording of its question is dropped [D7, D10]. Another site cannot lay the board under a frame of its own to steal a click (T-7) [A8].
- **Open (R-2):** a user who never opens the value sends what the page wrote and gets no lasting mark when it changes: the shell cannot tell a change the user made in the page from one the page made alone. A user who sends a marked row unread, or clicks again after the notice without reading, sends it too: the hold answers the first click, not the second. A page can draw anything inside its frame, including a fake notice.
- **Rules:** the label and the value view are not optional. "Send" sends only what the answers bar has shown, unchanged, for the hold. A "Send" that covers answers that are not on screen (the header's "Send n answers") lists them first, each with its value on request; an answer still inside its hold is left out of that Send, and the list says which. The hold stops nothing but the sending of the answers it covers, and it runs in view: while the board is hidden at its start or under the activation screen it is inert, a click on the lifting screen reaches no control under it, and the hold of what a page handed over meanwhile starts when the user first sees the board. The same holds for a tab that was hidden: when it is in view again, the hold of every unsent answer of a page starts again. A control whose effect cannot be taken back (Decline, Close) is not placed where a page's message can move it under the pointer: the answers bar and the notice of refused messages grow away from those controls, or the controls wait until the layout has settled. The shell does the first: its controls sit at the foot of the main area at every window height (`shell-seams.md`, Layout rule). The agent's skill tells it to act on `value`, to check it against what its page can produce, and to confirm anything destructive with the user in words. In a window under 700 px wide the chat can take the main area's place: an answer a page hands over while the answers are out of view is held from when they come back, as under the activation screen. The controls that send, postpone, decline and close are inside the window from 360x420 px up, on this machine and over the network.
- **Paths:** the answers bar and "Send" (`view/src/shell/answers.ts`, `value-view.ts`, `shell.ts` and its `#send`, `document.ts`, `shell.css`); the header's Send and the question before closing (`board-extras.ts`, `answer-list.ts`, `changes.ts`); the chat in place of the main area in a narrow window, which starts the holds again when the answers come back (`chat-panel.ts`, `narrow-model.ts`); the look's layout rules (`view/src/look/css/board.css`) and its activation screen over the board (`view/src/look/screens.ts`, `view/src/shell/brand.ts`); the draft record and the send route (`server/src/core/ask.ts`, `server/src/core/lifecycle/shell-commands.ts`, `server/src/board-host/boards.ts`); the frame's head (`view/src/shell/views.ts`); the rendering of every string from the agent or a page (`view/src/shell/dom.ts`, `views.ts`, `plain-form.ts`).

### T-5 A page stops the board

- **Adversary:** P.
- **Threat:** endless script, memory, a flood of messages, huge values, stealing focus.
- **Defence:** the reader of a value stops at the first excess of size or depth, and whatever a page posts, reading it cannot stop the shell [D2]. Modal dialogs are off [B4]. The shell passes on at most one answer per page in a short interval, whatever the number of its questions, each question keeping its last, and drops what it has not passed on when the page's frame goes [D9, D11]; a burst of refused messages is answered with one `state`, not one each [D2]; it fetches the board one at a time; a request over 64 KiB is refused unread and the value limit counts every character [D2, D9], so a flood of messages does not become a flood of requests to the session process, which serves every ask of the session [D9]. A page that keeps changing its answer keeps "Send" off for its own answers only: Postpone, Decline, Close and the chat stay usable [D9]. The user can move to another question, which removes the frame, or close.
- **Open (R-3):** a page can use the processor and memory of its frame, and can keep the shell's message handler busy by posting as fast as it likes. Whether the shell stays responsive then is for the shell's stream to measure and bound (a frame that is dropped after a flood). The contract lets it (contract, section 1, "Security comes first").
- **Paths:** the message handler and the queue behind it (`view/src/shell/shell.ts`, `trickle.ts`, `refusals.ts`); the draft route of the session process (`server/src/board-host/boards.ts`, `server/src/core/ask.ts`); the frame's life cycle (`view/src/shell/frame.ts`).

### T-6 The session process reads a file for the agent

- **Adversary:** G; O racing the folder.
- **Threat:** the agent names a file its harness would not let it read; the content reaches the board, and from a page's script could come back as an answer. A link is swapped between the check and the read.
- **Defence, symbolic links:** a page file is a path under `.askstage/pages/` with a fixed grammar. It is opened in one step in which the operating system refuses a symbolic link at any position of the path (`O_NOFOLLOW_ANY` on macOS; on Linux the path is walked one folder at a time, each opened through the descriptor of the one before without following a link, and the tests run on Linux in CI). Nothing is checked on a name before the open, so swapping a name leads nowhere: a second process swapping a folder for a link as fast as it could never got a read through [D5]. A refusal never depends on a link's target, so it says nothing about files outside.
- **Defence, the rest:** the type, the number of names and the size are taken from the opened file; UTF-8 is checked on what was read; every failure is a refusal, never an exception in the process that serves every ask [D5]. The file is read once, at the declaration; HTTP serves only those bytes and never takes a path [D5]. `fetch` and `snapshot` never return a page's content [E4, E5]. `snapshot` makes its folders one at a time and creates its file without following a link [E5].
- **Defence, hard links:** three looks at the file: the opened file has one name; the name, looked up again through real folders after the read, leads to the same file with one name; and the file's change time is the same at all three. A link added and removed between two looks passes the first two, and every link and removal sets the change time. A racer doing nothing but that got reads through before the third look was added, and none after it (D5 asserts zero for four races).
- **Open (R-6):** the third look rests on a file system that moves the change time at every link and removal (APFS, in nanoseconds). Where the change time is coarser, a link and its removal inside one tick are not seen. On Linux the race test (`server/test/page-file/races.test.ts`) runs in CI on the runner's file system and has never had a read go through; the change time's granularity there was not measured beyond that.
- **Open:** a file the agent can already write into the pages folder is by definition one it may show. A snapshot sits in the project tree and holds the answers sent and the chat: a project that commits `.askstage/` publishes them.
- **Rules:** no route and no tool takes a path that is not confined this way, and no check is made on a name that is opened afterwards. `snapshot` writes only under `.askstage/snapshots/`, and the picture route only under `.askstage/media/`, each with a name the process chooses, never over an existing file and never through a link.
- **Paths:** the page file reader; `ask` and `update`; `snapshot`; the picture writer (`server/src/snapshot/pictures.ts`, with the Snapshot files' writer in `server/src/snapshot/`).

### T-7 Another web page reaches the board

- **Adversary:** W.
- **Threat:** requests to the port from a page the user has open; a name that resolves to `127.0.0.1` (DNS rebinding); framing the board; holding the board's window after opening it.
- **Defence:** every request needs the token, except a page's document, which needs a single-use ticket minted with it (T-1), and the launch address, which needs its own single-use credential (T-15). `Host` must be a loopback name or the one configured LAN address or host name, so a rebinding name gets nothing even with a valid token in the address [C3]. A state change and a WebSocket upgrade need an `Origin` equal to the board's own [A4, C3]. The upgrade carries no credential: a connection is told nothing until its first message carries the token, and is closed on a wrong one [C3]. The shell's document has `frame-ancestors 'none'`, a page's `frame-ancestors 'self'`: another site that frames the board's link or a ticket address is shown neither [A8]. A window that opened the board can post to it, and is refused by the source check [D3].
- **Open:** none known. The `Sec-Fetch-*` headers are not a defence: they do not arrive over plain HTTP on a LAN address [C2].
- **Paths:** the gate; the token check; the WebSocket's first message; the policies' `frame-ancestors`; the picture route (`POST /m/<askId>`, `server/src/board-host/pictures.ts` and its dispatch in `http.ts`), the only route that takes a request body: the token in a header, never in the address, and the gate's `Origin`. A cross-site form cannot set that header, and the host answers no preflight.

### T-8 LAN access over plain HTTP

- **Adversary:** L.
- **Threat:** everything on the wire is readable: the board's address with the token, the questions, the answers, the chat, every page.
- **What that gives L:** with the token, L is the user for that board. L can read the session, answer for the user, and **write in the chat, which the agent reads as the user's instruction.** An agent with a shell may act on it. LAN access on a network the user does not control is therefore not only a loss of privacy: it lets a stranger instruct the user's agent. An active L can also change the shell's script in transit.
- **Defence:** off by default; one explicit setting, in the per-user configuration file only: the project's `.askstage/config.json`, which an agent can write and a repository can ship, cannot turn it on. The setting names one address of this machine, and optionally one host name for it (required for an IPv6 address, since a page frame's policy cannot name an IPv6 host); the board listens on that address and on `127.0.0.1`, never on every interface, and only that address and that name are added to the `Host` check [C3]. A name the user did not configure still gets nothing, so DNS rebinding stays defeated. A setting that cannot name one interface is refused with a warning and LAN access stays off: an unspecified, multicast, broadcast or IPv4-mapped address, a value that is not an IP literal, a name that is not a plain DNS name; so is an address the system cannot bind, with a line on stderr, and the board then listens on `127.0.0.1` alone. With LAN access on, the session process writes one line on stderr at the board's start naming the address and that the traffic is unencrypted. The board link the agent receives then names the LAN host, so the user can open it on another device; the launch link the session process hands to the local browser stays on `127.0.0.1` (T-15). Nothing else: there is no TLS (decision Q6).
- **Open (R-4):** all of the above, whenever the setting is on.
- **Rules:** the shell shows that it is reached over the network and unencrypted for as long as it is. The user notes say in plain words that the setting is for a network the user trusts. No feature that needs a secret (a second token, a password) is added over plain HTTP in the belief that it helps. The notice is never cut or pushed out of view by the header's other parts: on a board reached over the network it has a row of its own at every width (`view/src/look/css/board.css`; `look.browser.ts`).
- **Also missing over LAN** (features, not attacks): `crypto.subtle`, `crypto.randomUUID`, the clipboard, screen capture, service workers, notifications (Chromium keeps the interface and denies the permission) [C2]. Shell code must not need them. The shell uses only screen capture, for the feedback dialog's Capture button, which it does not offer over LAN.
- **Paths:** the listener's address and the LAN setting; the gate; any use of a secure-context API in the shell.

### T-9 The token leaks

- **Adversary:** W, L, O, and the user by accident.
- **Threat:** the board's link, which carries the token, ends up in a referrer, a log, an Issue, a picture.
- **Defence:** `Referrer-Policy: no-referrer` everywhere; the frame and the CDNs never see the link [A6, B8]; `Cache-Control: no-store`; no cookie; the token is compared in constant time; a ticket is not a token and opens one page once [A4]. The repository's rules keep board links out of Issues.
- **Open:** the link is in the browser's history and in the terminal's scroll-back. `ask` returns it to the agent, so it is also in the agent's conversation, which the agent's harness may keep on disk as a transcript: who can read that file is the harness's matter, not Askstage's.
- **Paths:** token creation and comparison; every place that builds or logs a link; feedback and capture.

### T-10 Text from the agent becomes markup or control

- **Adversary:** G, P.
- **Threat:** a title, a topic, an option label, the activity line, a reply, a closing reason or a summary is treated as HTML, carries control characters into the terminal's notices, or reads differently from what it holds (a right-to-left override that turns "deleted" around in a summary).
- **Defence:** the shell writes all of them as text [D2, E2]; one-line fields refuse every character that does not show or that changes how the rest reads, but for the two joiners and the emoji selector (contract, section 3) [D2, E2]. A one-line text needs a character that shows [E7]. Look-alike letters of another script, marks drawn over letters and letters of a right-to-left script placed to reorder a line cannot be told from honest text by a rule on characters: for an answer the defence against those is the value view (T-4), for a title, a label or a reason it is the isolation the rules below ask for, and nothing more; lengths are bounded (contract, 3 and 6). `snapshot` escapes everything it writes and its file allows no script [E5].
- **Rules:** no `innerHTML`, no Markdown renderer and no link-making for these strings without a new review of this area. The longer texts (a chat message, a plain question's text, a reason) may hold direction characters: the shell shows each agent or page string in an element isolated for direction (`<bdi>`, or `dir="auto"`), so that it cannot reorder the shell's own words around it.
- **Paths:** every renderer of agent or page text in the shell, the mod's notices, the snapshot writer.

### T-11 Another local process

- **Adversary:** O.
- **Threat:** reading answers through the port or the session's files; racing the session folder; talking to the hooks' channel.
- **Defence:** the token on the port, the Unix socket and session file with owner-only rights for the hooks and the mod, their own token. The preferences file (AD-11, since S5) is written only by Askstage, through a temporary file of mode `0600` renamed over it, in a folder Askstage creates with mode `0700` when it is missing (an existing folder keeps its mode: it also holds the user's own files); the rename replaces a link put there instead of following it. It is read through one descriptor, opened without following a link and without waiting on a FIFO or a device; the checks look at that descriptor, not the name: a regular file, owned by the user, not writable by others, at most 1 MiB, with the read itself bounded. Anything else is read as no preferences and replaced by the next change, so another account that can write an existing, looser folder can at most reset the preferences to their defaults. It holds five closed values and no secret.
- **Open:** another process of the same user is not held.
- **Rules:** a board request can change the five preferences and nothing else; no configuration key (LAN access, the asking rule, a folder) is ever reachable from the board or from a page.
- **Paths:** the local API, the session file, the hooks and the mod; the preferences store (`packages/server/src/preferences-file.ts`, the core's preferences, the `preferences` request in `board-host`).

### T-12 Code from a CDN

- **Adversary:** C, P.
- **Threat:** a page loads a library that is not what the agent meant: a package taken over, a typo in a name, an address without a version whose content changed.
- **What it can do:** everything P can: see the page, write its answers (T-4), send out what it sees (T-3).
- **Defence:** the three hosts only. Nothing else: Askstage does not pin or check what a page loads.
- **Open:** nothing Askstage holds says what a page's libraries do. The same HTML can behave differently tomorrow, and through WebRTC a compromised library can be steered while the user watches. What such code can then do is bounded by T-3 and T-4 and is left open there (R-1, R-2). R-5 is withdrawn: it was about a digest of the page's HTML that `fetch` and `snapshot` reported, and they no longer report one (no decision asked for it).
- **Rules:** the agent's skill tells it to load libraries by exact version, with an `integrity` attribute where it has the digest, and to prefer no library for a simple page.
- **Paths:** the page policy's host list; the skill that teaches agents to write pages.

### T-13 An answer the user did not give

- **Adversary:** P, G, a defect.
- **Threat:** the agent acts on something the user never sent.
- **Defence:** fail closed: an ask unknown to the current epoch is `discarded`; nothing starts chosen; a recommended option is only labelled. Added by the contract: there is no immediate delivery [D4]; drafts live in a record no tool reads [E4, E5]; a closing discards drafts and tells the agent neither their content nor their number [D6, E3]; a sent answer is final; "Send" sends the answer the user was shown or nothing [D8]; an unsent answer does not outlive a change to its question [D10].
- **Paths:** `collect`, `fetch`, `snapshot`; the draft record; the closing.

### T-14 Areas other streams own

Named here so that their first change is reviewed against a rule; each stream fills in its area.

- **Token and configuration files** (look): tokens only, validated one by one; a value is never written into a style sheet or a page without validation, since it reaches every page through `state`. As built (`DESIGN.md`, section 3): a colour is `#RGB` or `#RRGGBB` only, a size is a bounded number of pixels, a font list is rebuilt from checked names and never passed through, and values are set one by one as custom properties. Valid colours can still hide the marks of T-4 and the notice of T-8 (a `warn` equal to the surface), and a project file is not the user's choice: the colours of a mode are therefore ignored whole when they would bring any text pair of the board under its contrast limit. The `line` colour is not checked: it draws borders only (the frame's outline, the box of a mark), and the label of the frame and the words of every mark are text, held to their limits. The files are read by the session process (`server/src/token-files.ts`), at most 64 KiB each, and checked there: the board gets the checked values and the list of what was ignored in the `look` message, never a file's text, so a file's values never show. A file that is a link to another JSON file does show something of it, on the user's own board: the list of what was ignored names the keys it does not know, when a name is 24 characters or fewer of letters, digits, spaces, `-` and `_`, and never a value. A token or configuration file is read from one open that does not block, and its kind, size and owner are those of the opened file, with at most the limit and one byte read from it: a file swapped after a look at its path, a pipe or an endless device, is refused and stalls nothing (`server/src/config-files.ts`). A file that others on the machine can write is ignored whole, as the configuration file's keys of trust are. A space token grows to one and a half times its default and no further, so that no file takes the answers' rows or controls out of view (T-4). The shell's document carries the look's two fonts inline, admitted by `font-src data:` in the board page's policy: no font is fetched, and no route serves one without the token. Left open (R-8): a file can name, for `font-sans` or `font-mono`, an installed font in which letters do not read as letters (a symbol font); these are the fonts of the notices, the marks, the frame's label and the value view, and such fonts ship with some systems.
- **Feedback and capture** (feedback). As built (Issue #19):
  - **The draft.** It is the agent's `update` action `feedback`.
    - The session process writes the Session section from its own counts (questions, pages, rewrites), never from the agent's words.
    - It refuses a draft that holds a board, launch or page address, a `t=` parameter or a path into the session folder.
    - It refuses a field that holds a character that does not show (a control, format, direction or tag character, a lone surrogate, a joiner or variation selector outside an emoji, a run of mixed blanks inside a line, such as a space beside a tab, a blank other than a space, a tab, a no-break space, a narrow no-break space or an ideographic space, an unassigned code point, or combining marks stacked six deep or one mark twice on a letter; only line breaks and tabs are let through anywhere; the title is checked after its prefix), in every field, title and environment included, so that no hidden text reaches the public Issue. The one address builder drops blanks at the end of each line, which show nothing in the dialog, the form or the rendered Issue.
    - **Left open:** a residual channel of a few bits per visible mark remains: a variation selector after an emoji, a joiner between two emoji, the length of a run of one blank or of empty lines, which of the five allowed blanks fills a gap, which of up to five marks sit on a letter, or which assigned code point a box without a font stands for. Each costs something the user can see.
    - It refuses a draft whose GitHub address would be over 8,000 characters.
    - The shell checks the edited text again before it opens GitHub, this time against its own token, its own origin and characters that do not show too. The user may still type anything into the draft: what they post is theirs.
  - **Opening GitHub.** The shell opens one address, built in the contract from a fixed origin and path (`https://github.com/MrBogomips/askstage/issues/new`). The template comes from the draft's kind, and the title and body are encoded as query values. The agent never supplies an address. The new tab opens with `noopener` and `noreferrer`.
  - **Display.** The draft is shown as text in fields, never as markup (T-10).
  - **The picture.** It is taken only by the user's click on Capture, after the browser's own permission. One frame is taken and the stream is stopped at once; a stream that gives no frame within 5 seconds is stopped too.
    - The dialog steps aside while the picture is taken, so that it shows the board. A new draft that comes meanwhile does not bring it back. The preview opens at the picture's own size in a box that scrolls ("Full size"), so that the user can read it before attaching it.
    - Only a browser tab is kept, though not necessarily the board's: the browser offers the board's tab first, and another tab the user picks is theirs to show. A window or the whole screen would show the address bar, and with it the board's token, so a picture whose shared surface is not a tab, or does not say what it is, is dropped before it is drawn, with a note asking for the tab.
    - The shell posts it to the board host's picture route only when the user continues to GitHub (`POST /m/<askId>`). The route needs the board's token in a request header and the gate's `Origin`, and it is refused unless the request came to a loopback address. It takes a PNG of at most 8 MiB, by its signature, and at most 20 pictures an ask.
    - The session process writes it under `.askstage/media/` with the snapshot writer's rules (T-6): a name the process chooses, inside the project, no link followed, nothing overwritten.
    - It shows the unsent drafts and the questions, so no tool, event or notice tells the agent that it exists or where it is (T-13).
    - There is no Capture over LAN, outside a secure context, or without the browser's capture API. A browser that cannot share a tab gets no picture.
  - **Left open (R-9):** the picture sits in the project's `.askstage/media/`, where any process of the user can read it (T-11). Askstage's `.gitignore` keeps it out of version control unless the user commits it. A picture the user attaches on GitHub is public.
  - **Paths:** the `feedback` action and its checks (`contract/src/feedback.ts`, `contract/src/requests.ts`); the shell's feedback dialog and its checks (`view/src/shell/feedback/dialog.ts`, `hand-over.ts`); the capture (`view/src/shell/feedback/capture.ts`); the picture route (`server/src/board-host/pictures.ts`); the picture writer (`server/src/snapshot/pictures.ts`).
- **Dependencies and the release workflow**: exact pins; a workflow that writes to the `release` branch runs nothing from a pull request.
- **The documentation site and its Pages workflow** (`site/`, `.github/workflows/pages.yml`): the site's dependencies are pinned exactly and installed from its frozen lockfile with no install script allowed; the workflow has no `pull_request` trigger; its build job only reads, and holds the package token only in its install step; its deploy job runs no repository code. A new trigger, permission or step is a change for the security review.
- **The site kit in every session** (`.claude/settings.json`): a session started in this repository runs, at its start, the `mrbogomips-seo` binary already installed under `site/node_modules/` (`site-kit check`), which loads `@mrbogomips/seo` and the packages it imports and spawns the `claude` command from `PATH`; it is bounded by 30 seconds, exits 0 whatever it finds, and a missing binary prints one line, so it never blocks a session. What it prints, a fixed note that may carry one line of the `claude` command's errors, enters the agent's context. The same file enables the `site-kit` plugin from the private `MrBogomips/web-platform` marketplace with `autoUpdate`: it is unpinned by design, each commit there is a new version, and whatever it ships (skills, hooks, agents, MCP servers) reaches every session here without a review in this repository. It is developer tooling, never part of the plugin AskStage ships (NFR-7), which is why the exact pins of NFR-8 do not apply to it.
  - **Left open:** a compromised `web-platform` repository, or an `@mrbogomips/seo` version the site's lockfile takes in, runs code in a developer's session and can write into the agent's context. A branch's own hook and `site/node_modules/` run as soon as a session starts on that branch, before any review: read the diff of an unreviewed branch that touches `.claude/` or `site/` before starting a session on it. A change to the hook's command, the marketplace's source or `autoUpdate`, or the enabled plugins is a change for the security review.

### T-15 The board link on a command line

Added on 2026-12-06 from Issue #8. The defence was built by stream S2 (pull request #7, which holds its tests and states its exact behaviour); this stream did not build or measure it.

- **Adversary:** O, as another account on the machine.
- **Threat:** the session process starts the browser with `open`, `xdg-open`, `wslview` or `$BROWSER` and the board link as an argument. Every account on the machine can read command lines (`ps`). The link holds the token, loopback is shared by all accounts, and a client that is not a browser sets `Host` and `Origin` as it likes: the other account reads the session, answers and chats as the user.
- **Defence, as built:** the opener receives a **launch link**, `/o/<ticket>`, never the board link, and no process Askstage starts receives the token. The ticket is 128 random bits drawn independently of the token; one is live per ask, and each opening (a new ask's board, a click on a notification) mints a new one that replaces the earlier. It lives 60 seconds and opens once: a `GET` that passes the same `Host` and `Origin` gate as every route spends it and is answered with a redirect to the board link, with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. An expired or unknown ticket gets a page that says the link has been used, and no token; a used one, since Issue #14, gets the page that says it was already used and what to do (the race below), also with no token and the same status. A `HEAD` spends nothing.
- **Open (R-7), the race:** an account that reads the ticket from the opener's arguments and asks first gets the redirect, and with it the token. It keeps the token: nothing replaces it. Since Issue #14 (stream S4) the replay is reported, once per link, in three places: the user's browser gets a page that says the link was already used and what to do (open the board from the link in the conversation, and have the agent close the ask and ask again); the session process writes a fixed line to its error stream that says what happened, with no token and no agent text; and the next Askstage result of the agent that owns the ask, whatever the tool, carries a notice that names the ask and tells it to tell the user, close the ask and ask again under a new ID; another agent of the session never carries it, and once the owner has finished, the next result of any agent does. The board itself shows no notice, and the error stream belongs to a process the agent's harness started, not to a terminal the user reads: the user learns of it from the used-link page and from the agent. The window lasts from the opener's start to the browser's request: short when the browser is running, up to seconds on a cold start, against a process that polls the process list. How often the race can be won was not measured (on Linux `xdg-open` is a chain of processes), nor whether each platform shows another account's arguments.
- **Open, not confirmed:** the terminal shows the user the full board link (the mod's band and toast; the used-link page sends the user back to it). Many Linux terminals open a clicked link by running `xdg-open <address>`, which would put the token on a command line again, through the terminal and not through Askstage.
- **Rules:**
  - A launch link and a page ticket are one mechanism and two kinds: one store (the launch store takes its lifetime as an option for this), one generator, one use, a short life, a comparison in constant time, and no token or page bytes for an unknown, used or expired value. A page ticket gets one and the same refusal for all three (contract, 4.2). A launch link gets one refusal for an unknown or expired value and, for a used one, the page that reports the replay: the browser that asks again is the one that should learn of it (R-7). They differ in what they open and in who mints them, and neither is ever accepted as the other: a page ticket is minted through a request that carries the token and opens a page's bytes for a frame that must never hold the token; a launch link is minted by the session process itself, for a browser it starts, and opens the token. No request from the network mints a launch link.
  - The kind is checked before a value is spent: a page ticket presented at the launch route is refused and stays valid, and the reverse.
  - Askstage puts the board link on no command line and writes it to no file or log of its own (the mod gets it over the local API). It is shown to the user only where the user must be able to open it, and returned to the agent by `ask` (T-9).
- **What would close R-7** (not built; for the product owner):
  - Handing the launch link over in a file only the user can read (mode 0600 in a folder of mode 0700) that redirects to it, wherever the platform's launcher opens a file: a command line then shows a path and nothing else.
  - Telling the user of a replay in the board itself: a notice that its link was opened by something else. (The fixed line, the used-link page that says what to do and the agent's notice are built: see the race above.)
  - Replacing the board's token, and closing the connections opened with the old one, when a spent launch link is asked for again. Today the other account keeps the token, so it can go on chatting as the user. The cost of replacing: another account can force one replacement per launch link.
  - Showing a launch link in the terminal instead of the board link, if the terminal case above is confirmed.
- **Paths:** the launch store and route (`server/src/board-host/ticket-store.ts`, shared with page tickets, `tickets.ts`, and the `/o/` route in `http.ts`); whatever starts the browser (`server/src/notifier/`); the notification's click; the mod's band and toast; the replay's report (`server/src/session-process.ts`, `server/src/core/core.ts` and its `launchReplayed` and `takeNotices`, `server/src/mcp-tools/server.ts`).

## 5. Residual risks

What the product owner accepts with version 1. None of them has a fix inside this contract's scope; each has what would close it.

| ID | Residual | Who gains | Would close it |
|---|---|---|---|
| R-1 | Code in a page can send what that page sees to the three CDN hosts and, through WebRTC, to any host | P, C | Browsers enforcing `webrtc 'block'` (then only the CDNs remain); dropping the CDNs |
| R-2 | A page can show one thing and hand over another, or draw a fake notice inside its frame. A user who does not open the value, or does not read a row marked as changed, sends what the page wrote | P | Nothing fully; the value view, the hold on "Send", the marks and the `source` mark reduce it |
| R-3 | A page can use up its frame's processor and memory, and keep the shell's message handler busy | P | Bounds in the shell (its stream); requests to the session process are already bounded |
| R-4 | With LAN access on, anyone who can read the network can read the session and act as the user towards the agent | L | TLS (deferred with web publication, Q6b) |
| R-5 | Withdrawn. It said that the digest `fetch` and `snapshot` reported named a page's HTML and not what its libraries do; the tools no longer report a digest. What a library can do stays under R-1 and R-2 | | |
| R-6 | On a file system with a coarse change time, a process that adds and removes a hard link to an outside file while a page file is read may have that file shown as a page. On Linux, only the CI race test speaks to it | O, G | An open that refuses a file with a second name, which neither macOS nor Linux offers |
| R-7 | Another account on the machine that reads the launch link from the opener's arguments and uses it before the browser does gets the board's token and keeps it; the user is told by the used-link page and by the agent, whose next result carries a notice, but the board shows nothing | O | A file hand-over of the launch link; replacing the token on a replay; a notice in the board (T-15) |
| R-8 | A project's token file can name a symbol font for `font-sans` or `font-mono`, so the shell's notices, marks and value view may not read as letters. Whether a browser draws Latin text in such a font, or falls back, is not measured | G | A fixed font stack for the marks, the value view and the notices, which no file can change (Issue #20) |
| R-9 | A session picture, saved in the project's `.askstage/media/` for the user to attach, shows a tab, the board's unless the user picks another, with its questions, answers and unsent drafts (never a window or the screen, which would show the token); any process of the user can read it, and it is public once attached on GitHub | O, and the public once posted | Nothing inside Askstage: the picture exists because the user asked for it; the warning in the dialog and the `.gitignore` reduce it |

## 6. Checklist for a review

1. Does the change touch a path of section 4? Review that area's defence and rules.
2. Does any new string from the agent or a page reach the screen as markup?
3. Does any new output of a tool depend on what a page did without the user?
4. Does anything new reach a page: a field of `state`, a header, an address?
5. Does anything new need a secure context, and what happens over LAN?
6. Does anything new leave on the user's click that the user was not shown at that click?
7. Do the tests named after the claims, unit and browser (`bun run test:browser`), still pass?
