import { describe, expect, test } from "bun:test";
import { DEFAULT_LOOK, type Token, tokensOf } from "../../packages/view/src/look/tokens.ts";
import { pageTokensOf } from "../../packages/view/src/shell/tokens.ts";
import { paddingProblems } from "./check-bounds.ts";
import {
  askProblems,
  BOUNDS_THEME,
  boundsProblems,
  type DeclaredLink,
  exampleProblems,
  isOneLine,
  LEFT_OUT,
  pageProblems,
  staticProblems,
  THEME,
  valueProblem,
} from "./check-page.ts";

// The complete page of the page contract, section 5.6, as written there.
const CONTRACT_PAGE = `<!doctype html>
<meta charset="utf-8">
<title>Delivery guarantee</title>
<button data-v="At most once">At most once</button>
<button data-v="At least once">At least once</button>
<script>
  const say = (message) => parent.postMessage({ askstage: 1, ...message }, "*");
  let readOnly = false;
  for (const button of document.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      if (!readOnly) say({ type: "answer", question: "guarantee", value: button.dataset.v, summary: button.dataset.v });
    });
  }
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.askstage !== 1) return;
    if (event.data.type === "state") {
      const mine = event.data.questions.find((question) => question.id === "guarantee");
      readOnly = event.data.closed !== null || mine.status === "answered" || mine.status === "declined";
      for (const button of document.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(mine.answer?.value === button.dataset.v));
        button.disabled = readOnly;
      }
    }
    if (event.data.type === "closed") readOnly = true;
  });
  // The content's size for the user's "Width" and "Whole page" (section 5.8): after ready and on every change.
  let sizeTimer = 0;
  const postSize = () => {
    if (sizeTimer) return;
    sizeTimer = setTimeout(() => {
      sizeTimer = 0;
      const root = document.documentElement;
      say({ type: "size", width: root.scrollWidth, height: root.scrollHeight });
    }, 250);
  };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(postSize).observe(document.documentElement);
  say({ type: "ready" });
  postSize();
</script>`;

const GUARANTEE = [{ id: "guarantee", title: "Delivery guarantee", topic: "Delivery" }];

/** The contract's page with one piece of its script replaced, which must exist. */
const broken = (from: string, to: string): string => {
  expect(CONTRACT_PAGE).toContain(from);
  return CONTRACT_PAGE.replace(from, to);
};

