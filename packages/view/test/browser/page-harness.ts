// A small harness that runs one page in the real shell: it loads the page file into a throwaway
// project, declares it with its ask, opens the board in Chromium and drives the page's side of the
// contract (`ready`, `answer`, `state`, `closed`), then reports what happened. For the skill stream
// (S7) and for `examples.browser.ts`, which runs every page under `examples/` through it.
//
//   const harness = await PageHarness.start();
//   const run = await harness.load({ name: "ranking.html", html, ask });
//   await run.ready();                    // the page said `ready` and the shell answered with `state`
//   await run.answer();                   // press the page's controls until one hands an answer over
//   await run.send();                     // the user's click on "Send"; the agent collects the answers
//   await run.agentCloses("Done.");       // the agent closes the ask: the page must get `closed`
//   const report = await run.report();    // what the page received and handed over, and what went wrong
//   await harness.stop();

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Frame } from "playwright";
import { DRAFT_GAP_MS } from "../../src/shell/trickle.ts";
import {
  Board,
  type Message,
  shellSaid,
  startWorld,
  stopWorld,
  until,
  violationsOf,
  type World,
} from "./harness.ts";
import { PAGES_FOLDER, type TestAsk } from "./session.ts";

/** An ask as the agent writes it: `examples/<name>.ask.json`. */
export type AskDeclaration = {
  readonly askId: string;
  readonly title?: string;
  readonly links?: readonly Record<string, unknown>[];
  readonly questions: readonly Record<string, unknown>[];
  readonly pages: readonly { readonly file: string; readonly questions: readonly string[] }[];
};

export type PageToLoad = {
  /** The page's file name under `.askstage/pages/`. */
  readonly name: string;
  readonly html: string;
  readonly ask: AskDeclaration;
};

/** What happened to a page. */
export type PageReport = {
  /** The page said `ready` and was sent its first `state`. */
  readonly ready: boolean;
  /** The drafts the session holds for the page's questions, by question. */
  readonly drafts: Readonly<Record<string, Message>>;
  /** The messages the shell sent the page: `state` and `closed`. */
  readonly received: readonly Message[];
  /** What the shell refused of the page's messages, with the reasons it named. */
  readonly refused: { readonly count: number; readonly reasons: readonly string[] };
  /** How many messages the shell refused as coming from a window other than the page's frame. */
  readonly foreign: number;
  /** Errors the page's script threw, and the policy violations its frame suffered. */
  readonly errors: readonly string[];
  readonly violations: readonly string[];
};

export class PageRun {
  readonly #errors: string[] = [];
  #frame: Frame | undefined;

  constructor(
    readonly world: World,
    readonly board: Board,
    readonly ask: TestAsk,
    readonly questions: readonly string[],
  ) {
    board.page.on("pageerror", (error) => this.#errors.push(error.message));
  }

  /** The frame of the page, once the shell has answered its `ready` with `state`. */
  async ready(): Promise<Frame> {
    const first = this.questions[0];
    if (first === undefined) throw new Error("the page covers no question");
    this.#frame = await this.board.pageFrame(first);
    return this.#frame;
  }

  #needFrame(): Frame {
    if (this.#frame === undefined) throw new Error("call ready() first");
    return this.#frame;
  }

  /** The drafts the session holds for the page's questions. */
  drafts(): Record<string, Message> {
    const held: Record<string, Message> = {};
    for (const id of this.questions) {
      const draft = this.board.draftOf(id);
      if (draft !== undefined) held[id] = draft;
    }
    return held;
  }

  /**
   * Presses the page's buttons one after another, as a user would, until one of them hands an
   * answer over and it reaches the answers drawer. Returns the drafts, or none when no control did.
   */
  async answer(): Promise<Record<string, Message>> {
    const frame = this.#needFrame();
    // A citation (`data-link`) shows a link beside the question or in the Links dialog, which is modal:
    // it is not an answer control, and one pressed first would put the dialog over the rest.
    const buttons = frame.locator("button:visible:not([data-link])");
    const count = await buttons.count();
    for (let index = 0; index < count; index += 1) {
      await buttons
        .nth(index)
        .click({ timeout: 2000 })
        .catch(() => undefined);
      const landed = await until(
        () => (Object.keys(this.drafts()).length > 0 ? true : undefined),
        "an answer in the bar",
        1500,
      ).catch(() => false);
      if (landed) break;
    }
    return this.drafts();
  }

  /** The user's click on "Send": the answers reach the agent, and the page gets `state` with them sent. */
  async send(): Promise<Message[]> {
    await this.board.clickSend();
    await until(
      () =>
        this.questions.some(
          (id) =>
            this.board.lastState().questions.find((q: Message) => q.id === id)?.status ===
            "answered",
        ),
      "an answer to be sent",
    );
    return (await this.world.session.collect(this.ask)).events;
  }

  /** The agent closes the ask; resolves with the `closed` message the page received. */
  async agentCloses(reason: string): Promise<Message> {
    const frame = this.#needFrame();
    await this.world.session.update(this.ask.askId, [{ action: "close", reason }]);
    return until(
      async () => (await shellSaid(frame)).find((message) => message.type === "closed"),
      "closed to reach the page",
    );
  }

  async report(): Promise<PageReport> {
    const frame = this.#frame;
    // The shell writes its counts of refusals when a burst ends, one gap after the last message:
    // read them only once a burst still pending has ended.
    await new Promise((resolve) => setTimeout(resolve, DRAFT_GAP_MS * 3));
    const received = frame === undefined ? [] : await shellSaid(frame).catch(() => []);
    return {
      ready: received.some((message) => message.type === "state"),
      drafts: this.drafts(),
      received,
      refused: await this.board.refused(),
      foreign: await this.board.foreign(),
      errors: this.#errors,
      violations: frame === undefined ? [] : await violationsOf(frame).catch(() => []),
    };
  }

  async close(): Promise<void> {
    await this.board.close();
  }
}

export class PageHarness {
  private constructor(readonly world: World) {}

  static async start(): Promise<PageHarness> {
    return new PageHarness(await startWorld());
  }

  /** Writes the page into the project, declares it with its ask and opens the board on it. */
  async load(page: PageToLoad): Promise<PageRun> {
    const file = this.world.session.writePage(page.name, page.html);
    this.#writeLinkedFiles(page.ask);
    const declared = page.ask.pages.map((entry) => ({ ...entry, file }));
    const ask = await this.world.session.ask({ ...page.ask, pages: declared });
    if (file !== `${PAGES_FOLDER}/${page.name}`) throw new Error(`unexpected page path ${file}`);
    const board = await Board.open(this.world, ask);
    const questions = declared.flatMap((entry) => entry.questions);
    return new PageRun(this.world, board, ask, questions);
  }

  /** A declared link's file must be there when the ask declares it: a stub of text stands for it. */
  #writeLinkedFiles(ask: AskDeclaration): void {
    const links = [
      ...(ask.links ?? []),
      ...ask.questions.flatMap((question) =>
        Array.isArray(question.links) ? (question.links as Record<string, unknown>[]) : [],
      ),
    ];
    for (const link of links) {
      if (typeof link.file !== "string") continue;
      const path = join(this.world.session.project, link.file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `# ${link.name}\n\nA stand-in for the file the example cites.\n`);
    }
  }

  async stop(): Promise<void> {
    await stopWorld(this.world);
  }
}
