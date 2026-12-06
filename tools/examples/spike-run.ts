// `bun tools/examples/spike-run.ts`: runs every page under examples/ in the contract spike's real
// shell and frame, in Chromium: the ask that declares it, the page's `ready` in its sandboxed frame,
// an answer from each of its questions, "Send", `collect`, then the agent's closing. It needs the
// spike's own install (`cd spike && bun install`, and the Chromium that Playwright installs), and goes
// when spike/ goes: the shell's own tests take over then. Not part of `bun run check`.

import { copyFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
const SPIKE = join(ROOT, "spike");
const EXAMPLES = join(ROOT, "examples");

type Frame = { evaluate<T>(code: string): Promise<T> };
type Board = {
  evaluate<T>(fn: () => T): Promise<T>;
  close(): Promise<void>;
};

async function main(): Promise<number> {
  if (!existsSync(join(SPIKE, "node_modules/playwright"))) {
    process.stderr.write("spike-run: run `cd spike && bun install` first\n");
    return 2;
  }
  // Loaded by path, so neither the type check nor the tests of the repository need Playwright.
  const harness = await import(join(SPIKE, "run/harness.ts"));
  const tools = await import(join(SPIKE, "src/tools.ts"));
  const world = await harness.startWorld();
  let failures = 0;
  try {
    const pages = readdirSync(EXAMPLES)
      .filter((file) => file.endsWith(".html"))
      .sort();
    for (const page of pages) {
      copyFileSync(join(EXAMPLES, page), join(world.root, ".askstage/pages", page));
      const ask = JSON.parse(
        readFileSync(join(EXAMPLES, page.replace(/\.html$/, ".ask.json")), "utf8"),
      );
      const covered: string[] = ask.pages.find((p: { file: string }) =>
        p.file.endsWith(`/${page}`),
      ).questions;
      const problems = await runOne(world, harness, tools, ask, covered);
      failures += problems.length > 0 ? 1 : 0;
      process.stdout.write(`${problems.length ? "✗" : "✓"} ${page}\n`);
      for (const problem of problems) process.stdout.write(`    ${problem}\n`);
    }
  } finally {
    await harness.stopWorld(world);
  }
  return failures ? 1 : 0;
}

// What the user does in the frame: every button, every field filled, as the checker drives it.
const DRIVE = `(() => {
  for (const button of document.querySelectorAll("button")) button.click();
  for (const field of document.querySelectorAll("input, textarea")) {
    if (field.type === "range") field.value = field.max;
    else field.value = "A comment from the spike run.";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
  return true;
})()`;

const ENABLED = `document.querySelectorAll("button:not(:disabled), input:not(:disabled), textarea:not(:disabled)").length`;

async function runOne(
  // biome-ignore lint/suspicious/noExplicitAny: the spike's modules are loaded by path, untyped
  world: any,
  // biome-ignore lint/suspicious/noExplicitAny: as above
  harness: any,
  // biome-ignore lint/suspicious/noExplicitAny: as above
  tools: any,
  // biome-ignore lint/suspicious/noExplicitAny: an example's ask, read from its JSON file
  ask: any,
  covered: string[],
): Promise<string[]> {
  const problems: string[] = [];
  const askId = `${ask.askId}-spike`;
  const opened = tools.ask(world.session, { ...ask, askId });
  if (opened.outcome !== "ok") return [`ask refused: ${JSON.stringify(opened)}`];
  const board: Board = await harness.openBoard(world, {
    askId,
    link: opened.link,
    token: new URL(opened.link, "http://x").searchParams.get("t"),
    cursor: opened.cursor,
  });
  const consoleBefore = world.consoleLines.length;
  try {
    const frame: Frame = await harness.pageFrame(board, covered[0]);
    await frame.evaluate(DRIVE);
    await harness.settle(600);
    await harness.clickSend(board);
    await harness.settle(400);
    const collected = await tools.collect(world.session, { askId, after: opened.cursor });
    const answered = new Set(
      collected.events
        .filter(
          (event: { type: string; source: string }) =>
            event.type === "answer" && event.source === "page",
        )
        .map((event: { questionId: string }) => event.questionId),
    );
    for (const id of covered)
      if (!answered.has(id)) problems.push(`no answer for "${id}" reached collect`);

    const closed = tools.update(world.session, {
      askId,
      actions: [{ action: "close", reason: "The spike run is done." }],
    });
    if (closed.outcome !== "ok") problems.push(`close refused: ${JSON.stringify(closed)}`);
    await harness.settle(600);
    const enabled = await frame.evaluate<number>(ENABLED);
    if (enabled > 0) problems.push(`${enabled} controls still enabled after the closing`);

    const state = await harness.shellState(board);
    if (state.refused.length) problems.push(`the shell refused: ${state.refused.join(", ")}`);
    if (state.violations.length) problems.push(`policy violations: ${state.violations.join("; ")}`);
    const errors = world.consoleLines
      .slice(consoleBefore)
      .filter((line: string) => /error|refused|violat/i.test(line));
    for (const line of errors) problems.push(`console: ${line}`);
  } catch (error) {
    problems.push(`failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await board.close();
  }
  return problems;
}

process.exit(await main());