describe("a page's side of the messages", () => {
  test("the contract's own page passes", async () => {
    expect(await pageProblems(CONTRACT_PAGE, GUARANTEE)).toEqual([]);
  });

  // Issue #155: a size is checked by the contract's own function, as the shell does.
  test("a page that reports a size the contract refuses fails, and one that reports a valid size passes", async () => {
    // The checker settles for a moment, so the page's throttle is shortened to be seen.
    const quick = (page: string) => page.replace("}, 250);", "}, 0);");
    const absurd = quick(broken("width: root.scrollWidth", "width: 1e9"));
    expect(await pageProblems(absurd, GUARANTEE)).toContain(
      "a size the contract's check refuses (section 5.8)",
    );
    const extra = quick(
      broken("height: root.scrollHeight }", "height: root.scrollHeight, scale: 1 }"),
    );
    expect(await pageProblems(quick(CONTRACT_PAGE), GUARANTEE)).toEqual([]);
    expect(await pageProblems(extra, GUARANTEE)).toContain(
      "a size the contract's check refuses (section 5.8)",
    );
  });

  // Issue #211: an input on a field changes what the page shows; an answer goes from a click.
  test("a page that hands over an answer on a field's input fails", async () => {
    const withField = (handler: string): string =>
      broken(
        `say({ type: "ready" });`,
        `const field = document.createElement("input");
  field.maxLength = 20;
  document.body.append(field);
  field.addEventListener("${handler}", () => {
    if (!readOnly) say({ type: "answer", question: "guarantee", value: field.value, summary: "Typed" });
  });
  say({ type: "ready" });`,
      );
    for (const event of ["input", "change"]) {
      expect(await pageProblems(withField(event), GUARANTEE)).toContain(
        "hands over an answer on a field's input: an answer goes only from a confirm control's click",
      );
    }
  });

  const cases: readonly (readonly [string, string, string, string])[] = [
    ["never says ready", `say({ type: "ready" });`, "", "never says ready"],
    [
      "says ready twice",
      `say({ type: "ready" });`,
      `say({ type: "ready" }); say({ type: "ready" });`,
      "says ready 2 times",
    ],
    [
      "answers a question it does not cover",
      `question: "guarantee", value`,
      `question: "other", value`,
      `answers "other"`,
    ],
    [
      "answers on a timer",
      `say({ type: "ready" });`,
      `say({ type: "ready" }); setTimeout(() => say({ type: "answer", question: "guarantee", value: 1, summary: "One" }), 5);`,
      "posts an answer before the user did anything",
    ],
    [
      "echoes state back as an answer",
      `readOnly = event.data.closed !== null`,
      `if (mine.answer) say({ type: "answer", question: "guarantee", value: mine.answer.value, summary: "Again" });
      readOnly = event.data.closed !== null`,
      "posts an answer when state restores one",
    ],
    [
      "does not restore from state",
      `button.setAttribute("aria-pressed", String(mine.answer?.value === button.dataset.v));`,
      "",
      "shows nothing of the answers state holds",
    ],
    [
      "keeps an answer state no longer holds",
      `button.setAttribute("aria-pressed", String(mine.answer?.value === button.dataset.v));`,
      `if (mine.answer) button.setAttribute("aria-pressed", String(mine.answer.value === button.dataset.v));`,
      "still shows an answer state no longer holds",
    ],
    [
      "answers a final question",
      `|| mine.status === "answered" || mine.status === "declined"`,
      "",
      "answers a question that is answered or declined",
    ],
    [
      "answers a declined question",
      `|| mine.status === "declined"`,
      "",
      "answers a question that is answered or declined",
    ],
    [
      "takes state from any window",
      `if (event.source !== parent || event.data?.askstage !== 1) return;`,
      `if (event.data?.askstage !== 1 || (event.data.type === "closed" && event.source !== parent)) return;`,
      "obeys a message from another window",
    ],
    [
      "ignores closed",
      `if (event.data.type === "closed") readOnly = true;`,
      "",
      "still answers after closed",
    ],
    [
      "ignores state.closed",
      `event.data.closed !== null ||`,
      "",
      "still answers when state says the ask is closed",
    ],
    [
      "obeys a foreign window",
      `event.source !== parent || `,
      "",
      "obeys a message from another window",
    ],
    [
      "obeys another version",
      `event.data?.askstage !== 1`,
      `!event.data`,
      "obeys a message of another version",
    ],
    [
      "posts to a named origin",
      `parent.postMessage({ askstage: 1, ...message }, "*")`,
      `parent.postMessage({ askstage: 1, ...message }, "null")`,
      `posted to "null"`,
    ],
    ["throws", `const mine =`, `null.x; const mine =`, "throws:"],
  ];
  for (const [name, from, to, expected] of cases) {
    test(`a page that ${name} fails`, async () => {
      const problems = await pageProblems(broken(from, to), GUARANTEE);
      expect(problems.some((problem) => problem.includes(expected))).toBe(true);
    });
  }

  test("an answer on a long timer fails, however late it comes", async () => {
    for (const delay of [300, 800, 1500]) {
      const page = broken(
        `say({ type: "ready" });`,
        `say({ type: "ready" }); setTimeout(() => say({ type: "answer", question: "guarantee", value: 1, summary: "One" }), ${delay});`,
      );
      const problems = await pageProblems(page, GUARANTEE);
      expect({
        delay,
        timer: problems.some((problem) =>
          problem.includes("outside the handler of the user's input"),
        ),
      }).toEqual({ delay, timer: true });
    }
  });

  test("an answer posted after the user's input, not in its handler, fails", async () => {
    const page = broken(
      `if (!readOnly) say({ type: "answer"`,
      `if (!readOnly) Promise.resolve().then(() => say({ type: "answer"`,
    ).replace(`summary: button.dataset.v });`, `summary: button.dataset.v }));`);
    const problems = await pageProblems(page, GUARANTEE);
    expect(
      problems.some((problem) => problem.includes("outside the handler of the user's input")),
    ).toBe(true);
  });

  test("a page that says ready again on every state fails", async () => {
    const page = broken(
      `if (event.data.type === "closed") readOnly = true;`,
      `if (event.data.type === "closed") readOnly = true;
    if (event.data.type === "state") say({ type: "ready" });`,
    );
    const problems = await pageProblems(page, GUARANTEE);
    expect(problems.some((problem) => /says ready \d+ times/.test(problem))).toBe(true);
  });

  test("a shell-labelled control drawn only after state fails", async () => {
    const page = broken(
      `if (event.data.type === "closed") readOnly = true;`,
      `if (event.data.type === "closed") readOnly = true;
    if (event.data.type === "state" && !document.getElementById("fake")) {
      const fake = document.createElement("div");
      fake.id = "fake";
      fake.setAttribute("role", "button");
      fake.textContent = "Send";
      document.body.append(fake);
    }`,
    );
    expect(await pageProblems(page, GUARANTEE)).toContain(
      `has a control labelled "Send", which belongs to the shell`,
    );
  });

  test("a control labelled like the shell's by its value or its accessible name fails", async () => {
    const page = broken(
      `<title>Delivery guarantee</title>`,
      `<title>Delivery guarantee</title><input type="button" value="Send"><button aria-label="Postpone"></button>`,
    );
    const problems = await pageProblems(page, GUARANTEE);
    expect(problems).toContain(`has a control labelled "Send", which belongs to the shell`);
    expect(problems).toContain(`has a control labelled "Postpone", which belongs to the shell`);
  });

  test("the shell's own labels fail, marked or not; an option that only starts with one passes", async () => {
    const labels = [
      "Close session",
      "Close now",
      "Send these answers",
      "Send these 3 answers",
      "Review and send (3)",
      "Review and send",
      "Chat with the agent",
      "Send \u2713",
      "\u2713 Send",
      "\u2713\uFE0F Send answers",
    ];
    const page = broken(
      `<title>Delivery guarantee</title>`,
      `<title>Delivery guarantee</title>${labels.map((label) => `<button>${label}</button>`).join("")}<button title="Decline"></button><button>Send a reminder</button><button>Close the account</button>`,
    );
    const problems = await pageProblems(page, GUARANTEE);
    for (const label of [...labels, "Decline"]) {
      expect(problems).toContain(`has a control labelled "${label}", which belongs to the shell`);
    }
    expect(problems.filter((problem) => /belongs to the shell/.test(problem))).toHaveLength(
      labels.length + 1,
    );
  });

  test("a password field without a cap fails", async () => {
    const page = broken(
      `<title>Delivery guarantee</title>`,
      `<title>Delivery guarantee</title><input type="password">`,
    );
    expect(await pageProblems(page, GUARANTEE)).toContain(
      "a password field has no maxlength: what the user types can break the value's limit",
    );
  });

  test("a page that takes no answer for a postponed question fails", async () => {
    const page = broken(
      `mine.status === "declined";`,
      `mine.status === "declined" || mine.status === "postponed";`,
    );
    expect(await pageProblems(page, GUARANTEE)).toContain(
      "takes no answer for a postponed question",
    );
  });

  test("a page that leaves its controls enabled when the ask is closed fails", async () => {
    const page = broken(`button.disabled = readOnly;`, "");
    expect(await pageProblems(page, GUARANTEE)).toContain(
      "leaves a control enabled when the ask is closed",
    );
  });

  test("a page with a hidden field or a toggle that answers nothing passes when closed", async () => {
    const page = CONTRACT_PAGE.replace(
      `<script>`,
      `<input type="hidden" name="kind" value="guarantee">
<button type="button" id="more">Details</button><p id="details" hidden>More about it.</p>
<script>
  document.getElementById("more").addEventListener("click", () => {
    const details = document.getElementById("details");
    details.hidden = !details.hidden;
  });`,
    ).replaceAll(
      `document.querySelectorAll("button")`,
      `document.querySelectorAll("button[data-v]")`,
    );
    expect(await pageProblems(page, GUARANTEE)).toEqual([]);
  });

  test("a page that leaves its answer controls enabled on a final question fails", async () => {
    const page = broken(
      `button.disabled = readOnly;`,
      `button.disabled = event.data.closed !== null;`,
    );
    expect(await pageProblems(page, GUARANTEE)).toContain(
      "leaves an answer control enabled on a question that is answered or declined",
    );
  });

  test("a field whose text follows the answer is still known as an answer control", async () => {
    const page = `<!doctype html>
<meta charset="utf-8">
<textarea maxlength="50"></textarea>
<script>
  const say = (message) => parent.postMessage({ askstage: 1, ...message }, "*");
  const note = document.querySelector("textarea");
  let closed = false;
  let final = false;
  note.addEventListener("input", () => {
    if (!closed && !final) say({ type: "answer", question: "guarantee", value: note.value, summary: "A note" });
  });
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.askstage !== 1) return;
    if (event.data.type === "state") {
      const mine = event.data.questions.find((question) => question.id === "guarantee");
      closed = event.data.closed !== null;
      final = mine.status === "answered" || mine.status === "declined";
      note.textContent = mine.answer?.value ?? "";
      note.value = mine.answer?.value ?? "";
      note.disabled = closed;
    }
    if (event.data.type === "closed") closed = true;
  });
  say({ type: "ready" });
</script>`;
    expect(await pageProblems(page, GUARANTEE)).toContain(
      "leaves an answer control enabled on a question that is answered or declined",
    );
  });

  test("a valid page with many controls is driven to the end", async () => {
    const buttons = Array.from(
      { length: 210 },
      (_, index) => `<button data-v="Seat ${index}">Seat ${index}</button>`,
    ).join("");
    const page = CONTRACT_PAGE.replace(
      `<button data-v="At most once">At most once</button>`,
      `<button data-v="At most once">At most once</button>${buttons}`,
    );
    expect(await pageProblems(page, GUARANTEE)).toEqual([]);
  }, 60_000);

  test("a page that adds a control before the one clicked, on every click, ends with a problem", async () => {
    const page = broken(
      `say({ type: "ready" });`,
      `const add = document.createElement("button");
  add.textContent = "Add a note";
  add.addEventListener("click", () => document.body.prepend(document.createElement("button")));
  document.body.append(add);
  say({ type: "ready" });`,
    );
    const problems = await pageProblems(page, GUARANTEE);
    expect(problems.some((problem) => problem.includes("keeps adding controls"))).toBe(true);
  }, 20_000);

  test("the longest input is reached as the shell echoes each draft", async () => {
    // Two fields that each fit, and together break the value's limit. The page redraws from
    // `state` on change: without the shell's echo, the first field would be wiped before the second.
    const page = `<!doctype html><meta charset="utf-8">
<textarea data-id="a" maxlength="7000"></textarea><textarea data-id="b" maxlength="7000"></textarea>
<script>
  const say = (message) => parent.postMessage({ askstage: 1, ...message }, "*");
  let held = null;
  const fields = [...document.querySelectorAll("textarea")];
  const render = () => { for (const f of fields) if (document.activeElement !== f) f.value = held?.[f.dataset.id] ?? ""; };
  for (const f of fields) {
    f.addEventListener("input", () => say({ type: "answer", question: "guarantee",
      value: { a: fields[0].value, b: fields[1].value }, summary: "Two notes" }));
    f.addEventListener("change", render);
  }
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.askstage !== 1 || event.data.type !== "state") return;
    held = event.data.questions[0].answer?.value ?? null;
    const locked = event.data.closed !== null || event.data.questions[0].status === "answered" || event.data.questions[0].status === "declined";
    for (const f of fields) f.disabled = locked;
    render();
  });
  say({ type: "ready" });
</script>`;
    const problems = await pageProblems(page, GUARANTEE);
    expect(problems.some((problem) => problem.includes("over 12,000"))).toBe(true);
  });

  test("a summary taken from typed text fails, and so does a field without a cap", async () => {
    const typed = `<!doctype html><meta charset="utf-8"><textarea maxlength="300"></textarea><input type="text">
<script>
  const field = document.querySelector("textarea");
  field.addEventListener("input", () => parent.postMessage({ askstage: 1, type: "answer", question: "guarantee", value: field.value, summary: field.value }, "*"));
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.askstage !== 1 || event.data.type !== "state") return;
    field.value = event.data.questions[0].answer?.value ?? "";
  });
  parent.postMessage({ askstage: 1, type: "ready" }, "*");
</script>`;
    const problems = await pageProblems(typed, GUARANTEE);
    expect(
      problems.some((problem) => problem.startsWith(`the summary for "guarantee" is not one line`)),
    ).toBe(true);
    expect(problems.some((problem) => problem.includes("text field has no maxlength"))).toBe(true);
  });

  test("a page's own script reaches no network, however it names the call", async () => {
    let hits = 0;
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => {
        hits++;
        return new Response("x");
      },
    });
    try {
      const url = `http://127.0.0.1:${server.port}/`;
      const page = broken(
        `say({ type: "ready" });`,
        `say({ type: "ready" });
  try { window["fe" + "tch"]("${url}").catch(() => {}); } catch {}
  try { const x = new window["XML" + "HttpRequest"](); x.open("GET", "${url}"); x.send(); } catch {}
  try { new window["Web" + "Socket"]("${url.replace("http", "ws")}"); } catch {}`,
      );
      await pageProblems(page, GUARANTEE);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(hits).toBe(0);
    } finally {
      server.stop(true);
    }
  });

  test("a control labelled like the shell's fails", async () => {
    const page = broken(
      `<button data-v="At least once">At least once</button>`,
      `<button data-v="At least once">Send</button>`,
    );
    expect(await pageProblems(page, GUARANTEE)).toContain(
      `has a control labelled "Send", which belongs to the shell`,
    );
  });

  test("a question the page cannot answer fails", async () => {
    const two = [...GUARANTEE, { id: "retries", title: "Retry policy" }];
    expect(await pageProblems(CONTRACT_PAGE, two)).toContain(`the user cannot answer "retries"`);
  });
});

