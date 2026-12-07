// A small shell document for the host's tests, shaped as `@askstage/view` builds the real one: one
// inline style and one inline script, admitted by their digests. The real shell is tested in the
// browser tests and in the bundle's end-to-end test.

import { createHash } from "node:crypto";
import type { BoardShell } from "../../src/board-host/index.ts";

const STYLE = "body{margin:0}";
const SCRIPT = 'document.body.dataset.shell="test";';

const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

export const TEST_SHELL: BoardShell = {
  html: `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>AskStage</title><style>${STYLE}</style></head><body><script>${SCRIPT}</script></body></html>\n`,
  scripts: [sha256(SCRIPT)],
  styles: [sha256(STYLE)],
};
