// The shell's bundle, made at build time. The server's entry imports `shellAssets` as a Bun macro
// (`with { type: "macro" }`): Bun runs it while it bundles the server, and the Node bundle holds the
// returned strings, with no Bun API left in it (docs/spine.md). Under `bun test` the runtime runs the
// macro the same way. The look's style sheets join the same build: a second inline style, after the
// shell's layout (docs/shell-seams.md).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { shellDocument } from "../src/shell/document.ts";
import { lookCss } from "./look-css.ts";
import { SHELL_BUILD_FLAGS, SHELL_ENTRY } from "./shell-build.ts";

/** The shell's document and the SHA-256 digests, in lowercase hex, its policy admits it by. */
export type ShellAssets = {
  readonly html: string;
  readonly scripts: readonly string[];
  readonly styles: readonly string[];
};

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/**
 * Bundles the shell's script for the browser and reads its style. `Bun.build` inside a macro
 * deadlocks, so a child `bun build` makes the bundle.
 */
export function shellAssets(): ShellAssets {
  const script = execFileSync(process.execPath, ["build", SHELL_ENTRY, ...SHELL_BUILD_FLAGS], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  const style = readFileSync(at("../src/shell/shell.css"), "utf8");
  // The view's manifest carries the release's version, as every package's does.
  const { version } = JSON.parse(readFileSync(at("../package.json"), "utf8")) as {
    version: string;
  };
  // Inline code that closed its own element early would leave the policy's hash behind.
  const look = lookCss();
  if (/<\/script/i.test(script) || /<\/style/i.test(style) || /<\/style/i.test(look)) {
    throw new Error("the shell's inline script or style closes its own element");
  }
  return {
    html: shellDocument([style, look], script, version),
    scripts: [sha256(script)],
    styles: [sha256(style), sha256(look)],
  };
}