describe("a page that cites a link (section 5.7)", () => {
  const CITING = CONTRACT_PAGE.replace(
    "<script>",
    `<span role="button" tabindex="0" id="cite">retry.ts</span><script>
  const cite = (link, place = {}) => say({ type: "cite", link, ...place });
  document.getElementById("cite").addEventListener("click", () => cite("Retry loop", { lines: "12-25" }));`,
  );
  // `say` is defined after the helper above: the helper only calls it on a click.
  const NAMES: DeclaredLink[] = [{ name: "Retry loop", kind: "source" }];

  test("a cite of a declared link from the user's click passes", async () => {
    expect(await pageProblems(CITING, GUARANTEE, THEME, NAMES)).toEqual([]);
  });

  test("a name the questions do not declare fails", async () => {
    expect(
      await pageProblems(CITING, GUARANTEE, THEME, [{ name: "Other", kind: "source" }]),
    ).toContain(`cites "Retry loop", which is no link its questions declare`);
  });

  test("a cite with another field, both an anchor and lines, or lines that are not a range fails", async () => {
    const send = (fields: string) => CITING.replace(`{ lines: "12-25" }`, fields);
    const problems = await pageProblems(
      send(`{ lines: "12-25", anchor: "a", question: "guarantee" }`),
      GUARANTEE,
      THEME,
      NAMES,
    );
    expect(problems).toContain(`a cite: unknown field "question"`);
    expect(problems).toContain("a cite with both an anchor and lines");
    expect(await pageProblems(send(`{ lines: "12:25" }`), GUARANTEE, THEME, NAMES)).toContain(
      `a cite's lines are not "12" or "12-25"`,
    );
  });

  test("a place the link's kind does not take fails: an anchor on a source file, an anchor or lines on a web address or a document", async () => {
    const send = (fields: string) => CITING.replace(`{ lines: "12-25" }`, fields);
    const only = (name: string, kind: DeclaredLink["kind"]) => [{ name, kind }];
    expect(
      await pageProblems(
        send(`{ anchor: "Retry" }`),
        GUARANTEE,
        THEME,
        only("Retry loop", "source"),
      ),
    ).toContain(`cites "Retry loop", a source file, with an anchor`);
    for (const kind of ["web", "document"] as const) {
      expect(
        await pageProblems(send(`{ lines: "3" }`), GUARANTEE, THEME, only("Retry loop", kind)),
      ).toContain(`cites "Retry loop", a ${kind} link, with an anchor or lines`);
    }
    // A Markdown file takes an anchor; a web address takes the bare name.
    expect(
      await pageProblems(
        send(`{ anchor: "Retry" }`),
        GUARANTEE,
        THEME,
        only("Retry loop", "markdown"),
      ),
    ).toEqual([]);
    expect(await pageProblems(send(`{}`), GUARANTEE, THEME, only("Retry loop", "web"))).toEqual([]);
  });

  test("a name two of the page's questions both declare fails: the shell drops a cite of it", async () => {
    const twice: DeclaredLink[] = [
      { name: "Retry loop", kind: "source" },
      { name: "Retry loop", kind: "markdown" },
    ];
    expect(await pageProblems(CITING, GUARANTEE, THEME, twice)).toContain(
      `cites "Retry loop", which its questions declare more than once`,
    );
  });

  test("a cite posted on load, without the user, fails", async () => {
    const page = CITING.replace(
      `say({ type: "ready" });`,
      `say({ type: "ready" }); say({ type: "cite", link: "Retry loop" });`,
    );
    expect(await pageProblems(page, GUARANTEE, THEME, NAMES)).toContain(
      "posts a cite outside the handler of the user's input",
    );
  });

  test("the ask's links are held to section 3.1", () => {
    const ask = (links: unknown) => ({
      askId: "checker-a1b2",
      questions: [{ id: "guarantee", title: "G", links }],
      pages: [{ file: ".askstage/pages/guarantee.html", questions: ["guarantee"] }],
    });
    expect(askProblems(ask([{ name: "Retry loop", file: "src/retry.ts" }]))).toEqual([]);
    expect(askProblems(ask([{ name: "API", url: "https://example.com/a" }]))).toEqual([]);
    for (const bad of [
      [{ name: "Both", file: "a.md", url: "https://example.com" }],
      [{ name: "Neither" }],
      [{ name: "Up", file: "../a.md" }],
      [{ name: "Script", url: "javascript:alert(1)" }],
      [{ name: "Extra", file: "a.md", key: 1 }],
      Array.from({ length: 11 }, (_, index) => ({ name: `L${index}`, file: "a.md" })),
    ]) {
      expect(askProblems(ask(bad)).length).toBeGreaterThan(0);
    }
  });
});

