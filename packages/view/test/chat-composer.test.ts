import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { ChatColumn } from "../src/shell/chat.ts";
import type { Reply, Request } from "../src/shell/connection.ts";

// The chat's composer holds the rule the session holds (Issue #233; threat model, T-4, T-10): a
// message with a character that does not show is named on the composer's note line, and neither the
// Send button nor Enter sends it. The text is never edited.

const window = new Window();
const globals = globalThis as unknown as Record<string, unknown>;
beforeAll(() => {
  globals.document = window.document;
  globals.matchMedia = () => ({ matches: false, addEventListener: () => undefined });
});
afterAll(() => {
  delete globals.document;
  delete globals.matchMedia;
});
const doc = window.document as unknown as Document;
const part = (name: string) => doc.querySelector(`[data-shell="${name}"]`) as HTMLElement;
const box = () => part("composer-text") as HTMLTextAreaElement;
const later = () => new Promise<void>((done) => setTimeout(done, 0));

let sent: Request[];
let answer: Reply;

beforeEach(() => {
  doc.body.innerHTML = '<div data-shell="chat"></div><div data-shell="header-slot"></div>';
  sent = [];
  answer = { type: "done", version: "1.10", id: 1 } as Reply;
  new ChatColumn(
    {
      request: async (request) => {
        sent.push(request);
        return answer;
      },
    },
    () => undefined,
  );
});

const typed = (value: string) => {
  box().value = value;
  box().dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event);
};
const enter = () =>
  box().dispatchEvent(
    new window.KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    }) as unknown as Event,
  );
const submit = () =>
  part("composer").dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event,
  );

describe("a chat message that holds a character that does not show", () => {
  test("is named under the box, sent by neither Send nor Enter, kept as typed, and sent once it is removed", async () => {
    const note = part("composer-note");
    const send = part("composer-send");
    expect(note.hidden).toBe(true);
    typed("ok​code \u{e0041}");
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(
      "Holds a character that does not show: ⟨U+200B⟩ ⟨U+E0041⟩. Remove it to send.",
    );
    expect(send.getAttribute("aria-disabled")).toBe("true");
    submit();
    enter();
    await later();
    expect(sent).toEqual([]);
    expect(box().value).toBe("ok​code \u{e0041}");

    typed("ok code");
    expect(note.hidden).toBe(true);
    expect(send.getAttribute("aria-disabled")).toBe("false");
    enter();
    await later();
    expect(sent).toEqual([{ type: "chat", text: "ok code" }]);
    expect(box().value).toBe("");
  });

  test("a message of blank letters only is named and not sent; spaces alone are quietly not sent", async () => {
    typed("\u2800");
    expect(part("composer-note").textContent).toBe(
      "Holds nothing that shows. Type some words to send.",
    );
    expect(part("composer-send").getAttribute("aria-disabled")).toBe("true");
    enter();
    await later();
    typed("   ");
    expect(part("composer-note").hidden).toBe(true);
    enter();
    await later();
    expect(sent).toEqual([]);
  });

  test("an emoji with its joiner is no problem, and a refusal by the session keeps the text", async () => {
    typed("done ❤️ \u{1f469}‍\u{1f4bb}");
    expect(part("composer-note").hidden).toBe(true);
    answer = { type: "refused", version: "1.10", id: 1, reason: "text", detail: "x" } as Reply;
    enter();
    await later();
    expect(sent).toHaveLength(1);
    expect(box().value).toBe("done ❤️ \u{1f469}‍\u{1f4bb}");
    expect(part("composer-note").textContent).toContain("Your text is still in the box.");
  });
});
