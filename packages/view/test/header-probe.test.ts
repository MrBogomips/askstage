import { describe, expect, test } from "bun:test";
import { drawnProgress, type Tree } from "./browser/worst-progress.ts";

// The sweeps' worst progress is the shell's own drawing of a made-up value (header-probe.ts): its
// parts and classes are the ones `drawProgress` gives.

const trees = (): Tree[] =>
  drawnProgress().filter((node): node is Tree => typeof node !== "string");
const named = (name: string): Tree => {
  const found = trees().find((tree) =>
    tree.attributes.some(([key, value]) => key === "data-shell" && value === name),
  );
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
};

describe("the worst progress drawn through the shell", () => {
  test("has the shell's four parts, in order", () => {
    expect(
      trees().map((tree) => tree.attributes.find(([key]) => key === "data-shell")?.[1]),
    ).toEqual(["progress-count", "progress-meter", "progress-rest", "progress-text"]);
  });

  test("a dense meter of 128 segments, its width set as a custom property and not a style attribute", () => {
    const meter = named("progress-meter");
    expect(meter.attributes).toContainEqual(["data-dense", ""]);
    expect(meter.children).toHaveLength(128);
    expect(meter.properties).toEqual([["--segments", "128"]]);
    expect(meter.attributes.some(([key]) => key === "style")).toBe(false);
  });

  test("a count of three digits and the five figures, each with an icon, a number and its word", () => {
    expect(JSON.stringify(named("progress-count"))).toContain('"100"');
    const rest = named("progress-rest");
    expect(rest.children).toHaveLength(5);
    for (const figure of rest.children as Tree[]) {
      expect(figure.children.map((child) => (child as Tree).tag)).toEqual(["svg", "b", "span"]);
    }
  });
});