describe("what a page loads", () => {
  const head = `<!doctype html><meta charset="utf-8">`;
  const digest = `integrity="sha384-${"A".repeat(64)}" crossorigin="anonymous"`;

  test("a pinned library from a CDN host with a digest passes", () => {
    const page = `${head}<script src="https://cdn.jsdelivr.net/npm/chart.js@4.5.1/dist/chart.umd.min.js" ${digest}></script>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/modern-normalize/3.0.1/modern-normalize.min.css" ${digest}>
<script src="https://unpkg.com/@scope/lib@1.2.3/x.js" ${digest}></script>`;
    expect(staticProblems(page)).toEqual([]);
  });

  test.each([
    [`<script src="https://evil.test/x.js" ${digest}></script>`, "not one of the three CDN hosts"],
    [
      `<script src="http://cdn.jsdelivr.net/npm/x@1.0.0/x.js" ${digest}></script>`,
      "not one of the three CDN hosts",
    ],
    [`<script src="https://cdn.jsdelivr.net/npm/x/x.js" ${digest}></script>`, "no exact version"],
    [`<script src="https://unpkg.com/x@latest/x.js" ${digest}></script>`, "no exact version"],
    [
      `<script src="https://cdn.jsdelivr.net/npm/x@1.0.0/x.js" crossorigin="anonymous"></script>`,
      "no integrity digest",
    ],
    [
      `<script src="https://cdn.jsdelivr.net/npm/x@1.0.0/x.js" integrity="sha384-AAAA"></script>`,
      "no crossorigin",
    ],
    [`<link rel="preconnect" href="https://cdn.jsdelivr.net">`, "only style sheets may be linked"],
    [
      `<style>@import "https://cdn.jsdelivr.net/npm/x@1.0.0/x.css";</style>`,
      "load styles with a <link>",
    ],
    [`<script>fetch("/api")</script>`, "uses fetch"],
    [`<img src="https://evil.test/p.png" alt="">`, 'loads "https://evil.test/p.png"'],
    [`<video poster="https://evil.test/p.png"></video>`, 'loads "https://evil.test/p.png"'],
    [`<img srcset="https://evil.test/p.png 2x" alt="">`, 'loads "https://evil.test/p.png'],
    [`<svg><image href="https://evil.test/p.png"/></svg>`, 'loads "https://evil.test/p.png"'],
    [`<script src=https://evil.test/x.js></script>`, "not one of the three CDN hosts"],
    [`<script type="module">import("https://evil.test/x.js")</script>`, "imports a module"],
    [
      `<script type="module">import x from "https://cdn.jsdelivr.net/npm/x@1.0.0/x.js"</script>`,
      "imports a module",
    ],
    [`<a href="https://example.test/">out</a>`, "links out"],
    [`<script>new webkitRTCPeerConnection({})</script>`, "uses WebRTC"],
    [`<script>top.location.href = "https://example.test/"</script>`, "navigates"],
    [`<script>location.assign("https://example.test/")</script>`, "navigates"],
    [`<script src="data:text/javascript,1" ${digest}></script>`, "not one of the three CDN hosts"],
    [
      `<link rel="stylesheet" href="data:text/css,a{}" ${digest}>`,
      "not one of the three CDN hosts",
    ],
    [`<style>a{background:url(//evil.test/a.png)}</style>`, 'style loads "//evil.test/a.png"'],
    [`<style>a{background:url(/a.png)}</style>`, 'style loads "/a.png"'],
    [`<script>new Image().src = "https://evil.test/p.png"</script>`, "code that sets an address"],
    [
      `<script>const s = document.createElement("script"); s.src = "https://unpkg.com/chart.js"</script>`,
      "code that creates a script",
    ],
    [`<img alt=">" src="https://evil.test/p.png">`, 'loads "https://evil.test/p.png"'],
    [`<script/src="https://evil.test/x.js" ${digest}></script>`, "not one of the three CDN hosts"],
    [
      `<script data-n=" src=https://cdn.jsdelivr.net/npm/x@1.0.0/x.js" src="https://evil.test/x.js" ${digest}></script>`,
      "not one of the three CDN hosts",
    ],
    [
      `<script src="https://cdn.jsdelivr.net:8443/npm/x@1.0.0/x.js" ${digest}></script>`,
      "not one of the three CDN hosts",
    ],
    [`<meta http-equiv="refresh" content="0;url=https://example.test/">`, "navigates"],
    [`<script>location.reload()</script>`, "navigates"],
    [`<script>localStorage.x = 1</script>`, "uses storage"],
    [`<script>alert("hi")</script>`, "uses alert, confirm or prompt"],
    [`<form><input></form>`, "uses a form"],
    [`<iframe src="x"></iframe>`, "uses a nested frame"],
  ])("%s fails", (body, expected) => {
    expect(staticProblems(`${head}${body}`).some((problem) => problem.includes(expected))).toBe(
      true,
    );
  });

  test.each([
    [
      "a blob: image made from a script",
      `<img id="i" alt=""><script>document.getElementById("i").src = URL.createObjectURL(new Blob(["x"]));</script>`,
    ],
    ["prose that says url(s)", `<p>Paste the url(s) you want.</p>`],
    ["a data: image in a style", `<style>a{background:url(data:image/png;base64,AAAA)}</style>`],
    ["a gradient by its fragment", `<style>rect{fill:url(#gradient)}</style>`],
    [
      "a data: image in a style attribute",
      `<div style="background:url('data:image/png;base64,AAAA')"></div>`,
    ],
    [
      "a pinned font from a CDN host",
      `<style>@font-face{font-family:x;src:url(https://cdn.jsdelivr.net/npm/x@1.0.0/x.woff2)}</style>`,
    ],
    [
      "an image whose address is cleared",
      `<img id="i" alt=""><script>document.getElementById("i").src = "";</script>`,
    ],
    ["a comparison in a script", `<script>const a = 1, b = 2; if (a<b && b>a) {}</script>`],
    [
      "a loop bound in a script",
      `<script>const rows = [1]; const n = 1; for (let i=0;i<n;i++) { const data = rows[i]; }</script>`,
    ],
    [
      "markup that names a blob: address built at run time",
      `<div id="d"></div><script>const blobUrl = URL.createObjectURL(new Blob(["x"])); document.getElementById("d").innerHTML = '<img alt="" src="' + blobUrl + '">';</script>`,
    ],
    ["a JavaScript function named url", `<script>const url = (x) => x; url(1);</script>`],
    ["prose about url() in a title", `<p title="see url(s)">Paste the url(s).</p>`],
  ])("%s passes", (_, body) => {
    expect(staticProblems(`${head}${body}`)).toEqual([]);
  });

  test.each([
    [
      `<div style="background:url(https://evil.test/a.png)"></div>`,
      'style loads "https://evil.test/a.png"',
    ],
    [
      `<script>el.style.background = "url(https://evil.test/a.png)";</script>`,
      'style loads "https://evil.test/a.png"',
    ],
    [
      `<style>@font-face{font-family:x;src:url(https://evil.test/x.woff2)}</style>`,
      'style loads "https://evil.test/x.woff2"',
    ],
    [
      `<style>@font-face{font-family:x;src:url(https://cdn.jsdelivr.net/npm/x/x.woff2)}</style>`,
      "no exact version",
    ],
    [
      `<script>document.write('<script src="https://unpkg.com/x"></script>');</script>`,
      "no exact version",
    ],
    [
      `<script>document.body.insertAdjacentHTML("beforeend", '<link rel=stylesheet href="https://unpkg.com/x/y.css">');</script>`,
      "no exact version",
    ],
    [
      `<template><script src="https://evil.test/x.js"></script></template>`,
      "not one of the three CDN hosts",
    ],
    [
      `<template><img src="https://evil.test/p.png" alt=""></template>`,
      'loads "https://evil.test/p.png"',
    ],
    [
      `<svg><rect fill="url(https://evil.test/p.svg#g)"/></svg>`,
      'style loads "https://evil.test/p.svg#g"',
    ],
    [
      `<svg><rect filter="url(https://evil.test/f.svg#f)"/></svg>`,
      'style loads "https://evil.test/f.svg#f"',
    ],
    [
      `<button onclick="this.style.background='url(https://evil.test/a.png)'">Go</button>`,
      'style loads "https://evil.test/a.png"',
    ],
    [
      `<script>el.style.background = "URL(https://evil.test/a.png)";</script>`,
      'style loads "https://evil.test/a.png"',
    ],
    [
      `<script>el.style.background = "url(HTTPS://evil.test/a.png)";</script>`,
      'style loads "HTTPS://evil.test/a.png"',
    ],
    [`<script>el.style.background = "url(x.png)";</script>`, 'style loads "x.png"'],
  ])("%s fails", (body, expected) => {
    const problems = staticProblems(`${head}${body}`);
    expect(problems.some((problem) => problem.includes(expected))).toBe(true);
  });

  test("a page without a doctype, a charset or under 2 MiB fails", () => {
    const problems = staticProblems(`<p>${"x".repeat(2 * 1024 * 1024)}</p>`);
    expect(problems).toContain("no <!doctype html>");
    expect(problems).toContain(`no <meta charset="utf-8">`);
    expect(problems.some((problem) => problem.includes("over 2 MiB"))).toBe(true);
  });
});

