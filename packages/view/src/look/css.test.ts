import { describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { motionCss, tokensCss } from "./css.ts";
import { ACTIVATION, BOARD_ENTRANCE, CLOSING, HOVER_MS } from "./schedule.ts";
import { BRAND, coloursOf, DEFAULT_LOOK, FIXED, MODES, PRESETS, SCALARS } from "./tokens.ts";

const folder = join(import.meta.dir, "css");
/** The hand-written sheets of the board: each is under 400 lines but board.css, which holds the rest. */
const SHELL_SHEETS = [
  "base.css",
  "icons.css",
  "board.css",
  "menus.css",
  "progress.css",
  "legend.css",
  "status.css",
  "chat.css",
  "notice.css",
  "drawer.css",
  "header.css",
];
const GENERATED = { "tokens.css": tokensCss(), "motion.css": motionCss() };

// `LOOK_WRITE=1 bun test packages/view/src/look/css.test.ts` writes the generated files.
if (process.env.LOOK_WRITE === "1") {
  for (const [name, text] of Object.entries(GENERATED)) await Bun.write(join(folder, name), text);
}

const read = (name: string): Promise<string> => Bun.file(join(folder, name)).text();

// The declarations of the last rule with exactly that selector, as `name: value` lines.
const blockOf = (css: string, selector: string): string[] => {
  const start = css.lastIndexOf(`\n${selector} {\n`);
  if (start === -1) return [];
  const body = css.slice(start + selector.length + 4, css.indexOf("}", start));
  return body
    .split(";")
    .map((line) => line.trim())
    .filter((line) => line !== "");
};

describe("the generated style sheets", () => {
  test.each(Object.entries(GENERATED))("css/%s is what the tables give", async (name, text) => {
    expect(await read(name)).toBe(text);
  });

  test("the look's entry sheet imports every sheet of the folder, the tokens first", async () => {
    const entry = await read("look.css");
    const imported = [...entry.matchAll(/@import "\.\/([a-z-]+\.css)";/g)].map((m) => m[1]);
    const files = (await readdir(folder)).filter((name) => name !== "look.css").sort();
    expect([...imported].sort()).toEqual(files);
    expect(imported[0]).toBe("tokens.css");
    // Focus and selection of the brand screens weigh the same as the board's: the later sheet wins.
    expect(imported.indexOf("brand.css")).toBeGreaterThan(imported.indexOf("board.css"));
    expect(imported.indexOf("board.css")).toBeGreaterThan(imported.indexOf("base.css"));
    // The header's widths come last of the board's rules: its sheet follows the sheets it sets right.
    for (const name of ["menus.css", "progress.css", "status.css"]) {
      expect(imported.indexOf("header.css")).toBeGreaterThan(imported.indexOf(name));
    }
    expect(imported.indexOf("header.css")).toBeGreaterThan(imported.indexOf("board.css"));
    expect(imported.indexOf("brand.css")).toBeGreaterThan(imported.indexOf("header.css"));
    // The legend sets the dialog's width and the meter's segment where it stands: after both.
    for (const name of ["board.css", "progress.css"]) {
      expect(imported.indexOf("legend.css")).toBeGreaterThan(imported.indexOf(name));
    }
  });

  test("no sheet of the board but board.css runs past 400 lines", async () => {
    for (const name of SHELL_SHEETS.filter((it) => it !== "board.css")) {
      expect((await read(name)).split("\n").length).toBeLessThan(400);
    }
  });
});

describe("the brand screens' sheet", () => {
  test("it reads none of the board's tokens: only its own values and the easing curve", async () => {
    const used = new Set(
      [...(await read("brand.css")).matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]),
    );
    const own = Object.keys(BRAND).map((name) => `b-${name}`);
    expect([...used].filter((name) => !own.includes(name as string)).sort()).toEqual([
      "ease",
      "time-hover",
    ]);
  });

  test("the closing screen's lockup is the mark at 64 px beside a wordmark in the brand's colour", async () => {
    const brand = await read("brand.css");
    expect(blockOf(brand, ".as-lockup")).toEqual([
      "display: flex",
      "align-items: baseline",
      "gap: 18px",
    ]);
    expect(blockOf(brand, ".as-lockup > .as-mark-logo")).toEqual(["width: 64px", "height: 64px"]);
    expect(blockOf(brand, ".as-lockup > .as-lockup-name")).toContain("color: var(--b-text)");
    expect(blockOf(brand, ".as-lockup > .as-lockup-name")).toContain(
      "font-size: clamp(36px, 6vw, 48px)",
    );
  });

  test("the shell's element rules weigh nothing, so no class of the screens loses to them", async () => {
    // A rule such as `.as-shell h1` would outweigh `.as-display` and darken the headline in light mode.
    const element =
      /\.as-shell\s+(?::is\(\s*)?(?:h[1-6]|p|a|b|i|button|input|textarea|select|strong|span|div|dl|dt|dd|svg)\b/;
    for (const name of SHELL_SHEETS) expect(await read(name)).not.toMatch(element);
    expect(".as-shell h1 {").toMatch(element);
    expect(".as-shell :is(button, input) {").toMatch(element);
    expect(await read("base.css")).toContain(":where(.as-shell) :where(h1, h2, h3, strong) {");
  });
});

describe("the hand-written sheets", () => {
  const HAND = [...SHELL_SHEETS, "brand.css"];

  test("every transition takes its time from the table, and nothing loops or defines keyframes", async () => {
    for (const name of HAND) {
      const css = await read(name);
      expect(css).not.toMatch(/@keyframes|infinite|\banimation(?:-[a-z]+)?:/);
      // A duration written by hand (150ms, 3s) would escape the timing tests.
      expect(css).not.toMatch(/(?<![\w.#-])\d*\.?\d+m?s\b/);
      const transitions = [...css.matchAll(/transition:([^;]+);/g)].map((m) => m[1] as string);
      for (const value of transitions) {
        // The drawer's own movement has its time in the table too (`DRAWER_MS`).
        for (const part of value.split(","))
          expect(part).toMatch(/var\(--time-(?:hover|drawer)\) var\(--ease\)/);
      }
    }
    expect(FIXED["time-hover"]).toBe(`${HOVER_MS}ms`);
    expect(HOVER_MS).toBeLessThan(1000);
  });

  test("hover never lowers a control's opacity: text keeps its contrast in every state (NFR-10)", async () => {
    const board = await read("board.css");
    const hover = [...board.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)];
    expect(hover.length).toBeGreaterThan(5);
    for (const [, , body] of hover) expect(body).not.toContain("opacity");
  });

  test("each label class is mono by itself, with no helper beside it", async () => {
    const base = await read("base.css");
    const rule = base.slice(
      base.indexOf(".as-label,"),
      base.indexOf("font-family: var(--font-mono)"),
    );
    for (const name of [
      "topic",
      "frame-head",
      "tag",
      "mark",
      "chat-head",
      "msg-author",
      "countdown",
    ]) {
      expect(rule).toContain(`.as-${name}`);
    }
    expect(rule).not.toContain("}");
  });
});

describe("the tokens' sheet", () => {
  const css = tokensCss();
  const lower = (value: string): string => value.toLowerCase();

  test("the root holds the dark neutrals, the scalars and the fixed properties", () => {
    const root = blockOf(css, ":root");
    for (const [name, value] of Object.entries(coloursOf(DEFAULT_LOOK, "neutral", "dark"))) {
      expect(root).toContain(`--${name}: ${lower(value)}`);
    }
    for (const [name, value] of Object.entries({ ...SCALARS, ...FIXED })) {
      expect(root).toContain(`--${name}: ${value}`.replace(": \n", ":\n"));
    }
    expect(root).toContain("color-scheme: dark");
    expect(root).toContain("--shade: rgba(0, 0, 0, 0.65)");
  });

  test("light is stated by attribute and, with no attribute, by the system's preference", () => {
    const light = Object.entries(coloursOf(DEFAULT_LOOK, "neutral", "light"));
    const byAttribute = blockOf(css, ':root[data-mode="light"]');
    for (const [name, value] of light) expect(byAttribute).toContain(`--${name}: ${lower(value)}`);
    expect(byAttribute).toContain("color-scheme: light");
    expect(byAttribute).toContain("--shade: rgba(0, 0, 0, 0.16)");
    expect(css).toContain("@media (prefers-color-scheme: light) {\n  :root:not([data-mode]) {");
  });

  const coloured = PRESETS.filter((theme) => theme.id !== "neutral");
  const cases = coloured.flatMap((theme) => MODES.map((mode) => [theme.id, mode] as const));

  test.each(cases)("%s %s sets its ink and the text on it", (id, mode) => {
    const colours = coloursOf(DEFAULT_LOOK, id, mode);
    const selector = `:root[data-theme="${id}"]${mode === "light" ? '[data-mode="light"]' : ""}`;
    expect(blockOf(css, selector)).toEqual([
      `--ink-1: ${lower(colours["ink-1"])}`,
      `--on-ink: ${lower(colours["on-ink"])}`,
    ]);
    if (mode === "light") {
      expect(css).toContain(
        `  :root[data-theme="${id}"]:not([data-mode]) {\n    --ink-1: ${lower(colours["ink-1"])};`,
      );
    }
  });

  test("the brand screens get the brand's values under names of their own", () => {
    const block = blockOf(css, ".as-brand");
    expect(block).toEqual(
      Object.entries(BRAND).map(([name, value]) => `--b-${name}: ${lower(value)}`),
    );
  });
});

describe("the motion's sheet", () => {
  const css = motionCss();

  test("every step of the tables is an animation with its delay and duration", () => {
    const all = [...ACTIVATION.steps, ...CLOSING.steps, ...BOARD_ENTRANCE];
    for (const step of all) {
      expect(css).toContain(
        `animation: ${step.keyframes} ${step.duration}ms var(--ease) ${step.delay}ms both;`,
      );
    }
    expect(css.match(/var\(--ease\) \d+ms both;/g)).toHaveLength(all.length);
  });

  test("the screens animate only while they run, and the lift takes its time from the table", () => {
    expect(css).toContain('.as-brand[data-screen="activation"][data-phase="run"] .as-display {');
    expect(css).toContain('.as-brand[data-screen="closing"][data-phase="run"] {');
    expect(blockOf(css, '.as-brand[data-phase="lift"]')).toContain(
      `transition: transform ${ACTIVATION.lift}ms var(--ease)`,
    );
  });

  test("animation off and reduced motion stop every animation and transition", () => {
    const still = ["animation: none !important", "transition: none !important"];
    expect(blockOf(css, ':root[data-animation="off"] *::after')).toEqual(still);
    expect(css).toContain(
      "@media (prefers-reduced-motion: reduce) {\n  :root *,\n  :root *::before,",
    );
    expect(css.match(/animation: none !important;/g)).toHaveLength(2);
  });

  test("one loop only: the status dot", () => {
    expect(css.match(/infinite/g)).toHaveLength(1);
    expect(css).toContain("animation: as-pulse 1600ms ease-in-out infinite;");
  });
});

describe("the shell's layout rule (threat model, T-4; shell-seams.md)", () => {
  const ruleOf = (css: string, selector: string): string => {
    const start = css.indexOf(`\n${selector} {`);
    expect(start).toBeGreaterThan(-1);
    return css.slice(start, css.indexOf("}", start));
  };

  test("the main area does not scroll and the page's least height is the drawer's tab", async () => {
    const board = await read("board.css");
    expect(ruleOf(board, ".as-main")).toContain("overflow: hidden");
    // The page prefers the shell's size for it and gives way last, down to the tab's height.
    const frame = ruleOf(board, ".as-frame");
    expect(frame).toContain("flex: 1 1 min(120px, 20vh)");
    expect(frame.match(/min-height: [^;]+/g)).toEqual(["min-height: var(--tab-height)"]);
    expect(await read("drawer.css")).toContain("--tab-height: 30px;");
    // Pinned, the drawer keeps its commands, its head and one card line, and the page frame may
    // shrink to nothing (and clips what is left of it); closed or previewed it keeps the tab's height.
    const pinned = ruleOf(board, ".as-main:has(> .as-drawer[data-pinned]) > .as-frame");
    expect(pinned).toContain("min-height: 0");
    expect(pinned).toContain("overflow: hidden");
    // A closed board has no tab, so its page frame keeps no floor for it: the closing notice gives
    // way to nothing before the page does (Issue #81).
    const closed = ruleOf(board, ":root[data-closed] .as-frame");
    expect(closed).toContain("min-height: 0");
    // Without a floor the frame is clipped: what it holds would otherwise overflow the main area.
    expect(closed).toContain("overflow: hidden");
    // No rule of the main area itself, in any query, makes it scroll; its notices scroll in their own box.
    expect(board).not.toMatch(/\.as-main\s*\{[^}]*overflow(?:-y)?:\s*(?:auto|scroll)/);
  });

  test("no label sizes a command of the drawer, the commands keep their place and the cards give way", async () => {
    const drawer = await read("drawer.css");
    // The commands are one row: Decline… and Postpone at the left, Send at the right; nothing in it
    // wraps, and no width is given by a label.
    const cmds = ruleOf(drawer, ".as-drawer-cmds");
    expect(cmds).toContain("display: flex");
    expect(cmds).toContain("flex-wrap: nowrap");
    expect(cmds).toContain("justify-content: space-between");
    expect(cmds).not.toContain("margin-left");
    const send = ruleOf(drawer, '.as-drawer-cmds .as-btn[data-variant="primary"]');
    // A width that no label gives: the same for "Send these answers" and "Send these 12 answers".
    expect(send).toContain("flex: 0 1 24ch");
    expect(send).toContain("min-width: 0");
    expect(ruleOf(drawer, ".as-drawer")).toContain("margin-top: calc(-1 * var(--main-gap))");
    expect(ruleOf(drawer, ".as-drawer-cmds .as-btn")).toContain("white-space: nowrap");
    // The panel is capped at 46% of the main area, and no less than its floor; the cards scroll in
    // their own box, the head and the commands do not.
    expect(ruleOf(drawer, ".as-drawer[data-open]")).toContain(
      "max-height: max(var(--drawer-min), 46%)",
    );
    // A note in the drawer keeps its line on top of the floor, so that the cap never squeezes the
    // head or the commands.
    expect(drawer).toContain(".as-drawer[data-open]:has(.as-drawer-note:not([hidden]))");
    const cards = ruleOf(drawer, ".as-drawer-cards");
    expect(cards).toContain("overflow: auto");
    expect(cards).toContain("min-height: 24px");
    expect(ruleOf(drawer, ".as-drawer-head")).toContain("flex: none");
    expect(ruleOf(drawer, ".as-drawer-cmds")).toContain("flex: none");
    // The drawer gives way before the page, and a notice before the drawer.
    expect(ruleOf(drawer, ".as-drawer")).toContain("flex: 0 10000 auto");
    const board = await read("board.css");
    expect(ruleOf(board, ".as-notice")).toContain("flex: 0 1000000 auto");
    expect(ruleOf(board, ".as-main > .as-warn")).toContain("flex: 0 1000000 auto");
    // The preview holds no command.
    expect(drawer).toContain(".as-drawer:not([data-pinned]) .as-drawer-cmds {");
    // The strip keeps to two rows of steps and scrolls past them.
    const list = await read("list.css");
    expect(ruleOf(list, ".as-strip")).toContain("max-height: 136px");
    expect(ruleOf(list, ".as-strip")).toContain("overflow-y: auto");
  });

  test("the tab: 30 px drawn, a click area as high as a control that never goes into the page, 44 px, 36 in a small window", async () => {
    const drawer = await read("drawer.css");
    expect(ruleOf(drawer, ".as-drawer-tab")).toContain("height: var(--tab-height)");
    expect(ruleOf(drawer, ".as-drawer-tab")).toContain("bottom: 100%");
    // The room for the click area under the page is the main area's, whatever the spacing tokens say.
    expect(ruleOf(await read("board.css"), ".as-main")).toContain(
      "padding-bottom: max(min(var(--space-4), 3vh), calc(var(--target) - var(--tab-height)))",
    );
    // Below the tab's edge by what the target adds to it; while the drawer is open, no further than the tab.
    expect(ruleOf(drawer, ".as-drawer-tab::after")).toContain(
      "inset: 0 0 calc(var(--tab-height) - var(--target))",
    );
    expect(ruleOf(drawer, ".as-drawer[data-open] .as-drawer-tab::after")).toContain("inset: 0");
    // Pin and the close control are controls like any other.
    expect(ruleOf(drawer, ".as-drawer-head .as-btn")).toContain("min-height: var(--target)");
    expect(FIXED.target).toBe("44px");
  });

  test("the frame is `surface`, the page's body `ground` and recessed, and only what the agent made is (DESIGN.md, section 1)", async () => {
    const board = await read("board.css");
    for (const [sheet, selector] of [
      ["base.css", ".as-shell"],
      ["header.css", ".as-header"],
      ["list.css", ".as-rail"],
      ["list.css", ".as-strip"],
      ["board.css", ".as-main"],
      ["board.css", ".as-chat"],
      ["drawer.css", ".as-drawer-tab"],
    ] as const) {
      expect(ruleOf(await read(sheet), selector)).toContain("background: var(--surface)");
    }
    expect(ruleOf(board, ".as-frame-body")).toContain("background: var(--ground)");
    const recess = ruleOf(board, ".as-frame-body::after");
    expect(recess).toContain("box-shadow: var(--shadow-recess)");
    // It draws and takes no input: the page gets no event from it.
    expect(recess).toContain("pointer-events: none");
    // A user's message sits on `ground`, the agent's has none of its own.
    expect(ruleOf(board, ".as-msg")).toContain("background: var(--ground)");
    expect(ruleOf(board, '.as-msg[data-from="agent"]')).toContain("background: transparent");
    expect(ruleOf(await read("drawer.css"), ".as-well")).toContain(
      "box-shadow: var(--shadow-well)",
    );
    // The recess is used by that one rule, the wells by the summary and the value (DESIGN.md: "and only that").
    const sheets = await Promise.all(SHELL_SHEETS.map(read));
    const uses = (token: string): number =>
      sheets.reduce(
        (n, css) => n + (css.match(new RegExp(`var\\(--${token}\\)`, "g"))?.length ?? 0),
        0,
      );
    expect(uses("shadow-recess")).toBe(1);
    expect(uses("shadow-well")).toBe(2);
  });

  test("a list item and a value of a segmented choice take `ground` when pointed at, flat; a quiet button keeps `line` at 55%", async () => {
    const list = await read("list.css");
    const hover = ruleOf(list, ".as-question:hover,\n.as-step:hover");
    expect(hover).toContain("background: var(--ground)");
    expect(hover).not.toContain("box-shadow");
    const seg = ruleOf(await read("menus.css"), ".as-seg > button:hover");
    expect(seg).toContain("background: var(--ground)");
    expect(seg).not.toContain("box-shadow");
    // The frame of a segmented choice is `surface`, so that the value pointed at shows against it.
    expect(ruleOf(await read("menus.css"), ".as-seg")).toContain("background: var(--surface)");
    expect(
      ruleOf(
        await read("board.css"),
        '.as-btn.as-quiet:hover,\n.as-btn.as-quiet[aria-expanded="true"]',
      ),
    ).toContain("background: color-mix(in srgb, var(--line) 55%, transparent)");
  });

  test("the closing notice's box is a grid of two rows that is never shorter than they need", async () => {
    const notice = await read("notice.css");
    const box = ruleOf(notice, ".as-notice-box");
    // A line of the notice and the countdown's row, wrapped or not: the box clips what leaves it and
    // is not a scroll container. Its floor is the measure the shell sets (`notice-floor.ts`); a
    // browser's own minimum for a grid is its whole height, which is the notice cut at the main
    // area's top in a short window (threat model, T-4). With no measure the box keeps that minimum.
    expect(box).toContain("display: grid");
    expect(box).toContain("grid-template-rows: minmax(1lh, auto)");
    expect(box).toContain("overflow: clip");
    expect(box).toContain("min-height: var(--notice-floor, auto)");
    // The box gives up its text after the page has given up its room, as it did when it could not
    // shrink at all: while it shows, the page shrinks by a weight far above the box's, and below the
    // notices' (shell-seams.md, Layout rule).
    expect(box).toContain("flex: 0 1 auto");
    expect(ruleOf(notice, ".as-main:has(> .as-notice-box:not([hidden])) > .as-frame")).toContain(
      "flex-shrink: 100000",
    );
    // The notice gives way and scrolls; the countdown's row is whole.
    const text = ruleOf(notice, ".as-notice-box > .as-notice-text");
    expect(text).toContain("overflow: auto");
    // Inside it the reason gives way before the counts do: to a line, and the sentence and the counts
    // keep their size (Issue #116).
    expect(text).toContain("display: flex");
    expect(text).toContain("flex-direction: column");
    const reason = ruleOf(notice, ".as-notice-box > .as-notice-text > .as-notice-reason");
    expect(reason).toContain("flex: 0 1 auto");
    expect(reason).toContain("min-height: 1lh");
    // The lines it keeps are the whole lines the box has room for, which the shell sets (`notice-floor.ts`).
    expect(ruleOf(notice, ".as-notice-reason")).toContain(
      "-webkit-line-clamp: var(--notice-lines, 3)",
    );
    expect(ruleOf(notice, ".as-notice-box > .as-notice-text > :not(.as-notice-reason)")).toContain(
      "flex: none",
    );
    expect(notice).not.toMatch(/\.as-closing-bar\s*\{[^}]*overflow/);
    // Of the two counts the look shows one by the window, and a small window keeps the reason on a line.
    expect(ruleOf(notice, ".as-notice-short")).toContain("display: none");
    expect(notice).toContain("white-space: nowrap");
  });

  test("the composer's Send is outlined in edge, beside a field, and has no primary rule", async () => {
    const chat = await read("chat.css");
    const send = ruleOf(chat, '.as-composer-foot > [data-shell="composer-send"]');
    expect(send).toContain("border-color: var(--edge)");
    expect(send).not.toMatch(/background|--ink-1/);
    expect(chat).not.toContain('data-variant="primary"');
    // The hint shows whole or not at all.
    expect(chat).toContain("@container (max-width: 259.98px)");
    expect(ruleOf(chat, ".as-composer-hint")).toContain("white-space: nowrap");
  });

  test("the page's head is one row that never wraps, and keeps the file's own case", async () => {
    const head = await read("page-head.css");
    const row = ruleOf(head, ".as-frame-head,\n.as-page-bar > .as-frame-head");
    expect(row).toContain("flex-wrap: nowrap");
    expect(row).toContain("container-type: inline-size");
    const file = ruleOf(head, ".as-fh-file");
    expect(file).toContain("direction: rtl");
    expect(file).toContain("text-transform: none");
    expect(head).not.toContain("flex-wrap: wrap");
  });

  test("the header's type in a small window follows the measure, and the mono and brand parts opt out (Issue #117)", async () => {
    const header = await read("header.css");
    // The adjustment the shell measures (`header-fit.ts`) is applied under 700 px wide or 520 px high
    // only: the media condition is the header's small window, and the base rule sets none.
    expect(header).toMatch(
      /@media \(max-width: 699\.98px\), \(max-height: 519\.98px\) \{\s*\.as-header \{[^}]*font-size-adjust: var\(--header-adjust, none\);/,
    );
    expect(ruleOf(header, ".as-header")).not.toContain("font-size-adjust");
    // The adjustment is measured on the sans words and inherited: what is set in the mono or brand
    // face opts out where it is set.
    const base = await read("base.css");
    expect(ruleOf(base, ".as-countdown")).toContain("font-size-adjust: none");
    expect(ruleOf(base, ".as-wordmark")).toContain("font-size-adjust: none");
    const menus = await read("menus.css");
    expect(ruleOf(menus, ".as-menu-label")).toContain("font-size-adjust: none");
    expect(ruleOf(menus, ".as-menu-about")).toContain("font-size-adjust: none");
  });

  test("the header wraps at every width, the same on this machine and over the network", async () => {
    const header = await read("header.css");
    const rule = ruleOf(header, ".as-header");
    expect(rule).toContain("flex-wrap: wrap");
    expect(rule).toContain("justify-content: flex-end");
    expect(rule).toContain("align-content: flex-start");
    // One rule: no width of the window and no network mark makes the header wrap, or not.
    const wraps = [...header.matchAll(/@media \(([^)]*)\) \{\s*\.as-header \{[^}]*flex-wrap/g)];
    expect(wraps).toEqual([]);
    expect(header).not.toContain("[data-network");
    // What says something starts from no width and has no minimum: no text decides where a row
    // breaks. The controls and the rule are `flex: none`; what informs is one group that takes what
    // the controls leave and is cut there.
    expect(ruleOf(header, ".as-header > *")).toContain("flex: none");
    const info = ruleOf(header, ".as-header > .as-head-info");
    expect(info).toMatch(/flex: 1 1 0;/);
    expect(info).toContain("min-width: 0");
    expect(info).toContain("overflow: hidden");
    expect(info).not.toContain("flex: none");
    const title = ruleOf(header, ".as-head-info > .as-session-title");
    expect(title).toContain("min-width: 0");
    expect(title).not.toContain("flex: none");
    expect(ruleOf(header, ".as-session-title")).toContain("text-overflow: ellipsis");
    // The connection's words and the network notice each have a row of their own, whole.
    const net = ruleOf(header, ".as-header > .as-net");
    expect(net).toContain("flex: 0 0 100%");
    expect(net).toContain("order: 9");
    expect(net).toContain("white-space: normal");
    expect(net).not.toContain("overflow");
    // No text sizes a control: only "Send n answers" has a width in `ch`, and its sizer fixes it.
    expect(header.match(/min-width: \d+ch/g)).toEqual(["min-width: 17ch"]);
    expect(ruleOf(header, '.as-header > .as-btn[data-variant="primary"]::after')).toContain(
      'content: var(--send-sizer, "Send 888 answers")',
    );
  });

  test("from 1440 px wide the header is one row; under it the facts have the second row, whole", async () => {
    const header = await read("header.css");
    const rows = header.slice(
      header.indexOf("@media (max-width: 899.98px), (max-width: 1439.98px)"),
    );
    expect(rows).toMatch(/\.as-header > \.as-head-info \{\s*display: contents/);
    expect(rows).toMatch(/\.as-head-info > \.as-head-facts \{\s*flex: 0 0 100%;\s*order: 8/);
    // A short window 900 px wide or more keeps one row: the title, the meter and the words give way.
    expect(header).toMatch(
      /@media \(min-width: 900px\) and \(max-width: 1439\.98px\) and \(max-height: 519\.98px\) \{\s*\.as-head-info > \.as-session-title,\s*\.as-progress \.as-meter,\s*\.as-count-word,\s*\.as-close-long \{\s*display: none/,
    );
    // Under 700 px the wordmark and the rule go, under 600 the title, under 480 View and the meter.
    expect(header).toMatch(
      /@media \(max-width: 699\.98px\) \{[^@]*\.as-head-info > \.as-wordmark,\s*\.as-head-rule,\s*\.as-count-word,\s*\.as-close-long \{\s*display: none/,
    );
    expect(header).toMatch(
      /@media \(max-width: 599\.98px\) \{\s*\.as-head-info > \.as-session-title \{\s*display: none/,
    );
    expect(header).toMatch(
      /@media \(max-width: 479\.98px\) \{\s*\.as-view-host,\s*\.as-progress \.as-meter,\s*\.as-count\[data-state="open"\],\s*\.as-head-facts \.as-status-activity \{\s*display: none/,
    );
  });

  test("the header's rules hide the header's meter, never the one of the legend", async () => {
    const header = await read("header.css");
    expect(header).not.toMatch(/^\s+\.as-meter,?$/m);
    expect(header).toMatch(/\.as-progress \.as-meter/);
  });

  test("a part the shell hides is hidden whatever display a rule gives it", async () => {
    const header = await read("header.css");
    expect(header).toContain(".as-shell .as-header [hidden]");
    // The old header's selector and its 900 px rule are gone.
    expect(await read("board.css")).not.toMatch(/as-select|as-mode|as-list-form|max-width: 900px/);
  });
});
