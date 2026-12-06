import { describe, expect, test } from "bun:test";
import { ITEMS_MAX, type Item } from "@askstage/contract";
import { ItemModel } from "../../src/core/lifecycle/items.ts";

// The items of an ask: opaque content with a revision each, in board order.

const item = (id: string, extra: Record<string, unknown> = {}): Item => ({ id, ...extra });
const ids = (model: ItemModel) => model.entries().map(([id]) => id);

describe("a new model", () => {
  test("holds the items in the order given, each at revision 1 with no replies", () => {
    const model = ItemModel.of([item("a", { text: "A?" }), item("b")]);
    expect(ids(model)).toEqual(["a", "b"]);
    expect(model.size).toBe(2);
    expect(model.get("a")).toEqual({ content: { id: "a", text: "A?" }, rev: 1, replies: [] });
    expect(model.get("nope")).toBeUndefined();
  });

  test("keeps a frozen copy, so the caller's object can neither change it nor be changed", () => {
    const source = item("a", { options: ["x", "y"] });
    const model = ItemModel.of([source]);
    (source.options as string[]).push("z");
    expect(model.get("a")?.content).toEqual({ id: "a", options: ["x", "y"] });
    expect(Object.isFrozen(model.get("a")?.content)).toBe(true);
    expect(Object.isFrozen(model.get("a")?.content.options)).toBe(true);
  });
});

describe("adding", () => {
  test("at the end, or after an item, at revision 1", () => {
    const model = ItemModel.of([item("a"), item("b")]);
    expect(model.add(item("c"))).toBeUndefined();
    expect(model.add(item("d"), "a")).toBeUndefined();
    expect(ids(model)).toEqual(["a", "d", "b", "c"]);
    expect(model.get("d")?.rev).toBe(1);
  });

  test("an item that is held, deleted before, or put after an unknown item is refused", () => {
    const model = ItemModel.of([item("a"), item("b")]);
    expect(model.add(item("a"))?.detail).toContain('already holds an item "a"');
    model.delete("b");
    expect(model.add(item("b"))?.detail).toContain("belonged to a deleted item");
    expect(model.add(item("c"), "nope")?.detail).toContain('no item "nope" to add after');
    expect(ids(model)).toEqual(["a"]);
  });

  test("an ask holds at most ITEMS_MAX items", () => {
    const model = ItemModel.of(Array.from({ length: ITEMS_MAX }, (_, n) => item(`i${n}`)));
    expect(model.add(item("one-more"))?.detail).toContain(`at most ${ITEMS_MAX}`);
    expect(model.size).toBe(ITEMS_MAX);
  });
});

describe("changing, replying and deleting", () => {
  test("a change replaces the content, raises the revision and keeps the replies", () => {
    const model = ItemModel.of([item("a", { text: "old" })]);
    model.reply("a", { followUp: "e.2", text: "because" });
    expect(model.change(item("a", { text: "new" }))).toBeUndefined();
    expect(model.get("a")).toEqual({
      content: { id: "a", text: "new" },
      rev: 2,
      replies: [{ followUp: "e.2", text: "because" }],
    });
  });

  test("replies keep the order given", () => {
    const model = ItemModel.of([item("a")]);
    model.reply("a", { followUp: "e.1", text: "one" });
    model.reply("a", { followUp: "e.2", text: "two" });
    expect(model.get("a")?.replies.map(({ text }) => text)).toEqual(["one", "two"]);
  });

  test("an item the ask lacks, or deleted, is told apart", () => {
    const model = ItemModel.of([item("a"), item("b")]);
    model.delete("b");
    expect(model.change(item("nope"))?.detail).toBe('the ask has no item "nope"');
    expect(model.change(item("b"))?.detail).toBe('the item "b" was deleted');
    expect(model.reply("b", { followUp: "e.1", text: "x" })?.detail).toBe(
      'the item "b" was deleted',
    );
    expect(model.delete("nope")?.detail).toBe('the ask has no item "nope"');
    expect(model.isDeleted("b")).toBe(true);
    expect(model.isDeleted("a")).toBe(false);
    expect(model.isDeleted("nope")).toBe(false);
  });

  test("the last item cannot be deleted, since an ask always holds one", () => {
    const model = ItemModel.of([item("a"), item("b")]);
    expect(model.delete("a")).toBeUndefined();
    expect(model.delete("b")?.detail).toContain("close the ask");
    expect(ids(model)).toEqual(["b"]);
    expect(model.isDeleted("b")).toBe(false);
  });
});

describe("a clone", () => {
  test("shares no state: an update applied to it leaves the original as it was", () => {
    const model = ItemModel.of([item("a"), item("b")]);
    const copy = model.clone();
    copy.add(item("c"));
    copy.change(item("a", { text: "changed" }));
    copy.delete("b");
    copy.reply("a", { followUp: "e.1", text: "x" });
    expect(ids(model)).toEqual(["a", "b"]);
    expect(model.get("a")).toEqual({ content: { id: "a" }, rev: 1, replies: [] });
    expect(model.isDeleted("b")).toBe(false);
    expect(ids(copy)).toEqual(["a", "c"]);
    expect(copy.isDeleted("b")).toBe(true);
  });
});