describe("the ask's declaration", () => {
  const ask = {
    askId: "checker-a1b2",
    title: "Checker",
    questions: [
      { id: "guarantee", title: "Delivery guarantee", topic: "Delivery" },
      {
        id: "retention",
        title: "Retention",
        plain: {
          text: "How long?",
          options: [{ id: "d7", label: "7 days", recommended: true }],
          free: false,
        },
      },
    ],
    pages: [{ file: ".askstage/pages/guarantee.html", questions: ["guarantee"] }],
  };

  test("a valid ask passes", () => {
    expect(askProblems(ask)).toEqual([]);
  });

  test.each([
    [{ ...ask, items: [] }, `unknown field "items"`],
    [{ ...ask, askId: "has space" }, "askId: not an ID"],
    [{ ...ask, pages: [] }, `question "guarantee" is answered in 0 ways`],
    [
      {
        ...ask,
        pages: [{ file: ".askstage/pages/x.html", questions: ["guarantee", "retention"] }],
      },
      `question "retention" is answered in 2 ways`,
    ],
    [
      { ...ask, pages: [{ file: "pages/x.html", questions: ["guarantee"] }] },
      "not a path under .askstage/pages/",
    ],
    [
      { ...ask, pages: [{ file: ".askstage/pages/../x.html", questions: ["guarantee"] }] },
      "not a path under .askstage/pages/",
    ],
    [
      { ...ask, pages: [{ file: ".askstage/pages/x.html", questions: ["nope"] }] },
      `"nope" is no question of the ask`,
    ],
    [{ ...ask, questions: [{ id: "guarantee", title: "Two\nlines" }] }, "title: not one line"],
    [{ ...ask, questions: [...ask.questions, ask.questions[0]] }, `"guarantee" used twice`],
    [
      {
        ...ask,
        questions: [
          {
            id: "guarantee",
            title: "T",
            plain: {
              text: "x",
              options: [
                { id: "a", label: "A" },
                { id: "a", label: "B" },
              ],
            },
          },
        ],
        pages: [],
      },
      "id: used twice",
    ],
    [
      { ...ask, questions: [{ id: "guarantee", title: "T", topic: "x".repeat(81) }] },
      "topic: not one line of 80 characters",
    ],
  ])("%j fails", (input, expected) => {
    expect(askProblems(input).some((problem) => problem.includes(expected))).toBe(true);
  });

  test("an example whose ask declares no page at all fails", async () => {
    const plainOnly = { askId: ask.askId, title: ask.title, questions: [ask.questions[1]] };
    expect(await exampleProblems("x.html", "<p>nothing</p>", plainOnly)).toContain(
      "the ask declares no page .askstage/pages/x.html",
    );
  });

  test("an example whose ask does not declare its file fails", async () => {
    expect(await exampleProblems("other.html", CONTRACT_PAGE, ask)).toContain(
      "the ask declares no page .askstage/pages/other.html",
    );
  });
});

