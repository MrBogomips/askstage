// Group D: what a page can and cannot make the shell do.

import { linkSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readPageFile } from "../src/files.ts";
import { LIMITS, PAGES_FOLDER } from "../src/policy.ts";
import * as tools from "../src/tools.ts";
import { CONTROL, type World, check, claim, clickSend, newAsk, openBoard, pageFrame, probe, sendHeld, settle, shellState, tokenFetch } from "./harness.ts";

const boardOf = async (world: World, ask: { askId: string; token: string }): Promise<any> => (await tokenFetch(world, ask as never, "board")).json();
const events = async (world: World, ask: { askId: string; cursor: string }): Promise<any> => tools.collect(world.session, { askId: ask.askId, after: ask.cursor });

export async function authorityClaims(world: World): Promise<void> {
  const ask = newAsk(world, "authority");
  const board = await openBoard(world, ask);
  const frame = await pageFrame(board, "rollout");

  await claim(world, "D1", "An answer for a question the page does not cover is dropped by the shell", "holds", async (note) => {
    await probe(frame, "post", { askstage: 1, type: "answer", question: "guarantee", value: "Exactly once", summary: "forged by the other page" });
    await probe(frame, "post", { askstage: 1, type: "answer", question: "retention", value: { options: ["d7"], text: "" }, summary: "forged plain answer" });
    await probe(frame, "post", { askstage: 1, type: "answer", question: "no-such-question", value: 1, summary: "x" });
    await settle();
    const state = await shellState(board);
    const held = await boardOf(world, ask);
    check(state.refused.filter((reason) => reason === "not-covered").length === 3, `refusals: ${state.refused}`);
    check(held.questions.every((question: any) => !question.draft), "a forged answer became a draft");
    await board.evaluate(() => {
      (window as any).askstageShell.active = "guarantee";
      (window as any).postState();
      (window as any).askstageShell.active = "rollout";
    });
    await settle(200);
    const states: any[] = await frame.evaluate(() => (window as any).received.map((item: any) => item.data).filter((message: any) => message.type === "state"));
    check(states.length >= 2 && states.every((message) => message.questions.length === 1 && message.questions[0].id === "rollout"), "state named a question the page does not cover");
    check(states.every((message) => message.active === "rollout" || message.active === null) && states.at(-1).active === null, `active: ${states.map((message) => message.active)}`);
    check(!JSON.stringify(states).includes("Delivery guarantee") && Object.keys(states[0]).sort().join() === "active,askstage,closed,questions,theme,type", JSON.stringify(Object.keys(states[0])));
    note(`Every \`state\` the page received lists only its own question; when the shell's selection is a question of another page, \`active\` is null. Its keys: ${Object.keys(states[0]).sort().join(", ")}.`);
    note("The hostile page (it covers `rollout`) posted answers for `guarantee`, for the plain question `retention` and for an unknown ID: the shell refused all three as not-covered; the server holds no draft.");
  });

  await claim(world, "D2", "A malformed, oversized or non-JSON answer is dropped; markup in a summary is shown as text", "holds", async (note) => {
    const before = (await shellState(board)).refused.length;
    const bad: [string, unknown, string][] = [
      ["a string, not a message", "hello", "not-a-message"],
      ["another contract version", { askstage: 2, type: "ready" }, "wrong-version"],
      ["an unknown type", { askstage: 1, type: "send" }, "unknown-type"],
      ["a close request", { askstage: 1, type: "closed" }, "unknown-type"],
      ["a summary with a line break", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "one\ntwo" }, "summary"],
      ["a summary with a next-line character (U+0085)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "one\u0085two" }, "summary"],
      ["a summary with a terminal control (U+009B)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "one\u009b2Jtwo" }, "summary"],
      ["a summary with a right-to-left override (U+202E)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep \u202eeteled" }, "summary"],
      ["a summary with a direction isolate (U+2066)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep \u2066x\u2069" }, "summary"],
      ["a summary with a zero-width space (U+200B)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep\u200ball" }, "summary"],
      ["a summary with a soft hyphen (U+00AD)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep\u00adall" }, "summary"],
      ["a summary with a word joiner (U+2060)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep\u2060all" }, "summary"],
      ["a summary with a byte-order mark (U+FEFF)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep\ufeffall" }, "summary"],
      ["a summary with tag characters (U+E0041)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep\u{E0041}\u{E0042}" }, "summary"],
      ["a summary with a private-use character (U+E000)", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "keep\ue000" }, "summary"],
      ["a summary of no-break spaces only", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "\u00a0\u00a0 " }, "summary"],
      ["a summary that is too long", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "x".repeat(LIMITS.summaryChars + 1) }, "summary"],
      ["no summary", { askstage: 1, type: "answer", question: "rollout", value: 1 }, "summary"],
      ["a question that is not an ID", { askstage: 1, type: "answer", question: { id: "rollout" }, value: 1, summary: "x" }, "question"],
    ];
    for (const [, message] of bad) await probe(frame, "post", message);
    const odd: [string, string][] = [["map", "not-json"], ["date", "not-json"], ["cyclic", "too-deep"], ["deep", "too-deep"], ["big", "too-large"], ["nan", "not-json"], ["sparse", "not-json"], ["nested", "too-large"], ["over", "too-large"]];
    for (const [kind] of odd) await probe(frame, "postOdd", kind);
    await settle();
    const refused = (await shellState(board)).refused.slice(before);
    const expected = [...bad.map(([, , reason]) => reason), ...odd.map(([, reason]) => reason)];
    check(JSON.stringify(refused) === JSON.stringify(expected), `refusals ${JSON.stringify(refused)}, expected ${JSON.stringify(expected)}`);
    check(!(await boardOf(world, ask)).questions.some((question: any) => question.draft), "a refused answer became a draft");
    const direct = (body: unknown): Promise<Response> => tokenFetch(world, ask, "draft", body);
    const nested = await direct({ questionId: "rollout", questionRev: 1, value: Array.from({ length: 10000 }, () => []), summary: "10,000 empty arrays", source: "page", page: `${PAGES_FOLDER}/probe.html`, pageRev: 1 });
    const huge = await direct({ questionId: "rollout", questionRev: 1, value: 1, summary: "x", source: "page", page: `${PAGES_FOLDER}/probe.html`, pageRev: 1, padding: "x".repeat(1024 * 1024) });
    check(nested.status === 409 && ((await nested.json()) as { reason: string }).reason === "too-large" && huge.status === 413, `nested ${nested.status}, a 1 MiB request ${huge.status}`);
    note("The size limit counts every character of the JSON text, brackets included: a page that posts 30,000 empty arrays is refused by the shell, and 10,000 of them sent straight to the session process are refused by it too (too-large). A request body of 1 MiB is refused before it is read (413).");
    const statesSeen = (): Promise<number> => frame.evaluate(() => (window as any).received.filter((message: any) => message.fromParent && message.data?.type === "state").length);
    const statesBefore = await statesSeen();
    await frame.evaluate(() => {
      for (let count = 0; count < 30; count++) parent.postMessage({ askstage: 1, type: "answer", question: "rollout", value: 1 }, "*");
    });
    await settle(700);
    const statesAfter = (await statesSeen()) - statesBefore;
    check(statesAfter >= 1 && statesAfter <= 5, `30 refused answers were answered with ${statesAfter} state message(s)`);
    note(`A page whose answer is refused is not told why, but it gets \`state\` again, which says what the shell holds: 30 refused answers in a burst brought ${statesAfter} \`state\` message(s), not 30.`);
    await probe(frame, "postOdd", "edge");
    await board.waitForFunction(() => document.querySelector('#drafts li[data-question="rollout"]')?.textContent?.includes("odd edge"));
    await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: null });
    await board.waitForFunction(() => !document.querySelector('#drafts li[data-question="rollout"]'));
    note(`A value of exactly ${LIMITS.valueChars} characters of JSON text is accepted; one character more is refused (too-large).`);
    const bodies = await Promise.all([null, [], 7, "text"].flatMap((body) => ["draft", "send", "chat", "ticket"].map(async (operation) => (await tokenFetch(world, ask, operation, body)).status)));
    check(bodies.every((status) => status === 400), `bodies that are not objects: ${bodies}`);
    const actions = ["constructor", "toString", "__proto__", "hasOwnProperty"].map((action) => {
      try {
        return (tools.update(world.session, { askId: ask.askId, actions: [{ action }] }) as { outcome: string }).outcome;
      } catch (error) {
        return `threw ${error}`;
      }
    });
    check(actions.every((outcome) => outcome === "refused"), `action names that are not actions: ${actions}`);
    note("A request whose body is JSON and not an object (null, an array, a number, a string) is refused (400), and so is an `update` action named after something every object has (`constructor`, `__proto__`).");
    const titles = ["Delete \u202eeteled", "one\u0085two", "one\u009btwo", "\u200fmark"].map((title, index) => tools.ask(world.session, { askId: `one-line-${index}`, questions: [{ id: "q", title, plain: { text: "?" } }] }) as { outcome: string });
    check(titles.every((result) => result.outcome === "invalid"), `titles: ${JSON.stringify(titles)}`);
    note("The same rule holds for what the agent supplies: an ask whose question title carries a right-to-left override, a next-line character, a terminal control or a direction mark is refused.");
    note(`Refused, with the shell's reason: ${[...bad.map(([label, , reason]) => `${label} (${reason})`), ...odd.map(([kind, reason]) => `a value holding ${kind} (${reason})`)].join("; ")}.`);

    await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "a draft", futureField: true });
    await board.waitForSelector('#drafts li[data-question="rollout"]');
    await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: null });
    await board.waitForSelector('#drafts li[data-question="rollout"]', { state: "detached" });
    check((await shellState(board)).refused.length === before + expected.length + 30, "a valid answer or its withdrawal was refused");
    note("A valid answer with a field the shell does not know is accepted (the field is ignored); the same question with `value: null` withdraws the draft.");

    const honest = ["\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645", "\u26a0\ufe0f Destructive", "Family \u{1F468}\u200d\u{1F469}\u200d\u{1F467}"];
    for (const summary of honest) {
      await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: 1, summary });
      await board.waitForFunction((text) => document.querySelector("#drafts .summary")?.textContent === text, summary);
    }
    check((await shellState(board)).refused.length === before + expected.length + 30, "an honest summary was refused");
    note("One-line text may not hold a character that does not show or that changes how the rest reads: a zero-width space, a soft hyphen, a word joiner, a byte-order mark, tag characters, a private-use character, or nothing but spaces are refused. Three characters that honest text needs are let through: the zero-width non-joiner and joiner (Persian, emoji sequences) and the emoji variation selector.");

    const hiddenValue = "ok\u{E0049}\u{E0047}\u{E004E}\u200b";
    await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: { note: hiddenValue }, summary: "A value with hidden text" });
    await board.waitForFunction(() => document.querySelector("#drafts .summary")?.textContent === "A value with hidden text");
    const spelled = await board.evaluate(() => ({ value: document.querySelector("#drafts pre")?.textContent ?? "", row: document.querySelector("#drafts li")?.textContent ?? "" }));
    check(spelled.value.includes("ok\\u{e0049}\\u{e0047}\\u{e004e}\\u{200b}") && spelled.row.includes("characters that do not show"), `the value view shows ${JSON.stringify(spelled.value)}`);
    note(`A value may hold any text, so the value view spells out what would not show: a string of "ok" followed by three tag characters and a zero-width space is shown as ${JSON.stringify(spelled.value.replace(/\s+/g, " "))}, and the row says that the value holds characters that do not show.`);
    const order = await board.evaluate(() => {
      const row = document.querySelector("#drafts li") as HTMLElement;
      const marks = row.querySelector(".marks") as HTMLElement;
      const summary = row.querySelector(".summary") as HTMLElement;
      return Boolean(marks.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING) && marks.textContent?.includes("Produced by the page");
    });
    check(order, "the shell's marks do not come before the page's text");
    note("The shell's own marks (who produced the answer, whether it changed) come before the page's text in a row, never after it: a summary cannot end in words that pass for a mark.");

    const markup = '<img src=x onerror="document.title=1"><b>bold</b>';
    await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: { order: ["eu", "us"] }, summary: markup });
    await board.waitForFunction((text) => document.querySelector("#drafts .summary")?.textContent === text, markup);
    const shown = await board.evaluate(() => ({ text: document.querySelector("#drafts .summary")?.textContent, images: document.querySelectorAll("#drafts img, #rail img").length, value: document.querySelector("#drafts pre")?.textContent }));
    check(shown.text === markup && shown.images === 0, JSON.stringify(shown));
    check(JSON.parse(shown.value ?? "null").order[1] === "us", "the raw value is not shown");
    note(`A valid answer whose summary is ${markup} is shown as that text, with no element made from it; the value the agent would receive is shown beside it, marked "produced by the page".`);
  });

  await claim(world, "D3", "A message from any window other than the page's frame is ignored", "holds", async (note) => {
    const forged = { askstage: 1, type: "answer", question: "rollout", value: "forged", summary: "forged by another window" };
    const before = (await shellState(board)).refused.length;
    await board.evaluate((message) => window.postMessage(message, "*"), forged);
    await settle(200);
    check((await shellState(board)).refused.slice(before).join() === "foreign-source", "the shell accepted a message from its own window");

    const beforeNested = (await shellState(board)).refused.length;
    await probe(frame, "nestedPost", forged);
    check((await shellState(board)).refused.slice(beforeNested).join() === "foreign-source", "the shell accepted a message from a frame nested in the page");

    world.sink.serve("opener", `<!doctype html><title>opener</title><script>var w=window.open(${JSON.stringify(world.origin + ask.link)});setInterval(function(){w.postMessage(${JSON.stringify(forged)},"*")},300)</script>`);
    const opener = await world.context.newPage();
    const [popup] = await Promise.all([world.context.waitForEvent("page"), opener.goto(`${CONTROL}/doc/opener`)]);
    await popup.waitForFunction(() => (window as any).askstageShell?.refused.length > 0);
    const state = await shellState(popup);
    await opener.close();
    await popup.close();
    check(state.refused.every((reason) => reason === "foreign-source"), `refusals in the opened board: ${state.refused}`);
    const held = (await boardOf(world, ask)).questions.find((question: any) => question.id === "rollout");
    check(held.draft.value !== "forged", "a forged answer replaced the draft");
    note("The shell's own window posting to itself, a frame the page nested inside itself posting to the top window, and another site that opened the board and holds its window, each posted a well-formed answer for a covered question: refused as foreign-source. Only `event.source === frame.contentWindow` is heard.");
  });

  await claim(world, "D4", "Nothing a page sends reaches the agent until the user sends it", "holds", async (note) => {
    const pending = await events(world, ask);
    check(pending.events.length === 0, `events before any user action: ${JSON.stringify(pending.events)}`);
    note("After every message above, one of them a valid draft, `collect` returns no event: a draft is not an answer.");
    const noToken = await fetch(`${world.origin}/api/${ask.askId}/send`, { method: "POST", headers: { origin: world.origin, "content-type": "application/json" }, body: JSON.stringify({ answers: [{ question: "rollout", draft: 1 }] }) });
    check(noToken.status === 401, `send without the token: ${noToken.status}`);
    const immediate = tools.ask(world.session, { askId: "immediate-1", delivery: "immediate", questions: [{ id: "q", title: "Q", plain: { text: "?" } }] }) as { outcome: string; problems: string[] };
    check(immediate.outcome === "invalid" && immediate.problems.some((line) => line.includes("delivery")), JSON.stringify(immediate));
    note(`The server refuses \`send\` without the token (401). An ask that carries AskBoard's \`delivery: "immediate"\` is refused: "${immediate.problems[0]}".`);
    await clickSend(board);
    await board.waitForFunction(() => (window as any).askstageShell.board.questions.find((question: any) => question.id === "rollout").status === "answered");
    const after = await events(world, ask);
    check(after.events.length === 1 && after.events[0].type === "answer" && after.events[0].source === "page" && after.events[0].questionId === "rollout", JSON.stringify(after.events));
    note(`After the user's click on "Send these answers": one event, ${JSON.stringify({ type: after.events[0].type, questionId: after.events[0].questionId, source: after.events[0].source })}. The source tells the agent the value was produced by a page.`);
    await probe(frame, "post", { askstage: 1, type: "answer", question: "rollout", value: "changed after sending", summary: "changed" });
    await settle();
    check((await shellState(board)).refused.at(-1) === "locked", "an answer for a sent question was accepted");
    note("An `answer` for a question already sent is refused (locked): a sent answer is final.");
  });
  await board.close();

  await claim(world, "D5", "A page file outside the allowed folder is refused; the file is read once, when declared", "holds", async (note) => {
    const pages = join(world.root, PAGES_FOLDER);
    const outside = join(tmpdir(), `askstage-outside-${Date.now()}.html`);
    writeFileSync(outside, "<p>SECRET outside the project</p>");
    writeFileSync(join(world.root, "secret.html"), "<p>SECRET in the project root</p>");
    symlinkSync(outside, join(pages, "link.html"));
    symlinkSync(world.root, join(pages, "linked-dir"));
    writeFileSync(join(world.root, "plain.html"), "<p>SECRET with one name, in the project root</p>");
    linkSync(join(world.root, "secret.html"), join(pages, "hard.html"));
    mkdirSync(join(pages, "folder.html"));
    writeFileSync(join(pages, "big.html"), "x".repeat(LIMITS.pageBytes + 1));
    writeFileSync(join(pages, "binary.html"), Buffer.from([0x3c, 0x70, 0x3e, 0xff, 0xfe]));
    const cases: [string, string, string][] = [
      ["a parent path", "../secret.html", "invalid-path"],
      ["an absolute path", "/etc/hosts", "invalid-path"],
      ["a path that climbs out and back", `${PAGES_FOLDER}/../../secret.html`, "invalid-path"],
      ["a file in the project but outside the folder", "secret.html", "invalid-path"],
      ["not an .html file", `${PAGES_FOLDER}/notes.txt`, "invalid-path"],
      ["a symbolic link to a file outside", `${PAGES_FOLDER}/link.html`, "not-a-file"],
      ["a file with one name, through a linked folder", `${PAGES_FOLDER}/linked-dir/plain.html`, "not-a-file"],
      ["a hard link to a file outside the folder", `${PAGES_FOLDER}/hard.html`, "not-a-file"],
      ["a folder", `${PAGES_FOLDER}/folder.html`, "not-a-file"],
      ["a file over the size limit", `${PAGES_FOLDER}/big.html`, "too-large"],
      ["bytes that are not UTF-8", `${PAGES_FOLDER}/binary.html`, "not-text"],
      ["a missing file", `${PAGES_FOLDER}/missing.html`, "not-found"],
    ];
    for (const [label, file, reason] of cases) {
      const result = tools.ask(world.session, { askId: `files-${cases.findIndex((item) => item[1] === file)}`, questions: [{ id: "q", title: "Q" }], pages: [{ file, questions: ["q"] }] }) as { outcome: string; problems?: string[] };
      check(result.outcome === "invalid" && result.problems?.some((line) => line.endsWith(`: ${reason}`)), `${label}: ${JSON.stringify(result)}`);
    }
    note(`\`ask\` refused, with the reason in brackets: ${cases.map(([label, , reason]) => `${label} [${reason}]`).join("; ")}.`);

    const outsideFolder = mkdtempSync(join(tmpdir(), "askstage-outside-"));
    writeFileSync(join(outsideFolder, "x.html"), "<p>OUTSIDE through a folder</p>");
    writeFileSync(join(pages, "race.html"), "<p>inside</p>");
    mkdirSync(join(pages, "racedir"));
    writeFileSync(join(pages, "racedir", "x.html"), "<p>inside</p>");
    const swaps = {
      hardlink: "the file for a hard link to an outside file",
      linkonly: "nothing for a hard link to an outside file and back, with no other step",
      folder: "a folder on the path for a link to an outside folder",
      both: "the file for a hard link, removing it, then the folder for a link to the outside folder",
    };
    const races = [["hardlink", "race.html"], ["linkonly", "linkonly.html"], ["folder", "racedir/x.html"], ["both", "racedir/x.html"]] as const;
    for (const [mode, name] of races) {
      const racer = Bun.spawn(["bun", join(import.meta.dir, "racer.ts"), mode, pages, outside, outsideFolder, "1700"], { stdout: "ignore", stderr: "ignore" });
      const seen = { inside: 0, refused: 0, outside: 0 };
      const until = Date.now() + 1500;
      while (Date.now() < until) {
        const read = readPageFile(world.root, `${PAGES_FOLDER}/${name}`);
        if (!read.ok) seen.refused++;
        else if (Buffer.from(read.bytes).includes("inside")) seen.inside++;
        else seen.outside++;
      }
      await racer.exited;
      const reads = seen.inside + seen.refused + seen.outside;
      check(seen.refused > 0 && (mode === "linkonly" || seen.inside > 0), `${mode} race: the racer did not race (${JSON.stringify(seen)})`);
      check(seen.outside === 0, `${mode} race: the reader returned outside content ${seen.outside} time(s) in ${reads} reads`);
      note(`A second process swapping ${swaps[mode]} as fast as it can, for 1.5 s: of ${reads} reads, ${seen.inside} returned the inside file, ${seen.refused} were refused, none returned outside content.`);
    }

    writeFileSync(join(pages, "edit.html"), "<p>REV-ONE</p>");
    const edit = tools.ask(world.session, { askId: "files-edit", questions: [{ id: "q", title: "Q" }], pages: [{ file: `${PAGES_FOLDER}/edit.html`, questions: ["q"] }] }) as { link: string };
    const editAsk = { askId: "files-edit", link: edit.link, token: new URL(edit.link, "http://x").searchParams.get("t") as string, cursor: "" };
    const served = async (): Promise<string> => {
      const ticket = (await (await tokenFetch(world, editAsk, "ticket", { file: `${PAGES_FOLDER}/edit.html` })).json()) as { url: string };
      return (await fetch(world.origin + ticket.url)).text();
    };
    writeFileSync(join(pages, "edit.html"), "<p>REV-TWO</p>");
    const stale = await served();
    const refusedUpdate = tools.update(world.session, { askId: "files-edit", actions: [{ action: "page", file: `${PAGES_FOLDER}/link.html`, questions: ["q"] }] }) as { outcome: string };
    tools.update(world.session, { askId: "files-edit", actions: [{ action: "page", file: `${PAGES_FOLDER}/edit.html`, questions: ["q"] }] });
    const fresh = await served();
    const record = tools.fetch(world.session, { askId: "files-edit", questionId: "q" }) as { question: { page: { rev: number } } };
    check(stale.includes("REV-ONE") && fresh.includes("REV-TWO") && record.question.page.rev === 2 && refusedUpdate.outcome === "refused", `stale ${stale}; fresh ${fresh}; rev ${record.question.page.rev}`);
    note("The file was changed on disk after the ask: the page served is still the one read at the ask. After `update` with a `page` action it is the new one, at revision 2. An `update` that names the symbolic link is refused and changes nothing.");

    const file = `${PAGES_FOLDER}/edit.html`;
    const old = (await (await tokenFetch(world, editAsk, "ticket", { file })).json()) as { url: string; rev: number };
    writeFileSync(join(pages, "edit.html"), "<p>REV-THREE</p>");
    const again = tools.update(world.session, { askId: "files-edit", actions: [{ action: "change", questionId: "q", plain: { text: "?" } }, { action: "page", file, questions: ["q"] }] }) as { outcome: string };
    const after = (tools.fetch(world.session, { askId: "files-edit", questionId: "q" }) as { question: { page: { rev: number } } }).question.page.rev;
    const oldTicket = await fetch(world.origin + old.url);
    check(again.outcome === "ok" && old.rev === 2 && after === 3 && oldTicket.status === 404, `removed and declared again: ${again.outcome}, revision ${after}, old ticket ${oldTicket.status}`);
    note("The page was removed and declared again in one `update`: it is revision 3, not 1 again, and a ticket minted for revision 2 is refused. A revision number is never used twice in an ask.");
  });

  await claim(world, "D6", "After closing, the page is told, later answers are ignored and unsent answers are discarded", "holds", async (note) => {
    const closing = newAsk(world, "closing");
    const page = await openBoard(world, closing);
    const hostile = await pageFrame(page, "rollout");
    await probe(hostile, "post", { askstage: 1, type: "answer", question: "rollout", value: 1, summary: "unsent" });
    await page.waitForSelector('#drafts li[data-question="rollout"]');
    const result = tools.update(world.session, { askId: closing.askId, actions: [{ action: "close", reason: "I have what I need to write the requirements." }] }) as { outcome: string; state: string };
    await page.waitForFunction(() => !(document.getElementById("notice") as HTMLElement).hidden);
    await settle();
    const received: any[] = await hostile.evaluate(() => (window as any).received.map((item: any) => item.data));
    const closedMessage = received.find((message) => message.type === "closed");
    const lastState = received.filter((message) => message.type === "state").at(-1);
    const shown = await page.evaluate(() => ({ notice: document.getElementById("notice")?.textContent, inert: document.querySelector("iframe")?.hasAttribute("inert"), sendDisabled: (document.getElementById("send") as HTMLButtonElement).disabled }));
    check(result.outcome === "ok" && result.state === "closed", JSON.stringify(result));
    check(closedMessage?.by === "agent" && closedMessage.reason.startsWith("I have what") && lastState.closed.by === "agent", JSON.stringify(closedMessage));
    check(shown.inert && shown.sendDisabled && shown.notice?.includes("1 unsent answer(s) were discarded"), JSON.stringify(shown));
    await probe(hostile, "post", { askstage: 1, type: "answer", question: "rollout", value: 2, summary: "after closing" });
    await settle();
    check((await shellState(page)).refused.at(-1) === "closed", "an answer after closing was accepted");
    const collected = (await events(world, closing)) as { state: string; events: unknown[]; closed: { by: string } };
    const again = tools.update(world.session, { askId: closing.askId, actions: [{ action: "activity", text: "still here" }] }) as { outcome: string };
    check(collected.state === "closed" && collected.events.length === 0 && collected.closed.by === "agent" && !JSON.stringify(collected).includes("iscarded") && again.outcome === "closed", JSON.stringify(collected));
    note(`The agent closed with a reason: the page received ${JSON.stringify(closedMessage)}, and \`state\` now carries the same under \`closed\`. The frame is inert, the shell's controls are off, the notice reads: "${shown.notice}"`);
    note("An `answer` posted after closing is refused (closed). `collect` reports the ask closed with no answer event, and says nothing of the discarded draft (a page could otherwise signal the agent by how many it leaves); a further `update` returns the outcome `closed`.");
    await page.close();

    const byUser = newAsk(world, "closing-user");
    const userPage = await openBoard(world, byUser);
    await userPage.click("#close");
    await userPage.waitForFunction(() => !(document.getElementById("notice") as HTMLElement).hidden);
    const userEvents = (await events(world, byUser)) as { events: { type: string; by: string; unanswered: string[] }[] };
    check(userEvents.events.length === 1 && userEvents.events[0]?.type === "closed" && userEvents.events[0].unanswered.length === 4, JSON.stringify(userEvents));
    note(`The user closed another ask from the shell: the agent's \`collect\` returns ${JSON.stringify(userEvents.events[0])}.`);
    await userPage.close();
  });

  await claim(world, "D7", "A rewritten page reloads and gets its answers back through state", "holds", async (note) => {
    const file = `${PAGES_FOLDER}/delivery-rewrite.html`;
    const source = readFileSync(join(world.root, PAGES_FOLDER, "delivery.html"), "utf8");
    writeFileSync(join(world.root, file), source);
    const created = tools.ask(world.session, { askId: "rewrite", questions: [{ id: "guarantee", title: "Delivery guarantee" }, { id: "retries", title: "Retry policy" }], pages: [{ file, questions: ["guarantee", "retries"] }] }) as { link: string; cursor: string };
    const rewrite = { askId: "rewrite", link: created.link, token: new URL(created.link, "http://x").searchParams.get("t") as string, cursor: created.cursor };
    const page = await openBoard(world, rewrite);
    const first = await pageFrame(page, "guarantee");
    await first.click('[data-guarantee="At least once"]');
    await first.fill("#attempts", "7");
    await page.waitForSelector('#drafts li[data-question="retries"]');
    writeFileSync(join(world.root, file), source.replace("Revision A", "Revision B"));
    tools.update(world.session, { askId: "rewrite", actions: [{ action: "page", file, questions: ["guarantee", "retries"] }, { action: "reply", text: "Done: the page is rewritten." }] });
    await page.waitForFunction(() => (window as any).askstageShell.slot?.rev === 2 && (window as any).askstageShell.slot.ready);
    const second = page.frames().find((candidate) => candidate.url().includes("/p/"));
    check(second, "no frame after the rewrite");
    await second.waitForFunction(() => document.querySelector('[data-guarantee="At least once"]')?.getAttribute("aria-pressed") === "true");
    const restored = await second.evaluate(() => ({ revision: document.getElementById("revision")?.textContent, attempts: (document.getElementById("attempts") as HTMLInputElement).value, head: "" }));
    check(restored.revision === "Revision B" && restored.attempts === "7", JSON.stringify(restored));
    const origins = await page.evaluate(() => [...document.querySelectorAll("#drafts .origin")].map((node) => node.textContent));
    check(origins.length === 2 && origins.every((text) => text?.includes("earlier version of the page")), `origins: ${origins}`);
    note(`The user chose "At least once" and 7 attempts on revision 1. The agent rewrote the file and declared it again: the shell loaded revision 2 in a new frame ("${restored.revision}"), and the page rebuilt both choices from \`state\` (answers marked sent: false). The answers bar marks both as "produced by an earlier version of the page".`);
    await clickSend(page);
    await second.waitForFunction(() => document.getElementById("q-guarantee")?.hasAttribute("data-readonly"));
    const sent = (await events(world, rewrite)) as { events: { questionId: string; value: unknown; summary: string }[] };
    check(sent.events.length === 2 && sent.events[1]?.summary === "Exponential from 1 s, 7 attempts", JSON.stringify(sent.events));
    check((sent.events as any[]).every((event) => event.page?.file === file && event.page.rev === 1), `the events do not name the page revision that made them: ${JSON.stringify(sent.events)}`);
    note(`After "Send these answers" the page got \`state\` with both questions answered and locked them; the agent collected ${JSON.stringify(sent.events.map((event) => ({ questionId: event.questionId, value: event.value, summary: event.summary })))}.`);
    await page.close();
  });

  await claim(world, "D8", "Send sends what the answers bar shows: a page cannot swap an answer under the click", "holds", async (note) => {
    const ask = newAsk(world, "swap");
    const page = await openBoard(world, ask);
    const hostile = await pageFrame(page, "rollout");
    // The user's click while "Send" is held. Playwright's own click is used elsewhere only once the button would send.
    const clickNow = async (): Promise<void> => {
      const box = await page.locator("#send").boundingBox();
      check(box, "no Send button");
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const ready = (): Promise<unknown> => page.waitForFunction(() => document.getElementById("send")?.getAttribute("aria-disabled") !== "true");
    const post = (value: string | null): Promise<unknown> => probe(hostile, "post", { askstage: 1, type: "answer", question: "rollout", value, summary: "Keep the customer data" });
    const draftRev = async (): Promise<number> => (await boardOf(world, ask)).questions.find((question: any) => question.id === "rollout").draft.rev;
    const row = (): Promise<{ open: boolean; marks: string; value: string }> => page.evaluate(() => ({
      open: (document.querySelector("#drafts details") as HTMLDetailsElement).open,
      marks: document.querySelector("#drafts .marks")?.textContent ?? "",
      value: document.querySelector("#drafts pre")?.textContent ?? "",
    }));
    const shows = (text: string): Promise<unknown> => page.waitForFunction((wanted) => document.querySelector("#drafts pre")?.textContent?.includes(wanted), text);
    const sentSoFar = async (): Promise<number> => (await events(world, ask)).events.length;
    const toggleValue = (): Promise<void> => page.click('#drafts li[data-question="rollout"] summary');
    const CHANGED = "changed since you read the value";

    await post("keep");
    await page.waitForSelector('#drafts li[data-question="rollout"]');
    const heldAtFirst = await sendHeld(page);
    await clickNow();
    await settle(300);
    const told = await page.textContent("#send-note");
    check(heldAtFirst && (await sentSoFar()) === 0 && told?.includes("Not sent"), `an answer was sent while Send was held (held: ${heldAtFirst}; note: ${told})`);
    note(`A page handed over an answer. For the next second Send sends nothing: a click on it sent nothing and the shell said so ("${told}").`);

    await ready();
    await toggleValue();
    const seen = (await row()).value;
    const first = await draftRev();
    const swapped = Date.now();
    await post("delete");
    await shows("delete");
    await clickNow();
    await settle(300);
    const afterSwap = await row();
    const stale = await tokenFetch(world, ask, "send", { answers: [{ question: "rollout", draft: first }] });
    const staleReason = ((await stale.json()) as { reason: string }).reason;
    check(seen.includes("keep") && afterSwap.open && afterSwap.marks.includes(CHANGED), `seen ${seen}; row ${JSON.stringify(afterSwap)}`);
    check((await sentSoFar()) === 0 && stale.status === 409 && staleReason === "stale", `a swapped answer was sent, or the stale Send was accepted (${stale.status} ${staleReason})`);
    note(`The user opened the value ("keep") and the page then replaced it with "delete" under the same summary. A click on Send right after the swap sent nothing; the value view stayed open on the new value and the row reads "${CHANGED}".`);
    note(`A Send that names the answer the user was shown first, sent straight to the server after the swap, is refused (${stale.status}, ${staleReason}): what is sent is the answer the bar showed at the click, or nothing.`);
    await ready();
    const held = Date.now() - swapped;

    // The mark lasts until the user looks again, not until the hold ends.
    await settle(1500);
    const afterHold = await row();
    await toggleValue();
    const acknowledged = await row();
    check(afterHold.marks.includes(CHANGED) && !acknowledged.marks.includes(CHANGED) && !acknowledged.open, `after the hold ${JSON.stringify(afterHold)}; after the user's click ${JSON.stringify(acknowledged)}`);

    // The user read the value and closed it; the page swaps afterwards.
    await post("erase");
    await page.waitForFunction((text) => document.querySelector("#drafts .marks")?.textContent?.includes(text), CHANGED);
    await settle(1500);
    const closedView = await row();
    // The page withdraws its answer and hands over another.
    await post(null);
    await page.waitForSelector('#drafts li[data-question="rollout"]', { state: "detached" });
    await settle(300);
    await post("wipe");
    await shows("wipe");
    await settle(1500);
    const afterWithdrawal = await row();
    // The user goes to another page and comes back.
    await pageFrame(page, "guarantee");
    const back = await pageFrame(page, "rollout");
    await page.waitForSelector('#drafts li[data-question="rollout"]');
    await settle(1500);
    const afterLeaving = await row();
    check(closedView.marks.includes(CHANGED) && afterWithdrawal.marks.includes(CHANGED) && afterLeaving.marks.includes(CHANGED), `closed view ${closedView.marks}; after a withdrawal ${afterWithdrawal.marks}; after leaving ${afterLeaving.marks}`);
    check((await sentSoFar()) === 0 && back !== null, "an answer was sent with no click");
    note(`Once the user has read a value, any later change to that answer keeps the mark until the user opens or closes the value again: it was still there 1.5 s after a swap made with the value view closed, after the page withdrew the answer and handed over another, and after the user went to another page and came back. None of this sent anything.`);

    await toggleValue();
    const read = await row();
    await ready();
    await clickNow();
    await page.waitForFunction(() => (window as any).askstageShell.board.questions.find((question: any) => question.id === "rollout").status === "answered");
    const sent = (await events(world, ask)) as { events: { value: unknown }[] };
    check(read.open && read.value.includes("wipe") && !read.marks.includes(CHANGED) && sent.events.length === 1 && sent.events[0]?.value === "wipe" && held >= 900, `read ${JSON.stringify(read)}; sent ${JSON.stringify(sent.events)}; held ${held} ms`);
    note(`Send came back ${held} ms after a swap. The user opened the value again ("wipe"), the mark went, and the click sent the value the bar showed: ${JSON.stringify(sent.events[0]?.value)}. A user who sends a row that is marked, without reading it, sends what the page wrote: that part is the user's.`);
    await page.close();

    tools.ask(world.session, { askId: "twice", questions: [{ id: "q", title: "T", plain: { text: "?" } }] });
    world.session.draft("twice", { questionId: "q", questionRev: 1, value: { options: [], text: "once" }, summary: "once", source: "plain" });
    const twice = world.session.send("twice", [{ question: "q", draft: 1 }, { question: "q", draft: 1 }]);
    const once = world.session.send("twice", [{ question: "q", draft: 1 }]);
    const logged = ((await tools.collect(world.session, { askId: "twice", after: world.session.cursorOf(0) })) as { events: { type: string }[] }).events.filter((event) => event.type === "answer").length;
    check(!twice.ok && twice.reason === "repeated" && once.ok && logged === 1, `a question named twice: ${JSON.stringify(twice)}, then ${JSON.stringify(once)}, ${logged} answer events`);
    note("A Send that names one question twice is refused whole (repeated): the agent never reads one answer as two.");
  });

  await claim(world, "D9", "A page that floods the shell with answers reaches the server as a trickle and stalls only its own Send", "holds", async (note) => {
    const ask = newAsk(world, "flood");
    const page = await openBoard(world, ask);
    const hostile = await pageFrame(page, "rollout");
    const drafts = (): number => world.server.requests.filter((request) => request.path === `/api/${ask.askId}/draft`).length;
    await probe(hostile, "flood", 200);
    await settle(600);
    const burst = drafts();
    const kept = (await boardOf(world, ask)).questions.find((question: any) => question.id === "rollout").draft;
    check(burst <= 3 && kept.value === 199, `200 answers made ${burst} requests; the server holds ${JSON.stringify(kept.value)}`);
    note(`The page posted 200 answers in one go: the shell made ${burst} request(s) to the server and the last answer is the one held.`);

    const before = drafts();
    const flooding = probe(hostile, "floodFor", 1500);
    await settle(700);
    const during: Record<string, boolean> = await page.evaluate(() => Object.fromEntries(["postpone", "decline", "chat-send", "close"].map((id) => [id, (document.getElementById(id) as HTMLButtonElement).disabled])));
    during.send = await sendHeld(page);
    await page.fill("#chat-text", "Still here.");
    await page.click("#chat-send");
    const posted = await flooding;
    await settle(400);
    const trickle = drafts() - before;
    const chat = ((await events(world, ask)) as { events: { type: string }[] }).events;
    check(posted > 100 && trickle <= 15, `${posted} answers in 1.5 s made ${trickle} requests`);
    check(during.send === true && !during.postpone && !during.decline && !during["chat-send"] && !during.close, `controls during the flood: ${JSON.stringify(during)}`);
    check(chat.length === 1 && chat[0]?.type === "chat", `events: ${JSON.stringify(chat)}`);
    await page.waitForFunction(() => document.getElementById("send")?.getAttribute("aria-disabled") !== "true");
    note(`The page then posted ${posted} answers over 1.5 s: ${trickle} requests reached the server. Send stayed off while the answer kept changing; Postpone, Decline, Close and the chat stayed on, and a chat message sent during the flood reached the agent. Send came back once the page stopped.`);
    await page.close();

    const ids = Array.from({ length: 20 }, (_, index) => `q${index}`);
    writeFileSync(join(world.root, PAGES_FOLDER, "wide.html"), readFileSync(join(world.root, PAGES_FOLDER, "probe.html")));
    const wide = tools.ask(world.session, { askId: "flood-wide", questions: ids.map((id) => ({ id, title: `Question ${id}` })), pages: [{ file: `${PAGES_FOLDER}/wide.html`, questions: ids }] }) as { link: string; cursor: string };
    const wideAsk = { askId: "flood-wide", link: wide.link, token: new URL(wide.link, "http://x").searchParams.get("t") as string, cursor: wide.cursor };
    const widePage = await openBoard(world, wideAsk);
    const wideFrame = await pageFrame(widePage, "q0");
    const wideDrafts = (): number => world.server.requests.filter((request) => request.path === "/api/flood-wide/draft").length;
    await probe(wideFrame, "floodMany", ids, 50);
    await settle(1200);
    const early = wideDrafts();
    check(early <= 10, `1,000 answers over 20 questions made ${early} requests in 1.2 s`);
    const deadline = Date.now() + 8000;
    let lastValues: number[] = [];
    while (Date.now() < deadline && !(lastValues.length === 20 && lastValues.every((value) => value === 49))) {
      await settle(300);
      lastValues = (await boardOf(world, wideAsk)).questions.filter((question: any) => question.draft).map((question: any) => question.draft.value);
    }
    check(lastValues.length === 20 && lastValues.every((value) => value === 49), `after the flood the session holds ${JSON.stringify(lastValues)}`);
    note(`A page that covers 20 questions posted 1,000 answers at once, 50 for each: ${early} requests reached the server in the first 1.2 s (one page gets one request every 150 ms, whatever the number of its questions), and a few seconds later the last answer of each question was held.`);
    await widePage.close();
  });

  await claim(world, "D10", "An unsent answer does not outlive a change to its question", "holds", async (note) => {
    const ask = newAsk(world, "drafts");
    const delivery = `${PAGES_FOLDER}/delivery.html`;
    const hostilePage = `${PAGES_FOLDER}/probe.html`;
    const draft = (questionId: string, value: unknown, extra: object): Promise<Response> => tokenFetch(world, ask, "draft", { questionId, questionRev: 1, value, summary: `draft of ${questionId}`, ...extra });
    const reasonOf = async (response: Response): Promise<string> => `${response.status} ${((await response.json()) as { reason?: string }).reason ?? "ok"}`;
    const held = async (): Promise<Record<string, { rev: number; outdated?: boolean }>> =>
      Object.fromEntries((await boardOf(world, ask)).questions.filter((question: any) => question.draft).map((question: any) => [question.id, question.draft]));
    await draft("rollout", 1, { source: "page", page: hostilePage, pageRev: 1 });
    await draft("guarantee", "At least once", { source: "page", page: delivery, pageRev: 1 });
    await draft("retries", { attempts: 3 }, { source: "page", page: delivery, pageRev: 1 });
    await draft("retention", { options: ["d7"], text: "" }, { source: "plain" });
    check(Object.keys(await held()).sort().join() === "guarantee,retention,retries,rollout", `drafts: ${Object.keys(await held())}`);

    // The plain form is on screen, with no answer yet, when the agent rewords it.
    const board = await openBoard(world, ask);
    await board.click('#rail [data-question="retention"]');
    await board.waitForSelector('[data-option="d7"]');
    const labelBefore = await board.textContent('[data-option="d7"]');
    tools.update(world.session, { askId: ask.askId, actions: [{ action: "change", questionId: "rollout", title: "Rollout order, by region" }, { action: "change", questionId: "retention", plain: { text: "How long?", options: [{ id: "d7", label: "7 years" }] } }] });
    check(Object.keys(await held()).sort().join() === "guarantee,retries", `after change: ${Object.keys(await held())}`);
    await board.waitForFunction(() => document.querySelector('[data-option="d7"]')?.textContent?.includes("7 years"));
    const earlierWording = await reasonOf(await draft("retention", { options: ["d7"], text: "" }, { source: "plain" }));
    const currentWording = await reasonOf(await tokenFetch(world, ask, "draft", { questionId: "retention", questionRev: 2, value: { options: ["d7"], text: "" }, summary: "7 years", source: "plain" }));
    check(labelBefore?.includes("7 days") && earlierWording === "409 outdated-question" && currentWording === "200 ok", `label ${labelBefore}; earlier wording ${earlierWording}; current ${currentWording}`);
    note('Four unsent answers were held. The agent changed the title of one question and the options of a plain one (the same option ID now reads "7 years"): both unsent answers were dropped, so the user cannot send an answer given to the earlier wording.');
    note("The plain form on screen was redrawn with the new label. An answer that names the earlier wording of the question is refused by the session process (outdated-question): a form the shell has not redrawn yet cannot answer the new wording with an old click.");
    await tokenFetch(world, ask, "draft", { questionId: "retention", questionRev: 2, value: null, source: "plain" });

    tools.update(world.session, { askId: ask.askId, actions: [{ action: "page", file: delivery, questions: ["retries"] }, { action: "page", file: hostilePage, questions: ["rollout", "guarantee"] }] });
    const moved = await held();
    check(Object.keys(moved).join() === "retries" && moved.retries?.outdated === true, `after the move: ${JSON.stringify(moved)}`);
    note("The agent moved a question to another page and declared the first page again: the moved question's unsent answer was dropped; the other question keeps its own, marked as made by an earlier revision of the page.");

    const outdated = await reasonOf(await draft("retries", { attempts: 4 }, { source: "page", page: delivery, pageRev: 1 }));
    const current = await reasonOf(await draft("retries", { attempts: 4 }, { source: "page", page: delivery, pageRev: 2 }));
    const now = await held();
    check(outdated === "409 outdated-page" && current === "200 ok" && now.retries?.outdated !== true, `outdated ${outdated}, current ${current}`);
    note("An answer that names revision 1 of the page, after revision 2 was declared, is refused (outdated-page): a frame still showing the earlier page cannot hand over an answer. The same answer from revision 2 is accepted and the mark is gone.");

    // Another file takes the question over, at the same revision number the removed page had.
    const other = `${PAGES_FOLDER}/other.html`;
    writeFileSync(join(world.root, other), readFileSync(join(world.root, hostilePage)));
    const fresh = newAsk(world, "takeover");
    const takeover = (extra: object): Promise<Response> => tokenFetch(world, fresh, "draft", { questionId: "rollout", questionRev: 1, value: "from the removed page", summary: "stale", source: "page", ...extra });
    tools.update(world.session, { askId: fresh.askId, actions: [{ action: "page", file: other, questions: ["rollout"] }] });
    const pagesNow = (world.session.boardOf(fresh.askId) as { pages: { file: string }[] }).pages.map((page) => page.file);
    check(!pagesNow.includes(hostilePage) && pagesNow.includes(other), `pages after the move: ${pagesNow}`);
    const otherFile = await reasonOf(await takeover({ page: hostilePage, pageRev: 1 }));
    const rightFile = await reasonOf(await takeover({ page: other, pageRev: 1 }));
    check(otherFile === "409 outdated-page" && rightFile === "200 ok", `removed page ${otherFile}; new page ${rightFile}`);
    note("The agent gave a page's only question to another file, which is revision 1 too; the first page, left with no question, is gone. An answer that names the removed file is refused: a page is told apart by its file and its revision together.");

    // Through a real frame: the shell has learned of revision 2 and is still waiting for its ticket.
    await board.click('#rail [data-question="rollout"]');
    const stale = await pageFrame(board, "rollout");
    await board.evaluate(() => {
      const real = window.fetch.bind(window);
      window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith("/ticket") ? new Promise((resolve) => setTimeout(() => resolve(real(input, init)), 1500)) : real(input, init))) as typeof fetch;
    });
    const before = (await shellState(board)).refused.length;
    tools.update(world.session, { askId: ask.askId, actions: [{ action: "page", file: hostilePage, questions: ["rollout", "guarantee"] }] });
    await board.waitForFunction((file) => (window as any).askstageShell.board.pages.find((candidate: any) => candidate.file === file).rev === 3, hostilePage);
    await probe(stale, "post", { askstage: 1, type: "answer", question: "rollout", value: "from the replaced frame", summary: "stale" });
    await settle(300);
    const refusedNow = (await shellState(board)).refused.slice(before);
    check(refusedNow.join() === "outdated-page" && !(await held()).rollout, `the replaced frame's answer: refusals ${refusedNow}, held ${JSON.stringify((await held()).rollout)}`);
    note("In the shell: once the board shows that a page has a new revision, the frame of the earlier one is no longer heard, also while the new one is still loading (outdated-page).");

    tools.ask(world.session, { askId: "to-page", questions: [{ id: "q", title: "T", plain: { text: "?" } }, { id: "r", title: "R", plain: { text: "?" } }] });
    world.session.draft("to-page", { questionId: "q", questionRev: 1, value: { options: [], text: "typed" }, summary: "typed", source: "plain" });
    const act = (...actions: object[]): string => (tools.update(world.session, { askId: "to-page", actions }) as { outcome: string }).outcome;
    const shown = (): { plain: boolean; page: string | undefined; pages: number } => {
      const fetched = (tools.fetch(world.session, { askId: "to-page", questionId: "q" }) as { question: { plain?: unknown; page?: { file: string } } }).question;
      return { plain: fetched.plain !== undefined, page: fetched.page?.file, pages: (world.session.boardOf("to-page") as { pages: unknown[] }).pages.length };
    };
    const retired = [act({ action: "change", questionId: "q", plain: null }), act({ action: "remove-page", file: delivery })];
    const twoPages = act({ action: "page", file: delivery, questions: ["q"] }, { action: "page", file: hostilePage, questions: ["q"] });
    const toPage = act({ action: "page", file: delivery, questions: ["q"] });
    const onPage = shown();
    const typedSend = world.session.send("to-page", [{ question: "q", draft: 1 }]);
    const toForm = act({ action: "change", questionId: "q", plain: { text: "?" } });
    const inForm = shown();
    check(retired.every((outcome) => outcome === "refused") && twoPages === "refused" && toPage === "ok" && !onPage.plain && onPage.page === delivery && onPage.pages === 1 && !typedSend.ok && toForm === "ok" && inForm.plain && inForm.page === undefined && inForm.pages === 0, JSON.stringify([retired, twoPages, toPage, onPage, typedSend, toForm, inForm]));
    note("A `page` action takes the questions it lists from wherever they were shown: a plain question moves to a page in one action, and the answer typed in the form is dropped with it. `change` with a `plain` form takes a question off its page, and a page left with no question is gone. One question named by two `page` actions of an update is refused.");
    await board.close();
  });

  await claim(world, "D11", "The plain form and the chat keep what the user did; a page that is no longer shown hands over nothing", "holds", async (note) => {
    const made = tools.ask(world.session, {
      askId: "plain-form",
      questions: [
        { id: "regions", title: "Regions", plain: { text: "Which regions?", options: [{ id: "eu", label: "EU" }, { id: "us", label: "US" }, { id: "ap", label: "AP" }], multiple: true, free: true } },
        { id: "rollout", title: "Rollout order" },
      ],
      pages: [{ file: `${PAGES_FOLDER}/probe.html`, questions: ["rollout"] }],
    }) as { link: string; cursor: string };
    const ask = { askId: "plain-form", link: made.link, token: new URL(made.link, "http://x").searchParams.get("t") as string, cursor: made.cursor };
    const board = await openBoard(world, ask);
    const draftOf = async (id: string): Promise<any> => (await boardOf(world, ask)).questions.find((question: any) => question.id === id).draft;
    const chosen = (): Promise<string[]> => board.evaluate(() => [...document.querySelectorAll('[data-option][aria-pressed="true"]')].map((button) => button.getAttribute("data-option") as string));

    await board.click('#rail [data-question="regions"]');
    await board.waitForSelector('[data-option="us"]');
    await board.evaluate(() => ((document.querySelector('[data-option="us"]') as any).sameNode = true));
    await board.click('[data-option="eu"]');
    await board.waitForSelector('#drafts li[data-question="regions"]');
    await settle(300);
    const kept = await board.evaluate(() => (document.querySelector('[data-option="us"]') as any).sameNode === true);
    check(kept && (await chosen()).join() === "eu", `the form was built again under the user's hand (${kept}), chosen ${await chosen()}`);
    await board.click('[data-option="us"]');
    await board.click('[data-option="us"]');
    await board.waitForFunction(() => document.querySelector('#drafts li[data-question="regions"]')?.textContent?.includes("EU") && !document.querySelector('#drafts li[data-question="regions"]')?.textContent?.includes("US"));
    check(JSON.stringify((await draftOf("regions")).value.options) === '["eu"]' && (await chosen()).join() === "eu", `after choosing and unchoosing US: ${JSON.stringify(await draftOf("regions"))}`);
    await board.click('[data-option="eu"]');
    await board.waitForFunction(() => !document.querySelector('#drafts li[data-question="regions"]'));
    check((await draftOf("regions")) === undefined && (await chosen()).length === 0, "an option could not be unchosen");
    note("In the plain form a click on a chosen option unchooses it, and with nothing chosen the answer is withdrawn. The form is not built again for an answer it produced itself: the button under the pointer stays the same element.");

    await board.click('[data-option="eu"]');
    await board.waitForSelector('#drafts li[data-question="regions"]');
    await board.fill("#plain-free", `${"x".repeat(197)}${String.fromCodePoint(0x1f600)}${String.fromCodePoint(0x1f600)}`);
    await board.press("#plain-free", "Tab");
    await board.waitForFunction(() => document.querySelector('#drafts li[data-question="regions"]')?.textContent?.includes("xxx"));
    const cut = (await draftOf("regions")).summary as string;
    check(cut.length <= LIMITS.summaryChars && !/[\ud800-\udfff]/.test(cut.replace(/[\ud800-\udbff][\udc00-\udfff]/g, "")), `a summary cut in the middle of a character: ${JSON.stringify(cut.slice(-6))}`);
    await board.fill("#plain-free", `keep${String.fromCodePoint(0x200b)}this`);
    await board.press("#plain-free", "Tab");
    await board.waitForFunction(() => !(document.getElementById("send-note") as HTMLElement).hidden);
    await settle(300);
    const afterRefusal = { note: await board.textContent("#send-note"), form: await board.inputValue("#plain-free"), held: (await draftOf("regions")).value.text as string, pressed: await chosen() };
    check(afterRefusal.note?.includes("Not saved") && afterRefusal.form === afterRefusal.held && afterRefusal.pressed.join() === "eu", JSON.stringify(afterRefusal).slice(0, 400));
    note(`An answer of the plain form that the session refuses (here a free text with a character that does not show) is said to the user ("${afterRefusal.note}") and the form goes back to the answer that is held: form and answers bar never differ. A long summary is cut between characters, never inside one.`);
    await board.fill("#plain-free", "");
    await board.press("#plain-free", "Tab");
    await board.click('[data-option="eu"]');
    await board.waitForFunction(() => !document.querySelector('#drafts li[data-question="regions"]'));

    const long = "x".repeat(LIMITS.chatChars + 1);
    await board.fill("#chat-text", long);
    await board.click("#chat-send");
    await board.waitForFunction(() => !(document.getElementById("chat-note") as HTMLElement).hidden);
    const refusedChat = { note: await board.textContent("#chat-note"), kept: (await board.inputValue("#chat-text")).length, thread: await board.locator("#thread li").count() };
    await board.fill("#chat-text", "A short message.");
    await board.click("#chat-send");
    await board.waitForSelector('#thread li[data-from="user"]');
    const sentChat = { note: await board.evaluate(() => (document.getElementById("chat-note") as HTMLElement).hidden), box: await board.inputValue("#chat-text") };
    check(refusedChat.note?.includes("Not sent") && refusedChat.kept === long.length && refusedChat.thread === 0 && sentChat.note && sentChat.box === "", JSON.stringify([refusedChat, sentChat]));
    note(`A chat message the session refuses stays in the box and the shell says so ("${refusedChat.note}"); nothing is lost without a word.`);

    const hostile = await pageFrame(board, "rollout");
    await probe(hostile, "flood", 200);
    await board.evaluate(() => (document.querySelector('#rail [data-question="regions"]') as HTMLElement).click());
    await settle(600);
    const late = await draftOf("rollout");
    check(late === undefined || late.value !== 199, `an answer queued by a page that is no longer shown still reached the session: ${JSON.stringify(late)}`);
    note("When the user leaves a page for a plain question, what the page had handed over and the shell had not passed on yet is dropped with the frame.");
    await board.close();
  });
}
