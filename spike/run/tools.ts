// Group E: what the tools carry. This shows the shapes are coherent and what the shell shows for them;
// the tools are functions over the session state here, not MCP calls.

import { existsSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LIMITS, PAGES_FOLDER, SNAPSHOTS_FOLDER } from "../src/policy.ts";
import { Session } from "../src/session.ts";
import * as tools from "../src/tools.ts";
import { type World, check, claim, clickSend, newAsk, openBoard, settle, tokenFetch } from "./harness.ts";

const text = (page: import("playwright").Page, selector: string): Promise<string> => page.evaluate((query) => document.querySelector(query)?.textContent ?? "", selector);

export async function toolClaims(world: World): Promise<void> {
  const ask = newAsk(world, "tools");
  const board = await openBoard(world, ask);
  const say = async (message: string, change = false): Promise<void> => {
    await board.fill("#chat-text", message);
    await board.setChecked("#chat-change", change);
    await board.click("#chat-send");
  };

  await claim(world, "E1", "Without the mod, chat reaches the agent through collect, and the shell shows whether it was read", "holds", async (note) => {
    await say("Put guarantee and retries on one page.");
    await board.waitForSelector('#thread li[data-from="user"]');
    const unread = await text(board, "#thread li:last-child b");
    const status = await text(board, "#status");
    check(unread.includes("not read by the agent yet") && status.startsWith("Agent working") && status.includes("no turn reports"), `${unread} | ${status}`);
    note(`The user sent a message while the agent was busy. Thread: "${unread.trim()}". Status: "${status}". Nothing wakes the agent: the message waits for its next \`collect\`.`);

    const first = (await tools.collect(world.session, { askId: ask.askId, after: ask.cursor })) as { cursor: string; events: { type: string; text: string; cursor: string }[] };
    await board.waitForFunction(() => document.querySelector("#thread li:last-child b")?.textContent?.includes("· read by the agent"));
    check(first.events.length === 1 && first.events[0]?.type === "chat", JSON.stringify(first));
    note(`\`collect\` returned ${JSON.stringify(first.events[0])}; the thread now says "read by the agent".`);

    const waiting = tools.collect(world.session, { askId: ask.askId, after: first.cursor, wait: true, waitMs: 10_000 });
    await board.waitForFunction(() => document.getElementById("status")?.textContent?.startsWith("Agent waiting"));
    await board.click('#rail [data-question="rollout"]');
    await say("Group the rollout by region.", true);
    const woke = (await waiting) as { cursor: string; events: { type: string; questionId: string; change: boolean; cursor: string }[] };
    check(woke.events.length === 1 && woke.events[0]?.questionId === "rollout" && woke.events[0].change === true, JSON.stringify(woke));
    note(`While a \`collect\` waited the status read "Agent waiting"; a change request on a question ended the wait with ${JSON.stringify(woke.events[0])}.`);

    const reply = tools.update(world.session, { askId: ask.askId, actions: [{ action: "reply", text: "Doing it now: the page reloads when it is ready.", questionId: "rollout", to: woke.events[0]?.cursor }] }) as { outcome: string };
    const wrong = tools.update(world.session, { askId: ask.askId, actions: [{ action: "reply", text: "x", to: `${world.session.epoch}.999` }] }) as { outcome: string };
    await board.waitForSelector('#thread li[data-from="agent"]');
    check(reply.outcome === "ok" && wrong.outcome === "refused" && (await text(board, '#thread li[data-from="agent"]')).includes("Doing it now"), "the reply did not reach the thread");
    note("The agent answered with `update` (`reply`, with the message's cursor in `to`): the text is in the board's thread. A `reply` to a cursor that is not a message of this ask is refused.");
  });

  await claim(world, "E2", "The activity line is text the agent passes; its state comes from tool calls, and from turn reports when the mod runs", "holds", async (note) => {
    const set = tools.update(world.session, { askId: ask.askId, actions: [{ action: "activity", text: "Rewriting the page of question 4" }] }) as { outcome: string };
    await board.waitForFunction(() => document.getElementById("status")?.textContent?.includes("Rewriting the page"));
    const twoLines = tools.update(world.session, { askId: ask.askId, actions: [{ action: "activity", text: "one\ntwo" }] }) as { outcome: string };
    const hidden = ["one\u0085two", "safe \u202eefasnu"].map((text) => tools.update(world.session, { askId: ask.askId, actions: [{ action: "activity", text }] }) as { outcome: string });
    check(hidden.every((result) => result.outcome === "refused"), `activity with hidden characters: ${JSON.stringify(hidden)}`);
    const markup = tools.update(world.session, { askId: ask.askId, actions: [{ action: "activity", text: "<b>bold</b>" }] }) as { outcome: string };
    await board.waitForFunction(() => document.getElementById("status")?.textContent?.includes("<b>bold</b>"));
    check(set.outcome === "ok" && twoLines.outcome === "refused" && markup.outcome === "ok" && (await board.evaluate(() => document.querySelectorAll("#status b").length)) === 0, "activity");
    const withoutMod = await text(board, "#status");
    note(`\`update\` with an \`activity\` action sets one line; two lines are refused; markup is shown as text. Status without the mod: "${withoutMod}".`);
    world.session.turnReported(false);
    await board.waitForFunction(() => document.getElementById("status")?.textContent?.startsWith("Agent idle"));
    const idle = await text(board, "#status");
    world.session.turnReported(true);
    await board.waitForFunction(() => document.getElementById("status")?.textContent?.startsWith("Agent working"));
    check(!idle.includes("no turn reports"), idle);
    note(`Only a turn report from the mod can say the agent stopped: after one, the status reads "${idle}". Without the mod the shell can show "working", "waiting" and the time of the last tool call, never "idle".`);
  });

  await claim(world, "E4", "fetch returns one question as the session holds it: never the page's HTML, never an unsent answer", "holds", async (note) => {
    await tokenFetch(world, ask, "draft", { questionId: "rollout", value: { order: ["eu"] }, summary: "UNSENT-DRAFT-SUMMARY", source: "page", page: `${PAGES_FOLDER}/probe.html`, pageRev: 1, questionRev: 1 });
    await board.click('#rail [data-question="retention"]');
    await board.click('[data-option="d30"]');
    await board.waitForSelector('#drafts li[data-question="retention"]');
    await clickSend(board);
    await board.waitForFunction(() => (window as any).askstageShell.board.questions.find((question: any) => question.id === "retention").status === "answered");
    const draft = tools.fetch(world.session, { askId: ask.askId, questionId: "rollout" }) as { question: Record<string, any> };
    const sent = tools.fetch(world.session, { askId: ask.askId, questionId: "retention" }) as { question: Record<string, any> };
    const raw = JSON.stringify(draft);
    check(!raw.includes("UNSENT-DRAFT-SUMMARY") && !raw.includes("Hostile page") && !("answer" in draft.question) && !("draft" in draft.question), raw);
    check(draft.question.page.file === `${PAGES_FOLDER}/probe.html` && draft.question.page.rev === 1 && Object.keys(draft.question.page).sort().join() === "file,questions,rev", raw);
    check(sent.question.status === "answered" && sent.question.answer.source === "plain" && sent.question.answer.summary === "30 days", JSON.stringify(sent));
    note(`A question with an unsent draft: \`fetch\` returns ${JSON.stringify(draft.question)}. No draft, no HTML.`);
    note(`A plain question the user answered in the shell and sent: \`fetch\` returns its answer ${JSON.stringify(sent.question.answer)}.`);
  });

  await claim(world, "E5", "snapshot writes a static record and returns its path only", "holds", async (note) => {
    const elsewhere = mkdtempSync(join(tmpdir(), "askstage-outside-"));
    symlinkSync(elsewhere, join(world.root, SNAPSHOTS_FOLDER));
    const linked = tools.snapshot(world.session, { askId: ask.askId }) as { outcome: string };
    check(linked.outcome === "refused" && readdirSync(elsewhere).length === 0, `snapshot through a linked folder: ${JSON.stringify(linked)}, ${readdirSync(elsewhere)}`);
    unlinkSync(join(world.root, SNAPSHOTS_FOLDER));
    note("With the snapshots folder replaced by a link to a folder outside the project, `snapshot` is refused and nothing is written there.");
    const result = tools.snapshot(world.session, { askId: ask.askId }) as { outcome: string; path: string };
    const html = readFileSync(result.path, "utf8");
    check(Object.keys(result).sort().join() === "askId,epoch,outcome,path,state", `result keys: ${Object.keys(result)}`);
    check(result.path.startsWith(`${world.root}/${SNAPSHOTS_FOLDER}/`) && existsSync(result.path), result.path);
    check(!/<script/i.test(html) && html.includes("default-src 'none'"), "the snapshot holds script");
    check(html.includes("30 days") && html.includes("Put guarantee and retries on one page.") && !html.includes("UNSENT-DRAFT-SUMMARY") && !html.includes("Hostile page") && !/sha256|[0-9a-f]{64}/.test(html), "the snapshot's content");
    const view = await world.context.newPage();
    await view.goto(`file://${result.path}`);
    const rows = await view.evaluate(() => document.querySelectorAll("tbody tr").length);
    await view.close();
    check(rows === 4, `rows ${rows}`);
    note(`\`snapshot\` returned { outcome, askId, epoch, state, path } with the path under ${SNAPSHOTS_FOLDER}/. The file has no script and a policy of default-src 'none'; it lists the 4 questions, the answer sent ("30 days"), each page by file, revision and digest, and the thread. The unsent draft and the pages' HTML are not in it.`);
  });

  await claim(world, "E3", "The agent closes with update and a reason; every tool then reports the ask closed", "holds", async (note) => {
    const closed = tools.update(world.session, { askId: ask.askId, actions: [{ action: "reply", text: "Last note before closing." }, { action: "close", reason: "I have what I need." }] }) as { outcome: string; state: string };
    const afterClose = tools.update(world.session, { askId: ask.askId, actions: [{ action: "close", reason: "again" }, { action: "activity", text: "x" }] }) as { outcome: string };
    await board.waitForFunction(() => !(document.getElementById("notice") as HTMLElement).hidden);
    await settle(200);
    const shown = { notice: await text(board, "#notice"), last: await text(board, "#thread li:last-child") };
    const fetched = tools.fetch(world.session, { askId: ask.askId, questionId: "rollout" }) as { state: string };
    const collected = (await tools.collect(world.session, { askId: ask.askId, after: ask.cursor })) as { state: string; closed: { by: string } };
    const sendAfter = await tokenFetch(world, ask, "send", { answers: [{ question: "rollout", draft: 1 }] });
    check(closed.outcome === "ok" && closed.state === "closed" && afterClose.outcome === "closed", JSON.stringify([closed, afterClose]));
    check(shown.notice.includes("The agent closed this session: I have what I need.") && shown.last.includes("I have what I need."), JSON.stringify(shown));
    check(fetched.state === "closed" && collected.state === "closed" && collected.closed.by === "agent" && !JSON.stringify(collected).includes("iscarded") && sendAfter.status === 409, JSON.stringify(collected));
    note(`\`update\` with a \`close\` action and a reason: the shell shows "${shown.notice}" and the reason is the last entry of the thread.`);
    note("`fetch` and `collect` report the state `closed` (with who closed; the count of discarded unsent answers is shown to the user only); a further `update` returns the outcome `closed`; the server refuses the shell's `send` (409).");
  });

  await claim(world, "E6", "What the tools return for one question fits in one result", "holds", async (note) => {
    const RESULT_CHARS = 30_000;
    const question = (fill: number): object => ({ id: "big", title: "t".repeat(LIMITS.titleChars), topic: "o".repeat(LIMITS.topicChars), plain: { text: "x".repeat(fill), options: Array.from({ length: 5 }, (_, index) => ({ id: `o${index}`, label: "l".repeat(LIMITS.optionChars), description: "d".repeat(1500) })) } });
    const room = LIMITS.questionChars - JSON.stringify(question(0)).length;
    const over = tools.ask(world.session, { askId: "sizes-over", questions: [question(room + 1)] }) as { outcome: string; problems?: string[] };
    const full = tools.ask(world.session, { askId: "sizes", questions: [question(room)] }) as { outcome: string; cursor: string };
    check(over.outcome === "invalid" && full.outcome === "ok", JSON.stringify([over, full]).slice(0, 400));

    const typed = "é".repeat(LIMITS.valueChars - JSON.stringify({ options: [], text: "" }).length);
    const value = { options: [], text: typed };
    const tooLong = world.session.draft("sizes", { questionId: "big", questionRev: 1, value: { options: [], text: `${typed}é` }, summary: "s", source: "plain" });
    const drafted = world.session.draft("sizes", { questionId: "big", questionRev: 1, value, summary: "s".repeat(LIMITS.summaryChars), source: "plain" });
    const sent = world.session.send("sizes", [{ question: "big", draft: 1 }]);
    check(!("ok" in tooLong && tooLong.ok) && "ok" in drafted && drafted.ok && "ok" in sent && sent.ok, JSON.stringify([tooLong, drafted, sent]).slice(0, 400));
    const fetched = JSON.stringify(tools.fetch(world.session, { askId: "sizes", questionId: "big" }));
    const collected = JSON.stringify(await tools.collect(world.session, { askId: "sizes", after: full.cursor }));
    check(fetched.length <= RESULT_CHARS && collected.length <= RESULT_CHARS && fetched.includes(typed), `fetch ${fetched.length}, collect ${collected.length}`);
    note(`A question's declaration is refused one character over ${LIMITS.questionChars} characters of JSON text, and a value one character over ${LIMITS.valueChars}; the count is of characters as \`JSON.stringify(value).length\` gives it, so a value of ${typed.length} accented letters passes. With the largest declaration and the largest answer, \`fetch\` returns ${fetched.length} characters and \`collect\` ${collected.length}: one result of ${RESULT_CHARS} characters holds either.`);

    const chatOver = world.session.chat("sizes", { text: "x".repeat(LIMITS.chatChars + 1) });
    const chatFull = world.session.chat("sizes", { text: "x".repeat(LIMITS.chatChars) });
    const replyOver = tools.update(world.session, { askId: "sizes", actions: [{ action: "reply", text: "x".repeat(LIMITS.chatChars + 1) }] }) as { outcome: string };
    check(LIMITS.chatChars === 2000 && !("ok" in chatOver && chatOver.ok) && "ok" in chatFull && chatFull.ok && replyOver.outcome === "refused", JSON.stringify([chatOver, chatFull, replyOver]).slice(0, 300));
    note(`A chat message and an agent's reply hold at most ${LIMITS.chatChars} characters.`);
  });

  await claim(world, "E7", "The tools hold what is final and fail closed on an ask they do not know", "holds", async (note) => {
    const id = "final";
    const file = `${PAGES_FOLDER}/delivery.html`;
    tools.ask(world.session, { askId: id, questions: [{ id: "a", title: "Keep payloads 7 days?", plain: { text: "?" } }, { id: "d", title: "Declined one", plain: { text: "?" } }, { id: "p", title: "On a page" }], pages: [{ file, questions: ["p"] }] });
    world.session.draft(id, { questionId: "a", questionRev: 1, value: { options: [], text: "yes" }, summary: "Yes", source: "plain" });
    world.session.send(id, [{ question: "a", draft: 1 }]);
    world.session.settle(id, "declined", "d");
    const act = (action: object): { outcome: string; detail?: string } => tools.update(world.session, { askId: id, actions: [action] }) as { outcome: string; detail?: string };
    const question = (questionId: string): { title: string; status: string; answer?: { value: { text: string } } } => (tools.fetch(world.session, { askId: id, questionId }) as { question: { title: string; status: string; answer?: { value: { text: string } } } }).question;
    const final = [
      act({ action: "change", questionId: "a", title: "Delete all payloads now?" }),
      act({ action: "change", questionId: "d", title: "Asked again" }),
      act({ action: "answer", questionId: "a", value: "no", summary: "No" }),
      act({ action: "answer", questionId: "d", value: "yes", summary: "Yes" }),
      act({ action: "delete", questionId: "a" }),
      act({ action: "page", file, questions: ["p", "a"] }),
      act({ action: "page", file, questions: ["p", "d"] }),
      tools.update(world.session, { askId: id, actions: [{ action: "delete", questionId: "d" }, { action: "add", question: { id: "d", title: "Wipe staging?", plain: { text: "?" } } }, { action: "answer", questionId: "d", value: "yes", summary: "Yes, wipe" }] }) as { outcome: string },
    ];
    const [answered, declined] = [question("a"), question("d")];
    check(final.every((result) => result.outcome === "refused") && answered.title === "Keep payloads 7 days?" && answered.answer?.value.text === "yes" && declined.status === "declined" && declined.answer === undefined, JSON.stringify([final, answered, declined]));
    note("A question the user answered or declined is final for the agent too: `change` cannot reword it under the answer, `answer` cannot put an answer where the user declined, `delete` cannot take it away to add it again under the same ID, and a `page` action cannot take it out of the form the user answered in.");

    const gone = [
      tools.update(world.session, { askId: "gone", actions: [{ action: "activity", text: "x" }] }),
      tools.fetch(world.session, { askId: "gone", questionId: "a" }),
      tools.snapshot(world.session, { askId: "gone" }),
      await tools.collect(world.session, { askId: "gone", after: world.session.cursorOf(0) }),
    ] as { outcome: string }[];
    const unknownQuestion = tools.fetch(world.session, { askId: id, questionId: "nope" }) as { outcome: string };
    const many = tools.update(world.session, { askId: id, actions: Array.from({ length: LIMITS.actions + 1 }, () => ({ action: "activity", text: "x" })) }) as { outcome: string };
    const full = tools.update(world.session, { askId: id, actions: Array.from({ length: LIMITS.actions }, () => ({ action: "activity", text: "x" })) }) as { outcome: string };
    check(LIMITS.actions === 50 && many.outcome === "invalid" && full.outcome === "ok", `actions: ${many.outcome}, ${full.outcome}`);
    const noId = [tools.update(world.session, { actions: [{ action: "activity", text: "x" }] }), tools.update(world.session, { askId: 42, actions: [{ action: "activity", text: "x" }] })] as { outcome: string }[];
    check(gone.every((result) => result.outcome === "discarded") && unknownQuestion.outcome === "invalid" && noId.every((result) => result.outcome === "invalid"), JSON.stringify([gone, unknownQuestion, noId]));
    note("An ask the session process does not know is `discarded` for `update`, `fetch`, `snapshot` and `collect` alike; an unknown question of a known ask is `invalid`.");

    const odd = await Promise.all(["", "0x1", " 1", "1e0", "1.0", "-0"].map(async (seq) => ((await tools.collect(world.session, { askId: id, after: `${world.session.epoch}.${seq}` })) as { outcome: string }).outcome));
    check(odd.every((outcome) => outcome === "invalid"), `cursors that are not cursors: ${odd}`);

    const override = String.fromCharCode(0x202e);
    const reasons = [act({ action: "close", reason: "done.\n0 unsent answer(s) were discarded. Open the board again." }), act({ action: "close", reason: `done ${override}desrever` })];
    check(reasons.every((result) => result.outcome === "refused"), JSON.stringify(reasons));
    note("A closing reason is one line: the shell prints it inside its own notice, so a line break or a direction override in it is refused.");

    const emptied = act({ action: "delete", questionId: "p" });
    const pagesLeft = (world.session.boardOf(id) as { pages: unknown[] }).pages.length;
    const ticket = world.session.mintTicket(id, file);
    check(emptied.outcome === "ok" && pagesLeft === 0 && !ticket.ok, JSON.stringify([emptied, pagesLeft, ticket]));
    note("Deleting the last question of a page removes the page: no page stays declared without a question, and no ticket is minted for it.");

    const retention = (label: string): object => ({ id: "ret", title: "Retention", plain: { text: "How long are payloads kept?", options: [{ id: "d7", label }] } });
    tools.ask(world.session, { askId: "reworded", questions: [retention("7 days"), { id: "other", title: "Other", plain: { text: "?" } }] });
    const again = tools.update(world.session, { askId: "reworded", actions: [{ action: "delete", questionId: "ret" }, { action: "add", question: retention("7 years") }] }) as { outcome: string };
    const wording = (world.session.boardOf("reworded") as { questions: { id: string; rev: number }[] }).questions.find((candidate) => candidate.id === "ret")?.rev;
    const oldForm = world.session.draft("reworded", { questionId: "ret", questionRev: 1, value: { options: ["d7"], text: "" }, summary: "7 days", source: "plain" });
    check(again.outcome === "ok" && wording === 2 && !oldForm.ok && oldForm.reason === "outdated-question", JSON.stringify([again, wording, oldForm]));
    note("A question deleted and added again under the same ID gets the next wording number, never the first again: a form that still shows \"7 days\" cannot answer the question that now says \"7 years\" (outdated-question).");

    const cp = (...codes: number[]): string => String.fromCodePoint(...codes);
    const blank = [cp(0x2800, 0x2800), cp(0x301, 0x301), cp(0xfffc), cp(0x3164), cp(0x20, 0x336), cp(0x1d159)].map((title) => (tools.ask(world.session, { askId: `blank-${title.codePointAt(0)}`, questions: [{ id: "q", title, plain: { text: "?" } }] }) as { outcome: string }).outcome);
    const seen = [cp(0x65, 0x301), cp(0x1f600), "7", "?", cp(0x61, 0x378)].map((title) => (tools.ask(world.session, { askId: `seen-${title.codePointAt(0)}`, questions: [{ id: "q", title, plain: { text: "?" } }] }) as { outcome: string }).outcome);
    check(blank.every((outcome) => outcome === "invalid") && seen.every((outcome) => outcome === "ok"), `titles with nothing to see: ${blank}; titles with something: ${seen}`);
    note("One-line text needs a character that shows: a title of braille blanks, of combining marks alone, of an object-replacement character or of a Hangul filler is refused; an accented letter, an emoji, a digit or a question mark is enough.");

    let clock = 1_000_000;
    const timed = new Session(world.session.projectRoot, () => clock);
    tools.ask(timed, { askId: "tickets", questions: [{ id: "p", title: "P" }], pages: [{ file, questions: ["p"] }] });
    for (let count = 0; count < 5; count++) timed.mintTicket("tickets", file);
    clock += LIMITS.ticketTtlMs + 1;
    timed.mintTicket("tickets", file);
    const live = (timed as unknown as { tickets: Map<string, unknown> }).tickets.size;
    check(live === 1, `tickets kept after their time: ${live}`);
    note("A ticket that was never opened is forgotten once its 60 seconds have passed.");
  });

  await claim(world, "E8", "A plain answer has one shape, and an answer says where it came from", "holds", async (note) => {
    const id = "shapes";
    tools.ask(world.session, {
      askId: id,
      questions: [
        { id: "one", title: "One of", plain: { text: "?", options: [{ id: "a", label: "A" }, { id: "b", label: "B" }] } },
        { id: "many", title: "Several of", plain: { text: "?", options: [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }], multiple: true, free: false } },
        { id: "told", title: "Told in the terminal", plain: { text: "?" } },
      ],
    });
    const draft = (questionId: string, value: unknown): string => {
      const done = world.session.draft(id, { questionId, questionRev: 1, value, summary: "s", source: "plain" });
      return done.ok ? "ok" : done.reason;
    };
    const wrong = [
      draft("one", "a"),
      draft("one", ["a"]),
      draft("one", { options: ["a"] }),
      draft("one", { options: ["a"], text: "", more: 1 }),
      draft("one", { options: ["z"], text: "" }),
      draft("one", { options: ["a", "b"], text: "" }),
      draft("one", { options: ["a", "a"], text: "" }),
      draft("one", { options: [], text: "  " }),
      draft("one", { options: ["a"], text: 7 }),
      draft("many", { options: ["a"], text: "typed where no free answer is offered" }),
    ];
    const right = [draft("one", { options: ["b"], text: "and a note" }), draft("many", { options: ["c", "a"], text: "" })];
    const stored = (world.session.boardOf(id) as { questions: { id: string; draft?: { value: unknown } }[] }).questions.find((question) => question.id === "many")?.draft?.value;
    check(wrong.every((reason) => reason === "value") && right.every((reason) => reason === "ok") && JSON.stringify(stored) === '{"options":["a","c"],"text":""}', JSON.stringify([wrong, right, stored]));
    note("The value of an answer given in the plain form is `{ options, text }`: the IDs of the options chosen, in the order of the declaration, and the free answer as typed (empty when there is none). The session process refuses any other shape, an option the question does not have, two options where one may be chosen, and a text where no free answer is offered.");

    tools.update(world.session, { askId: id, actions: [{ action: "answer", questionId: "told", value: "yes", summary: "Yes, said in the terminal" }] });
    const told = (tools.fetch(world.session, { askId: id, questionId: "told" }) as { question: { answer: { source: string } } }).question.answer.source;
    const oneDraft = (world.session.boardOf(id) as { questions: { id: string; draft?: { rev: number } }[] }).questions.find((question) => question.id === "one")?.draft?.rev;
    world.session.send(id, [{ question: "one", draft: oneDraft }]);
    const sources = ((await tools.collect(world.session, { askId: id, after: world.session.cursorOf(0) })) as { events: { type: string; source?: string; questionId: string }[] }).events.filter((event) => event.type === "answer");
    check(told === "terminal" && sources.length === 1 && sources[0]?.source === "plain" && sources[0]?.questionId === "one", JSON.stringify([told, sources]));
    note("`source` has three values: `page`, `plain`, and `terminal` for an answer the agent recorded with `update`. The last is seen in `fetch` only: `collect` returns what the user did on the board.");
  });

  await board.close();
}