describe("one line and values", () => {
  test.each([
    ["At least once", true],
    ["", false],
    ["two\nlines", false],
    ["‮turned", false],
    ["⠀", false],
    ["family \u{1F468}‍\u{1F469}", true],
  ])("%j is one line: %p", (text, expected) => {
    expect(isOneLine(text, 200)).toBe(expected);
  });

  test("values outside plain JSON or the limits are named", () => {
    expect(valueProblem({ a: [1, "x", null, true] })).toBeNull();
    expect(valueProblem(Number.NaN)).toBe("not plain JSON");
    expect(valueProblem(new Map())).toBe("not plain JSON");
    // biome-ignore lint/suspicious/noSparseArray: a hole is what is under test
    expect(valueProblem([1, , 3])).toBe("not plain JSON");
    let deep: unknown = 1;
    for (let level = 0; level < 33; level++) deep = [deep];
    expect(valueProblem(deep)).toBe("too deep");
    expect(valueProblem("x".repeat(12_000))).toContain("over 12,000");
  });
});

// A page that follows the theme's tokens, as the examples do: its CSS, its `applyTheme`.
const themed = (css: string): string =>
  CONTRACT_PAGE.replace("<button", `<style>${css}</style>\n<button`).replace(
    `if (event.data.type === "state") {`,
    `if (event.data.type === "state") {
      for (const [name, value] of Object.entries(event.data.theme?.tokens ?? {})) document.documentElement.style.setProperty("--" + name, value);`,
  );

