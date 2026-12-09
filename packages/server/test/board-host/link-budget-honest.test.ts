import { describe, expect, test } from "bun:test";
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
  test("asked one after another with no time passing, four pictures are given and the fifth is refused; it is given again a fraction of a second later", async () => {
    const time = clock();
    await withWalk(
      FILES,
      async ({ board, keys }) => {
        let id = 0;
        const picture = async (at: number) => {
          id += 1;
          await board.send(
            shell("picture", id, { key: keys.Plan, via: VIA, target: `img/p${at}.png` }),
          );
          return (await board.next()) as { type: string; reason?: string };
        };
        const outcomes: string[] = [];
        for (let at = 0; at < 6; at += 1) {
          const reply = await picture(at);
          outcomes.push(reply.type === "picture" ? "given" : (reply.reason ?? reply.type));
        }
        // The count takes one token before the read and charges the bytes after it: 64 tokens pay
        // for four requests of about 19, and the fifth finds the count in debt.
        expect(outcomes).toEqual(["given", "given", "given", "given", "link-busy", "link-busy"]);
        // Time pays the debt, 32 tokens a second: in steps of 50 ms, when is the fifth given?
        let after = 0;
        for (;;) {
          time.advance(50);
          after += 50;
          const reply = await picture(4);
          if (reply.type === "picture") break;
          expect(after).toBeLessThan(1_000);
        }
        // The debt left by the four is about 6 tokens: 200 ms of refill pays it.
        expect(after).toBe(200);
      },
      { now: time.now },
    );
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
      },
      { now: time.now },
    );
  }, 120_000);
});
