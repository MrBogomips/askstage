// How the shell's script is built, in one place: `shell-bundle.ts` builds it for the document the
// session process serves, and the release's notices build it again with a metafile to see which
// third-party packages it holds (`tools/release/notices.ts`), so the two cannot drift apart.

import { fileURLToPath } from "node:url";

/** The shell's script entry. */
export const SHELL_ENTRY = fileURLToPath(new URL("../src/shell/index.ts", import.meta.url));

/** The build's options, as `Bun.build` takes them. */
export const SHELL_BUILD = { target: "browser", minify: true } as const;

/** The same options as the command line of `bun build`. */
export const SHELL_BUILD_FLAGS: readonly string[] = [
  `--target=${SHELL_BUILD.target}`,
  ...(SHELL_BUILD.minify ? ["--minify"] : []),
];
