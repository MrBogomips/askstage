import { describe, expect, test } from "bun:test";
import { join } from "node:path";

// The session process imports the look as plain code (`@askstage/view/look`; docs/spine.md, AD-17),
// so what the look reaches is in the server's bundle. It must reach nothing of the shell, and with
// it none of the shell's Markdown parser, which lives only in the shell's own inline script
// (threat model, T-16). The import checker holds the rule file by file; this builds the look's entry
// and reads every file it pulled in.

const ENTRY = join(import.meta.dir, "..", "src", "look", "index.ts");

describe("the look's entry", () => {
  test("pulls in no file of the shell and no third-party package", async () => {
    const result = await Bun.build({
      entrypoints: [ENTRY],
      target: "node",
      metafile: true,
      throw: false,
    });
    expect(result.success).toBe(true);
    const inputs = Object.values(result.metafile?.outputs ?? {}).flatMap((output) =>
      Object.keys(output.inputs ?? {}),
    );
    expect(inputs.length).toBeGreaterThan(5);
    expect(inputs.filter((file) => file.includes("/shell/"))).toEqual([]);
    expect(inputs.filter((file) => file.includes("node_modules"))).toEqual([]);
    expect(inputs.filter((file) => file.includes("marked"))).toEqual([]);
  });
});
