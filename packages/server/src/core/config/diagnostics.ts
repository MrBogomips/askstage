// The line for project folders the first ask could not create. The path is the project folder's,
// which the folder names under it choose: it is quoted as JSON, so no control character, separator
// or bidirectional control gets out.

import { quoteFileText } from "@askstage/contract";
import type { FolderResult } from "./ports.ts";

export const foldersFailed = ({ path, code }: Extract<FolderResult, { kind: "failed" }>): string =>
  `Askstage: .askstage/ could not be created at ${quoteFileText(path)} (${code}); the ask goes on without it.`;
