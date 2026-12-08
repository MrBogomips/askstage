import { describe, expect, test } from "bun:test";
import {
  LINK_BUDGET_BYTES_PER_TOKEN,
  LINK_BUDGET_CAPACITY,
  LINK_BUDGET_REFILL_PER_SECOND,
} from "../../src/board-host/link-budget.ts";
import { PNG_RGB_3X2 } from "./picture-fixtures.ts";
import { shell } from "./protocol-requests.ts";
import { withWalk } from "./walk-board.ts";

// The heaviest honest case, with the numbers (board protocol 1.4; threat model, T-16, F9): a way of
// four large documents (each 512 KiB, so a request for a picture of the last one reads five of them,
// 2.5 MiB, with the picture's 2 MiB after), and a last document with 32 pictures of 2 MiB each. The
// shell asks for the pictures one at a time and asks again after a second when one is refused; the
// user presses "Back" or "Read here" during the load. The ask's count is charged 1 token a request
// and one for each 256 KiB read: 1 + 10 + 8 = 19 tokens for each picture.

const DOC_BYTES = 512 * 1024 - 64;
const pad = (text: string) => text + " ".repeat(DOC_BYTES - text.length);
const PICTURES = Array.from({ length: 32 }, (_, at) => `![p${at}](img/p${at}.png)`).join("\n\n");
const PNG_2MIB = (() => {
  const bytes = new Uint8Array(2 * 1024 * 1024);
  bytes.set(PNG_RGB_3X2);
  return bytes;
})();
const FILES: Record<string, string | Uint8Array> = {
  "plan.md": pad("[a](a.md)"),
  "a.md": pad("[b](b.md)"),
  "b.md": pad("[c](c.md)"),
  "c.md": pad("[d](d.md)"),
  "d.md": PICTURES,
  ...Object.fromEntries(
    Array.from({ length: 32 }, (_, at) => [`img/p${at}.png`, PNG_2MIB] as const),
  ),
};
const VIA = ["a.md", "b.md", "c.md", "d.md"];

const EACH = 1 + (5 * DOC_BYTES + 2 * 1024 * 1024) / LINK_BUDGET_BYTES_PER_TOKEN;

const clock = () => {
  let now = Date.parse("2026-12-09T10:00:00Z");
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

describe("the heaviest honest case: a way of large documents, 32 pictures of 2 MiB, and a press on Back", () => {
  test("a picture costs about 19 tokens, so the count lets the first three through at once and then the pictures wait", () => {
    expect(Math.round(EACH)).toBe(19);
    expect(Math.floor(LINK_BUDGET_CAPACITY / EACH)).toBe(3);
  });

  test("the pictures all arrive when the shell asks again after a second; a read pressed meanwhile can be refused, and succeeds a second later", async () => {
    const time = clock();
    await withWalk(
      FILES,
      async ({ board, keys }) => {
        let id = 0;
        const ask = async (type: "picture" | "read", fields: object) => {
          id += 1;
          await board.send(shell(type, id, { key: keys.Plan, ...fields }));
          return (await board.next()) as { type: string; reason?: string };
        };
        const picture = (at: number) => ask("picture", { via: VIA, target: `img/p${at}.png` });
        const read = () => ask("read", { via: VIA });
        let refusals = 0;
        let waited = 0;
        let readRefused = false;
        for (let at = 0; at < 32; at += 1) {
          let reply = await picture(at);
          for (let retry = 0; retry < 3 && reply.reason === "link-busy"; retry += 1) {
            refusals += 1;
            // What the user presses while the shell waits: the read goes out at the first wait.
            if (!readRefused) {
              const pressed = await read();
              readRefused = pressed.reason === "link-busy";
            }
            time.advance(1_000);
            waited += 1;
            reply = await picture(at);
          }
          // Every picture is given within the shell's three asks again.
          expect(reply.type).toBe("picture");
        }
        expect(refusals).toBeGreaterThan(0);
        expect(waited).toBe(refusals);
        // An honest press on Back or Read here, while the pictures load, is refused by the count.
        expect(readRefused).toBe(true);
        time.advance(1_000);
        expect((await read()).type).toBe("document");
        // The refill is 32 tokens a second: the debt of the heaviest request is paid within a second.
        expect(EACH).toBeLessThan(LINK_BUDGET_REFILL_PER_SECOND);
      },
      { now: time.now },
    );
  }, 120_000);
});