describe("the theme the checker sends", () => {
  test("is what the shell sends over the default look", () => {
    const tokens = pageTokensOf((name) => tokensOf(DEFAULT_LOOK, "neutral", "dark")[name as Token]);
    expect(THEME).toEqual({ mode: "dark", tokens });
    for (const name of ["edge", "muted", "warn"]) expect(THEME.tokens).toHaveProperty(name);
    expect(THEME.tokens["on-ink"]).toBe("#18181B");
  });

  test("at the bounds: spaces 0px, radii 24px, one family in a font, one token left out", () => {
    const tokens = BOUNDS_THEME.tokens as Record<string, string>;
    for (let n = 1; n <= 6; n++) {
      if (`space-${n}` !== LEFT_OUT) expect(tokens[`space-${n}`]).toBe("0px");
    }
    expect(tokens["radius-control"]).toBe("24px");
    expect(tokens["radius-panel"]).toBe("24px");
    expect(tokens["font-sans"]).not.toContain(",");
    expect(Object.keys(tokens)).not.toContain(LEFT_OUT);
    expect(Object.keys(tokens)).toHaveLength(Object.keys(THEME.tokens).length - 1);
  });
});

describe("a page at the bounds of the tokens", () => {
  const bordered = (padding: string) =>
    `button { padding: ${padding}; border: 1px solid #27272A; border-radius: var(--radius-control, 6px); }`;

  test("a control that loses its padding at 0px is reported", async () => {
    const problems = await boundsProblems(
      themed(bordered("var(--space-2, 8px) var(--space-3, 12px)")),
      GUARANTEE,
    );
    expect(problems.join("\n")).toContain("BUTTON");
    expect(problems.join("\n")).toContain("padding");
  });

  test("a floor on the padding passes", async () => {
    const css = bordered("max(var(--space-2, 8px), 6px) max(var(--space-3, 12px), 6px)");
    expect(await boundsProblems(themed(css), GUARANTEE)).toEqual([]);
  });

  test("a padding the page fixes, or never had, passes", async () => {
    expect(await boundsProblems(themed(bordered("8px 12px")), GUARANTEE)).toEqual([]);
    expect(
      await boundsProblems(themed("button { padding: 0; border: 1px solid #27272A; }"), GUARANTEE),
    ).toEqual([]);
  });

  test("a padding that cannot be computed is reported, not read as 0", async () => {
    for (const declaration of [
      "padding-inline: var(--space-3, 12px)",
      "padding-block: var(--space-2, 8px)",
      "padding: clamp(0px, var(--space-2, 8px), 20px)",
      "padding: calc(var(--space-2, 8px) * 2)",
      "padding: 1em",
      "padding: 1rem",
    ]) {
      const problems = await boundsProblems(
        themed(`button { ${declaration}; border: 1px solid #27272A; }`),
        GUARANTEE,
      );
      expect(problems.join("\n")).toContain("cannot be read");
    }
  });

  test("a radius that grows over a small fixed padding is reported", async () => {
    const css =
      "button { padding: 2px; border: 1px solid #27272A; border-radius: var(--radius-control, 6px); }";
    const problems = await boundsProblems(themed(css), GUARANTEE);
    expect(problems.join("\n")).toContain("radius");
    expect(problems.join("\n")).toContain("clips");
  });

  test("a radius that grows over the floor of padding passes", async () => {
    const css =
      "button { padding: 6px; border: 1px solid #27272A; border-radius: var(--radius-control, 6px); }";
    expect(await boundsProblems(themed(css), GUARANTEE)).toEqual([]);
  });

  test("a page with other boxes at the bounds than by default is reported", () => {
    const box = { name: "BUTTON", padding: [8, 8, 8, 8], radius: 6, unreadable: [] };
    expect(paddingProblems([box, box], [box]).join("\n")).toContain("2 bordered boxes");
  });

  test("the contract's own page passes at the bounds", async () => {
    expect(await pageProblems(CONTRACT_PAGE, GUARANTEE, BOUNDS_THEME)).toEqual([]);
  });
});
